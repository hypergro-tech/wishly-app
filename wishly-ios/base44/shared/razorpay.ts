// Payments on the website (trywishly.co/app), through Razorpay. The iPhone app
// keeps Apple's in-app purchases (appStore.ts); both end up as Purchase rows,
// so a song bought on either works on both (credits.ts counts them the same).
//
// The website sells one song at a time, in US dollars, at the iPhone app's
// price. Monthly and yearly plans are no longer sold (Kakuli, 18 Dec 2026);
// the plan code stays so plans already bought keep renewing, can be
// cancelled, and refunds and disputes are still heard.
//
// How a payment is trusted:
// 1. razorpayOrder makes a Razorpay order here, at the price set here, with
//    the buyer's email in its notes. The browser never sends an amount.
// 2. Razorpay's checkout takes the card. The browser hands back the payment
//    id and Razorpay's signature; razorpayPaid checks the signature with our
//    secret, then asks Razorpay itself for the payment before saving it.
// 3. razorpayWebhook hears the same payment (and refunds and disputes) from
//    Razorpay directly, signed with the webhook secret, in case the browser
//    closed before step 2.
// Saving is idempotent: one Purchase per Razorpay payment id.
//
// Secrets (`base44 secrets set`): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET (from
// Razorpay → Account & Settings → API keys; test keys start rzp_test_),
// RAZORPAY_WEBHOOK_SECRET (the secret typed in when adding the webhook), and
// while on test keys, RAZORPAY_TEST_BUYERS (who may pay with test cards).
import { secrets } from 'base44:runtime'

import { cleanKey } from './ai.ts'

// What the website sells. Prices in cents. Keep in step with the iPhone price
// (src/lib/catalog.ts, 'song': $4) unless the web price is meant to differ.
export const WEB_PRODUCTS = {
  song: { product_id: 'web.song', amount: 400, currency: 'USD', name: 'One song', kind: 'song' as const },
}
export type WebProductId = keyof typeof WEB_PRODUCTS

// Plans (no longer sold): Razorpay subscriptions. Each charge (the first, then every renewal)
// is saved as a Purchase for that period, like an Apple plan renewal.
export const WEB_PLANS = {
  monthly: { product_id: 'web.monthly', amount: 3900, currency: 'USD', name: 'Monthly plan', kind: 'monthly' as const, period: 'monthly', months: 1, total_count: 120 },
  yearly: { product_id: 'web.yearly', amount: 19900, currency: 'USD', name: 'Yearly plan', kind: 'yearly' as const, period: 'yearly', months: 12, total_count: 10 },
}
export type WebPlanId = keyof typeof WEB_PLANS
const planByProduct = (productId?: string) => Object.values(WEB_PLANS).find((p) => p.product_id === productId)

// The price after the offer (shared/offer.ts), in cents.
export const priceWithOffer = (amount: number, percent?: number | null) =>
  percent ? Math.round((amount * (100 - percent)) / 100) : amount

export class PaymentError extends Error {
  constructor(message: string, public status = 400) {
    super(message)
  }
}

export function keys() {
  const id = cleanKey(secrets.get('RAZORPAY_KEY_ID'))
  const secret = cleanKey(secrets.get('RAZORPAY_KEY_SECRET'))
  if (!id || !secret) throw new PaymentError('Payments aren’t set up yet', 503)
  return { id, secret, test: id.startsWith('rzp_test_') }
}

export const webhookSecret = () => cleanKey(secrets.get('RAZORPAY_WEBHOOK_SECRET'))

// With test keys on the live site, anyone who knows Razorpay's test card
// numbers could get real songs for free. So test payments are only for the
// emails in RAZORPAY_TEST_BUYERS (comma-separated); everyone else is told
// payments aren't ready. Live keys (rzp_live_…) don't check this.
export function mayPay(email: string) {
  if (!keys().test) return true
  const testers = (cleanKey(secrets.get('RAZORPAY_TEST_BUYERS')) ?? '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean)
  return testers.includes(email.toLowerCase())
}

// Razorpay's REST API, signed in with the key id and secret.
export async function api<T = Record<string, unknown>>(path: string, body?: object): Promise<T> {
  const { id, secret } = keys()
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Basic ${btoa(`${id}:${secret}`)}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const reason = (data as { error?: { description?: string } })?.error?.description ?? res.statusText
    throw new PaymentError(`Razorpay ${path.split('/')[1]}: ${reason}`, res.status >= 500 ? 502 : 400)
  }
  return data as T
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

export async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)))
}

// Compares without leaking how much matched.
export function sameText(a: string, b: string) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export type RazorpayOrder = {
  id: string
  amount: number
  currency: string
  status: string
  notes?: { buyer?: string; product?: string; offer?: string } | []
}
export type RazorpayPlan = { id: string; period: string; interval: number; item: { name: string; amount: number; currency: string } }
export type RazorpaySubscription = {
  id: string
  plan_id: string
  status: string
  current_start?: number | null
  current_end?: number | null
  notes?: { buyer?: string; product?: string } | []
}
export type RazorpayPayment = {
  id: string
  order_id: string | null
  invoice_id?: string | null
  amount: number
  currency: string
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed'
  refund_status?: 'partial' | 'full' | null
  amount_refunded?: number
  created_at: number
  email?: string
}

const notesOf = (o: RazorpayOrder) => (Array.isArray(o.notes) ? {} : o.notes ?? {})

// deno-lint-ignore no-explicit-any
type Admin = any

// Saves a paid Razorpay payment as the buyer's Purchase, after checking it
// against its order: the order was made by razorpayOrder for this product, and
// the payment is for that order, in full. Captures it first if Razorpay only
// authorized it. Safe to run twice (the browser and the webhook both do).
export async function recordPayment(admin: Admin, paymentId: string, opts: { expectBuyer?: string } = {}) {
  let payment = await api<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}`)
  if (!payment.order_id) throw new PaymentError('This payment isn’t for a Wishly order')
  const order = await api<RazorpayOrder>(`/orders/${encodeURIComponent(payment.order_id)}`)
  const notes = notesOf(order)
  const product = Object.values(WEB_PRODUCTS).find((p) => p.product_id === notes.product)
  const buyer = notes.buyer
  if (!product || !buyer) throw new PaymentError('This payment isn’t for a Wishly order')
  if (opts.expectBuyer && buyer !== opts.expectBuyer) throw new PaymentError('This payment belongs to another Wishly account', 403)
  if (payment.amount !== order.amount || payment.currency !== order.currency) throw new PaymentError('The payment doesn’t match the order')

  if (payment.status === 'authorized') {
    payment = await api<RazorpayPayment>(`/payments/${encodeURIComponent(payment.id)}/capture`, { amount: payment.amount, currency: payment.currency })
  }
  const refunded = payment.status === 'refunded' || payment.refund_status === 'full'
  if (payment.status !== 'captured' && !refunded) throw new PaymentError('The payment hasn’t gone through', 402)

  const fields = {
    transaction_id: payment.id,
    original_transaction_id: order.id,
    product_id: product.product_id,
    kind: product.kind,
    environment: keys().test ? 'RazorpayTest' : 'Razorpay',
    source: 'razorpay',
    amount: payment.amount,
    currency: payment.currency,
    buyer,
    purchased_at: new Date(payment.created_at * 1000).toISOString(),
    expires_at: null,
    revoked: refunded,
    // Paid at the offer price: the offer is then used, as with Apple's code.
    with_code: Boolean(notes.offer),
  }
  const [existing] = (await admin.entities.Purchase.filter({ transaction_id: payment.id })) || []
  if (existing) {
    if (refunded && !existing.revoked) await admin.entities.Purchase.update(existing.id, { revoked: true })
    return { buyer, purchase: existing }
  }
  await admin.entities.Purchase.create(fields)
  // The browser and the webhook can save the same payment at the same moment.
  // Keep one row (the same one, whichever request looks) so it counts once.
  const rows = ((await admin.entities.Purchase.filter({ transaction_id: payment.id })) || []) as { id: string }[]
  rows.sort((a, b) => a.id.localeCompare(b.id))
  for (const extra of rows.slice(1)) await admin.entities.Purchase.delete(extra.id).catch(() => {})
  return { buyer, purchase: rows[0] }
}

// A refund (full) or a lost dispute: the song stops counting, like Apple's.
export async function revokePayment(admin: Admin, paymentId: string) {
  const rows = (await admin.entities.Purchase.filter({ transaction_id: paymentId })) || []
  for (const p of rows) if (!p.revoked) await admin.entities.Purchase.update(p.id, { revoked: true })
  return rows.length
}

// --- Plans (subscriptions) ---

const notesOfSub = (x: RazorpaySubscription) => (Array.isArray(x.notes) ? {} : x.notes ?? {})
const planIds = new Map<string, string>()

// Razorpay's plan for a Wishly plan, made once per account and mode (test or live).
export async function ensurePlan(id: WebPlanId): Promise<string> {
  const want = WEB_PLANS[id]
  const key = `${keys().id}:${id}`
  if (planIds.has(key)) return planIds.get(key)!
  const name = `Wishly ${want.name}`
  for (let skip = 0; skip < 1000; skip += 100) {
    const { items = [] } = await api<{ items: RazorpayPlan[] }>(`/plans?count=100&skip=${skip}`)
    const found = items.find((p) => p.item?.name === name && p.item.amount === want.amount && p.item.currency === want.currency && p.period === want.period && p.interval === 1)
    if (found) { planIds.set(key, found.id); return found.id }
    if (items.length < 100) break
  }
  const made = await api<RazorpayPlan>('/plans', { period: want.period, interval: 1, item: { name, amount: want.amount, currency: want.currency, description: want.name } })
  planIds.set(key, made.id)
  return made.id
}

export async function createSubscription(id: WebPlanId, buyer: string) {
  const plan = WEB_PLANS[id]
  return await api<RazorpaySubscription>('/subscriptions', {
    plan_id: await ensurePlan(id),
    total_count: plan.total_count,
    quantity: 1,
    customer_notify: 1,
    notes: { buyer, product: plan.product_id },
  })
}

// Saves one paid period of a buyer's plan: the subscription is Wishly's, for
// this buyer, and the payment is the plan's full price. Idempotent per payment.
export async function recordPlanCharge(admin: Admin, subscriptionId: string, paymentId: string, opts: { expectBuyer?: string } = {}) {
  const sub = await api<RazorpaySubscription>(`/subscriptions/${encodeURIComponent(subscriptionId)}`)
  const notes = notesOfSub(sub)
  const plan = planByProduct(notes.product)
  const buyer = notes.buyer
  if (!plan || !buyer) throw new PaymentError('This payment isn’t for a Wishly plan')
  if (opts.expectBuyer && buyer !== opts.expectBuyer) throw new PaymentError('This payment belongs to another Wishly account', 403)
  const payment = await api<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}`)
  if (payment.amount !== plan.amount || payment.currency !== plan.currency) throw new PaymentError('The payment doesn’t match the plan')
  const refunded = payment.status === 'refunded' || payment.refund_status === 'full'
  if (payment.status !== 'captured' && !refunded) throw new PaymentError('The payment hasn’t gone through', 402)

  // The period this payment paid for: Razorpay's current cycle, or from the payment date.
  const start = sub.current_start ? sub.current_start * 1000 : payment.created_at * 1000
  const end = sub.current_end ? sub.current_end * 1000 : (() => { const d = new Date(start); d.setMonth(d.getMonth() + plan.months); return d.getTime() })()
  const [existing] = (await admin.entities.Purchase.filter({ transaction_id: payment.id })) || []
  if (existing) {
    if (refunded && !existing.revoked) await admin.entities.Purchase.update(existing.id, { revoked: true })
    return { buyer, purchase: existing }
  }
  await admin.entities.Purchase.create({
    transaction_id: payment.id,
    original_transaction_id: sub.id,
    product_id: plan.product_id,
    kind: plan.kind,
    environment: keys().test ? 'RazorpayTest' : 'Razorpay',
    source: 'razorpay',
    amount: payment.amount,
    currency: payment.currency,
    buyer,
    purchased_at: new Date(start).toISOString(),
    expires_at: new Date(end).toISOString(),
    revoked: refunded,
    cancelled: false,
  })
  const rows = ((await admin.entities.Purchase.filter({ transaction_id: payment.id })) || []) as { id: string }[]
  rows.sort((a, b) => a.id.localeCompare(b.id))
  for (const extra of rows.slice(1)) await admin.entities.Purchase.delete(extra.id).catch(() => {})
  return { buyer, purchase: rows[0] }
}

// Marks a plan as cancelled (it still runs to the end of the period paid for).
export async function markPlanCancelled(admin: Admin, subscriptionId: string) {
  const rows = (await admin.entities.Purchase.filter({ original_transaction_id: subscriptionId, source: 'razorpay' })) || []
  for (const p of rows) if (!p.cancelled) await admin.entities.Purchase.update(p.id, { cancelled: true })
  return rows.length
}

// The buyer's website plan subscription (the newest), if any.
export async function buyersSubscription(admin: Admin, buyer: string): Promise<string | null> {
  const rows = ((await admin.entities.Purchase.filter({ buyer, source: 'razorpay' })) || [])
    .filter((p: { kind: string }) => p.kind !== 'song')
    .sort((a: { purchased_at: string }, b: { purchased_at: string }) => b.purchased_at.localeCompare(a.purchased_at))
  return rows[0]?.original_transaction_id ?? null
}

// After a refund: a fully refunded payment (song or plan period) stops counting.
export async function revokeIfRefunded(admin: Admin, paymentId: string) {
  const payment = await api<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}`)
  if (payment.status === 'refunded' || payment.refund_status === 'full') return revokePayment(admin, paymentId)
  return 0
}

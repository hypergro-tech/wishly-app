// Website payments (Razorpay): the real backend functions against a fake
// Razorpay and an in-memory Base44 (stub-sdk.ts, stub-runtime.ts). No keys,
// no network to Razorpay, nothing deployed. Run from wishly-ios/:
//   deno test -A --no-check --config scripts/payment-tests/deno.json scripts/payment-tests/pay_test.ts
// Type-check the functions with the same stubs:
//   deno check --config scripts/payment-tests/deno.json base44/functions/razorpay*/entry.ts
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { createHmac } from 'node:crypto'

import { db, state } from './stub-sdk.ts'

const FN = new URL('../../base44/functions', import.meta.url).href
const order = (await import(`${FN}/razorpayOrder/entry.ts`)).default
const paid = (await import(`${FN}/razorpayPaid/entry.ts`)).default
const webhook = (await import(`${FN}/razorpayWebhook/entry.ts`)).default
const startCredits = (await import(`${FN}/getCredits/entry.ts`)).default
const cancel = (await import(`${FN}/razorpayCancel/entry.ts`)).default
const { createSubscription, priceWithOffer } = await import(new URL('../../base44/shared/razorpay.ts', import.meta.url).href)
const { offerFor } = await import(new URL('../../base44/shared/offer.ts', import.meta.url).href)
// One song is $4; while the offer (shared/offer.ts) is on, it comes off.
const SONG = 400
const OFFER = offerFor([])
const FIRST = priceWithOffer(SONG, OFFER?.percent)
// Plans are no longer sold (18 Dec 2026), but ones already bought still renew
// and can be cancelled: start one the way razorpayOrder used to.
const existingPlan = async (id: 'monthly' | 'yearly', email = 'alice@example.com') => ({ subscription_id: (await createSubscription(id, email)).id as string })

const KEY_SECRET = 'test_secret_abc', HOOK_SECRET = 'hook_secret_xyz'
;(globalThis as any).SECRETS = { RAZORPAY_KEY_ID: 'rzp_test_KEY', RAZORPAY_KEY_SECRET: KEY_SECRET, RAZORPAY_WEBHOOK_SECRET: HOOK_SECRET, RAZORPAY_TEST_BUYERS: ' Alice@Example.com , carol@example.com' }
const sign = (secret: string, msg: string) => createHmac('sha256', secret).update(msg).digest('hex')

// ---- fake Razorpay ----
const rz = { orders: new Map<string, any>(), payments: new Map<string, any>(), plans: new Map<string, any>(), subs: new Map<string, any>(), calls: [] as string[] }
let seq = 0
const realFetch = globalThis.fetch
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input)
  if (!url.startsWith('https://api.razorpay.com/v1')) return realFetch(input, init)
  const auth = new Headers(init?.headers).get('authorization')
  assertEquals(auth, `Basic ${btoa(`rzp_test_KEY:${KEY_SECRET}`)}`)
  const path = url.slice('https://api.razorpay.com/v1'.length)
  rz.calls.push(`${init?.method ?? 'GET'} ${path}`)
  const body = init?.body ? JSON.parse(String(init.body)) : null
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status })
  if (path.startsWith('/plans?')) return json({ items: [...rz.plans.values()] })
  if (path === '/plans' && body) { const pl = { id: `plan_${++seq}`, period: body.period, interval: body.interval, item: body.item }; rz.plans.set(pl.id, pl); return json(pl) }
  if (path === '/subscriptions' && body) {
    const sub = { id: `sub_${++seq}`, plan_id: body.plan_id, status: 'created', notes: body.notes, current_start: null, current_end: null }
    rz.subs.set(sub.id, sub); return json(sub)
  }
  let s = path.match(/^\/subscriptions\/([^/]+)\/cancel$/)
  if (s) { const sub = rz.subs.get(s[1]); sub.status = 'cancelled'; return json(sub) }
  s = path.match(/^\/subscriptions\/([^/]+)$/)
  if (s) return rz.subs.has(s[1]) ? json(rz.subs.get(s[1])) : json({ error: { description: 'not found' } }, 400)
  if (path === '/orders' && body) {
    const o = { id: `order_${++seq}`, amount: body.amount, currency: body.currency, status: 'created', notes: body.notes }
    rz.orders.set(o.id, o); return json(o)
  }
  let m = path.match(/^\/orders\/(.+)$/)
  if (m) return rz.orders.has(m[1]) ? json(rz.orders.get(m[1])) : json({ error: { description: 'not found' } }, 400)
  m = path.match(/^\/payments\/([^/]+)\/capture$/)
  if (m) { const p = rz.payments.get(m[1]); p.status = 'captured'; return json(p) }
  m = path.match(/^\/payments\/([^/]+)$/)
  if (m) return rz.payments.has(m[1]) ? json(rz.payments.get(m[1])) : json({ error: { description: 'not found' } }, 400)
  return json({ error: { description: 'unknown ' + path } }, 400)
}) as typeof fetch

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://x/fn', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers })
const pay = (orderId: string, status = 'authorized', amount?: number) => {
  const o = rz.orders.get(orderId)
  const p = { id: `pay_${++seq}`, order_id: orderId, amount: amount ?? o.amount, currency: o.currency, status, created_at: Math.floor(Date.now() / 1000) }
  rz.payments.set(p.id, p); return p
}
const hook = (event: string, payload: unknown) => {
  const body = JSON.stringify({ event, payload })
  return webhook(post(body, { 'x-razorpay-signature': sign(HOOK_SECRET, body) }))
}
const reset = () => { for (const t of Object.values(db)) t.rows.length = 0 }
const ALICE = { email: 'alice@example.com', full_name: 'Alice' }, BOB = { email: 'bob@example.com' }

Deno.test('order: signed out is refused', async () => {
  reset(); state.user = null
  assertEquals((await order(post({ product: 'song' }))).status, 401)
})

Deno.test('order: $4, with the offer taken off while it is on, price set on the server', async () => {
  reset(); state.user = ALICE
  const r = await (await order(post({ product: 'song', amount: 1 }))).json()
  assertEquals(r.amount, FIRST)
  assertEquals(r.currency, 'USD')
  assertEquals(r.key_id, 'rzp_test_KEY')
  assertEquals(rz.orders.get(r.order_id).notes.buyer, 'alice@example.com')
  assertEquals(rz.orders.get(r.order_id).notes.product, 'web.song')
})

Deno.test('order: unknown products are refused (including built-in names)', async () => {
  reset(); state.user = ALICE
  assertEquals((await order(post({ product: 'free' }))).status, 400)
  assertEquals((await order(post({ product: 'constructor' }))).status, 400)
})

Deno.test('paid: good signature saves one song (capturing it), and credits show it', async () => {
  reset(); state.user = ALICE
  const o = await (await order(post({ product: 'song' }))).json()
  const p = pay(o.order_id)
  const res = await paid(post({ order_id: o.order_id, payment_id: p.id, signature: sign(KEY_SECRET, `${o.order_id}|${p.id}`) }))
  const body = await res.json()
  assertEquals(res.status, 200, JSON.stringify(body))
  assertEquals(body.singles, 1)
  // The offer still shows (Kakuli, 18 Dec 2026), but it's marked used: no second discount.
  assertEquals(body.offer, OFFER)
  assertEquals(body.offer_used, Boolean(OFFER))
  if (OFFER) {
    const again = await (await order(post({ product: 'song' }))).json()
    assertEquals(again.offer, null) // the second order is the full price
  }
  assert(rz.calls.includes(`POST /payments/${p.id}/capture`))
  assertEquals(db.Purchase.rows.length, 1)
  const row = db.Purchase.rows[0]
  assertEquals([row.source, row.kind, row.amount, row.currency, row.environment, row.buyer, row.revoked], ['razorpay', 'song', FIRST, 'USD', 'RazorpayTest', 'alice@example.com', false])
  assertEquals(row.with_code, Boolean(OFFER))
  // Second order: full price now.
  assertEquals((await (await order(post({ product: 'song' }))).json()).amount, SONG)
})

Deno.test('paid: wrong signature is refused, nothing saved', async () => {
  reset(); state.user = ALICE
  const o = await (await order(post({ product: 'song' }))).json()
  const p = pay(o.order_id)
  const res = await paid(post({ order_id: o.order_id, payment_id: p.id, signature: sign('wrong', `${o.order_id}|${p.id}`) }))
  assertEquals(res.status, 400)
  assertEquals(db.Purchase.rows.length, 0)
})

Deno.test('paid: someone else cannot claim Alice’s payment', async () => {
  reset(); state.user = ALICE
  const o = await (await order(post({ product: 'song' }))).json()
  const p = pay(o.order_id)
  state.user = BOB
  const res = await paid(post({ order_id: o.order_id, payment_id: p.id, signature: sign(KEY_SECRET, `${o.order_id}|${p.id}`) }))
  assertEquals(res.status, 403)
  assertEquals(db.Purchase.rows.length, 0)
})

Deno.test('paid: a failed payment is not counted', async () => {
  reset(); state.user = ALICE
  const o = await (await order(post({ product: 'song' }))).json()
  const p = pay(o.order_id, 'failed')
  const res = await paid(post({ order_id: o.order_id, payment_id: p.id, signature: sign(KEY_SECRET, `${o.order_id}|${p.id}`) }))
  assertEquals(res.status, 402)
  assertEquals(db.Purchase.rows.length, 0)
})

Deno.test('webhook: bad signature refused', async () => {
  reset()
  const res = await webhook(post(JSON.stringify({ event: 'payment.captured' }), { 'x-razorpay-signature': 'nope' }))
  assertEquals(res.status, 400)
})

Deno.test('webhook: payment saved when the page closed; browser + webhook together count once', async () => {
  reset(); state.user = ALICE
  const o = await (await order(post({ product: 'song' }))).json()
  const p = pay(o.order_id, 'captured')
  assertEquals((await hook('payment.captured', { payment: { entity: { id: p.id } } })).status, 200)
  assertEquals(db.Purchase.rows.length, 1)
  // Both at the same moment, and again later: still one.
  const sig = sign(KEY_SECRET, `${o.order_id}|${p.id}`)
  await Promise.all([hook('order.paid', { payment: { entity: { id: p.id } } }), paid(post({ order_id: o.order_id, payment_id: p.id, signature: sig }))])
  assertEquals(db.Purchase.rows.length, 1)
})

Deno.test('webhook: simultaneous first saves still end with one row', async () => {
  reset(); state.user = ALICE
  const o = await (await order(post({ product: 'song' }))).json()
  const p = pay(o.order_id, 'captured')
  const sig = sign(KEY_SECRET, `${o.order_id}|${p.id}`)
  await Promise.all([hook('payment.captured', { payment: { entity: { id: p.id } } }), paid(post({ order_id: o.order_id, payment_id: p.id, signature: sig }))])
  assertEquals(db.Purchase.rows.length, 1)
})

Deno.test('webhook: a full refund stops the song counting; a partial one does not', async () => {
  reset(); state.user = ALICE
  const o = await (await order(post({ product: 'song' }))).json()
  const p = pay(o.order_id, 'captured')
  await hook('payment.captured', { payment: { entity: { id: p.id } } })
  rz.payments.get(p.id).refund_status = 'partial'
  await hook('refund.processed', { refund: { entity: { payment_id: p.id } } })
  assertEquals(db.Purchase.rows[0].revoked, false)
  rz.payments.get(p.id).status = 'refunded'; rz.payments.get(p.id).refund_status = 'full'
  await hook('refund.processed', { refund: { entity: { payment_id: p.id } } })
  assertEquals(db.Purchase.rows[0].revoked, true)
  const credits = await (await startCredits(post({}))).json()
  assertEquals(credits.singles, 0)
})

Deno.test('webhook: lost dispute revokes', async () => {
  reset(); state.user = ALICE
  const o = await (await order(post({ product: 'song' }))).json()
  const p = pay(o.order_id, 'captured')
  await hook('payment.captured', { payment: { entity: { id: p.id } } })
  await hook('payment.dispute.lost', { dispute: { entity: { payment_id: p.id } } })
  assertEquals(db.Purchase.rows[0].revoked, true)
})

Deno.test('webhook: payments that aren’t Wishly orders are acknowledged and ignored', async () => {
  reset()
  rz.orders.set('order_other', { id: 'order_other', amount: 50000, currency: 'INR', status: 'paid', notes: [] })
  const p = pay('order_other', 'captured')
  assertEquals((await hook('payment.captured', { payment: { entity: { id: p.id } } })).status, 200)
  assertEquals(db.Purchase.rows.length, 0)
})

Deno.test('webhook: underpaid payment is not counted', async () => {
  reset(); state.user = ALICE
  const o = await (await order(post({ product: 'song' }))).json()
  const p = pay(o.order_id, 'captured', 100)
  await hook('payment.captured', { payment: { entity: { id: p.id } } })
  assertEquals(db.Purchase.rows.length, 0)
})

Deno.test('test keys: only listed testers can pay; live keys let anyone', async () => {
  reset(); state.user = BOB
  const res = await order(post({ product: 'song' }))
  assertEquals(res.status, 503)
  assert((await res.json()).error.includes('aren’t open yet'))
  state.user = ALICE
  assertEquals((await order(post({ product: 'song' }))).status, 200)
  const S = (globalThis as any).SECRETS
  const before = { ...S }
  S.RAZORPAY_KEY_ID = 'rzp_live_KEY'
  state.user = BOB
  // (the fake Razorpay checks the test key's login, so just check we got past the gate)
  const live = await order(post({ product: 'song' }))
  assert(live.status !== 503, 'live keys should not gate')
  Object.assign(S, before)
})

// --- Plans (Razorpay subscriptions) ---
const DAY = 86400
const charge = (subId: string, amount: number, start: number, months = 1) => {
  const sub = rz.subs.get(subId)
  sub.status = 'active'; sub.current_start = start; sub.current_end = start + months * 30 * DAY
  const p = { id: `pay_${++seq}`, order_id: `order_inv_${seq}`, invoice_id: `inv_${seq}`, amount, currency: 'USD', status: 'captured', created_at: start }
  rz.payments.set(p.id, p); return p
}
const now = Math.floor(Date.now() / 1000)

Deno.test('plan: no longer sold; one already running was made at the server price, for its buyer', async () => {
  reset(); state.user = ALICE
  assertEquals((await order(post({ product: 'monthly' }))).status, 400)
  assertEquals((await order(post({ product: 'yearly' }))).status, 400)
  const r = await existingPlan('monthly')
  assert(r.subscription_id?.startsWith('sub_'), JSON.stringify(r))
  const sub = rz.subs.get(r.subscription_id)
  assertEquals(sub.notes, { buyer: 'alice@example.com', product: 'web.monthly' })
  assertEquals([...rz.plans.values()].find((p) => p.id === sub.plan_id).item.amount, 3900)
  // Plans for each kind are made once, then reused.
  await existingPlan('monthly')
  assertEquals([...rz.plans.values()].filter((p) => p.period === 'monthly').length, 1)
})

Deno.test('plan: first charge via checkout gives 3 songs; signature and buyer are checked', async () => {
  reset(); state.user = ALICE
  const r = await existingPlan('monthly')
  const p = charge(r.subscription_id, 3900, now - DAY)
  // Wrong signature (order-style order) refused
  let res = await paid(post({ subscription_id: r.subscription_id, payment_id: p.id, signature: sign(KEY_SECRET, `${r.subscription_id}|${p.id}`) }))
  assertEquals(res.status, 400)
  state.user = BOB
  res = await paid(post({ subscription_id: r.subscription_id, payment_id: p.id, signature: sign(KEY_SECRET, `${p.id}|${r.subscription_id}`) }))
  assertEquals(res.status, 403)
  state.user = ALICE
  res = await paid(post({ subscription_id: r.subscription_id, payment_id: p.id, signature: sign(KEY_SECRET, `${p.id}|${r.subscription_id}`) }))
  const body = await res.json()
  assertEquals(res.status, 200, JSON.stringify(body))
  assertEquals(body.plan.id, 'monthly')
  assertEquals(body.plan.source, 'razorpay')
  assertEquals(body.plan_songs_left, 3)
  const row = db.Purchase.rows[0]
  assertEquals([row.kind, row.source, row.original_transaction_id, row.amount], ['monthly', 'razorpay', r.subscription_id, 3900])
  // Plans aren't sold any more.
  assertEquals((await order(post({ product: 'yearly' }))).status, 400)
})

Deno.test('plan: renewals arrive by webhook; underpaid charges are not counted; checkout + webhook count once', async () => {
  reset(); state.user = ALICE
  const r = await existingPlan('monthly')
  const p1 = charge(r.subscription_id, 3900, now - 40 * DAY)
  await paid(post({ subscription_id: r.subscription_id, payment_id: p1.id, signature: sign(KEY_SECRET, `${p1.id}|${r.subscription_id}`) }))
  await hook('subscription.charged', { subscription: { entity: { id: r.subscription_id } }, payment: { entity: { id: p1.id, invoice_id: p1.invoice_id } } })
  assertEquals(db.Purchase.rows.length, 1)
  // payment.captured for a plan payment is left to subscription.charged
  await hook('payment.captured', { payment: { entity: { id: p1.id, invoice_id: p1.invoice_id } } })
  assertEquals(db.Purchase.rows.length, 1)
  const p2 = charge(r.subscription_id, 3900, now - 10 * DAY)
  await hook('subscription.charged', { subscription: { entity: { id: r.subscription_id } }, payment: { entity: { id: p2.id, invoice_id: p2.invoice_id } } })
  assertEquals(db.Purchase.rows.length, 2)
  const credits = await (await startCredits(post({}))).json()
  assertEquals(credits.plan.id, 'monthly')
  assertEquals(credits.plan_songs_left, 3)
  const p3 = charge(r.subscription_id, 100, now)
  await hook('subscription.charged', { subscription: { entity: { id: r.subscription_id } }, payment: { entity: { id: p3.id } } })
  assertEquals(db.Purchase.rows.length, 2)
})

Deno.test('plan: cancel keeps the paid period, only for the owner; refund stops it counting', async () => {
  reset(); state.user = ALICE
  const r = await existingPlan('yearly')
  const p = charge(r.subscription_id, 19900, now - DAY, 12)
  await paid(post({ subscription_id: r.subscription_id, payment_id: p.id, signature: sign(KEY_SECRET, `${p.id}|${r.subscription_id}`) }))
  state.user = BOB
  assertEquals((await cancel(post({}))).status, 404)
  state.user = ALICE
  const c = await (await cancel(post({}))).json()
  assertEquals(rz.subs.get(r.subscription_id).status, 'cancelled')
  assertEquals([c.plan.id, c.plan.cancelled, c.plan_songs_left], ['yearly', true, 3])
  rz.payments.get(p.id).status = 'refunded'; rz.payments.get(p.id).refund_status = 'full'
  await hook('refund.processed', { refund: { entity: { payment_id: p.id } } })
  const after = await (await startCredits(post({}))).json()
  assertEquals(after.plan, null)
})

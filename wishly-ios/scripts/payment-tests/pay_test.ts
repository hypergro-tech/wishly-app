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

const KEY_SECRET = 'test_secret_abc', HOOK_SECRET = 'hook_secret_xyz'
;(globalThis as any).SECRETS = { RAZORPAY_KEY_ID: 'rzp_test_KEY', RAZORPAY_KEY_SECRET: KEY_SECRET, RAZORPAY_WEBHOOK_SECRET: HOOK_SECRET, RAZORPAY_TEST_BUYERS: ' Alice@Example.com , carol@example.com' }
const sign = (secret: string, msg: string) => createHmac('sha256', secret).update(msg).digest('hex')

// ---- fake Razorpay ----
const rz = { orders: new Map<string, any>(), payments: new Map<string, any>(), calls: [] as string[] }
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
  const p = { id: `pay_${++seq}`, order_id: orderId, amount: amount ?? o.amount, currency: o.currency, status, created_at: 1764600000 }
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

Deno.test('order: first-time buyer gets 5% off, price set on the server', async () => {
  reset(); state.user = ALICE
  const r = await (await order(post({ product: 'song', amount: 1 }))).json()
  assertEquals(r.amount, 2755)
  assertEquals(r.currency, 'USD')
  assertEquals(r.key_id, 'rzp_test_KEY')
  assertEquals(rz.orders.get(r.order_id).notes.buyer, 'alice@example.com')
  assertEquals(rz.orders.get(r.order_id).notes.product, 'web.song')
})

Deno.test('order: plans and unknown products are refused', async () => {
  reset(); state.user = ALICE
  assertEquals((await order(post({ product: 'monthly' }))).status, 400)
})

Deno.test('paid: good signature saves one song (capturing it), and credits show it', async () => {
  reset(); state.user = ALICE
  const o = await (await order(post({ product: 'song' }))).json()
  const p = pay(o.order_id)
  const res = await paid(post({ order_id: o.order_id, payment_id: p.id, signature: sign(KEY_SECRET, `${o.order_id}|${p.id}`) }))
  const body = await res.json()
  assertEquals(res.status, 200, JSON.stringify(body))
  assertEquals(body.singles, 1)
  assertEquals(body.offer, null) // bought before now: no more first-time offer
  assert(rz.calls.includes(`POST /payments/${p.id}/capture`))
  assertEquals(db.Purchase.rows.length, 1)
  const row = db.Purchase.rows[0]
  assertEquals([row.source, row.kind, row.amount, row.currency, row.environment, row.buyer, row.revoked], ['razorpay', 'song', 2755, 'USD', 'RazorpayTest', 'alice@example.com', false])
  // Second order: full price now.
  assertEquals((await (await order(post({ product: 'song' }))).json()).amount, 2900)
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

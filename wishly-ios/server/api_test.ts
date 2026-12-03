// Tries to break the Wishly API (server/main.ts), against the real project:
// real Firestore, real sign-in. Uses three test accounts in the Wishly tenant,
// wishly-test-{a,b,c}@example.com (a and b confirmed, c not; b never pays), all
// with the password in WISHLY_TEST_PASSWORD (Secret Manager). Creates test orders.
//   WISHLY_TEST_PASSWORD=... deno run -A server/api_test.ts            (live API)
//   BASE=http://localhost:8080 WISHLY_TEST_PASSWORD=... deno run -A server/api_test.ts
const BASE = Deno.env.get('BASE') ?? 'https://wishly-api-284578731712.us-central1.run.app'
const KEY = 'AIzaSyBbM62Rtk5Om4RwkpZaFG3sWvsvePY3NvM' // Wishly's sign-in-only browser key
const TENANT = 'wishly-fe3oi'
const BUCKET_URL = 'https://storage.googleapis.com/wishly-songs-hypergro-deployment-vibes/'
const PW = Deno.env.get('WISHLY_TEST_PASSWORD')
if (!PW) throw new Error('Set WISHLY_TEST_PASSWORD')

async function token(who: string) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${KEY}`, {
    method: 'POST', headers: { 'content-type': 'application/json', referer: 'http://localhost:8099/' },
    body: JSON.stringify({ email: `wishly-test-${who}@example.com`, password: PW, tenantId: TENANT, returnSecureToken: true }),
  })
  const d = await r.json()
  if (!d.idToken) throw new Error(JSON.stringify(d))
  return d.idToken as string
}
const A = await token('a'), B = await token('b'), C = await token('c')

// deno-lint-ignore no-explicit-any
type Answer = { status: number; body: any; headers: Headers }
async function call(path: string, init: RequestInit & { as?: string } = {}): Promise<Answer> {
  const headers = new Headers(init.headers)
  if (init.as) headers.set('authorization', `Bearer ${init.as}`)
  if (init.body) headers.set('content-type', 'application/json')
  const r = await fetch(BASE + path, { ...init, headers })
  const text = await r.text()
  let body: unknown = text
  try { body = JSON.parse(text) } catch { /* not JSON */ }
  return { status: r.status, body, headers: r.headers }
}
const results: [string, boolean, string?][] = []
const check = (name: string, ok: boolean, detail?: unknown) => results.push([name, ok, ok ? undefined : JSON.stringify(detail)?.slice(0, 300)])
const post = (path: string, as: string | undefined, body: unknown) => call(path, { method: 'POST', as, body: JSON.stringify(body) })
const patch = (id: string, as: string, body: unknown) => call(`/api/entities/Order/${id}`, { method: 'PATCH', as, body: JSON.stringify(body) })

let r = await call('/api/health'); check('health', r.status === 200)
check('security headers', r.headers.get('x-content-type-options') === 'nosniff' && r.headers.get('cache-control') === 'private, no-store')

// Sign-in
r = await call('/api/entities/Order'); check('orders need sign-in', r.status === 401, r)
r = await call('/api/entities/Order', { as: 'garbage.token.here' }); check('bad token refused', r.status === 401, r)
r = await call('/api/entities/Order', { as: C }); check('unconfirmed email refused', r.status === 403 && r.body.code === 'verify_email', r)

// Orders: only your own, never the server-only fields
const brief = {
  recipient: { name: 'Grace', pronunciation: '', pronouns: 'she', relationship: 'Friend' },
  occasion: 'Birthday', occasion_date: '2026-12-25', memories: { memory: 'Pancakes on Sundays' },
  music: { mood: 'joyful', genre: 'pop', voice: 'female', language: 'English' },
  package: { extras: [] }, buyer: { name: 'Test', email: 'x@example.com' }, price_total: 29, ready_by: '2026-12-03',
  corrections: [], gift: null,
  status: 'approved', song: { title: 'Hacked', audio_url: 'https://evil.example/x.mp3' }, gift_token: 'aaaaaaaaaaaaaaaa',
  paid_with: 'free', song_version: 9, created_by: 'wishly-test-b@example.com', constructor: 'x',
}
r = await post('/api/entities/Order', A, brief)
const order = r.body
check('create order', r.status === 200 && typeof order?.id === 'string', r)
check('server-only fields ignored on create', order.status === 'in_production' && order.song == null && !order.gift_token && !order.paid_with && order.song_version === 0, order)
check('created_by is the caller', order.created_by === 'wishly-test-a@example.com', order.created_by)
check('defaults applied', order.package?.delivery === 'standard', order.package)
r = await call(`/api/entities/Order/${order.id}`, { as: A }); check('owner reads own order', r.status === 200 && r.body.id === order.id, r)
r = await call(`/api/entities/Order/${order.id}`, { as: B }); check('other buyer cannot read it', r.status === 404, r)
r = await patch(order.id, B, { gift: { message: 'pwned' } }); check('other buyer cannot change it', r.status === 404, r)
r = await call('/api/entities/Order', { as: B }); check("other buyer's list doesn't include it", r.status === 200 && !r.body.some((o: { id: string }) => o.id === order.id), r)
r = await call('/api/entities/Order?sort=-created_date', { as: A }); check('owner list includes it', r.status === 200 && r.body.some((o: { id: string }) => o.id === order.id), r)
r = await call(`/api/entities/Order?where=${encodeURIComponent(JSON.stringify({ created_by: 'wishly-test-b@example.com' }))}`, { as: A })
check('filter cannot widen to another buyer', r.status === 400 || (r.status === 200 && r.body.every((o: { created_by: string }) => o.created_by === 'wishly-test-a@example.com')), r)
r = await call(`/api/entities/Order?where=${encodeURIComponent(JSON.stringify({ constructor: 'x' }))}`, { as: A }); check('built-in names refused as filters', r.status === 400, r)
r = await call(`/api/entities/Order?where=${encodeURIComponent(JSON.stringify({ status: { $ne: 'x' } }))}`, { as: A }); check('operator filters refused', r.status === 400, r)
r = await patch(order.id, A, { gift: { message: 'Happy birthday', from_name: 'A', opened_count: 0 }, status: 'approved', song: { audio_url: 'x' } })
check('owner updates allowed field', r.status === 200 && r.body.gift?.message === 'Happy birthday', r)
check('owner cannot set status or song', r.body.status === 'in_production' && r.body.song == null, r.body)

// Limits
r = await patch(order.id, A, { recipient: { name: 'x'.repeat(81) } }); check('field limits enforced', r.status === 400, r)
r = await patch(order.id, A, { cover: 99 }); check('number limits enforced', r.status === 400, r)
r = await patch(order.id, A, { memories: { made_up: 'x'.repeat(6000) } }); check('unknown nested fields still limited', r.status === 400, r)
r = await patch(order.id, A, { occasion: 'x'.repeat(6000) }); check('fields without their own limit are limited', r.status === 400, r)
r = await post('/api/entities/Order', A, { ...brief, memories: { memory: 'x'.repeat(70_000) } }); check('huge body refused', r.status === 413, r)
r = await call('/api/entities/Purchase', { as: A }); check('Purchase not exposed', r.status === 404, r)

// Song links: only a song's own file is ever signed, never text a buyer typed
const planted = `${BUCKET_URL}orders/${order.id}/anything.mp3`
r = await patch(order.id, A, { gift: { message: planted, from_name: planted } })
check('buyer-typed bucket address is not signed', r.status === 200 && r.body.gift.message === planted && !JSON.stringify(r.body).includes('X-Goog-Signature'), r.body?.gift)

// Functions
r = await post('/api/fn/getCredits', undefined, {}); check('getCredits signed out', r.status === 200 && r.body.songs_left === 0, r)
r = await post('/api/fn/getCredits', A, {}); check('getCredits signed in', r.status === 200 && r.body.required === true, r)
r = await post('/api/fn/nope', A, {}); check('unknown function 404', r.status === 404, r)
r = await post('/api/fn/constructor', A, {}); check('prototype names not callable', r.status === 404, r)
// Account b has never paid (account a has test purchases), so its order can't start.
const unpaid = (await post('/api/entities/Order', B, brief)).body
r = await post('/api/fn/startSong', B, { order_id: unpaid.id }); check('startSong without paying is refused', r.status >= 400 && r.status < 500, r)
r = await post('/api/fn/startSong', B, { order_id: order.id }); check("startSong on someone else's order refused", r.status === 404 || r.status === 403, r)
r = await post('/api/fn/makeSong', B, { order_id: order.id }); check("makeSong on someone else's order refused", r.status === 404, r)
r = await post('/api/fn/approveSong', A, { order_id: order.id }); check('approve unsung song refused', r.status >= 400 && r.status < 500, r)
r = await post('/api/tasks/makeSong', A, { user: { id: 'x', email: 'wishly-test-a@example.com' }, body: { order_id: order.id } }); check('task endpoint refuses buyers', r.status === 403, r)
r = await post('/api/fn/getGift', undefined, { token: 'zzzzzzzzzzzzzzzz' }); check('unknown gift 404', r.status === 404, r)
r = await call('/api/fn/razorpayWebhook', { method: 'POST', body: '{"event":"payment.captured"}', headers: { 'x-razorpay-signature': 'nope' } }); check('webhook with a bad signature refused', r.status === 400 || r.status === 503, r)
r = await post('/api/fn/recordPurchase', A, { signed: 'a.b.c' }); check('errors stay generic', r.status >= 400 && !/googleapis|firestore|projects\//i.test(JSON.stringify(r.body)), r)

let failed = 0
for (const [name, ok, detail] of results) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  -> ${detail}` : ''}`); if (!ok) failed++ }
console.log(`\n${results.length - failed} passed, ${failed} failed`)
if (failed) Deno.exit(1)

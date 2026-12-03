// Wishly's API on Cloud Run (scales to zero: no requests, no instances, no
// cost). It runs the backend functions in base44/functions unchanged, on
// Google Cloud instead of Base44 (server/shim stands in for Base44's SDK), and
// gives the app its own orders. Firebase Hosting sends trywishly.co/api/* here.
//
//   POST /api/fn/<name>              a backend function (makeSong: queued, see below)
//   GET  /api/entities/Order         the buyer's orders (?sort=-created_date&where={...})
//   GET  /api/entities/Order/<id>    one of them
//   POST /api/entities/Order         a new order
//   PATCH /api/entities/Order/<id>   change what the buyer may change
//   POST /api/tasks/makeSong         Cloud Tasks only: sing a song (minutes)
//   GET  /api/health
//
// Security: buyers are checked by their Firebase ID token (lib/auth.ts); the
// Order rules and field limits come from base44/entities/order.jsonc
// (lib/schema.ts); bodies are size-capped; each instance rate-limits each
// buyer; song audio links are signed per answer (lib/storage.ts).
import { Unverified, fromCloudTasks, userFromToken, type User } from './lib/auth.ts'
import { NotFound, collection, sortRows } from './lib/firestore.ts'
import { appWritable, checkRecord, loadSchemas, withDefaults } from './lib/schema.ts'
import { signSongs, signedUrl, songObject } from './lib/storage.ts'
import { enqueue, type Job } from './lib/tasks.ts'
import { setCaller, useSchemas } from './shim/sdk.ts'

import appleNotify from '../base44/functions/appleNotify/entry.ts'
import approveSong from '../base44/functions/approveSong/entry.ts'
import deleteAccount from '../base44/functions/deleteAccount/entry.ts'
import getCredits from '../base44/functions/getCredits/entry.ts'
import getGift from '../base44/functions/getGift/entry.ts'
import makeSong from '../base44/functions/makeSong/entry.ts'
import previewLyrics from '../base44/functions/previewLyrics/entry.ts'
import razorpayCancel from '../base44/functions/razorpayCancel/entry.ts'
import razorpayOrder from '../base44/functions/razorpayOrder/entry.ts'
import razorpayPaid from '../base44/functions/razorpayPaid/entry.ts'
import razorpayWebhook from '../base44/functions/razorpayWebhook/entry.ts'
import recordPurchase from '../base44/functions/recordPurchase/entry.ts'
import saveDevice from '../base44/functions/saveDevice/entry.ts'
import startSong from '../base44/functions/startSong/entry.ts'
import suggestSpelling from '../base44/functions/suggestSpelling/entry.ts'

type Handler = (req: Request) => Promise<Response>
const FUNCTIONS: Record<string, Handler> = {
  appleNotify, approveSong, deleteAccount, getCredits, getGift, makeSong, previewLyrics,
  razorpayCancel, razorpayOrder, razorpayPaid, razorpayWebhook, recordPurchase, saveDevice, startSong, suggestSpelling,
}
// Webhooks are signed by Apple or Razorpay and can be larger.
const WEBHOOKS = new Set(['appleNotify', 'razorpayWebhook'])
const MAX_BODY = 64 * 1024, MAX_WEBHOOK_BODY = 512 * 1024
// Orders one account can hold (and the most one list returns).
const MAX_ORDERS = 200

// Gift links sent from the iPhone app while it's still on Base44 open here
// too: a token this database doesn't know is asked of Base44's getGift.
// Remove once the iPhone app has moved (WISHLY_BASE44_GIFT unset).
const BASE44_GIFT = Deno.env.get('WISHLY_BASE44_GIFT') ?? ''

// The website's own addresses (and the local web preview) may call from a browser.
const ORIGINS = new Set(['https://app.trywishly.co', 'https://trywishly-app.web.app', 'https://trywishly-app.firebaseapp.com', 'https://trywishly.co', 'https://www.trywishly.co', 'https://trywishly.web.app', 'https://trywishly.firebaseapp.com', ...(Deno.env.get('WISHLY_DEV_ORIGINS') ?? '').split(',').filter(Boolean)])

const schemas = await loadSchemas()
useSchemas(schemas)
const Orders = collection('Order')

const SECURITY_HEADERS = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
}

class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message)
  }
}

const json = (status: number, body: unknown) => Response.json(body, { status })

// A few requests a second per buyer per instance is plenty; this stops one
// account hammering the API (the backend functions also cap the costly ones).
const recent = new Map<string, number[]>()
function rateLimit(key: string, perMinute: number) {
  const now = Date.now()
  const hits = (recent.get(key) ?? []).filter((t) => now - t < 60_000)
  if (hits.length >= perMinute) throw new HttpError(429, 'Too many requests. Wait a minute and try again.')
  hits.push(now)
  recent.delete(key)
  recent.set(key, hits)
  // Forget the longest-quiet callers first, never everyone at once.
  if (recent.size > 10_000) for (const k of [...recent.keys()].slice(0, 1_000)) recent.delete(k)
}

// The caller's address as Google saw it. Google's front end appends the
// connecting address to X-Forwarded-For, so entries before it (which a caller
// can make up) are ignored. Through Firebase Hosting (checked 2 Dec 2026) the
// header is "<buyer>, <Hosting's Google proxy, 66.249.x>" and Hosting drops
// anything the caller sent; called directly it's "<anything>, <caller>".
function clientIp(req: Request) {
  const hops = (req.headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const last = hops.at(-1) ?? '?'
  return /^66\.249\./.test(last) && hops.length > 1 ? hops.at(-2)! : last
}

// What the buyer sees of an order: its song as a signed link (its own file
// only), and not the backend's internal error notes.
// deno-lint-ignore no-explicit-any
async function present(records: any[]) {
  for (const r of records) if (r?.name_check?.error) r.name_check = { ...r.name_check, error: undefined }
  await signSongs(records)
  return records
}

async function readBody(req: Request, max: number): Promise<Uint8Array<ArrayBuffer>> {
  const declared = Number(req.headers.get('content-length') ?? 0)
  if (declared > max) throw new HttpError(413, 'Too large')
  const reader = req.body?.getReader()
  if (!reader) return new Uint8Array(0)
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > max) throw new HttpError(413, 'Too large')
    parts.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

async function caller(req: Request): Promise<User | null> {
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!token) return null
  try {
    return await userFromToken(token)
  } catch (e) {
    if (e instanceof Unverified) throw new HttpError(403, 'Confirm your email first: open the link we sent you.', 'verify_email')
    throw new HttpError(401, 'Sign in again')
  }
}

// A backend function, given a fresh request carrying the checked body and caller.
async function runFunction(name: string, req: Request, user: User | null, body: Uint8Array<ArrayBuffer>): Promise<Response> {
  const headers = new Headers({ 'content-type': req.headers.get('content-type') ?? 'application/json' })
  // Webhook signatures are checked by the functions themselves.
  for (const h of ['x-razorpay-signature', 'x-razorpay-event-id']) {
    const v = req.headers.get(h)
    if (v) headers.set(h, v)
  }
  const inner = new Request(`http://wishly.internal/${name}`, { method: 'POST', headers, body: body.length ? body : '{}' })
  if (user) setCaller(inner, user)
  return await FUNCTIONS[name](inner)
}

async function fn(name: string, req: Request): Promise<Response> {
  if (!Object.hasOwn(FUNCTIONS, name)) throw new HttpError(404, 'No such function')
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST')
  const webhook = WEBHOOKS.has(name)
  const body = await readBody(req, webhook ? MAX_WEBHOOK_BODY : MAX_BODY)
  const user = webhook ? null : await caller(req)
  rateLimit(user ? `u:${user.id}` : `ip:${clientIp(req)}`, webhook ? 600 : 120)

  // Making a song takes minutes: queue it, answer straight away. The app
  // doesn't wait for this answer; it watches the order.
  if (name === 'makeSong') {
    if (!user) throw new HttpError(401, 'Sign in first')
    const parsed = JSON.parse(new TextDecoder().decode(body) || '{}')
    if (typeof parsed?.order_id !== 'string') throw new HttpError(400, 'Send the order to sing')
    const order = await Orders.get(parsed.order_id)
    if (order.created_by !== user.email) throw new NotFound()
    if (order.status !== 'in_production') throw new HttpError(409, 'Start the song first')
    // One job per version and run: sending the same request twice queues it once
    const version = order.song_version || 0
    const runs = order.making?.version === version ? order.making?.runs || 0 : 0
    // (Within 10 minutes: a retry after that goes through even if no run started.)
    await enqueue('makeSong', { user, body: { order_id: order.id } } satisfies Job, `${order.id}-v${version}-r${runs}-${Math.floor(Date.now() / 600_000)}`)
    return json(202, { queued: true })
  }

  const res = await runFunction(name, req, user, body)
  if (name === 'getGift' && res.status === 404 && BASE44_GIFT) {
    const old = await fetch(BASE44_GIFT, { method: 'POST', headers: { 'content-type': 'application/json' }, body })
    if (old.ok) return json(200, await old.json())
  }
  if (!res.ok) return res
  // Answers that carry a song: an order (startSong, approveSong), or a gift.
  if (name === 'startSong' || name === 'approveSong') return json(res.status, (await present([await res.json()]))[0])
  if (name === 'getGift') {
    const gift = await res.json()
    const url = gift?.audio_url
    // getGift answers only from an approved order's own song (server-written).
    const object = typeof url === 'string' ? songObject(url.match(/\/orders\/([A-Za-z0-9_-]+)\//)?.[1], url) : null
    return json(res.status, { ...gift, audio_url: object ? await signedUrl(object) : null })
  }
  return res
}

async function task(name: string, req: Request): Promise<Response> {
  if (!(await fromCloudTasks(req))) throw new HttpError(403, 'Cloud Tasks only')
  if (name !== 'makeSong') throw new HttpError(404, 'No such task')
  const job = JSON.parse(new TextDecoder().decode(await readBody(req, MAX_BODY))) as Job
  const res = await runFunction(name, req, job.user, new TextEncoder().encode(JSON.stringify(job.body)))
  console.log(JSON.stringify({ message: 'makeSong task', order: (job.body as { order_id?: string })?.order_id, status: res.status }))
  // Never ask Cloud Tasks to retry: makeSong keeps its own count of runs.
  return json(200, { status: res.status })
}

// The app's orders: Base44's Order rules (only your own, created_by = your
// email; never the server-only fields), checked against order.jsonc.
async function orders(req: Request, id: string | undefined): Promise<Response> {
  const user = await caller(req)
  if (!user) throw new HttpError(401, 'Sign in first')
  rateLimit(`u:${user.id}`, 120)
  const schema = schemas.Order
  const mine = async (orderId: string) => {
    const o = await Orders.get(orderId)
    if (o.created_by !== user.email) throw new NotFound()
    return o
  }

  if (req.method === 'GET' && !id) {
    const url = new URL(req.url)
    const where = JSON.parse(url.searchParams.get('where') || '{}')
    if (!where || typeof where !== 'object' || Array.isArray(where)) throw new HttpError(400, 'Bad filter')
    for (const [k, v] of Object.entries(where)) {
      if (!Object.hasOwn(schema.properties, k) || (v !== null && typeof v === 'object')) throw new HttpError(400, 'Bad filter')
    }
    const rows = await Orders.filter({ ...where, created_by: user.email }, { limit: MAX_ORDERS })
    return json(200, await present(sortRows(rows, url.searchParams.get('sort') ?? undefined)))
  }
  if (req.method === 'GET' && id) return json(200, (await present([await mine(id)]))[0])

  const data = JSON.parse(new TextDecoder().decode(await readBody(req, MAX_BODY)) || '{}')
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError(400, 'Send an object')
  const writable = appWritable(schema, data)

  if (req.method === 'POST' && !id) {
    const record = withDefaults(schema, writable)
    const problem = checkRecord(schema, record, true)
    if (problem) throw new HttpError(400, problem)
    if ((await Orders.filter({ created_by: user.email }, { limit: MAX_ORDERS })).length >= MAX_ORDERS) {
      throw new HttpError(429, 'You’ve reached the most songs one account can hold. Write to hello@trywishly.co.')
    }
    return json(200, (await present([await Orders.create({ ...record, created_by: user.email })]))[0])
  }
  if ((req.method === 'PATCH' || req.method === 'PUT') && id) {
    await mine(id)
    const problem = checkRecord(schema, writable, false)
    if (problem) throw new HttpError(400, problem)
    return json(200, (await present([await Orders.update(id, writable)]))[0])
  }
  throw new HttpError(405, 'Not allowed')
}

function cors(req: Request, headers: Headers) {
  const origin = req.headers.get('origin')
  if (origin && ORIGINS.has(origin)) {
    headers.set('access-control-allow-origin', origin)
    headers.set('vary', 'origin')
    headers.set('access-control-allow-headers', 'authorization, content-type')
    headers.set('access-control-allow-methods', 'GET, POST, PATCH, PUT')
    headers.set('access-control-max-age', '3600')
  }
}

async function route(req: Request): Promise<Response> {
  const { pathname } = new URL(req.url)
  if (pathname === '/api/health') return json(200, { ok: true })
  let m = pathname.match(/^\/api\/fn\/([A-Za-z]+)$/)
  if (m) return await fn(m[1], req)
  m = pathname.match(/^\/api\/entities\/Order(?:\/([A-Za-z0-9_-]{1,64}))?$/)
  if (m) return await orders(req, m[1])
  m = pathname.match(/^\/api\/tasks\/([A-Za-z]+)$/)
  if (m && req.method === 'POST') return await task(m[1], req)
  throw new HttpError(404, 'Not found')
}

Deno.serve({ port: Number(Deno.env.get('PORT') ?? 8080) }, async (req) => {
  if (req.method === 'OPTIONS') {
    const headers = new Headers(SECURITY_HEADERS)
    cors(req, headers)
    return new Response(null, { status: 204, headers })
  }
  let res: Response
  try {
    res = await route(req)
  } catch (e) {
    if (e instanceof HttpError) res = json(e.status, { error: e.message, ...(e.code ? { code: e.code } : {}) })
    else if (e instanceof NotFound) res = json(404, { error: 'Not found' })
    else if (e instanceof SyntaxError) res = json(400, { error: 'Bad JSON' })
    else {
      console.error(JSON.stringify({ severity: 'ERROR', message: 'unhandled', path: new URL(req.url).pathname, error: String((e as Error)?.stack ?? e) }))
      res = json(500, { error: 'Something went wrong. Try again in a moment.' })
    }
  }
  const headers = new Headers(res.headers)
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v)
  cors(req, headers)
  return new Response(res.body, { status: res.status, headers })
})

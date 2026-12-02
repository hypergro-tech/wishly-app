// Song audio in Cloud Storage. The bucket is private (public access is
// blocked): the app and the gift page get short-lived signed links, made as
// they're sent out (signAudioUrls). Each order's files live under
// orders/<order id>/, so deleting an order deletes its audio too.
import { BUCKET, SERVICE_ACCOUNT, google } from './gcp.ts'

const PUBLIC_BASE = `https://storage.googleapis.com/${BUCKET}/`
const LINK_SECONDS = 6 * 60 * 60 // a gift page or song left open for hours still plays

// Base44's UploadFile: saves the file and returns where it lives (not a public link).
export async function uploadFile(file: File): Promise<{ file_url: string }> {
  // makeSong names files wishly-<order id>-v<version>.mp3.
  const order = file.name.match(/^wishly-([A-Za-z0-9_-]{1,64})-v\d+\.mp3$/)?.[1]
  const object = `${order ? `orders/${order}` : 'files'}/${crypto.randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]/g, '_')}`
  await google(`https://storage.googleapis.com/upload/storage/v1/b/${BUCKET}/o?uploadType=media&name=${encodeURIComponent(object)}`, {
    method: 'POST',
    headers: { 'content-type': file.type || 'application/octet-stream', 'cache-control': 'private, max-age=31536000' },
    body: await file.arrayBuffer(),
  })
  return { file_url: PUBLIC_BASE + object }
}

// Removes every file of an order (its song audio, all versions).
export async function deleteOrderFiles(orderId: string) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(orderId)) return
  const res = await google(`https://storage.googleapis.com/storage/v1/b/${BUCKET}/o?prefix=${encodeURIComponent(`orders/${orderId}/`)}&fields=items(name)`)
  const { items = [] } = await res.json()
  for (const { name } of items as { name: string }[]) {
    await google(`https://storage.googleapis.com/storage/v1/b/${BUCKET}/o/${encodeURIComponent(name)}`, { method: 'DELETE' }).catch(() => {})
  }
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const rfc3986 = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())

// Signed links are reused for an hour, so a busy screen doesn't sign each time.
const links = new Map<string, { url: string; until: number }>()

// A V4 signed GET link, signed by this service's account through IAM (no key file).
export async function signedUrl(object: string): Promise<string> {
  const hit = links.get(object)
  if (hit && hit.until > Date.now()) return hit.url
  const now = new Date()
  const datetime = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const date = datetime.slice(0, 8)
  const scope = `${date}/auto/storage/goog4_request`
  const query = [
    ['X-Goog-Algorithm', 'GOOG4-RSA-SHA256'],
    ['X-Goog-Credential', `${SERVICE_ACCOUNT}/${scope}`],
    ['X-Goog-Date', datetime],
    ['X-Goog-Expires', String(LINK_SECONDS)],
    ['X-Goog-SignedHeaders', 'host'],
  ].map(([k, v]) => `${rfc3986(k)}=${rfc3986(v)}`).sort().join('&')
  const resource = `/${BUCKET}/${object.split('/').map(rfc3986).join('/')}`
  const canonical = ['GET', resource, query, 'host:storage.googleapis.com', '', 'host', 'UNSIGNED-PAYLOAD'].join('\n')
  const digest = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical)))
  const toSign = ['GOOG4-RSA-SHA256', datetime, scope, digest].join('\n')
  const res = await google(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${SERVICE_ACCOUNT}:signBlob`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ payload: btoa(toSign) }),
  })
  const { signedBlob } = await res.json()
  const signature = hex(Uint8Array.from(atob(signedBlob), (c) => c.charCodeAt(0)).buffer)
  const url = `https://storage.googleapis.com${resource}?${query}&X-Goog-Signature=${signature}`
  links.set(object, { url, until: Date.now() + 60 * 60 * 1000 })
  if (links.size > 5000) links.clear()
  return url
}

// The stored address of an order's song, as a bucket object name, only if it
// really is that order's file (orders/<order id>/...). `song` can only be
// written by the backend, and the folder check means a record can never get
// another order's file signed.
export function songObject(orderId: unknown, url: unknown): string | null {
  if (typeof orderId !== 'string' || typeof url !== 'string' || !url.startsWith(PUBLIC_BASE)) return null
  const object = url.slice(PUBLIC_BASE.length)
  return object.startsWith(`orders/${orderId}/`) && /^[A-Za-z0-9._/-]+$/.test(object) && !object.includes('..') ? object : null
}

// Signs the song in each order record (and nothing else). At most `max` per answer.
// deno-lint-ignore no-explicit-any
export async function signSongs(records: any[], max = 100) {
  let n = 0
  for (const r of records) {
    const object = songObject(r?.id, r?.song?.audio_url)
    if (!object) continue
    if (++n > max) break
    r.song = { ...r.song, audio_url: await signedUrl(object) }
  }
}

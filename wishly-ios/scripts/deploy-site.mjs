// Publishes site/ (homepage, blog, policies, gift page, and the web app in
// site/app/ from scripts/build-web.sh) to Firebase Hosting, site `trywishly`
// (https://trywishly.web.app, and trywishly.co once its DNS points there).
// Uses your gcloud login, so no Firebase CLI login is needed:
//   sh scripts/build-web.sh && node scripts/deploy-site.mjs
// Hosting is free at Wishly's size and has no servers to pay for when idle.
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'

const PROJECT = 'hypergro-deployment-vibes'
const SITE = process.env.WISHLY_HOSTING_SITE ?? 'trywishly'
const ROOT = new URL('../site/', import.meta.url).pathname
const HOSTING = 'https://firebasehosting.googleapis.com/v1beta1'

const YEAR = 'public, max-age=31536000, immutable'
const config = {
  // Every page: no sniffing, no framing by other sites, no camera/mic/location.
  headers: [
    {
      glob: '**',
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Frame-Options': 'SAMEORIGIN',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
        'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
        // Only Wishly may frame its pages; no plugins; no <base> tricks. Scripts
        // aren't restricted here (Razorpay's checkout and Firebase sign-in load their own).
        'Content-Security-Policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
      },
    },
    // Pages: always check for a new version.
    { glob: '**/*.html', headers: { 'Cache-Control': 'no-cache' } },
    { glob: '/app/', headers: { 'Cache-Control': 'no-cache' } },
    // The app's code and files have content hashes in their names: cache for a year.
    { glob: '/app/_expo/**', headers: { 'Cache-Control': YEAR } },
    { glob: '/app/assets/**', headers: { 'Cache-Control': YEAR } },
    // Homepage photos and example songs: a day.
    { glob: '/home/**', headers: { 'Cache-Control': 'public, max-age=86400' } },
    { glob: '/covers/**', headers: { 'Cache-Control': 'public, max-age=86400' } },
  ],
  rewrites: [
    // Wishly's API (Cloud Run, scales to zero).
    { glob: '/api/**', run: { serviceId: 'wishly-api', region: 'us-central1' } },
    // The web app: any of its screens loads its page.
    { glob: '/app', path: '/app/index.html' },
    { glob: '/app/**', path: '/app/index.html' },
    // Everything else: the homepage, which also shows /gift/<token> and sends
    // old addresses to the right page.
    { glob: '**', path: '/index.html' },
  ],
}

const token = execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim()
async function api(method, url, body, raw) {
  const res = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      'x-goog-user-project': PROJECT,
      'content-type': raw ? 'application/octet-stream' : 'application/json',
    },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${text.slice(0, 400)}`)
  return text ? JSON.parse(text) : {}
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name === '.DS_Store' || name.startsWith('.')) return []
    const full = join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

const files = walk(ROOT)
if (!files.some((f) => f.endsWith('app/index.html'))) {
  console.error('site/app/ is missing: run sh scripts/build-web.sh first.')
  process.exit(1)
}

const byHash = new Map()
const manifest = {}
for (const f of files) {
  const gz = gzipSync(readFileSync(f), { level: 9 })
  const hash = createHash('sha256').update(gz).digest('hex')
  manifest['/' + relative(ROOT, f).split('\\').join('/')] = hash
  byHash.set(hash, gz)
}

const version = await api('POST', `${HOSTING}/sites/${SITE}/versions`, { config })
console.log(`Version ${version.name.split('/').pop()}: ${files.length} files`)

const entries = Object.entries(manifest)
for (let i = 0; i < entries.length; i += 1000) {
  const chunk = Object.fromEntries(entries.slice(i, i + 1000))
  const { uploadRequiredHashes = [], uploadUrl } = await api('POST', `${HOSTING}/${version.name}:populateFiles`, { files: chunk })
  let n = 0
  for (const hash of uploadRequiredHashes) {
    await api('POST', `${uploadUrl}/${hash}`, null, byHash.get(hash))
    n++
  }
  console.log(`Uploaded ${n} new or changed files`)
}

await api('PATCH', `${HOSTING}/${version.name}?update_mask=status`, { status: 'FINALIZED' })
await api('POST', `${HOSTING}/sites/${SITE}/releases?versionName=${encodeURIComponent(version.name)}`, {})
console.log(`Live: https://${SITE}.web.app`)

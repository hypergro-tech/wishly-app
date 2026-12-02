// Publishes Wishly's two websites to Firebase Hosting, using your gcloud login
// (no Firebase CLI login needed):
//   landing  site/      -> site `trywishly`       trywishly.co: homepage, blog, policies, gift page
//   app      dist-app/  -> site `trywishly-app`   app.trywishly.co: the Wishly web app
//   node scripts/deploy-site.mjs landing|app|all      (default: all)
// Build the app first: sh scripts/build-web.sh
// WISHLY_APP_URL: where trywishly.co/app sends people (default https://app.trywishly.co).
// Hosting is free at Wishly's size and has no servers to pay for when idle.
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'

const PROJECT = 'hypergro-deployment-vibes'
const HOSTING = 'https://firebasehosting.googleapis.com/v1beta1'
const APP_URL = (process.env.WISHLY_APP_URL ?? 'https://app.trywishly.co').replace(/\/$/, '')
const YEAR = 'public, max-age=31536000, immutable'
const API = { glob: '/api/**', run: { serviceId: 'wishly-api', region: 'us-central1' } }

// Every page: no sniffing, no framing by other sites, no camera/mic/location.
const SECURITY = {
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
}

const SITES = {
  landing: {
    site: process.env.WISHLY_LANDING_SITE ?? 'trywishly',
    root: new URL('../site/', import.meta.url).pathname,
    config: {
      headers: [
        SECURITY,
        { glob: '**/*.html', headers: { 'Cache-Control': 'no-cache' } },
        { glob: '/home/**', headers: { 'Cache-Control': 'public, max-age=86400' } },
        { glob: '/covers/**', headers: { 'Cache-Control': 'public, max-age=86400' } },
        { glob: '/wishly/**', headers: { 'Cache-Control': 'public, max-age=86400' } },
      ],
      // The app moved to its own address; old links (blog buttons, shared links) follow it.
      redirects: [
        { glob: '/app', statusCode: 301, location: `${APP_URL}/` },
        { regex: '^/app/(?P<rest>.*)$', statusCode: 301, location: `${APP_URL}/:rest` },
      ],
      rewrites: [
        API,
        // The homepage, which also shows /gift/<token> and sends old addresses to the right page.
        { glob: '**', path: '/index.html' },
      ],
    },
    check: (files) => files.some((f) => f.endsWith('/index.html')),
  },
  app: {
    site: process.env.WISHLY_APP_SITE ?? 'trywishly-app',
    root: new URL('../dist-app/', import.meta.url).pathname,
    config: {
      headers: [
        SECURITY,
        { glob: '**/*.html', headers: { 'Cache-Control': 'no-cache' } },
        { glob: '/', headers: { 'Cache-Control': 'no-cache' } },
        { glob: '/manifest.webmanifest', headers: { 'Cache-Control': 'no-cache' } },
        // The app's code and files have content hashes in their names: cache for a year.
        { glob: '/_expo/**', headers: { 'Cache-Control': YEAR } },
        { glob: '/assets/**', headers: { 'Cache-Control': YEAR } },
      ],
      rewrites: [
        API,
        // Any screen (/create, /song/<id>, ...) loads the app's page.
        { glob: '**', path: '/index.html' },
      ],
    },
    check: (files) => files.some((f) => f.endsWith('/index.html')) && files.some((f) => f.includes('/_expo/')),
  },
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

async function publish(name) {
  const { site, root, config, check } = SITES[name]
  if (!existsSync(root)) throw new Error(`${root} is missing${name === 'app' ? ': run sh scripts/build-web.sh first' : ''}`)
  const files = walk(root)
  if (!check(files)) throw new Error(`${root} doesn't look complete${name === 'app' ? ': run sh scripts/build-web.sh first' : ''}`)

  const byHash = new Map()
  const manifest = {}
  for (const f of files) {
    const gz = gzipSync(readFileSync(f), { level: 9 })
    const hash = createHash('sha256').update(gz).digest('hex')
    manifest['/' + relative(root, f).split('\\').join('/')] = hash
    byHash.set(hash, gz)
  }

  const version = await api('POST', `${HOSTING}/sites/${site}/versions`, { config })
  const entries = Object.entries(manifest)
  let uploaded = 0
  for (let i = 0; i < entries.length; i += 1000) {
    const chunk = Object.fromEntries(entries.slice(i, i + 1000))
    const { uploadRequiredHashes = [], uploadUrl } = await api('POST', `${HOSTING}/${version.name}:populateFiles`, { files: chunk })
    for (const hash of uploadRequiredHashes) {
      await api('POST', `${uploadUrl}/${hash}`, null, byHash.get(hash))
      uploaded++
    }
  }
  await api('PATCH', `${HOSTING}/${version.name}?update_mask=status`, { status: 'FINALIZED' })
  await api('POST', `${HOSTING}/sites/${site}/releases?versionName=${encodeURIComponent(version.name)}`, {})
  console.log(`${name}: ${files.length} files (${uploaded} new or changed) live at https://${site}.web.app`)
}

const which = process.argv[2] ?? 'all'
if (!['landing', 'app', 'all'].includes(which)) throw new Error('Use: landing, app or all')
// The app first, so the landing site never sends people to an app that isn't there yet.
for (const name of which === 'all' ? ['app', 'landing'] : [which]) await publish(name)

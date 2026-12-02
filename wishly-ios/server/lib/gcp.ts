// Where Wishly runs on Google Cloud, and how the server talks to Google's APIs.
// On Cloud Run the service account's access token comes from the metadata
// server (no keys anywhere). On a laptop, set GCP_ACCESS_TOKEN to
// `gcloud auth print-access-token` to run against the real project.

export const PROJECT = Deno.env.get('GOOGLE_CLOUD_PROJECT') ?? 'hypergro-deployment-vibes'
export const PROJECT_NUMBER = Deno.env.get('GOOGLE_CLOUD_PROJECT_NUMBER') ?? '284578731712'
export const REGION = Deno.env.get('WISHLY_REGION') ?? 'us-central1'
export const DATABASE = Deno.env.get('WISHLY_DATABASE') ?? 'wishly'
export const BUCKET = Deno.env.get('WISHLY_BUCKET') ?? `wishly-songs-${PROJECT}`
export const QUEUE = Deno.env.get('WISHLY_QUEUE') ?? 'wishly-songs'
// The Identity Platform tenant that holds Wishly's users (separate from any
// other app's users in this project).
export const TENANT = Deno.env.get('WISHLY_TENANT') ?? 'wishly-fe3oi'
// This service's own address (Cloud Run's deterministic URL), for song jobs.
export const SELF_URL = Deno.env.get('WISHLY_SELF_URL') ?? `https://wishly-api-${PROJECT_NUMBER}.${REGION}.run.app`
export const SERVICE_ACCOUNT = Deno.env.get('WISHLY_SERVICE_ACCOUNT') ?? `wishly-api@${PROJECT}.iam.gserviceaccount.com`

const METADATA = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default'
let cached: { token: string; until: number } | null = null

export async function accessToken(): Promise<string> {
  const local = Deno.env.get('GCP_ACCESS_TOKEN')
  if (local) return local
  if (cached && cached.until > Date.now() + 60_000) return cached.token
  const res = await fetch(`${METADATA}/token`, { headers: { 'Metadata-Flavor': 'Google' } })
  if (!res.ok) throw new Error(`metadata token: ${res.status}`)
  const { access_token, expires_in } = await res.json()
  cached = { token: access_token, until: Date.now() + expires_in * 1000 }
  return access_token
}

export class GoogleError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

// A Google API call as this service. Throws GoogleError on a non-2xx answer.
export async function google(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('authorization', `Bearer ${await accessToken()}`)
  if (Deno.env.get('GCP_ACCESS_TOKEN')) headers.set('x-goog-user-project', PROJECT)
  const res = await fetch(url, { ...init, headers })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    // Details go to the logs only: a message can reach the app through a
    // function that returns its error's text.
    console.error(JSON.stringify({ severity: 'ERROR', message: 'google api', method: init.method ?? 'GET', url: url.split('?')[0], status: res.status, body: text.slice(0, 500) }))
    throw new GoogleError('Something went wrong. Try again in a moment.', res.status >= 500 ? 502 : res.status)
  }
  return res
}

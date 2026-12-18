// The app's connection to Wishly's own backend on Google Cloud (server/main.ts),
// used when EXPO_PUBLIC_BACKEND=gcp. It offers the same small surface the
// screens use from Base44's SDK, so they don't change:
//   functions.invoke(name, body) -> { data }      POST /api/fn/<name>
//   entities.Order.list/filter/get/create/update  /api/entities/Order
// Sign-in is Firebase Authentication (Identity Platform), in Wishly's own
// tenant; each request carries the signed-in buyer's ID token.
import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  initializeAuth,
  type Auth,
} from 'firebase/auth'
import { Platform } from 'react-native'

// Public settings (not secrets: every Firebase website shows these). The API
// key only works for sign-in, and only from Wishly's own addresses.
const CONFIG = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT ?? 'hypergro-deployment-vibes',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? '',
  // Sign-in pop-ups run on the site's own address when it's served by
  // Firebase Hosting (app.trywishly.co, trywishly-app.web.app), so browsers that block
  // third-party storage still finish signing in.
  authDomain:
    Platform.OS === 'web' && typeof window !== 'undefined' && /(^|\.)(trywishly|trywishly-app)\.(co|web\.app|firebaseapp\.com)$/.test(window.location.hostname)
      ? window.location.host
      : `${process.env.EXPO_PUBLIC_FIREBASE_PROJECT ?? 'hypergro-deployment-vibes'}.firebaseapp.com`,
}
const TENANT = process.env.EXPO_PUBLIC_FIREBASE_TENANT ?? 'wishly-fe3oi'
// Same site by default (Firebase Hosting sends /api/* to the API); the local
// web preview points this at the API's own address.
const API = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '') + '/api'

let app: FirebaseApp | null = null
let auth: Auth | null = null

export function firebaseAuth(): Auth {
  if (auth) return auth
  app ??= initializeApp(CONFIG)
  auth = Platform.OS === 'web'
    ? initializeAuth(app, { persistence: browserLocalPersistence, popupRedirectResolver: browserPopupRedirectResolver })
    : getAuth(app)
  auth.tenantId = TENANT
  return auth
}

// An error shaped like Base44's (axios): screens read error.response.data.error.
export class ApiError extends Error {
  response: { status: number; data: { error?: string; code?: string } }
  data: { error?: string; code?: string }
  status: number
  constructor(status: number, data: { error?: string; code?: string }) {
    super(data?.error || `Request failed (${status})`)
    this.status = status
    this.data = data
    this.response = { status, data }
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  const user = firebaseAuth().currentUser
  if (user) headers.authorization = `Bearer ${await user.getIdToken()}`
  if (body !== undefined) headers['content-type'] = 'application/json'
  const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data)
  return data as T
}

type Record_ = any // records are untyped, as with Base44's SDK

const Order = {
  list: (sort?: string) => request<Record_[]>('GET', `/entities/Order${sort ? `?sort=${encodeURIComponent(sort)}` : ''}`),
  filter: (where: Record<string, unknown>, sort?: string) =>
    request<Record_[]>('GET', `/entities/Order?where=${encodeURIComponent(JSON.stringify(where))}${sort ? `&sort=${encodeURIComponent(sort)}` : ''}`),
  get: (id: string) => request<Record_>('GET', `/entities/Order/${encodeURIComponent(id)}`),
  create: (data: Record<string, unknown>) => request<Record_>('POST', '/entities/Order', data),
  update: (id: string, patch: Record<string, unknown>) => request<Record_>('PATCH', `/entities/Order/${encodeURIComponent(id)}`, patch),
}

export function createGcpClient() {
  return {
    entities: { Order },
    functions: {
      invoke: async (name: string, body: object = {}) => ({ data: await request('POST', `/fn/${encodeURIComponent(name)}`, body) }),
    },
  }
}

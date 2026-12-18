// Who is calling.
// - Buyers: a Firebase ID token (Identity Platform) in `Authorization: Bearer`.
//   It must be signed by Google, issued for this project, and belong to the
//   Wishly tenant. An email-and-password account must have confirmed its email
//   (Google and Apple sign-ins already prove the address), because orders and
//   purchases are tied to the email.
// - Song jobs: Cloud Tasks calls /api/tasks/* with a Google OIDC token for this
//   service's own account and audience.
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5.9.6'

import { PROJECT, SELF_URL, SERVICE_ACCOUNT, TENANT, google } from './gcp.ts'

export type User = { id: string; email: string; full_name?: string; role: 'user' }

const FIREBASE_KEYS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'))
const GOOGLE_KEYS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))

export class Unverified extends Error {}

export async function userFromToken(token: string): Promise<User> {
  const { payload } = await jwtVerify(token, FIREBASE_KEYS, {
    issuer: `https://securetoken.google.com/${PROJECT}`,
    audience: PROJECT,
    algorithms: ['RS256'],
    clockTolerance: 30,
  })
  const fb = payload.firebase as { tenant?: string; sign_in_provider?: string } | undefined
  if (fb?.tenant !== TENANT) throw new Error('Not a Wishly account')
  const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : ''
  if (!payload.sub || !email) throw new Error('No email on this account')
  // Every way in must have a confirmed email (Google and Apple confirm theirs):
  // otherwise an account could switch to someone else's address and see their songs.
  if (payload.email_verified !== true) throw new Unverified('Confirm your email first')
  return { id: payload.sub, email, full_name: typeof payload.name === 'string' ? payload.name : undefined, role: 'user' }
}

// A request from Cloud Tasks, made as this service's own account.
export async function fromCloudTasks(req: Request) {
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '')
  if (!token) return false
  try {
    const { payload } = await jwtVerify(token, GOOGLE_KEYS, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: SELF_URL,
      algorithms: ['RS256'],
    })
    return payload.email === SERVICE_ACCOUNT && payload.email_verified === true
  } catch {
    return false
  }
}

// Deletes a Wishly user (Identity Platform, the Wishly tenant only).
export async function deleteUser(uid: string) {
  await google(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:delete`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ localId: uid, tenantId: TENANT }),
  })
}

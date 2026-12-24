// Who is using the app. Nobody needs an account to browse, play examples or
// create a song; sign-in is asked once, when a song is saved.
//
// - Apple / Google: Base44's web sign-in, opened in the system's secure sign-in
//   browser. Base44 sends the login token back in the redirect.
// - Email: one screen for new and returning people. We try to sign in; if that
//   fails we try to create the account, which emails a 6-digit code.
//
// Without a Base44 app ID the on-device demo store plays the same part, so the
// whole flow can be tried on a phone.

import {
  GoogleAuthProvider,
  OAuthProvider,
  createUserWithEmailAndPassword,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth'
import * as Linking from 'expo-linking'
import * as WebBrowser from 'expo-web-browser'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Platform } from 'react-native'

import { forgetUser, identify, track } from '@/lib/analytics'
import { measurePerson } from '@/lib/measure'
import { BASE44_APP_ID, b44, forgetSession, initBase44, isBase44, isGcp, rememberToken, TOKEN_KEY, tokenStore } from './base44Client'
import { firebaseAuth } from './gcpClient'

export type User = { id: string; email: string; full_name?: string }
export type Provider = 'apple' | 'google'

type Session = {
  ready: boolean
  user: User | null
  isBase44: boolean
  signInWithProvider: (provider: Provider) => Promise<boolean>
  continueWithEmail: (email: string, password: string) => Promise<'signed-in' | 'needs-code'>
  confirmCode: (email: string, code: string, password: string) => Promise<void>
  resendCode: (email: string) => Promise<void>
  resetPassword: (email: string) => Promise<void>
  signOut: () => Promise<void>
  deleteAccount: () => Promise<void>
  // Something to finish once sign-in succeeds, e.g. saving the song.
  setAfterSignIn: (fn: ((user: User) => void) | null) => void
  runAfterSignIn: () => void
}

const SessionContext = createContext<Session | null>(null)

export class AuthError extends Error {}

// The website build (trywishly.co/app, EXPO_BASE_URL = '/app') is served from
// the Base44 app's own address, so sign-in starts and ends on the same site.
const WEBSITE = Platform.OS === 'web' && Boolean(process.env.EXPO_BASE_URL)
// Base44's hosted app address, needed for Apple and Google sign-in.
const APP_URL = (WEBSITE ? window.location.origin : process.env.EXPO_PUBLIC_BASE44_APP_URL)?.replace(/\/$/, '')
// Where Base44 sends people back after Apple / Google. Defaults to the app's own
// link (on the web, under the site's base path, e.g. /app/auth); set a web page
// that forwards to it if Base44 only accepts https.
const returnLink = () => Linking.createURL(Platform.OS === 'web' ? `${process.env.EXPO_BASE_URL ?? ''}/auth` : 'auth')

// Wishly's own backend (Google Cloud): Firebase Authentication. An email and
// password account can be used once its email is confirmed (the API checks
// the same), because songs and purchases are tied to the email.
const asUser = (u: FirebaseUser): User => ({ id: u.uid, email: (u.email ?? '').toLowerCase(), full_name: u.displayName ?? undefined })
// Every account needs a confirmed email (Google and Apple confirm theirs).
const confirmed = (u: FirebaseUser | null): u is FirebaseUser => Boolean(u?.emailVerified)
const firebaseCode = (e: unknown) => String((e as { code?: string })?.code ?? '')
// After the confirmation link, Firebase's page offers a way back here.
const linkSettings = () =>
  Platform.OS === 'web' && typeof window !== 'undefined' ? { url: `${window.location.origin}${process.env.EXPO_BASE_URL ?? ''}/` } : undefined
const FIREBASE_REASONS: Record<string, string> = {
  'auth/weak-password': 'Use at least 8 characters for your password.',
  'auth/invalid-email': 'Check your email address.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'auth/network-request-failed': 'Check your connection and try again.',
  'auth/user-disabled': 'This account has been turned off. Write to hello@trywishly.co.',
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups for this site, then try again.',
  'auth/operation-not-allowed': 'That way of signing in isn’t available yet. Use email for now.',
  'auth/account-exists-with-different-credential': 'You signed up another way before. Use that button, or email.',
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const after = useRef<((user: User) => void) | null>(null)
  const latest = useRef<User | null>(null) // The signed-in user, before React re-renders.

  useEffect(() => { measurePerson(user && { id: user.id, email: user.email }) }, [user])

  useEffect(() => {
    ;(async () => {
      await initBase44()
      if (isGcp) {
        const auth = firebaseAuth()
        await auth.authStateReady().catch(() => {})
        const u = auth.currentUser
        if (confirmed(u)) {
          latest.current = asUser(u)
          setUser(latest.current)
          identify(latest.current.id)
        }
        setReady(true)
        return
      }
      // No saved login: skip asking Base44, which would only answer 401.
      if (isBase44 && !(await tokenStore.get())) {
        setReady(true)
        return
      }
      try {
        latest.current = await b44().auth.me()
        setUser(latest.current)
        identify(latest.current?.id)
      } catch {
        setUser(null) // Not signed in yet, or the saved token expired.
      }
      setReady(true)
    })()
  }, [])

  // Web preview: Apple / Google sign-in finishes in another tab (src/app/auth.tsx),
  // which saves the login. Pick it up here as soon as it lands.
  useEffect(() => {
    if (Platform.OS !== 'web' || !isBase44) return
    const onStorage = (e: StorageEvent) => {
      if (e.key === TOKEN_KEY && e.newValue) finish(e.newValue).catch(() => {})
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  async function finish(token: string, signedIn?: User) {
    if (isBase44) {
      b44().auth.setToken(token)
      await rememberToken(token)
    }
    const who = signedIn ?? (await b44().auth.me())
    latest.current = who
    setUser(who)
    identify(who?.id)
    track('signed_in')
  }

  async function login(email: string, password: string) {
    // A rejected login makes the SDK try a browser redirect, so any failure here
    // just means "not signed in".
    const { access_token, user: signedIn } = await b44().auth.loginViaEmailPassword(email.trim(), password)
    if (!access_token) throw new Error('No token')
    await finish(access_token, signedIn)
  }

  function finishFirebase(u: FirebaseUser) {
    latest.current = asUser(u)
    setUser(latest.current)
    identify(latest.current.id)
    track('signed_in')
  }

  async function signInWithProvider(provider: Provider) {
    if (isGcp) {
      const p = provider === 'google' ? new GoogleAuthProvider() : new OAuthProvider('apple.com')
      if (p instanceof OAuthProvider) { p.addScope('email'); p.addScope('name') }
      try {
        const { user: u } = await signInWithPopup(firebaseAuth(), p)
        finishFirebase(u)
        return true
      } catch (e) {
        const code = firebaseCode(e)
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return false
        throw new AuthError(FIREBASE_REASONS[code] ?? 'That didn’t finish signing you in. Try again, or use email.')
      }
    }
    if (!isBase44) {
      const { access_token, user: signedIn } = await b44().auth.signInWithProvider(provider)
      await finish(access_token, signedIn)
      return true
    }
    if (!APP_URL) throw new AuthError('Apple and Google sign-in need EXPO_PUBLIC_BASE44_APP_URL. Use email for now.')
    // Base44 only returns a sign-in to the app's own web address, so on a phone
    // its page there (wishly-ios/site) starts the sign-in and hands it back to
    // wishly://auth. The web preview can be returned to directly.
    const path = provider === 'google' ? '' : `/${provider}`
    const url = Platform.OS === 'web'
      ? `${APP_URL}/api/apps/auth${path}/login?app_id=${BASE44_APP_ID}&from_url=${encodeURIComponent(process.env.EXPO_PUBLIC_AUTH_REDIRECT_URL || returnLink())}`
      : `${APP_URL}/?start=${provider}&app_id=${BASE44_APP_ID}&to=${encodeURIComponent(returnLink())}`
    const result = await WebBrowser.openAuthSessionAsync(url, returnLink())
    if (result.type !== 'success') return false // Closed or cancelled: no message needed.
    const token = Linking.parse(result.url).queryParams?.access_token
    if (typeof token !== 'string') throw new AuthError('That didn’t finish signing you in. Try again, or use email.')
    await finish(token)
    return true
  }

  async function continueWithEmail(email: string, password: string) {
    if (isGcp) {
      const auth = firebaseAuth()
      try {
        const { user: u } = await signInWithEmailAndPassword(auth, email.trim(), password)
        if (confirmed(u)) {
          finishFirebase(u)
          return 'signed-in' as const
        }
        // Signed up before but never confirmed: send the link again.
        await sendEmailVerification(u, linkSettings()).catch(() => {})
        return 'needs-code' as const
      } catch (e) {
        const code = firebaseCode(e)
        // Firebase doesn't say whether the email exists (so nobody can probe
        // for accounts): try making a new one.
        if (!/invalid-credential|user-not-found|wrong-password|invalid-login-credentials/.test(code)) {
          throw new AuthError(FIREBASE_REASONS[code] ?? 'Something went wrong. Try again in a moment.')
        }
      }
      try {
        const { user: u } = await createUserWithEmailAndPassword(auth, email.trim(), password)
        await sendEmailVerification(u, linkSettings())
        return 'needs-code' as const
      } catch (e) {
        const code = firebaseCode(e)
        if (code === 'auth/email-already-in-use') {
          throw new AuthError('That email and password don’t match. Try again, or reset your password. If you signed up with Apple or Google, use that button instead.')
        }
        throw new AuthError(FIREBASE_REASONS[code] ?? 'Something went wrong. Try again in a moment.')
      }
    }
    try {
      await login(email, password)
      return 'signed-in' as const
    } catch {
      // Not signed in: either a new person, or the wrong password.
    }
    try {
      await b44().auth.register({ email: email.trim(), password })
      return 'needs-code' as const
    } catch (error) {
      // Base44 says why a new account was refused (e.g. "Password must be at
      // least 8 characters long"); otherwise the account exists and the
      // password is wrong, or it was made with Apple / Google and has none.
      // Base44 puts it in data.detail, or in data.error.message (e.g. "This
      // email address can't receive mail" for a mistyped domain).
      const data = (error as { data?: { detail?: string; message?: string; error?: { message?: string } } })?.data
      const reason = data?.detail || data?.error?.message || data?.message
      if (reason && !/exist|registered|already/i.test(reason)) throw new AuthError(reason.replace(/\.?$/, '.'))
      throw new AuthError('That email and password don’t match. Try again, or reset your password. If you signed up with Apple or Google, use that button instead.')
    }
  }

  async function confirmCode(email: string, code: string, password: string) {
    if (isGcp) {
      // "I've confirmed it": check with Firebase that the link was opened.
      const u = firebaseAuth().currentUser
      if (!u) throw new AuthError('Sign in again with your email and password.')
      await reload(u).catch(() => {})
      if (!u.emailVerified) throw new AuthError('We haven’t seen the confirmation yet. Open the link in the email we sent, then tap again.')
      await u.getIdToken(true) // a fresh token that says the email is confirmed
      track('signed_up')
      finishFirebase(u)
      return
    }
    try {
      await b44().auth.verifyOtp({ email: email.trim(), otpCode: code.trim() })
    } catch {
      throw new AuthError('That code didn’t work. Check the latest email from us, or send a new one.')
    }
    try {
      await login(email, password)
      track('signed_up')
    } catch {
      throw new AuthError('Your email is confirmed, but signing in didn’t work. Try again in a moment.')
    }
  }

  async function resendCode(email: string) {
    if (isGcp) {
      const u = firebaseAuth().currentUser
      if (!u) throw new AuthError('Sign in again with your email and password.')
      try {
        await sendEmailVerification(u, linkSettings())
      } catch (e) {
        throw new AuthError(FIREBASE_REASONS[firebaseCode(e)] ?? 'Couldn’t send it. Try again in a moment.')
      }
      return
    }
    await b44().auth.resendOtp(email.trim())
  }
  async function resetPassword(email: string) {
    // Firebase answers the same whether or not the account exists.
    if (isGcp) return sendPasswordResetEmail(firebaseAuth(), email.trim(), linkSettings()).catch(() => {})
    await b44().auth.resetPasswordRequest(email.trim())
  }

  async function signOut() {
    if (isGcp) await firebaseSignOut(firebaseAuth()).catch(() => {})
    else if (!isBase44) await b44().auth.forget()
    await forgetSession()
    latest.current = null
    setUser(null)
    forgetUser()
  }

  // Removes the account and every song in it (base44/functions/deleteAccount).
  async function deleteAccount() {
    if (isBase44 || isGcp) await b44().functions.invoke('deleteAccount', {})
    else await b44().auth.deleteAccount()
    await signOut()
  }

  const setAfterSignIn = (fn: ((user: User) => void) | null) => { after.current = fn }
  const runAfterSignIn = () => {
    const fn = after.current
    after.current = null
    if (fn && latest.current) fn(latest.current)
  }

  return (
    <SessionContext.Provider
      value={{ ready, user, isBase44: isBase44 || isGcp, signInWithProvider, continueWithEmail, confirmCode, resendCode, resetPassword, signOut, deleteAccount, setAfterSignIn, runAfterSignIn }}
    >
      {children}
    </SessionContext.Provider>
  )
}

export function useSession() {
  const s = useContext(SessionContext)
  if (!s) throw new Error('useSession must be inside SessionProvider')
  return s
}

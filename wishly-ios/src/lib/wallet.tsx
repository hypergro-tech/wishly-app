// What the buyer has paid for, and how many songs they can make right now:
// the single songs bought, plus the songs left in this month of a plan for
// anyone who still has one (plans stopped being sold on 18 Dec 2026).
//
// On an iPhone with the App Store products available, purchases go through
// Apple (StoreKit 2, via expo-iap). Each purchase is sent to the backend
// (recordPurchase), which checks Apple's signature and keeps the count; the
// backend's startSong spends a song. So nothing here can be faked.
//
// Until Apple serves the products (they need the Paid Apps Agreement), and in
// the web preview, purchases are TEST purchases saved on this phone: no money
// moves. `isTest` says which. Once Wishly is launched (the backend's switch,
// base44/shared/launch.ts, read through getCredits) there are no test
// purchases at all: only Apple's.
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Clipboard from 'expo-clipboard'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AppState, Platform } from 'react-native'

import { b44, realSongs } from '@/api/base44Client'
import { adPurchase } from '@/lib/adEvents'
import { useSession } from '@/api/session'
import { CURRENCY, SONGS_PER_MONTH, formatPrice, planById, usPrice, type PlanId, type Price } from '@/lib/catalog'
import { wait } from '@/lib/motion'
import { rememberOffer } from '@/lib/reminders'

// expo-iap is native code: only in the iPhone app, never the web preview.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const IAP: typeof import('expo-iap') | null = Platform.OS === 'ios' ? (() => { try { return require('expo-iap') } catch { return null } })() : null
type StorePurchase = import('expo-iap').Purchase

const SONG_SKU = planById('song').productId

// The backend's count (base44/shared/credits.ts).
type Credits = {
  required: boolean
  plan: { id: Exclude<PlanId, 'song'>; since: string; renews_on: string; refills_on: string } | null
  plan_songs_left: number
  singles: number
  songs_left: number
  bought_before?: boolean
  // The discount to show (base44/shared/offer.ts), or null.
  offer?: Offer | null
}

// An App Store offer code for one song. `ends` is when it stops (an ISO time).
export type Offer = { code: string; percent: number; ends?: string }

// Testing without the App Store (the simulator, the web preview): the offer as
// buyers will see it, to check the design. Never in the released app.
const SAMPLE: Offer | null = __DEV__ ? { code: 'CHRISTMAS50', percent: 50 } : null

// Thrown when the buyer closes Apple's sheet: not an error to show.
export class PurchaseCancelled extends Error {}
// Thrown when buying needs an account first.
export class SignInFirst extends Error {}

const call = async (name: string, body: object = {}) => (await b44().functions.invoke(name, body)).data as Credits

type Saved = {
  plan: { id: Exclude<PlanId, 'song'>; since: string } | null
  singles: number // single songs bought and not used yet
  used: { month: number; count: number } // plan songs used in the plan's current month
}

const KEY = 'wishly.wallet'
const EMPTY: Saved = { plan: null, singles: 0, used: { month: 0, count: 0 } }


// Which month of the plan it is, counted from the day it started: a plan
// bought on the 20th refills on the 20th.
function planMonth(since: string, now = new Date()) {
  const s = new Date(since)
  const months = (now.getFullYear() - s.getFullYear()) * 12 + now.getMonth() - s.getMonth()
  return now.getDate() < s.getDate() ? months - 1 : months
}

function planSongsLeft(w: Saved) {
  if (!w.plan) return 0
  const used = w.used.month === planMonth(w.plan.since) ? w.used.count : 0
  return Math.max(0, SONGS_PER_MONTH - used)
}

// The day the plan's songs refill.
function nextRefill(since: string) {
  const d = new Date(since)
  d.setMonth(d.getMonth() + planMonth(since) + 1)
  return d
}

type Wallet = {
  ready: boolean
  plan: Saved['plan']
  planSongsLeft: number
  singles: number
  songsLeft: number
  refillsOn: Date | null
  buy: () => Promise<void> // one song
  restore: () => Promise<boolean>
  spendSong: () => Promise<void>
  resetTest: () => Promise<void>
  isTest: boolean // test purchases on this phone, not Apple
  launched: boolean // the backend's launch switch: real purchases only
  refresh: () => Promise<void>
  // What to do once a purchase on the plans screen goes through.
  setAfterPurchase: (fn: (() => void) | null) => void
  runAfterPurchase: () => void
  // What Apple charges for it in the buyer's App Store country (pounds in
  // the UK, rupees in India…); the US price until the store answers.
  price: (id: PlanId) => Price
  // The discount, while it's on and they haven't used it.
  offer: Offer | null
  // What the song costs with the code ("$2"), or null where Apple's own
  // rounding could make it differ a little from this sum.
  offerPrice: string | null
  // One song with the offer code: copies the code, opens Apple's code sheet,
  // and resolves once the song is paid for.
  redeemSong: () => Promise<void>
}

const WalletContext = createContext<Wallet | null>(null)

export function WalletProvider({ children }: { children: ReactNode }) {
  const { user } = useSession()
  // Apple's store: on once the products load. Credits come from the backend.
  const [storeOn, setStoreOn] = useState(false)
  const [prices, setPrices] = useState<Partial<Record<PlanId, Price>>>({})
  const [credits, setCredits] = useState<Credits | null>(null)
  const pending = useRef<{ sku: string; resolve: () => void; reject: (e: unknown) => void } | null>(null)
  const userRef = useRef(user)
  useEffect(() => { userRef.current = user }, [user])
  const [saved, setSaved] = useState<Saved>(EMPTY)
  const [ready, setReady] = useState(false)
  const after = useRef<(() => void) | null>(null)
  // The latest copy, so two quick changes in a row build on each other.
  const latest = useRef(saved)

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => { if (raw) { latest.current = { ...EMPTY, ...JSON.parse(raw) }; setSaved(latest.current) } })
      .catch(() => {})
      .finally(() => setReady(true))
  }, [])

  const refresh = useCallback(async () => {
    // Signed out, getCredits still says whether Wishly is launched.
    if (!realSongs) return // demo mode: test purchases only
    const next = await call('getCredits').catch(() => null)
    setCredits(next)
  }, [])

  // Records a purchase Apple reports (a new one, a renewal, or a restore)
  // with the backend, then tells Apple it's handled. Without an account it
  // stays unfinished, and Apple reports it again next time.
  const settle = useCallback(async (p: StorePurchase) => {
    if (!userRef.current || !p.purchaseToken) throw new SignInFirst('Sign in first')
    const next = await call('recordPurchase', { signed: p.purchaseToken })
    if ((next as unknown as { error?: string })?.error) throw new Error((next as unknown as { error: string }).error)
    await IAP!.finishTransaction({ purchase: p, isConsumable: p.productId === SONG_SKU })
    setCredits(next)
  }, [])

  // Connect to Apple once, and listen for purchases for as long as the app runs.
  useEffect(() => {
    if (!IAP || !realSongs) return
    let live = true
    // Without the native module (e.g. Expo Go) this throws: stay on test purchases.
    let updated: { remove: () => void }, failed: { remove: () => void }
    try {
      updated = IAP.purchaseUpdatedListener((p) => {
        settle(p)
          .then(() => { if (pending.current?.sku === p.productId) pending.current.resolve() })
          .catch((e) => { if (pending.current?.sku === p.productId) pending.current.reject(e) })
          .finally(() => { if (pending.current?.sku === p.productId) pending.current = null })
      })
      failed = IAP.purchaseErrorListener((e) => {
        const cancelled = e.code === 'user-cancelled'
        pending.current?.reject(cancelled ? new PurchaseCancelled() : new Error(e.message))
        pending.current = null
      })
    } catch {
      return
    }
    ;(async () => {
      try {
        await IAP.initConnection()
        const songs = await IAP.fetchProducts({ skus: [SONG_SKU], type: 'in-app' })
        if (live) setStoreOn(Boolean(songs?.length))
        // Each country's own price, as Apple shows it on its payment sheet.
        const song = (songs ?? []).find((x) => x.id === SONG_SKU) as { displayPrice?: string; price?: number | null; currency?: string } | undefined
        if (live && song?.displayPrice) setPrices({ song: { amount: typeof song.price === 'number' ? song.price : null, currency: song.currency || CURRENCY, label: song.displayPrice } })
      } catch {
        if (live) setStoreOn(false) // No product yet: test purchases instead.
      }
    })()
    return () => { live = false; updated.remove(); failed.remove() }
  }, [settle])

  // The backend's count, whenever the buyer changes or the app comes back.
  useEffect(() => {
    const t = setTimeout(refresh, 0)
    return () => clearTimeout(t)
  }, [user, refresh])
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh() })
    return () => sub.remove()
  }, [refresh])

  async function save(next: Saved) {
    latest.current = next
    setSaved(next)
    await AsyncStorage.setItem(KEY, JSON.stringify(next))
  }

  async function buy() {
    if (storeOn && IAP) {
      if (!userRef.current) throw new SignInFirst('Sign in first')
      const done = new Promise<void>((resolve, reject) => { pending.current = { sku: SONG_SKU, resolve, reject } })
      await IAP.requestPurchase({ request: { apple: { sku: SONG_SKU } }, type: 'in-app' })
      await done
      adPurchase('song', prices.song ?? usPrice('song')) // Apple confirmed it and the backend recorded it.
      return
    }
    if (launched) throw new Error('The App Store isn’t available right now')
    await wait(900) // stands in for Apple's purchase sheet
    await save({ ...latest.current, singles: latest.current.singles + 1 })
  }

  // One song with the offer code. Apple's code sheet only sometimes says what
  // was bought, so after it closes this waits for the purchase to arrive, then
  // checks the store and the backend's count.
  async function redeemSong() {
    const offer = credits?.offer
    if (!storeOn || !IAP || !offer) throw new Error('The offer isn’t available right now')
    if (!userRef.current) throw new SignInFirst('Sign in first')
    const before = credits?.songs_left ?? 0
    await Clipboard.setStringAsync(offer.code).catch(() => {})
    const done = new Promise<void>((resolve, reject) => { pending.current = { sku: SONG_SKU, resolve, reject } })
    done.catch(() => {})
    await IAP.openRedeemOfferCode()
    const arrived = await Promise.race([done.then(() => true, () => false), wait(20000).then(() => false)])
    if (pending.current?.sku === SONG_SKU) pending.current = null
    if (!arrived) {
      const found = await IAP.getAvailablePurchases().catch(() => [])
      for (const p of found) await settle(p).catch(() => {})
    }
    const next = await call('getCredits').catch(() => null)
    if (next) setCredits(next)
    if ((next?.songs_left ?? 0) <= before && !arrived) throw new PurchaseCancelled()
    const full = prices.song ?? usPrice('song')
    adPurchase('song', { ...full, amount: full.amount == null ? null : Math.round(full.amount * (100 - offer.percent)) / 100 })
  }

  // Apple asks for a way to get back what was bought on another device or
  // after reinstalling. The test store only has what's on this phone.
  async function restore() {
    if (storeOn && IAP) {
      if (!userRef.current) throw new SignInFirst('Sign in first')
      const found = await IAP.getAvailablePurchases()
      for (const p of found) await settle(p).catch(() => {})
      const next = await call('getCredits')
      setCredits(next)
      return Boolean(next?.plan || next?.singles)
    }
    if (launched) return false
    await wait(600)
    return Boolean(latest.current.plan || latest.current.singles)
  }

  // Plan songs are used first, then single songs.
  async function spendSong() {
    // With Apple's store the backend spends the song (startSong); just recount.
    if (storeOn) return refresh()
    const w = latest.current
    if (w.plan && planSongsLeft(w) > 0) {
      const month = planMonth(w.plan.since)
      const count = w.used.month === month ? w.used.count + 1 : 1
      return save({ ...w, used: { month, count } })
    }
    if (w.singles > 0) return save({ ...w, singles: w.singles - 1 })
    throw new Error('No songs left')
  }

  // The reminders mention the code only while it's theirs to use.
  const offerNow = storeOn && credits?.required === true ? credits.offer ?? null : null
  const offerKey = offerNow ? `${offerNow.code}:${offerNow.percent}:${offerNow.ends ?? ''}` : ''
  useEffect(() => {
    if (credits) rememberOffer(offerNow)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerKey, Boolean(credits)])

  const left = planSongsLeft(saved)
  const launched = credits?.required === true
  const real = storeOn && credits
  const offer = real && launched ? credits.offer ?? null : SAMPLE
  const songPrice = prices.song ?? usPrice('song')
  const value: Wallet = {
    ready,
    plan: real ? (credits.plan ? { id: credits.plan.id, since: credits.plan.since } : null) : saved.plan,
    planSongsLeft: real ? credits.plan_songs_left : left,
    singles: real ? credits.singles : saved.singles,
    songsLeft: real ? credits.songs_left : left + saved.singles,
    refillsOn: real ? (credits.plan ? new Date(credits.plan.refills_on) : null) : saved.plan ? nextRefill(saved.plan.since) : null,
    isTest: !storeOn && !launched,
    launched,
    refresh,
    buy,
    restore,
    spendSong,
    resetTest: () => save(EMPTY),
    setAfterPurchase: (fn) => { after.current = fn },
    runAfterPurchase: () => {
      const fn = after.current
      after.current = null
      fn?.()
    },
    price: (id) => prices[id] ?? usPrice(id),
    offer,
    offerPrice: offer && songPrice.amount != null && songPrice.currency === CURRENCY ? formatPrice(Math.round(songPrice.amount * (100 - offer.percent)) / 100) : null,
    redeemSong,
  }
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}

export function useWallet() {
  const w = useContext(WalletContext)
  if (!w) throw new Error('useWallet must be inside WalletProvider')
  return w
}

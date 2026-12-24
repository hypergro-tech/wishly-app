// Google Ads measurement and Microsoft Clarity.
//
// - Firebase Analytics tells Google Ads when an ad led to an install, a sign-in
//   or a purchase, so Google can look for people who buy.
// - Clarity records how screens look and where people tap. It has no way to
//   hide text from React Native code, so its project must be set to "Strict"
//   masking (Clarity → Settings → Masking) before EXPO_PUBLIC_CLARITY_ID is
//   set. Without that ID it never starts.
//
// Never sent: names, memories, lyrics, messages or gift links. Only the event
// names in EVENTS below go to Google, with a product's price where there is one.
//
// Nothing is collected until startMeasuring() says so (firebase.json turns
// automatic collection off). In the UK and Europe that waits for a yes on the
// "measure" sheet; elsewhere it's on. Profile's switch turns it off anywhere.
//
// iPhone app only: the website has neither SDK.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'

type Firebase = typeof import('@react-native-firebase/analytics')
type Clarity = typeof import('@microsoft/react-native-clarity')
type Tracking = typeof import('expo-tracking-transparency')

const CLARITY_ID = process.env.EXPO_PUBLIC_CLARITY_ID
// Test builds don't count towards the ads, unless this is set to check events.
const ON = Platform.OS === 'ios' && (!__DEV__ || process.env.EXPO_PUBLIC_MEASURE_DEBUG === 'true')

/* eslint-disable @typescript-eslint/no-require-imports */
const load = <T,>(get: () => T): T | null => { if (!ON) return null; try { return get() } catch { return null } }
const FB = load<Firebase>(() => require('@react-native-firebase/analytics'))
const CL = CLARITY_ID ? load<Clarity>(() => require('@microsoft/react-native-clarity')) : null
const ATT = load<Tracking>(() => require('expo-tracking-transparency'))
/* eslint-enable @typescript-eslint/no-require-imports */

export const canMeasure = Boolean(FB || CL)

const CHOICE = 'wishly:measure' // 'yes' or 'no', once they've chosen
let running = false
let clarityStarted = false
let screenNow: string | null = null // opened before measuring was on: sent once it is
let person: { id: string; email?: string } | null = null

// The UK, the EU, Iceland, Liechtenstein, Norway and Switzerland need a yes
// first. The phone's region or its time zone is enough to ask.
const ASK_FIRST = new Set('GB AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO CH'.split(' '))
export function asksFirst(): boolean {
  try {
    const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions()
    const region = locale.split('-').find((part, i) => i > 0 && /^[A-Z]{2}$/.test(part))
    return (region ? ASK_FIRST.has(region) : false) || /^(Europe\/|Atlantic\/(Canary|Madeira|Azores|Reykjavik|Faroe)|Asia\/(Nicosia|Famagusta)$|GB$)/.test(timeZone ?? '')
  } catch {
    return true
  }
}

const choice = () => AsyncStorage.getItem(CHOICE).catch(() => null)

export async function measuring(): Promise<boolean> {
  const chose = await choice()
  return asksFirst() ? chose === 'yes' : chose !== 'no'
}

const quietly = (p: Promise<unknown> | undefined) => { p?.catch(() => {}) }

async function apply(on: boolean) {
  const starting = on && !running
  running = on
  try {
    if (FB) {
      const fa = FB.getAnalytics()
      await FB.setConsent(fa, { analytics_storage: on, ad_storage: on, ad_user_data: on, ad_personalization: on })
      await FB.setAnalyticsCollectionEnabled(fa, on)
    }
    if (CL && CLARITY_ID) {
      if (on && !clarityStarted) { clarityStarted = true; CL.initialize(CLARITY_ID) }
      else if (clarityStarted) quietly(on ? CL.resume() : CL.pause())
      if (clarityStarted) quietly(CL.consent(on, on))
    }
  } catch {
    // Measurement must never get in the way of the app.
  }
  if (on) tellWho()
  if (starting && screenNow) measureScreen(screenNow)
}

// Also says "off" out loud: Firebase remembers being on from last time, and
// the phone's region or the person's choice may have changed since.
export async function startMeasuring() {
  if (canMeasure) await apply(await measuring())
}

export async function setMeasuring(on: boolean) {
  await AsyncStorage.setItem(CHOICE, on ? 'yes' : 'no').catch(() => {})
  await apply(on)
}

// Once the welcome and the notifications ask are out of the way. True: show
// the "measure" sheet (UK and Europe). Otherwise Apple's own tracking pop-up,
// which iOS shows once per phone.
export async function shouldAskToMeasure(): Promise<boolean> {
  if (!canMeasure) return false
  if (asksFirst() && (await choice()) === null) return true
  await askApple()
  return false
}

export async function askApple() {
  if (!ATT || !(await measuring())) return
  try {
    const { status } = await ATT.getTrackingPermissionsAsync()
    if (status === 'undetermined') await ATT.requestTrackingPermissionsAsync()
  } catch {
    // Not available here.
  }
}

// Who's signed in, by account id only. Their email is turned into a code on
// the phone and matched there against the ad they tapped (Google's on-device
// measurement); the address itself isn't sent.
export function measurePerson(who: { id: string; email?: string } | null) {
  person = who
  if (running) tellWho()
}

function tellWho() {
  if (FB) {
    const fa = FB.getAnalytics()
    quietly(FB.setUserId(fa, person?.id ?? null))
    if (person?.email) quietly(FB.initiateOnDeviceConversionMeasurementWithEmailAddress(fa, person.email.trim().toLowerCase()))
  }
  if (CL && clarityStarted && person) quietly(CL.setCustomUserId(person.id))
}

// The app's own event names (lib/analytics), and what Google calls them.
// Anything not listed stays out. Purchases go through measurePurchase.
const EVENTS: Record<string, string> = {
  signed_in: 'login',
  signed_up: 'sign_up',
  lyrics_preview_shown: 'lyrics_shown',
  purchase_started: 'begin_checkout',
  song_ordered: 'song_ordered',
  song_approved: 'song_approved',
}

export function measureEvent(event: string) {
  const name = EVENTS[event]
  if (!running || !FB || !name) return
  try {
    FB.logEvent(FB.getAnalytics(), name as 'song_ordered')
  } catch {
    // As above.
  }
}

export function measureScreen(name: string) {
  screenNow = name
  if (!running) return
  if (FB) quietly(FB.logScreenView(FB.getAnalytics(), { screen_name: name, screen_class: name }))
  if (CL && clarityStarted) quietly(CL.setCurrentScreenName(name))
}

// A song bought through Apple. Firebase reads the real price and currency from
// Apple's own record, so call this before the purchase is finished: a finished
// song purchase drops out of that record. Each purchase counts once, and it
// never holds up the buyer for more than two seconds.
const counted = new Set<string>()
export async function measurePurchase(transactionId: string | null | undefined) {
  if (!running || !FB || !transactionId || counted.has(transactionId)) return
  counted.add(transactionId)
  await Promise.race([
    FB.logTransaction(FB.getAnalytics(), transactionId).catch(() => {}),
    new Promise((r) => setTimeout(r, 2000)),
  ])
}

// Reminders, set on the phone itself (local notifications: no address is sent
// anywhere). Kakuli, 27–28 Nov 2026.
//
// Quiet notifications from the first open: iOS "provisional" permission,
// granted without a pop-up, lands in Notification Centre only. Home also asks
// once for full notifications (lib/notifications, the welcome ask).
//
// Each time the app goes to the background, the next eight weeks are planned
// afresh; opening the app cancels what's waiting, so nothing arrives while
// someone is using it. Only the six occasions Wishly makes songs for.
//
// 1. What they did (until their first song):
//    - left at the payment page: 2 hours, 1 day and 3 days later
//    - left halfway through a song: 1 and 3 days later
//    - never started: 1 and 3 days later
// 2. The calendar: Christmas (10 and 18 Dec), Valentine's Day (7 and 11 Feb),
//    skipped for an occasion they've already made a song for this year.
// 3. The circle, every 5 days, in turn: an occasion ("Anniversary coming
//    up?", rotating Birthday, Anniversary, Wedding, Milestone), the
//    first-time code (only before they've bought), and "your song is still
//    waiting" (only with an unfinished song). Each kind comes round every 15
//    days. Paused around Christmas and Valentine's.
//
// At most one a day and three a week, always between 10 am and 7 pm on the
// phone's clock. Profile's switch turns them all off.
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Notifications from 'expo-notifications'
import { AppState, Platform } from 'react-native'

import { hasPreview } from './lyricPreview'
import { plan, type State } from './reminderPlan'
import { together } from './names'
import { REMINDERS_OFF, saveDevice } from './notifications'
import { seen } from './once'

const ORDERED = 'wishly:ordered' // placed a song on this phone
const AT_PAYMENT = 'wishly:at-payment' // reached the payment page with a song filled in
const OFFER = 'wishly:offer' // the first-time offer, while they can still use it
const MADE = 'wishly:made' // occasions they've made a song for, by year
const DRAFT_KEY = 'wishly:draft' // lib/draft keeps the song being made here
const KIND = 'reminder'
// iOS: never asked about notifications (IosAuthorizationStatus.NOT_DETERMINED).
const NOT_DETERMINED = 0

// ---------------------------------------------------------------------------
// What the app tells this file

// The first song is placed: no more "finish your song" reminders, and no
// reminders for that occasion again this year.
export function songOrdered(occasion?: string) {
  AsyncStorage.multiSet([[ORDERED, '1'], [AT_PAYMENT, '']]).catch(() => {})
  if (occasion) {
    const year = new Date().getFullYear()
    AsyncStorage.getItem(MADE)
      .then((raw) => {
        const made: string[] = raw ? JSON.parse(raw) : []
        const key = `${occasion}:${year}`
        if (!made.includes(key)) return AsyncStorage.setItem(MADE, JSON.stringify([...made, key]))
      })
      .catch(() => {})
  }
}

// The payment page opened for a filled-in song.
export const reachedPayment = () => AsyncStorage.setItem(AT_PAYMENT, '1').catch(() => {})

// The first-time offer they can use (wallet.offer), or null once they've bought.
export function rememberOffer(offer: { code: string; percent: number } | null) {
  if (offer) AsyncStorage.setItem(OFFER, JSON.stringify(offer)).catch(() => {})
  else AsyncStorage.removeItem(OFFER).catch(() => {})
}

async function readState(): Promise<State> {
  const [[, draftRaw], [, ordered], [, atPayment], [, offerRaw], [, madeRaw]] = await AsyncStorage.multiGet([DRAFT_KEY, ORDERED, AT_PAYMENT, OFFER, MADE])
  let name = ''
  let started = false
  try {
    const d = draftRaw ? JSON.parse(draftRaw) : null
    name = d?.recipient?.name?.trim() ? together(d.recipient, 'and') : ''
    started = Boolean(name || d?.occasion)
  } catch {
    // A draft that can't be read is no draft.
  }
  return {
    name,
    started,
    ordered: Boolean(ordered),
    atPayment: Boolean(atPayment) && Boolean(name),
    preview: Boolean(name) && (await hasPreview()),
    offer: offerRaw ? JSON.parse(offerRaw) : null,
    made: madeRaw ? JSON.parse(madeRaw) : [],
  }
}

// ---------------------------------------------------------------------------
// Scheduling

async function cancelReminders() {
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync()
    await Promise.all(all.filter((n) => n.content.data?.kind === KIND).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)))
  } catch {
    // Not available here (e.g. the web preview).
  }
}

async function scheduleReminders() {
  await cancelReminders()
  if (await seen(REMINDERS_OFF)) return
  try {
    for (const p of plan(await readState())) {
      await Notifications.scheduleNotificationAsync({
        content: { title: p.title, body: p.body, data: { kind: KIND, url: '/create' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at },
      })
    }
  } catch {
    // Not available here (e.g. the web preview).
  }
}

// Called once the app is up. Returns a stop function for the effect.
export function startReminders(): () => void {
  if (Platform.OS === 'web') return () => {}
  Notifications.getPermissionsAsync()
    .then((p) => {
      // Only when they've never been asked: quiet notifications, no pop-up.
      if (p.ios?.status === NOT_DETERMINED) {
        return Notifications.requestPermissionsAsync({ ios: { allowProvisional: true, allowAlert: true, allowBadge: true, allowSound: true } })
      }
    })
    .then(() => saveDevice())
    .catch(() => {})
  cancelReminders() // they're here now
  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'background') scheduleReminders()
    else if (state === 'active') cancelReminders()
  })
  return () => sub.remove()
}

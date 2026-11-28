// The one notification ask: made after the first song is placed, never at
// launch. When it's allowed, each song keeps this phone's push address, and
// the backend sends "your song is ready" through Expo's push service when
// the song is done (base44/functions/makeSong).
import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'

import AsyncStorage from '@react-native-async-storage/async-storage'

import { b44, realSongs } from '@/api/base44Client'
import { installId } from './install'
import { NOTIFY_ASKED, markSeen, seen } from './once'

// While the app is open, the ready pop-up (lib/songReady) says the song is
// done, so the notification only goes to Notification Centre.
try {
  Notifications.setNotificationHandler({
    // A test from Profile shows as a banner even with the app open.
    handleNotification: async (n) => {
      const test = !!n.request.content.data?.test
      return { shouldShowBanner: test, shouldShowList: true, shouldPlaySound: test, shouldSetBadge: false }
    },
  })
} catch {
  // Not available here (e.g. the web preview).
}

export async function shouldAskForNotifications() {
  if (await seen(NOTIFY_ASKED)) return false
  try {
    // Quiet notifications (iOS "provisional", from the first open) count as
    // granted but show no banner, so they're still worth asking about: iOS
    // shows its pop-up when an app with quiet notifications asks for full ones.
    const p = await Notifications.getPermissionsAsync()
    if (p.ios?.status === 3) return true
    return !p.granted && p.canAskAgain
  } catch {
    return false // Not available here (e.g. the web preview).
  }
}

export async function turnOnNotifications() {
  markSeen(NOTIFY_ASKED)
  try {
    const { granted } = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } })
    return granted
  } catch {
    return false // Nothing to do: the song page still shows when it's ready.
  }
}

export const notNow = () => markSeen(NOTIFY_ASKED)

// This phone's Expo push address. Without an answer from Apple (no network,
// or a simulator) the request can wait forever, so it gives up after 15 seconds.
async function expoPushToken(): Promise<string> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('no answer from Apple after 15 seconds')), 15000))
  return (await Promise.race([Notifications.getExpoPushTokenAsync({ projectId }), timeout])).data
}

// This phone's address for push notifications, if they're allowed.
export async function pushToken(): Promise<string | null> {
  try {
    const { granted } = await Notifications.getPermissionsAsync()
    if (!granted) return null
    return await expoPushToken()
  } catch {
    return null // Expo Go, the simulator or the web preview
  }
}

// Profile's "Send a test notification": gets this phone's address, sends a
// notification through Expo, then asks Expo whether Apple took it. Says in
// plain words what went wrong, so a missing notification can be tracked down.
export async function sendTestNotification(): Promise<string> {
  try {
    const { granted } = await Notifications.getPermissionsAsync()
    if (!granted) return 'Notifications are off for Wishly. Turn them on in iPhone Settings, then try again.'
  } catch {
    return 'Notifications aren’t available here.'
  }
  let to: string
  try {
    to = await expoPushToken()
  } catch (e) {
    return `Couldn’t get this phone’s notification address: ${(e as Error)?.message ?? e}`
  }
  try {
    const send = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ to, title: 'Wishly test', body: 'Notifications are working.', sound: 'default', data: { test: true } }),
    }).then((r) => r.json())
    const ticket = send?.data
    if (ticket?.status !== 'ok') return `Expo refused it: ${ticket?.details?.error ?? ticket?.message ?? JSON.stringify(send).slice(0, 200)}`
    // Apple's answer comes back a few seconds later, as a receipt.
    await new Promise((r) => setTimeout(r, 6000))
    const receipts = await fetch('https://exp.host/--/api/v2/push/getReceipts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ids: [ticket.id] }),
    }).then((r) => r.json())
    const receipt = receipts?.data?.[ticket.id]
    if (!receipt) return 'Sent to Expo. Apple hasn’t answered yet, so if nothing arrives, try once more.'
    if (receipt.status !== 'ok') return `Apple refused it: ${receipt.details?.error ?? ''} ${receipt.message ?? ''}`.trim()
    return 'Sent, and Apple accepted it. It should be on your screen now.'
  } catch (e) {
    return `Couldn’t reach the notification service: ${(e as Error)?.message ?? e}`
  }
}

// The notification they tapped to open the app ("your song is ready"), so
// the app can go to that song. Phones only: the web preview has no
// notifications, and the hook throws there.
export const useOpenedNotification: () => Notifications.NotificationResponse | null | undefined =
  Platform.OS === 'web' ? () => null : Notifications.useLastNotificationResponse

// ---------------------------------------------------------------------------
// The welcome ask (Kakuli, 28 Nov 2026): every new person is asked once, on
// Home, whether Wishly may send reminders for the days that matter and
// first-time offers. Phones that allow notifications (fully or quietly) keep
// their push address on the backend (saveDevice), so news and offers can be
// sent to everyone who agreed, not only to buyers.

const WELCOME_ASKED = 'wishly:notify-welcome-asked'
const DEVICE_SAVED = 'wishly:device-saved' // the day the address was last sent
export const REMINDERS_OFF = 'wishly:reminders-off' // Profile's switch

// iOS authorization: 1 denied, 2 allowed, 3 quiet (provisional).
const DENIED = 1
const ALLOWED = 2
const QUIET = 3

export async function shouldAskWelcome() {
  if (Platform.OS === 'web' || (await seen(WELCOME_ASKED))) return false
  try {
    const p = await Notifications.getPermissionsAsync()
    // Quiet (provisional) reads as "can't ask again", but iOS does ask for
    // full notifications then (28 Nov 2026: the ask never showed on her phone).
    if (p.ios?.status === QUIET) return true
    return p.ios?.status !== ALLOWED && p.ios?.status !== DENIED && p.canAskAgain
  } catch {
    return false
  }
}

export const notNowWelcome = () => markSeen(WELCOME_ASKED)

export async function turnOnReminders() {
  markSeen(WELCOME_ASKED)
  markSeen(NOTIFY_ASKED) // the song-ready ask would ask the same thing again
  try {
    const { granted } = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } })
    await saveDevice(true)
    return granted
  } catch {
    return false
  }
}

export async function remindersOff() {
  return seen(REMINDERS_OFF)
}

export async function setRemindersOff(off: boolean) {
  if (off) await markSeen(REMINDERS_OFF)
  else await AsyncStorage.removeItem(REMINDERS_OFF).catch(() => {})
  await saveDevice(true)
}

// Sends this phone's push address to the backend, at most once a day unless
// something changed. Quietly does nothing without permission or a network.
export async function saveDevice(force = false) {
  if (Platform.OS === 'web' || !realSongs) return
  try {
    const today = new Date().toISOString().slice(0, 10)
    if (!force && (await AsyncStorage.getItem(DEVICE_SAVED)) === today) return
    const p = await Notifications.getPermissionsAsync()
    const status = p.ios?.status
    if (status !== ALLOWED && status !== QUIET) return
    const token = await expoPushToken()
    await b44().functions.invoke('saveDevice', {
      token,
      install: await installId(),
      permission: status === ALLOWED ? 'full' : 'quiet',
      offers: !(await seen(REMINDERS_OFF)),
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
    await AsyncStorage.setItem(DEVICE_SAVED, today)
  } catch {
    // Next time.
  }
}

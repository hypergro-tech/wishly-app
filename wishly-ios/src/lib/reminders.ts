// Reminders for people who haven't made a song yet (Kakuli, 27 Nov 2026).
//
// - Quiet notifications from the first open: iOS "provisional" permission,
//   granted without a pop-up. These land in Notification Centre only, with
//   no banner or sound, and the person can keep them or turn them off there.
//   The real "Turn on notifications" ask after the first song still shows
//   (provisional reads as not granted yet, see lib/notifications).
// - Each time someone leaves the app before their first song, two reminders
//   are set on the phone: the next day and three days later, at a friendly
//   hour. Coming back cancels them; leaving again sets them afresh, so
//   nobody gets more than two per time away.
// - Placing the first song stops them for good on this phone.
// Local notifications only: no address is sent anywhere.
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Notifications from 'expo-notifications'
import { AppState, Platform } from 'react-native'

import { together } from './names'

const ORDERED = 'wishly:ordered'
const DRAFT_KEY = 'wishly:draft' // lib/draft keeps the song being made here
const KIND = 'reminder'
// iOS: never asked about notifications (IosAuthorizationStatus.NOT_DETERMINED).
const NOT_DETERMINED = 0

// Testing only (web preview / simulator): minutes instead of days.
const TEST_MINUTES = Number(process.env.EXPO_PUBLIC_REMINDER_TEST_MINUTES) || 0

const DAY = 24 * 60 * 60 * 1000

// `days` from now, moved into 10 am to 7 pm on the phone's clock.
function friendlyTime(days: number, now = new Date()): Date {
  if (TEST_MINUTES) return new Date(now.getTime() + days * TEST_MINUTES * 60 * 1000)
  const at = new Date(now.getTime() + days * DAY)
  if (at.getHours() < 10) at.setHours(10, 0, 0, 0)
  else if (at.getHours() >= 19) at.setHours(19, 0, 0, 0)
  return at
}

type Reminder = { title: string; body: string }

// Who the unfinished song is for ("Emma", "Emma and Jake"), if they got that far.
async function draftName(): Promise<string> {
  try {
    const raw = await AsyncStorage.getItem(DRAFT_KEY)
    const r = raw ? JSON.parse(raw)?.recipient : null
    return r?.name?.trim() ? together(r, 'and') : ''
  } catch {
    return ''
  }
}

export function reminderTexts(name: string, at: Date[]): Reminder[] {
  // The Christmas line runs until 22 Dec, while a song can still be a gift.
  const christmas = (d: Date) => d.getMonth() === 10 || (d.getMonth() === 11 && d.getDate() <= 22)
  // A couple ("Emma and Jake") hears both names.
  const names = name.includes(' and ') ? 'their names' : `${name}’s name`
  const first: Reminder = name
    ? { title: `Your song for ${name} is waiting 🎵`, body: `You’ve done the hard part. Finish it and hear ${names} sung in a one-minute song.` }
    : { title: 'Who would love a song with their name in it? 🎁', body: 'Add their name and a few memories, and Wishly turns it into a one-minute song.' }
  const second: Reminder = christmas(at[1])
    ? { title: 'Christmas is coming 🎄', body: name ? `Give ${name} a song no one else can. It only takes a few minutes.` : 'Give someone a song no one else can: their name, your memories, sung.' }
    : { title: name ? `${name}’s song is still waiting 🎵` : 'Make someone’s day with a song 🎁', body: name ? 'Pick up where you left off. It only takes a few minutes.' : 'Their name, your memories, sung in a one-minute song.' }
  return [first, second]
}

async function cancelReminders() {
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync()
    await Promise.all(all.filter((n) => n.content.data?.kind === KIND).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)))
  } catch {
    // Not available here (e.g. the web preview).
  }
}

async function scheduleReminders() {
  if (await AsyncStorage.getItem(ORDERED).catch(() => null)) return
  await cancelReminders()
  const now = new Date()
  const at = [friendlyTime(1, now), friendlyTime(3, now)]
  const texts = reminderTexts(await draftName(), at)
  try {
    for (let i = 0; i < at.length; i++) {
      await Notifications.scheduleNotificationAsync({
        content: { ...texts[i], data: { kind: KIND, url: '/create' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at[i] },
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
    .catch(() => {})
  cancelReminders() // they're here now
  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'background') scheduleReminders()
    else if (state === 'active') cancelReminders()
  })
  return () => sub.remove()
}

// The first song is placed (or the account already has songs): no more reminders.
export function songOrdered() {
  AsyncStorage.setItem(ORDERED, '1').catch(() => {})
  cancelReminders()
}

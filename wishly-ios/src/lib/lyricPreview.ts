// The lyrics written before paying (Kakuli, 28 Nov 2026): Review shows the
// title and the first verse, and hides the rest until the song is
// paid for. The backend (previewLyrics) keeps the words, and the order carries
// the preview's id, so the paid song sings exactly what was shown.
//
// The latest preview is kept on the phone with the brief it was written for,
// so coming back to Review shows it again; changing the name, occasion,
// memories or music makes it out of date.
import AsyncStorage from '@react-native-async-storage/async-storage'

import { b44, realSongs } from '@/api/base44Client'
import type { Brief } from '@/api/orders'
import { installId } from './install'

export type Section = { label: string; lines: string[] }
export type Preview = { id: string; title: string; sections: Section[]; key: string; rewrites: number }

const KEY = 'wishly:lyric-preview'
// Two more versions after the first, for free.
export const MAX_REWRITES = 2

// What the lyrics depend on. Pronunciations and the package don't change the words.
export function briefKey(b: Brief) {
  const r = b.recipient
  return JSON.stringify([r.name.trim(), r.partner_name?.trim() ?? '', r.relationship, r.pronouns, b.occasion, b.occasion_note?.trim() ?? '', b.song_line?.trim() ?? '', b.memories, b.music.mood, b.music.genre])
}

export async function savedPreview(b: Brief): Promise<Preview | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY)
    const p: Preview | null = raw ? JSON.parse(raw) : null
    return p && p.key === briefKey(b) ? p : null
  } catch {
    return null
  }
}

// True when a preview is on the phone (for the reminders' "lyrics are written" line).
export async function hasPreview(): Promise<boolean> {
  return Boolean(await AsyncStorage.getItem(KEY).catch(() => null))
}

export const forgetPreview = () => AsyncStorage.removeItem(KEY).catch(() => {})

export class PreviewError extends Error {}

export async function writePreview(b: Brief, rewrites = 0): Promise<Preview> {
  if (!realSongs) throw new PreviewError('Lyrics previews need the Wishly backend.')
  let data: { id?: string; title?: string; sections?: Section[]; error?: string }
  try {
    data = (await b44().functions.invoke('previewLyrics', { install: await installId(), brief: b })).data
  } catch (e) {
    // A refusal from the backend (too many tries, missing details) carries its own words.
    const said = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
    throw new PreviewError(said || 'We couldn’t write the lyrics just now. Check your connection and try again.')
  }
  if (!data?.id || !data.sections?.length) throw new PreviewError(data?.error || 'We couldn’t write the lyrics just now. Try again in a moment.')
  const p: Preview = { id: data.id, title: data.title ?? '', sections: data.sections, key: briefKey(b), rewrites }
  await AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {})
  return p
}

// How many sections show before the rest is hidden: the first verse. The
// songs are short (about 100 words, often verse, chorus and outro), so the
// chorus and the rest are kept for the singing.
export function shownCount(sections: Section[]) {
  return sections.length > 1 ? 1 : 0
}

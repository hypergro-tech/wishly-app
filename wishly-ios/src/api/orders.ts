// Orders, the one Base44 entity Wishly uses (schema: base44/entities/order.jsonc).
// The web app reads and writes the same records.

import { quote, secondName, takesNote, takesSongLine, type Tint } from '@/lib/catalog'
import { type Song } from '@shared/songwriter'
import { LYRICS_SCHEMA, parseLyrics } from '@shared/lyricGenerator'
import { generateSongPayload, songInputs, startingSong } from '@shared/songPipeline'
import type { SongPayload } from '@shared/songEngine'
import { watchSong } from '@/lib/watch'
import type { Rating } from './feedbackApi'
import { b44, realSongs } from './base44Client'
import { pushToken } from '@/lib/notifications'

export type Status = 'in_production' | 'ready_for_review' | 'correction_requested' | 'approved'

export type Order = {
  id: string
  created_date: string
  updated_date?: string
  status: Status
  // partner_*: an anniversary's second name (both are sung). Empty otherwise.
  recipient: { name: string; pronunciation: string; partner_name?: string; partner_pronunciation?: string; pronouns: string; relationship: string }
  occasion: string
  occasion_date: string
  // Custom celebrations (and older milestones) only: what they're celebrating ("Promotion to Head of Design"). Sung in the song.
  occasion_note?: string
  // Couple occasions only, optional: a line the buyer wants sung, in their words.
  song_line?: string
  memories: Record<string, string>
  music: { mood: string; genre: string; voice: string; language: string }
  package: { delivery: string; extras: string[] }
  buyer: { name: string; email: string }
  price_total: number
  ready_by: string
  song: Song | null
  song_version: number
  corrections: { kind: string; note: string; changes: Record<string, unknown>; at: string; resolved: boolean }[]
  gift_token?: string
  push_token?: string // this phone's Expo push address, for "your song is ready"
  cover?: number // which of the five cover artworks, 0–4: each new song takes the next
  gift: { message: string; from_name: string; opened_count: number } | null
  // Set by the makeSong function: which spellings were sung and whether the name was heard.
  name_check?: { passed: boolean; needs_person: boolean; tries: { spelling: string; heard: number; refused?: boolean }[]; error?: string }
  // makeSong's run on the current version (base44/functions/makeSong): when it started and how many runs it's had.
  making?: { version?: number; since?: string; runs?: number }
  // The buyer's thumbs up or down (src/api/feedbackApi.ts).
  feedback?: { rating: Rating; reason?: string; version?: number; at: string } | null
}

export type Brief = Pick<Order, 'recipient' | 'occasion' | 'occasion_date' | 'occasion_note' | 'song_line' | 'memories' | 'music' | 'package' | 'buyer'>

// Order.status lifecycle:
// in_production -> ready_for_review -> (correction_requested -> ready_for_review)* -> approved
export const STATUS: Record<Status, { label: string; tint: Tint | 'coral' }> = {
  in_production: { label: 'Writing their song', tint: 'butter' },
  ready_for_review: { label: 'Ready to listen and check', tint: 'coral' },
  correction_requested: { label: 'Making your correction', tint: 'butter' },
  approved: { label: 'Ready to give', tint: 'mint' },
}

const Orders = () => b44().entities.Order

// Against Base44 an order's status, song and gift link are written only by
// backend functions (startSong, makeSong, approveSong): the Order entity locks
// those fields, so the app can't approve an unchecked song or change its audio.
// The demo store on the phone writes them itself.
const invoke = async (name: string, body: object) => (await b44().functions.invoke(name, body)).data

const newToken = () =>
  Array.from({ length: 16 }, () => '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 36)]).join('')

// `payload` is the song engine's output for this brief (Review makes it when
// Create song is tapped); corrections make a fresh one from the changed order.
export async function placeOrder(brief: Brief, payload?: SongPayload, lyricsPreviewId?: string): Promise<Order> {
  const q = quote(brief.package)
  // Each new song takes the next of the five covers: 1, 2, 3, 4, 5, then 1 again.
  const earlier = await listOrders().catch(() => [])
  // Only a song for a couple has two names; a second name typed and then left
  // behind by picking someone else is dropped.
  const couple = Boolean(secondName(brief.recipient.relationship, brief.occasion))
  const { partner_name, partner_pronunciation, ...one } = brief.recipient
  const recipient = couple ? { ...one, partner_name: partner_name?.trim() ?? '', partner_pronunciation: partner_pronunciation ?? '' } : one
  // What's being celebrated is only asked for a custom celebration.
  const occasion_note = takesNote(brief.occasion) ? brief.occasion_note?.trim() ?? '' : ''
  const order: Order = await Orders().create({
    ...brief,
    recipient,
    occasion_note,
    // The line to sing is only asked for a couple's or Christmas song.
    song_line: takesSongLine(brief.occasion) ? brief.song_line?.trim() ?? '' : '',
    cover: earlier.length % 5,
    // The lyrics read before paying: makeSong sings these words.
    ...(lyricsPreviewId ? { lyrics_preview_id: lyricsPreviewId } : {}),
    price_total: q.total,
    ready_by: q.readyBy,
    corrections: [],
    gift: null,
    // Base44 fills these in from the entity's defaults.
    ...(realSongs ? {} : { status: 'in_production', song: null, song_version: 0 }),
  })
  // With the real backend, singing starts as soon as the order is saved. The
  // demo store waits for the "Finish the song now" button instead.
  return realSongs ? compose(order, payload) : order
}

async function compose(order: Order, payload = generateSongPayload(songInputs(order))): Promise<Order> {
  if (realSongs) {
    // startSong saves the template version from the order as saved; makeSong
    // then writes the lyrics, sings and checks them. Nothing the app sends is
    // sung, so `payload` isn't used here.
    const started: Order = await invoke('startSong', { order_id: order.id })
    // Takes a minute or more; the song screen checks the order meanwhile, and
    // the ready pop-up shows wherever they are once it's done.
    watchSong(order.id)
    b44().functions.invoke('makeSong', { order_id: order.id }).catch(() => {})
    return started
  }

  const { title, lyricPrompt } = payload
  const fallback = startingSong(order, payload)
  const version = (order.song_version || 0) + 1
  const result = await b44().integrations.Core.InvokeLLM({ prompt: lyricPrompt, response_json_schema: LYRICS_SCHEMA, context: { order } })
  const sections = typeof result?.lyrics === 'string' ? parseLyrics(result.lyrics) : result?.sections
  const song: Song = sections?.length ? { ...fallback, title: result.title || title, sections } : fallback
  return Orders().update(order.id, { song, song_version: version, status: 'ready_for_review' })
}

// Sings the current version again after a run that stalled or didn't pass.
// The backend allows two runs per version, one at a time.
export function retryMaking(order: Order) {
  if (!realSongs) return
  watchSong(order.id)
  b44().functions.invoke('makeSong', { order_id: order.id }).catch(() => {})
}

// Why a song in production isn't arriving on its own, if it isn't: 'retry'
// when a run stalled or didn't pass and another is allowed, 'person' when the
// team has to look. Null while it's still being made.
export function songHeldUp(order: Order, now = Date.now()): 'retry' | 'person' | null {
  const version = order.song_version || 0
  const run = order.making?.version === version ? order.making : null
  const since = Date.parse(run?.since ?? order.updated_date ?? order.created_date)
  // A run takes up to Base44's 5-minute limit; one that never started shows after 3.
  if (now - since < (run ? 6 : 3) * 60_000) return null
  return (run?.runs || 0) >= 2 ? 'person' : 'retry'
}

// A sounds-like spelling for a tricky name nobody has tested yet (Gemini, on the backend).
export async function suggestSpelling(name: string): Promise<string | null> {
  const res = await b44().functions.invoke('suggestSpelling', { name })
  return res?.data?.spellings?.[0] ?? null
}

// In production the backend does this once the song is recorded.
export const finishProduction = (order: Order) => compose(order)

export async function requestCorrection(order: Order, { kind, note, changes = {} }: { kind: string; note: string; changes?: { recipient?: object; memories?: object } }) {
  const corrections = [...(order.corrections || []), { kind, note, changes, at: new Date().toISOString(), resolved: false }]
  const updated = await Orders().update(order.id, {
    recipient: { ...order.recipient, ...changes.recipient },
    memories: { ...order.memories, ...changes.memories },
    corrections,
    ...(realSongs ? {} : { status: 'correction_requested' }),
  }) as Order
  // With the real backend the corrected version is made straight away
  // (startSong marks the correction made).
  return realSongs ? compose(updated) : updated
}

export async function applyCorrection(order: Order) {
  const updated: Order = await Orders().update(order.id, { corrections: order.corrections.map((c) => ({ ...c, resolved: true })) })
  return compose(updated)
}

export async function approveAndWrap(order: Order, { message, from_name }: { message: string; from_name: string }) {
  if (realSongs) return invoke('approveSong', { order_id: order.id, message, from_name }) as Promise<Order>
  return Orders().update(order.id, {
    status: 'approved',
    gift_token: order.gift_token || newToken(),
    gift: { message, from_name, opened_count: order.gift?.opened_count || 0 },
  }) as Promise<Order>
}

// Backend functions sleep when unused and take several seconds to wake.
// Waking approveSong while the buyer writes their message makes "Create
// their gift link" quick. It's called with no order, so it changes nothing.
export const wakeGiftLink = () => {
  if (realSongs) b44().functions.invoke('approveSong', {}).catch(() => {})
}

// Keeps this phone's push address on the song, so the backend can say when
// it's ready. Quietly does nothing when notifications are off.
export async function rememberPushToken(orderId: string) {
  const token = await pushToken()
  if (token) await Orders().update(orderId, { push_token: token }).catch(() => {})
}

export const getOrder = (id: string): Promise<Order> => Orders().get(id)
export const listOrders = (): Promise<Order[]> => Orders().list('-created_date')
export const findGift = async (token: string): Promise<Order | null> =>
  (await Orders().filter({ gift_token: token, status: 'approved' }))[0] ?? null

// Recipients open gifts on the web, so the link points at the web app.
const GIFT_BASE_URL = process.env.EXPO_PUBLIC_GIFT_BASE_URL?.replace(/\/$/, '')
export const giftUrl = (order: Order) => (GIFT_BASE_URL && order.gift_token ? `${GIFT_BASE_URL}/gift/${order.gift_token}` : null)

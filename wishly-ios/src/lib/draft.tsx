// The song being created, shared by the Create tab, Home's occasion tiles and
// Review, and kept on the phone so leaving (or closing the app) never loses
// what someone wrote.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

import type { Brief } from '@/api/orders'
import { MEMORY_PROMPTS, forCouple } from './catalog'

const DRAFT_KEY = 'wishly:draft'

export const EMPTY_DRAFT: Brief = {
  recipient: { name: '', pronunciation: '', partner_name: '', partner_pronunciation: '', pronouns: '', relationship: '' },
  occasion: '',
  occasion_date: '',
  occasion_note: '',
  song_line: '',
  memories: { ritual: '', nickname: '', inside_joke: '', memory: '', want_to_say: '', avoid: '' },
  music: { mood: '', genre: '', voice: 'No preference', language: 'English' },
  package: { delivery: 'standard', extras: [] },
  buyer: { name: '', email: '' },
}

export const filledMemories = (b: Brief) => MEMORY_PROMPTS.filter((m) => b.memories[m.key]?.trim())

// What still needs choosing before the song can be reviewed, in screen order.
export type NeedKey = 'name' | 'relationship' | 'occasion' | 'partner' | 'mood' | 'genre'
export type Need = { key: NeedKey; label: string; ask: string }

// Each must-fill item: `label` for "Still to add: …", `ask` for the message
// by the box when someone taps the grey Review button (Kakuli, 1 Dec 2026).
const NEEDS: Record<NeedKey, Omit<Need, 'key'>> = {
  name: { label: 'their name', ask: 'Add their name' },
  relationship: { label: 'who they are to you', ask: 'Pick who they are to you' },
  occasion: { label: 'the occasion', ask: 'Pick the occasion' },
  partner: { label: 'the second name', ask: 'Add their partner’s name' },
  mood: { label: 'a mood', ask: 'Pick a mood' },
  genre: { label: 'a style', ask: 'Pick a style' },
}

// Every must-fill item for this song, in screen order, and whether it's done.
export function checklist(b: Brief): (Need & { done: boolean })[] {
  const items: [NeedKey, boolean][] = [
    ['name', Boolean(b.recipient.name.trim())],
    ['relationship', Boolean(b.recipient.relationship)],
    ['occasion', Boolean(b.occasion)],
    // An anniversary or wedding is for both of them, so both names are needed.
    ...(forCouple(b.occasion) ? [['partner', Boolean(b.recipient.partner_name?.trim())] as [NeedKey, boolean]] : []),
    // Their story is optional (Neha, 16 Nov 2026: a must-fill list looked like
    // too much). With no details, the song is written from the name and occasion.
    ['mood', Boolean(b.music.mood)],
    ['genre', Boolean(b.music.genre)],
  ]
  return items.map(([key, done]) => ({ key, done, ...NEEDS[key] }))
}

export const needs = (b: Brief): Need[] => checklist(b).filter((n) => !n.done)

export const missing = (b: Brief): string[] => needs(b).map((n) => n.label)

type Draft = {
  draft: Brief
  set: <G extends keyof Brief>(group: G, value: Partial<Brief[G]> | Brief[G]) => void
  reset: () => void
  version: number // bumps on reset, so forms can start fresh
}

const DraftContext = createContext<Draft | null>(null)

export function DraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Brief>(EMPTY_DRAFT)
  const [loaded, setLoaded] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    AsyncStorage.getItem(DRAFT_KEY)
      .then((raw) => { if (raw) setDraft({ ...EMPTY_DRAFT, ...JSON.parse(raw) }) })
      .catch(() => {})
      .finally(() => setLoaded(true))
  }, [])

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft)).catch(() => {})
  }, [draft, loaded])

  const set: Draft['set'] = (group, value) =>
    setDraft((d) => ({ ...d, [group]: typeof value === 'object' && !Array.isArray(value) ? { ...(d[group] as object), ...value } : value }))

  const reset = () => {
    setDraft(EMPTY_DRAFT)
    setVersion((v) => v + 1)
  }

  if (!loaded) return null
  return <DraftContext.Provider value={{ draft, set, reset, version }}>{children}</DraftContext.Provider>
}

export function useDraft() {
  const d = useContext(DraftContext)
  if (!d) throw new Error('useDraft must be inside DraftProvider')
  return d
}

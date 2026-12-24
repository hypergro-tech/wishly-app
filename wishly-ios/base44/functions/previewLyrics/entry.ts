// Writes a song's lyrics before it's paid for, so the buyer can read the song
// that's being made for them (Kakuli, 28 Nov 2026). Free, and no account
// needed: Review shows the title, first verse and chorus, and blurs the rest.
// POST { install, brief } -> { id, title, sections }
//
// The lyrics are saved (LyricPreview) and the order carries the id, so the
// paid song sings exactly these words (makeSong). Lyrics cost a fraction of a
// cent; the singing only happens after payment. Calls are capped per app
// install and for everyone together (shared/limits.ts).

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57'
import { secrets } from 'base44:runtime'

import { cleanKey } from '../../shared/ai.ts'
import { overLimit } from '../../shared/limits.ts'
import { buildLyricPrompt, LYRICS_SCHEMA } from '../../shared/lyricGenerator.ts'
import { together } from '../../shared/names.ts'
import { writeSongLyrics } from '../../shared/song.ts'
import { songInputs } from '../../shared/songPipeline.ts'

const OCCASIONS = ['Birthday', 'Anniversary', 'Wedding', "Valentine's Day", "Mother's Day", "Father's Day", 'Christmas', 'New Year', 'Custom celebration', 'Milestone', 'Remembrance', 'Just because']

// Only the parts of the brief the lyrics use, each cut to a sensible length.
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
// deno-lint-ignore no-explicit-any
function cleanBrief(b: any) {
  const r = b?.recipient ?? {}, m = b?.memories ?? {}, music = b?.music ?? {}
  return {
    recipient: {
      name: str(r.name, 60), pronunciation: str(r.pronunciation, 60), partner_name: str(r.partner_name, 60),
      partner_pronunciation: str(r.partner_pronunciation, 60), pronouns: str(r.pronouns, 20), relationship: str(r.relationship, 40),
    },
    occasion: str(b?.occasion, 40),
    occasion_note: str(b?.occasion_note, 200),
    song_line: str(b?.song_line, 200),
    memories: {
      ritual: str(m.ritual, 500), nickname: str(m.nickname, 100), inside_joke: str(m.inside_joke, 300),
      memory: str(m.memory, 800), want_to_say: str(m.want_to_say, 800), avoid: str(m.avoid, 300),
    },
    music: { mood: str(music.mood, 30), genre: str(music.genre, 30), voice: str(music.voice, 30), language: 'English' },
  }
}

export default async function (req: Request) {
  try {
    const body = await req.json().catch(() => ({}))
    const install = str(body?.install, 64)
    if (!/^[A-Za-z0-9-]{8,64}$/.test(install)) return Response.json({ error: 'Update Wishly to see your lyrics' }, { status: 400 })
    const brief = cleanBrief(body?.brief)
    if (!brief.recipient.name || !OCCASIONS.includes(brief.occasion)) return Response.json({ error: 'Add their name and the occasion first' }, { status: 400 })

    const gemini = cleanKey(secrets.get('GEMINI_API_KEY'))
    if (!gemini) return Response.json({ error: 'GEMINI_API_KEY must be set' }, { status: 500 })

    const admin = createClientFromRequest(req).asServiceRole
    const limited = (await overLimit(admin, `install:${install}`, 'previewLyrics')) || (await overLimit(admin, 'everyone', 'previewLyricsAll'))
    if (limited) return Response.json({ error: limited, code: 'rate_limited' }, { status: 429 })

    const { story, mood } = songInputs(brief)
    // Someone is waiting on Review. A write usually takes 4–8 s (24 Dec 2026), but
    // now and then one stalls: ask again after 30 s, and skip the second write after 25 s.
    const written = await writeSongLyrics(brief, { gemini }, { prompt: buildLyricPrompt(story, mood, story.occasion), schema: LYRICS_SCHEMA }, { timeoutMs: 30000, attempts: 2, by: Date.now() + 25000 })
    if (!written) return Response.json({ error: 'We couldn’t write the lyrics just now. Try again in a moment.' }, { status: 502 })

    const saved = await admin.entities.LyricPreview.create({
      install,
      names: together(brief.recipient, '&'),
      occasion: brief.occasion,
      title: written.title || '',
      sections: written.sections,
    })
    return Response.json({ id: saved.id, title: written.title || '', sections: written.sections })
  } catch (error) {
    console.error('previewLyrics failed', error)
    return Response.json({ error: 'We couldn’t write the lyrics just now. Try again in a moment.' }, { status: 500 })
  }
}

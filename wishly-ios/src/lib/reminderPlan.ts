// The reminder plan for the next eight weeks, from what's on the phone
// (lib/reminders explains the rules). Kept free of React Native so it can be
// checked on its own: `deno run --allow-env --sloppy-imports scripts/reminder-plan.ts`.

// Testing only (web preview / simulator): each day lasts this many minutes.
const TEST_MINUTES = Number(typeof process !== 'undefined' ? process.env.EXPO_PUBLIC_REMINDER_TEST_MINUTES : 0) || 0

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const PLAN_DAYS = 56
const CIRCLE_DAYS = 5
const ROTATION = ['Birthday', 'Anniversary', 'Custom celebration'] as const

export type Reminder = { title: string; body: string }
export type Planned = Reminder & { at: Date; rank: number }

// ---------------------------------------------------------------------------
// Planning

// A day from now at a friendly hour (10 am to 7 pm), or exactly `hours` later
// if that's within the friendly hours.
function friendly(from: Date, days: number, hour = 11): Date {
  if (TEST_MINUTES) return new Date(from.getTime() + Math.max(days, 0.1) * TEST_MINUTES * 60 * 1000)
  const at = new Date(from.getTime() + days * DAY)
  if (days >= 1) at.setHours(hour, 0, 0, 0)
  else if (at.getHours() < 10) at.setHours(10, 0, 0, 0)
  else if (at.getHours() >= 19) { at.setDate(at.getDate() + 1); at.setHours(10, 0, 0, 0) }
  return at
}

// The next date of a month and day (Christmas, 10 Dec) at 11 am, this year or next.
function nextDate(month: number, day: number, now: Date) {
  const at = new Date(now.getFullYear(), month, day, 11)
  if (at <= now) at.setFullYear(at.getFullYear() + 1)
  return at
}

export type State = {
  name: string // who the unfinished song is for ("Emma", "Emma and Jake")
  started: boolean // an unfinished song with at least a name or occasion
  ordered: boolean
  atPayment: boolean
  preview: boolean // its lyrics were read before paying
  offer: { code: string; percent: number; ends?: string; applied?: boolean } | null
  made: string[]
}

const OCCASION_TEXT: Record<(typeof ROTATION)[number], Reminder> = {
  Birthday: { title: 'Someone’s birthday coming up? 🎂', body: 'Give them a song with their name in it. It only takes a few minutes.' },
  Anniversary: { title: 'Anniversary coming up? 💍', body: 'Say it with a song made just for the two of you.' },
  'Custom celebration': { title: 'Big moment coming up? 🎉', body: 'A new job, a graduation, a new home: celebrate it with a song.' },
}

// The offer, if it will still be on at that time.
const offerAt = (s: State, at: Date) => (s.offer && (!s.offer.ends || +at < Date.parse(s.offer.ends)) ? s.offer : null)

// `applied`: the code is already off the price, so there's nothing to type.
const codeText = (offer: { code: string; percent: number; applied?: boolean }): Reminder => ({
  title: `Your song is ${offer.percent}% off 🎁`,
  body: offer.applied ? `${offer.code} is already applied. Make someone’s day with a song.` : `Use code ${offer.code} when you pay, and make someone’s day with a song.`,
})

function continueText(s: State): Reminder {
  if (!s.name) return { title: 'Your song is still waiting 🎵', body: 'Pick up where you left off. It only takes a few minutes.' }
  return s.preview
    ? { title: `${s.name}’s lyrics are written ✨`, body: `Hear them sung in ${s.name}’s one-minute song.` }
    : { title: `${s.name}’s song is still waiting 🎵`, body: 'Pick up where you left off. It only takes a few minutes.' }
}

export function plan(s: State, now = new Date()): Planned[] {
  const out: Planned[] = []
  // Ranks: lower wins a day. Payment page first, then the calendar, then the
  // other "what they did" reminders, then the circle.
  if (!s.ordered) {
    if (s.atPayment) {
      out.push({ at: friendly(now, 2 / 24), rank: 0, title: `${s.name}’s song is one step away 🎵`, body: s.preview ? 'Your lyrics are ready. Tap to hear them sung.' : 'Everything’s filled in. Tap to finish it.' })
      out.push({ at: friendly(now, 1), rank: 0, ...(offerAt(s, friendly(now, 1)) ? { title: `${s.offer!.percent}% off ${s.name}’s song 🎁`, body: s.offer!.applied ? `${s.offer!.code} is already applied. Tap to finish it.` : `Use code ${s.offer!.code} when you pay.` } : { title: `${s.name} would love this 💛`, body: 'Finish the song and hear their name sung.' }) })
      out.push({ at: friendly(now, 3), rank: 0, title: `Still thinking about ${s.name}’s song?`, body: 'It’s saved just as you left it. Finish it in a minute.' })
    } else if (s.started) {
      out.push({ at: friendly(now, 1), rank: 2, ...continueText(s) })
      out.push({ at: friendly(now, 3), rank: 2, title: s.name ? `${s.name} would love this 💛` : 'Make someone’s day with a song 🎁', body: 'Their name, your memories, sung in a one-minute song.' })
    } else {
      out.push({ at: friendly(now, 1), rank: 2, title: 'Who would love a song with their name in it? 🎁', body: 'Add their name and a few memories, and Wishly turns it into a one-minute song.' })
      out.push({ at: friendly(now, 3), rank: 2, title: 'Make someone’s day with a song 🎶', body: 'Their name, your memories, sung in a one-minute song.' })
    }
  }

  const end = new Date(now.getTime() + PLAN_DAYS * DAY)
  const madeThisYear = (occasion: string, at: Date) => s.made.includes(`${occasion}:${at.getFullYear()}`)
  const calendar: { occasion: string; at: Date; text: Reminder }[] = [
    { occasion: 'Christmas', at: nextDate(11, 10, now), text: { title: 'Christmas is around the corner 🎄', body: 'Give someone a song no one else can: their name, your memories, sung.' } },
    { occasion: 'Christmas', at: nextDate(11, 18, now), text: { title: 'One week to Christmas 🎄', body: 'There’s still time to make a song for someone you love. Ready in minutes.' } },
    { occasion: "Valentine's Day", at: nextDate(1, 7, now), text: { title: 'Valentine’s Day is next week 💕', body: 'Say it with a song made just for the two of you.' } },
    { occasion: "Valentine's Day", at: nextDate(1, 11, now), text: { title: '3 days to Valentine’s 💕', body: 'A song with both your names in it. Ready in minutes.' } },
  ]
  for (const c of calendar) if (c.at < end && !madeThisYear(c.occasion, c.at)) out.push({ at: c.at, rank: 1, ...c.text })
  // The circle pauses in the two weeks before Christmas and Valentine's.
  const paused = (d: Date) => (d.getMonth() === 11 && d.getDate() >= 5 && d.getDate() <= 25) || (d.getMonth() === 1 && d.getDate() <= 14)

  // The circle: slots every 5 days, counted from a fixed day so it carries
  // on in turn however often the plan is redone.
  const epochDay = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / DAY)
  for (let day = 1; day <= PLAN_DAYS; day++) {
    const at = friendly(now, day, 18)
    const n = epochDay(at)
    if (n % CIRCLE_DAYS || paused(at)) continue
    const slot = n / CIRCLE_DAYS
    const kind = slot % 3
    // A slot whose kind doesn't apply to them (no code once it's used or over,
    // no unfinished song) stays empty, so each kind keeps its 15 days.
    const text = kind === 0 ? OCCASION_TEXT[ROTATION[(slot / 3) % ROTATION.length]] : kind === 1 && offerAt(s, at) ? codeText(s.offer!) : kind === 2 && s.started ? continueText(s) : null
    if (text) out.push({ at, rank: 3, ...text })
  }

  // One a day (the best-ranked), then at most three in any seven days.
  const byDay = new Map<string, Planned>()
  for (const p of out.filter((p) => p.at > now && p.at < end).sort((a, b) => a.rank - b.rank || +a.at - +b.at)) {
    const key = p.at.toDateString()
    if (!byDay.has(key)) byDay.set(key, p)
  }
  const kept: Planned[] = []
  const inWeek = (start: number) => kept.filter((k) => +k.at >= start && +k.at < start + 7 * DAY).length
  for (const p of [...byDay.values()].sort((a, b) => a.rank - b.rank || +a.at - +b.at)) {
    // Every seven-day window that would hold it: starting at it, or at an
    // earlier kept reminder less than a week before it.
    const starts = [+p.at, ...kept.map((k) => +k.at).filter((t) => t < +p.at && t > +p.at - 7 * DAY)]
    if (starts.every((t) => inWeek(t) < 3)) kept.push(p)
  }
  return kept.sort((a, b) => +a.at - +b.at)
}


// Prints the reminder plan for a few kinds of people, to check the rules
// (src/lib/reminderPlan.ts): deno run --sloppy-imports scripts/reminder-plan.ts
import { plan, type State } from '../src/lib/reminderPlan.ts'

const base: State = { name: '', started: false, ordered: false, atPayment: false, preview: false, offer: { code: 'WELCOME5', percent: 5 }, made: [] }
const people: [string, State][] = [
  ['Never started', base],
  ['Left halfway (Emma)', { ...base, name: 'Emma', started: true }],
  ['Left at payment, read lyrics', { ...base, name: 'Emma', started: true, atPayment: true, preview: true }],
  ['Bought a Christmas song', { ...base, ordered: true, offer: null, made: ['Christmas:2026'] }],
]
const now = new Date(process.argv[2] ?? '2026-11-28T16:00:00')
for (const [who, s] of people) {
  console.log(`\n${who}`)
  for (const p of plan(s, now)) console.log(`  ${p.at.toDateString()} ${p.at.toTimeString().slice(0, 5)}  ${p.title}`)
}

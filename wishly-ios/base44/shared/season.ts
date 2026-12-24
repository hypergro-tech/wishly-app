// The look the app wears: 'christmas' (red, bow, snow) or 'everyday'. It stays until
// it's changed here (Kakuli, 25 Dec 2026: "that should depend on us, when we want to
// change"): set it and run `base44 functions deploy getCredits`. Each phone hears it
// through getCredits and wears it the next time the app opens (src/lib/season.ts).
export const SEASON = 'christmas' as 'christmas' | 'everyday'

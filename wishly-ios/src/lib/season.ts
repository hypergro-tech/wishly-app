import { Platform, Settings } from 'react-native'

// The Christmas look (Kakuli, 18 Dec 2026). It stays until we end it (Kakuli, 25 Dec
// 2026): SEASON in base44/shared/season.ts, which reaches the phone with getCredits.
// The colours are picked once, as the app opens, so a change shows the next time it
// opens. It's kept where it can be read straight away, before the first screen.
const KEY = 'wishly.season'
const web = Platform.OS === 'web' && typeof localStorage !== 'undefined'
const saved: unknown = Platform.OS === 'ios' ? Settings.get(KEY) : web ? localStorage.getItem(KEY) : null
export const CHRISTMAS = saved !== 'everyday'

export function rememberSeason(season?: string) {
  if (season !== 'christmas' && season !== 'everyday') return
  if (Platform.OS === 'ios') Settings.set({ [KEY]: season })
  else if (web) localStorage.setItem(KEY, season)
}

// Which Christmas look. Kakuli chose red on 18 Dec 2026; green is kept as a fallback:
// - 'red': Home is a wrapped gift, deep red with a gold bow and falling snow.
// - 'green': after gifts.com, evergreen bars, a pine garland and a gift banner.
export const LOOK = 'red' as 'red' | 'green'
export const RED = CHRISTMAS && LOOK === 'red'

// A playful Christmas line in place of the everyday one (Kakuli, 18 Dec 2026:
// "add this kind of fun ones in more places").
export const merry = (fun: string, plain: string) => (CHRISTMAS ? fun : plain)

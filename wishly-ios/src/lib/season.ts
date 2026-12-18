// The Christmas look (Kakuli, 18 Dec 2026). It shows on its own until the end of Christmas Day on the buyer's phone, then
// the everyday look is back the next time the app opens. No update is needed.
const FROM = new Date(2026, 11, 1)
const UNTIL = new Date(2026, 11, 26) // the first moment after Christmas Day

const now = new Date()
export const CHRISTMAS = now >= FROM && now < UNTIL

// Which Christmas look. Kakuli chose red on 18 Dec 2026; green is kept as a fallback:
// - 'red': Home is a wrapped gift, deep red with a gold bow and falling snow.
// - 'green': after gifts.com, evergreen bars, a pine garland and a gift banner.
export const LOOK = 'red' as 'red' | 'green'
export const RED = CHRISTMAS && LOOK === 'red'

// A playful Christmas line in place of the everyday one (Kakuli, 18 Dec 2026:
// "add this kind of fun ones in more places").
export const merry = (fun: string, plain: string) => (CHRISTMAS ? fun : plain)

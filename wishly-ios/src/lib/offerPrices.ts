// What Apple actually charges with an offer code, by the buyer's currency and the song's
// full price there (Kakuli, 18 Dec 2026: "every country sees its own price and also sees offer").
// Apple rounds each country to its own price points, so half isn't always half: Canada $5 → $3,
// India ₹399 → ₹199. Copied from App Store Connect (CHRISTMAS50, 175 countries) on 18 Dec 2026;
// update it if the song price or the offer changes.
const CHRISTMAS50: Record<string, number> = {
  'AED:14.99': 7.99,
  'AUD:6': 3,
  'BRL:24.9': 12.9,
  'CAD:5': 3,
  'CHF:3': 2,
  'CLP:4990': 1990,
  'CNY:28': 15,
  'COP:14900': 7900,
  'CZK:99': 49,
  'DKK:39': 19,
  'EGP:249.99': 119.99,
  'EUR:4': 2,
  'GBP:4': 2,
  'HKD:32': 18,
  'HUF:1790': 999,
  'IDR:79000': 39000,
  'ILS:12.9': 4.9,
  'INR:399': 199,
  'JPY:600': 300,
  'KRW:6600': 3300,
  'KZT:2490': 999,
  'MXN:89': 39,
  'MYR:19.9': 9.9,
  'NGN:6900': 3200,
  'NOK:49': 29,
  'NZD:7': 4,
  'PEN:17.9': 9.9,
  'PHP:249': 129,
  'PKR:1100': 500,
  'PLN:19.99': 9.99,
  'QAR:14.99': 7.99,
  'RON:19.99': 9.99,
  'RUB:349': 199,
  'SAR:17.99': 9.99,
  'SEK:49': 29,
  'SGD:5.98': 2.98,
  'THB:149': 79,
  'TRY:249.99': 119.99,
  'TWD:120': 60,
  'TZS:11900': 5900,
  'USD:4': 2,
  'USD:5': 2,
  'VND:119000': 59000,
  'ZAR:79.99': 39.99,
}

// The offer price for a song that costs `amount` in `currency`, or null when we don't know it.
export function offerAmount(code: string, currency: string, amount: number, percent: number): number | null {
  if (code === 'CHRISTMAS50') {
    const known = CHRISTMAS50[`${currency}:${amount}`]
    if (known != null) return known
  }
  // Not in the table: the plain discount, to the cent.
  return Math.round(amount * (100 - percent)) / 100
}

// The full price behind an offer price Apple already charges ("USD", 2 → 4), or null when
// `amount` isn't one: the App Store price hasn't changed there yet.
export function fullAmount(code: string, currency: string, amount: number): number | null {
  if (code !== 'CHRISTMAS50' || CHRISTMAS50[`${currency}:${amount}`] != null) return null
  const full = Object.entries(CHRISTMAS50).find(([k, v]) => k.startsWith(`${currency}:`) && v === amount)
  return full ? Number(full[0].slice(currency.length + 1)) : null
}

// `n` written the way Apple wrote `label` (same symbol, separators and decimals), so the
// offer sits next to Apple's price without looking different: "₹399.00" → "₹199.00",
// "4,00 €" → "2,00 €". Null when the label has no number to copy.
export function priceLike(label: string, n: number): string | null {
  const m = label.match(/\d(?:[\d.,\u00a0\u202f ]*\d)?/)
  if (!m) return null
  const num = m[0]
  const dec = num.match(/[.,](\d{1,2})$/)
  const decimals = dec ? dec[1].length : 0
  const sep = dec ? num[num.length - decimals - 1] : null
  const group = (sep === ',' ? '.' : ',')
  const usesGroup = num.slice(0, dec ? -decimals - 1 : undefined).replace(/\d/g, '').length > 0
  const groupChar = usesGroup ? num.slice(0, dec ? -decimals - 1 : undefined).replace(/\d/g, '')[0] : group
  const [whole, frac] = n.toFixed(decimals).split('.')
  const grouped = usesGroup ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, groupChar) : whole
  return label.replace(num, frac != null ? `${grouped}${sep}${frac}` : grouped)
}

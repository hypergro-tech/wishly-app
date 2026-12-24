// The offer the app shows: at the top of Home, on Create and Review, on the
// payment page and in the reminders. Change it here and run
// `base44 functions deploy`; the app reads it through getCredits, so no app
// update is needed.
//
// CHRISTMAS50 (Kakuli, 18 Dec 2026): half price on a song until 1 January, for
// everyone, once each (Apple lets one person use a code once). The discount
// itself is an offer code in App Store Connect with this same name, for the
// one-song product, at half the price. WELCOME5 (5% off a first song) ended
// with the $4 price.
export const OFFER = {
  on: true,
  code: 'CHRISTMAS50',
  percent: 50,
  starts: '2026-12-18T00:00:00Z',
  ends: '2027-01-02T12:00:00Z', // 1 January is over in every US time zone (extended by Kakuli, 25 Dec 2026)
  // Set true once the App Store price itself is the half price, and false before the
  // price goes back. From 1.0.10 the app looks at Apple's price itself: where it is
  // already the half price it shows the code as applied and opens Apple's normal
  // payment; anywhere else the code is pasted as before. Older iPhone apps can't tell,
  // so this hides the offer from them: they just show Apple's (already halved) price.
  priceHalved: false,
}

// Who is asking: `canApply` is an app version that can show the code as already
// applied (1.0.10 on). iPhone apps before that would take half off the half price
// and still ask for the code. The website takes the offer off itself.
export type Asker = { canApply?: boolean; oldApp?: boolean }
export function askerOf(req: Request, body: { applied?: boolean } | null): Asker {
  const canApply = body?.applied === true
  return { canApply, oldApp: !canApply && /CFNetwork|Darwin/i.test(req.headers.get('user-agent') ?? '') }
}

// The offer to SHOW: everyone sees it until it ends, even after using it
// (Kakuli, 18 Dec 2026: "in the UI, every time it should be there"). Whether it
// actually applies is offerFor: Apple refuses a second use of the code, and
// razorpayOrder charges the full price.
export function offerShown(now = new Date()) {
  if (!OFFER.on || now < new Date(OFFER.starts) || now >= new Date(OFFER.ends)) return null
  return { code: OFFER.code, percent: OFFER.percent, ends: OFFER.ends }
}

// What getCredits and the payment answers send: the offer to show, and whether
// this buyer has already used it.
export function offerState(purchases: { with_code?: boolean; purchased_at: string }[], now = new Date(), asker: Asker = {}) {
  const shown = offerShown(now)
  if (shown && OFFER.priceHalved && asker.oldApp) return { offer: null, offer_used: false }
  const offer = shown && asker.canApply ? { ...shown, applied: true } : shown
  return { offer, offer_used: Boolean(offer) && offerFor(purchases, now) === null }
}

// The offer they can still USE: null once it's over, or once they've used the code.
export function offerFor(purchases: { with_code?: boolean; purchased_at: string }[], now = new Date()) {
  if (!OFFER.on || now >= new Date(OFFER.ends)) return null
  if (purchases.some((p) => p.with_code && p.purchased_at >= OFFER.starts)) return null
  return { code: OFFER.code, percent: OFFER.percent, ends: OFFER.ends }
}

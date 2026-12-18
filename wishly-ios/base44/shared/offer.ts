// The offer the app shows: at the top of Home, on Create and Review, on the
// payment page and in the reminders. Change it here and run
// `base44 functions deploy`; the app reads it through getCredits, so no app
// update is needed.
//
// CHRISTMAS50 (Kakuli, 18 Dec 2026): half price on a song until Christmas, for
// everyone, once each (Apple lets one person use a code once). The discount
// itself is an offer code in App Store Connect with this same name, for the
// one-song product, at half the price. WELCOME5 (5% off a first song) ended
// with the $4 price.
export const OFFER = {
  on: true,
  code: 'CHRISTMAS50',
  percent: 50,
  starts: '2026-12-18T00:00:00Z',
  ends: '2026-12-26T12:00:00Z', // Christmas Day is over in every US time zone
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
export function offerState(purchases: { with_code?: boolean; purchased_at: string }[], now = new Date()) {
  const offer = offerShown(now)
  return { offer, offer_used: Boolean(offer) && offerFor(purchases, now) === null }
}

// The offer they can still USE: null once it's over, or once they've used the code.
export function offerFor(purchases: { with_code?: boolean; purchased_at: string }[], now = new Date()) {
  if (!OFFER.on || now >= new Date(OFFER.ends)) return null
  if (purchases.some((p) => p.with_code && p.purchased_at >= OFFER.starts)) return null
  return { code: OFFER.code, percent: OFFER.percent, ends: OFFER.ends }
}

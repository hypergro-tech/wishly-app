// The first-time offer the app shows (Kakuli, 28 Nov 2026): a banner at the
// top of Home, the payment page and the reminders. Change or switch it off
// here and run `base44 functions deploy`; the app reads it through getCredits,
// so no app update is needed.
//
// The discounts themselves are set up in App Store Connect:
// - One song: an offer code named `code`, for customers who have never bought.
// - Monthly and yearly: an introductory offer (first period at the lower
//   price), which Apple gives only to people who have never subscribed.
export const WELCOME_OFFER = {
  on: true, // the offers are live in App Store Connect (28 Nov 2026)
  code: 'WELCOME5',
  percent: 5,
}

export const offerFor = (boughtBefore: boolean) =>
  WELCOME_OFFER.on && !boughtBefore ? { code: WELCOME_OFFER.code, percent: WELCOME_OFFER.percent } : null

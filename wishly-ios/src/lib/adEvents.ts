// Tells Meta (Facebook/Instagram ads) when someone installs Wishly and when
// they buy, so the ads can look for people who download and pay rather than
// people who only tap.
//
// - Installs and app opens are sent by Meta's SDK itself (autoLogAppEvents in
//   app.json). There's no "Allow tracking?" prompt and the phone's ad ID is
//   never collected (advertiserIDCollectionEnabled false), so Meta only gets
//   Apple's anonymous ad reports (SKAdNetwork) and its own aggregated
//   measurement.
// - Purchases go from here: which product and its price. Never names,
//   memories, lyrics, emails or anything typed in the app.
//
// iPhone app only. The web preview and Expo Go have no Meta SDK, so this
// does nothing there.

import { Platform } from 'react-native'

import type { PlanId, Price } from '@/lib/catalog'

type Fbsdk = typeof import('react-native-fbsdk-next')

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FB: Fbsdk | null = Platform.OS === 'ios' ? (() => { try { return require('react-native-fbsdk-next') } catch { return null } })() : null

// A new purchase Apple confirmed (not a restore or a renewal: Apple reports
// renewals to Meta itself through the subscription's own events).
export function adPurchase(plan: PlanId, price: Price) {
  if (!FB) return
  try {
    const amount = typeof price.amount === 'number' ? price.amount : 0
    const currency = price.currency || 'USD'
    if (plan === 'song') {
      FB.AppEventsLogger.logPurchase(amount, currency, { fb_content_type: 'product', fb_content_id: plan })
    } else {
      FB.AppEventsLogger.logEvent(FB.AppEventsLogger.AppEvents.Subscribe, amount, {
        fb_currency: currency,
        fb_content_id: plan,
      })
    }
  } catch {
    // Ads measurement must never get in the way of a purchase.
  }
}

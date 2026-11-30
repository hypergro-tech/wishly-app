// Apple's "Enjoying Wishly?" rating pop-up (ASO, Kakuli 30 Nov 2026): ratings
// decide App Store search rank. Asked at a happy moment, after a thumbs up on
// a song or once its gift link is made, at most once per phone from here
// (Apple also caps it at three times a year and may skip it).
import * as StoreReview from 'expo-store-review'
import { Platform } from 'react-native'

import { markSeen, seen } from './once'

const REVIEW_ASKED = 'wishly:review-asked'

export async function askForReview(afterMs = 1200) {
  if (Platform.OS === 'web' || (await seen(REVIEW_ASKED))) return
  try {
    if (!(await StoreReview.hasAction())) return
    markSeen(REVIEW_ASKED)
    setTimeout(() => { StoreReview.requestReview().catch(() => {}) }, afterMs)
  } catch {
    // Not available here: no pop-up.
  }
}

// How many songs the signed-in buyer can make now, from their verified
// purchases: songs left this month of their plan, plus single songs.
// POST {} -> { required, plan, plan_songs_left, singles, songs_left, bought_before, offer, offer_used }
// `offer` is the discount to show ({ code, percent, ends }), or null; it shows
// even after they've used it, and `offer_used` says they have (shared/offer.ts).
// Signed out, it still answers with `required` (whether Wishly is launched,
// shared/launch.ts) and no songs, so the app knows which mode it's in.

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57'

import { PAYMENT_REQUIRED, creditsOf, purchasesOf } from '../../shared/credits.ts'
import { offerState } from '../../shared/offer.ts'

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req)
    const user = await base44.auth.me().catch(() => null)
    if (!user?.email) return Response.json({ required: PAYMENT_REQUIRED, plan: null, plan_songs_left: 0, singles: 0, songs_left: 0, ...offerState([]) })
    const [credits, purchases] = await Promise.all([creditsOf(base44.asServiceRole, user.email), purchasesOf(base44.asServiceRole, user.email)])
    return Response.json({ ...credits, ...offerState(purchases) })
  } catch (error) {
    console.error('getCredits failed', error)
    return Response.json({ error: 'Something went wrong. Try again in a moment.' }, { status: 500 })
  }
}

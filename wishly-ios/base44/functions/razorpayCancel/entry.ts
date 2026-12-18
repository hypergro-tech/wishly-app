// Cancels the signed-in buyer's website plan (a Razorpay subscription) at the
// end of the period they've paid for: no more renewals, and their songs keep
// counting until then. Apple plans are cancelled in the iPhone's Settings.
// POST {} -> the buyer's credits (as getCredits)

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57'

import { creditsOf, purchasesOf } from '../../shared/credits.ts'
import { offerFor } from '../../shared/offer.ts'
import { PaymentError, api, buyersSubscription, markPlanCancelled, type RazorpaySubscription } from '../../shared/razorpay.ts'

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req)
    const user = await base44.auth.me().catch(() => null)
    if (!user?.email) return Response.json({ error: 'Sign in first' }, { status: 401 })

    const admin = base44.asServiceRole
    const id = await buyersSubscription(admin, user.email)
    if (!id) return Response.json({ error: 'There’s no website plan to cancel' }, { status: 404 })
    const sub = await api<RazorpaySubscription>(`/subscriptions/${encodeURIComponent(id)}`)
    const buyer = Array.isArray(sub.notes) ? undefined : sub.notes?.buyer
    if (buyer !== user.email) return Response.json({ error: 'There’s no website plan to cancel' }, { status: 404 })
    if (!['cancelled', 'completed', 'expired'].includes(sub.status)) {
      await api(`/subscriptions/${encodeURIComponent(id)}/cancel`, { cancel_at_cycle_end: 1 })
    }
    await markPlanCancelled(admin, id)
    const credits = await creditsOf(admin, user.email)
    return Response.json({ ...credits, offer: offerFor(await purchasesOf(admin, user.email)) })
  } catch (error) {
    const status = error instanceof PaymentError ? error.status : 500
    console.error('razorpayCancel failed', String((error as Error).message ?? error))
    return Response.json({ error: status === 500 ? 'Something went wrong. Try again in a moment.' : (error as Error).message }, { status })
  }
}

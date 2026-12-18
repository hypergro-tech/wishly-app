// Finishes a website payment once Razorpay's checkout says it went through.
// Checks Razorpay's signature with our secret, then asks Razorpay for the
// payment itself before saving it (shared/razorpay.ts). The webhook saves the
// same payment too, in case the page closed first; either way it counts once.
// POST { order_id, payment_id, signature }          one song
// POST { subscription_id, payment_id, signature }   a plan's first period
//   -> the buyer's credits (as getCredits)

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57'

import { creditsOf, purchasesOf } from '../../shared/credits.ts'
import { offerFor } from '../../shared/offer.ts'
import { PaymentError, hmacHex, keys, recordPayment, recordPlanCharge, sameText } from '../../shared/razorpay.ts'

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req)
    const user = await base44.auth.me().catch(() => null)
    if (!user?.email) return Response.json({ error: 'Sign in first' }, { status: 401 })

    const { order_id, subscription_id, payment_id, signature } = await req.json().catch(() => ({}))
    const of = typeof subscription_id === 'string' ? subscription_id : order_id
    if (![of, payment_id, signature].every((v) => typeof v === 'string' && v.length > 0 && v.length < 200)) {
      return Response.json({ error: 'Send the payment' }, { status: 400 })
    }
    // Razorpay signs "<order>|<payment>" for an order, "<payment>|<subscription>" for a subscription.
    const signed = typeof subscription_id === 'string' ? `${payment_id}|${subscription_id}` : `${order_id}|${payment_id}`
    if (!sameText(await hmacHex(keys().secret, signed), signature)) return Response.json({ error: 'Not a valid Razorpay payment' }, { status: 400 })

    const admin = base44.asServiceRole
    if (typeof subscription_id === 'string') await recordPlanCharge(admin, subscription_id, payment_id, { expectBuyer: user.email })
    else await recordPayment(admin, payment_id, { expectBuyer: user.email })
    const credits = await creditsOf(admin, user.email)
    return Response.json({ ...credits, offer: offerFor(await purchasesOf(admin, user.email)) })
  } catch (error) {
    const status = error instanceof PaymentError ? error.status : 500
    console.error('razorpayPaid failed', String((error as Error).message ?? error))
    return Response.json({ error: status === 500 ? 'Something went wrong. Try again in a moment.' : (error as Error).message }, { status })
  }
}

// Finishes a website payment once Razorpay's checkout says it went through.
// Checks Razorpay's signature with our secret, then asks Razorpay for the
// payment itself before saving it (shared/razorpay.ts). The webhook saves the
// same payment too, in case the page closed first; either way it counts once.
// POST { order_id, payment_id, signature } -> the buyer's credits (as getCredits)

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57'

import { creditsOf } from '../../shared/credits.ts'
import { offerFor } from '../../shared/offer.ts'
import { PaymentError, hmacHex, keys, recordPayment, sameText } from '../../shared/razorpay.ts'

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req)
    const user = await base44.auth.me().catch(() => null)
    if (!user?.email) return Response.json({ error: 'Sign in first' }, { status: 401 })

    const { order_id, payment_id, signature } = await req.json().catch(() => ({}))
    if (![order_id, payment_id, signature].every((v) => typeof v === 'string' && v.length > 0 && v.length < 200)) {
      return Response.json({ error: 'Send the payment' }, { status: 400 })
    }
    const expected = await hmacHex(keys().secret, `${order_id}|${payment_id}`)
    if (!sameText(expected, signature)) return Response.json({ error: 'Not a valid Razorpay payment' }, { status: 400 })

    const admin = base44.asServiceRole
    await recordPayment(admin, payment_id, { expectBuyer: user.email })
    const credits = await creditsOf(admin, user.email)
    return Response.json({ ...credits, offer: offerFor(credits.bought_before) })
  } catch (error) {
    const status = error instanceof PaymentError ? error.status : 500
    console.error('razorpayPaid failed', String((error as Error).message ?? error))
    return Response.json({ error: status === 500 ? 'Something went wrong. Try again in a moment.' : (error as Error).message }, { status })
  }
}

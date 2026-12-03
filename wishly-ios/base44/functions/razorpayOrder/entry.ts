// Starts a website payment at the price set on the backend (shared/razorpay.ts).
// One song: a Razorpay order, with the first-time offer taken off if it's
//   theirs (shared/offer.ts).
// A plan ('monthly' | 'yearly'): a Razorpay subscription (refused while they
//   already have a plan).
// The website opens Razorpay's checkout with what this returns.
// POST { product } -> { key_id, order_id | subscription_id, amount, currency, name, description, email, offer }

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57'

import { creditsOf } from '../../shared/credits.ts'
import { overLimit } from '../../shared/limits.ts'
import { offerFor } from '../../shared/offer.ts'
import { PaymentError, WEB_PLANS, WEB_PRODUCTS, api, createSubscription, keys, mayPay, priceWithOffer, type RazorpayOrder, type WebPlanId, type WebProductId } from '../../shared/razorpay.ts'

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req)
    const user = await base44.auth.me().catch(() => null)
    if (!user?.email) return Response.json({ error: 'Sign in first' }, { status: 401 })

    const { product = 'song' } = await req.json().catch(() => ({}))
    const item = Object.hasOwn(WEB_PRODUCTS, product) ? WEB_PRODUCTS[product as WebProductId] : null
    const plan = Object.hasOwn(WEB_PLANS, product) ? WEB_PLANS[product as WebPlanId] : null
    if (!item && !plan) return Response.json({ error: 'Choose one song or a plan' }, { status: 400 })

    // Test keys: only the team's test accounts (shared/razorpay.ts, mayPay).
    if (!mayPay(user.email)) return Response.json({ error: 'Payments on the website aren’t open yet. Please try again soon.' }, { status: 503 })

    const admin = base44.asServiceRole
    const limited = await overLimit(admin, user.email, 'razorpayOrder')
    if (limited) return Response.json({ error: limited }, { status: 429 })

    const credits = await creditsOf(admin, user.email)
    if (plan) {
      if (credits.plan) return Response.json({ error: 'You already have a plan. It renews on its own.' }, { status: 409 })
      const sub = await createSubscription(product as WebPlanId, user.email)
      return Response.json({
        key_id: keys().id,
        subscription_id: sub.id,
        amount: plan.amount,
        currency: plan.currency,
        name: 'Wishly',
        description: `${plan.name}: renews every ${plan.months === 1 ? 'month' : 'year'} until you cancel`,
        email: user.email,
        full_name: user.full_name ?? '',
        offer: null,
      })
    }
    if (!item) return Response.json({ error: 'Choose one song or a plan' }, { status: 400 })
    const offer = offerFor(credits.bought_before)
    const amount = priceWithOffer(item.amount, offer?.percent)
    const { id: key_id } = keys()
    const order = await api<RazorpayOrder>('/orders', {
      amount,
      currency: item.currency,
      receipt: `wishly-${Date.now().toString(36)}`,
      notes: { buyer: user.email, product: item.product_id, ...(offer ? { offer: offer.code } : {}) },
    })
    return Response.json({
      key_id,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      name: 'Wishly',
      description: offer ? `${item.name} (${offer.percent}% off your first song)` : item.name,
      email: user.email,
      full_name: user.full_name ?? '',
      offer,
    })
  } catch (error) {
    const status = error instanceof PaymentError ? error.status : 500
    console.error('razorpayOrder failed', String((error as Error).message ?? error))
    return Response.json({ error: status === 500 ? 'Something went wrong. Try again in a moment.' : (error as Error).message }, { status })
  }
}

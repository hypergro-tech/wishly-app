// Razorpay's webhooks arrive here: a website payment went through, was
// refunded, or was disputed. Each one is signed with the webhook secret and
// checked before anything is saved, so a song is counted even if the buyer
// closed the page before it finished, and stops counting if it's refunded.
//
// Set it up in Razorpay → Account & Settings → Webhooks (once for test mode,
// once for live mode), with the same secret as RAZORPAY_WEBHOOK_SECRET:
//   URL: https://trywishly.co/api/apps/6ae33a4fc9fab5ae61fd03a5/functions/razorpayWebhook
//   Events: payment.captured, order.paid, refund.processed, payment.dispute.lost,
//   subscription.charged, subscription.cancelled, subscription.completed
// POST (Razorpay's event) -> 200 when handled (Razorpay retries anything else).

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57'

import { PaymentError, hmacHex, markPlanCancelled, recordPayment, recordPlanCharge, revokeIfRefunded, revokePayment, sameText, webhookSecret } from '../../shared/razorpay.ts'

type Event = {
  event: string
  payload?: {
    payment?: { entity?: { id?: string; invoice_id?: string | null } }
    subscription?: { entity?: { id?: string } }
    refund?: { entity?: { payment_id?: string } }
    dispute?: { entity?: { payment_id?: string } }
  }
}

export default async function (req: Request) {
  const body = await req.text()
  const secret = webhookSecret()
  if (!secret) {
    console.error('razorpayWebhook: RAZORPAY_WEBHOOK_SECRET is not set')
    return Response.json({ error: 'Not set up' }, { status: 503 })
  }
  const signature = req.headers.get('x-razorpay-signature') ?? ''
  if (!sameText(await hmacHex(secret, body), signature)) return Response.json({ error: 'Bad signature' }, { status: 400 })

  let e: Event
  try {
    e = JSON.parse(body)
  } catch {
    return Response.json({ error: 'Bad body' }, { status: 400 })
  }
  const admin = createClientFromRequest(req).asServiceRole
  try {
    switch (e.event) {
      case 'payment.captured':
      case 'order.paid': {
        const id = e.payload?.payment?.entity?.id
        // A plan's charges arrive as subscription.charged instead.
        if (e.payload?.payment?.entity?.invoice_id) break
        if (id) {
          const { buyer } = await recordPayment(admin, id)
          console.log('razorpayWebhook saved', e.event, id, buyer)
        }
        break
      }
      case 'refund.processed':
      case 'refund.created': {
        // A partial refund still leaves the song paid for; a full one doesn't.
        const id = e.payload?.refund?.entity?.payment_id ?? e.payload?.payment?.entity?.id
        // Razorpay says whether it's a full refund (one song or a plan period).
        if (id) console.log('razorpayWebhook refund', id, await revokeIfRefunded(admin, id))
        break
      }
      case 'payment.dispute.lost': {
        const id = e.payload?.dispute?.entity?.payment_id ?? e.payload?.payment?.entity?.id
        if (id) console.log('razorpayWebhook dispute lost', id, await revokePayment(admin, id))
        break
      }
      case 'subscription.charged': {
        // A plan's period paid for: the first one, or a renewal.
        const sub = e.payload?.subscription?.entity?.id, pay = e.payload?.payment?.entity?.id
        if (sub && pay) console.log('razorpayWebhook plan charged', sub, pay, (await recordPlanCharge(admin, sub, pay)).buyer)
        break
      }
      case 'subscription.cancelled':
      case 'subscription.completed': {
        // Still runs to the end of the period paid for; it just won't renew.
        const sub = e.payload?.subscription?.entity?.id
        if (sub) console.log('razorpayWebhook plan ended', e.event, sub, await markPlanCancelled(admin, sub))
        break
      }
      default:
        console.log('razorpayWebhook ignored', e.event)
    }
    return Response.json({ ok: true })
  } catch (error) {
    // Not a Wishly payment (someone else's order on this account): nothing to retry.
    if (error instanceof PaymentError && error.status < 500) {
      console.warn('razorpayWebhook skipped', e.event, error.message)
      return Response.json({ ok: true })
    }
    console.error('razorpayWebhook failed', e.event, error)
    return Response.json({ error: 'Try again' }, { status: 500 })
  }
}

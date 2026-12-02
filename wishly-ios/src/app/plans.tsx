// How to pay: one song, or a monthly or yearly plan with 3 songs a month.
// Opens from Create song when the buyer has no songs left, and from Profile.
// Apple asks a subscription screen to show each plan's length and price, how
// renewal and cancelling work, Restore purchases, and the Terms and Privacy.
// On the website (wallet.web) it sells through Razorpay instead: one song at
// the price after any first-time offer, or a plan as a Razorpay subscription.
// The buyer ticks a box first: for a song, that it's made straight away (so it
// can't then be cancelled; site/refund.html); for a plan, also that it renews
// automatically until they cancel (US auto-renewal rules). Links to the Terms,
// Refund policy and Privacy.
import { track, trackFailure } from '@/lib/analytics'
import * as WebBrowser from 'expo-web-browser'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, Pressable, ScrollView, Text, View } from 'react-native'

import { Squish } from '@/components/motion'
import { Body, Button, Chip, CheckCircle, success, tap } from '@/components/ui'
import { PLANS, SONGS_PER_MONTH, formatPrice, pricePerSong, yearlySaving, type Plan, type PlanId, type Price } from '@/lib/catalog'
import { PRIVACY_URL, REFUND_URL, TERMS_URL } from '@/lib/site'
import { reachedPayment } from '@/lib/reminders'
import { PaidNotCounted, PurchaseCancelled, SignInFirst, useWallet } from '@/lib/wallet'
import { colors, radius, shade, type } from '@/theme'


// Prices are Apple's for the buyer's App Store country (wallet.price).
const blurb = (p: Plan, price: Price) =>
  p.per
    ? `${SONGS_PER_MONTH} songs every month${price.amount != null ? ` · ${formatPrice(pricePerSong(p, price.amount), price.currency)} a song` : ''}`
    : 'Just this song, with one correction round'

const priceLabel = (p: Plan, price: Price) => (p.per ? `${price.label}/${p.per === 'month' ? 'mo' : 'yr'}` : price.label)

const buttonLabel = (p: Plan, price: Price) => (p.per ? `Subscribe for ${price.label} a ${p.per}` : `Pay ${price.label}`)

export default function Plans() {
  const { name, plan: preset } = useLocalSearchParams<{ name?: string; plan?: PlanId }>()
  const wallet = useWallet()
  // From Review (a song waiting) the single song comes first; from Profile's
  // "See plans" the person is looking at plans, so the monthly plan does.
  // The website only sells single songs.
  const [chosen, setChosen] = useState<PlanId>(preset ?? (name ? 'song' : 'monthly'))
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null)
  const [done, setDone] = useState(false)
  // The website: the buyer ticks that the song is made straight away.
  const web = wallet.web
  const [agreed, setAgreed] = useState(false)
  const plan = PLANS.find((p) => p.id === chosen)!
  // A filled-in song waiting on payment: the reminders say so if they leave.
  useEffect(() => { if (name) reachedPayment() }, [name])
  // First-time prices: the code for one song, Apple's first-period price for a plan.
  const intro = (p: Plan) => (p.per ? wallet.introPrice(p.id) : null)
  const offerLine = (p: Plan) => {
    if (!wallet.offer) return ''
    if (!p.per && web) return `First song ${wallet.offer.percent}% off, already taken off`
    if (!p.per) return `First song ${wallet.offer.percent}% off with code ${wallet.offer.code}`
    return intro(p) ? `First ${p.per} ${intro(p)}, then ${priceLabel(p, price(p.id))}` : ''
  }
  const listPrice = wallet.price
  // On the website the first-time offer comes off the price itself (the
  // backend works out the same amount when it makes the Razorpay order).
  const webOffer = web && wallet.offer ? wallet.offer : null
  const price = (id: PlanId): Price => {
    const p = listPrice(id)
    if (!webOffer || id !== 'song' || p.amount == null) return p
    const amount = Math.round(p.amount * (100 - webOffer.percent)) / 100
    return { amount, currency: p.currency, label: formatPrice(amount, p.currency) }
  }
  // Yearly against twelve months, in the buyer's own currency when both are known.
  const year = price('yearly'), month = price('monthly')
  const saving = year.amount != null && month.amount != null && year.currency === month.currency ? yearlySaving(year.amount, month.amount) : yearlySaving()
  // A plan they already have isn't offered again.
  // On the website a second plan can't be bought while one is running.
  const options = PLANS.filter((p) => p.id !== wallet.plan?.id && !(web && p.per && wallet.plan))

  async function buy() {
    setBusy('buy')
    track('purchase_started', { plan: chosen })
    try {
      await wallet.buy(chosen)
      track('purchase_done', { plan: chosen })
      setBusy(null)
      setDone(true)
      success()
      setTimeout(() => {
        router.back()
        wallet.runAfterPurchase()
      }, 450)
    } catch (e) {
      setBusy(null)
      if (e instanceof PurchaseCancelled) return track('purchase_cancelled', { plan: chosen }) // They closed Apple's sheet.
      if (e instanceof SignInFirst) return router.push('/sign-in')
      trackFailure('purchase', e)
      if (e instanceof PaidNotCounted) {
        return Alert.alert('Your payment went through', 'It’s taking a moment to reach your account. Refresh this page in a minute. If your song still isn’t paid for, write to hello@trywishly.co with the email you sign in with.')
      }
      // The backend's own reason, e.g. "Payments on the website aren't open yet".
      const why = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      Alert.alert('Payment didn’t go through', web ? why ?? 'Try again in a moment. If your card was charged, write to hello@trywishly.co and we’ll sort it out.' : 'Nothing was charged. Try again in a moment.')
    }
  }

  // One song with the first-time code: Apple's code sheet, with the code copied.
  async function redeem() {
    setBusy('buy')
    track('purchase_started', { plan: 'song', code: true })
    try {
      await wallet.redeemSong()
      track('purchase_done', { plan: 'song', code: true })
      setBusy(null)
      setDone(true)
      success()
      setTimeout(() => {
        router.back()
        wallet.runAfterPurchase()
      }, 450)
    } catch (e) {
      setBusy(null)
      if (e instanceof PurchaseCancelled) return track('purchase_cancelled', { plan: 'song', code: true })
      if (e instanceof SignInFirst) return router.push('/sign-in')
      trackFailure('redeem code', e)
      Alert.alert('The code didn’t go through', 'Nothing was charged. Try again, or pay for the song as usual.')
    }
  }

  async function restore() {
    setBusy('restore')
    let found = false
    try {
      found = await wallet.restore()
    } catch (e) {
      setBusy(null)
      if (e instanceof SignInFirst) return router.push('/sign-in')
    }
    setBusy(null)
    track('restore', { found })
    if (found) {
      success()
      router.back()
      wallet.runAfterPurchase()
    } else {
      Alert.alert('Nothing to restore', 'We couldn’t find a Wishly plan or song bought with this Apple Account.')
    }
  }

  return (
    <ScrollView style={{ backgroundColor: colors.surface }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 26, paddingBottom: 32 }}>
      <Text accessibilityRole="header" style={[type.bold, { fontSize: 24, lineHeight: 28, letterSpacing: -0.4, color: colors.text }]}>
        {name ? `One step to ${name}’s song` : 'Choose how to pay'}
      </Text>
      <Body muted size={15} style={{ marginTop: 6, lineHeight: 21 }}>
        Pay for one song, or join a plan if you make songs for lots of people.
      </Body>

      <View accessibilityRole="radiogroup" style={{ marginTop: 20, gap: 10 }}>
        {options.map((p) => {
          const on = p.id === chosen
          return (
            <Squish ph-label={`Plan: ${p.name}`}
              key={p.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${p.name}, ${p.per ? `${price(p.id).label} a ${p.per}` : price(p.id).label}. ${blurb(p, price(p.id))}`}
              onPress={() => { tap(); setChosen(p.id); setAgreed(false) }}
              style={{
                padding: 16,
                borderRadius: radius.card,
                borderWidth: on ? 2 : 1,
                borderColor: on ? colors.coral : shade(0.16),
                margin: on ? 0 : 1, // keeps the card the same size when the border thickens
                backgroundColor: on ? 'rgba(255,107,122,0.06)' : colors.surface,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
              }}
            >
              <CheckCircle checked={on} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={[type.bold, { fontSize: 17, color: colors.text }]}>{p.name}</Text>
                  {p.id === 'yearly' && <Chip label={`Save ${saving}%`} bg={colors.butter} />}
                  {p.was ? <Chip label="Launch offer" bg={colors.butter} /> : null}
                </View>
                <Text style={[type.regular, { marginTop: 3, fontSize: 13, lineHeight: 18, color: colors.muted }]}>{blurb(p, price(p.id))}</Text>
                {offerLine(p) ? <Text style={[type.bold, { marginTop: 4, fontSize: 13, lineHeight: 18, color: colors.text }]}>🎁 {offerLine(p)}</Text> : null}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                {p.was ? (
                  <Text accessibilityLabel={`was ${formatPrice(p.was)}`} style={[type.regular, { fontSize: 14, color: colors.muted, textDecorationLine: 'line-through' }]}>{formatPrice(p.was)}</Text>
                ) : webOffer && !p.per ? (
                  <Text accessibilityLabel={`was ${listPrice(p.id).label}`} style={[type.regular, { fontSize: 14, color: colors.muted, textDecorationLine: 'line-through' }]}>{listPrice(p.id).label}</Text>
                ) : null}
                <Text style={[type.bold, { fontSize: 17, color: colors.text }]}>{priceLabel(p, price(p.id))}</Text>
              </View>
            </Squish>
          )
        })}
      </View>

      {web ? (
        <>
          <Squish ph-label="Agree: made now, no cancelling"
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            onPress={() => { tap(); setAgreed((a) => !a) }}
            style={{ marginTop: 22, flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}
          >
            <CheckCircle checked={agreed} size={24} />
            <Text style={[type.regular, { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text }]}>
              {plan.per
                ? `I agree my ${plan.name.toLowerCase()} plan renews automatically at ${price(plan.id).label} a ${plan.per} until I cancel, and that each song is made as soon as I start it, so it can’t be refunded except as described in the `
                : 'I want my song made now, and I understand that once it starts, it can’t be cancelled or refunded, except as described in the '}
              <Text accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(REFUND_URL)} style={[type.bold, { textDecorationLine: 'underline' }]}>Refund Policy</Text>.
            </Text>
          </Squish>
          <Button label={buttonLabel(plan, price(plan.id))} busy={busy === 'buy'} done={done} disabled={!agreed || busy !== null} onPress={buy} style={{ marginTop: 18 }} />
        </>
      ) : plan.id === 'song' && wallet.offer ? (
        <>
          <Button label={`Use code ${wallet.offer.code}: ${wallet.offer.percent}% off`} busy={busy === 'buy'} done={done} disabled={busy === 'restore'} onPress={redeem} style={{ marginTop: 22 }} />
          <Body muted size={12} style={{ marginTop: 8, textAlign: 'center' }}>We copy the code for you. Paste it in Apple’s box and confirm.</Body>
          <Button label={buttonLabel(plan, price(plan.id))} variant="ghost" size="md" disabled={busy !== null || done} onPress={buy} style={{ marginTop: 10 }} />
        </>
      ) : (
        <Button label={intro(plan) ? `Subscribe: first ${plan.per} ${intro(plan)}` : buttonLabel(plan, price(plan.id))} busy={busy === 'buy'} done={done} disabled={busy === 'restore'} onPress={buy} style={{ marginTop: 22 }} />
      )}
      {wallet.isTest && (
        <Body muted size={12} style={{ marginTop: 10, textAlign: 'center' }}>Test purchase. No money is taken yet.</Body>
      )}

      <Text style={[type.regular, { marginTop: 18, fontSize: 12, lineHeight: 17, color: colors.muted }]}>
        {web
          ? plan.per
            ? `Charged now in US dollars (${price(plan.id).label}) by Razorpay, our payment provider, then automatically every ${plan.per} until you cancel. Cancel any time in Profile, under Your plan: it stays active to the end of the ${plan.per} you’ve paid for. Your ${SONGS_PER_MONTH} songs refill each month; unused songs don’t carry over. Your bank may add a currency conversion fee. By paying, you agree to our Terms of Use and Refund Policy.`
            : `Charged once, in US dollars (${price(plan.id).label}), by Razorpay, our payment provider. Your bank may add a currency conversion fee. No subscription. By paying, you agree to our Terms of Use and Refund Policy.`
          : plan.per
          ? `Charged to your Apple Account when you confirm.${intro(plan) ? ` Your first ${plan.per} is ${intro(plan)}.` : ''} The ${plan.name.toLowerCase()} plan renews automatically at ${price(plan.id).label} a ${plan.per} unless you cancel at least 24 hours before it renews. Cancel any time in your iPhone’s Settings under your name, then Subscriptions. Your ${SONGS_PER_MONTH} songs refill each month; unused songs don’t carry over.`
          : 'Charged once to your Apple Account when you confirm. No subscription.'}
      </Text>

      <View style={{ marginTop: 16, flexDirection: 'row', justifyContent: 'center', gap: 18, flexWrap: 'wrap' }}>
        {!web && <Link label={busy === 'restore' ? 'Restoring…' : 'Restore purchases'} onPress={restore} />}
        <Link label="Terms of Use" onPress={() => WebBrowser.openBrowserAsync(TERMS_URL)} />
        {web && <Link label="Refund Policy" onPress={() => WebBrowser.openBrowserAsync(REFUND_URL)} />}
        <Link label="Privacy Policy" onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL)} />
      </View>
    </ScrollView>
  )
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable ph-label={label} accessibilityRole="link" hitSlop={8} onPress={() => { tap(); onPress() }}>
      <Text style={[type.bold, { fontSize: 13, color: colors.text, textDecorationLine: 'underline' }]}>{label}</Text>
    </Pressable>
  )
}

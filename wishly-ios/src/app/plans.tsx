// The payment page: one song, at one price (Kakuli, 18 Dec 2026), with the
// offer code while there is one. Opens from Review when the buyer has no songs
// left, and from Profile. Restore purchases and the Terms and Privacy links
// are Apple's rules for a page that sells.
// On the website (wallet.web) the same song is paid by card through Razorpay,
// with any offer already taken off by the backend. The buyer first ticks that
// the song is made straight away, so it can't then be cancelled
// (site/refund.html), and there's a Refund Policy link instead of Restore.
import { Image } from 'expo-image'
import { router, useLocalSearchParams } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useEffect, useState } from 'react'
import { Alert, Pressable, ScrollView, Text, View } from 'react-native'

import { CHRISTMAS_GIFTS, CodeTag } from '@/components/Offer'
import { CheckIcon } from '@/components/icons'
import { Body, Button, CheckCircle, success, tap } from '@/components/ui'
import { track, trackFailure } from '@/lib/analytics'
import { reachedPayment } from '@/lib/reminders'
import { CHRISTMAS } from '@/lib/season'
import { PRIVACY_URL, REFUND_URL, TERMS_URL } from '@/lib/site'
import { everydayTreat } from '@/lib/catalog'
import { PaidNotCounted, PurchaseCancelled, SignInFirst, useWallet } from '@/lib/wallet'
import { colors, radius, shade, type } from '@/theme'

const GIFTS = CHRISTMAS ? CHRISTMAS_GIFTS : require('../../assets/brand/offer-gift.png')

const INCLUDES = [
  'A one-minute song with their name in it',
  'A private page to share it, no account needed',
  'One correction round',
]

export default function Payment() {
  const { name } = useLocalSearchParams<{ name?: string }>()
  const wallet = useWallet()
  const [busy, setBusy] = useState<'buy' | 'code' | 'restore' | null>(null)
  const [done, setDone] = useState<'buy' | 'code' | null>(null)
  const [copied, setCopied] = useState(false) // the code's on the clipboard, Apple's box is next
  // A filled-in song waiting on payment: the reminders say so if they leave.
  useEffect(() => { if (name) reachedPayment() }, [name])
  const price = wallet.price('song').label
  const { offer, offerUsed, offerApplied: applied } = wallet
  // The website takes the offer off only while it's theirs to use; after that the
  // card is charged the full price, so show that (the offer itself still shows).
  const offerPrice = wallet.web && offerUsed ? null : wallet.offerPrice
  const treat = everydayTreat(wallet.price('song').currency)
  // The website: no Apple code box; the backend takes the offer off the price.
  const web = wallet.web
  const [agreed, setAgreed] = useState(false)

  // `code`: Apple's code sheet, with the code copied. Otherwise the full price.
  async function pay(how: 'buy' | 'code') {
    // The code works once per person (Kakuli, 18 Dec 2026).
    if (how === 'code' && offerUsed) {
      Alert.alert(`You’ve already used ${offer?.code ?? 'this code'}`, `It works once per person. You can still buy a song for ${price}.`,
        [{ text: 'Not now', style: 'cancel' }, { text: `Pay ${price}`, onPress: () => { pay('buy') } }])
      return
    }
    const about = how === 'code' ? { plan: 'song', code: true } : { plan: 'song' }
    setBusy(how)
    track('purchase_started', about)
    try {
      if (how === 'code') {
        // Apple's box can't be filled in for them, so tell them, briefly, to paste.
        setCopied(true)
        await new Promise((r) => setTimeout(r, 900))
      }
      await (how === 'code' ? wallet.redeemSong() : wallet.buy())
      track('purchase_done', about)
      setBusy(null)
      setDone(how)
      success()
      setTimeout(() => {
        router.back()
        wallet.runAfterPurchase()
      }, 450)
    } catch (e) {
      setBusy(null)
      setCopied(false)
      if (e instanceof PurchaseCancelled) return track('purchase_cancelled', about) // They closed Apple's sheet.
      if (e instanceof SignInFirst) return router.push('/sign-in')
      trackFailure(how === 'code' ? 'redeem code' : 'purchase', e)
      if (e instanceof PaidNotCounted) {
        return Alert.alert('Your payment went through', 'It’s taking a moment to reach your account. Refresh this page in a minute. If your song still isn’t paid for, write to hello@trywishly.co with the email you sign in with.')
      }
      if (web) {
        // The backend's own reason, e.g. "Payments on the website aren't open yet".
        const why = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
        return Alert.alert('Payment didn’t go through', why ?? 'Try again in a moment. If your card was charged, write to hello@trywishly.co and we’ll sort it out.')
      }
      if (how === 'code') Alert.alert('The code didn’t go through', 'Nothing was charged. Try again, or pay for the song as usual.')
      else Alert.alert('Payment didn’t go through', 'Nothing was charged. Try again in a moment.')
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
      Alert.alert('Nothing to restore', 'We couldn’t find a Wishly song bought with this Apple Account.')
    }
  }

  return (
    <ScrollView style={{ backgroundColor: colors.surface }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 26, paddingBottom: 32 }}>
      <Text accessibilityRole="header" style={[type.heading, { fontSize: 25, lineHeight: 30, letterSpacing: -0.4, color: colors.text }]}>
        {name ? `One step to ${name}’s song` : 'One song, one price'}
      </Text>
      <Body muted size={15} style={{ marginTop: 6, lineHeight: 21 }}>{name ? 'Pay once for this song.' : 'Pay once for each song.'} No subscription.</Body>

      <View style={{ marginTop: 20, borderRadius: radius.card, borderWidth: 1, borderColor: shade(0.14), overflow: 'hidden', backgroundColor: colors.surface }}>
        <View style={{ height: 150, flexDirection: 'row', alignItems: 'center', backgroundColor: CHRISTMAS ? colors.bg : colors.butter }}>
          <Image source={GIFTS} contentFit={CHRISTMAS ? 'cover' : 'contain'} style={{ width: 130, height: 150 }} accessibilityIgnoresInvertColors />
          <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 10 }}>
            <Text style={[type.bold, { fontSize: 14, color: colors.muted }]}>One song</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
              {offerPrice ? (
                // The old price, big enough to read, with a bold red line across it.
                <View accessibilityLabel={applied ? `Was ${wallet.wasPrice}` : `${price} without the code`} style={{ justifyContent: 'center' }}>
                  <Text style={[type.heading, { fontSize: 30, lineHeight: 38, color: colors.muted }]}>{wallet.wasPrice}</Text>
                  <View style={{ position: 'absolute', left: -4, right: -4, height: 3, borderRadius: 2, backgroundColor: colors.coral, transform: [{ rotate: '-14deg' }] }} />
                </View>
              ) : null}
              <Text style={[type.heading, { fontSize: 44, lineHeight: 52, color: colors.text }]}>{offerPrice ?? price}</Text>
            </View>
            {treat ? <Text style={[type.regular, { fontSize: 13, color: colors.muted, marginTop: -2 }]}>{treat}</Text> : null}
            {offer ? (
              <View style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[type.bold, { fontSize: 13, color: colors.coral }]}>{web && offerUsed ? `${offer.code} already used (once per person)` : `${offer.percent}% off${web ? ', already taken off' : applied ? ', applied' : ''}`}</Text>
                {web ? null : <CodeTag code={offer.code} size={11} />}
              </View>
            ) : null}
          </View>
        </View>
        <View style={{ padding: 16, gap: 10 }}>
          {INCLUDES.map((line) => (
            <View key={line} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <CheckIcon size={15} color={colors.green} />
              <Body size={15} style={{ flex: 1 }}>{line}</Body>
            </View>
          ))}
        </View>
      </View>

      {web ? (
        <>
          <Pressable ph-label="Agree: made now, no cancelling"
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            onPress={() => { tap(); setAgreed((a) => !a) }}
            style={{ marginTop: 22, flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}
          >
            <CheckCircle checked={agreed} size={24} />
            <Text style={[type.regular, { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text }]}>
              I want my song made now, and I understand that once it starts, it can’t be cancelled or refunded, except as described in the{' '}
              <Text accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(REFUND_URL)} style={[type.bold, { textDecorationLine: 'underline' }]}>Refund Policy</Text>.
            </Text>
          </Pressable>
          <Button label={`Pay ${offerPrice ?? price}`} busy={busy === 'buy'} done={done === 'buy'} disabled={!agreed || busy !== null} onPress={() => pay('buy')} style={{ marginTop: 18 }} />
          <Text style={[type.regular, { marginTop: 14, fontSize: 12, lineHeight: 17, color: colors.muted }]}>
            {`Charged once, in US dollars (${offerPrice ?? price}), by Razorpay, our payment provider. Your bank may add a currency conversion fee. No subscription. By paying, you agree to our Terms of Use and Refund Policy.`}
          </Text>
        </>
      ) : offer && !applied ? (
        <>
          <Button label={copied && busy === 'code' ? 'Code copied. Paste it in the next box' : offerPrice ? `Pay ${offerPrice} with ${offer.code}` : `Use ${offer.code}: ${offer.percent}% off`} trackAs="Pay with code" busy={busy === 'code' && !copied} done={done === 'code'} disabled={(busy !== null && busy !== 'code') || done === 'buy'} onPress={() => pay('code')} style={{ marginTop: 22 }} />
          <Button label={`Pay ${price} without the code`} trackAs="Pay full price" variant="ghost" size="md" busy={busy === 'buy'} done={done === 'buy'} disabled={(busy !== null && busy !== 'buy') || done === 'code'} onPress={() => pay('buy')} style={{ marginTop: 10 }} />
        </>
      ) : (
        <Button label={`Pay ${price}`} busy={busy === 'buy'} done={done === 'buy'} disabled={busy === 'restore'} onPress={() => pay('buy')} style={{ marginTop: 22 }} />
      )}
      {wallet.isTest && (
        <Body muted size={12} style={{ marginTop: 10, textAlign: 'center' }}>Test purchase. No money is taken yet.</Body>
      )}

      <View style={{ marginTop: 22, flexDirection: 'row', justifyContent: 'center', gap: 18, flexWrap: 'wrap' }}>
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

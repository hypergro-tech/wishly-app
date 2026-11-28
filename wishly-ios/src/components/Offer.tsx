// The first-time offer, shown on every main screen while it's theirs to use
// (Kakuli, 28 Nov 2026: big and colourful, like a shop's "30% off" card,
// no claim button). The code is used on the payment page.
// - OfferCard: Home's large coupon.
// - OfferStrip: the same coupon, smaller, for Create, Review, My songs and Profile.
// Both show nothing once the offer is off or they've bought (wallet.offer).
import { Image } from 'expo-image'
import { router } from 'expo-router'
import { Platform, StyleSheet, Text, View, type ViewStyle } from 'react-native'

import { Squish } from '@/components/motion'
import { tap } from '@/components/ui'
import { useWallet, type Offer } from '@/lib/wallet'
import { colors, shade, type } from '@/theme'

// The gift and cake from assets/brand/gift-objects.jpg, lifted off their background.
const GIFT = require('../../assets/brand/offer-gift.png')

// The web preview has no App Store, so no offer: EXPO_PUBLIC_OFFER_PREVIEW=1
// shows a sample there, to check the design.
const SAMPLE: Offer | null = Platform.OS === 'web' && process.env.EXPO_PUBLIC_OFFER_PREVIEW === '1' ? { code: 'WELCOME5', percent: 5 } : null

function useOffer() {
  return useWallet().offer ?? SAMPLE
}

// The coupon look (her pick of five, 28 Nov 2026): the gift and cake on teal,
// a dashed tear line with notches, the offer on butter.
function Tag({ code, bg, color }: { code: string; bg: string; color: string }) {
  return (
    <View style={{ paddingVertical: 4, paddingHorizontal: 9, borderRadius: 7, backgroundColor: bg }}>
      <Text style={[type.bold, { fontSize: 15, letterSpacing: 0.6, color }]}>{code}</Text>
    </View>
  )
}

export function OfferCard({ style }: { style?: ViewStyle }) {
  const offer = useOffer()
  if (!offer) return null
  const notch = { position: 'absolute' as const, left: 132, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.bg }
  return (
    <Squish ph-label="Offer card"
      accessibilityRole="button"
      accessibilityLabel={`First song ${offer.percent}% off with code ${offer.code}. Start a song.`}
      to={0.98}
      onPress={() => { tap(); router.navigate('/create') }}
      style={StyleSheet.flatten([{ marginTop: 18, height: 156, borderRadius: 24, backgroundColor: colors.butter, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' }, style])}
    >
      <View style={{ width: 143, height: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.teal }}>
        <Image source={GIFT} contentFit="contain" style={{ width: 112, height: 132 }} accessibilityIgnoresInvertColors />
      </View>
      <View style={{ height: '78%', borderLeftWidth: 2, borderStyle: 'dashed', borderColor: shade(0.35) }} />
      <View style={[notch, { top: -11 }]} />
      <View style={[notch, { bottom: -11 }]} />
      <View style={{ flex: 1, paddingHorizontal: 16 }}>
        <Text style={[type.bold, { fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.ink }]}>First song</Text>
        <Text style={[type.bold, { marginTop: 2, fontSize: 40, lineHeight: 44, letterSpacing: -1, color: colors.ink }]}>{offer.percent}% OFF</Text>
        <View style={{ marginTop: 8, alignSelf: 'flex-start' }}><Tag code={offer.code} bg={colors.coral} color={colors.ink} /></View>
      </View>
    </Squish>
  )
}

export function OfferStrip({ style, startsSong = false }: { style?: ViewStyle; startsSong?: boolean }) {
  const offer = useOffer()
  if (!offer) return null
  // A small coupon, like Home's card: the gift on teal, a dashed tear line, the offer on butter.
  const box = StyleSheet.flatten([{ marginTop: 18, height: 76, borderRadius: 18, backgroundColor: colors.butter, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' } as ViewStyle, style])
  const label = `${offer.percent}% off your first song with code ${offer.code}${startsSong ? '. Start a song.' : ', used when you pay.'}`
  const notch = { position: 'absolute' as const, left: 67, width: 16, height: 16, borderRadius: 8, backgroundColor: colors.bg }
  const body = (
    <>
      <View style={{ width: 75, height: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.teal }}>
        <Image source={GIFT} contentFit="contain" style={{ width: 54, height: 62 }} accessibilityIgnoresInvertColors />
      </View>
      <View style={{ height: '70%', borderLeftWidth: 2, borderStyle: 'dashed', borderColor: shade(0.35) }} />
      <View style={[notch, { top: -8 }]} />
      <View style={[notch, { bottom: -8 }]} />
      <View style={{ flex: 1, paddingHorizontal: 14 }}>
        <Text style={[type.bold, { fontSize: 17, color: colors.ink }]}>{offer.percent}% off your first song</Text>
        <View style={{ marginTop: 5, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={[type.regular, { fontSize: 13, color: colors.ink }]}>Use code</Text>
          <View style={{ paddingVertical: 2, paddingHorizontal: 6, borderRadius: 6, backgroundColor: colors.coral }}>
            <Text style={[type.bold, { fontSize: 12, letterSpacing: 0.6, color: colors.ink }]}>{offer.code}</Text>
          </View>
        </View>
      </View>
    </>
  )
  if (!startsSong) return <View accessible accessibilityLabel={label} style={box}>{body}</View>
  return (
    <Squish ph-label="Offer strip" accessibilityRole="button" accessibilityLabel={label} to={0.98} onPress={() => { tap(); router.navigate('/create') }} style={box}>
      {body}
    </Squish>
  )
}

// The offer, while it's theirs to use (wallet.offer, set in
// base44/shared/offer.ts). At Christmas Home shows it in the gift banner at
// the top (components/Season).
// - OfferCard: Home's card the rest of the year.
// - OfferStrip: a small coupon for Create, Review and the payment page.
import { Image } from 'expo-image'
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'

import { Squish } from '@/components/motion'
import { tap } from '@/components/ui'
import { CHRISTMAS, RED } from '@/lib/season'
import { startSong } from '@/lib/startSong'
import { useWallet } from '@/lib/wallet'
import { colors, shade, type } from '@/theme'

// The gift and cake from assets/brand/gift-objects.jpg, lifted off their background.
const GIFT = require('../../assets/brand/offer-gift.png')
export const CHRISTMAS_GIFTS = RED ? require('../../assets/season/red-gift.jpg') : require('../../assets/season/christmas-gifts.jpg')

// The code on a ticket with a dashed edge: red, or cream on the red Home.
export function CodeTag({ code, size = 15, tone = 'red', style }: { code: string; size?: number; tone?: 'red' | 'cream'; style?: StyleProp<ViewStyle> }) {
  const cream = tone === 'cream'
  return (
    <View style={[{ borderRadius: 9, padding: 3, backgroundColor: cream ? colors.onPage : colors.coral }, style]}>
      <View style={{ borderRadius: 6, borderWidth: 1, borderStyle: 'dashed', borderColor: cream ? '#B98A34' : colors.onAction, paddingVertical: size * 0.3, paddingHorizontal: size * 0.6 }}>
        <Text maxFontSizeMultiplier={1.1} style={[type.bold, { fontSize: size, letterSpacing: 0.8, color: cream ? colors.page : colors.onAction }]}>{code}</Text>
      </View>
    </View>
  )
}

export function OfferCard({ style }: { style?: ViewStyle }) {
  const { offer } = useWallet()
  if (!offer || CHRISTMAS) return null
  const notch = { position: 'absolute' as const, left: 132, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.bg }
  return (
    <Squish ph-label="Offer card"
      accessibilityRole="button"
      accessibilityLabel={`${offer.percent}% off your song with code ${offer.code}. Start a song.`}
      to={0.98}
      onPress={() => { tap(); startSong() }}
      style={StyleSheet.flatten([{ marginTop: 18, height: 156, borderRadius: 24, backgroundColor: colors.butter, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' }, style])}
    >
      <View style={{ width: 143, height: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.teal }}>
        <Image source={GIFT} contentFit="contain" style={{ width: 112, height: 132 }} accessibilityIgnoresInvertColors />
      </View>
      <View style={{ height: '78%', borderLeftWidth: 2, borderStyle: 'dashed', borderColor: shade(0.35) }} />
      <View style={[notch, { top: -11 }]} />
      <View style={[notch, { bottom: -11 }]} />
      <View style={{ flex: 1, paddingHorizontal: 16 }}>
        <Text style={[type.bold, { fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.ink }]}>Your song</Text>
        <Text style={[type.bold, { marginTop: 2, fontSize: 40, lineHeight: 44, letterSpacing: -1, color: colors.ink }]}>{offer.percent}% OFF</Text>
        <CodeTag code={offer.code} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
      </View>
    </Squish>
  )
}

export function OfferStrip({ style }: { style?: ViewStyle }) {
  const { offer, offerApplied } = useWallet()
  if (!offer) return null
  return (
    <View
      accessible
      accessibilityLabel={`${offer.percent}% off your song with code ${offer.code}, ${offerApplied ? 'already applied' : 'used when you pay'}.`}
      style={[{ height: 84, borderRadius: 18, backgroundColor: CHRISTMAS ? colors.surface : colors.butter, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' }, style]}
    >
      <Image source={CHRISTMAS ? CHRISTMAS_GIFTS : GIFT} contentFit={CHRISTMAS ? 'cover' : 'contain'} style={{ width: 84, height: 84, backgroundColor: colors.teal }} accessibilityIgnoresInvertColors />
      <View style={{ flex: 1, paddingHorizontal: 14 }}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[type.heading, { fontSize: 18, color: colors.ink }]}>{offer.percent}% off your song</Text>
        <View style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {offerApplied ? null : <Text style={[type.regular, { fontSize: 13, color: colors.ink }]}>Use code</Text>}
          <CodeTag code={offer.code} size={12} />
          {offerApplied ? <Text style={[type.regular, { fontSize: 13, color: colors.ink }]}>applied</Text> : null}
        </View>
      </View>
    </View>
  )
}

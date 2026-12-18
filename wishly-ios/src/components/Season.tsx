// The Christmas pieces (lib/season). Green look: the evergreen top bar with slow
// snow, the pine garland, and Home's gift banner. Red look: Home's wrapped gift
// with falling snow, and the gold ribbon on the other pages. Each shows nothing
// outside the season, so screens can simply include them.
import { Image } from 'expo-image'
import { StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { useReducedMotion } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Squish } from '@/components/motion'
import { CodeTag } from '@/components/Offer'
import { tap } from '@/components/ui'
import { CHRISTMAS, RED } from '@/lib/season'
import { useWallet } from '@/lib/wallet'
import { colors, type } from '@/theme'

const HERO = require('../../assets/season/christmas-hero.jpg')
const GARLAND = require('../../assets/season/christmas-garland.png')
const RED_HERO = require('../../assets/season/red-hero.jpg')
const RIBBON = require('../../assets/season/red-ribbon.png')

// Where each flake falls (across, in percent), its size, and its pace. None
// fall behind the logo or Sign in.
const FLAKES = [
  [2, 3, 12], [36, 4, 10], [41, 3, 14], [47, 3, 9], [55, 5, 13], [63, 3, 10], [71, 4, 12], [97, 3, 13],
] as const

function Snow({ height }: { height: number }) {
  if (useReducedMotion()) return null
  return (
    <View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {FLAKES.map(([x, size, seconds], i) => (
        <Animated.View
          key={x}
          style={{
            position: 'absolute', left: `${x}%`, top: -8, width: size, height: size, borderRadius: size, backgroundColor: '#FFFFFF', opacity: 0.55,
            animationName: { from: { transform: [{ translateY: 0 }, { translateX: 0 }] }, to: { transform: [{ translateY: height + 16 }, { translateX: i % 2 ? 14 : -14 }] } },
            animationDuration: seconds * 1000,
            animationDelay: -((i * 2.7) % seconds) * 1000, // already snowing when the screen opens
            animationIterationCount: 'infinite',
            animationTimingFunction: 'linear',
          }}
        />
      ))}
    </View>
  )
}

// The evergreen behind Home's logo. It reaches far above the screen, so
// pulling the page down shows no gap.
export function ChristmasBar({ height }: { height: number }) {
  if (!CHRISTMAS || RED) return null
  return (
    <>
      <View style={{ position: 'absolute', top: -600, left: 0, right: 0, height: 600 + height, backgroundColor: colors.bar }} />
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height }}><Snow height={height} /></View>
    </>
  )
}

// The red look's present: the paper, the gold bow and the snow, behind Home's
// logo and offer.
const redHeight = (width: number) => (width * 1566) / 1206

export function RedGift() {
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  if (!RED) return null
  const height = redHeight(width)
  return (
    <View pointerEvents="none" aria-hidden style={{ position: 'absolute', top: 0, left: 0, width, height }}>
      <Image source={RED_HERO} style={StyleSheet.absoluteFill} contentFit="fill" accessibilityIgnoresInvertColors />
      <SnowFall height={height} clear={insets.top + 54} />
    </View>
  )
}

// Where each flake falls (across, in percent), its size, its pace and how bright it is.
const FALL = [
  [3, 4, 11, 0.8], [9, 3, 15, 0.7], [14, 6, 9, 0.6], [19, 3, 13, 0.9], [25, 4, 12, 0.7], [30, 3, 16, 0.8], [35, 5, 10, 0.6],
  [40, 3, 13, 0.9], [44, 7, 8, 0.5], [48, 3, 15, 0.8], [52, 4, 11, 0.8], [56, 3, 14, 0.7], [60, 5, 10, 0.7], [64, 3, 12, 0.9],
  [68, 4, 15, 0.7], [72, 6, 9, 0.55], [77, 3, 13, 0.8], [82, 4, 11, 0.8], [86, 3, 16, 0.7], [90, 5, 10, 0.65], [94, 3, 12, 0.9], [98, 4, 14, 0.7],
  [6, 3, 14, 0.8], [17, 4, 10, 0.7], [33, 3, 12, 0.8], [46, 4, 14, 0.7], [58, 3, 9, 0.8], [75, 3, 11, 0.8], [88, 4, 13, 0.7], [23, 3, 11, 0.8],
] as const

// Snow over the present. It starts below the logo and Sign in (`clear`), except
// in the gap between them, and melts before the circles.
export function SnowFall({ height, clear }: { height: number; clear: number }) {
  if (useReducedMotion()) return null
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {FALL.map(([x, size, seconds, bright], i) => {
        const top = x > 42 && x < 72 ? -8 : clear
        const drift = (i % 2 ? 1 : -1) * (8 + (i % 4) * 4)
        const fall = (part: number, across: number) => [{ translateY: (height - 24 - top) * part }, { translateX: across }]
        return (
          <Animated.View
            key={i}
            style={{
              position: 'absolute', left: `${x}%`, top, width: size, height: size, borderRadius: size, backgroundColor: '#FFFFFF', opacity: 0,
              animationName: {
                '0%': { opacity: 0, transform: fall(0, 0) },
                '8%': { opacity: bright, transform: fall(0.08, drift * 0.4) },
                '35%': { opacity: bright, transform: fall(0.35, drift) },
                '70%': { opacity: bright, transform: fall(0.7, -drift) },
                '86%': { opacity: bright, transform: fall(0.86, -drift * 0.5) },
                '100%': { opacity: 0, transform: fall(1, 0) },
              },
              animationDuration: seconds * 1000,
              animationDelay: -((i * 3.1) % seconds) * 1000, // already snowing when the screen opens
              animationIterationCount: 'infinite',
              animationTimingFunction: 'linear',
            }}
          />
        )
      })}
    </View>
  )
}

const TUCK = RED ? 22 : 26 // how much of the garland (or the bow's pine) hides behind the bar above it
export const GARLAND_ROOM = CHRISTMAS ? (RED ? 68 : 64) : 0 // the space to leave for it above a title on the left
export const GARLAND_DROP = RED ? 122 : GARLAND_ROOM // the same above something in the middle, where the bow hangs lower

// Hangs from the bar above. `top` is where that bar ends.
export function Garland({ top = 0 }: { top?: number }) {
  const { width } = useWindowDimensions()
  if (!CHRISTMAS) return null
  if (RED) {
    const high = (width * 457) / 1320
    return (
      // Drawn from the very top, so the snow (Kakuli, 18 Dec 2026) falls from the
      // status bar down the red paper and slips behind the ribbon.
      <View pointerEvents="none" aria-hidden style={{ position: 'absolute', top: 0, left: 0, width, height: top + high - TUCK, overflow: 'hidden' }}>
        {/* The red paper runs down to the ribbon. */}
        <View style={{ height: top + high * 0.49 - TUCK, backgroundColor: colors.bar }} />
        <View style={{ position: 'absolute', top: 0, left: 0, width, height: top + high * 0.6 - TUCK }}>
          <SnowFall height={top + high * 0.6 - TUCK} clear={-8} />
        </View>
        <Image source={RIBBON} style={{ position: 'absolute', top: top - TUCK, left: 0, width, height: high }} contentFit="fill" accessibilityIgnoresInvertColors />
      </View>
    )
  }
  const high = (width * 332) / 1320
  return (
    <View pointerEvents="none" aria-hidden style={{ position: 'absolute', top, left: 0, width, height: high - TUCK, overflow: 'hidden' }}>
      <Image source={GARLAND} style={{ width, height: high, marginTop: -TUCK }} contentFit="fill" accessibilityIgnoresInvertColors />
    </View>
  )
}

// Home's banner: the offer while it's theirs to use, otherwise a Christmas line.
// `onStart`: opens Create with Christmas already picked.
export function ChristmasHero({ onStart, style }: { onStart: () => void; style?: StyleProp<ViewStyle> }) {
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const { offer } = useWallet()
  if (!CHRISTMAS) return null
  if (RED) {
    // Written on the present itself (RedGift), above the bow, with the code and
    // a Get started button side by side (Kakuli, 18 Dec 2026).
    return (
      <View style={StyleSheet.flatten([{ width, height: redHeight(width) - insets.top - 8 - 36, alignItems: 'center', paddingHorizontal: 16 }, style])}>
        <Text maxFontSizeMultiplier={1.1} style={[type.script, { fontSize: 27, lineHeight: 36, color: colors.cta }]}>{offer ? 'a gift for you' : 'Merry Christmas'}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1} style={[type.heading, { fontSize: 40, lineHeight: 50, letterSpacing: -0.5, color: colors.onPage }]}>{offer ? `${offer.percent}% off your song` : 'Give them a song'}</Text>
        <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {offer ? <CodeTag code={offer.code} tone="cream" /> : null}
          <Squish ph-label="Home: Get started"
            accessibilityRole="button"
            accessibilityLabel="Get started on a Christmas song"
            to={0.95}
            onPress={() => { tap(); onStart() }}
            // Frosted glass (Kakuli picked it, 18 Dec 2026), a little smaller than the code.
            style={{ height: 38, paddingLeft: 16, paddingRight: 13, borderRadius: 19, flexDirection: 'row', alignItems: 'center', gap: 4, overflow: 'hidden', backgroundColor: 'rgba(255,246,230,0.2)', borderWidth: 1.5, borderColor: 'rgba(255,246,230,0.7)' }}
          >
            <Text maxFontSizeMultiplier={1.2} style={[type.bold, { fontSize: 14, color: colors.onPage }]}>Get started</Text>
            <Text maxFontSizeMultiplier={1.2} style={[type.bold, { fontSize: 17, lineHeight: 19, color: colors.onPage }]}>›</Text>
          </Squish>
        </View>
      </View>
    )
  }
  return (
    <Squish ph-label="Home: Christmas banner"
      accessibilityRole="button"
      accessibilityLabel={offer ? `${offer.percent}% off your song with code ${offer.code}. Start a song.` : 'Give them a song this Christmas. Start a song.'}
      to={0.99}
      onPress={() => { tap(); onStart() }}
      style={StyleSheet.flatten([{ width, height: (width * 837) / 1290 }, style])}
    >
      <Image source={HERO} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
      <View style={{ position: 'absolute', left: '47%', right: 14, top: '27%', bottom: '8%', alignItems: 'center', justifyContent: 'center' }}>
        {offer ? (
          <>
            <Text maxFontSizeMultiplier={1.1} style={[type.bold, { fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.coral }]}>Christmas offer</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1} style={[type.heading, { marginTop: 4, fontSize: 42, lineHeight: 48, letterSpacing: -1, color: colors.text }]}>{offer.percent}% off</Text>
            <Text maxFontSizeMultiplier={1.1} style={[type.heading, { fontSize: 19, lineHeight: 24, color: colors.text }]}>your song</Text>
            <CodeTag code={offer.code} style={{ marginTop: 12 }} />
          </>
        ) : (
          <Text maxFontSizeMultiplier={1.1} style={[type.heading, { fontSize: 27, lineHeight: 33, textAlign: 'center', color: colors.text }]}>Give them a song this Christmas</Text>
        )}
      </View>
    </Squish>
  )
}


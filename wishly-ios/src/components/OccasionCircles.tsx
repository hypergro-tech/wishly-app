// The occasions at the top of Home: a row of small circles that scrolls
// sideways, like Instagram stories (Kakuli, 18 Dec 2026). A tap starts a song
// for that occasion.
import { Image } from 'expo-image'
import { ScrollView, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg'

import { Squish } from '@/components/motion'
import { tap } from '@/components/ui'
import { OCCASIONS } from '@/lib/catalog'
import { CHRISTMAS, RED } from '@/lib/season'
import { occasionLabel, occasionPeople, occasionPicture } from '@/lib/occasions'
import { colors, type } from '@/theme'

const RING = 72 // the circle with its ring
const LINE = 2.5
const FACE = RING - 2 * (LINE + 3) // a thin gap between the ring and the picture

export default function OccasionCircles({ onPick, style }: { onPick: (occasion: string) => void; style?: StyleProp<ViewStyle> }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[{ flexGrow: 0 }, style]}
      contentContainerStyle={{ paddingHorizontal: 14, gap: 4 }}
    >
      {OCCASIONS.map((o) => (
        <Squish ph-label={`Home: ${occasionLabel(o)}`}
          key={o}
          accessibilityRole="button"
          accessibilityLabel={`Start a song: ${occasionLabel(o)}`}
          to={0.92}
          onPress={() => { tap(); onPick(o) }}
          style={{ width: 82, alignItems: 'center' }}
        >
          <View style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={RING} height={RING} style={{ position: 'absolute' }}>
              <Defs>
                <LinearGradient id="ring" x1="0" y1="1" x2="1" y2="0">
                  <Stop offset="0" stopColor={RED ? '#B98A34' : '#FFC94D'} />
                  <Stop offset="0.5" stopColor={RED ? '#FBE7AE' : colors.coral} />
                  <Stop offset="1" stopColor={RED ? '#C99B45' : CHRISTMAS ? colors.green : '#B58CFF'} />
                </LinearGradient>
              </Defs>
              <Circle cx={RING / 2} cy={RING / 2} r={(RING - LINE) / 2} stroke="url(#ring)" strokeWidth={LINE} fill="none" />
            </Svg>
            <View style={{ width: FACE, height: FACE, borderRadius: FACE / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.fill }}>
              {occasionPeople(o)
                ? <Image source={occasionPeople(o)} style={{ width: FACE, height: FACE }} contentFit="cover" accessibilityIgnoresInvertColors />
                : <Image source={occasionPicture(o)} style={{ width: 44, height: 44 }} contentFit="contain" accessibilityIgnoresInvertColors />}
            </View>
          </View>
          <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={[type.bold, { marginTop: 6, fontSize: 13, lineHeight: 16, textAlign: 'center', color: colors.onPage }]}>{occasionLabel(o)}</Text>
        </Squish>
      ))}
    </ScrollView>
  )
}

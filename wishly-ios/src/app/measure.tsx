// UK and Europe only: asked once, before Google or Clarity collect anything
// (lib/measure). Both answers look alike on purpose; Profile can change it.
import { router } from 'expo-router'
import { ScrollView, Text } from 'react-native'

import { Body, Button } from '@/components/ui'
import { askApple, setMeasuring } from '@/lib/measure'
import { colors, type } from '@/theme'

export default function Measure() {
  const answer = async (yes: boolean) => {
    await setMeasuring(yes)
    router.back()
    // Apple's pop-up can't show over a sheet that's still closing.
    if (yes) setTimeout(askApple, 700)
  }

  return (
    <ScrollView style={{ backgroundColor: colors.surface }} contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 28 }}>
      <Text accessibilityRole="header" style={[type.bold, { fontSize: 24, lineHeight: 28, letterSpacing: -0.4, color: colors.text, textAlign: 'center' }]}>
        Can we see what’s working?
      </Text>
      <Body muted style={{ marginTop: 8, lineHeight: 21, textAlign: 'center' }}>
        With your OK, Google and Microsoft help us see which ads bring people to Wishly and where the app is confusing. Names, your story and your lyrics are never included. You can change this any time in Profile.
      </Body>
      <Button label="Yes, that’s OK" variant="ghost" onPress={() => answer(true)} style={{ marginTop: 22 }} />
      <Button label="No, thanks" variant="ghost" onPress={() => answer(false)} style={{ marginTop: 10 }} />
    </ScrollView>
  )
}

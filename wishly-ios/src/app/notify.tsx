// Two asks, each once per phone:
// - kind "welcome" (28 Nov 2026): on Home, for every new person: reminders
//   for the days that matter, a nudge for an unfinished song, and offers.
// - otherwise right after the first song is placed: "your song is ready".
import { router, useLocalSearchParams } from 'expo-router'
import { Pressable, ScrollView, Text } from 'react-native'
import Animated, { useReducedMotion } from 'react-native-reanimated'

import { BellIcon } from '@/components/icons'
import { Body, Button, tap } from '@/components/ui'
import { popIn, stillFade } from '@/lib/motion'
import { notNow, notNowWelcome, turnOnNotifications, turnOnReminders } from '@/lib/notifications'
import { rememberPushToken } from '@/api/orders'
import { merry } from '@/lib/season'
import { colors, type } from '@/theme'

// The bell swings from its top, a small ring, once the sheet is up.
const RING = {
  '0%': { transform: [{ rotate: '0deg' }] },
  '15%': { transform: [{ rotate: '16deg' }] },
  '30%': { transform: [{ rotate: '-14deg' }] },
  '45%': { transform: [{ rotate: '10deg' }] },
  '60%': { transform: [{ rotate: '-6deg' }] },
  '75%': { transform: [{ rotate: '3deg' }] },
  '100%': { transform: [{ rotate: '0deg' }] },
}

export default function Notify() {
  const { name, day, id, kind } = useLocalSearchParams<{ name?: string; day?: string; id?: string; kind?: string }>()
  const welcome = kind === 'welcome'
  const still = useReducedMotion()

  return (
    <ScrollView style={{ backgroundColor: colors.surface }} contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 24, paddingTop: 28, paddingBottom: 28 }}>
      <Animated.View
        entering={still ? stillFade() : popIn(150)}
        style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center' }}
      >
        <Animated.View
          style={still ? null : { transformOrigin: 'top center', animationName: RING, animationDuration: 900, animationDelay: 550, animationTimingFunction: 'ease-in-out' }}
        >
          <BellIcon color={colors.onAction} />
        </Animated.View>
      </Animated.View>
      <Text accessibilityRole="header" style={[type.bold, { marginTop: 18, fontSize: 24, lineHeight: 28, letterSpacing: -0.4, color: colors.text, textAlign: 'center' }]}>
        {welcome ? 'Never miss a day that matters' : merry(`Want a jingle when ${name ? `${name}’s` : 'your'} song is ready? 🔔`, `Want a heads-up when ${name ? `${name}’s` : 'your'} song is ready?`)}
      </Text>
      <Body muted style={{ marginTop: 8, lineHeight: 21, textAlign: 'center' }}>
        {welcome
          ? 'We’ll remind you before birthdays, Christmas and Valentine’s, nudge you if you leave a song halfway, and tell you about offers. Never more than one a day, and you can turn them off any time in Profile.'
          : `One notification${day ? ` on ${day}` : ''}, when it’s ready to listen and check. Nothing else.`}
      </Body>
      <Button label="Turn on notifications" onPress={async () => { if (welcome) await turnOnReminders(); else if ((await turnOnNotifications()) && id) rememberPushToken(id); router.back() }} style={{ marginTop: 22, alignSelf: 'stretch' }} />
      <Pressable ph-label="Notifications: Not now" accessibilityRole="button" onPress={() => { tap(); if (welcome) notNowWelcome(); else notNow(); router.back() }} style={{ marginTop: 6, height: 44, paddingHorizontal: 16, justifyContent: 'center' }}>
        <Text style={[type.bold, { fontSize: 15, color: colors.muted }]}>Not now</Text>
      </Pressable>
    </ScrollView>
  )
}

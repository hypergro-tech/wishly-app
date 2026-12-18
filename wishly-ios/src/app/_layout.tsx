// The Base44 SDK makes request IDs with `uuid`, which needs crypto.getRandomValues.
import 'react-native-get-random-values'

import { setAudioModeAsync } from 'expo-audio'
import { Stack, router } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'

import { SessionProvider, useSession } from '@/api/session'
import { AnalyticsProvider } from '@/lib/analytics'
import { DraftProvider } from '@/lib/draft'
import { listOrders } from '@/api/orders'
import { useOpenedNotification } from '@/lib/notifications'
import { songOrdered, startReminders } from '@/lib/reminders'
import { PlayerProvider } from '@/lib/player'
import { CHRISTMAS } from '@/lib/season'
import { SongReadyProvider } from '@/lib/songReady'
import { TapSparkles } from '@/components/Sparkle'
import { WalletProvider } from '@/lib/wallet'
import { colors, type } from '@/theme'

SplashScreen.preventAutoHideAsync()

// Deep links straight to a screen above the tabs still get the tabs beneath.
export const unstable_settings = { anchor: '(tabs)' }

const sheet = {
  presentation: 'formSheet',
  headerShown: false,
  sheetGrabberVisible: true,
  sheetCornerRadius: 28,
  contentStyle: { backgroundColor: colors.surface },
} as const

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <AnalyticsProvider>
        <SessionProvider>
          <WalletProvider>
            <DraftProvider>
              <PlayerProvider>
                <SongReadyProvider>
                  <TapSparkles>
                    <RootStack />
                  </TapSparkles>
                </SongReadyProvider>
              </PlayerProvider>
            </DraftProvider>
          </WalletProvider>
        </SessionProvider>
      </AnalyticsProvider>
    </GestureHandlerRootView>
  )
}

function RootStack() {
  const { ready, user } = useSession()

  useEffect(() => {
    // Previews should play even with the ring/silent switch on silent.
    setAudioModeAsync({ playsInSilentMode: true })
  }, [])

  useEffect(() => {
    if (ready) SplashScreen.hideAsync()
  }, [ready])

  // Quiet notifications, and reminders for anyone who leaves before their
  // first song. Someone whose account already has songs never gets them.
  useEffect(startReminders, [])
  useEffect(() => {
    if (user) listOrders().then((o) => { if (o.length) songOrdered() }).catch(() => {})
  }, [user])

  // Tapping "your song is ready" opens that song, whether the app was
  // closed or in the background.
  const opened = useOpenedNotification()
  useEffect(() => {
    const url = opened?.notification.request.content.data?.url
    if (ready && typeof url === 'string') router.push(url as never)
  }, [opened, ready])

  if (!ready) return null

  return (
    <>
      <StatusBar style={CHRISTMAS ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerTintColor: colors.onBar,
          headerStyle: { backgroundColor: colors.bar },
          headerTitleStyle: { ...type.bold, fontSize: 16, color: colors.onBar } as never,
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="review" options={{ title: 'Review' }} />
        <Stack.Screen name="songs" options={{ title: 'My songs' }} />
        <Stack.Screen name="song/[id]" options={{ title: 'Your song' }} />
        {/* The player draws its own rise, fall and swipe to close. */}
        <Stack.Screen name="player" options={{ presentation: 'transparentModal', animation: 'none', headerShown: false, contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="fix/[id]" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
        <Stack.Screen name="story/[key]" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
        <Stack.Screen name="message/[id]" options={{ ...sheet, sheetAllowedDetents: [0.68, 0.92] }} />
        <Stack.Screen name="welcome" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="sign-in" options={{ ...sheet, sheetAllowedDetents: [0.62, 0.95] }} />
        <Stack.Screen name="plans" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
        <Stack.Screen name="notify" options={{ ...sheet, sheetAllowedDetents: 'fitToContents' }} />
        <Stack.Screen name="gift/[token]" options={{ presentation: 'fullScreenModal', headerShown: false }} />
        <Stack.Screen name="auth" options={{ headerShown: false, animation: 'none' }} />
        <Stack.Screen name="api/apps/auth/final-callback" options={{ headerShown: false, animation: 'none' }} />
      </Stack>
    </>
  )
}

// Who's signed in, settings, and the website's help and policy pages.
import Constants from 'expo-constants'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { useBottomTabBarHeight } from 'expo-router/js-tabs'
import { Alert, Linking, Pressable, ScrollView, Switch, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSession } from '@/api/session'
import { ScrollHeader, useScrollHeader } from '@/components/glass'
import { ChevronRightIcon } from '@/components/icons'
import { GARLAND_ROOM, Garland } from '@/components/Season'
import { Body, Button, Title, tap } from '@/components/ui'
import { SONGS_PER_MONTH, planById } from '@/lib/catalog'
import { canMeasure, measuring, setMeasuring } from '@/lib/measure'
import { remindersOff, sendTestNotification, setRemindersOff } from '@/lib/notifications'
import { HELP, LEGAL, openSitePage } from '@/lib/site'
import { useInstall } from '@/lib/pwa'
import { useWallet } from '@/lib/wallet'
import { merry } from '@/lib/season'
import { colors, type, shade } from '@/theme'
import { usePageStyle } from '@/lib/layout'

export default function Profile() {
  const page = usePageStyle('form') // a centered column on a computer
  const insets = useSafeAreaInsets()
  const tabBar = useBottomTabBarHeight()
  const header = useScrollHeader(12)
  const { isBase44, user, signOut, deleteAccount } = useSession()
  const name = user?.full_name?.trim()
  const wallet = useWallet()
  const [testing, setTesting] = useState(false)
  // Reminders and offers (lib/reminders): on unless they turn them off here.
  const [reminders, setReminders] = useState(true)
  useEffect(() => { remindersOff().then((off) => setReminders(!off)) }, [])
  // Google Ads measurement and Clarity (lib/measure).
  const [measured, setMeasured] = useState(false)
  useEffect(() => { measuring().then(setMeasured) }, [])
  const plan = wallet.plan ? planById(wallet.plan.id) : null
  // The website: no App Store to restore from, and no phone notifications or
  // reminders (they're the iPhone's), so those rows stay in the app only.
  const web = wallet.web
  // The website: add Wishly to the home screen (lib/pwa).
  const installer = useInstall()
  const refill = wallet.refillsOn?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

  const restore = async () => {
    const found = await wallet.restore().catch(() => false)
    Alert.alert(found ? 'Purchases restored' : 'Nothing to restore', found ? 'Your songs are back.' : 'We couldn’t find a Wishly song bought with this Apple Account.')
  }

  const planEnds = wallet.planEnds?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  const cancelPlan = () =>
    Alert.alert(
      'Cancel your plan?',
      `It won’t renew. You keep your plan and its songs until ${planEnds}.`,
      [
        { text: 'Keep my plan', style: 'cancel' },
        {
          text: 'Cancel plan',
          style: 'destructive',
          onPress: () =>
            wallet.cancelPlan().then(
              () => Alert.alert('Plan cancelled', `Your plan stays active until ${planEnds}.`),
              () => Alert.alert('Couldn’t cancel your plan', 'Check your connection and try again, or write to hello@trywishly.co.'),
            ),
        },
      ],
    )

  const logOut = () =>
    Alert.alert('Log out of Wishly?', 'Your songs stay saved to your account.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => signOut() },
    ])

  const deleteForGood = () =>
    Alert.alert(
      'Delete your account?',
      'This deletes your account and every song in it. Gift links you’ve sent will stop working. This can’t be undone.' + (plan ? '\n\nApple keeps charging for your plan until you cancel it in Settings → your name → Subscriptions.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: () =>
            deleteAccount().catch(() =>
              Alert.alert('Couldn’t delete your account', 'Check your connection and try again.'),
            ),
        },
      ],
    )

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        onScroll={header.onScroll}
        scrollEventThrottle={header.scrollEventThrottle}
        contentContainerStyle={[{ paddingTop: insets.top + 16 + GARLAND_ROOM, paddingHorizontal: 20, paddingBottom: tabBar + 32 }, page]}
        scrollIndicatorInsets={{ bottom: tabBar }}
      >
        <Garland top={insets.top} />
        <Title size={34}>Profile</Title>

        {user ? (
          <View style={{ marginTop: 16, padding: 18, borderRadius: 22, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.lilac, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={[type.bold, { fontSize: 22, color: colors.ink }]}>{(name || user.email)[0].toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              {name ? <Text numberOfLines={1} style={[type.bold, { fontSize: 19, color: colors.text }]}>{name}</Text> : null}
              <Text numberOfLines={1} style={[type.regular, { fontSize: 14, color: colors.muted, marginTop: name ? 2 : 0 }]}>{user.email}</Text>
              {!isBase44 && <Text style={[type.regular, { fontSize: 12, color: colors.muted, marginTop: 4 }]}>Demo mode: songs are saved on this phone only.</Text>}
            </View>
          </View>
        ) : (
          <View style={{ marginTop: 16, padding: 18, borderRadius: 22, backgroundColor: colors.surface }}>
            <Text style={[type.bold, { fontSize: 19, color: colors.text }]}>Your songs, on any device.</Text>
            <Body muted size={14} style={{ marginTop: 4 }}>{merry('Sign in so Santa knows where to deliver 🎅', 'Sign in to keep every song you make.')}</Body>
            <Button label="Sign in" size="md" onPress={() => router.push('/sign-in')} style={{ marginTop: 14 }} />
          </View>
        )}

        <Section title="Your songs">
          <Row label="My songs" onPress={() => router.push('/songs')} />
          <Row label="Start a new song" onPress={() => router.navigate('/create')} />
          {installer.kind === 'prompt' && <Row label="Install Wishly" detail="Add to home screen" onPress={() => { installer.install().catch(() => {}) }} />}
          {installer.kind === 'ios' && (
            <Row label="Add Wishly to your Home Screen" onPress={() => Alert.alert('Add Wishly to your Home Screen', 'In Safari, tap the Share button, then “Add to Home Screen”. Wishly then opens like an app.')} />
          )}
        </Section>

        {/* Monthly and yearly are no longer sold, on the iPhone or the website
            (Kakuli, 18 Dec 2026); someone who already has one still sees it,
            and can manage it: Apple's in Settings, a website plan here. */}
        <Section title="Purchases">
          {plan && (
            <Row
              label={`${plan.name} plan`}
              detail={`${wallet.planSongsLeft} of ${SONGS_PER_MONTH} left · refills ${refill}`}
              onPress={() => (wallet.planSource === 'apple' ? Linking.openURL('https://apps.apple.com/account/subscriptions') : router.navigate('/create'))}
            />
          )}
          <Row label="One song" detail={wallet.singles > 0 ? `${wallet.singles} to use` : wallet.price('song').label} onPress={() => (wallet.singles > 0 ? router.navigate('/create') : router.push('/plans'))} />
          {plan && wallet.planSource === 'apple' && <Row label="Manage subscription" detail="Apple" onPress={() => Linking.openURL('https://apps.apple.com/account/subscriptions')} />}
          {plan && wallet.planSource === 'razorpay' && (wallet.planCancelled
            ? <Row label="Plan cancelled" detail={`ends ${planEnds}`} onPress={() => Alert.alert('Plan cancelled', `Your plan stays active until ${planEnds}.`)} />
            : <Row label="Cancel plan" detail={`renews ${planEnds}`} onPress={cancelPlan} />)}
          {!web && <Row label="Restore purchases" onPress={restore} />}
          {wallet.isTest && (wallet.plan || wallet.singles > 0) ? <Row label="Clear test purchases" onPress={() => wallet.resetTest()} /> : null}
        </Section>

        {!web && <Section title="Settings">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: shade(0.06) }}>
            <View style={{ flex: 1 }}>
              <Text style={[type.regular, { fontSize: 16, color: colors.text }]}>Reminders and offers</Text>
              <Text style={[type.regular, { marginTop: 2, fontSize: 13, color: colors.muted }]}>Birthdays, Christmas, Valentine’s, and offers</Text>
            </View>
            <Switch
              value={reminders}
              onValueChange={(on) => { tap(); setReminders(on); setRemindersOff(!on) }}
              trackColor={{ true: colors.coral, false: shade(0.2) }}
              accessibilityLabel="Reminders and offers"
            />
          </View>
          {canMeasure && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: shade(0.06) }}>
              <View style={{ flex: 1 }}>
                <Text style={[type.regular, { fontSize: 16, color: colors.text }]}>Share app usage</Text>
                <Text style={[type.regular, { marginTop: 2, fontSize: 13, color: colors.muted }]}>Helps us see which ads work. Never names or lyrics.</Text>
              </View>
              <Switch
                value={measured}
                onValueChange={(on) => { tap(); setMeasured(on); setMeasuring(on) }}
                trackColor={{ true: colors.coral, false: shade(0.2) }}
                accessibilityLabel="Share app usage"
              />
            </View>
          )}
          <Row label="Notifications" detail="iPhone Settings" onPress={() => Linking.openSettings()} />
          {/* For testing: finds out why "your song is ready" doesn't arrive.
              Hidden once Wishly is launched (base44/shared/launch.ts). */}
          {!wallet.launched && (
            <Row label="Send a test notification" detail={testing ? 'Sending…' : undefined} onPress={async () => {
              if (testing) return
              setTesting(true)
              const result = await sendTestNotification()
              setTesting(false)
              Alert.alert('Test notification', result)
            }} />
          )}
        </Section>}

        <Section title="Help">
          {HELP.map((p) => <Row key={p.path} label={p.label} onPress={() => openSitePage(p.path)} />)}
        </Section>

        <Section title="Legal">
          {LEGAL.map((p) => <Row key={p.path} label={p.label} onPress={() => openSitePage(p.path)} />)}
        </Section>

        {user && <Button label="Log out" variant="ghost" size="md" onPress={logOut} style={{ marginTop: 28 }} />}
        {user && (
          <Pressable ph-label="Delete my account" accessibilityRole="button" onPress={deleteForGood} hitSlop={8} style={{ marginTop: 14, alignSelf: 'center' }}>
            <Text style={[type.regular, { fontSize: 14, color: colors.muted, textDecorationLine: 'underline' }]}>Delete my account</Text>
          </Pressable>
        )}

        <Text style={[type.regular, { marginTop: 20, fontSize: 12, color: colors.muted, textAlign: 'center' }]}>
          Wishly {Constants.expoConfig?.version ?? ''}
        </Text>
      </ScrollView>
      <ScrollHeader title="Profile" solid={header.solid} />
    </View>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode[] | React.ReactNode }) {
  return (
    <>
      <Text accessibilityRole="header" style={[type.bold, { marginTop: 28, marginBottom: 8, marginLeft: 4, fontSize: 13, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 }]}>{title}</Text>
      <View style={{ borderRadius: 18, backgroundColor: colors.surface, overflow: 'hidden' }}>{children}</View>
    </>
  )
}

function Row({ label, detail, onPress }: { label: string; detail?: string; onPress: () => void }) {
  return (
    <Pressable ph-label={label}
      accessibilityRole="button"
      onPress={() => { tap(); onPress() }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 16, backgroundColor: pressed ? colors.fill : 'transparent', borderBottomWidth: 1, borderBottomColor: shade(0.06) })}
    >
      <Text style={[type.regular, { flex: 1, fontSize: 16, color: colors.text }]}>{label}</Text>
      {detail ? <Text style={[type.regular, { fontSize: 14, color: colors.muted }]}>{detail}</Text> : null}
      <ChevronRightIcon />
    </Pressable>
  )
}

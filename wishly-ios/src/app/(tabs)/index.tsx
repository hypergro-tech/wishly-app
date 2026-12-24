import { router, useFocusEffect } from 'expo-router'
import { useBottomTabBarHeight } from 'expo-router/js-tabs'
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { listOrders, type Order } from '@/api/orders'
import { useSession } from '@/api/session'
import { Logo } from '@/components/brand'
import Cover from '@/components/Cover'
import { ScrollHeader, useScrollHeader } from '@/components/glass'
import { PlayIcon } from '@/components/icons'
import { Squish } from '@/components/motion'
import OccasionCircles from '@/components/OccasionCircles'
import { Body, Button, Eyebrow, tap } from '@/components/ui'
import { HOME_EXAMPLES, type Example } from '@/lib/catalog'
import { useDraft } from '@/lib/draft'
import { openPlayer } from '@/lib/flight'
import { WELCOMED, seen } from '@/lib/once'
import { shouldAskToMeasure } from '@/lib/measure'
import { shouldAskWelcome } from '@/lib/notifications'
import { exampleTrack, usePlayer } from '@/lib/player'
import { forWhom, orderCover, songTitle } from '@/lib/songs'
import { useWallet } from '@/lib/wallet'
import { OfferCard } from '@/components/Offer'
import { ChristmasBar, ChristmasHero, RedGift } from '@/components/Season'
import { CHRISTMAS, RED } from '@/lib/season'
import { colors, tint, type, shade } from '@/theme'
import { usePageStyle, useDesktop } from '@/lib/layout'

const STEPS = [
  { tint: colors.lilac, title: 'Tell us one memory', sub: 'The nickname, the joke, the Sunday ritual.' },
  { tint: colors.butter, title: 'We write and sing it', sub: 'A one-minute song, ready in minutes.' },
  { tint: colors.mint, title: 'You listen, check, then give', sub: 'Fix any name or fact before it’s sent.' },
]

export default function Home() {
  const wallet = useWallet()
  const insets = useSafeAreaInsets()
  const tabBar = useBottomTabBarHeight()
  const header = useScrollHeader(56)
  // A computer: a wider page, side-by-side cards, grids instead of rows.
  const desktop = useDesktop()
  // Side by side only with room beside the sidebar (not an iPad held upright).
  const page = usePageStyle('wide')
  const { user } = useSession()
  const { set } = useDraft()
  const [orders, setOrders] = useState<Order[] | null>(null)

  // First launch: show the welcome once, over Home.
  useEffect(() => { seen(WELCOMED).then((done) => { if (!done) router.push('/welcome') }) }, [])

  // Once the welcome is done, ask once about reminders and offers
  // (lib/notifications). Not over the welcome, and not on the first frame.
  useFocusEffect(useCallback(() => {
    const t = setTimeout(async () => {
      if (!(await seen(WELCOMED))) return
      if (await shouldAskWelcome()) router.push({ pathname: '/notify', params: { kind: 'welcome' } })
      // The next time Home is in front: measuring ads (lib/measure).
      else if (await shouldAskToMeasure()) router.push('/measure')
    }, 1200)
    return () => clearTimeout(t)
  }, []))

  useFocusEffect(useCallback(() => {
    if (!user) setOrders([]) // Songs belong to an account.
    else listOrders().then(setOrders).catch(() => setOrders([]))
  }, [user]))

  const all = orders ?? []
  const firstVisit = orders !== null && orders.length === 0
  const ready = all.find((o) => o.status === 'ready_for_review')
  const working = all.filter((o) => o.status === 'in_production' || o.status === 'correction_requested').slice(0, 2)
  const first = user?.full_name ? user.full_name.split(' ')[0] : null

  const startFor = (occasion: string) => {
    set('occasion', occasion)
    router.navigate('/create')
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView
        onScroll={header.onScroll}
        scrollEventThrottle={header.scrollEventThrottle}
        contentContainerStyle={[{ paddingTop: insets.top + 8, paddingBottom: tabBar + 32 }, page]}
        scrollIndicatorInsets={{ bottom: tabBar }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <RedGift />
        <ChristmasBar height={insets.top + 56} />
        {/* The sidebar has the logo and Sign in on a computer. */}
        {!desktop && <View style={{ paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Logo size={25} reversed={CHRISTMAS} />
          {user ? (
            <Squish ph-label="Your profile"
              accessibilityRole="button"
              accessibilityLabel="Your profile"
              to={0.9}
              onPress={() => { tap(); router.navigate('/profile') }}
              style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.lilac, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={[type.bold, { fontSize: 15, color: colors.ink }]}>{(first ?? user.email)[0].toUpperCase()}</Text>
            </Squish>
          ) : (
            <Squish ph-label="Home: Sign in"
              accessibilityRole="button"
              to={0.94}
              onPress={() => { tap(); router.push('/sign-in') }}
              style={({ pressed }) => ({ height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: CHRISTMAS ? 'rgba(255,250,245,0.55)' : shade(0.28), justifyContent: 'center', backgroundColor: pressed ? colors.fill : 'transparent' })}
            >
              <Text style={[type.bold, { fontSize: 14, color: colors.onBar }]}>Sign in</Text>
            </Squish>
          )}
        </View>}

        {/* Until Christmas: the gift banner with the offer, above everything else. */}
        <ChristmasHero onStart={() => startFor('Christmas')} style={{ marginTop: RED ? 0 : 12 }} />
        <OccasionCircles onPick={startFor} style={{ marginTop: RED ? -10 : CHRISTMAS ? 10 : 18, marginBottom: -8 }} />

        {ready && (
          <Squish ph-label="Home: Ready song"
            accessibilityRole="button"
            onPress={() => { tap(); router.push(`/song/${ready.id}`) }}
            style={{ marginTop: 16, marginHorizontal: 20, padding: 14, borderRadius: 22, backgroundColor: colors.surface, flexDirection: 'row', gap: 14, alignItems: 'center' }}
          >
            <Cover spec={orderCover(ready)} size={96} />
            <View style={{ flex: 1 }}>
              <Eyebrow color={colors.coral}>Ready to listen and check</Eyebrow>
              <Text style={[type.bold, { fontSize: 19, lineHeight: 23, color: colors.text, marginTop: 6 }]}>A song for {forWhom(ready)}</Text>
              <Text style={[type.regular, { fontSize: 14, color: colors.muted, marginTop: 2 }]}>{ready.occasion} · from you</Text>
              <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.coral }}>
                <PlayIcon size={11} color={colors.onAction} />
                <Text style={[type.bold, { fontSize: 14, color: colors.onAction }]}>Listen</Text>
              </View>
            </View>
          </Squish>
        )}

        {working.map((o) => (
          <Squish ph-label="Home: Song in list"
            key={o.id}
            accessibilityRole="button"
            onPress={() => { tap(); router.push(`/song/${o.id}`) }}
            style={{ marginTop: 10, marginHorizontal: 20, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.surface, flexDirection: 'row', gap: 12, alignItems: 'center' }}
          >
            <Cover spec={{ ...orderCover(o), name: '' }} size={48} />
            <View style={{ flex: 1 }}>
              <Text style={[type.bold, { fontSize: 15, color: colors.text }]}>
                {o.status === 'correction_requested' ? `Making your correction to ${songTitle(o)}` : `Writing ${forWhom(o)}’s song`}
              </Text>
              <View style={{ marginTop: 8, height: 4, borderRadius: 2, backgroundColor: shade(0.12) }}>
                <View style={{ width: o.status === 'correction_requested' ? '75%' : '40%', height: 4, borderRadius: 2, backgroundColor: tint(orderCover(o).tint) }} />
              </View>
            </View>
            <Text style={[type.regular, { fontSize: 13, color: colors.muted }]}>In a minute</Text>
          </Squish>
        ))}

        {/* Example songs, two to a row like Spotify's song list (Kakuli, 18 Dec 2026). */}
        <Text accessibilityRole="header" style={[type.heading, { marginTop: 24, marginHorizontal: 20, fontSize: 21, color: colors.onPage }]}>Hear a Wishly song</Text>
        <View style={{ marginTop: 14, marginHorizontal: 20, flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 14 }}>
          {HOME_EXAMPLES.map((e) => <ExampleTile key={e.id} example={e} />)}
        </View>

        {/* Santa's card, for everyone over Christmas (Kakuli, 18 Dec 2026: "to all it needs to be shown").
            With the offer it's the price deal; otherwise a fun nudge to make a song. */}
        {CHRISTMAS && (
          <Squish ph-label="Home: Santa card"
            accessibilityRole="button"
            accessibilityLabel={wallet.offer && wallet.offerPrice
              ? `Christmas offer: ${wallet.offerPrice} a song instead of ${wallet.price('song').label}, with code ${wallet.offer.code}. One correction round included.`
              : 'Ho ho ho! Make a Christmas song for someone you love.'}
            to={0.97}
            onPress={() => { tap(); startFor('Christmas') }}
            style={{ marginTop: 24, marginHorizontal: 16, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: RED ? colors.cta : colors.coral, alignItems: 'center' }}
          >
            <Text style={[type.script, { fontSize: 22, color: RED ? colors.cta : colors.coral }]}>{wallet.offer && wallet.offerPrice ? 'Ho ho ho! Santa’s deal' : 'Ho ho ho!'}</Text>
            {wallet.offer && wallet.offerPrice ? (
              <>
                <Text style={[type.bold, { marginTop: 2, fontSize: 16, color: colors.onPage, textAlign: 'center' }]}>
                  🎄 <Text style={{ textDecorationLine: 'line-through', fontWeight: '400', color: colors.onPageMuted }}>{wallet.price('song').label}</Text> {wallet.offerPrice} a song with {wallet.offer.code} 🎁
                </Text>
                <Text style={[type.regular, { marginTop: 3, fontSize: 13, color: colors.onPageMuted, textAlign: 'center' }]}>One free correction in the stocking too</Text>
              </>
            ) : (
              <>
                <Text style={[type.bold, { marginTop: 2, fontSize: 16, color: colors.onPage, textAlign: 'center' }]}>🎅 Santa’s elves are ready to sing 🎁</Text>
                <Text style={[type.regular, { marginTop: 3, fontSize: 13, color: colors.onPageMuted, textAlign: 'center' }]}>Make a Christmas song for someone you love</Text>
              </>
            )}
          </Squish>
        )}

        {/* The offer (components/Offer) outside Christmas, while it's theirs to use. */}
        <OfferCard style={{ marginHorizontal: 16 }} />

        {firstVisit && (
          <>
            <Text accessibilityRole="header" style={[type.heading, { marginTop: 30, marginHorizontal: 20, fontSize: 21, color: colors.onPage }]}>How it works</Text>
            <View style={{ marginTop: 12, marginHorizontal: 16, gap: 8 }}>
              {STEPS.map((step, i) => (
                <View key={step.title} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.surface }}>
                  <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: step.tint, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={[type.bold, { fontSize: 15, color: colors.ink }]}>{i + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[type.bold, { fontSize: 16, color: colors.text }]}>{step.title}</Text>
                    <Text style={[type.regular, { marginTop: 2, fontSize: 14, color: colors.muted }]}>{step.sub}</Text>
                  </View>
                </View>
              ))}
            </View>
            {!CHRISTMAS && (
              <Body size={13} style={{ marginTop: 12, marginHorizontal: 20, color: colors.onPageMuted }}>
                {wallet.price('song').label} a song · one correction round included
              </Body>
            )}
          </>
        )}
        <Button label="Start creating" variant="home" trackAs="Home: Start creating" onPress={() => router.navigate('/create')} style={{ marginTop: 28, marginHorizontal: 16 }} />
      </ScrollView>
      <ScrollHeader title="Home" solid={header.solid} />
    </View>
  )
}

// A small photo, who the song is for, and the wish in grey. Tapping it plays the
// song and grows the photo into the full player. The one playing has a coral name.
function ExampleTile({ example: e }: { example: Example }) {
  const player = usePlayer()
  const cover = useRef<ComponentRef<typeof View>>(null)
  const track = exampleTrack(e)
  const on = player.track?.key === track.key
  return (
    <Squish ph-label="Play example"
      accessibilityRole="button"
      accessibilityLabel={`Play ${e.title}`}
      to={0.96}
      onPress={() => { tap(); player.play(track); openPlayer(cover.current) }}
      style={{ width: '47%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
    >
      <View ref={cover}><Cover spec={track.cover} size={54} /></View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2} style={[type.bold, { fontSize: 15, color: on ? (RED ? colors.cta : CHRISTMAS ? colors.coral : '#C9304A') : colors.onPage }]}>{e.coverName}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2} style={[type.regular, { marginTop: 3, fontSize: 13, color: colors.onPageMuted }]}>{e.wish}</Text>
      </View>
    </Squish>
  )
}

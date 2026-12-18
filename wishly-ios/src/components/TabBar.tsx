import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from 'expo-router/js-tabs'
import { useContext, useEffect, useRef, type ComponentRef } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn, useAnimatedStyle } from 'react-native-reanimated'

import { openPlayer } from '@/lib/flight'
import { useDesktop } from '@/lib/layout'
import { useGlide, usePop, useRise } from '@/lib/motion'
import { usePlayer } from '@/lib/player'
import { colors, type, shade } from '@/theme'
import Cover from './Cover'
import { Glass } from './glass'
import { HomeIcon, PlusIcon, ProfileIcon } from './icons'
import { PlayPause, Squish } from './motion'
import { SongFeedback } from './SongFeedback'
import { IconButton, tap } from './ui'

const RAISE = 18 // how far Create stands above the bar

// Floats over the screens, so songs scroll and blur beneath it. Screens leave
// room for it with useBottomTabBarHeight().
export default function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const reportHeight = useContext(BottomTabBarHeightCallbackContext)
  // On a computer the sidebar and the bottom player bar take over
  // (components/desktop.tsx), so screens need no room for a tab bar.
  const desktop = useDesktop()
  useEffect(() => { if (desktop) reportHeight?.(0) }, [desktop, reportHeight])
  if (desktop) return null
  return (
    <View pointerEvents="box-none" onLayout={(e) => reportHeight?.(e.nativeEvent.layout.height)} style={styles.float}>
      <MiniPlayer />
      {/* The green Create button stands up out of the bar, so it's drawn over
          the glass, not in it (Kakuli, 18 Dec 2026). */}
      <View pointerEvents="box-none" style={{ paddingTop: RAISE }}>
        <Glass style={[styles.bar, { height: 58 + Math.max(insets.bottom, 10) }]} />
        <View pointerEvents="none" style={[styles.fill, { backgroundColor: colors.tabBar }]} />
        <View pointerEvents="box-none" style={styles.tabs}>
          {state.routes.map((route, i) => {
            const active = state.index === i
            const go = () => { tap(); if (!active) navigateToTab(route.key) }
            return <Tab key={route.key} name={route.name} active={active} onPress={go} />
          })}
        </View>
      </View>
    </View>
  )
}

const LABELS: Record<string, string> = { index: 'Home', profile: 'Profile' }

function Tab({ name, active, onPress }: { name: string; active: boolean; onPress: () => void }) {
  const pop = usePop(active, 0.78) // the icon bounces when chosen
  const color = active ? colors.text : colors.muted
  if (name === 'create') {
    return (
      <Squish ph-label="Tab: Create" accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel="Create" to={0.9} onPress={onPress} style={styles.createItem}>
        <Animated.View style={[styles.create, pop]}><PlusIcon size={28} color="#FFFFFF" /></Animated.View>
        <Text style={[type.bold, styles.label, { color }]}>Create</Text>
      </Squish>
    )
  }
  const label = LABELS[name]
  const Icon = name === 'index' ? HomeIcon : ProfileIcon
  return (
    <Pressable ph-label={`Tab: ${label}`} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={label} onPress={onPress} style={styles.item}>
      <Animated.View style={pop}>
        <Icon color={color} filled={active} />
      </Animated.View>
      <Text style={[type.bold, styles.label, { color }]}>{label}</Text>
    </Pressable>
  )
}

// Whatever is playing, wherever you are. Tap to open the full player, which
// grows out of this cover.
// `wide`: the website on a computer, a bar along the bottom of the page.
export function MiniPlayer({ wide = false }: { wide?: boolean }) {
  const { track, playing, elapsed, total, toggle } = usePlayer()
  const cover = useRef<ComponentRef<typeof View>>(null)
  const progress = useGlide(total ? Math.min(1, elapsed / total) : 0)
  const line = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }))
  const rise = useRise()
  if (!track) return null
  // The open-player area and the play button are siblings, so VoiceOver can
  // reach both.
  return (
    <Animated.View entering={rise(0, 48)} style={[styles.lift, wide && styles.wide]}>
      <Glass style={styles.mini} fallback={colors.raised}>
        {/* Nearly solid, so a button's words beneath don't mix with the song's name. */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(255,255,255,0.92)' }]} />
        <Pressable ph-label="Open player"
          accessibilityRole="button"
          accessibilityLabel={`Now playing: ${track.title}. Open player`}
          onPress={() => { tap(); openPlayer(cover.current) }}
          style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch' }}
        >
          <View ref={cover}><Cover spec={track.cover} size={44} /></View>
          {/* A new song fades in rather than swapping. */}
          <Animated.View key={track.key} entering={FadeIn.duration(260)} style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[type.bold, { fontSize: 15, color: colors.text }]}>{track.title}</Text>
            <Text numberOfLines={1} style={[type.regular, { fontSize: 13, color: colors.muted, marginTop: 2 }]}>{track.subtitle}</Text>
          </Animated.View>
        </Pressable>
        {/* Your own songs can be rated from here; examples can't. */}
        {track.orderId ? <SongFeedback compact songId={track.orderId} initial={track.feedback} version={track.version} /> : null}
        <IconButton label={playing ? 'Pause' : 'Play'} onPress={toggle}>
          <PlayPause playing={playing} size={22} />
        </IconButton>
        <View style={styles.track}><Animated.View style={[{ height: 2, backgroundColor: colors.coral }, line]} /></View>
      </Glass>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  float: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bar: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  fill: { position: 'absolute', left: 0, right: 0, top: RAISE, bottom: 0 },
  tabs: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', justifyContent: 'space-around' },
  item: { width: 96, alignItems: 'center', gap: 4, marginTop: RAISE, paddingTop: 10, paddingBottom: 2 },
  createItem: { width: 96, alignItems: 'center', gap: 4 },
  label: { fontSize: 11 },
  create: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: colors.bg,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B5A33',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  lift: {
    marginHorizontal: 10,
    marginBottom: 2,
    borderRadius: 16,
    shadowColor: '#5A2A1A',
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 10 },
  },
  mini: {
    height: 60,
    paddingLeft: 8,
    paddingRight: 4,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    overflow: 'hidden',
  },
  wide: { marginHorizontal: 0, marginBottom: 14, width: '100%', maxWidth: 1100, alignSelf: 'center' },
  track: { position: 'absolute', left: 12, right: 12, bottom: 0, height: 2, backgroundColor: shade(0.15) },
})

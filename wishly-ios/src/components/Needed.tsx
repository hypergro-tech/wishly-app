// What a grey button points at (Kakuli, 1 Dec 2026). In the app's tap data,
// people filled in Create and kept tapping a grey "Review your song" without
// knowing what was missing (3 of 5 had missed the partner's name). Now a tap on
// a grey button scrolls to the missing box, which gets a coral outline, a
// gentle shake and a line saying what to do.
import { useEffect, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react'
import { Platform, Text, View, ScrollView, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated'
import * as Haptics from 'expo-haptics'

import { colors, type } from '@/theme'

// The box a grey button is pointing at: which one, and a count that goes up
// with every tap, so each tap shakes it again.
export type Pointing<K extends string> = { key: K; n: number } | null

export type Box = RefObject<ComponentRef<typeof View> | null>

export const warn = () => { if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning) }

// Scrolls a ScrollView so a box sits just under the header. Put `content` on
// a View that wraps everything inside the ScrollView.
export function useJump(top = 110) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const content = useRef<ComponentRef<typeof View>>(null)
  const jump = (box: Box) => {
    const target = box.current
    const within = content.current
    if (!target || !within) return
    target.measureLayout(within, (_x: number, y: number) => scroll.current?.scrollTo({ y: Math.max(0, y - top), animated: true }), () => {})
  }
  return { scroll, content, jump }
}

export function Needed({ on, shake, message, boxRef, inset = -8, insetTop = inset, radius = 18, children, style }: {
  on: boolean // this box is the one missing, and a grey button was tapped
  shake: number // goes up with each tap on the grey button
  message: string
  boxRef: Box
  inset?: number // how far the outline sits outside the box
  insetTop?: number // for a box whose child has its own top margin
  radius?: number
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const still = useReducedMotion()
  const x = useSharedValue(0)
  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }))

  useEffect(() => {
    if (!on || !shake || still) return
    // Wait for the scroll to arrive, then a small side-to-side shake.
    x.set(withSequence(
      withTiming(0, { duration: 260 }),
      withTiming(-7, { duration: 55 }),
      withTiming(7, { duration: 55 }),
      withTiming(-5, { duration: 55 }),
      withTiming(5, { duration: 55 }),
      withTiming(0, { duration: 55 }),
    ))
  }, [on, shake, still, x])

  return (
    <View ref={boxRef} style={style}>
      <Animated.View style={moved}>
        {children}
        {on ? (
          <View
            pointerEvents="none"
            style={{ position: 'absolute', top: insetTop, left: inset, right: inset, bottom: inset, borderRadius: radius, borderWidth: 2, borderColor: colors.coral }}
          />
        ) : null}
      </Animated.View>
      {on ? (
        <Animated.View entering={FadeIn.duration(200)} style={{ marginTop: 12 + Math.max(0, -inset) / 2 }}>
          <Text accessibilityLiveRegion="polite" role="alert" style={[type.bold, { fontSize: 14, color: colors.coralPressed }]}>{message}</Text>
        </Animated.View>
      ) : null}
    </View>
  )
}

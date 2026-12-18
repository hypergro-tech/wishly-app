// A little Christmas burst wherever someone taps, until Christmas (Kakuli,
// 18 Dec 2026: "each and every button needs a Christmas effect"). Snowflakes
// and gold stars pop out of the spot and fade. It listens to taps from the
// whole app without taking them, and ignores scrolls and drags.
import { useRef, useState, type ReactNode } from 'react'
import { StyleSheet, Text, View, type GestureResponderEvent } from 'react-native'
import Animated, { useReducedMotion } from 'react-native-reanimated'

import { CHRISTMAS, RED } from '@/lib/season'

type Burst = { id: number; x: number; y: number }

const LIFE = 700 // ms a burst lasts
// Each piece: its angle (degrees), how far it flies, the mark and its colour.
const PIECES = [
  [-90, 34, '❄', '#FFFFFF'], [-45, 30, '✦', '#F0CE86'], [0, 34, '❄', '#FFFFFF'], [45, 30, '✦', '#E35060'],
  [90, 32, '❄', '#FFFFFF'], [135, 30, '✦', '#F0CE86'], [180, 34, '❄', '#FFFFFF'], [225, 30, '✦', '#4FAE6F'],
] as const

export function TapSparkles({ children }: { children: ReactNode }) {
  const still = useReducedMotion()
  const [bursts, setBursts] = useState<Burst[]>([])
  const down = useRef<{ x: number; y: number; t: number } | null>(null)
  const next = useRef(0)
  const on = CHRISTMAS && !still

  const start = (e: GestureResponderEvent) => {
    const t = e.nativeEvent.touches?.length ?? 1
    down.current = t > 1 ? null : { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, t: Date.now() }
  }
  const end = (e: GestureResponderEvent) => {
    const d = down.current
    down.current = null
    if (!d) return
    const moved = Math.hypot(e.nativeEvent.pageX - d.x, e.nativeEvent.pageY - d.y)
    if (moved > 10 || Date.now() - d.t > 600) return // a scroll, drag or long press
    const id = next.current++
    setBursts((b) => [...b.slice(-4), { id, x: d.x, y: d.y }])
    setTimeout(() => setBursts((b) => b.filter((x) => x.id !== id)), LIFE + 50)
  }

  if (!on) return <>{children}</>
  return (
    <View style={{ flex: 1 }} onTouchStart={start} onTouchEnd={end}>
      {children}
      <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
        {bursts.map((b) => <Pop key={b.id} x={b.x} y={b.y} />)}
      </View>
    </View>
  )
}

function Pop({ x, y }: { x: number; y: number }) {
  return (
    <View style={{ position: 'absolute', left: x, top: y }}>
      {PIECES.map(([angle, far, mark, colour], i) => {
        const a = (angle * Math.PI) / 180
        const dx = Math.cos(a) * far
        const dy = Math.sin(a) * far
        const size = mark === '❄' ? 13 : 11
        return (
          <Animated.View
            key={i}
            style={{
              position: 'absolute', left: -size / 2, top: -size / 2 - 2,
              animationName: {
                '0%': { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.3 }] },
                '25%': { opacity: 1, transform: [{ translateX: dx * 0.55 }, { translateY: dy * 0.55 }, { scale: 1.1 }] },
                '100%': { opacity: 0, transform: [{ translateX: dx }, { translateY: dy + 10 }, { scale: 0.7 }] },
              },
              animationDuration: LIFE,
              animationTimingFunction: 'ease-out',
              animationFillMode: 'forwards',
            }}
          >
            <Text
              allowFontScaling={false}
              style={{
                fontSize: size, lineHeight: size + 4, color: colour,
                // A soft dark edge so white flakes show on the light pages too.
                textShadowColor: RED ? 'rgba(90,12,18,0.55)' : 'rgba(20,52,56,0.45)', textShadowRadius: 2,
              }}
            >
              {mark}
            </Text>
          </Animated.View>
        )
      })}
    </View>
  )
}

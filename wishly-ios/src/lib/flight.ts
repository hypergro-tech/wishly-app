// The full player grows its cover out of whatever was tapped (the mini player,
// an example cover), like Apple Music. This remembers where that was.
import { router } from 'expo-router'
import type { ComponentRef } from 'react'
import type { View } from 'react-native'

import { frameLeft } from '@/lib/frame'
import { isDesktopNow } from '@/lib/layout'

export type Rect = { x: number; y: number; width: number; height: number }

let origin: Rect | null = null
export const playerOrigin = () => origin

export function openPlayer(from?: ComponentRef<typeof View> | null) {
  origin = null
  // On a computer the player opens as a centered card, without the flight.
  if (!from || isDesktopNow()) {
    router.push('/player')
    return
  }
  from.measureInWindow((x, y, width, height) => {
    // On the website the player sits in the app's column, not the window.
    origin = width > 0 ? { x: x - frameLeft(), y, width, height } : null
    router.push('/player')
  })
}

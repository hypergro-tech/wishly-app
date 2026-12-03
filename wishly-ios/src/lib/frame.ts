// Sizes for things placed from the window (the full player).
// - iPhone app: the whole screen.
// - Website on a phone or narrow window: the app's column (at most FRAME_WIDTH
//   wide, see public/index.html).
// - Website on a computer: the player is a centered card (lib/layout.ts).
import { Platform, useWindowDimensions } from 'react-native'

import { isDesktopWidth, playerCard } from '@/lib/layout'

// Keep in step with the max-width of #root in public/index.html.
export const FRAME_WIDTH = 640

export function useFrameDimensions() {
  const window = useWindowDimensions()
  if (Platform.OS !== 'web') return window
  if (isDesktopWidth(window.width, window.height)) return { ...window, ...playerCard(window) }
  return { ...window, width: Math.min(window.width, FRAME_WIDTH) }
}

// How far the column sits from the window's left edge: positions measured
// against the window (measureInWindow) subtract it to land in the column.
export const frameLeft = () =>
  Platform.OS === 'web' && typeof document !== 'undefined' ? document.getElementById('root')?.getBoundingClientRect().left ?? 0 : 0

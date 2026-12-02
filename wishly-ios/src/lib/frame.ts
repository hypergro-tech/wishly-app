// On a computer, the website (trywishly.co/app) shows the app in a phone-width
// column in the middle of the window (public/index.html). Anything sized or
// placed from the window uses these, so it fits the column instead.
// On the iPhone the column is the whole screen and nothing changes.
import { Platform, useWindowDimensions } from 'react-native'

// Keep in step with the max-width of #root in public/index.html.
export const FRAME_WIDTH = 440

// The window's size, with the width no wider than the column.
export function useFrameDimensions() {
  const window = useWindowDimensions()
  return Platform.OS === 'web' ? { ...window, width: Math.min(window.width, FRAME_WIDTH) } : window
}

// How far the column sits from the window's left edge: positions measured
// against the window (measureInWindow) subtract it to land in the column.
export const frameLeft = () =>
  Platform.OS === 'web' && typeof document !== 'undefined' ? document.getElementById('root')?.getBoundingClientRect().left ?? 0 : 0

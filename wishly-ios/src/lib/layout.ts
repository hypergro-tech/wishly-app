// The website on a big screen: a real desktop layout (sidebar, centered
// columns, dialogs) once the window is at least DESKTOP_MIN wide and
// DESKTOP_MIN_HEIGHT tall: laptops, desktops, and iPads in either orientation
// (768px and up). Phones (also held sideways, which are wide but short), the
// iPad mini upright, narrow windows and the iPhone app keep the phone layout
// exactly as it was: every desktop change checks useDesktop() first.
import { Platform, useWindowDimensions, type ViewStyle } from 'react-native'

export const DESKTOP_MIN = 768
export const DESKTOP_MIN_HEIGHT = 500
export const SIDEBAR_WIDTH = 248

// Content widths on a computer: forms and reading, and overview pages.
export const PAGE = { form: 720, wide: 1100 } as const

// Dialogs (sign-in, plans, corrections…) and the full player.
export const DIALOG_WIDTH = 560

export const isDesktopWidth = (width: number, height = Infinity) => Platform.OS === 'web' && width >= DESKTOP_MIN && height >= DESKTOP_MIN_HEIGHT

export function useDesktop() {
  const { width, height } = useWindowDimensions()
  return isDesktopWidth(width, height)
}

// The big-screen layout with room for side-by-side sections beside the
// sidebar (a laptop, an iPad held sideways). An iPad held upright has the
// sidebar but stacks sections, like a phone.
export function useWideContent() {
  const { width, height } = useWindowDimensions()
  return isDesktopWidth(width, height) && width - SIDEBAR_WIDTH >= 900
}

// For code that isn't a component (e.g. opening the player).
export const isDesktopNow = () => Platform.OS === 'web' && typeof window !== 'undefined' && isDesktopWidth(window.innerWidth, window.innerHeight)

// A scroll view's content as a centered column on a computer; nothing on a phone.
export function usePageStyle(kind: keyof typeof PAGE): ViewStyle {
  const desktop = useDesktop()
  return desktop ? { width: '100%', maxWidth: PAGE[kind], alignSelf: 'center', paddingTop: 40 } : {}
}

// The full player's card on a computer.
export function playerCard(window: { width: number; height: number }) {
  return { width: Math.min(DIALOG_WIDTH, window.width - 48), height: Math.min(860, window.height - 48) }
}

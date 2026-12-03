// The website on a computer: a real desktop layout (sidebar, centered
// columns, dialogs) once the window is at least DESKTOP_MIN wide. Phones,
// narrower browser windows and the iPhone app keep the phone layout exactly
// as it was: every desktop change checks useDesktop() first.
import { Platform, useWindowDimensions, type ViewStyle } from 'react-native'

export const DESKTOP_MIN = 900
export const SIDEBAR_WIDTH = 248

// Content widths on a computer: forms and reading, and overview pages.
export const PAGE = { form: 720, wide: 1100 } as const

// Dialogs (sign-in, plans, corrections…) and the full player.
export const DIALOG_WIDTH = 560

export const isDesktopWidth = (width: number) => Platform.OS === 'web' && width >= DESKTOP_MIN

export function useDesktop() {
  const { width } = useWindowDimensions()
  return isDesktopWidth(width)
}

// For code that isn't a component (e.g. opening the player).
export const isDesktopNow = () => Platform.OS === 'web' && typeof window !== 'undefined' && window.innerWidth >= DESKTOP_MIN

// A scroll view's content as a centered column on a computer; nothing on a phone.
export function usePageStyle(kind: keyof typeof PAGE): ViewStyle {
  const desktop = useDesktop()
  return desktop ? { width: '100%', maxWidth: PAGE[kind], alignSelf: 'center', paddingTop: 40 } : {}
}

// The full player's card on a computer.
export function playerCard(window: { width: number; height: number }) {
  return { width: Math.min(DIALOG_WIDTH, window.width - 48), height: Math.min(860, window.height - 48) }
}

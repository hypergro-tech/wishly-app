// Installing the website as an app (public/manifest.webmanifest). Chrome and
// Edge (Android, computers) offer an install prompt, kept here when the browser
// fires it; Safari on iPhone has no prompt, so we show its two taps instead.
// Imported early by src/app/_layout.tsx so the browser's event isn't missed.
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

const web = Platform.OS === 'web' && typeof window !== 'undefined'
let deferred: InstallPrompt | null = null
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

if (web) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // we offer it from Profile instead of the browser's banner
    deferred = e as InstallPrompt
    changed()
  })
  window.addEventListener('appinstalled', () => { deferred = null; changed() })
}

// Already opened as an installed app.
const standalone = () =>
  web && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true)
const iosSafari = () => web && /iPhone|iPad|iPod/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent)

// 'prompt': the browser can install it now; 'ios': show Safari's steps; null: nothing to offer.
export function useInstall(): { kind: 'prompt' | 'ios' | null; install: () => Promise<boolean> } {
  const [, render] = useState(0)
  useEffect(() => {
    const l = () => render((n) => n + 1)
    listeners.add(l)
    return () => { listeners.delete(l) }
  }, [])
  const kind = !web || standalone() ? null : deferred ? 'prompt' : iosSafari() ? 'ios' : null
  return {
    kind,
    install: async () => {
      if (!deferred) return false
      await deferred.prompt()
      const { outcome } = await deferred.userChoice
      deferred = null
      changed()
      return outcome === 'accepted'
    },
  }
}

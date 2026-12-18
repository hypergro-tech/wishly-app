// The website on a computer (lib/layout.ts): a sidebar instead of the tab bar,
// pages in a centered column, sheets as centered dialogs, and the mini player
// as a bar along the bottom. The root stack wraps each screen with
// DesktopScreen (src/app/_layout.tsx). None of this is used on a phone or in
// the iPhone app.
import { router, usePathname, type Href } from 'expo-router'
import { useEffect, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType, type StyleProp, type ViewStyle } from 'react-native'

import { useSession } from '@/api/session'
import { Logo } from '@/components/brand'
import { BackIcon, CloseIcon, HomeIcon, PlusIcon, ProfileIcon, SongsIcon } from '@/components/icons'
import { MiniPlayer } from '@/components/TabBar'
import { IconButton } from '@/components/ui'
import { DIALOG_WIDTH, SIDEBAR_WIDTH } from '@/lib/layout'
import { HELP, openSitePage } from '@/lib/site'
import { colors, shade, type } from '@/theme'

// Root-stack screens shown as dialogs on a computer (sheets on a phone).
export const DIALOG_ROUTES = new Set(['sign-in', 'plans', 'fix/[id]', 'story/[key]', 'message/[id]', 'notify'])
// Full-screen moments: a centered column on the cream canvas, no sidebar.
const COLUMN_ROUTES = new Set(['welcome', 'gift/[token]'])
// Shown as they are (the player draws its own card; sign-in returns).
const BARE_ROUTES = new Set(['player', 'auth', 'api/apps/auth/final-callback'])

// React Native Web also tells a pressable whether the mouse is over it.
type WebState = { pressed: boolean; hovered?: boolean }
const web = (f: (state: WebState) => StyleProp<ViewStyle>) => f as (state: PressableStateCallbackType) => StyleProp<ViewStyle>

type ScreenArgs = {
  route: { name: string }
  options: { title?: string }
  navigation: { canGoBack: () => boolean; goBack: () => void }
  children: ReactNode
}

// How the root stack lays out each screen on a computer.
export function DesktopScreen({ route, options, navigation, children }: ScreenArgs) {
  const close = () => (navigation.canGoBack() ? navigation.goBack() : router.replace('/'))
  if (DIALOG_ROUTES.has(route.name)) return <Dialog onClose={close}>{children}</Dialog>
  if (COLUMN_ROUTES.has(route.name)) return <Column>{children}</Column>
  if (BARE_ROUTES.has(route.name)) return <>{children}</>
  // The tabs, Review and a song: the app with its sidebar. Pages above the
  // tabs get a slim bar with a way back and their title.
  const top = route.name === '(tabs)' ? null : { title: options.title ?? '', back: close }
  return <Shell top={top}>{children}</Shell>
}

function Shell({ top, children }: { top: { title: string; back: () => void } | null; children: ReactNode }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      <Sidebar />
      <View style={{ flex: 1, minWidth: 0 }}>
        {top && (
          <View style={styles.topBar}>
            <Pressable ph-label="Back" accessibilityRole="button" accessibilityLabel="Back" onPress={top.back} style={web(({ hovered }) => [styles.back, hovered && { backgroundColor: shade(0.06) }])}>
              <BackIcon size={20} />
              <Text style={[type.bold, { fontSize: 14, color: colors.text }]}>Back</Text>
            </Pressable>
            <Text numberOfLines={1} style={[type.bold, { flex: 1, textAlign: 'center', fontSize: 16, color: colors.text, marginRight: 84 }]}>{top.title}</Text>
          </View>
        )}
        <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
        <View style={{ paddingHorizontal: 24 }}><MiniPlayer wide /></View>
      </View>
    </View>
  )
}

const NAV: { label: string; href: Href; match: (path: string) => boolean; icon: 'home' | 'songs' | 'profile' }[] = [
  { label: 'Home', href: '/', match: (p) => p === '/', icon: 'home' },
  { label: 'My songs', href: '/songs', match: (p) => p === '/songs' || p.startsWith('/song/'), icon: 'songs' },
  { label: 'Profile', href: '/profile', match: (p) => p === '/profile', icon: 'profile' },
]

function Sidebar() {
  const path = usePathname()
  const { user } = useSession()
  const creating = path === '/create' || path === '/review'
  return (
    <View style={styles.sidebar}>
      <Pressable ph-label="Sidebar: Logo" accessibilityRole="link" accessibilityLabel="Wishly home" onPress={() => router.navigate('/')} style={{ paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start' }}>
        <Logo size={26} />
      </Pressable>

      <Pressable ph-label="Sidebar: Create song"
        accessibilityRole="link"
        accessibilityState={{ selected: creating }}
        onPress={() => router.navigate('/create')}
        style={web(({ hovered, pressed }) => [styles.create, (hovered || pressed) && { backgroundColor: colors.coralPressed }, creating && { boxShadow: `0 0 0 3px ${colors.bg}, 0 0 0 5px ${colors.coral}` }])}
      >
        <PlusIcon size={20} />
        <Text style={[type.bold, { fontSize: 16, color: colors.ink }]}>Create a song</Text>
      </Pressable>

      <View accessibilityRole="navigation" style={{ marginTop: 18, gap: 4 }}>
        {NAV.map((item) => {
          const active = item.match(path)
          const Icon = item.icon === 'home' ? HomeIcon : item.icon === 'songs' ? SongsIcon : ProfileIcon
          return (
            <Pressable ph-label={`Sidebar: ${item.label}`}
              key={item.label}
              accessibilityRole="link"
              accessibilityState={{ selected: active }}
              onPress={() => router.navigate(item.href)}
              style={web(({ hovered }) => [styles.item, active ? { backgroundColor: shade(0.08) } : hovered ? { backgroundColor: shade(0.04) } : null])}
            >
              <Icon size={22} color={active ? colors.text : colors.muted} filled={active} />
              <Text style={[type.bold, { fontSize: 15, color: active ? colors.text : colors.muted }]}>{item.label}</Text>
            </Pressable>
          )
        })}
      </View>

      <View style={{ flex: 1 }} />

      <View style={{ gap: 2, marginBottom: 14 }}>
        {HELP.filter((p) => p.path !== '/').map((p) => (
          <Pressable ph-label={`Sidebar: ${p.label}`} key={p.path} accessibilityRole="link" onPress={() => openSitePage(p.path)} style={web(({ hovered }) => [styles.small, hovered && { backgroundColor: shade(0.04) }])}>
            <Text style={[type.regular, { fontSize: 13, color: colors.muted }]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      {user ? (
        <Pressable ph-label="Sidebar: Account" accessibilityRole="link" accessibilityLabel="Your profile" onPress={() => router.navigate('/profile')} style={web(({ hovered }) => [styles.account, hovered && { backgroundColor: shade(0.04) }])}>
          <View style={styles.avatar}>
            <Text style={[type.bold, { fontSize: 14, color: colors.ink }]}>{(user.full_name?.trim() || user.email)[0].toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            {user.full_name ? <Text numberOfLines={1} style={[type.bold, { fontSize: 14, color: colors.text }]}>{user.full_name}</Text> : null}
            <Text numberOfLines={1} style={[type.regular, { fontSize: 13, color: colors.muted }]}>{user.email}</Text>
          </View>
        </Pressable>
      ) : (
        <Pressable ph-label="Sidebar: Sign in" accessibilityRole="button" onPress={() => router.push('/sign-in')} style={web(({ hovered }) => [styles.signIn, hovered && { backgroundColor: shade(0.06) }])}>
          <Text style={[type.bold, { fontSize: 15, color: colors.text }]}>Sign in</Text>
        </Pressable>
      )}
    </View>
  )
}

// A sheet as a centered card over the page: click outside or press Escape to close.
function Dialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  return (
    <View style={styles.dialogWrap}>
      <Pressable ph-label="Dialog: backdrop" accessibilityLabel="Close" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(43,26,34,0.42)', cursor: 'auto' } as object]} />
      <View accessibilityViewIsModal style={styles.dialog}>
        {children}
        <IconButton label="Close" onPress={onClose} size={40} style={styles.close}>
          <CloseIcon size={18} />
        </IconButton>
      </View>
    </View>
  )
}

// Welcome and gift: the phone design in a centered column on the canvas.
function Column({ children }: { children: ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: DIALOG_WIDTH }}>{children}</View>
    </View>
  )
}

// A grid of equal-width cards that wraps, for desktop pages.
export function Grid({ columns, gap = 14, children }: { columns: number; gap?: number; children: ReactNode[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
      {children.map((child, i) => (
        <View key={i} style={{ width: `calc((100% - ${gap * (columns - 1)}px) / ${columns})` as unknown as number }}>{child}</View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  sidebar: {
    width: SIDEBAR_WIDTH,
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: 20,
    borderRightWidth: 1,
    borderRightColor: colors.line,
    backgroundColor: colors.bg,
  },
  create: {
    marginTop: 26,
    height: 48,
    borderRadius: 999,
    backgroundColor: colors.coral,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  item: { height: 44, borderRadius: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  small: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.line },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.lilac, alignItems: 'center', justifyContent: 'center' },
  signIn: { height: 44, borderRadius: 999, borderWidth: 1, borderColor: shade(0.28), alignItems: 'center', justifyContent: 'center' },
  topBar: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.line },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 36, paddingHorizontal: 10, borderRadius: 10, width: 84 },
  dialogWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: {
    width: DIALOG_WIDTH,
    maxWidth: '100%',
    maxHeight: '100%',
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    boxShadow: '0 24px 80px rgba(43,26,34,0.28)',
  },
  close: { position: 'absolute', top: 12, right: 12, backgroundColor: shade(0.06) },
})

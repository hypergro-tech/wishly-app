// On the website, React Native's Alert.alert does nothing at all, so errors
// and "Log out?" / "Delete account?" questions would silently vanish. This
// gives it the browser's own dialogs instead. Every alert in the app is a
// message (OK) or a cancel button plus one action, which is what confirm()
// can ask. Imported once, first thing, by src/app/_layout.tsx.
import { Alert, Platform, type AlertButton } from 'react-native'

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
    const text = message ? `${title}\n\n${message}` : title
    const cancel = buttons?.find((b) => b.style === 'cancel')
    const action = buttons?.filter((b) => b !== cancel).at(-1)
    // Let the tap that opened it finish first, as on the iPhone.
    setTimeout(() => {
      if (cancel && action) {
        if (window.confirm(text)) action.onPress?.()
        else cancel.onPress?.()
        return
      }
      window.alert(text)
      ;(action ?? cancel)?.onPress?.()
    }, 0)
  }
}

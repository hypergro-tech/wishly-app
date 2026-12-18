import { router } from 'expo-router'

// Opens Create from anywhere: screens on top of the tabs (My songs) close first.
export function startSong() {
  if (router.canDismiss()) router.dismissAll()
  router.navigate('/create')
}

// A random id for this app install, kept on the phone. It isn't tied to the
// person: the backend uses it to cap free lyric previews per phone and to
// keep one notification address per phone.
import AsyncStorage from '@react-native-async-storage/async-storage'

const KEY = 'wishly:install'
let cached: Promise<string> | null = null

const fresh = () => Array.from({ length: 24 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('')

export function installId(): Promise<string> {
  cached ??= AsyncStorage.getItem(KEY)
    .then(async (saved) => {
      if (saved) return saved
      const id = fresh()
      await AsyncStorage.setItem(KEY, id).catch(() => {})
      return id
    })
    .catch(() => fresh())
  return cached
}

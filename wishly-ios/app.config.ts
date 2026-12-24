// Adds the Meta SDK's client token to app.json's config at build time, so the
// token stays out of this public repository. It comes from FB_CLIENT_TOKEN:
// in .env.local on this Mac, and an EAS environment variable (production) for
// cloud builds. Without it Meta gets no installs or purchases, so a cloud
// build stops rather than ship without it.
import type { ConfigContext, ExpoConfig } from 'expo/config'

export default ({ config }: ConfigContext): ExpoConfig => {
  const token = process.env.FB_CLIENT_TOKEN
  if (!token && process.env.EAS_BUILD) throw new Error('FB_CLIENT_TOKEN is not set for this EAS build')
  // Firebase's settings file for Google Ads measurement. Kept out of this
  // public repository: a git-ignored file on this Mac, and an EAS file
  // variable (GOOGLE_SERVICES_PLIST) for cloud builds.
  const googleServicesFile = process.env.GOOGLE_SERVICES_PLIST ?? './GoogleService-Info.plist'
  if (!process.env.GOOGLE_SERVICES_PLIST && process.env.EAS_BUILD) throw new Error('GOOGLE_SERVICES_PLIST is not set for this EAS build')
  const plugins = (config.plugins ?? []).map((p) =>
    Array.isArray(p) && p[0] === 'react-native-fbsdk-next' ? [p[0], { ...p[1], clientToken: token ?? '' }] : p,
  ) as ExpoConfig['plugins']
  // The website build (scripts/build-web.sh) serves the app at trywishly.co/app.
  // Only that build sets WISHLY_WEB_BASE: the base path also changes where
  // `expo export` writes assets, so iPhone builds and updates never see it.
  const baseUrl = process.env.WISHLY_WEB_BASE
  const experiments = baseUrl ? { ...config.experiments, baseUrl } : config.experiments
  return { ...config, ios: { ...config.ios, googleServicesFile }, plugins, experiments } as ExpoConfig
}

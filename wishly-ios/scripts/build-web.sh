#!/bin/sh
# Builds the website version of the app into site/app/, served at /app next to
# the homepage, blog and gift page (all in site/), on Wishly's own Google Cloud
# backend. Then publish the whole site: `node scripts/deploy-site.mjs`.
#
# Same code as the iPhone app. Only this build sets WISHLY_WEB_BASE, which
# app.config.ts turns into the /app base path. The settings below are set here
# rather than read from .env.local, so a testing value there (a local backend,
# analytics debug) can't end up on the live site.
#
# WISHLY_GIFT_BASE_URL: where gift links open. trywishly.web.app until
# trywishly.co points at Firebase Hosting; then https://trywishly.co.
set -e
cd "$(dirname "$0")/.."

rm -rf dist-web site/app

WISHLY_WEB_BASE=/app \
EXPO_PUBLIC_BACKEND=gcp \
EXPO_PUBLIC_FIREBASE_API_KEY=AIzaSyBbM62Rtk5Om4RwkpZaFG3sWvsvePY3NvM \
EXPO_PUBLIC_FIREBASE_PROJECT=hypergro-deployment-vibes \
EXPO_PUBLIC_FIREBASE_APP_ID=1:284578731712:web:e849cb0b7a60e579833f25 \
EXPO_PUBLIC_FIREBASE_TENANT=wishly-fe3oi \
EXPO_PUBLIC_API_URL="${WISHLY_API_URL:-}" \
EXPO_PUBLIC_BASE44_APP_ID= \
EXPO_PUBLIC_BASE44_APP_URL= \
EXPO_PUBLIC_BASE44_SERVER_URL= \
EXPO_PUBLIC_AUTH_REDIRECT_URL= \
EXPO_PUBLIC_GIFT_BASE_URL="${WISHLY_GIFT_BASE_URL:-https://trywishly.web.app}" \
EXPO_PUBLIC_SITE_URL=https://trywishly.co \
EXPO_PUBLIC_POSTHOG_KEY="${WISHLY_POSTHOG_KEY:-}" \
EXPO_PUBLIC_POSTHOG_DEBUG= \
EXPO_PUBLIC_OFFER_PREVIEW= \
  npx expo export --platform web --output-dir dist-web --clear

mkdir -p site/app
cp -R dist-web/. site/app/
rm -rf dist-web
echo "Built site/app/. Publish with: node scripts/deploy-site.mjs"

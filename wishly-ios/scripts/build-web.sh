#!/bin/sh
# Builds the web version of the Wishly app into dist-app/ (git-ignored), served
# at the root of its own site: app.trywishly.co (Firebase Hosting site
# `trywishly-app`), on Wishly's own Google Cloud backend. Publish with:
#   node scripts/deploy-site.mjs app      (or `all` for the app and trywishly.co)
#
# Same code as the iPhone app. The settings below are set here rather than read
# from .env.local, so a testing value there (a local backend, analytics debug)
# can't end up on the live site.
#
# WISHLY_GIFT_BASE_URL  where gift links open (the landing site serves /gift/<token>):
#                       https://trywishly.co once its DNS points at Firebase Hosting.
# WISHLY_AUTH_PROVIDERS sign-in buttons besides email, e.g. "google,apple", once
#                       each is set up in the Wishly sign-in tenant.
# WISHLY_POSTHOG_KEY    PostHog project key (public); empty = analytics off.
set -e
cd "$(dirname "$0")/.."

rm -rf dist-app

EXPO_PUBLIC_BACKEND=gcp \
EXPO_PUBLIC_FIREBASE_API_KEY=AIzaSyBbM62Rtk5Om4RwkpZaFG3sWvsvePY3NvM \
EXPO_PUBLIC_FIREBASE_PROJECT=hypergro-deployment-vibes \
EXPO_PUBLIC_FIREBASE_APP_ID=1:284578731712:web:e849cb0b7a60e579833f25 \
EXPO_PUBLIC_FIREBASE_TENANT=wishly-fe3oi \
EXPO_PUBLIC_AUTH_PROVIDERS="${WISHLY_AUTH_PROVIDERS:-}" \
EXPO_PUBLIC_API_URL="${WISHLY_API_URL:-}" \
EXPO_PUBLIC_BASE44_APP_ID= \
EXPO_PUBLIC_BASE44_APP_URL= \
EXPO_PUBLIC_BASE44_SERVER_URL= \
EXPO_PUBLIC_AUTH_REDIRECT_URL= \
EXPO_PUBLIC_GIFT_BASE_URL="${WISHLY_GIFT_BASE_URL:-https://trywishly.co}" \
EXPO_PUBLIC_SITE_URL=https://trywishly.co \
EXPO_PUBLIC_POSTHOG_KEY="${WISHLY_POSTHOG_KEY:-}" \
EXPO_PUBLIC_POSTHOG_DEBUG= \
EXPO_PUBLIC_OFFER_PREVIEW= \
  npx expo export --platform web --output-dir dist-app --clear

echo "Built dist-app/. Publish with: node scripts/deploy-site.mjs app"

# What Wishly collects

Every piece of personal data the app (iPhone and the website build at trywishly.co/app) and backend handle: why, where it goes, and
how long it's kept. The public privacy policy (`site/privacy.html`, live at
trywishly.co/privacy) and the App Store privacy answers must match this list.
Change all three together.

| Data | Why | Where it goes | Kept |
| --- | --- | --- | --- |
| Email, name (if given) | Sign-in, support | Base44 (sign-in, database) | Until the account is deleted |
| Song details: names, how they sound, relationship, occasion, story, song line | To write and sing the song | Base44; Google Gemini (lyrics, singing, listening for the name) | Until the song or account is deleted |
| Lyrics and audio | The product | Base44 (database, file storage) | Until the song or account is deleted (the audio file can stay in storage; see below) |
| Gift message, from-name | Shown on the gift page | Base44; anyone with the gift link | Until the song or account is deleted |
| Purchases (product, date, Apple transaction id) | Songs and plans paid for | Apple; Base44 | Kept for accounting after deletion |
| Website payments (product, amount, currency, date, status incl. refunds, Razorpay payment id and order id, buyer account) | Single songs paid for on the website | Razorpay (India: also card details, email, phone if entered, device info for fraud checks); Base44 | Kept for accounting after deletion (India: up to 8 years) |
| Website browser storage (local storage: sign-in token, song draft, seen-once flags, offer, analytics id) | Keep the web app signed in and the draft safe | The buyer's browser only (Razorpay Checkout may set its own cookies) | Until sign-out or the browser's site data is cleared |
| Push address, time zone, random install id, "reminders and offers" choice (Device) | "Your song is ready", reminders and offers | Base44; Expo push service; Apple | Until the account is deleted, or the phone stops using Wishly |
| Lyrics written before paying (LyricPreview): names, occasion, lyrics | Show the lyrics first, then sing the same words | Base44; Google Gemini | Until the account is deleted |
| App usage: screens, time per screen, button labels, failed steps, crashes, phone model (browser on the website), app version, Base44 user id | Find what's confusing or broken | PostHog (US) | Up to a year |
| Screen recordings (iPhone app, from 1.0.3): how screens look and where people tap, with all text and text boxes hidden on the phone; no console logs or network requests | See where people get stuck | PostHog (US) | Up to 90 days |
| Ad measurement (iPhone app, from 1.0.9): install, app opens, screens, sign-in, lyrics shown, checkout started, purchase with price, song ordered and approved; account id; advertising id only after Apple's Allow; email matched on the phone only | See which ads bring people who buy | Google (Firebase Analytics, Google Ads) | Set in Google Analytics (check: 2 or 14 months) |
| Screen recordings in Clarity (iPhone app, from 1.0.9, only when EXPO_PUBLIC_CLARITY_ID is set; the project must be on Strict masking) | See where people get stuck | Microsoft Clarity | Set by Clarity |
| Usage counts per function per day | Rate limits on AI calls | Base44 (Usage entity) | Kept; one row per buyer per function per day |

Not collected: precise location, contacts, photos, camera, microphone. From 1.0.9 the
advertising id is read only after Apple's Allow (UK and Europe: also after our own ask). Analytics never includes what's typed, names, stories,
lyrics or messages (see `src/lib/analytics.tsx`); screen recordings hide all
text on screen. Set PostHog's recording retention to 90 days to match.

## App Store privacy answers (App Store Connect → App Privacy)

These cover the iPhone app only. Website payments through Razorpay (added 2 Dec 2026) happen
outside the app, and purchase history is already declared, so these answers don't change.

- Contact info: email address, name. Linked to the user. App functionality.
- User content: other user content (song details, messages), audio (songs). Linked. App functionality.
- Purchases: purchase history. Linked. App functionality.
- Identifiers: user ID. Linked. App functionality, analytics.
- Usage data: product interaction. Linked. Analytics.
- Diagnostics: crash data, other diagnostic data. Linked. App functionality, analytics.
- From 1.0.9 (published in App Store Connect on 24 Dec 2026):
  - Added: coarse location (linked; analytics, our own advertising) and other usage data
    (linked; analytics; Clarity recordings).
  - User ID, device ID, purchases and product interaction are also for our own advertising.
- Used to track the user: yes from 1.0.9 (user ID, device ID, coarse location, purchases,
  product interaction), because of Google Ads. It was no up to 1.0.8.

## Known gap

Song audio is stored with Base44's public file upload, and Base44 has no way to
delete a stored file. Deleting an account removes the songs and turns off their
gift links, but each audio file stays at its own long random address. The
privacy policy says so. A later version could store audio privately
(UploadPrivateFile) and hand out one-hour signed links through getGift and a new
function for the app; each link costs Base44 credits, so weigh that first.

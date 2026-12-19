# Wishly for iPhone

The native Wishly app: Expo SDK 58 / React Native, iOS first, with Base44 as the backend.
It shares its data (the `Order` entity) with the Wishly web app, and recipients still open
their gift on the web, so they never need the app.

## Try it on your iPhone

1. Install **Expo Go** from the App Store.
2. In this folder:

   ```bash
   npm install
   npx expo start
   ```

3. Scan the QR code with the iPhone camera. If your phone and computer aren't on the same
   Wi-Fi, use `npx expo start --tunnel`.

Without any configuration it runs as an **on-device demo**: orders are saved on the phone, and
"Demo only" buttons stand in for writing the song and making corrections. Sign-in is simulated
too: Apple and Google sign you in straight away, and any six digits confirm a new email.
To see the first launch again, delete the app (or clear site data in the web preview).

## What's in the app

A bright, happy design on a warm cream canvas (it began as a dark music app; canvas **Wishly App Screens**, iOS page): every
song has cover art, one player follows you around the app, and creating a song is one screen.

**First time and sign-in.** Nobody needs an account to look around, play examples or fill in a
song. The first launch shows one welcome screen; Home then asks "Who's it for?" and explains
how it works. Sign-in is asked once, when "Create song" is tapped on Review ("Save Grace's
song"): Apple, Google or email. Email is one form for new and returning people; a new address
confirms with a 6-digit code that iOS offers from Mail. The song is placed as soon as sign-in
succeeds, and only then does the app ask once about notifications.

| Screen | What it does |
| --- | --- |
| Welcome | First launch only: one photo, one promise, Start a song · Hear an example · I already have an account |
| Home | First visit: Who's it for? and how it works. Later: your songs in progress. Always: example songs, occasion tiles with pictures |
| Create | One scrolling screen: who it's for, occasion (picture cards), their story (+ add details), the sound |
| My songs | Every song with its cover and status; filter by in progress or ready to give |
| Profile | Who's signed in, notifications, help and every policy page from the website (opened in Safari inside the app), log out, delete account |
| Mini player | Above the tab bar whenever something is playing; tap to open the full player |
| Now playing | Full-screen player: big cover, scrubber, play, lyrics following along |
| Review | Cover from their name, details to check (with pronunciation), delivery, extras, total |
| Song | Being written · ready to listen and check (checklist, lyrics, download) · ready to give (WhatsApp, Instagram, Messages, Email, copy link, more; download) |
| Sign in · Email · Code | Bottom sheet: Apple, Google, email; one email form for new and returning; 6-digit code |
| Notification ask | Once, after the first song is placed |
| Fix something · Add your message | Native bottom sheets |
| Gift preview | The recipient's gift cover and player |

Also: pronunciation playback (`expo-speech`), music-box previews per mood (`expo-audio`,
loops rendered by `scripts/make-music-box.mjs`), haptics, Keychain storage for the login token,
the song being created saved on the phone.

**US first.** The app launches in the US only: prices in dollars, US English, and US
occasions and examples. Choices and examples for other markets (Hindi and Hinglish, Bollywood,
the Amma and Nani examples, French and Portuguese) are kept in `src/lib/catalog.ts`, marked
with their market, and come back by adding that market to `MARKETS`.

**Motion.** Springs in the spirit of iOS, built with Reanimated (`src/lib/motion.ts`,
`src/components/motion.tsx`):

- Everywhere: buttons, cards, tiles and covers give under the finger; choices pop when picked.
- Player: the cover grows out of what was tapped (mini player or an example cover) and flies back
  on close; pull down to close; the cover sits back while paused; progress glides; play and pause
  morph; the spark glides from line to line and the lyrics follow once you've scrolled to them.
- Create: the voice selector slides; added details open into place and the cards below glide; the
  detail count rolls; "Review your song" springs to life with a light tap when it's ready.
- Review: "Create song" draws in to a spinner, then a tick. Ticks land with a bounce.
- Song: the "Writing" cover's waveform moves and its spark turns; the first time a song is ready,
  sparks burst from the cover (a soft glow instead for gentle occasions); "Looks right" glows once
  all three are ticked; the ribbon draws itself round the cover after sending.
- Gift: the spark opens petal by petal, the name rises in, and the cover lifts away into the song.
- Sign-in: steps slide sideways; the coral ring glides between code boxes, digits pop in, and a
  wrong code or password shakes, like the iPhone passcode screen.
- Welcome photo drifts slowly; the notification bell rings once; tab icons bounce.
- Liquid Glass (iOS 26 and later, `src/components/glass.tsx`) for the tab bar, the mini player and
  the header that appears once a tab's big title scrolls away. Older iOS and the web preview get a
  near-opaque fill.
- With Reduce Motion on, movement becomes short fades and looping effects stop.

The web preview runs the same motion with a few differences: entrances use stock curves instead of
springs, and steps with a field that focuses itself arrive without one.

## Connect Base44

Base44 supports Expo apps directly ([React Native quickstart](https://docs.base44.com/developers/backend/quickstart/frameworks/quickstart-with-react-native)).

1. Install the CLI (Node 20.19+): `npm install -g base44@latest`
2. In this folder run `base44 create` and pick the basic project. It adds Base44's files
   next to `base44/entities/order.jsonc`, which is already here. If it refuses because
   `base44/` exists, move that file out, run it again, then put it back.
3. Push the Order entity: `base44 entities push`
4. Copy `.env.example` to `.env.local` and set `EXPO_PUBLIC_BASE44_APP_ID` to the app ID in
   `base44/.app.jsonc`. Restart `npx expo start`.

Each buyer sees only their own orders, enforced by the entity's row-level rules
(`created_by` = the signed-in user).

### Sign-in (`src/api/session.tsx`, `src/app/sign-in.tsx`)

- **Email** works with just the app ID. "Continue" tries to sign in; if that fails it creates the
  account, and Base44 emails a 6-digit code. If the account exists and the password is wrong, it
  says so and offers "Forgot your password?".
- **Apple and Google** use Base44's web sign-in in the iOS sign-in browser. Turn both providers on
  in your Base44 app's auth settings and set `EXPO_PUBLIC_BASE44_APP_URL`. Base44 only returns a
  sign-in to the app's own web address, so the app opens `site/index.html` there first (published
  with `base44 site deploy --no-build --publish`). It starts the sign-in, and when Base44 comes
  back it hands the token to `wishly://auth` (or to Expo Go while testing). If the web gift app is
  ever published to that address instead, it has to keep doing this. Google was tested this way on
  the simulator on 1 Nov 2026. Apple is switched on too and reaches Apple's page, which names "Base44 Web Sign In", not Wishly.
- The App Store requires Sign in with Apple when Google is offered, and expects Apple's own
  button style; swap in `expo-apple-authentication`'s button for a native build if review asks.
- Set `EXPO_PUBLIC_TERMS_URL` and `EXPO_PUBLIC_PRIVACY_URL`; the sign-in sheet links to them.
- Notifications: the app only asks permission (`expo-notifications`). Sending "your song is
  ready" needs a push token saved on the order and a backend function that sends it; not built.

Point the web app at the same app ID (`wishly/src/api/base44Client.js`) so both share one backend.

### How the SDK is adapted for iOS (`src/api/base44Client.ts`)

- `react-native-get-random-values` is loaded first; the SDK uses `uuid` for request IDs.
- The login token lives in the iOS Keychain (`expo-secure-store`) and is handed to the SDK at
  launch, since the SDK's own storage is browser `localStorage`.
- Sign-out drops the token and creates a fresh client. The SDK's `auth.logout()` redirects a
  browser window, so the app never calls it.

### Names and real songs (`makeSong`, `suggestSpelling`)

The music model (Lyria 3 Pro) sings a name the way an English reader would sound out its
spelling, so Irish and Welsh names come out wrong (Siobhan as "see over"). The fix, tested
29 Oct 2026:

- **Sounds-like box** on Create (`SoundsLike` in `src/app/(tabs)/create.tsx`). Tricky names
  (`base44/shared/names.ts`) fill in a tested spelling (Siobhan as Shivawn) or, for a signed-in
  buyer, one suggested by Gemini (`suggestSpelling`). The buyer can play it and change it. It's
  saved as `recipient.pronunciation`; the lyrics and gift page keep the real name.
- **`makeSong`** sings the lyrics with that spelling, has OpenAI's transcriber listen three
  times, and remakes the song with the next spelling until the name is heard at least twice
  (up to three tries). It saves the MP3 to `song.audio_url` and the result to `name_check`.
  If no try passes, the order stays in production with `name_check.needs_person` set, so
  someone listens before the buyer does.
- A pronunciation guide in brackets next to the name does not work; the sung word has to be
  the sounds-like spelling.
- Lyria refuses some prompts outright (PROHIBITED_CONTENT): wording like "a personal gift
  for Birthday" (so the style line is plain), and famous singers' first names (Taylor,
  Selena, Ariana, Adele, Billie…). A refusal doesn't use up a try; makeSong asks Gemini for
  same-sounding spellings (Tayler, Selina), which get through.
- Lyrics are written by Gemini inside makeSong (Base44 blocks its own AI from the app, and
  each Base44 AI call or upload uses an integration credit; the free plan has 100 a month).

**Song engine** (`base44/shared/`, types in `songEngine.ts`, since 6 Nov 2026; the app imports
it as `@shared/…`). `generateSongPayload` turns an order's mood, style, voice and story into
`{ title, lyrics, styleTags, lyricPrompt }`. The backend builds it from the saved order, so
nothing the phone sends is ever sung:
- `soundMapper.ts` maps each style and mood to instruments, production, tempo and vocal
  texture, and compiles them into sound tags under 120 characters that Lyria sings to.
- `lyricGenerator.ts` writes the lyrics brief: `[Verse 1]`, `[Pre-Chorus]`, `[Chorus]`,
  `[Bridge]`, `[Outro]`, about a minute, with the story woven in. makeSong has Gemini write
  from it and asks once more if the name comes up fewer than four times.
- The template lyrics (`songwriter.ts`) use the same shape and stay if writing fails.

**Who writes what** (since 9 Nov 2026). The Order entity locks `status`, `song`,
`song_version`, `name_check` and `gift_token` (`"rls": { "write": false }` on each), so only
backend functions can set them. The buyer still writes the brief, corrections, the gift
message and feedback.
- **`startSong`** saves the next version (template lyrics, version number, corrections marked
  made). It refuses an approved song, or a finished one with no correction waiting.
- **`makeSong`** then writes the lyrics, sings and checks them (above). It only sings an order
  that `startSong` has put in production.
- **`approveSong`** approves a sung song and gives it a gift link (16 random letters and
  digits from a secure source). Again on an approved song, it only changes the message.

**Testing** (`scripts/song-tests/`): `node scripts/song-tests/run-suite.mjs` runs 25 names
through the deployed backend as a test buyer (`WISHLY_TEST_*` in `.env.local`) and re-checks
each song. `deno run -A --no-check scripts/song-tests/local-suite.ts` runs the same names
through the same code on your Mac, without Base44, using the keys in `~/Downloads/.env`.
`node scripts/song-tests/locks.mjs` checks, for free, that a buyer can't set the locked fields
or approve an unsung song. To try any of this before deploying, run `base44 dev` (a local
backend on port 4400 with its own users) and set `WISHLY_SERVER_URL` and `WISHLY_TOKEN` for the
scripts, or `EXPO_PUBLIC_BASE44_SERVER_URL` for the app.

To set it up: push the entity and deploy the functions (`base44 entities push && base44
functions deploy`) and set the `GEMINI_API_KEY` and `OPENAI_API_KEY` secrets (`base44 secrets
set`). With a Base44 app ID set, the app always makes songs this way.

### Still to build on Base44

- **Gift page for recipients.** Built 3 Nov 2026: `site/index.html` shows `/gift/<token>` on the
  Base44 address, fetching through the `getGift` function, which returns only the song and
  message for an approved order and counts opens. The Order entity stays private. Base44 adds
  its "Made with Base44" badge to the page.
- **The song itself.** `startSong` and `makeSong` write and record it on the backend (see
  above). Still to do: run them from an automation when an order is placed, so the phone
  doesn't have to start them.
- **Gift links.** `EXPO_PUBLIC_GIFT_BASE_URL` is the Base44 address. Instagram can't take a
  message from another app, so its button copies the link and opens Instagram.
- **Payment.** Checkout takes no payment yet. Before choosing Stripe or in-app purchase, check
  Apple's App Store rules for selling digital goods in an app.

## Ship to the App Store

No local Xcode needed: Expo builds in the cloud (EAS). Set up on 11 Nov 2026:

- Bundle ID `com.hypergro.wishly` (`app.json`). It can't change once the app is on the store.
- `eas.json`: a `production` profile (build numbers kept by Expo, raised each build) and a
  `simulator` profile for an iPhone simulator build without Apple.
- `ios.config.usesNonExemptEncryption: false`: the app only uses standard HTTPS, so App Store
  Connect won't ask about encryption on every build.

First TestFlight build, once you're on the Apple Developer team as Admin:

1. `npx eas-cli@latest login` (an Expo account), then `npx eas-cli@latest init` to link the
   project. It adds the Expo project ID to `app.json`; commit that.
2. `sh scripts/eas-env.sh` copies the `EXPO_PUBLIC_…` settings from `.env.local` to EAS.
   Cloud builds don't see `.env.local`.
3. Optional, so builds don't ask for an Apple password: an App Store Connect API key (Users and
   Access → Integrations → App Store Connect API, Team key, Admin). Keep the `.p8` file outside
   the repo and export `ASC_API_KEY_PATH`, `ASC_API_KEY_ISSUER_ID` and `ASC_API_KEY_ID`, which
   `eas.json`'s submit profile reads.
4. `npx eas-cli@latest build --platform ios --profile production --auto-submit`. The first run
   asks to sign in to Apple and creates the certificates and the App Store Connect app.

**Account deletion.** Apple requires it in any app with sign-up: Profile → Delete my account
runs the `deleteAccount` function, which deletes the buyer's orders (so gift links stop
working) and their Base44 user. Base44 keeps a removed user in "Recently deleted" for 30 days.

## Google Cloud backend and the website (app.trywishly.co)

Wishly is moving off Base44 to its own backend on Google Cloud (project
`hypergro-deployment-vibes`, region `us-central1`). The website runs on it now; the iPhone app
stays on Base44 until it moves over in an update (with existing users, songs and purchases
copied across). Everything **scales to zero**: no users, no running servers, no bill beyond
storage.

| Piece | Where |
| --- | --- |
| API (`server/main.ts`) | Cloud Run `wishly-api`, 0 to 10 instances, `https://wishly-api-284578731712.us-central1.run.app` |
| Backend functions | the same `base44/functions/*/entry.ts`, unchanged: `server/shim` stands in for Base44's SDK |
| Database | Firestore database `wishly` (one collection per entity; rules deny all direct access: `server/firestore.rules`) |
| Song audio | private bucket `wishly-songs-hypergro-deployment-vibes`, served as 6-hour signed links; deleted with the order |
| Song jobs | Cloud Tasks queue `wishly-songs` calls `/api/tasks/makeSong` (signed as the service account) |
| Sign-in | Firebase Authentication (Identity Platform) tenant `wishly-fe3oi`: Wishly's own users, separate from other apps in the project. Email accounts confirm by link; min 8-character passwords |
| Secrets | Secret Manager: `GEMINI_API_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_TEST_BUYERS` |
| Websites | Firebase Hosting: site `trywishly-app` = the web app at **app.trywishly.co** (`https://trywishly-app.web.app`); site `trywishly` = homepage, blog, policies and gift page at **trywishly.co** (`https://trywishly.web.app`) |

- **Deploy the API:** `sh server/deploy.sh` (Cloud Build, then Cloud Run). **The websites:**
  `sh scripts/build-web.sh && node scripts/deploy-site.mjs all` (or `app` / `landing`). Merging to
  main does this automatically (`.github/workflows/deploy-website.yml`) once GitHub Actions runs. **Firestore rules:** `sh server/firestore-rules.sh`.
  All use your `gcloud` login.
- **Add a secret value:** `printf '%s' "$VALUE" | gcloud secrets versions add NAME --data-file=- --project hypergro-deployment-vibes`, then redeploy the API.
- **Run the API locally** against the real project: `GCP_ACCESS_TOKEN=$(gcloud auth print-access-token) deno task --config server/deno.json dev` (port 8080); type-check with `deno task --config server/deno.json check`.
- **Security:** buyers are checked by their Firebase ID token (right tenant; email confirmed for
  email accounts); the Order rules and field limits come from `base44/entities/order.jsonc`
  (`server/lib/schema.ts`); server-only fields can't be written by the app; bodies are capped;
  the API key only works for sign-in from Wishly's addresses; the service account can only reach
  Wishly's database, bucket, queue and secrets.
- **The app** picks the backend with `EXPO_PUBLIC_BACKEND=gcp` (`src/api/gcpClient.ts`;
  `src/api/session.tsx` signs in with Firebase). Without it, Base44 or the on-device demo as before.

### The web app (app.trywishly.co)

- **Build:** `sh scripts/build-web.sh` writes `dist-app/` (git-ignored), the app at the root of
  its own site. trywishly.co/app redirects there. Gift links open on trywishly.co (`/gift/<token>`);
  links from the iPhone app (still on Base44) are looked up on Base44 when this database doesn't
  know them.
- **On a computer** (900px and wider) it has a desktop layout: sidebar, wide pages, dialogs
  instead of bottom sheets (`src/lib/layout.ts`, `src/components/desktop.tsx`). Phones keep the
  iPhone app's layout.
- **Installable** from the browser or to a phone's home screen (`public/manifest.webmanifest`,
  `src/lib/pwa.ts`, Profile → Install Wishly).
- **Sign-in:** email with a confirmation link; Google and Apple once set up
  (`python3 -I server/setup-sign-in.py <secrets file>`, then build with
  `WISHLY_AUTH_PROVIDERS=google,apple`).
- **"Your song is ready" email** for songs made on the web (`base44/shared/email.ts`), once
  `SMTP_USER` and `SMTP_PASS` (a Zoho app password for hello@trywishly.co) are in Secret Manager.
- **Web differences:** alerts use the browser's dialogs (`src/lib/webAlert.ts`; React Native's do
  nothing on the web); no notifications, reminders or Restore purchases; "More" sharing only
  where the browser has a share sheet.
- **Payments: Razorpay**, in US dollars: one song ($29, first song 5% off as in
  `shared/offer.ts`), or the Monthly ($39) and Yearly ($199) plans as Razorpay subscriptions,
  cancelled from Profile (`razorpayCancel`) at the end of the paid period. `razorpayOrder` makes the order at the
  backend's price, Razorpay's checkout takes the card, `razorpayPaid` checks the signature and
  asks Razorpay for the payment, and `razorpayWebhook` hears payments, refunds and disputes
  directly. All save to the `Purchase` entity (`source: 'razorpay'`), like Apple's. Before
  paying, the buyer ticks that the song is made straight away (needed for the no-refund policy
  in the UK/EU; see `site/refund.html`). While on test keys only `RAZORPAY_TEST_BUYERS` can pay.
  Razorpay webhook (test and live mode each): `https://trywishly.co/api/fn/razorpayWebhook` (the old `https://trywishly.web.app/...` address also still works),
  events `payment.captured`, `order.paid`, `refund.processed`, `payment.dispute.lost`,
  `subscription.charged`, `subscription.cancelled`, `subscription.completed`.
- **Tests:** `deno test -A --no-check --config scripts/payment-tests/deno.json scripts/payment-tests/pay_test.ts`
  runs the payment functions against a fake Razorpay and an in-memory store.

## Checks

```bash
npx tsc --noEmit
npx eslint src
npx expo-doctor
```

## Layout

```
src/app/            screens (Expo Router): (tabs)/index, create, songs · welcome · sign-in · notify · review · song/[id] · player · fix/[id] · message/[id] · account · gift/[token]
src/api/            base44Client (SDK + on-device demo store), orders, session (sign-in)
src/components/     brand (spark, logo, rhythm, ribbon), Cover, TabBar (+ mini player), playback, motion, glass, icons, ui
src/lib/            player (one shared player), motion (springs, Reduce Motion), flight (cover into the player), draft, songs, catalog, songwriter, text, once (first-launch flags), notifications
base44/entities/    order.jsonc, the Base44 schema shared with the web app
assets/brand/       illustrative photography from the brand kit (clear before launch)
assets/audio/       music-box preview loops
```

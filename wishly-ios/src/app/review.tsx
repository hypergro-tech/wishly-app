import { router } from 'expo-router'
import { track, trackFailure } from '@/lib/analytics'
import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { Alert, Pressable, ScrollView, Switch, Text, View } from 'react-native'

import { realSongs } from '@/api/base44Client'
import { placeOrder, rememberPushToken } from '@/api/orders'
import { useSession, type User } from '@/api/session'
import { Spark } from '@/components/brand'
import Cover from '@/components/Cover'
import { peopleCover } from '@/lib/peopleCovers'
import { LyricsPreview } from '@/components/LyricsPreview'
import { Needed, useJump, warn, type Pointing } from '@/components/Needed'
import { OfferStrip } from '@/components/Offer'
import { GARLAND_DROP, Garland } from '@/components/Season'
import { CheckIcon } from '@/components/icons'
import { Accent, Body, Button, Card, CheckCircle, Footer, SpeakPill, success, tap } from '@/components/ui'
import { CORE_PACKAGE, EXTRAS, MOODS, OCCASION_TONES, formatPrice, takesNote, takesSongLine } from '@/lib/catalog'
import { filledMemories, useDraft } from '@/lib/draft'
import { forgetPreview, type Preview } from '@/lib/lyricPreview'
import { wait } from '@/lib/motion'
import { shouldAskForNotifications, shouldAskWelcome } from '@/lib/notifications'
import { songOrdered } from '@/lib/reminders'
import { honourees } from '@/lib/names'
import { forWhom, pronoun } from '@/lib/songs'
import { generateSongPayload, songInputs } from '@shared/songPipeline'
import { quoted } from '@/lib/text'
import { PurchaseCancelled, SignInFirst, useWallet } from '@/lib/wallet'
import { merry } from '@/lib/season'
import { colors, type, shade } from '@/theme'
import { usePageStyle } from '@/lib/layout'

// The labels read as if about one person ("Something she does").
const ABOUT: Record<string, (p: string, s: string) => string> = {
  ritual: (_, s) => (s === 'they' ? 'Something they do' : `Something ${s} does`),
  inside_joke: (_, s) => (s === 'they' ? 'What they always say' : `What ${s} always says`),
  nickname: (p) => `Only you call ${p}`,
  memory: () => 'A moment you remember',
  want_to_say: (p) => `What you’d tell ${p}`,
}

export default function Review() {
  const page = usePageStyle('form') // a centered column on a computer
  const { draft, set, reset } = useDraft()
  const { user, setAfterSignIn } = useSession()
  const wallet = useWallet()
  const [confirmed, setConfirmed] = useState(false)
  const [placing, setPlacing] = useState(false)
  const [placed, setPlaced] = useState(false)
  // Paying happens right here in the bottom bar (Kakuli, 18 Dec 2026: option 2,
  // "Pay on Review"), not on a separate page.
  const [paying, setPaying] = useState<'buy' | 'code' | null>(null)
  const [copied, setCopied] = useState(false) // the code's on the clipboard, Apple's box is next
  // The lyrics written before paying, if they asked to read them.
  const [preview, setPreview] = useState<Preview | null>(null)
  // The song is created after its lyrics are read (Kakuli, 28 Nov 2026), unless
  // writing them failed, so nobody is stuck. The demo has no lyrics step.
  const [previewFailed, setPreviewFailed] = useState(false)
  const canCreate = confirmed && (Boolean(preview) || previewFailed || !realSongs)

  // A tap on the grey "Create song" scrolls to what's still needed: the
  // switch, then the lyrics (Kakuli, 1 Dec 2026).
  const { scroll, content, jump } = useJump(24)
  const [pointing, setPointing] = useState<Pointing<'consent' | 'lyrics'>>(null)
  const consentBox = useRef<ComponentRef<typeof View>>(null)
  const lyricsBox = useRef<ComponentRef<typeof View>>(null)
  const lacking = !confirmed ? 'consent' : canCreate ? null : 'lyrics'
  function showMissing() {
    if (!lacking) return
    warn()
    setPointing((p) => ({ key: lacking, n: (p?.n ?? 0) + 1 }))
    jump(lacking === 'consent' ? consentBox : lyricsBox)
  }

  // Ask about reminders here too, if Home hasn't yet: someone who leaves at
  // the payment page can only be reminded if they said yes first.
  useEffect(() => {
    const t = setTimeout(async () => { if (await shouldAskWelcome()) router.push({ pathname: '/notify', params: { kind: 'welcome' } }) }, 900)
    return () => clearTimeout(t)
  }, [])
  const r = draft.recipient
  const paid = wallet.songsLeft > 0
  const full = wallet.price('song').label
  // The website has no Apple code box: the offer is already off its price.
  const withCode = !wallet.web && Boolean(wallet.offer && wallet.offerPrice)
  const shown = wallet.web ? wallet.offerPrice ?? full : full
  const her = pronoun(draft, 'her')
  const she = pronoun(draft, 'she')
  const mood = MOODS.find((m) => m.id === draft.music.mood)?.label

  // Sign-in is asked here, once, so the song is saved to an account. Then,
  // with no songs left, the plans screen; the song is placed as soon as both
  // are done.
  function create(how: 'buy' | 'code' = wallet.offer && !wallet.offerApplied ? 'code' : 'buy') {
    if (user) return pay(user, how)
    setAfterSignIn((buyer: User) => pay(buyer, how))
    router.push({ pathname: '/sign-in', params: { name: r.name } })
  }

  // With no songs left, Apple's sheet opens from here (the code sheet, with the
  // code copied, or the full price), then the song is placed.
  async function pay(buyer: User, how: 'buy' | 'code') {
    // The count lives on the backend once Apple's store is on: check it now
    // that they're signed in.
    const fresh = wallet.isTest ? null : await wallet.refresh()
    if (wallet.songsLeft > 0) return place(buyer)
    // The offer always shows, but the code works once per person (Kakuli,
    // 18 Dec 2026): if they've used it, say so and offer the full price.
    if (how === 'code' && (fresh?.offer_used ?? wallet.offerUsed)) {
      Alert.alert(
        `You’ve already used ${wallet.offer?.code ?? 'this code'}`,
        `It works once per person. You can still make this song for ${full}.`,
        [{ text: 'Not now', style: 'cancel' }, { text: `Pay ${full}`, onPress: () => { pay(buyer, 'buy') } }],
      )
      return
    }
    // The website: the card payment page (it asks them to agree the song is
    // made straight away), then the song is placed.
    if (wallet.web) {
      wallet.setAfterPurchase(() => { place(buyer) })
      router.push({ pathname: '/plans', params: { name: r.name } })
      return
    }
    const useCode = how === 'code' && Boolean(wallet.offer)
    const about = useCode ? { plan: 'song', code: true, from: 'review' } : { plan: 'song', from: 'review' }
    setPaying(useCode ? 'code' : 'buy')
    track('purchase_started', about)
    try {
      if (useCode) {
        // Apple's box can't be filled in for them, so tell them, briefly, to paste.
        setCopied(true)
        await wait(900)
        await wallet.redeemSong()
      } else {
        await wallet.buy()
      }
      track('purchase_done', about)
    } catch (e) {
      setPaying(null)
      setCopied(false)
      if (e instanceof PurchaseCancelled) return track('purchase_cancelled', about) // They closed Apple's sheet.
      if (e instanceof SignInFirst) return router.push('/sign-in')
      trackFailure(useCode ? 'redeem code' : 'purchase', e)
      if (useCode) Alert.alert('The code didn’t go through', 'Nothing was charged. Try again, or pay without the code.')
      else Alert.alert('Payment didn’t go through', 'Nothing was charged. Try again in a moment.')
      return
    }
    setPaying(null)
    setCopied(false)
    await place(buyer)
  }

  async function place(buyer: User) {
    setPlacing(true)
    try {
      const brief = { ...draft, buyer: { name: buyer.full_name && buyer.full_name !== 'You' ? buyer.full_name : '', email: buyer.email } }
      // The chosen mood, style, voice and story become the singer's sound tags
      // and the lyrics brief.
      const payload = generateSongPayload(songInputs(brief))
      // The button turns into a spinner, then a tick, before the song opens.
      const [order] = await Promise.all([
        placeOrder(brief, payload, preview?.id),
        wait(700),
      ])
      track('song_ordered', { occasion: draft.occasion, read_lyrics: Boolean(preview) })
      songOrdered(draft.occasion)
      await wallet.spendSong().catch(() => {})
      setPlacing(false)
      setPlaced(true)
      success()
      await wait(550)
      reset()
      forgetPreview()
      router.replace(`/song/${order.id}`)
      if (await shouldAskForNotifications()) router.push({ pathname: '/notify', params: { name: forWhom(order), id: order.id } })
      else rememberPushToken(order.id)
    } catch (error) {
      trackFailure('place order', error)
      Alert.alert('We couldn’t create your song', 'Check your connection and try again. Nothing has been charged.')
      setPlacing(false)
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView ref={scroll} contentContainerStyle={[{ paddingTop: GARLAND_DROP, paddingHorizontal: 16, paddingBottom: 32 }, page]}>
        <Garland />
        <View ref={content}>
        <View style={{ alignItems: 'center', marginTop: 14 }}>
          <Cover spec={{ name: r.name, tint: OCCASION_TONES[draft.occasion]?.tint ?? 'lilac', people: draft.occasion ? peopleCover(draft.occasion, r.relationship) : undefined }} size={200} shadow />
        </View>
        <Text accessibilityRole="header" style={[type.heading, { marginTop: 18, textAlign: 'center', fontSize: 22, color: colors.text }]}>A song for {forWhom(draft)}</Text>
        <Body muted size={14} style={{ marginTop: 4, textAlign: 'center' }}>
          {[draft.occasion, mood, draft.music.genre, draft.music.language].filter(Boolean).join(' · ')}
        </Body>
        {takesSongLine(draft.occasion) && draft.song_line?.trim() ? (
          <Text style={[type.accent, { marginTop: 6, textAlign: 'center', fontSize: 16, color: colors.text }]}>Your line: “{draft.song_line.trim()}”</Text>
        ) : null}
        {takesNote(draft.occasion) && draft.occasion_note?.trim() ? (
          <Text style={[type.accent, { marginTop: 6, textAlign: 'center', fontSize: 16, color: colors.text }]}>Celebrating: {draft.occasion_note.trim()}</Text>
        ) : null}

        <Card style={{ marginTop: 22 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={[type.bold, { fontSize: 19, color: colors.text }]}>Check the details</Text>
            <Pressable ph-label="Edit the details" accessibilityRole="button" accessibilityLabel="Edit the details" hitSlop={12} onPress={() => { tap(); router.back() }}>
              <Text style={[type.bold, { fontSize: 15, color: colors.text, textDecorationLine: 'underline', textDecorationColor: colors.coral }]}>Edit</Text>
            </Pressable>
          </View>
          {honourees(r).map((h, i, all) => (
            <View key={i}>
              <Text style={[type.bold, { marginTop: 14, fontSize: 28, letterSpacing: -0.5, color: colors.text }]}>{h.name}</Text>
              <View style={{ marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <Body muted style={{ flex: 1 }}>Sung as “{h.pronunciation || h.name}”{i === 0 && all.length === 1 && r.relationship && !['Someone else', 'Couple'].includes(r.relationship) ? ` · your ${r.relationship.toLowerCase()}` : ''}</Body>
                <SpeakPill text={h.pronunciation || h.name} />
              </View>
            </View>
          ))}
          {filledMemories(draft).length > 0 || draft.memories.avoid?.trim() ? (
          <View style={{ marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.line, gap: 12 }}>
            {filledMemories(draft).map((m) => (
              <View key={m.key}>
                <Text style={[type.regular, { fontSize: 12, color: colors.muted }]}>{ABOUT[m.key]?.(her, she) ?? m.title}</Text>
                <Accent style={{ marginTop: 3 }}>{quoted(draft.memories[m.key])}</Accent>
              </View>
            ))}
            {draft.memories.avoid?.trim() ? <Body size={14}>Leave out: {draft.memories.avoid}</Body> : null}
          </View>
          ) : null}
        </Card>

        <Needed
          on={pointing?.key === 'consent' && lacking === 'consent'}
          shake={pointing?.key === 'consent' ? pointing.n : 0}
          message="Turn this on to continue"
          boxRef={consentBox}
          inset={-4}
          insetTop={8}
          radius={26}
        >
        <View style={{ marginTop: 12, paddingVertical: 16, paddingHorizontal: 18, borderRadius: 22, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Pressable ph-label="Confirm checked" accessible={false} onPress={() => { tap(); setConfirmed(!confirmed) }} style={{ flex: 1 }}>
            <Body>I’ve checked the name and the facts, and I’m OK with Google’s Gemini AI using these details to write and sing the song. I’ll hear it before it’s given.</Body>
          </Pressable>
          <Switch
            value={confirmed}
            onValueChange={(v) => { tap(); setConfirmed(v) }}
            trackColor={{ true: colors.coral, false: shade(0.2) }}
            accessibilityLabel="I’ve checked the name and the facts, and I’m OK with Google’s Gemini AI using these details to write and sing the song."
          />
        </View>

        </Needed>

        <Needed
          on={pointing?.key === 'lyrics' && lacking === 'lyrics'}
          shake={pointing?.key === 'lyrics' ? pointing.n : 0}
          message="Read the lyrics first. It’s free."
          boxRef={lyricsBox}
          inset={-4}
          insetTop={8}
          radius={26}
        >
          <LyricsPreview brief={draft} name={forWhom(draft)} allowed={confirmed} onPreview={setPreview} onFailed={() => setPreviewFailed(true)} />
        </Needed>

        {wallet.songsLeft > 0 ? null : <OfferStrip style={{ marginTop: 12 }} />}

        <Card style={{ marginTop: 12, gap: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[type.bold, { fontSize: 19, color: colors.text }]}>{CORE_PACKAGE.name}</Text>
            <Text style={[type.bold, { fontSize: 19, color: colors.text }]}>{wallet.songsLeft > 0 ? 'Paid' : wallet.price('song').label}</Text>
          </View>
          <Body muted size={14}>A one-minute song, a private page {she} can open without an account, and one free correction.</Body>
          <Body muted size={14}>
            {wallet.songsLeft > 0
              ? `Uses 1 of your ${wallet.songsLeft} song${wallet.songsLeft === 1 ? '' : 's'} left.`
              : 'You pay once for this song. No subscription.'}
          </Body>

          <View>
            {EXTRAS.map((e) => {
              const on = draft.package.extras.includes(e.id)
              return (
                <Pressable ph-label={e.label}
                  key={e.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`${e.label}, ${formatPrice(e.price)}`}
                  onPress={() => { tap(); set('package', { extras: on ? draft.package.extras.filter((x) => x !== e.id) : [...draft.package.extras, e.id] }) }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.line }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[type.bold, { fontSize: 15, color: colors.text }]}>{e.label}</Text>
                    <Text style={[type.regular, { fontSize: 13, color: colors.muted, marginTop: 2 }]}>{e.blurb}</Text>
                  </View>
                  <Text style={[type.bold, { fontSize: 14, color: colors.text }]}>+{formatPrice(e.price)}</Text>
                  <CheckCircle checked={on} />
                </Pressable>
              )
            })}
          </View>
        </Card>
        </View>
      </ScrollView>

      <Footer>
        {!paid && withCode ? (
          // Roomier when paying (Kakuli, 18 Dec 2026: "too congested"): the
          // price on its own line, a full-width button, then a quiet link.
          <View>
            <View accessible accessibilityLabel={`${wallet.offerPrice} with ${wallet.offer?.code}, was ${wallet.wasPrice}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                <Text style={[type.heading, { fontSize: 30, lineHeight: 34, color: colors.text }]}>{wallet.offerPrice}</Text>
                <Text style={[type.regular, { fontSize: 16, color: colors.muted, textDecorationLine: 'line-through' }]}>{wallet.wasPrice}</Text>
              </View>
              {wallet.offerApplied ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <CheckIcon size={15} color={colors.green} />
                  <Text style={[type.regular, { fontSize: 14, color: colors.text }]}>
                    <Text style={[type.bold, { color: colors.coral }]}>{wallet.offer?.code}</Text> applied
                  </Text>
                </View>
              ) : (
                <Text style={[type.regular, { fontSize: 14, color: colors.muted }]}>
                  with <Text style={[type.bold, { color: colors.coral }]}>{wallet.offer?.code}</Text>
                </Text>
              )}
            </View>
            <Button
              label={copied && paying === 'code' ? 'Code copied. Paste it in the next box' : `Pay ${wallet.offerPrice} & create`}
              trackAs={wallet.offerApplied ? 'Pay, code applied' : 'Pay with code'}
              disabled={!canCreate || (paying === 'buy' && !wallet.offerApplied)}
              onLockedPress={showMissing}
              busy={placing || (paying === 'code' && !copied) || (wallet.offerApplied && paying === 'buy')}
              done={placed}
              onPress={() => create(wallet.offerApplied ? 'buy' : 'code')}
              style={{ marginTop: 14 }}
            />
            {wallet.offerApplied ? null : <Pressable ph-label="Pay without the code"
              accessibilityRole="button"
              disabled={paying !== null || placing}
              onPress={() => { if (canCreate) { tap(); create('buy') } else showMissing() }}
              hitSlop={10}
              style={{ alignSelf: 'center', marginTop: 14, marginBottom: 2 }}
            >
              <Text style={[type.regular, { fontSize: 14, color: colors.muted, textDecorationLine: 'underline', opacity: paying === 'buy' ? 0.5 : 1 }]}>
                {paying === 'buy' ? 'Opening Apple’s payment…' : `Pay ${full} without the code`}
              </Text>
            </Pressable>}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <View style={{ flex: 1 }}>
              <Text style={[type.bold, { fontSize: 26, color: colors.text }]}>{paid ? `${wallet.songsLeft} song${wallet.songsLeft === 1 ? '' : 's'} left` : shown}</Text>
              <Text style={[type.regular, { fontSize: 13, color: colors.muted, marginTop: 2 }]}>{canCreate || !confirmed ? merry('Ready before the cocoa cools ☕', 'Ready in a few minutes') : 'Read the lyrics first'}</Text>
            </View>
            <Button
              label={paid ? (preview ? 'Hear it sung' : 'Create song') : `Pay ${shown} & create`}
              icon={paid ? <Spark size={18} color={colors.onAction} /> : undefined}
              trackAs={paid ? undefined : 'Pay full price'}
              disabled={!canCreate}
              onLockedPress={showMissing}
              busy={placing || paying === 'buy'}
              done={placed}
              onPress={() => create('buy')}
              style={{ paddingHorizontal: 24 }}
            />
          </View>
        )}
      </Footer>
    </View>
  )
}

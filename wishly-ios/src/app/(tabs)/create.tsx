import { Image } from 'expo-image'
import { router } from 'expo-router'
import { useBottomTabBarHeight } from 'expo-router/js-tabs'
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import Animated, { FadeIn, LayoutAnimationConfig, LinearTransition } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Spark } from '@/components/brand'
import { CheckIcon } from '@/components/icons'
import { Needed, useJump, warn, type Pointing } from '@/components/Needed'
import { OfferStrip } from '@/components/Offer'
import { GARLAND_ROOM, Garland } from '@/components/Season'
import { StoryCards, StoryTip } from '@/components/StoryCards'
import { ScrollHeader, useScrollHeader } from '@/components/glass'
import { Squish } from '@/components/motion'
import { Body, Button, Field, Label, Pills, Segmented, SpeakButton, Title, nudge, styles as ui, tap } from '@/components/ui'
import { takesNote, takesSongLine, secondName, GENRES, LANGUAGES, MEMORY_PROMPTS, MOODS, OCCASIONS, OCCASION_MOODS, OCCASION_TONES, RELATIONSHIPS, RELATIONSHIP_LABELS } from '@/lib/catalog'
import { realSongs } from '@/api/base44Client'
import { suggestSpelling } from '@/api/orders'
import { checklist, filledMemories, useDraft, type NeedKey } from '@/lib/draft'
import { isTricky, singable, testedSpelling } from '@/lib/names'
import { useRise } from '@/lib/motion'
import { occasionColour, occasionLabel, occasionPeople, occasionPicture } from '@/lib/occasions'
import { useWallet } from '@/lib/wallet'
import { merry } from '@/lib/season'
import { colors, shade, tint, type } from '@/theme'
import { usePageStyle } from '@/lib/layout'

// Cards and choices glide to their new places when details are added.
const settle = LinearTransition.springify(420).dampingRatio(0.92)

const VOICES = [
  { id: 'Female vocal', label: 'Female' },
  { id: 'Male vocal', label: 'Male' },
  { id: 'Duet', label: 'Duet' },
  { id: 'No preference', label: 'Any' },
]

// One tap fills "What are we celebrating?"; they can type their own instead.
const CELEBRATION_IDEAS = ['Graduation', 'New job', 'Promotion', 'First home', 'Retirement']
const OTHER_CELEBRATION = 'Something else'

const LINE_EXAMPLES: Record<string, string> = {
  Anniversary: 'e.g. Ten years in, and I’d still choose you',
  Wedding: 'e.g. From that rainy bus stop to forever',
  "Valentine's Day": 'e.g. You’re still my favorite hello',
  Christmas: 'e.g. Every Christmas is better with you home',
}

export default function Create() {
  const { version } = useDraft()
  return <CreateForm key={version} />
}

function CreateForm() {
  const wallet = useWallet()
  const insets = useSafeAreaInsets()
  const tabBar = useBottomTabBarHeight()
  const page = usePageStyle('form') // a centered column on a computer
  const header = useScrollHeader(10)
  const rise = useRise()
  const { draft, set, reset } = useDraft()
  const r = draft.recipient
  const tone = OCCASION_TONES[draft.occasion]
  const list = checklist(draft)
  const todo = list.filter((n) => !n.done)
  const count = filledMemories(draft).length

  // A tap on the grey "Review your song" scrolls to the first missing box and
  // points at it (Kakuli, 1 Dec 2026).
  const { scroll, content, jump } = useJump()
  const [pointing, setPointing] = useState<Pointing<NeedKey>>(null)
  const nameBox = useRef<ComponentRef<typeof View>>(null)
  const relationshipBox = useRef<ComponentRef<typeof View>>(null)
  const occasionBox = useRef<ComponentRef<typeof View>>(null)
  const partnerBox = useRef<ComponentRef<typeof View>>(null)
  const noteBox = useRef<ComponentRef<typeof View>>(null)
  const moodBox = useRef<ComponentRef<typeof View>>(null)
  const genreBox = useRef<ComponentRef<typeof View>>(null)
  const showMissing = () => {
    const first = todo[0]
    if (!first) return
    warn()
    setPointing((p) => ({ key: first.key, n: (p?.n ?? 0) + 1 }))
    const boxes = { name: nameBox, relationship: relationshipBox, occasion: occasionBox, partner: partnerBox, note: noteBox, mood: moodBox, genre: genreBox }
    jump(boxes[first.key])
    // A missing name: after the shake, the cursor goes into the box.
    const input = first.key === 'name' ? topName : first.key === 'partner' ? partnerName : null
    if (input) setTimeout(() => input.current?.focus(), 650)
  }
  // The outline stays until that box is filled in.
  const need = (key: NeedKey) => ({
    on: pointing?.key === key && todo.some((n) => n.key === key),
    shake: pointing?.key === key ? pointing.n : 0,
    message: todo.find((n) => n.key === key)?.ask ?? '',
  })
  const topName = useRef<ComponentRef<typeof TextInput>>(null)
  const partnerName = useRef<ComponentRef<typeof TextInput>>(null)
  // Custom celebration: a quick pick, or "Something else" opens a box to type their own.
  const note = draft.occasion_note ?? ''
  const [ownNote, setOwnNote] = useState(() => !!note.trim() && !CELEBRATION_IDEAS.includes(note))
  const pickCelebration = (v: string) => {
    if (v === OTHER_CELEBRATION) {
      setOwnNote(!ownNote)
      set('occasion_note', '')
    } else {
      setOwnNote(false)
      set('occasion_note', v === note ? '' : v) // tapping the chosen one again clears it
    }
  }

  // The row slides to the chosen occasion, so one picked on Home's circles is
  // in view here too. Cards are 96 wide with gaps of 8.
  const occasionRow = useRef<ComponentRef<typeof ScrollView>>(null)
  const showOccasion = (animated: boolean) => {
    const i = OCCASIONS.indexOf(draft.occasion)
    if (i >= 0) occasionRow.current?.scrollTo({ x: Math.max(0, i * 104 - 104), animated })
  }
  useEffect(() => { showOccasion(true) }, [draft.occasion]) // eslint-disable-line react-hooks/exhaustive-deps

  // A light tap the moment the song is ready to review.
  const complete = todo.length === 0
  const wasComplete = useRef(complete)
  useEffect(() => {
    if (complete && !wasComplete.current) nudge()
    wasComplete.current = complete
  }, [complete])

  // The second name (see secondName): "Emma and Jake" typed as one name is
  // split into the two boxes, so each is sung and checked on its own. When
  // it's required the cursor goes to the empty box. A second name no longer
  // asked for is dropped, so it isn't sung or shown.
  const askSecond = (relationship: string, occasion: string) => {
    const next = secondName(relationship, occasion)
    if (!next) {
      if (r.partner_name) set('recipient', { partner_name: '', partner_pronunciation: '' })
      return
    }
    const both = r.name.trim().match(/^(.+?)\s+(?:and|&)\s+(.+)$/i)
    if (both && !r.partner_name?.trim()) {
      set('recipient', { name: both[1].trim(), pronunciation: '', partner_name: both[2].trim(), partner_pronunciation: '' })
    } else if (next === 'required' && secondName(r.relationship, draft.occasion) !== 'required') {
      const box = !r.name.trim() ? topName : !r.partner_name?.trim() ? partnerName : null
      if (box) setTimeout(() => { if (box === partnerName) jump(partnerBox); box.current?.focus() }, 380)
    }
  }

  // The occasion starts the mood off (Valentine's: Romantic) until they pick
  // one themselves; a mood they chose is never changed.
  const autoMood = useRef<string | null>(null)
  const pickOccasion = (o: string) => {
    set('occasion', o)
    const mood = OCCASION_MOODS[o]
    if (!draft.music.mood || draft.music.mood === autoMood.current) {
      autoMood.current = mood ?? null
      set('music', { mood: mood ?? '' })
    }
    askSecond(r.relationship, o)
  }

  const pickRelationship = (relationship: string) => {
    set('recipient', { relationship })
    askSecond(relationship, draft.occasion)
  }
  const second = secondName(r.relationship, draft.occasion)
  const couple = second === 'required'
  const mine = r.relationship === 'Partner' // the second box is the buyer's own name

  // The second name's card: under "They are your…" for "A couple" (needed),
  // under the occasion for a love song (optional) (Kakuli, 18 Dec 2026).
  const both = r.name.trim() && r.partner_name?.trim() ? `${r.name.trim()} & ${r.partner_name.trim()}` : ''
  const secondBox = second ? (
    <Animated.View entering={FadeIn.duration(260)} layout={settle} style={{ gap: 14, padding: 14, borderRadius: 18, backgroundColor: colors.bg }}>
      <View>
        <Text style={[type.bold, { fontSize: 17, color: colors.text }]}>{couple ? 'The couple' : mine ? 'Make it about you both' : 'Add their partner'}</Text>
        <Body muted size={14} style={{ marginTop: 4 }}>
          {couple
            ? 'This song is for two people. Add the second name, and we’ll sing both.'
            : mine
              ? 'Optional. Add your name and the song is about the two of you, sung from you. Leave it empty and it’s all about them.'
              : 'Optional. Add their partner’s name and we’ll sing to both of them. Leave it empty for a song just for one.'}
        </Body>
      </View>
      <Needed {...need('partner')} boxRef={partnerBox}>
        <Field
          ref={partnerName}
          label={mine ? 'Your name' : 'Their partner’s name'}
          required={couple}
          value={r.partner_name ?? ''}
          onChangeText={(partner_name) => set('recipient', { partner_name })}
          placeholder={mine ? 'e.g. Raj' : 'e.g. Jake'}
          autoCapitalize="words"
          autoCorrect={false}
        />
      </Needed>
      {r.partner_name?.trim() ? <SoundsLike name={r.partner_name} value={r.partner_pronunciation ?? ''} onChange={(partner_pronunciation) => set('recipient', { partner_pronunciation })} /> : null}
      {both ? <Text style={[type.accent, { fontSize: 16, color: colors.text }]}>{mine ? `A song about ${both}, from you` : `A song for ${both}`}</Text> : null}
    </Animated.View>
  ) : null

  const startOver = () =>
    Alert.alert('Start over?', 'This clears the song you’re creating.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Start over', style: 'destructive', onPress: reset },
    ])

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        ref={scroll}
        onScroll={header.onScroll}
        scrollEventThrottle={header.scrollEventThrottle}
        contentContainerStyle={[{ paddingTop: insets.top + 8 + GARLAND_ROOM, paddingHorizontal: 16, paddingBottom: tabBar + 32 }, page]}
        scrollIndicatorInsets={{ bottom: tabBar }}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Garland top={insets.top} />
        {/* Only changes animate, not what's already there when the screen opens. */}
        <LayoutAnimationConfig skipEntering skipExiting>
          <View ref={content}>
          <View style={{ paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Title size={34}>Create</Title>
            {(r.name || count > 0) && (
              <Pressable ph-label="Start over" accessibilityRole="button" onPress={() => { tap(); startOver() }} hitSlop={10}>
                <Text style={[type.bold, { fontSize: 15, color: colors.muted }]}>Start over</Text>
              </Pressable>
            )}
          </View>

          <Progress done={list.length - todo.length} total={list.length} next={todo[0]?.ask} onNext={showMissing} />

          <OfferStrip style={{ marginTop: 14 }} />

          <Section title="Who’s it for?">
            <Needed {...need('name')} boxRef={nameBox}>
              <Field ref={topName} label={couple ? 'First name' : 'Their name, as it’s written'} big value={r.name} onChangeText={(name) => set('recipient', { name })} placeholder={couple ? 'e.g. Emma' : 'e.g. Grace'} autoCapitalize="words" autoCorrect={false} />
            </Needed>
            <SoundsLike name={r.name} value={r.pronunciation} onChange={(pronunciation) => set('recipient', { pronunciation })} />
            <Needed {...need('relationship')} boxRef={relationshipBox}>
              <Label>They are your…</Label>
              <Pills options={RELATIONSHIPS} labels={RELATIONSHIP_LABELS} value={r.relationship} onChange={pickRelationship} />
            </Needed>
            {couple && secondBox}
          </Section>

          <Section title="The occasion">
            {/* One row that scrolls sideways, so more occasions fit (Neha, 16 Nov
                2026). It runs to the card's edges, so the next tile peeks in. */}
            <Needed {...need('occasion')} boxRef={occasionBox} inset={-6}>
              <ScrollView
                ref={occasionRow}
                onContentSizeChange={() => showOccasion(false)}
                horizontal
                accessibilityRole="radiogroup"
                showsHorizontalScrollIndicator={false}
                style={{ marginHorizontal: -18 }}
                contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}
              >
                {OCCASIONS.map((o) => <OccasionCard key={o} occasion={o} selected={draft.occasion === o} onPress={() => pickOccasion(o)} />)}
              </ScrollView>
            </Needed>
            {tone && (
              <Animated.View key={draft.occasion} entering={FadeIn.duration(260)} style={{ paddingLeft: 12, borderLeftWidth: 3, borderLeftColor: colors.coral }}>
                <Text style={[type.accent, { fontSize: 17, lineHeight: 23, color: colors.text }]}>{tone.line}</Text>
              </Animated.View>
            )}
            {second === 'optional' && secondBox}
            {/* A love song or Christmas song can carry one line in the buyer's own
                words, sung in the chorus. Optional, like Their story (16 Nov 2026). */}
            {takesSongLine(draft.occasion) && (
              <Animated.View entering={FadeIn.duration(260)} layout={settle} style={{ gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.bg }}>
                <View>
                  <Text style={[type.bold, { fontSize: 17, color: colors.text }]}>A line for the song</Text>
                  <Body muted size={14} style={{ marginTop: 4 }}>Optional. Something you’d love to hear sung, in your own words.</Body>
                </View>
                <Field
                  value={draft.song_line ?? ''}
                  onChangeText={(song_line) => set('song_line', song_line)}
                  placeholder={LINE_EXAMPLES[draft.occasion] ?? 'e.g. You’re still my favorite hello'}
                  maxLength={150}
                  multiline
                  accessibilityLabel="A line for the song, optional"
                />
              </Animated.View>
            )}
            {/* A custom celebration could be anything, so the buyer says what it
                is, and the song sings it (Kakuli, 18 Dec 2026). */}
            {takesNote(draft.occasion) && (
              <Animated.View entering={FadeIn.duration(260)} layout={settle} style={{ gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.bg }}>
                <View>
                  <Text style={[type.bold, { fontSize: 17, color: colors.text }]}>What are we celebrating?</Text>
                  <Body muted size={14} style={{ marginTop: 4 }}>Pick one, or type your own. We’ll sing it in the song.</Body>
                </View>
                <Needed {...need('note')} boxRef={noteBox} inset={-6}>
                  <Pills options={[...CELEBRATION_IDEAS, OTHER_CELEBRATION]} value={ownNote ? OTHER_CELEBRATION : note} onChange={pickCelebration} />
                </Needed>
                {ownNote && (
                  <Animated.View entering={FadeIn.duration(220)}>
                    <Field
                      value={note}
                      onChangeText={(occasion_note) => set('occasion_note', occasion_note)}
                      placeholder="e.g. Our new puppy, Biscuit"
                      maxLength={120}
                      autoFocus
                      accessibilityLabel="What are we celebrating?"
                    />
                  </Animated.View>
                )}
              </Animated.View>
            )}
          </Section>

          <Section title="Their story" sub={tone?.gentle
            ? 'Share what you’d like them remembered for. One memory is enough, and this is saved, so you can come back when you feel ready.'
            : 'Optional. A detail or two makes the song sound like them.'}
          >
            <StoryCards memories={draft.memories} />
            <StoryTip />
            <Animated.View layout={settle} style={{ flexDirection: 'row' }}>
              {count === 0 ? (
                <Text style={[type.regular, { fontSize: 13, color: colors.muted }]}>Optional</Text>
              ) : (
                <>
                  {/* The number rolls up as details are added, like iOS counters. */}
                  <Animated.Text key={count} entering={rise(0, 10)} style={[type.bold, { fontSize: 13, color: colors.text }]}>{count}</Animated.Text>
                  <Text style={[type.regular, { fontSize: 13, color: colors.muted }]}> of {MEMORY_PROMPTS.length} details added</Text>
                </>
              )}
            </Animated.View>
          </Section>

          <Section title="The sound">
            <Needed {...need('mood')} boxRef={moodBox}>
              <Label>Mood</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {MOODS.map((m) => {
                  const on = draft.music.mood === m.id
                  return (
                    <Squish ph-label={m.label}
                      key={m.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${m.label}: ${m.blurb}`}
                      to={0.94}
                      pop={on}
                      onPress={() => { tap(); set('music', { mood: m.id }) }}
                      style={{ width: '31.5%', height: 60, paddingHorizontal: 10, borderRadius: 14, justifyContent: 'center', backgroundColor: tint(m.tint), borderWidth: 3, borderColor: on ? colors.text : 'transparent', transitionProperty: 'borderColor', transitionDuration: 180 }}
                    >
                      <Text style={[type.bold, { fontSize: 15, color: colors.ink }]}>{m.label}</Text>
                    </Squish>
                  )
                })}
              </View>
            </Needed>
            <Needed {...need('genre')} boxRef={genreBox}>
              <Label>Style</Label>
              <Pills options={GENRES} value={draft.music.genre} onChange={(genre) => set('music', { genre })} />
            </Needed>
            <View>
              <Label>Voice</Label>
              <Segmented label="Voice" options={VOICES} value={draft.music.voice} onChange={(voice) => set('music', { voice })} />
            </View>
            {/* Only shown when there's more than one to choose from. */}
            {LANGUAGES.length > 1 && (
              <View>
                <Label>Language</Label>
                <Pills options={LANGUAGES} value={draft.music.language} onChange={(language) => set('music', { language })} />
              </View>
            )}
          </Section>

          <Animated.View layout={settle}>
            <Button
              label="Review your song"
              icon={<Spark size={20} color={colors.onAction} />}
              disabled={!complete}
              onLockedPress={showMissing}
              onPress={() => router.push('/review')}
              style={{ marginTop: 20, minHeight: 58 }}
            />
            <Animated.View key={complete ? 'ready' : 'todo'} entering={FadeIn.duration(240)}>
              <Body muted size={13} style={{ marginTop: 12, textAlign: 'center' }}>
                {todo.length > 0
                  ? `Still to add: ${todo.map((n) => n.label).join(', ')}`
                  : wallet.offer && wallet.offerPrice
                    ? merry(`🎅 Santa slashed it: ${wallet.offerPrice} instead of ${wallet.price('song').label} with ${wallet.offer.code}`, `${wallet.offerPrice} with ${wallet.offer.code} · ready in minutes`)
                    : `From ${wallet.price('song').label} · ready in minutes`}
              </Body>
            </Animated.View>
          </Animated.View>
          </View>
        </LayoutAnimationConfig>
      </ScrollView>
      <ScrollHeader title="Create" solid={header.solid} />
    </View>
  )
}

// What the singer actually sings. The music model reads names the way an English
// reader would, so Siobhan comes out as "see over". Tricky names fill in a
// tested or suggested sounds-like spelling (Shivawn); anyone can type their own.
function SoundsLike({ name, value, onChange }: { name: string; value: string; onChange: (v: string) => void }) {
  const tricky = isTricky(name)
  // The last spelling filled in for them. Anything else they typed is kept.
  const filled = useRef(value && value === testedSpelling(name) ? value : '')
  const [looking, setLooking] = useState(false)

  useEffect(() => {
    if (value && value !== filled.current) return
    const fill = (v: string) => { filled.current = v; if (v !== value) onChange(v) }
    const n = name.trim()
    if (!n || !isTricky(n)) return fill('')
    const tested = testedSpelling(n)
    if (tested) return fill(tested)
    if (!realSongs) return fill('')
    // Ask the backend once they stop typing.
    let live = true
    const timer = setTimeout(() => {
      setLooking(true)
      suggestSpelling(n)
        .then((s) => { if (live && s) fill(s) })
        .catch(() => {})
        .finally(() => { if (live) setLooking(false) })
    }, 700)
    return () => { live = false; clearTimeout(timer); setLooking(false) }
    // Only a new name should refill it; `value` is read to protect their own typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name])

  const sung = singable(value)
  const hint = looking
    ? 'Finding how to sing it…'
    : /[-]/.test(value) && sung
      ? `One word works best. We’ll sing “${sung}”.`
      : tricky
        ? value
          ? 'Tap the speaker to hear it. Sounds wrong? Type it the way it sounds, as one word.'
          : 'Type it the way it sounds, as one word, so the singer gets it right.'
        : undefined

  return (
    <View style={[{ gap: 8 }, tricky ? { borderWidth: 1, borderColor: colors.coral, borderRadius: 16, padding: 12 } : null]}>
      <Text style={[type.bold, { fontSize: 13, color: colors.muted }]}>
        {tricky ? <Text style={{ color: colors.coral }}>✱ </Text> : null}
        {tricky ? 'Tricky name. We’ll sing it as' : 'Sounds like (optional)'}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field
            value={value}
            onChangeText={onChange}
            placeholder={tricky ? 'Type it the way it sounds' : 'e.g. Keeva, for Caoimhe'}
            autoCapitalize="words"
            autoCorrect={false}
            accessibilityLabel="Sounds like"
          />
        </View>
        <SpeakButton text={sung || name} size={50} />
      </View>
      {hint ? <Text style={[type.regular, { fontSize: 13, color: colors.muted }]}>{hint}</Text> : null}
    </View>
  )
}

// "3 of 5 done" under the title, so people can see how close they are
// (Kakuli, 1 Dec 2026). Tapping it shows the next thing to fill in.
function Progress({ done, total, next, onNext }: { done: number; total: number; next?: string; onNext: () => void }) {
  const all = done === total
  return (
    <Pressable
      ph-label="Create progress"
      accessibilityRole="button"
      accessibilityLabel={all ? 'All done. Review your song at the bottom.' : `${done} of ${total} done. Next: ${next}`}
      disabled={all}
      onPress={() => { tap(); onNext() }}
      style={{ marginTop: 10, paddingHorizontal: 4, gap: 8 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <Text style={[type.bold, { fontSize: 14, color: colors.text }]}>{all ? 'All done ✓' : `${done} of ${total} done`}</Text>
        <Text numberOfLines={1} style={[type.regular, { flexShrink: 1, fontSize: 13, color: colors.muted }]}>
          {all ? merry('All wrapped up! Review your song below 🎁', 'Review your song at the bottom') : `Next: ${next?.toLowerCase()}`}
        </Text>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: shade(0.08), overflow: 'hidden' }}>
        <View style={{ height: 6, width: `${(done / total) * 100}%`, borderRadius: 3, backgroundColor: colors.coral, transitionProperty: 'width', transitionDuration: 300 }} />
      </View>
    </Pressable>
  )
}

function Section({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <Animated.View layout={settle} style={[ui.card, { marginTop: 14, gap: 14 }]}>
      <View>
        <Text accessibilityRole="header" style={[type.bold, { fontSize: 19, color: colors.text }]}>{title}</Text>
        {sub ? <Body muted size={14} style={{ marginTop: 6 }}>{sub}</Body> : null}
      </View>
      {children}
    </Animated.View>
  )
}

// Picture cards for the occasion, in a row that scrolls sideways.
function OccasionCard({ occasion, selected, onPress }: { occasion: string; selected: boolean; onPress: () => void }) {
  const people = occasionPeople(occasion)
  const picture = occasionPicture(occasion)
  const label = occasion === 'Custom celebration' ? 'Custom' : occasionLabel(occasion)
  if (people) {
    // A square photo of people celebrating, its name on a soft dark fade.
    return (
      <Squish ph-label={occasionLabel(occasion)}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={occasionLabel(occasion)}
        to={0.95}
        onPress={() => { tap(); onPress() }}
        style={{ width: 104, height: 112, borderRadius: 18, overflow: 'hidden', borderWidth: 3, borderColor: selected ? colors.coral : 'transparent', backgroundColor: shade(0.08) }}
      >
        <Image source={people} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <LinearGradient id="tileFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0.45" stopColor="#000" stopOpacity={0} />
              <Stop offset="1" stopColor="#000" stopOpacity={0.72} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#tileFade)" />
        </Svg>
        {selected ? (
          <View style={{ position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center' }}>
            <CheckIcon size={13} color={colors.onAction} />
          </View>
        ) : null}
        <Text numberOfLines={1} adjustsFontSizeToFit style={[type.bold, { position: 'absolute', left: 8, right: 8, bottom: 8, fontSize: 15, color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4 }]}>{label}</Text>
      </Squish>
    )
  }
  return (
    <Squish ph-label={occasionLabel(occasion)}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={occasionLabel(occasion)}
      to={0.95}
      onPress={() => { tap(); onPress() }}
      style={{ width: 96, alignItems: 'center', paddingTop: 8, paddingBottom: 10, borderRadius: 18, backgroundColor: occasionColour(occasion), borderWidth: 3, borderColor: selected ? colors.ink : 'transparent' }}
    >
      {picture ? <Image source={picture} style={{ width: 60, height: 60 }} contentFit="contain" accessibilityIgnoresInvertColors /> : <View style={{ height: 16 }} />}
      <Text numberOfLines={1} adjustsFontSizeToFit style={[type.bold, { marginTop: 4, fontSize: 15, color: colors.ink }]}>{occasion === 'Custom celebration' ? 'Custom' : occasionLabel(occasion)}</Text>
    </Squish>
  )
}

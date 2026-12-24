// Review's "Read your lyrics" card (Kakuli, 28 Nov 2026): the song's lyrics,
// written before paying, so the buyer sees something real is being made for
// them. The title and first verse show; the rest stays hidden until it's sung.
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, AppState, Pressable, Text, View } from 'react-native'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'

import type { Brief } from '@/api/orders'
import { Spark } from '@/components/brand'
import { Accent, Body, Button, Card, Eyebrow, success, tap } from '@/components/ui'
import { track } from '@/lib/analytics'
import { MAX_REWRITES, PreviewError, savedPreview, shownCount, writePreview, type Preview } from '@/lib/lyricPreview'
import { colors, shade, type } from '@/theme'

// A hidden line: a soft bar as long as the line, so the shape of the song
// shows but not the words (the words never reach this screen's text).
const hiddenWidth = (line: string) => `${Math.min(96, 28 + line.length * 1.4)}%` as const

export function LyricsPreview({ brief, name, allowed, onPreview, onFailed }: {
  brief: Brief
  name: string // who it's for, "Emma" or "Emma and Jake"
  allowed: boolean // the Gemini consent switch is on
  onPreview: (p: Preview | null) => void
  onFailed: () => void // writing failed: Review lets them create the song anyway
}) {
  const still = useReducedMotion()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    savedPreview(brief).then((p) => { if (live) { setPreview(p); onPreview(p) } })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Leaving the app while the lyrics are written (Kakuli, 19 Dec 2026: "if I
  // minimised… it shows failed, network error"): iOS cuts the request off in
  // the background, though the backend finishes. So a dropped request is tried
  // again, quietly, once they're back; the first answer to arrive wins.
  const busyRef = useRef(false)
  const rewritesRef = useRef(0)
  const away = useRef(false)
  const inflight = useRef(0)
  const retries = useRef(0)

  function write(rewrites: number) {
    busyRef.current = true
    rewritesRef.current = rewrites
    away.current = false
    retries.current = 0
    setBusy(true)
    setError('')
    track('lyrics_preview_asked', { occasion: brief.occasion, rewrite: rewrites > 0 })
    attempt(rewrites)
  }

  async function attempt(rewrites: number) {
    inflight.current++
    try {
      const p = await writePreview(brief, rewrites)
      if (!busyRef.current) return // an earlier try already answered
      busyRef.current = false
      setPreview(p)
      onPreview(p)
      setBusy(false)
      success()
      track('lyrics_preview_shown', { occasion: brief.occasion, rewrite: rewrites > 0, retries: retries.current })
    } catch (e) {
      if (!busyRef.current || inflight.current > 1) return // answered, or a newer try is running
      const network = e instanceof PreviewError && e.network
      if (network && retries.current < 3) {
        // In the background: try again when they're back. Here: in a moment.
        if (AppState.currentState !== 'active') { away.current = true; return }
        retries.current++
        setTimeout(() => { if (busyRef.current) attempt(rewrites) }, 1500)
        return
      }
      busyRef.current = false
      setBusy(false)
      setError(e instanceof PreviewError ? e.message : 'We couldn’t write the lyrics just now. Try again in a moment.')
      onFailed()
    } finally {
      inflight.current--
    }
  }

  // The newest attempt (it reads the current brief), for the listener below.
  const latest = useRef(attempt)
  useEffect(() => { latest.current = attempt })

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') { if (busyRef.current) away.current = true; return }
      if (away.current && busyRef.current && retries.current < 3) {
        away.current = false
        retries.current++
        latest.current(rewritesRef.current)
      }
    })
    return () => sub.remove()
  }, [])

  if (busy) {
    return (
      <Card style={{ marginTop: 12, alignItems: 'center', paddingVertical: 30, gap: 12 }}>
        <ActivityIndicator color={colors.coral} />
        <Accent style={{ textAlign: 'center' }}>Writing {name}’s song…</Accent>
        <Body muted size={13} style={{ textAlign: 'center' }}>This can take a little while. Please keep this open.</Body>
      </Card>
    )
  }

  if (!preview) {
    return (
      <Card style={{ marginTop: 12, gap: 10 }}>
        <Eyebrow>Free</Eyebrow>
        <Text style={[type.bold, { fontSize: 19, color: colors.text }]}>Read {name}’s lyrics first</Text>
        <Body muted size={14}>We’ll write the words now, so you can see the song before you pay.</Body>
        {error ? <Body size={14} style={{ color: colors.coralPressed }}>{error}</Body> : null}
        <Button
          label={`Write ${name}’s lyrics`}
          trackAs="Write the lyrics"
          icon={<Spark size={18} color={colors.onAction} />}
          disabled={!allowed}
          onPress={() => write(0)}
          style={{ marginTop: 4 }}
        />
        <Body muted size={12} style={{ textAlign: 'center' }}>{allowed ? 'Free. Then you can create the song.' : 'Turn on the switch above first.'}</Body>
      </Card>
    )
  }

  const shown = shownCount(preview.sections)
  return (
    <Animated.View entering={still ? undefined : FadeIn.duration(400)}>
      <Card style={{ marginTop: 12 }}>
        <Eyebrow>{name}’s lyrics</Eyebrow>
        {preview.title ? <Text style={[type.bold, { marginTop: 6, fontSize: 21, letterSpacing: -0.3, color: colors.text }]}>{preview.title}</Text> : null}
        {preview.sections.slice(0, shown).map((s, i) => (
          <View key={i} style={{ marginTop: 14 }}>
            <Text style={[type.bold, { fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.muted }]}>{s.label}</Text>
            {s.lines.map((l, k) => <Accent key={k} size={16} style={{ marginTop: 2 }}>{l}</Accent>)}
          </View>
        ))}
        <View accessible accessibilityLabel={`The rest of the lyrics are sung in ${name}’s song.`} style={{ marginTop: 14 }}>
          {preview.sections.slice(shown).map((s, i) => (
            <View key={i} importantForAccessibility="no-hide-descendants" style={{ marginTop: i ? 14 : 0 }}>
              <Text style={[type.bold, { fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.muted }]}>{s.label}</Text>
              {s.lines.map((l, k) => <View key={k} style={{ marginTop: 9, height: 13, width: hiddenWidth(l), borderRadius: 7, backgroundColor: shade(0.09) }} />)}
            </View>
          ))}
          <View style={{ marginTop: 14, alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.butter }}>
            <Text style={[type.bold, { fontSize: 13, color: colors.ink }]}>🔒 The rest is sung in {name}’s song</Text>
          </View>
        </View>
        {preview.rewrites < MAX_REWRITES ? (
          <Pressable ph-label="Write a different version" accessibilityRole="button" hitSlop={8} onPress={() => { tap(); write(preview.rewrites + 1) }} style={{ marginTop: 14, alignSelf: 'center' }}>
            <Text style={[type.bold, { fontSize: 14, color: colors.text, textDecorationLine: 'underline', textDecorationColor: colors.coral }]}>Write a different version</Text>
          </Pressable>
        ) : null}
        {error ? <Body size={14} style={{ marginTop: 8, textAlign: 'center', color: colors.coralPressed }}>{error}</Body> : null}
      </Card>
    </Animated.View>
  )
}

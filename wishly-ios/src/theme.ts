// Tokens for the bright, happy direction (30 Oct 2026): a warm cream canvas,
// white cards, deep teal text and sunny pastel covers, so the app feels like a
// celebration rather than a night-time music app. Brand colours from the Wishly
// Creative Brandbook carry over: coral marks actions, the soft colours become
// cover art, deep teal is the text and the gift cover.
import { Platform, type TextStyle } from 'react-native'

import { CHRISTMAS, RED } from '@/lib/season'

const everyday = {
  bg: '#FFF5EB', // app canvas: warm cream
  surface: '#FFFFFF', // cards and sheets
  raised: '#FFFFFF', // mini player, raised surfaces
  backdrop: '#2B1A22', // behind sheets, dimmed
  teal: '#143438', // brand deep teal: the splash and the gift cover
  text: '#143438', // deep teal
  muted: '#5B6466', // secondary text, 5.8:1 on bg
  ivory: '#FFFAF5', // text on teal and on photos
  line: 'rgba(20,52,56,0.1)',
  outline: 'rgba(20,52,56,0.22)',
  fill: 'rgba(20,52,56,0.05)', // inputs and inner panels
  coral: '#FF6B7A', // actions; carries deep-teal labels, never small white type
  coralPressed: '#F7586A',
  green: '#1FA35F', // the Create button on the tab bar (Kakuli, 18 Dec 2026); carries a white plus
  ink: '#143438', // text on soft colours
  onAction: '#143438', // text and icons on coral
  bar: '#FFF5EB', // the native header on Review, My songs and a song
  onBar: '#143438',
  page: '#FFF5EB', // Home's canvas, and what's written straight on it
  onPage: '#143438',
  onPageMuted: '#5B6466',
  cta: '#FF6B7A', // Home's main button
  ctaPressed: '#F7586A',
  onCta: '#143438',
  tabBar: 'transparent', // laid over the tab bar's glass
  lilac: '#E6D6FF',
  butter: '#FFE07A',
  mint: '#BDF2D5',
}

// The green Christmas look (lib/season): evergreen for teal, red for coral, gold for butter.
const green: typeof everyday = {
  ...everyday,
  bg: '#FAEEDD', // the cream of the gift banner, so the photo melts into the page
  teal: '#0F3B2A',
  text: '#16392A',
  muted: '#56645B',
  line: 'rgba(22,57,42,0.12)',
  outline: 'rgba(22,57,42,0.24)',
  fill: 'rgba(22,57,42,0.05)',
  coral: '#C3161E', // carries white labels
  coralPressed: '#A50F17',
  green: '#1B7F45',
  ink: '#16392A',
  onAction: '#FFFFFF',
  bar: '#0F3B2A',
  onBar: '#FFFAF5',
  page: '#FAEEDD',
  onPage: '#16392A',
  onPageMuted: '#56645B',
  cta: '#C3161E',
  ctaPressed: '#A50F17',
  onCta: '#FFFFFF',
  lilac: '#F8D5D0',
  butter: '#F4D58C',
  mint: '#CDE6CF',
}

// The red one: Home is a red present with gold; the other pages keep a light
// canvas under a red bar and a gold ribbon, so forms stay easy to read.
const red: typeof everyday = {
  ...everyday,
  bg: '#FCF4E9',
  teal: '#6E1218',
  text: '#3F0F13',
  muted: '#7A5A58',
  line: 'rgba(84,18,24,0.12)',
  outline: 'rgba(84,18,24,0.26)',
  fill: 'rgba(84,18,24,0.045)',
  coral: '#B3161E', // carries white labels
  coralPressed: '#95101A',
  green: '#1B7F45',
  ink: '#3F0F13',
  onAction: '#FFFFFF',
  bar: '#8E1B21',
  onBar: '#FFF6E6',
  page: '#8E1B21', // the edge of red-hero.jpg, so the photo melts into the page
  onPage: '#FFF6E6',
  onPageMuted: '#F3D3C5',
  cta: '#F0CE86', // gold, as red wouldn't show on red
  ctaPressed: '#E2BB6B',
  onCta: '#4A0E13',
  tabBar: '#FFF8EC',
  lilac: '#F8D5D0',
  butter: '#F4D58C',
  mint: '#D5E6CF',
}

export const colors = RED ? red : CHRISTMAS ? green : everyday

// Deep teal at an opacity, for tracks, borders and placeholders on the cream canvas.
export const shade = (opacity: number) => `rgba(${RED ? '84,18,24' : CHRISTMAS ? '22,57,42' : '20,52,56'},${opacity})`

export type Tint = 'lilac' | 'butter' | 'mint' | 'coral'
// Christmas red is too strong behind dark text, so a coral cover turns berry pink.
export const tint = (name: Tint) => (CHRISTMAS && name === 'coral' ? '#F2B3AB' : colors[name])

// Arial Bold is the practical voice, Georgia Italic the emotional accent. Both
// ship with iOS; other platforms fall back to their system fonts.
const arial = Platform.select({ ios: 'Arial', web: 'Arial, Helvetica, sans-serif', default: undefined })
// Palatino also ships with iOS, and its numbers sit level (Georgia's don't), for "50% off".
const palatino = Platform.select({ ios: 'Palatino', web: 'Palatino, Georgia, serif', default: 'serif' })
const didot = Platform.select({ ios: 'Didot', web: 'Didot, Georgia, serif', default: 'serif' })
const georgia = Platform.select({ ios: 'Georgia', web: 'Georgia, serif', default: 'serif' })

export const type = {
  bold: { fontFamily: arial, fontWeight: '700' } as TextStyle,
  regular: { fontFamily: arial, fontWeight: '400' } as TextStyle,
  // The handwritten line on the red Home.
  script: { fontFamily: Platform.select({ ios: 'Snell Roundhand', web: 'Snell Roundhand, cursive', default: 'cursive' }), fontWeight: '700' } as TextStyle,
  accent: { fontFamily: georgia, fontStyle: 'italic' } as TextStyle,
  serif: { fontFamily: georgia } as TextStyle,
  // Page titles and Home's headings: Didot or Palatino Bold at Christmas, Arial the rest of the year.
  heading: (CHRISTMAS ? { fontFamily: RED ? didot : palatino, fontWeight: '700' } : { fontFamily: arial, fontWeight: '700' }) as TextStyle,
}

export const radius = { card: 22, field: 14, pill: 999 }

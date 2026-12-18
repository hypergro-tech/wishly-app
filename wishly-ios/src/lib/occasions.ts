// A picture, a colour and a short name for each occasion, for the Home circles and the
// occasion choice on Create. Occasions without a picture show just their name.
import { OCCASION_TONES } from '@/lib/catalog'
import { tint } from '@/theme'

const PICTURES: Record<string, number> = {
  Birthday: require('../../assets/occasions/birthday.png'),
  Anniversary: require('../../assets/occasions/anniversary.png'),
  'New Year': require('../../assets/occasions/new-year.png'),
  'Custom celebration': require('../../assets/occasions/custom-celebration.png'),
  Christmas: require('../../assets/occasions/christmas.png'),
  "Valentine's Day": require('../../assets/occasions/valentines-day.png'),
}

// Christmas gets a wintry pale blue, so the mint tree stands out and no two tiles match.
const COLOURS: Record<string, string> = { Christmas: '#D6ECFF', 'New Year': '#FFDCC2', "Valentine's Day": '#FFD6E0' }

// "Valentine's Day" is too long for its circle and tile, so they say "Valentine’s".
export const occasionLabel = (o: string) => (o === "Valentine's Day" ? 'Valentine’s' : o).replace("'", '’')

export const occasionPicture = (occasion: string): number | undefined => PICTURES[occasion]
export const occasionColour = (occasion: string) => COLOURS[occasion] ?? tint(OCCASION_TONES[occasion]?.tint ?? 'butter')

// A photo of people celebrating each occasion (Kakuli, 18 Dec 2026:
// "humanised"): Home's circles and Create's square cards.
const PEOPLE: Record<string, number> = {
  Christmas: require('../../assets/occasions/people/christmas.jpg'),
  'New Year': require('../../assets/occasions/people/new-year.jpg'),
  Birthday: require('../../assets/occasions/people/birthday.jpg'),
  Anniversary: require('../../assets/occasions/people/anniversary.jpg'),
  "Valentine's Day": require('../../assets/occasions/people/valentines-day.jpg'),
  'Custom celebration': require('../../assets/occasions/people/custom-celebration.jpg'),
}
export const occasionPeople = (occasion: string): number | undefined => PEOPLE[occasion]

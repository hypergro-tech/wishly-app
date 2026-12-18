// A buyer's song gets a cover photo of people like the ones it's for (Kakuli,
// 18 Dec 2026: "a humanised thumbnail"): a couple, a family or friends,
// celebrating that occasion. The song title sits on top (components/Cover).

type Group = 'couple' | 'family' | 'friends'

const P = {
  'anniversary-couple': require('../../assets/covers/people/anniversary-couple.jpg'),
  'birthday-couple': require('../../assets/covers/people/birthday-couple.jpg'),
  'birthday-family': require('../../assets/covers/people/birthday-family.jpg'),
  'birthday-friends': require('../../assets/covers/people/birthday-friends.jpg'),
  'celebrate-couple': require('../../assets/covers/people/celebrate-couple.jpg'),
  'celebrate-family': require('../../assets/covers/people/celebrate-family.jpg'),
  'celebrate-friends': require('../../assets/covers/people/celebrate-friends.jpg'),
  'christmas-couple': require('../../assets/covers/people/christmas-couple.jpg'),
  'christmas-family': require('../../assets/covers/people/christmas-family.jpg'),
  'christmas-friends': require('../../assets/covers/people/christmas-friends.jpg'),
  'father-family': require('../../assets/covers/people/father-family.jpg'),
  'mother-family': require('../../assets/covers/people/mother-family.jpg'),
  'newyear-couple': require('../../assets/covers/people/newyear-couple.jpg'),
  'newyear-family': require('../../assets/covers/people/newyear-family.jpg'),
  'newyear-friends': require('../../assets/covers/people/newyear-friends.jpg'),
  'remember-family': require('../../assets/covers/people/remember-family.jpg'),
  'valentine-couple': require('../../assets/covers/people/valentine-couple.jpg'),
  'wedding-couple': require('../../assets/covers/people/wedding-couple.jpg'),
} as Record<string, number>

// Who's in the picture, from who the song is for.
const group = (relationship: string): Group =>
  ['Partner', 'Couple'].includes(relationship) ? 'couple'
    : ['Parent', 'Grandparent', 'Child'].includes(relationship) ? 'family'
      : 'friends'

export function peopleCover(occasion: string, relationship: string): number {
  switch (occasion) {
    case 'Anniversary': return P['anniversary-couple']
    case "Valentine's Day": return P['valentine-couple']
    case 'Wedding': return P['wedding-couple']
    case "Mother's Day": return P['mother-family']
    case "Father's Day": return P['father-family']
    case 'Remembrance': return P['remember-family']
    case 'Christmas': return P[`christmas-${group(relationship)}`]
    case 'New Year': return P[`newyear-${group(relationship)}`]
    case 'Birthday': return P[`birthday-${group(relationship)}`]
    default: return P[`celebrate-${group(relationship)}`] // Milestone, Just because, a custom celebration
  }
}

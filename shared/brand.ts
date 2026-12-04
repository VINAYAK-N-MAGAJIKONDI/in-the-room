/**
 * Configurable product brand identity.
 * Update these values to rebrand the platform without touching feature code.
 */
export const BRAND = {
  name: 'Supervised Practice',
  shortName: 'Practice',
  tagline: 'Clinical voice and text simulation for reflective therapist training.',
  subtagline:
    'Built for university counselling programmes, supervision cohorts, and early-career clinicians.',
  formerName: 'In The Room',
  domain: 'cairn-clinical.welness.workers.dev',
  supportEmail: 'supervision@practice.org',
  palette: {
    ink: '#171614',
    canvas: '#FAF7F4',
    surface: '#FFFFFF',
    surfaceMuted: '#F2EDE7',
    border: '#DDD5CC',
    textPrimary: '#171614',
    textSecondary: '#5A4F48',
    accentPrimary: '#9A3B1B',
    accentHover: '#7E2E13',
    accentSoft: '#F9E5DD',
    clinicalTeal: '#1D5C63',
    clinicalTealSoft: '#E2F0F1',
  },
} as const;

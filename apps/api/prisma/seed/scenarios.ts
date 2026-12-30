import { vn } from './lib'

/** All seeded accounts share this password (dev only). */
export const DEV_PASSWORD = 'Dkhp@2026'

/** "Now" in every A.7 mockup: 06/01/2027. Fixed so the seed is deterministic across runs. */
export const DEMO_NOW = vn('2027-01-06', '10:00')

/**
 * The latest moment at which anything in the seed has happened (registrations, logins, transfers).
 * Staff pages and production builds read the real clock, not DEMO_NOW, so an event dated after the day
 * the seed runs shows up as a registration in a term that has not opened yet.
 */
export const LAST_ACTIVITY = vn('2026-12-30', '10:00')

/** The named characters of design prompt §A.7, plus a few fillers for the sample classes. */
export const DEMO = {
  /** Main character; 3 LT + 1 TH, 118.000 đ preview in 20262. */
  student: '24520001',
  /** Child of a fallen soldier: 80 % discount, 3.000.000 / 15.000.000 đ. */
  discount80: '24520002',
  /** Conditional SE100 and SE113 while SE104 has no result yet (DK-05). */
  pendingPrerequisite: '24520003',
  /** Two priority groups; only the larger rate (70 %) applies (HS-02). */
  twoGroups: '24520004',
  /** Overpaid 500.000 đ in 20261; the credit is carried into 20262 (HP-11). */
  overpaid: '24520005',
  /**
   * Failed IT002, passed IT002TH; DK-12 still requires the pair. Cancelled IT002.P21 with its group,
   * registered IT002.P22 with its group: 81.000 đ LT retake + 37.000 đ TH improvement.
   */
  retakeReregistered: '24520009',
  /** K19 CQUI filler; the only student in the full CS106.P21 class. */
  fullClass: '24520006',
  /** Failed IT003 previously. Summer 20263 starts empty for timetable import. */
  summerRetake: '24520010',
  /** 5.000.000 đ outstanding on 20261 after the deadline, listed in BM7. */
  overdue: '24520011',
  /** CQUI profile for previewing training system edits (HP-12). */
  recalculated: '24520013',
  /** K19 CLC filler; the student in SE104.P23 (language EN). */
  clcStudent: '24520014',
  /** K18, improves SE113 together with a first attempt at SE113TH: 118.000 đ preview. */
  improvement: '23520003',
  /** K20 CLC; deliberately no fee schedule (the missing-schedule warning). */
  missingFeeSchedule: '25520001',
  /** K20 profile just created, never logged in, must change password (NFR-08). */
  newProfile: '25520010',
} as const

/** A well-formed payment code naming a student that does not exist, so the transfer stays unmatched (TT-07). */
export const UNKNOWN_STUDENT_CODE = 'HP9999999920262'

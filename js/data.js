'use strict';

// ────────────────────────────────────────────────────────────
// ASANAS DATA
// The 12 Sivananda asanas in sequence order.
//
// Metadata flags:
//   bilateral    — asana has left/right sides; timer fires "Change sides" at midpoint
//   noBreakAfter — skip rest break after this asana (flow directly to next announce phase)
//                  Used for Shoulderstand → Plow, which flows without a break.
// ────────────────────────────────────────────────────────────
const ASANAS = [
  {
    en:   'Headstand',
    sk:   'Sirsasana',
    pron: 'Sheer-sha-sah-nah',
    desc: 'King of all asanas. Reverses circulation, strengthens the core and shoulders.',
  },
  {
    en:          'Shoulderstand',
    sk:          'Sarvangasana',
    pron:        'Sar-vahn-gah-sah-nah',
    desc:        'Queen of asanas. Stimulates the thyroid, relieves fatigue and anxiety.',
    noBreakAfter: true,  // flows directly into Plow Pose
  },
  {
    en:   'Plow Pose',
    sk:   'Halasana',
    pron: 'Hah-lah-sah-nah',
    desc: 'Flows directly from Shoulderstand. Deepens the spinal stretch.',
  },
  {
    en:   'Fish Pose',
    sk:   'Matsyasana',
    pron: 'Maht-syah-sah-nah',
    desc: 'Counterpose to the shoulderstand. Opens the chest and throat.',
  },
  {
    en:   'Seated Forward Bend',
    sk:   'Paschimottanasana',
    pron: 'Pash-chi-moh-tah-nah-sah-nah',
    desc: 'Stretches the entire back body and quietens the mind.',
  },
  {
    en:   'Cobra Pose',
    sk:   'Bhujangasana',
    pron: 'Boo-jung-gah-sah-nah',
    desc: 'Strengthens the spine and opens the lungs and heart.',
  },
  {
    en:   'Locust Pose',
    sk:   'Shalabhasana',
    pron: 'Shah-lah-bah-sah-nah',
    desc: 'Builds lower-back, glute, and leg strength.',
  },
  {
    en:   'Bow Pose',
    sk:   'Dhanurasana',
    pron: 'Dah-noo-rah-sah-nah',
    desc: 'Full-body backbend that stimulates the digestive system.',
  },
  {
    en:       'Half Spinal Twist',
    sk:       'Ardha Matsyendrasana',
    pron:     'Ar-dha Maht-syen-drah-sah-nah',
    desc:     'Increases spinal rotation. Hold each side equally.',
    bilateral: true,
  },
  {
    en:   'Crow Pose',
    sk:   'Kakasana',
    pron: 'Kah-kah-sah-nah',
    desc: 'Builds wrist, arm, and core strength; develops balance and focus.',
  },
  {
    en:   'Standing Forward Bend',
    sk:   'Padahasthasana',
    pron: 'Pah-dah-hahs-tah-sah-nah',
    desc: 'Stretches the hamstrings, calves, and full back of the body.',
  },
  {
    en:       'Triangle Pose',
    sk:       'Trikonasana',
    pron:     'Tree-koh-nah-sah-nah',
    desc:     'Strengthens the legs and opens the hips. Hold each side equally.',
    bilateral: true,
  },
];

// ────────────────────────────────────────────────────────────
// SETTINGS
// S is the live settings object; DEFAULTS are the fallback values.
// S is populated by loadSettings() in app.js on page load.
// ────────────────────────────────────────────────────────────
const DEFAULTS = {
  holdTime:  60,    // seconds per asana (min 15, max 600, step 15)
  breakTime: 30,    // seconds of rest between asanas (min 5, max 300, step 5)
  soundOn:   true,  // Tibetan singing bowl cues
  musicOn:   true,  // ambient tanpura drone
  voiceOn:   true,  // speech announcements
};
let S = { ...DEFAULTS };

// ────────────────────────────────────────────────────────────
// FORMAT HELPERS  (used across all modules)
// ────────────────────────────────────────────────────────────

/** Format seconds as "30s" or "1m" or "1m 30s" */
function fmtSec(s) {
  if (s < 60) return s + 's';
  const m = Math.floor(s / 60), r = s % 60;
  return r ? m + 'm ' + r + 's' : m + 'm';
}

/** Format seconds as "M:SS" (e.g. 90 → "1:30") */
function fmtDur(s) {
  const m = Math.floor(s / 60);
  return m + ':' + String(s % 60).padStart(2, '0');
}

/** Format a Date as "Mon, Jan 1, 2025" */
function fmtDate(d) {
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

/** Format a Date as "9:00 AM" */
function fmtTime(d) {
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

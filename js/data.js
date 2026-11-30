'use strict';

// ────────────────────────────────────────────────────────────
// ASANAS DATA
// The 12 Sivananda asanas in sequence order.
//
// Fields:
//   en / sk      — English and Sanskrit names shown in the UI
//   pron         — how the voice should say the Sanskrit name. Written as a
//                  plain word (no hyphens) so the neural voice reads it
//                  smoothly; tweak the spelling here if a name sounds off,
//                  then regenerate the clips (see tools/generate-voice.js).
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
    pron: 'Shirshasana',
    desc: 'King of all asanas. Reverses circulation, strengthens the core and shoulders.',
  },
  {
    en:          'Shoulderstand',
    sk:          'Sarvangasana',
    pron:        'Sarvangasana',
    desc:        'Queen of asanas. Stimulates the thyroid, relieves fatigue and anxiety.',
    noBreakAfter: true,  // flows directly into Plow Pose
  },
  {
    en:   'Plow Pose',
    sk:   'Halasana',
    pron: 'Halasana',
    desc: 'Flows directly from Shoulderstand. Deepens the spinal stretch.',
  },
  {
    en:   'Fish Pose',
    sk:   'Matsyasana',
    pron: 'Matsyasana',
    desc: 'Counterpose to the shoulderstand. Opens the chest and throat.',
  },
  {
    en:   'Seated Forward Bend',
    sk:   'Paschimottanasana',
    pron: 'Paschimottanasana',
    desc: 'Stretches the entire back body and quietens the mind.',
  },
  {
    en:   'Cobra Pose',
    sk:   'Bhujangasana',
    pron: 'Bhujangasana',
    desc: 'Strengthens the spine and opens the lungs and heart.',
  },
  {
    en:   'Locust Pose',
    sk:   'Shalabhasana',
    pron: 'Shalabhasana',
    desc: 'Builds lower-back, glute, and leg strength.',
  },
  {
    en:   'Bow Pose',
    sk:   'Dhanurasana',
    pron: 'Dhanurasana',
    desc: 'Full-body backbend that stimulates the digestive system.',
  },
  {
    en:       'Half Spinal Twist',
    sk:       'Ardha Matsyendrasana',
    pron:     'Ardha Matsyendrasana',
    desc:     'Increases spinal rotation. Hold each side equally.',
    bilateral: true,
  },
  {
    en:   'Bound Angle Pose',
    sk:   'Baddha Konasana',
    pron: 'Baddha Konasana',
    desc: 'Opens the hips and groin, stretches the inner thighs, and calms the mind.',
  },
  {
    en:   'Standing Forward Bend',
    sk:   'Padahasthasana',
    pron: 'Pada Hastasana',
    desc: 'Stretches the hamstrings, calves, and full back of the body.',
  },
  {
    en:       'Triangle Pose',
    sk:       'Trikonasana',
    pron:     'Trikonasana',
    desc:     'Strengthens the legs and opens the hips. Hold each side equally.',
    bilateral: true,
  },
];

// ────────────────────────────────────────────────────────────
// VOICE LINES
// Every sentence the app speaks, keyed by clip id. Each id has a
// pre-recorded clip at audio/voice/<id>.mp3, generated from this text by
// tools/generate-voice.js. If a clip can't load, the app falls back to
// the device's built-in text-to-speech with the same text.
//
// Also loaded by sw.js (via importScripts) to pre-cache the clips offline,
// so keep this file free of DOM access.
// ────────────────────────────────────────────────────────────
const VOICE_LINES = (() => {
  const lines = {
    'ready':        `Practice starting in ten seconds. Your first asana will be ${ASANAS[0].en}. ${ASANAS[0].pron}.`,
    'change-sides': 'Change sides.',
    'complete':     'Namaste. Practice complete. Well done.',
  };
  ASANAS.forEach((a, i) => {
    const n = voiceNum(i);
    lines['asana-' + n] = `Asana ${i + 1}. ${a.en}. ${a.pron}.`;
    if (i > 0) {
      lines['next-' + n]    = `Rest. Next: ${a.en}. ${a.pron}.`;   // start of the break before it
      lines['prepare-' + n] = `Ten seconds. Prepare for ${a.en}.`; // 10s before that break ends
    }
  });
  return lines;
})();

/** Zero-padded 1-based clip number for an asana index (0 → "01"). */
function voiceNum(idx) {
  return String(idx + 1).padStart(2, '0');
}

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

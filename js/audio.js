'use strict';

// ────────────────────────────────────────────────────────────
// AUDIO ENGINE
//
// Three independent audio systems:
//   1. Tibetan Singing Bowl — synthesised via Web Audio API, played as a
//      cue at phase transitions.
//   2. Tanpura Drone — ambient meditative background, runs during a session.
//   3. Keep-alive oscillator + Wake Lock — prevents iOS from suspending JS
//      when the screen dims/locks.
//
// All audio requires a user gesture to start (iOS restriction).
// Call getCtx() inside a user-initiated event handler first.
// ────────────────────────────────────────────────────────────

let actx       = null;   // shared AudioContext
let droneNodes = [];     // all oscillator/gain nodes belonging to the drone

// ── AudioContext ───────────────────────────────────────────
/**
 * Returns the shared AudioContext, creating or resuming it as needed.
 * Must be called from a user-gesture handler at least once before any
 * audio can play (iOS limitation).
 */
function getCtx() {
  if (!actx || actx.state === 'closed') {
    actx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}

// ── Tibetan Singing Bowl ───────────────────────────────────
/**
 * Synthesises a Tibetan singing bowl strike.
 *
 * Uses 5 sinusoidal partials tuned to a slightly inharmonic overtone series
 * centred on 432 Hz (a common "healing frequency" associated with bowls).
 * The fundamental starts fractionally sharp and settles — mimicking the
 * metallic attack-and-decay of a real bowl.
 *
 * Total duration: ~5.5 seconds (inaudible tail is let decay naturally).
 */
function playBowl() {
  if (!S.soundOn) return;
  try {
    const ctx = getCtx();
    const now = ctx.currentTime;

    // Master envelope: fast attack, long exponential decay
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.7, now + 0.02);
    master.gain.exponentialRampToValueAtTime(0.001, now + 5);
    master.connect(ctx.destination);

    // Inharmonic partial series (~432 Hz base)
    const partials = [
      { f: 432,  g: 0.50 },  // fundamental
      { f: 864,  g: 0.18 },  // 2nd harmonic (octave)
      { f: 1188, g: 0.10 },  // slightly inharmonic 3rd
      { f: 1560, g: 0.06 },  // 4th partial
      { f: 2160, g: 0.03 },  // high shimmer
    ];

    partials.forEach(({ f, g }) => {
      const osc = ctx.createOscillator();
      const og  = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * 1.004, now);           // slightly sharp attack
      osc.frequency.exponentialRampToValueAtTime(f * 0.998, now + 0.5); // settles to pitch
      og.gain.value = g;
      osc.connect(og);
      og.connect(master);
      osc.start(now);
      osc.stop(now + 5.5);
    });
  } catch (e) {
    console.warn('playBowl:', e);
  }
}

/** Triggered by the "Test Bowl Sound" button in Settings. */
function testBowl() {
  getCtx();
  playBowl();
}

// ── Tanpura Drone ──────────────────────────────────────────
/**
 * Starts the ambient tanpura-style drone.
 *
 * Modelled on the Indian tanpura: Sa (root), Pa (fifth), and upper Sa
 * in multiple octaves, using a mix of sawtooth (richer, lower strings)
 * and sine (purer, higher strings). Each string has an independent slow
 * LFO tremolo to give an organic, breathing quality.
 *
 * Fades in over 3 seconds to avoid a jarring onset.
 */
function startDrone() {
  if (!S.musicOn) return;
  stopDrone(); // clear any existing nodes first
  try {
    const ctx = getCtx();
    const now = ctx.currentTime;

    const out = ctx.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(1, now + 3); // 3-second fade-in
    out.connect(ctx.destination);
    droneNodes.push(out);

    // A2 root (110 Hz): Sa bass, Pa, Sa mid, Pa upper, Sa high, plus Ga for warmth
    const strings = [
      { f: 110.00, g: 0.055, t: 'sawtooth' },
      { f: 164.81, g: 0.040, t: 'sawtooth' },
      { f: 220.00, g: 0.045, t: 'sine'     },
      { f: 329.63, g: 0.030, t: 'sine'     },
      { f: 440.00, g: 0.020, t: 'sine'     },
      { f: 550.00, g: 0.010, t: 'sine'     },
    ];

    strings.forEach(({ f, g, t }, i) => {
      const osc  = ctx.createOscillator();
      const og   = ctx.createGain();
      const lfo  = ctx.createOscillator();
      const lfoG = ctx.createGain();

      // Staggered LFO rates per string for organic variation
      lfo.frequency.value = 0.25 + i * 0.06;
      lfoG.gain.value = g * 0.12;
      lfo.connect(lfoG);
      lfoG.connect(og.gain);

      osc.type = t;
      osc.frequency.value = f;
      og.gain.value = g;
      osc.connect(og);
      og.connect(out);
      osc.start(now);
      lfo.start(now);
      droneNodes.push(osc, lfo);
    });
  } catch (e) {
    console.warn('startDrone:', e);
  }
}

/**
 * Fades out and stops all drone oscillators.
 * Called on pause, session end, or reset.
 */
function stopDrone() {
  if (!actx) return;
  const ctx = actx;
  droneNodes.forEach(n => {
    try {
      if (n.gain) {
        n.gain.cancelScheduledValues(ctx.currentTime);
        n.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.2);
      }
      if (n.stop) n.stop(ctx.currentTime + 1.3);
    } catch (e) {}
  });
  droneNodes = [];
}

// ── Screen Keep-Alive ──────────────────────────────────────
let _wakeLock  = null;  // WakeLockSentinel
let _silentOsc = null;  // ultrasonic oscillator node

/**
 * Prevents the screen and JS from sleeping during a session.
 *
 * Strategy 1 — Wake Lock API (iOS 16.4+):
 *   Requests a 'screen' wake lock. Prevents the screen from dimming/locking.
 *   The lock is automatically released when the page hides; we re-acquire it
 *   in the visibilitychange handler below.
 *
 * Strategy 2 — Silent audio oscillator:
 *   iOS will keep JS running for any page that has active audio output, even
 *   when the screen is locked. We run an 18 kHz oscillator at near-zero gain
 *   (0.001) — above adult hearing range, truly inaudible, but enough to keep
 *   the AudioContext active and iOS from suspending the page.
 */
function startKeepAlive() {
  // Strategy 1: Wake Lock
  if ('wakeLock' in navigator) {
    navigator.wakeLock.request('screen')
      .then(wl => {
        _wakeLock = wl;
        _wakeLock.addEventListener('release', () => { _wakeLock = null; });
      })
      .catch(() => {}); // permission denied or not supported — fall through to audio
  }

  // Strategy 2: Ultrasonic silent oscillator
  try {
    if (!_silentOsc) {
      const ctx  = getCtx();
      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 18000; // 18 kHz — above adult hearing threshold
      gain.gain.value = 0.001;     // near-zero gain — inaudible
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      _silentOsc = osc;
    }
  } catch (e) {}
}

/** Releases wake lock and stops the silent oscillator. */
function stopKeepAlive() {
  if (_wakeLock)  { try { _wakeLock.release();  } catch (e) {} _wakeLock  = null; }
  if (_silentOsc) { try { _silentOsc.stop();    } catch (e) {} _silentOsc = null; }
}

// Re-acquire wake lock whenever the page returns to the foreground.
// The lock is automatically released when the page hides; this handler
// picks it back up so the app keeps running after the user returns.
// `ss` is defined in timer.js (loaded after this file).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && typeof ss !== 'undefined' && ss && !ss.paused) {
    startKeepAlive();
  }
});

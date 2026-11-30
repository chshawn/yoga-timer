'use strict';

// ────────────────────────────────────────────────────────────
// SESSION STATE MACHINE
//
// A single setInterval clock (masterIv) ticks every 250 ms and drives all
// phase transitions. No async/await — all state changes are synchronous.
//
// Phase lifecycle:
//   ready    →  10-second get-ready countdown before the first asana
//   announce →  2-second lead-in while the voice plays the asana name
//   hold     →  counts down S.holdTime seconds (default 60s)
//   rest     →  counts down S.breakTime seconds (default 30s)
//   … repeat announce → hold → rest for each asana …
//   done     →  finishSession() is called, state machine stops
//
// Special rules:
//   • Bilateral asanas (bilateral:true) fire "Change sides" + bowl at midpoint.
//   • noBreakAfter:true skips the rest phase (Shoulderstand → Plow).
//   • Timing uses wall-clock Date.now() with accumulated pause offsets
//     (phasePausedMs, sessionPausedMs) for accuracy across backgrounding.
// ────────────────────────────────────────────────────────────

const CIRC = 2 * Math.PI * 82; // SVG ring circumference for r=82 ≈ 515.2

let ss       = null;  // session state object (null when idle)
let masterIv = null;  // the one setInterval driving everything

/** Total planned session duration in seconds (12 holds + 11 breaks). */
function calcTotal() {
  return 12 * S.holdTime + 11 * S.breakTime;
}

// ── Timing helpers ─────────────────────────────────────────

/**
 * Milliseconds truly elapsed in the current phase, excluding paused time.
 * Uses wall-clock deltas so it stays accurate if the page is backgrounded.
 */
function phaseElapsedMs() {
  if (!ss) return 0;
  const wall = Date.now() - ss.phaseStartMs;
  return Math.max(0, wall - ss.phasePausedMs);
}

/**
 * Milliseconds truly elapsed since the session started, excluding pauses.
 */
function sessionElapsedMs() {
  if (!ss) return 0;
  const wall = Date.now() - ss.sessionStartMs;
  return Math.max(0, wall - ss.sessionPausedMs);
}

// ── Enter a new phase ──────────────────────────────────────

/**
 * Transitions into a new phase for a given asana index.
 * Sets up the UI, plays audio cues, and resets phase timing.
 *
 * @param {'ready'|'announce'|'hold'|'rest'} phase
 * @param {number} asanaIdx  — 0-based index into ASANAS[]
 */
function enterPhase(phase, asanaIdx) {
  ss.phase         = phase;
  ss.asanaIdx      = asanaIdx;
  ss.phaseStartMs  = Date.now();
  ss.phasePausedMs = 0;
  ss.transitioning = false; // allow the next transition to fire

  const ring = document.getElementById('ring');

  if (phase === 'ready') {
    ss.phaseDurMs = 10000; // 10-second get-ready countdown

    const tag = document.getElementById('phase-tag');
    tag.textContent = 'GET READY';
    tag.setAttribute('class', 'phase-tag hold');
    document.getElementById('asana-num').textContent     = 'SESSION STARTING';
    document.getElementById('asana-english').textContent = 'Prepare yourself';
    document.getElementById('asana-skt').textContent     = 'First: ' + ASANAS[0].en;
    document.getElementById('ring-lbl').textContent      = 'Start';
    document.getElementById('announcing-tag').classList.add('hidden');
    ring.setAttribute('class', 'ring-fill hold');
    ring.style.strokeDashoffset = '0';
    document.getElementById('ring-count').textContent = '0:10';
    announce('Practice starting in 10 seconds. Your first asana will be ' + ASANAS[0].en + '. ' + ASANAS[0].pron + '.');

  } else if (phase === 'announce') {
    ss.phaseDurMs = 2000; // 2-second lead-in while voice plays
    dotUpdate(asanaIdx);
    setUI('hold', asanaIdx);
    document.getElementById('announcing-tag').classList.remove('hidden');
    ring.setAttribute('class', 'ring-fill hold');
    ring.style.strokeDashoffset = '0';
    document.getElementById('ring-count').textContent = fmtDur(S.holdTime);
    document.getElementById('ring-lbl').textContent   = 'Hold';
    playBowl();
    announce('Asana ' + (asanaIdx + 1) + '. ' + ASANAS[asanaIdx].en + '. ' + ASANAS[asanaIdx].pron + '.');

  } else if (phase === 'hold') {
    ss.phaseDurMs  = S.holdTime * 1000;
    ss.sideChanged = false; // reset bilateral mid-point flag for this asana
    document.getElementById('announcing-tag').classList.add('hidden');
    setUI('hold', asanaIdx);
    ring.setAttribute('class', 'ring-fill hold');
    ring.style.strokeDashoffset = '0';
    document.getElementById('ring-count').textContent = fmtDur(S.holdTime);
    document.getElementById('ring-lbl').textContent   = 'Hold';

  } else if (phase === 'rest') {
    ss.phaseDurMs = S.breakTime * 1000;
    ss.warned10   = false; // reset 10-second warning flag for this break
    setUI('rest', asanaIdx);
    ring.setAttribute('class', 'ring-fill rest');
    ring.style.strokeDashoffset = '0';
    document.getElementById('ring-count').textContent = fmtDur(S.breakTime);
    document.getElementById('ring-lbl').textContent   = 'Rest';

    // Announce next asana at the start of the break so the practitioner can prepare
    const nextIdx  = asanaIdx + 1;
    const nextName = nextIdx < 12 ? ASANAS[nextIdx].en + '. ' + ASANAS[nextIdx].pron : '';
    playBowl();
    announce('Rest. Next: ' + nextName + '.');
  }
}

// ── Master tick (runs every 250 ms) ───────────────────────

/**
 * The main timer loop, called by setInterval every 250 ms.
 * Updates the ring countdown, session progress bar, bilateral cue,
 * 10-second break warning, and fires phase transitions.
 */
function tick() {
  try {
    if (!ss || ss.paused) return;

    const elapsedMs    = phaseElapsedMs();
    const remainingMs  = Math.max(0, ss.phaseDurMs - elapsedMs);
    const remainingSec = Math.ceil(remainingMs / 1000);

    // Update ring countdown display for all timed phases
    if (ss.phase === 'hold' || ss.phase === 'rest' || ss.phase === 'ready') {
      const pct = remainingMs / ss.phaseDurMs;
      document.getElementById('ring').style.strokeDashoffset = String(CIRC * (1 - pct));
      document.getElementById('ring-count').textContent = fmtDur(remainingSec);
    }

    // Bilateral asana mid-point: bowl cue + "Change sides" at the halfway mark
    if (ss.phase === 'hold' && !ss.sideChanged && ASANAS[ss.asanaIdx].bilateral) {
      if (phaseElapsedMs() >= ss.phaseDurMs / 2) {
        ss.sideChanged = true;
        playBowl();
        announce('Change sides.');
      }
    }

    // 10-second warning near the end of each break — names the next asana
    if (ss.phase === 'rest' && !ss.warned10 && remainingSec <= 10 && remainingSec > 0) {
      ss.warned10 = true;
      const nextIdx = ss.asanaIdx + 1;
      if (nextIdx < 12) {
        announce('10 seconds. Prepare for ' + ASANAS[nextIdx].en + '.');
      }
    }

    // Update session progress bar
    const sessSec  = Math.floor(sessionElapsedMs() / 1000);
    const totalSec = calcTotal();
    const leftSec  = Math.max(0, totalSec - sessSec);
    document.getElementById('bar-elapsed').textContent = fmtDur(sessSec) + ' elapsed';
    document.getElementById('bar-left').textContent    = fmtDur(leftSec) + ' left';
    document.getElementById('prog-fill').style.width   = Math.min(100, (sessSec / totalSec) * 100) + '%';

    // Phase transition — guard with transitioning flag to prevent double-firing
    if (elapsedMs >= ss.phaseDurMs && !ss.transitioning) {
      ss.transitioning = true;
      transition();
    }
  } catch (e) {
    console.error('tick error:', e);
  }
}

// ── Phase transitions ──────────────────────────────────────

/**
 * Called when a phase's time has fully elapsed.
 * Determines the next phase based on current state and asana metadata.
 */
function transition() {
  const { phase, asanaIdx } = ss;

  if (phase === 'ready') {
    // 10-second countdown done → announce first asana
    enterPhase('announce', 0);

  } else if (phase === 'announce') {
    // Lead-in done → start hold
    enterPhase('hold', asanaIdx);

  } else if (phase === 'hold') {
    if (asanaIdx >= 11) {
      // All 12 asanas complete
      finishSession(false);
    } else if (ASANAS[asanaIdx].noBreakAfter) {
      // Flow directly to next asana with no rest (Shoulderstand → Plow)
      enterPhase('announce', asanaIdx + 1);
    } else {
      // Normal rest break before next asana
      enterPhase('rest', asanaIdx);
    }

  } else if (phase === 'rest') {
    // Rest done → announce next asana
    enterPhase('announce', asanaIdx + 1);
  }
}

// ── Public controls ────────────────────────────────────────

/**
 * Starts a new session.
 * Sets up state, starts audio + keep-alive, then begins the 10-second
 * get-ready countdown.
 *
 * IMPORTANT: setInterval is started BEFORE enterPhase so the tick loop
 * is guaranteed to run even if enterPhase encounters an edge case.
 */
function startSession() {
  getCtx(); // unlock AudioContext on the user gesture

  ss = {
    phase:          'ready',
    asanaIdx:       0,
    phaseStartMs:   Date.now(),
    phaseDurMs:     10000,
    phasePausedMs:  0,
    paused:         false,
    pauseStartMs:   null,
    sessionStartMs: Date.now(),
    sessionPausedMs: 0,
    transitioning:  false,
    warned10:       false,
    sideChanged:    false,
  };

  showState('active');
  buildDots();
  startDrone();
  startKeepAlive();

  masterIv = setInterval(tick, 250); // start BEFORE enterPhase
  enterPhase('ready', 0);
}

/**
 * Toggles pause/resume.
 * On pause: records the wall-clock pause start time, stops drone and TTS.
 * On resume: accumulates the paused duration into phase and session offsets.
 */
function togglePause() {
  if (!ss) return;

  if (ss.paused) {
    // Resume: credit the paused duration to both counters
    const pausedFor     = Date.now() - ss.pauseStartMs;
    ss.phasePausedMs   += pausedFor;
    ss.sessionPausedMs += pausedFor;
    ss.paused           = false;
    ss.pauseStartMs     = null;
    document.getElementById('pause-btn').textContent = 'Pause';
    startDrone();
  } else {
    // Pause
    ss.paused       = true;
    ss.pauseStartMs = Date.now();
    document.getElementById('pause-btn').textContent = 'Resume';
    stopDrone();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }
}

// Two-tap end session — replaces confirm() which is blocked in iOS PWA mode.
// First tap arms the button (3-second window); second tap within that window
// confirms and ends the session.
let _endArmTimer = null;

function confirmEnd() {
  const btn = document.getElementById('end-btn');
  if (_endArmTimer) {
    clearTimeout(_endArmTimer);
    _endArmTimer = null;
    finishSession(true);
  } else {
    btn.textContent   = 'Tap again to end';
    btn.style.background = '#c0392b';
    _endArmTimer = setTimeout(() => {
      _endArmTimer = null;
      btn.textContent      = 'End Session';
      btn.style.background = '';
    }, 3000);
  }
}

/**
 * Ends the session (naturally or early), saves the log entry, and shows
 * the completion screen.
 *
 * @param {boolean} early — true if ended by the user before all asanas done
 */
function finishSession(early) {
  clearInterval(masterIv);
  masterIv = null;
  stopDrone();
  stopKeepAlive();
  if ('speechSynthesis' in window) speechSynthesis.cancel();

  const asanasDone = early ? ss.asanaIdx + 1 : 12;
  const durSec     = Math.floor(sessionElapsedMs() / 1000);
  const startTime  = new Date(ss.sessionStartMs);

  logSession({ startTime, duration: durSec, asanasDone });

  document.getElementById('c-duration').textContent = fmtDur(durSec);
  document.getElementById('c-asanas').textContent   = asanasDone + ' / 12';
  document.getElementById('c-date').textContent     = fmtDate(startTime) + ' · ' + fmtTime(startTime);

  ss = null;
  showState('complete');

  if (!early) {
    playBowl();
    setTimeout(() => announce('Namaste. Practice complete. Well done.'), 800);
  }
}

/** Returns to the idle/home state from either active or complete state. */
function resetToIdle() {
  clearInterval(masterIv);
  masterIv = null;
  if (ss) { stopDrone(); ss = null; }
  stopKeepAlive();
  showState('idle');
}

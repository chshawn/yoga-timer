'use strict';

// ────────────────────────────────────────────────────────────
// APP — UI helpers, settings, session log, and initialisation
//
// This is the top-level module. It depends on all other modules
// (data.js, audio.js, speech.js, timer.js) being loaded first.
// ────────────────────────────────────────────────────────────

// ── Settings ───────────────────────────────────────────────

/** Load settings from localStorage into S, then refresh all UI. */
function loadSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem('ys_cfg') || '{}');
    S = { ...DEFAULTS, ...stored };
  } catch (e) {}
  syncSettingsUI();
  updateHeroCard();
}

/** Persist the current S object to localStorage and refresh the hero card. */
function saveSettings() {
  localStorage.setItem('ys_cfg', JSON.stringify(S));
  updateHeroCard();
}

/**
 * Set a single boolean setting key (called by toggle onChange handlers).
 * @param {string} key
 * @param {boolean} val
 */
function set(key, val) {
  S[key] = val;
  saveSettings();
}

/**
 * Adjust a numeric setting by delta, clamped to [min, max].
 * @param {'holdTime'|'breakTime'} key
 * @param {number} delta
 */
function adjust(key, delta) {
  const MINS = { holdTime: 15,  breakTime: 5   };
  const MAXS = { holdTime: 600, breakTime: 300 };
  S[key] = Math.max(MINS[key], Math.min(MAXS[key], S[key] + delta));
  saveSettings();
  syncSettingsUI();
}

/** Sync all settings UI controls to the current S values. */
function syncSettingsUI() {
  document.getElementById('sv-holdTime').textContent  = fmtSec(S.holdTime);
  document.getElementById('sv-breakTime').textContent = fmtSec(S.breakTime);
  document.getElementById('tog-sound').checked = S.soundOn;
  document.getElementById('tog-music').checked = S.musicOn;
  document.getElementById('tog-voice').checked = S.voiceOn;
}

/** Refresh the hero card on the Practice tab with current timing values. */
function updateHeroCard() {
  // 12 holds + 11 breaks (Shoulderstand→Plow has no break between them,
  // but the total formula is a simple approximation good enough for display)
  const total = 12 * S.holdTime + 11 * S.breakTime;
  document.getElementById('hero-total').textContent = fmtDur(total);
  document.getElementById('hero-hold').textContent  = fmtSec(S.holdTime);
  document.getElementById('hero-break').textContent = fmtSec(S.breakTime);
}

// ── UI state helpers ───────────────────────────────────────

/**
 * Show one of the three practice-tab states: 'idle', 'active', or 'complete'.
 * The others are hidden.
 * @param {'idle'|'active'|'complete'} s
 */
function showState(s) {
  document.getElementById('state-idle').classList.toggle('hidden',    s !== 'idle');
  document.getElementById('state-active').classList.toggle('hidden',  s !== 'active');
  document.getElementById('state-complete').classList.toggle('hidden', s !== 'complete');
}

/**
 * Update the phase tag, asana name, number, and Sanskrit name in the
 * active-session card.
 *
 * @param {'hold'|'rest'} phase
 * @param {number} idx  — 0-based asana index
 */
function setUI(phase, idx) {
  const isHold = phase === 'hold';
  const tag    = document.getElementById('phase-tag');
  tag.textContent = isHold ? 'HOLD' : 'REST';
  tag.className   = 'phase-tag ' + phase;
  document.getElementById('asana-num').textContent =
    isHold ? 'ASANA ' + (idx + 1) + ' OF 12' : 'BREAK · NEXT: ASANA ' + (idx + 2);
  document.getElementById('asana-english').textContent =
    isHold ? ASANAS[idx].en : 'Rest & Breathe';
  document.getElementById('asana-skt').textContent =
    isHold ? ASANAS[idx].sk : 'Savasana';
}

// ── Progress dots ──────────────────────────────────────────

/** Create the 12 progress dots for the active session view. */
function buildDots() {
  const row = document.getElementById('dots-row');
  row.innerHTML = '';
  for (let i = 0; i < 12; i++) {
    const d = document.createElement('div');
    d.className = 'dot' + (i === 0 ? ' current' : '');
    d.id = 'dot' + i;
    row.appendChild(d);
  }
}

/**
 * Update dot states: dots before i are 'done', dot i is 'current', rest are blank.
 * @param {number} i — current asana index (0-based)
 */
function dotUpdate(i) {
  for (let j = 0; j < 12; j++) {
    const d = document.getElementById('dot' + j);
    if (!d) continue;
    d.className = 'dot' + (j < i ? ' done' : j === i ? ' current' : '');
  }
}

// ── Tab navigation ─────────────────────────────────────────

/**
 * Switch to a named tab.
 * @param {'practice'|'asanas'|'settings'|'log'} name
 * @param {Element} el — the clicked tab element
 */
function switchTab(name, el) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.getElementById('tab-' + name).classList.add('active');
  el.classList.add('active');
}

// ── Session log ────────────────────────────────────────────

/**
 * Append a session entry to the localStorage log and re-render the log tab.
 * Keeps at most 60 entries (most recent first).
 *
 * @param {{ startTime: Date, duration: number, asanasDone: number }} entry
 */
function logSession({ startTime, duration, asanasDone }) {
  const log = readLog();
  log.unshift({
    ts:         startTime.toISOString(),
    duration,
    asanasDone,
    hold:       S.holdTime,
    brk:        S.breakTime,
  });
  localStorage.setItem('ys_log', JSON.stringify(log.slice(0, 60)));
  renderLog();
}

/** Read and parse the session log from localStorage. Returns [] on error. */
function readLog() {
  try { return JSON.parse(localStorage.getItem('ys_log') || '[]'); } catch (e) { return []; }
}

// Two-tap clear log (same pattern as confirmEnd in timer.js)
let _clearArmTimer = null;

function clearLog() {
  const btn = event.currentTarget;
  if (_clearArmTimer) {
    clearTimeout(_clearArmTimer);
    _clearArmTimer = null;
    localStorage.removeItem('ys_log');
    renderLog();
    btn.textContent      = 'Clear All';
    btn.style.background = '';
    btn.style.color      = '';
  } else {
    btn.textContent      = 'Confirm?';
    btn.style.background = '#c0392b';
    btn.style.color      = '#fff';
    _clearArmTimer = setTimeout(() => {
      _clearArmTimer       = null;
      btn.textContent      = 'Clear All';
      btn.style.background = '';
      btn.style.color      = '';
    }, 3000);
  }
}

/** Render the log list from localStorage into #log-list. */
function renderLog() {
  const log = readLog();
  const el  = document.getElementById('log-list');
  if (!log.length) {
    el.innerHTML = '<div class="empty">No sessions yet.<br>Complete a practice to see your history.</div>';
    return;
  }
  el.innerHTML = log.map(e => {
    const d = new Date(e.ts);
    return `<div class="log-item">
      <div>
        <div class="log-date">${fmtDate(d)}</div>
        <div class="log-meta">${fmtTime(d)} &nbsp;·&nbsp; ${e.asanasDone}/12 asanas</div>
      </div>
      <div class="log-dur">${fmtDur(e.duration)}</div>
    </div>`;
  }).join('');
}

// ── Asana list ─────────────────────────────────────────────

/** Render the full asana reference list into #asana-list. */
function renderAsanas() {
  document.getElementById('asana-list').innerHTML = ASANAS.map((a, i) => `
    <div class="asana-item">
      <div class="asana-badge">${i + 1}</div>
      <div>
        <div class="asana-info-name">${a.en}</div>
        <div class="asana-info-skt">${a.sk}</div>
        <div class="asana-info-desc">${a.desc}</div>
      </div>
    </div>`).join('');
}

// ── Initialisation ─────────────────────────────────────────
loadSettings();
renderAsanas();
renderLog();

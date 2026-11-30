'use strict';

// ────────────────────────────────────────────────────────────
// SPEECH (Text-to-Speech)
//
// Uses the Web Speech API (SpeechSynthesis) to announce asana names,
// phase transitions, and cues during a session.
//
// Key design decisions:
//   • Fire-and-forget — announce() never awaits completion. The timer runs
//     on its own setInterval clock; TTS is purely informational and must
//     never block phase transitions.
//   • Voice caching — getVoices() is expensive and async on iOS. We pick
//     the best available voice once and cache it in _cachedVoice.
//   • Priority tiers — we prefer natural-sounding female English voices
//     (Samantha Enhanced on iOS, Serena on macOS, etc.) over the robotic
//     system default.
//   • The cache is cleared on onvoiceschanged so a late-loading enhanced
//     voice (iOS downloads them on demand) will be picked up automatically.
// ────────────────────────────────────────────────────────────

let _cachedVoice = null;

/**
 * Returns the best available TTS voice from a 10-tier priority list.
 * Returns null if voices haven't loaded yet — the next announce() call
 * will retry automatically (no cache stored on failure).
 */
function pickVoice() {
  if (_cachedVoice) return _cachedVoice;

  const voices = speechSynthesis.getVoices();
  if (!voices.length) return null; // not loaded yet — will retry next call

  // Priority tiers: best-quality soothing female English voices first.
  //
  // iOS ships "Samantha (Enhanced)" when the voice is downloaded via
  // Settings → Accessibility → Spoken Content → Voices → English.
  // macOS has "Samantha" (standard quality).
  // Other pleasant options: Serena (en-GB premium), Karen (en-AU premium),
  // Moira (en-IE premium), Fiona (en-Scotland).
  const tiers = [
    v => v.lang.startsWith('en') && /enhanced|premium/i.test(v.name) && /samantha|serena|karen|moira|fiona/i.test(v.name),
    v => v.lang.startsWith('en') && /enhanced|premium/i.test(v.name),
    v => /samantha/i.test(v.name)  && v.lang.startsWith('en'),
    v => /serena/i.test(v.name)    && v.lang.startsWith('en'),
    v => /karen/i.test(v.name)     && v.lang.startsWith('en'),
    v => /moira/i.test(v.name)     && v.lang.startsWith('en'),
    v => /fiona/i.test(v.name)     && v.lang.startsWith('en'),
    v => /victoria|susan|allison|ava/i.test(v.name) && v.lang.startsWith('en'),
    v => v.lang === 'en-US' && v.localService,
    v => v.lang.startsWith('en'),
  ];

  for (const test of tiers) {
    const match = voices.find(test);
    if (match) { _cachedVoice = match; return match; }
  }
  return null;
}

/**
 * Speaks `text` immediately, cancelling any in-progress utterance.
 * Safe to call at any time — if speech is unavailable or voiceOn is off,
 * it silently returns. Never throws.
 *
 * @param {string} text — the string to speak
 */
function announce(text) {
  if (!S.voiceOn || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u    = new SpeechSynthesisUtterance(text);
    u.rate     = 0.80;  // calm, unhurried pace
    u.pitch    = 1.05;  // slightly warm/feminine tone
    u.volume   = 1.0;
    const v    = pickVoice();
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (e) {}
}

// Pre-warm the voice list as early as possible.
// onvoiceschanged fires when async voice loading completes; we clear the
// cache so the next announce() re-picks with the full (possibly richer) list.
if ('speechSynthesis' in window) {
  speechSynthesis.getVoices();
  speechSynthesis.onvoiceschanged = () => {
    _cachedVoice = null;
    speechSynthesis.getVoices();
  };
}

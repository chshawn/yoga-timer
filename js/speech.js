'use strict';

// ────────────────────────────────────────────────────────────
// SPEECH (voice announcements)
//
// Primary: pre-recorded neural-voice clips (audio/voice/<id>.mp3), one per
// entry in VOICE_LINES (data.js). They're decoded into the shared Web Audio
// context (audio.js) and played from there, so they sound the same on every
// device, work offline, and keep playing alongside the drone when the
// screen locks.
//
// Fallback: if a clip can't be loaded or decoded, the same text is spoken
// with the device's built-in Web Speech voice.
//
// Key design decisions:
//   • Fire-and-forget — say() never blocks. The timer runs on its own
//     setInterval clock; voice is purely informational and must never hold
//     up phase transitions.
//   • A newer say() call cuts off the previous clip, like the old
//     speechSynthesis.cancel() behaviour.
//   • Clips are preloaded at session start (inside the Begin tap, so the
//     AudioContext is allowed to run on iOS).
// ────────────────────────────────────────────────────────────

const VOICE_DIR = 'audio/voice/';

const _voiceBufs = {};   // clip id → Promise<AudioBuffer>
let   _voiceSrc  = null; // currently playing AudioBufferSourceNode
let   _voiceSeq  = 0;    // increments on every say(); stale loads are dropped

/** Fetches and decodes one clip (memoised; a failed load is retried next time). */
function loadVoiceClip(id) {
  if (!_voiceBufs[id]) {
    _voiceBufs[id] = fetch(VOICE_DIR + id + '.mp3')
      .then(r => {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
      })
      // Callback form of decodeAudioData for older Safari
      .then(bytes => new Promise((res, rej) => getCtx().decodeAudioData(bytes, res, rej)))
      .catch(e => {
        delete _voiceBufs[id];
        throw e;
      });
  }
  return _voiceBufs[id];
}

/** Starts loading every clip in the background. Call from a user gesture. */
function preloadVoice() {
  if (!S.voiceOn) return;
  Object.keys(VOICE_LINES).forEach(id => loadVoiceClip(id).catch(() => {}));
}

/** Stops whatever is currently being spoken (clip or fallback TTS). */
function stopVoice() {
  _voiceSeq++;
  if (_voiceSrc) {
    try { _voiceSrc.stop(); } catch (e) {}
    _voiceSrc = null;
  }
  if ('speechSynthesis' in window) {
    try { speechSynthesis.cancel(); } catch (e) {}
  }
}

/**
 * Speaks the line with the given clip id (a key of VOICE_LINES).
 * Silently does nothing if voice is turned off. Never throws.
 *
 * @param {string} id — e.g. 'asana-03', 'next-04', 'change-sides'
 */
function say(id) {
  if (!S.voiceOn || !(id in VOICE_LINES)) return;
  stopVoice();
  const seq = _voiceSeq;

  loadVoiceClip(id)
    .then(buf => {
      if (seq !== _voiceSeq) return; // a newer line has started since
      const ctx = getCtx();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.onended = () => { if (_voiceSrc === src) _voiceSrc = null; };
      src.start();
      _voiceSrc = src;
    })
    .catch(e => {
      if (seq !== _voiceSeq) return;
      console.warn('Voice clip "' + id + '" unavailable, using device voice:', e);
      speakText(VOICE_LINES[id]);
    });
}

// ── Fallback: device text-to-speech ───────────────────────

let _cachedVoice = null;

/**
 * Picks the most natural device voice available. Indian-English voices
 * come first because they pronounce the Sanskrit names best; then the
 * high-quality Premium/Enhanced voices iOS and macOS can download.
 * Returns null if voices haven't loaded yet (retried on the next call).
 */
function pickVoice() {
  if (_cachedVoice) return _cachedVoice;

  const voices = speechSynthesis.getVoices();
  if (!voices.length) return null;

  const en = v => v.lang.replace('_', '-').startsWith('en');
  const tiers = [
    v => /^en.IN/i.test(v.lang) && /premium|enhanced/i.test(v.name),
    v => en(v) && /premium|enhanced/i.test(v.name),
    v => /^en.IN/i.test(v.lang),
    v => en(v) && /samantha|serena|karen|moira|fiona|ava|zoe/i.test(v.name),
    v => v.lang === 'en-US' && v.localService,
    v => en(v),
  ];

  for (const test of tiers) {
    const match = voices.find(test);
    if (match) { _cachedVoice = match; return match; }
  }
  return null;
}

/** Speaks arbitrary text with the device voice (fallback only). */
function speakText(text) {
  if (!S.voiceOn || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u  = new SpeechSynthesisUtterance(text);
    u.rate   = 0.9;   // slightly unhurried; much slower sounds robotic
    u.pitch  = 1.0;   // altered pitch also makes voices sound synthetic
    u.volume = 1.0;
    const v  = pickVoice();
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (e) {}
}

// Pre-warm the device voice list; re-pick when late-loading voices arrive.
if ('speechSynthesis' in window) {
  speechSynthesis.getVoices();
  speechSynthesis.onvoiceschanged = () => {
    _cachedVoice = null;
    speechSynthesis.getVoices();
  };
}

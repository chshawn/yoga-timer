#!/usr/bin/env node
'use strict';

// ────────────────────────────────────────────────────────────
// VOICE CLIP GENERATOR
//
// Renders every line in VOICE_LINES (js/data.js) to audio/voice/<id>.mp3
// using Microsoft's neural voices via the open-source `edge-tts` tool.
//
// Setup (once):
//   python3 -m venv .venv && .venv/bin/pip install edge-tts
//
// Usage:
//   node tools/generate-voice.js            # only lines whose text/voice changed
//   node tools/generate-voice.js --all      # regenerate everything
//   node tools/generate-voice.js asana-03   # regenerate specific clip ids
//
// Env overrides: EDGE_TTS (path to the edge-tts binary), VOICE, RATE.
// audio/voice/lines.json records what each clip was made from, so changed
// lines are detected automatically. After regenerating, bump CACHE_NAME in
// sw.js so installed copies of the app download the new clips.
// ────────────────────────────────────────────────────────────

const fs   = require('fs');
const path = require('path');
const vm   = require('vm');
const { execFileSync } = require('child_process');

const ROOT    = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'audio', 'voice');
const RECORD  = path.join(OUT_DIR, 'lines.json');

const VOICE = process.env.VOICE || 'en-IN-NeerjaNeural'; // Indian-English female: natural Sanskrit
const RATE  = process.env.RATE  || '-8%';                // a touch slower, calm pace
const EDGE  = process.env.EDGE_TTS
  || [path.join(ROOT, '.venv', 'bin', 'edge-tts'), 'edge-tts'].find(p => p === 'edge-tts' || fs.existsSync(p));

// Load VOICE_LINES from data.js (plain globals, no modules)
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'data.js'), 'utf8') + '\n;this.VOICE_LINES = VOICE_LINES;', ctx);
const LINES = ctx.VOICE_LINES;

const args  = process.argv.slice(2);
const all   = args.includes('--all');
const only  = args.filter(a => !a.startsWith('--'));
const unknown = only.filter(id => !(id in LINES));
if (unknown.length) { console.error('Unknown clip ids: ' + unknown.join(', ')); process.exit(1); }

fs.mkdirSync(OUT_DIR, { recursive: true });
const record = fs.existsSync(RECORD) ? JSON.parse(fs.readFileSync(RECORD, 'utf8')) : {};

let made = 0;
for (const [id, text] of Object.entries(LINES)) {
  const file = path.join(OUT_DIR, id + '.mp3');
  const want = { text, voice: VOICE, rate: RATE };
  const prev = record[id];
  const stale = !fs.existsSync(file) || !prev ||
    prev.text !== text || prev.voice !== VOICE || prev.rate !== RATE;
  if (!(all || only.includes(id) || (only.length === 0 && stale))) continue;

  console.log(`${id.padEnd(13)} ${text}`);
  execFileSync(EDGE, ['--voice', VOICE, '--rate=' + RATE, '--text', text, '--write-media', file],
    { stdio: ['ignore', 'ignore', 'inherit'] });
  record[id] = want;
  made++;
}

// Drop clips that no longer have a line (e.g. a removed asana)
for (const id of Object.keys(record)) {
  if (!(id in LINES)) {
    fs.rmSync(path.join(OUT_DIR, id + '.mp3'), { force: true });
    delete record[id];
    console.log(`removed ${id}`);
  }
}

const sorted = Object.fromEntries(Object.keys(LINES).filter(id => record[id]).map(id => [id, record[id]]));
fs.writeFileSync(RECORD, JSON.stringify(sorted, null, 2) + '\n');
console.log(made ? `\nGenerated ${made} clip(s). Remember to bump CACHE_NAME in sw.js.` : 'All clips up to date.');

# Sivananda Yoga Timer

A Progressive Web App (PWA) for guided Sivananda yoga practice. Cycles through the 12 classic Sivananda asanas with Tibetan singing bowl cues, voice announcements, ambient tanpura drone, and local session logging.

## Features

- **12 Sivananda asanas** in the traditional sequence
- **Customisable timing** — hold time (15s–10min, step 15s) and break time (5s–5min, step 5s)
- **Tibetan singing bowl** cues at phase transitions (synthesised via Web Audio API)
- **Ambient tanpura drone** during practice
- **Voice announcements** (Sanskrit phonetic pronunciation, natural female voice)
- **10-second get-ready countdown** before the first asana
- **Next asana announced** at the start of each break
- **10-second warning** before each break ends
- **Bilateral asanas** (Half Spinal Twist, Triangle Pose) — bowl + "Change sides" at midpoint
- **Shoulderstand → Plow** flows without a break (`noBreakAfter`)
- **Screen keep-alive** — Wake Lock API + silent ultrasonic oscillator keeps iOS from sleeping
- **Session logging** — date, time, duration stored in localStorage (60-entry rolling window)
- **Two-tap confirmations** for End Session and Clear Log (iOS PWA `confirm()` workaround)

## Project Structure

```
sivananda-yoga-timer/
├── index.html          Main HTML — references all external files
├── manifest.json       PWA manifest (icons, theme colour, display mode)
├── sw.js               Service worker — offline caching (cache-first)
├── css/
│   └── styles.css      All app styles (CSS variables, layout, components)
├── js/
│   ├── data.js         ASANAS array, DEFAULTS, S settings object, format helpers
│   ├── audio.js        Web Audio API — bowl, tanpura drone, screen keep-alive
│   ├── speech.js       Web Speech API — voice selection, announce()
│   ├── timer.js        State machine — tick, phases, transitions, session controls
│   └── app.js          UI helpers, settings, session log, renderAsanas, init
└── icons/              App icons (create 192×192 and 512×512 PNG — see below)
```

> **Script load order matters.** Scripts are plain globals (no ES modules), loaded in dependency order: `data.js → audio.js → speech.js → timer.js → app.js`.

## Setup

### 1. Clone & open locally

```bash
git clone https://github.com/<your-username>/sivananda-yoga-timer.git
cd sivananda-yoga-timer
```

For local development, serve with any static file server (the service worker requires HTTPS or `localhost`):

```bash
# Python
python3 -m http.server 8080

# Node (npx)
npx serve .
```

Then open `http://localhost:8080` in Safari (or Chrome for development).

### 2. Add icons (optional but recommended)

Create `icons/icon-192.png` (192×192 px) and `icons/icon-512.png` (512×512 px).  
A simple teal square with a yoga emoji works fine. Update `manifest.json` if you change icon paths.

### 3. Deploy to GitHub Pages

GitHub Pages gives you free HTTPS hosting — required for Wake Lock API and service workers.

```bash
# 1. Push to GitHub
git add .
git commit -m "Initial commit"
git push origin main

# 2. Enable GitHub Pages
# GitHub → repo → Settings → Pages → Source: Deploy from branch → main / (root)

# 3. Your app is live at:
# https://<your-username>.github.io/sivananda-yoga-timer/
```

### 4. Add to iPhone home screen

1. Open the GitHub Pages URL in **Safari** on your iPhone
2. Tap the **Share** button (⎙)
3. Choose **"Add to Home Screen"**
4. The app appears on your home screen and runs in standalone mode

## Development with Claude Code

```bash
# Open the project folder in Claude Code
claude .
```

Claude Code can help you:
- Adjust asana sequence, timings, or descriptions in `js/data.js`
- Tune audio synthesis (bowl partials, drone strings) in `js/audio.js`
- Add new phases or modify the state machine in `js/timer.js`
- Extend the UI or add new settings in `js/app.js` and `css/styles.css`

When deploying updates, bump `CACHE_NAME` in `sw.js` (e.g. `yoga-timer-v2`) so users receive the new cached assets.

## Technical Notes

### iOS PWA constraints

- **`confirm()` dialogs** always return `false` in iOS standalone mode — replaced with two-tap pattern throughout.
- **AudioContext** must be created from a user gesture — `getCtx()` is called inside `startSession()`.
- **Screen keep-alive** uses two strategies in parallel:
  - Wake Lock API (`navigator.wakeLock.request('screen')`) — prevents screen dimming on iOS 16.4+.
  - Silent 18 kHz oscillator at 0.001 gain — iOS keeps JS running for pages with active audio output, even when the screen locks.

### State machine

The timer runs on a single `setInterval` at 250 ms (`masterIv`). No async/await — all phase transitions are synchronous. Timing uses `Date.now()` with accumulated pause offsets (`phasePausedMs`, `sessionPausedMs`) for accuracy across backgrounding.

### SVG ring

The countdown ring uses `setAttribute('class', ...)` (not `element.className =`) because SVG elements use `SVGAnimatedString`, which throws in Safari when assigned as a plain string.

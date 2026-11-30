/**
 * Service Worker — Sivananda Yoga Timer
 *
 * Caches all app assets on first install so the app works fully offline.
 * Uses a cache-first strategy for static assets.
 *
 * Cache name is versioned — bump CACHE_NAME when deploying updates to
 * force clients to download the new files.
 */

const CACHE_NAME = 'yoga-timer-v3';

// VOICE_LINES (the list of pre-recorded voice clips) lives in data.js
importScripts('./js/data.js');
const VOICE_CLIPS = Object.keys(VOICE_LINES).map(id => './audio/voice/' + id + '.mp3');

const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './css/styles.css',
  './js/data.js',
  './js/audio.js',
  './js/speech.js',
  './js/timer.js',
  './js/app.js',
  './manifest.json',
  ...VOICE_CLIPS,
];

// ── Install: pre-cache all static assets ──────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS_TO_CACHE))
  );
  // Take control immediately without waiting for existing tabs to close
  self.skipWaiting();
});

// ── Activate: delete old caches ───────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    )
  );
  // Take control of all open clients immediately
  self.clients.claim();
});

// ── Fetch: cache-first for all requests ───────────────────
self.addEventListener('fetch', event => {
  // Only handle same-origin GET requests
  if (event.request.method !== 'GET') return;
  // Local development: always hit the network so edits show up on reload
  if (self.location.hostname === 'localhost') return;

  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;

      // Not in cache — fetch from network and cache for next time
      return fetch(event.request).then(response => {
        if (!response || response.status !== 200 || response.type !== 'basic') {
          return response;
        }
        const responseClone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, responseClone));
        return response;
      });
    })
  );
});

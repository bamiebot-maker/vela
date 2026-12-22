// Minimal service worker so Vela is installable as a PWA on Android Chrome & iOS Safari
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Network-first pass-through so live Stellar Horizon/Soroban state is always fresh
});

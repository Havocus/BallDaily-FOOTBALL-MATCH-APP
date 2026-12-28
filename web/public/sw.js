/**
 * The browser only offers "install this app" when a service worker with a
 * fetch handler is registered. This one holds no cache on purpose: a live
 * score board that served yesterday's goals from disk would be worse than
 * one that simply says it is offline.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});

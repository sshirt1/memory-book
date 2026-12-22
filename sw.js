// Shows this book's own notifications (family dates). It keeps no copies of the page.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch { /* an empty one */ }
  e.waitUntil(self.registration.showNotification(d.title || 'A family date is coming up', { body: d.body || '', tag: d.tag, icon: './icon-192.png', badge: './icon-192.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const w = (await self.clients.matchAll({ type: 'window' })).find((c) => c.url.startsWith(self.registration.scope));
    if (w) { w.postMessage('calendar'); return w.focus(); }
    return self.clients.openWindow('./#open=calendar');
  })());
});

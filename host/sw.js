// Duff Gatherings host app: shows phone alerts. It doesn't cache pages, so the
// dashboard is always the latest version.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (ev) => ev.waitUntil(self.clients.claim()));

const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });

self.addEventListener('push', (ev) => {
  let m = {};
  try { m = ev.data.json(); } catch { /* show a generic alert below */ }
  ev.waitUntil(Promise.all([
    self.registration.showNotification(m.title || 'Duff Gatherings', {
      body: m.body || '', tag: m.tag, icon: 'icon-192.png', badge: 'badge-96.png',
      data: { url: m.url || self.registration.scope }
    }),
    windows().then((list) => list.forEach((c) => c.postMessage({ type: 'refresh' })))
  ]));
});

self.addEventListener('notificationclick', (ev) => {
  ev.notification.close();
  const url = ev.notification.data.url;
  ev.waitUntil(windows().then(async (list) => {
    const open = list.find((c) => c.url.startsWith(self.registration.scope));
    if (!open) return self.clients.openWindow(url);
    open.postMessage({ type: 'open', url });
    return open.focus();
  }));
});

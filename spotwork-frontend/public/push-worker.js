/* Shows notifications while SpotWork is closed. The API encrypts them for this browser alone. */
self.addEventListener('push', (event) => {
  const { title, body, link } = event.data.json();
  // Another about the same page takes the place of the last.
  event.waitUntil(self.registration.showNotification(title, { body, icon: '/icon.svg', tag: link, renotify: true, data: { link } }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.link, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const there = windows.find((w) => w.url === url);
      // Never sends an open window elsewhere: something may be half written in it.
      return there ? there.focus() : self.clients.openWindow(url);
    }),
  );
});

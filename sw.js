'use strict';
/* 连得上就用新的；连不上（或者 8 秒没回）就先用上一次存下的。存的都是这个网站自己的文件，数据那个是密文。 */
const BOX = 'tjg-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const key = u.origin + u.pathname;
  e.respondWith((async () => {
    const box = await caches.open(BOX);
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await fetch(key, { cache: 'no-store', signal: ctl.signal });
      clearTimeout(timer);
      if (res.ok) box.put(key, res.clone());
      return res;
    } catch (err) {
      clearTimeout(timer);
      const hit = await box.match(key);
      if (hit) return hit;
      throw err;
    }
  })());
});

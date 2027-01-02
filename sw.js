// 인터넷이 없어도 화면이 열리게 화면 파일만 담아 둠 (할 일 · 메모는 여기 담지 않음). 파일을 고치면 V 를 올릴 것
const V = 'ws-phone-3', F = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'privacy.html', 'manifest.webmanifest', 'icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !F.some(f => new URL(f, self.registration.scope).pathname === u.pathname)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(u.pathname, c)); } return r; }).catch(() => caches.match(u.pathname)));
});

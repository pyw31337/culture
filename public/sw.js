// 컬처플로우 서비스 워커 — /culture/ 스코프.
// next-pwa(Workbox 4)가 만든 sw.js 는 (1) importScripts 경로가 /culture/_next/precache… 로 잘못 나가 404,
// (2) 프리캐시 목록 7457건이 /culture/ 접두사 없이 루트 경로라 설치가 실패했다(2026-12-17).
// 그래서 Workbox 생성물 대신 다른 렛츠 서비스와 같은 단순 셸 캐시 워커를 직접 배포한다.
// 화면은 네트워크 우선(최신), 끊기면 저장본. 정적 자산은 캐시 우선 + 뒤에서 갱신.
const CACHE = 'lets-culture-shell-v1';
const PREFIX = 'lets-culture-';
const CORE = ['./', './manifest.json', './icon-192.png', './icon-512.png', './maskable-512.png', './apple-touch-icon.png', './og-1200x630.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.allSettled(CORE.map(u => c.add(u))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return r; })
        .catch(() => caches.match(req).then(r => r || caches.match('./')))
    );
    return;
  }

  if (/\.(?:css|js|mjs|png|jpe?g|svg|webp|woff2?)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(hit => {
        const net = fetch(req).then(r => {
          if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
          return r;
        });
        return hit || net;
      })
    );
  }
});

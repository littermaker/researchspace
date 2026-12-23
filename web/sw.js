const name = 'researchspace-v4',
  assets = [
    './',
    'index.html',
    'app.css',
    'app.js',
    'store.js',
    'lab.js',
    'icon192.png',
    'icon512.png',
    'scenery.svg',
    'manifest.webmanifest',
    ...[
      'lucide.min.js',
      'index.js',
      'papaparse.min.js',
      'exceljs.min.js',
      'echarts.min.js',
      'pdf.min.mjs',
      'pdf.worker.min.mjs',
    ].map((x) => 'vendor/' + x),
  ]
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(name)
      .then((c) => c.addAll(assets))
      .then(() => self.skipWaiting()),
  )
self.onactivate = (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((x) => x.startsWith('researchspace-') && x !== name).map((x) => caches.delete(x)),
        ),
      )
      .then(() => clients.claim()),
  )
self.onfetch = (e) => {
  let u = new URL(e.request.url)
  if (
    e.request.method === 'GET' &&
    u.origin === location.origin &&
    assets.some((x) => new URL(x, self.registration.scope).href === u.origin + u.pathname)
  )
    e.respondWith(
      caches
        .open(name)
        .then((c) => c.match(u.origin + u.pathname))
        .then((r) => r || fetch(e.request)),
    )
}

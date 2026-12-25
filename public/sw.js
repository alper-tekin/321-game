// Ana ekrana eklenen sürümün çevrimdışı açılışı (yalnız kurulu sürüm kaydeder: phone.js).
// Önce ağ, ağ yoksa ya da sunucu uyuyorsa telefondaki kopya. Oyun verisi (/api) ve canlı bağlantı hiç saklanmaz.

const CACHE = 'oyun-1';
const FILES = ['/', '/site.css', '/app.js', '/account.js', '/art.js', '/badges.js', '/letters.js', '/lineup.js', '/match.js', '/modes.js', '/normalize.js', '/phone.js',
  '/play.js', '/samples.js', '/search.js', '/shell.js', '/squad.js', '/stage.js', '/start.js', '/theme.js', '/ui.js', '/words.js', '/manifest.webmanifest', '/icons/icon-192.png',
  ...['barlow-latin-500', 'barlow-latin-600', 'barlow-latin-700', 'barlow-latin-ext-500', 'barlow-latin-ext-600', 'barlow-latin-ext-700',
    'barlow-condensed-latin-600', 'barlow-condensed-latin-700', 'barlow-condensed-latin-800', 'barlow-condensed-latin-ext-600', 'barlow-condensed-latin-ext-700', 'barlow-condensed-latin-ext-800'].map((f) => `/fonts/${f}-normal.woff2`)];
const WAIT = 3000;    // sunucudan bu sürede yanıt gelmezse kopya açılır
const offline = new Set(); // kopyadan açılan sayfalar: bütün dosyaları da kopyadan gelir, eski ve yeni sürüm karışmaz

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Barındırıcının "uyanıyor" sayfası gibi yabancı yanıtlar oyunun kendi dosyası sanılmasın (başlığı site.js koyar)
const ours = (res) => !!res && res.ok && res.headers.get('X-Oyun') === '321';
const copyOf = async (path) => (await caches.open(CACHE)).match(path);

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(url.pathname)) return;
  e.respondWith(e.request.mode === 'navigate' ? openPage(e) : openFile(e, url.pathname));
});

async function openPage(e) {
  let timer;
  const net = fetch(e.request).catch(() => null);
  const res = await Promise.race([net, new Promise((resolve) => { timer = setTimeout(resolve, WAIT); })]);
  clearTimeout(timer);
  if (ours(res)) {
    e.waitUntil(refresh().catch(() => {}));
    return res;
  }
  const copy = await copyOf('/');
  if (!copy) return (await net) ?? Response.error();
  offline.add(e.resultingClientId);
  return copy;
}

async function openFile(e, path) {
  if (offline.has(e.clientId)) { const copy = await copyOf(path); if (copy) return copy; }
  const res = await fetch(e.request).catch(() => null);
  return ours(res) ? res : (await copyOf(path)) ?? res ?? Response.error();
}

// Kopya bütün olarak yenilenir: dosyaların hepsi inmeden eskisine dokunulmaz
async function refresh() {
  const all = await Promise.all(FILES.map(async (path) => [path, await fetch(path)]));
  if (!all.every(([, res]) => ours(res))) return;
  const bodies = await Promise.all(all.map(async ([path, res]) => [path, new Response(await res.blob(), { headers: res.headers })]));
  const cache = await caches.open(CACHE);
  await Promise.all(bodies.map(([path, res]) => cache.put(path, res)));
}

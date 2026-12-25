// HTTP ve WebSocket sunucusu: sayfalar, oyun verisi uçları, hesap uçları ve oyun bağlantısı.
// server.js bunu gerçek veriyle kurar; testler küçük veriyle ve bellekte çalışan veritabanıyla kurar.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { GameServer } from './game.js';
import { SESSION_COOKIE, cookies, createApi, sameOrigin } from './api.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

// index.html'deki satır içi tema betiğinin özeti: güvenlik politikası yalnız bu satır içi betiğe izin verir
const INLINE = [...fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`).join(' ');

function securityHeaders(req) {
  const host = String(req.headers.host ?? '').replace(/[^A-Za-z0-9.:[\]-]/g, '');
  return {
    'Content-Security-Policy': [
      "default-src 'self'",
      `script-src 'self' ${INLINE}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      `connect-src 'self' ws://${host} wss://${host}`,
      "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'", "object-src 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'X-Oyun': '321', // çevrimdışı kopya (sw.js) yalnız bu başlığı taşıyan yanıtları saklar
  };
}

// accounts: hesap servisi, onu veren bir söz ya da işlev (connect.js) ya da null (hesaplar kapalı)
export function createSite({ data, accounts = null, log = console, graceMs } = {}) {
  const getAccounts = () => Promise.resolve(typeof accounts === 'function' ? accounts() : accounts).catch(() => null);

  // Takım seçimi için istemciye gönderilen liste. Seçim Wikidata kimliğiyle yapılır, veri yenilense de kaymaz.
  const clubsJson = JSON.stringify(data.clubs.map((c) => [c.id, c.name, c.country, c.aliases, data.kitOf?.(c.id) ?? null]));
  // Tahmin kutusundaki isim önerileri için oyuncu isimleri (popülerlik sırasıyla).
  // Liste TÜM oyuncu havuzudur; hangi isimlerin geçerli cevap olduğunu ele vermez.
  const playersJson = JSON.stringify([...new Set(data.players.map((p) => p.name))]);
  // Ülke modundaki ülke seçimi için ülkeler (oyuncu sayısına göre popülerlik sırasıyla)
  const countriesJson = JSON.stringify(data.countries.map((c) => [c.id, c.name, c.aliases ?? []]));
  const playersEtag = `"${crypto.createHash('sha1').update(playersJson).digest('hex').slice(0, 16)}"`;
  const playersGz = zlib.gzipSync(playersJson);

  const game = new GameServer(data, {
    graceMs,
    record: async (match) => {
      const service = await getAccounts();
      return service ? service.recordMatch(match) : null;
    },
  });
  const api = createApi({ getAccounts, log });

  const server = http.createServer(async (req, res) => {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { // "//" gibi bozuk bir adres sunucuyu düşürmesin
      res.writeHead(400);
      return res.end();
    }
    for (const [k, v] of Object.entries(securityHeaders(req))) res.setHeader(k, v);
    if (url.pathname === '/api/clubs') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
      return res.end(clubsJson);
    }
    if (url.pathname === '/api/players') {
      // ETag ile yeniden doğrulama (304) ve gzip ile ~4 kat küçük aktarım
      if (req.headers['if-none-match'] === playersEtag) {
        res.writeHead(304, { ETag: playersEtag });
        return res.end();
      }
      const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache', ETag: playersEtag, Vary: 'Accept-Encoding' };
      if (String(req.headers['accept-encoding'] || '').includes('gzip')) {
        res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' });
        return res.end(playersGz);
      }
      res.writeHead(200, headers);
      return res.end(playersJson);
    }
    if (url.pathname === '/api/countries') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
      return res.end(countriesJson);
    }
    if (url.pathname === '/api/matches') {
      // Giriş ekranındaki "Son maçlar" listesi (bellekte tutulur, sunucu yeniden başlarsa boşalır)
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
      return res.end(JSON.stringify(game.recentMatches));
    }
    if (url.pathname === '/healthz') {
      res.writeHead(200);
      return res.end('ok');
    }
    if (url.pathname.startsWith('/api/') && await api(req, res, url)) return;
    const file = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(PUBLIC)) {
      res.writeHead(403);
      return res.end();
    }
    fs.readFile(file, (err, body) => {
      if (err) {
        res.writeHead(404);
        return res.end('Bulunamadı');
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': url.pathname.startsWith('/fonts/') ? 'public, max-age=31536000' : 'no-cache' });
      res.end(body);
    });
  });

  // Oyun bağlantısında oturum çerezi varsa oyuncu hesabıyla tanınır (yalnız bu sitenin sayfasından açılan bağlantıda)
  async function identify(req) {
    const token = cookies(req)[SESSION_COOKIE];
    if (!token || !sameOrigin(req)) return null;
    const service = await getAccounts();
    const user = service && await service.userBySession(token);
    return user ? { ...user, ratings: await service.ratingsOf(user.id) } : null;
  }

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  wss.on('connection', (conn, req) => {
    conn.isAlive = true;
    conn.user = null;
    // Hesap sorgusu bitene kadar gelen mesajlar sırayla bekler
    let queue = identify(req).then((user) => { conn.user = user; }).catch((err) => log.error('Oturum okunamadı:', err.message));
    conn.on('pong', () => { conn.isAlive = true; });
    conn.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (msg && typeof msg.t === 'string') queue = queue.then(() => game.handle(conn, msg));
    });
    conn.on('close', () => { queue = queue.then(() => game.disconnected(conn)); });
  });

  // Kopan bağlantıları tespit et (telefon kilitlenmesi vb.)
  const ping = setInterval(() => {
    for (const conn of wss.clients) {
      if (!conn.isAlive) { conn.terminate(); continue; }
      conn.isAlive = false;
      conn.ping();
    }
  }, 20_000);
  ping.unref();

  return {
    server,
    game,
    close: () => new Promise((resolve) => { clearInterval(ping); for (const c of wss.clients) c.terminate(); wss.close(); server.close(() => resolve()); }),
  };
}

// Hesap uçları: /api/me, /api/register, /api/login, /api/logout, /api/account (DELETE), /api/profile/:ad, /api/leaderboard
// Oturum HttpOnly + SameSite=Lax çerezde tutulur; değiştiren istekler yalnız aynı siteden kabul edilir.

import { AccountError } from './accounts.js';

export const SESSION_COOKIE = 'sid';
const MAX_BODY = 4096;

export function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// İstek bu sitenin sayfasından mı geliyor (başka bir site kullanıcının çereziyle istek atamasın)
export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (origin) {
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
  }
  const site = req.headers['sec-fetch-site'];
  return !site || site === 'same-origin' || site === 'none';
}

// Render gibi bir vekil sunucunun arkasında gerçek adres başlıktadır
export function clientIp(req) {
  const h = req.headers;
  return String(h['cf-connecting-ip'] || h['true-client-ip'] || String(h['x-forwarded-for'] ?? '').split(',')[0] || req.socket.remoteAddress || '-').trim();
}

const isHttps = (req) => req.socket.encrypted || String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() === 'https';

function sessionCookie(req, token, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${isHttps(req) ? '; Secure' : ''}`;
}

function json(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (!String(req.headers['content-type'] ?? '').includes('application/json')) return reject(new AccountError(415, 'İstek JSON olmalı.'));
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new AccountError(413, 'İstek çok büyük.')); chunks.length = 0; return; } // kalanı boşa okunur, yanıt gider
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new AccountError(400, 'İstek okunamadı.')); }
    });
    req.on('error', reject);
  });
}

// getAccounts: hesap servisi (veritabanı açılırken bir söz, hesaplar kapalıysa null)
export function createApi({ getAccounts, log = console }) {
  async function me(req, accounts) {
    const token = cookies(req)[SESSION_COOKIE];
    return token ? accounts.userBySession(token) : null;
  }

  const routes = {
    'GET /api/me': async (req, res, accounts) => {
      const user = accounts ? await me(req, accounts) : null;
      json(res, 200, { accounts: !!accounts, user: user && { name: user.name, ratings: await accounts.ratingsOf(user.id) } });
    },
    'POST /api/register': async (req, res, accounts) => {
      const { username, password } = await readBody(req);
      const { user, token } = await accounts.register(username, password, clientIp(req));
      json(res, 201, { user: { name: user.name } }, { 'Set-Cookie': sessionCookie(req, token, accounts.sessionDays * 86_400) });
    },
    'POST /api/login': async (req, res, accounts) => {
      const { username, password } = await readBody(req);
      const { user, token } = await accounts.login(username, password, clientIp(req));
      json(res, 200, { user: { name: user.name } }, { 'Set-Cookie': sessionCookie(req, token, accounts.sessionDays * 86_400) });
    },
    'POST /api/logout': async (req, res, accounts) => {
      await accounts.logout(cookies(req)[SESSION_COOKIE]);
      json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    },
    'DELETE /api/account': async (req, res, accounts) => {
      const user = await me(req, accounts);
      if (!user) throw new AccountError(401, 'Önce giriş yap.');
      const { password } = await readBody(req);
      await accounts.deleteAccount(user.id, password, clientIp(req));
      json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    },
    'GET /api/leaderboard': async (req, res, accounts, url) => {
      json(res, 200, { mode: url.searchParams.get('mode') || 'all', rows: await accounts.leaderboard(url.searchParams.get('mode') || 'all') });
    },
  };

  // İstek bir hesap ucuna aitse işler ve true döner
  return async function handle(req, res, url) {
    const profile = url.pathname.startsWith('/api/profile/');
    const route = profile ? null : routes[`${req.method} ${url.pathname}`];
    if (!route && !profile) {
      if (Object.keys(routes).some((k) => k.endsWith(` ${url.pathname}`))) { json(res, 405, { error: 'Bu yöntem desteklenmiyor.' }); return true; }
      return false;
    }
    try {
      const accounts = await getAccounts();
      if (req.method !== 'GET' && !sameOrigin(req)) throw new AccountError(403, 'Bu istek kabul edilmedi.');
      if (!accounts && !(route === routes['GET /api/me'])) throw new AccountError(503, 'Hesaplar şu an kapalı.');
      if (profile) {
        if (req.method !== 'GET') throw new AccountError(405, 'Bu yöntem desteklenmiyor.');
        let name;
        try { name = decodeURIComponent(url.pathname.slice('/api/profile/'.length)); } catch { throw new AccountError(400, 'Geçersiz ad.'); }
        const p = await accounts.profile(name);
        if (!p) throw new AccountError(404, 'Böyle bir oyuncu yok.');
        json(res, 200, p);
      } else {
        await route(req, res, accounts, url);
      }
    } catch (err) {
      const status = err instanceof AccountError || err.status ? err.status : 500;
      if (status >= 500 && !(err instanceof AccountError) && !err.status) log.error('Hesap isteği başarısız:', err.message);
      json(res, status, { error: status === 500 ? 'Sunucu hatası, biraz sonra tekrar dene.' : err.message },
        err.retryAfter ? { 'Retry-After': String(err.retryAfter) } : {});
    }
    return true;
  };
}

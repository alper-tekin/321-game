import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createSite } from '../site.js';
import { openDatabase } from '../db.js';
import { createAccounts } from '../accounts.js';

// Sunucu uçtan uca: hesap uçları, çerez, güvenlik başlıkları, oyun bağlantısında oturum ve maç kaydı

const data = {
  builtAt: 'test',
  clubs: [{ id: 'gala', name: 'Galatasaray', country: 'Türkiye', aliases: [] }],
  countries: [{ id: 'tr', name: 'Türkiye', pop: 10 }],
  players: [{ name: 'Test Oyuncu', clubs: [0], countries: ['tr'] }],
  clubIndexOf: () => 0, countryName: () => 'Türkiye', clubCountryPlayers: () => [], commonPlayers: () => [],
  clubName: () => 'Galatasaray', clubCard: () => ({ name: 'Galatasaray', country: 'Türkiye', kit: null }), lookup: () => -1, match: () => -1,
};

let site, base, db, host;
before(async () => {
  db = await openDatabase('pglite:memory');
  site = createSite({ data, accounts: createAccounts(db, { cost: { N: 1024, r: 8, p: 1 } }), log: { error() {} } });
  await new Promise((resolve) => site.server.listen(0, '127.0.0.1', resolve));
  host = `127.0.0.1:${site.server.address().port}`;
  base = `http://${host}`;
});
after(async () => { await site.close(); await db.close(); });

const call = (path, { method = 'GET', body, cookie, origin = base, type = 'application/json' } = {}) => fetch(base + path, {
  method,
  headers: { ...(body !== undefined ? { 'Content-Type': type } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}) },
  body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
});
test('aynı oyuncu ikinci bağlantıdan dönünce ilki 4001 ile kapanır, lobideki misafir odada kalır', async () => {
  const host = socket(), guest = socket(), again = socket();
  await Promise.all([host.open, guest.open, again.open]);
  host.send({ t: 'create', name: 'Ev' });
  const { code } = await host.next((m) => m.t === 'joined');
  guest.send({ t: 'join', code, name: 'Konuk' });
  const { token } = await guest.next((m) => m.t === 'joined');
  const closed = new Promise((resolve) => guest.ws.on('close', resolve));
  again.send({ t: 'rejoin', code, token });
  assert.equal((await again.next((m) => m.t === 'joined')).code, code);
  assert.equal(await closed, 4001);
  assert.equal((await again.next((m) => m.t === 'state')).state.players.length, 2);
  host.ws.close();
  again.ws.close();
});

// Telefona kurulan sürüm (manifest, çevrimdışı kopya) ve Android uygulamasının beklediği dosyalar
test('kurulabilir sürüm: manifest, ikonlar ve çevrimdışı dosyalar sunuluyor', async () => {
  const manifest = await fetch(`${base}/manifest.webmanifest`);
  assert.match(manifest.headers.get('content-type'), /application\/manifest\+json/);
  const { icons, display } = await manifest.json();
  assert.equal(display, 'standalone');
  assert.ok(icons.some((i) => i.purpose === 'maskable'));
  for (const { src, sizes } of icons) {
    const png = Buffer.from(await (await fetch(base + src)).arrayBuffer());
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
  const sw = await (await fetch(`${base}/sw.js`)).text();
  const files = Function(`${/const FILES = [\s\S]*?;\n/.exec(sw.replaceAll('\r\n', '\n'))[0]} return FILES;`)();
  assert.ok(files.length > 30);
  for (const f of files) {
    const res = await fetch(base + f);
    assert.equal(res.status, 200, f);
    assert.equal(res.headers.get('x-oyun'), '321', f);
  }
  // Sayfanın yüklediği her betik çevrimdışı listede olmalı: biri eksik kalırsa uygulama çevrimdışı açılmaz
  const seen = new Set(['/app.js']);
  for (const f of seen) for (const [, dep] of (await (await fetch(base + f)).text()).matchAll(/from '\.\/([\w-]+\.js)'/g)) seen.add(`/${dep}`);
  for (const f of seen) assert.ok(files.includes(f), f);
  assert.ok(Number.isInteger((await (await fetch(`${base}/app.json`)).json()).minApp));
  assert.equal((await fetch(`${base}/gizlilik.html`)).status, 200);
});

const sidOf = (res) => /sid=([^;]*)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
const PASS = 'uzun-bir-sifre-42';

function socket(cookie, origin = base) {
  const ws = new WebSocket(`ws://${host}/ws`, { headers: { ...(cookie ? { Cookie: cookie } : {}), Origin: origin } });
  const inbox = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw);
    inbox.push(msg);
    for (const w of [...waiters]) if (w.test(msg)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(msg); }
  });
  return {
    ws,
    open: new Promise((resolve) => ws.on('open', resolve)),
    send: (m) => ws.send(JSON.stringify(m)),
    next: (test) => new Promise((resolve) => { const hit = inbox.find(test); if (hit) resolve(hit); else waiters.push({ test, resolve }); }),
    state: () => inbox.filter((m) => m.t === 'state').at(-1)?.state,
  };
}

test('sayfa güvenlik başlıklarıyla gelir: satır içi tek betik özetle izinli, çerçeveye konamaz', async () => {
  const res = await call('/');
  assert.equal(res.status, 200);
  const csp = res.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self' 'sha256-[A-Za-z0-9+/=]+'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, new RegExp(`connect-src 'self' ws://${host.replace(/\./g, '\\.')} wss://`));
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('kayıt, çerez, oturum, giriş ve çıkış', async () => {
  assert.deepEqual(await (await call('/api/me')).json(), { accounts: true, user: null });
  const reg = await call('/api/register', { method: 'POST', body: { username: 'Deniz', password: PASS } });
  assert.equal(reg.status, 201);
  const cookie = reg.headers.get('set-cookie');
  assert.match(cookie, /^sid=[\w-]{40,}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000$/, 'http üzerinde Secure eklenmez');
  const me = await (await call('/api/me', { cookie: `sid=${sidOf(reg)}` })).json();
  assert.equal(me.user.name, 'Deniz');
  assert.equal((await call('/api/register', { method: 'POST', body: { username: 'deniz', password: PASS } })).status, 409);
  const wrong = await call('/api/login', { method: 'POST', body: { username: 'Deniz', password: 'yanlis-sifre-0' } });
  assert.equal(wrong.status, 401);
  assert.equal((await wrong.json()).error, 'Kullanıcı adı ya da şifre yanlış.');
  const login = await call('/api/login', { method: 'POST', body: { username: 'DENIZ', password: PASS } });
  assert.equal(login.status, 200);
  const out = await call('/api/logout', { method: 'POST', body: {}, cookie: `sid=${sidOf(login)}` });
  assert.match(out.headers.get('set-cookie'), /^sid=; .*Max-Age=0/);
  assert.equal((await (await call('/api/me', { cookie: `sid=${sidOf(login)}` })).json()).user, null);
});

test('başka siteden gelen, JSON olmayan ya da büyük istek reddedilir', async () => {
  assert.equal((await call('/api/login', { method: 'POST', body: { username: 'x', password: 'y' }, origin: 'https://kotu.example' })).status, 403);
  assert.equal((await call('/api/login', { method: 'POST', body: 'username=x', type: 'application/x-www-form-urlencoded' })).status, 415);
  assert.equal((await call('/api/login', { method: 'POST', body: { username: 'x'.repeat(5000), password: 'y' } })).status, 413);
  assert.equal((await call('/api/login', { method: 'POST', body: '{bozuk' })).status, 400);
  assert.equal((await call('/api/login')).status, 405);
  assert.equal((await call('/api/leaderboard?mode=boyle-oyun-yok')).status, 400);
  assert.equal((await call('/api/profile/kimse-yok')).status, 404);
  assert.equal((await call('/api/profile/%E0%A4%A')).status, 400);
});

test('oyun bağlantısı çerezle hesabı tanır; başka siteden açılan bağlantıda çerez kullanılmaz', async () => {
  const reg = await call('/api/register', { method: 'POST', body: { username: 'Ece', password: PASS } });
  const cookie = `sid=${sidOf(reg)}`;
  const a = socket(cookie);
  await a.open;
  a.send({ t: 'create', name: 'yazdigim-ad' });
  await a.next((m) => m.t === 'joined');
  const s = await a.next((m) => m.t === 'state');
  assert.equal(s.state.players[0].name, 'Ece');
  assert.equal(s.state.players[0].account, true);
  assert.equal(s.state.players[0].elo, 1000);
  a.ws.close();

  const evil = socket(cookie, 'https://kotu.example');
  await evil.open;
  evil.send({ t: 'create', name: 'Misafir' });
  const e = await evil.next((m) => m.t === 'state');
  assert.equal(e.state.players[0].name, 'Misafir');
  assert.equal(e.state.players[0].account, false);
  evil.ws.close();
});

test('iki hesap arasındaki maç biter, Elo kaydedilir, odaya ve profile yansır; sıralamada görünür', async () => {
  const one = await call('/api/register', { method: 'POST', body: { username: 'Kaan', password: PASS } });
  const two = await call('/api/register', { method: 'POST', body: { username: 'Lale', password: PASS } });
  const a = socket(`sid=${sidOf(one)}`), b = socket(`sid=${sidOf(two)}`);
  await Promise.all([a.open, b.open]);
  a.send({ t: 'create', name: 'x' });
  const { code } = await a.next((m) => m.t === 'joined');
  b.send({ t: 'join', code, name: 'y' });
  await b.next((m) => m.t === 'joined');
  await a.next((m) => m.t === 'state' && m.state.players.length === 2);
  assert.equal(a.state().rated, true);
  a.send({ t: 'start', mode: 'classic', target: 3 });
  await a.next((m) => m.t === 'state' && m.state.phase !== 'lobby'); // Klasik takım seçimiyle başlar
  const room = site.game.rooms.get(code);
  room.clearTimer();
  for (let i = 0; i < 3; i++) room.endRound(room.players[1], 'correct'); // Lale 3-0 kazanır
  const done = await b.next((m) => m.t === 'state' && m.state.outcome && !m.state.outcome.pending);
  const mine = done.state.outcome[done.state.you];
  assert.deepEqual([mine.rated, mine.delta, mine.rating], [true, 16, 1016]);
  assert.ok(mine.badges.some((x) => x.id === 'dereceli'));
  const profile = await (await call('/api/profile/lale')).json();
  assert.equal(profile.all.rating, 1016);
  assert.equal(profile.history[0].opponent.name, 'Kaan');
  assert.deepEqual(profile.history[0].score, [3, 0]);
  const board = await (await call('/api/leaderboard?mode=classic')).json();
  assert.deepEqual(board.rows.slice(0, 2).map((r) => [r.name, r.rating]), [['Lale', 1016], ['Kaan', 984]]);
  a.ws.close();
  b.ws.close();
});

test('hesap silme şifre ister, çerezi siler; hesaplar kapalı sitede oyun hesapsız çalışır', async () => {
  const reg = await call('/api/register', { method: 'POST', body: { username: 'Mert', password: PASS } });
  const cookie = `sid=${sidOf(reg)}`;
  assert.equal((await call('/api/account', { method: 'DELETE', body: { password: 'yanlis-sifre-1' }, cookie })).status, 401);
  const del = await call('/api/account', { method: 'DELETE', body: { password: PASS }, cookie });
  assert.equal(del.status, 200);
  assert.match(del.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await call('/api/profile/Mert')).status, 404);
  assert.equal((await call('/api/account', { method: 'DELETE', body: { password: PASS }, cookie })).status, 401);

  const plain = createSite({ data, accounts: null });
  await new Promise((resolve) => plain.server.listen(0, '127.0.0.1', resolve));
  const at = `http://127.0.0.1:${plain.server.address().port}`;
  try {
    assert.deepEqual(await (await fetch(`${at}/api/me`)).json(), { accounts: false, user: null });
    const res = await fetch(`${at}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: at }, body: '{}' });
    assert.equal(res.status, 503);
    assert.equal((await fetch(`${at}/healthz`)).status, 200);
  } finally {
    await plain.close();
  }
});

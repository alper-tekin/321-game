import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { GameServer, GRACE_MS } from '../game.js';

// Hesaplı oyuncu, kaçan / kopan oyuncu ve maç kaydı kuralları

function conn(user = null) {
  return { readyState: 1, sent: [], room: null, player: null, user, send(raw) { this.sent.push(JSON.parse(raw)); }, close() {} };
}

const data = {
  clubs: [{ id: 'gala', name: 'Galatasaray', country: 'Türkiye' }, { id: 'fb', name: 'Fenerbahçe', country: 'Türkiye' }],
  countries: [{ id: 'tr', name: 'Türkiye', pop: 10 }],
  players: [{ name: 'Test Oyuncu', clubs: [0], countries: ['tr'] }],
  clubIndexOf: (id) => (id === 'gala' ? 0 : id === 'fb' ? 1 : -1),
  countryName: () => 'Türkiye',
  clubCountryPlayers: () => [],
  commonPlayers: () => [],
  clubName: (i) => data.clubs[i]?.name,
  clubCard: (i) => ({ name: data.clubs[i].name, country: 'Türkiye', logo: null }),
  lookup: () => -1,
  match: () => -1,
};

const lastState = (c) => c.sent.filter((m) => m.t === 'state').pop().state;
const flush = () => new Promise((resolve) => setImmediate(resolve));
const ALPER = { id: 7, name: 'Alper', ratings: { all: 1040, classic: 1010 } };
const BORA = { id: 9, name: 'Bora', ratings: {} };

function setup(t, { a = ALPER, b = BORA, record } = {}) {
  try { mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 }); } catch {} // aynı testte ikinci oda
  t.after(() => mock.timers.reset());
  const calls = [];
  const game = new GameServer(data, {
    record: record ?? (async (m) => {
      calls.push(m);
      const out = {};
      for (const p of m.players) if (p.userId) out[p.userId] = { rated: true, rating: p.won ? 1056 : 984, delta: p.won ? 16 : -16, modeRating: 1000, modeDelta: 0, badges: [] };
      return out;
    }),
  });
  const ca = conn(a), cb = conn(b);
  game.handle(ca, { t: 'create', name: 'yazilan-ad' });
  const { code } = ca.sent.find((m) => m.t === 'joined');
  game.handle(cb, { t: 'join', code, name: 'baska-ad' });
  return { game, a: ca, b: cb, room: game.rooms.get(code), calls, code, tick: (ms) => mock.timers.tick(ms) };
}

const start = ({ game, a }) => game.handle(a, { t: 'start', mode: 'classic', target: 3 });

test('hesaplı oyuncu odaya hesabın adıyla girer, Elo görünür, iki hesap varsa maç dereceli', (t) => {
  const s = setup(t);
  const state = lastState(s.b);
  assert.deepEqual(state.players.map((p) => p.name), ['Alper', 'Bora'], 'yazılan ad değil, hesap adı');
  assert.deepEqual(state.players.map((p) => p.account), [true, true]);
  assert.deepEqual(state.players.map((p) => p.elo), [1010, 1000], 'oyunun kendi puanı; yoksa 1000');
  assert.equal(state.rated, true);
});

test('misafirle ya da bilgisayarla oynanan maç dereceli değil; aynı hesap aynı odaya iki kez giremez', (t) => {
  const s = setup(t, { b: null });
  assert.equal(lastState(s.a).rated, false);
  assert.deepEqual(lastState(s.a).players.map((p) => p.account), [true, false]);
  const twin = conn(ALPER);
  s.game.handle(twin, { t: 'join', code: s.code, name: 'x' });
  assert.equal(twin.sent.at(-1).msg, 'Oda dolu.');
  const solo = conn(ALPER), copy = conn(ALPER);
  s.game.handle(solo, { t: 'create', name: 'x' });
  s.game.handle(copy, { t: 'join', code: solo.room.code, name: 'x' });
  assert.equal(copy.sent.at(-1).msg, 'Bu hesap zaten bu odada.');
  const bot = conn(ALPER);
  s.game.handle(bot, { t: 'create', name: 'x', bot: true });
  assert.equal(lastState(bot).rated, false);
});

test('normal biten maç bir kez kaydedilir; Elo sonucu gelince oyunculara gösterilir', async (t) => {
  const s = setup(t);
  start(s);
  s.room.clearTimer();
  for (let i = 0; i < 3; i++) s.room.endRound(s.room.players[0], 'correct');
  assert.equal(s.room.phase, 'over');
  assert.deepEqual(lastState(s.a).outcome, { pending: true });
  await flush();
  assert.equal(s.calls.length, 1);
  const m = s.calls[0];
  assert.equal(m.reason, 'normal');
  assert.equal(m.mode, 'classic');
  assert.deepEqual(m.players.map((p) => [p.kind, p.userId, p.score, p.won]), [['account', 7, 3, true], ['account', 9, 0, false]]);
  const out = lastState(s.b).outcome;
  assert.equal(out[s.a.player.id].delta, 16);
  assert.equal(out[s.b.player.id].delta, -16);
  assert.equal(lastState(s.b).players[0].elo, 1000, 'yeni puan odaya yansır');
  assert.equal(s.game.recentMatches.length, 1);
  s.room.endRound(s.room.players[0], 'correct');
  await flush();
  assert.equal(s.calls.length, 1, 'aynı maç ikinci kez kaydedilmez');
});

test('maç sürerken çıkan kaybeder; rakip hükmen kazanır ve maç kaydedilir', async (t) => {
  const s = setup(t);
  start(s);
  s.tick(3_000);
  const leaver = s.a.player.id;
  s.game.handle(s.a, { t: 'leave' });
  const state = lastState(s.b);
  assert.equal(state.phase, 'over');
  assert.deepEqual(state.result.forfeit, { by: leaver, name: 'Alper', how: 'left' });
  await flush();
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].reason, 'forfeit');
  assert.deepEqual(s.calls[0].players.map((p) => p.won), [false, true]);
  assert.equal(s.game.recentMatches.length, 0, 'hükmen biten maç "Son maçlar"a girmez');
});

test('kopan oyuncu 60 saniye içinde dönerse maç sürer', (t) => {
  const s = setup(t);
  start(s);
  s.tick(3_000);
  const token = s.a.sent.find((m) => m.t === 'joined').token;
  s.game.disconnected(s.a);
  const p = lastState(s.b).players.find((x) => x.name === 'Alper');
  assert.equal(p.online, false);
  assert.equal(p.graceUntil, Date.now() + GRACE_MS, 'rakip dönme süresini görür');
  s.tick(GRACE_MS - 1_000);
  const back = conn(ALPER);
  s.game.handle(back, { t: 'rejoin', code: s.code, token });
  assert.equal(lastState(back).players[0].graceUntil, null);
  s.tick(5_000);
  assert.notEqual(s.room.phase, 'over');
  assert.equal(s.calls.length, 0);
});

test('kopan oyuncu süresinde dönmezse kaybeder; ikisi de koparsa maç sonuçsuz kapanır', async (t) => {
  const s = setup(t);
  start(s);
  s.tick(3_000);
  s.game.disconnected(s.b);
  s.tick(GRACE_MS);
  assert.equal(s.room.phase, 'over');
  assert.equal(lastState(s.a).result.forfeit.how, 'disconnect');
  assert.equal(lastState(s.a).result.winner, s.a.player.id);
  await flush();
  assert.equal(s.calls[0].reason, 'forfeit');

  const u = setup(t);
  start(u);
  u.tick(3_000);
  u.game.disconnected(u.a);
  u.game.disconnected(u.b);
  u.tick(GRACE_MS);
  assert.equal(u.room.phase, 'lobby');
  await flush();
  assert.equal(u.calls.length, 0, 'sonuçsuz maç kaydedilmez');
});

test('rakibi kopmuşken çıkan cezalandırılmaz; bilgisayara karşı çıkış hükmen sayılmaz', async (t) => {
  const s = setup(t);
  start(s);
  s.tick(3_000);
  s.game.disconnected(s.b);
  s.game.handle(s.a, { t: 'leave' });
  await flush();
  assert.equal(s.calls.length, 0);
  assert.equal(s.room.phase, 'lobby');
  s.tick(GRACE_MS * 2); // kalan dönme sayacı bir şey bozmamalı

  const human = conn(ALPER);
  s.game.handle(human, { t: 'create', name: 'x', bot: true });
  s.game.handle(human, { t: 'start', mode: 'classic' });
  s.game.disconnected(human);
  assert.equal(human.room.players[0].graceUntil, null, 'bilgisayar beklemez, süre tutulmaz');
});

test('kayıt hata verirse oyun sürer, sonuç "kaydedilemedi" olarak işaretlenir', async (t) => {
  const errors = mock.method(console, 'error', () => {});
  t.after(() => errors.mock.restore());
  const s = setup(t, { record: async () => { throw new Error('veritabanı yok'); } });
  start(s);
  s.room.clearTimer();
  for (let i = 0; i < 3; i++) s.room.endRound(s.room.players[1], 'correct');
  await flush();
  assert.deepEqual(lastState(s.a).outcome, { error: true });
  assert.equal(errors.mock.callCount(), 1);
  s.game.handle(s.a, { t: 'start' }); // rövanş
  assert.notEqual(s.room.phase, 'over');
});

test('İlk 11: on bir ismin hepsini bulan oyuncunun başarısı maç kaydına geçer', async (t) => {
  const s = setup(t);
  s.game.handle(s.a, { t: 'start', mode: 'lineup', target: 1 });
  s.tick(3_000);
  for (const p of s.room.play.team.players) {
    s.game.handle(s.b, { t: 'guess', text: p.name });
    s.tick(700);
  }
  assert.equal(s.room.phase, 'over');
  await flush();
  const bora = s.calls[0].players.find((p) => p.userId === 9);
  assert.deepEqual(bora.feats, ['lineup11']);
  assert.equal(bora.won, true);
});

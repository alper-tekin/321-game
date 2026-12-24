import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../db.js';
import { AccountError, createAccounts, hashPassword, nameKey, verifyPassword } from '../accounts.js';
import { expectedScore, pairFactor, winnerGain } from '../elo.js';

// Testte şifre hash'i hafif tutulur; gerçek ayar accounts.js'teki PASSWORD_COST
const cost = { N: 1024, r: 8, p: 1 };
let db, accounts, now = Date.parse('2026-12-24T12:00:00Z');
const clock = () => now;

before(async () => {
  db = await openDatabase('pglite:memory');
  accounts = createAccounts(db, { cost, clock, limits: { register: 10_000 } }); // kayıt sınırı ayrı testte
});
after(() => db.close());

const rejects = (promise, status) => assert.rejects(promise, (err) => err instanceof AccountError && err.status === status);
let n = 0;
const fresh = (prefix = 'oyuncu') => `${prefix}${++n}`;
const PASS = 'futbol-bilgisi-9';

// İki hesap arasında biten bir maç (a kazanır)
const play = (a, b, { mode = 'classic', reason = 'normal', aScore = 3, bScore = 1 } = {}) => accounts.recordMatch({
  mode, reason, target: 3,
  players: [
    { kind: 'account', userId: a.id, name: a.name, score: aScore, won: true },
    { kind: 'account', userId: b.id, name: b.name, score: bScore, won: false },
  ],
});

test('elo: eşit puanda 16, beklenen skor ve aynı ikilinin maçında yarılanma', () => {
  assert.equal(expectedScore(1000, 1000), 0.5);
  assert.equal(winnerGain(1000, 1000), 16);
  assert.ok(winnerGain(900, 1100) > winnerGain(1100, 900), 'zayıf oyuncunun galibiyeti daha çok puan getirir');
  assert.deepEqual([0, 1, 2, 3].map(pairFactor), [1, 0.5, 0.25, 0.125]);
});

test('şifre: tuzlu scrypt, düz metin saklanmaz, yanlış şifre tutmaz', async () => {
  const h1 = await hashPassword('aynı-şifre-123', cost);
  const h2 = await hashPassword('aynı-şifre-123', cost);
  assert.match(h1, /^scrypt\$1024\$8\$1\$/);
  assert.notEqual(h1, h2, 'her hash kendi tuzunu taşır');
  assert.ok(!h1.includes('aynı-şifre-123'));
  assert.equal(await verifyPassword('aynı-şifre-123', h1), true);
  assert.equal(await verifyPassword('aynı-şifre-124', h1), false);
});

test('kayıt: kurallar, büyük-küçük harf ve Türkçe harf farkı aynı ad sayılır', async () => {
  await rejects(accounts.register('ab', PASS), 400);
  await rejects(accounts.register('boşluk var', PASS), 400);
  await rejects(accounts.register('Bilgisayar', PASS), 400);
  await rejects(accounts.register('kisaşifre', '1234567'), 400);
  await rejects(accounts.register('kolayşifre', '12345678'), 400);
  const { user, token } = await accounts.register('Çağrı', PASS);
  assert.equal(user.name, 'Çağrı');
  assert.ok(token.length >= 40);
  await rejects(accounts.register('cagri', PASS), 409);
  await rejects(accounts.register('ÇAĞRI', PASS), 409);
  assert.equal(nameKey('Ali_Veli'), nameKey('ali.veli'));
  const [row] = await db.query('select pass_hash from users where id = $1', [user.id]);
  assert.match(row.pass_hash, /^scrypt\$/);
});

test('giriş ve oturum: doğru şifre yeni oturum açar, çıkış oturumu kapatır', async () => {
  const name = fresh();
  const { token: first } = await accounts.register(name, PASS);
  assert.equal((await accounts.userBySession(first)).name, name);
  await rejects(accounts.login(name, 'yanlis-sifre-1'), 401);
  await rejects(accounts.login('boyle-biri-yok', PASS), 401);
  const { user, token } = await accounts.login(name.toUpperCase(), PASS);
  assert.equal(user.name, name);
  assert.notEqual(token, first);
  await accounts.logout(token);
  assert.equal(await accounts.userBySession(token), null);
  assert.equal((await accounts.userBySession(first)).name, name, 'başka oturum etkilenmez');
  assert.equal(await accounts.userBySession('sahte'), null);
  const [stored] = await db.query('select token_hash from sessions limit 1');
  assert.ok(!(await db.query('select 1 from sessions where token_hash = $1', [first])).length, 'oturum anahtarı düz saklanmaz');
  assert.match(stored.token_hash, /^[0-9a-f]{64}$/);
});

test('oturum süresi dolunca geçersiz olur', async () => {
  const { token } = await accounts.register(fresh(), PASS);
  now += 31 * 86_400_000;
  try {
    assert.equal(await accounts.userBySession(token), null);
  } finally {
    now -= 31 * 86_400_000;
  }
});

test('giriş denemesi sınırı: 5 yanlıştan sonra doğru şifre de 15 dakika beklenir', async () => {
  const name = fresh();
  await accounts.register(name, PASS);
  for (let i = 0; i < 5; i++) await rejects(accounts.login(name, 'yanlis-sifre-' + i, '10.0.0.1'), 401);
  await rejects(accounts.login(name, PASS, '10.0.0.1'), 429);
  const ok = await accounts.login(name, PASS, '10.0.0.2'); // başka adres bu sayaçtan etkilenmez
  assert.equal(ok.user.name, name);
  now += 15 * 60_000 + 1;
  assert.equal((await accounts.login(name, PASS, '10.0.0.1')).user.name, name);
});

test('aynı adresten kısa sürede çok hesap açılamaz', async () => {
  const local = createAccounts(db, { cost, clock, limits: { register: 2 } });
  await local.register(fresh('seri'), PASS, '10.9.9.9');
  await local.register(fresh('seri'), PASS, '10.9.9.9');
  await rejects(local.register(fresh('seri'), PASS, '10.9.9.9'), 429);
  assert.ok((await local.register(fresh('seri'), PASS, '10.9.9.8')).user);
});

test('elo: sıfır toplam, aynı ikilinin 24 saat içindeki maçlarında kazanç yarılanır', async () => {
  const { user: a } = await accounts.register(fresh('elo'), PASS);
  const { user: b } = await accounts.register(fresh('elo'), PASS);
  const first = await play(a, b);
  assert.equal(first[a.id].delta, 16);
  assert.equal(first[b.id].delta, -16);
  assert.equal(first[a.id].modeDelta, 16);
  assert.equal(first[a.id].rating, 1016);
  assert.equal(first[b.id].rating, 984);
  const second = await play(a, b);
  assert.equal(second[a.id].delta, Math.round(32 * 0.5 * (1 - expectedScore(1016, 984))));
  assert.equal(second[b.id].delta, -second[a.id].delta);
  const third = await play(a, b);
  assert.ok(Math.abs(third[a.id].delta) < Math.abs(second[a.id].delta));
  // 24 saat geçince tam değere döner
  await db.query('update matches set played_at = played_at - interval \'25 hours\' where p1_user = $1', [a.id]);
  const later = await play(b, a);
  assert.ok(later[b.id].delta > 16, 'zayıf düşen oyuncu tam katsayıyla kazanır');
  const [sa] = await db.query("select rating, rated, rated_won, played, won from stats where user_id = $1 and mode = 'all'", [a.id]);
  const [sb] = await db.query("select rating from stats where user_id = $1 and mode = 'all'", [b.id]);
  assert.equal(sa.rating + sb.rating, 2000, 'toplam puan korunur');
  assert.deepEqual([sa.rated, sa.rated_won, sa.played, sa.won], [4, 3, 4, 3]);
});

test('elo yalnız iki hesaplı maçta değişir; bilgisayar ve misafir maçları geçmişe girer', async () => {
  const { user: a } = await accounts.register(fresh('tek'), PASS);
  const vsBot = await accounts.recordMatch({ mode: 'grid', level: 'hard', target: 2, players: [
    { kind: 'account', userId: a.id, name: a.name, score: 2, won: true },
    { kind: 'bot', name: 'Bilgisayar', score: 0, won: false },
  ] });
  assert.equal(vsBot[a.id].rated, false);
  assert.equal(vsBot[a.id].delta, 0);
  assert.equal(vsBot[a.id].rating, 1000);
  assert.deepEqual(vsBot[a.id].badges.map((b) => b.id).sort(), ['ilk-galibiyet', 'ilk-mac', 'makine']);
  const vsGuest = await accounts.recordMatch({ mode: 'grid', target: 2, players: [
    { kind: 'guest', name: 'Misafir Mert', score: 2, won: true },
    { kind: 'account', userId: a.id, name: a.name, score: 1, won: false },
  ] });
  assert.equal(vsGuest[a.id].rated, false);
  assert.equal(await accounts.recordMatch({ mode: 'grid', players: [
    { kind: 'guest', name: 'x', score: 2, won: true }, { kind: 'guest', name: 'y', score: 0, won: false },
  ] }), null, 'hesapsız maç kaydedilmez');
  const p = await accounts.profile(a.name);
  assert.equal(p.modes.grid.played, 2);
  assert.equal(p.modes.grid.won, 1);
  assert.equal(p.all.rated, 0);
  assert.equal(p.rank, null);
  assert.equal(p.history[0].opponent.name, 'Misafir Mert');
  assert.equal(p.history[0].won, false);
  assert.deepEqual(p.history[1].score, [2, 0]);
  assert.equal(p.history[1].opponent.kind, 'bot');
});

test('rozetler: seri, gol yemeden ve tam kadro; kazanılan rozet tekrar verilmez', async () => {
  const { user: a } = await accounts.register(fresh('rozet'), PASS);
  const bot = { kind: 'bot', name: 'Bilgisayar', won: false };
  const win = (extra = {}) => accounts.recordMatch({ mode: 'lineup', level: 'easy', target: 3, players: [
    { kind: 'account', userId: a.id, name: a.name, score: 3, won: true, ...extra }, { ...bot, score: 1 },
  ] });
  await win();
  await win();
  const third = await win({ feats: ['lineup11'] });
  assert.deepEqual(third[a.id].badges.map((b) => b.id).sort(), ['seri-3', 'tam-kadro']);
  const clean = await accounts.recordMatch({ mode: 'classic', target: 3, players: [
    { kind: 'account', userId: a.id, name: a.name, score: 3, won: true }, { ...bot, score: 0 },
  ] });
  assert.deepEqual(clean[a.id].badges.map((b) => b.id), ['gol-yemeden']);
  const fifth = await win({ feats: ['lineup11'] });
  assert.deepEqual(fifth[a.id].badges.map((b) => b.id), ['seri-5'], 'beşinci galibiyet yalnız yeni seriyi getirir');
  const sixth = await win({ feats: ['lineup11'] });
  assert.deepEqual(sixth[a.id].badges, [], 'aynı rozet ikinci kez verilmez');
  const p = await accounts.profile(a.name);
  assert.ok(p.badges.every((b) => b.name && b.desc && b.at));
  assert.equal(p.bestStreak, 6);
});

test('sıralama: genel ve oyun bazında, yalnız dereceli maçı olanlar; profil sırası', async () => {
  const names = [fresh('sira'), fresh('sira'), fresh('sira')];
  const [x, y, z] = await Promise.all(names.map((nm) => accounts.register(nm, PASS).then((r) => r.user)));
  await play(x, y, { mode: 'chain' });
  await play(x, z, { mode: 'career' });
  const all = await accounts.leaderboard('all');
  const ix = all.findIndex((r) => r.name === x.name);
  assert.ok(ix >= 0 && all.findIndex((r) => r.name === y.name) > ix);
  const chain = await accounts.leaderboard('chain');
  assert.deepEqual(chain.filter((r) => names.includes(r.name)).map((r) => r.name), [x.name, y.name]);
  assert.ok(!chain.some((r) => r.name === z.name), 'o oyunda dereceli maçı olmayan listede yok');
  await rejects(accounts.leaderboard('yok-boyle-oyun'), 400);
  const px = await accounts.profile(x.name);
  assert.equal(px.rank, ix + 1);
  assert.equal(px.modes.chain.rating, 1016);
  assert.equal(px.history[0].mode, 'career');
  assert.equal(px.history[0].modeDelta, 16, 'kariyerdeki ilk maç: oyun puanı eşitten başlar');
  assert.equal(px.history[0].delta, 15, 'genel puan ilk maçtan sonra 1016 olduğu için kazanç biraz düşer');
  const py = await accounts.profile(y.name);
  assert.equal(py.history[0].delta, -16, 'y yalnız x ile oynadı');
  assert.equal(py.history[0].opponent.name, x.name);
});

test('hesap silme: şifre ister, her şey silinir, rakibin geçmişinde ad gizlenir', async () => {
  const { user: a, token } = await accounts.register(fresh('sil'), PASS);
  const { user: b } = await accounts.register(fresh('kal'), PASS);
  await play(a, b, { reason: 'forfeit' });
  await rejects(accounts.deleteAccount(a.id, 'yanlis-sifre-x'), 401);
  await accounts.deleteAccount(a.id, PASS);
  assert.equal(await accounts.userBySession(token), null);
  assert.equal(await accounts.profile(a.name), null);
  for (const table of ['users', 'sessions', 'stats', 'badges']) {
    const col = table === 'users' ? 'id' : 'user_id';
    assert.equal((await db.query(`select 1 from ${table} where ${col} = $1`, [a.id])).length, 0, `${table} temizlenmeli`);
  }
  const pb = await accounts.profile(b.name);
  assert.equal(pb.history[0].opponent.name, 'Silinmiş hesap');
  assert.equal(pb.history[0].reason, 'forfeit');
  assert.equal((await db.query('select 1 from matches where p1_name = $1 or p2_name = $1', [a.name])).length, 0, 'silinen ad hiçbir maçta kalmaz');
  assert.equal((await accounts.register(a.name, PASS)).user.name, a.name, 'silinen ad yeniden alınabilir');
});

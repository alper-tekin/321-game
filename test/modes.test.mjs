// Yeni modların kuralları, gerçek veriyle. Zaman sahte saatle ilerletilir, testler beklemez.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadData } from '../data.js';
import { GameServer } from '../game.js';
import { MODES } from '../modes/index.js';
import { createPuzzles } from '../puzzles.js';
import { cleanWord, scoreWord } from '../public/words.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = loadData(path.join(ROOT, 'data', 'football.json'));
const puzzles = createPuzzles(data);

const conn = () => ({ readyState: 1, sent: [], room: null, player: null, send(raw) { this.sent.push(JSON.parse(raw)); }, close() {} });
const lastState = (c) => c.sent.filter((m) => m.t === 'state').pop().state;
const lastError = (c) => c.sent.filter((m) => m.t === 'error').pop()?.msg;
const club = (name) => data.lookupClub(name);
const player = (name) => data.lookup(name);

function setup(t, mode, { bot = false, level, target } = {}) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  t.after(() => mock.timers.reset());
  const game = new GameServer(data);
  const a = conn(), b = conn();
  game.handle(a, { t: 'create', name: 'Alper', bot });
  const { code } = a.sent.find((m) => m.t === 'joined');
  if (!bot) game.handle(b, { t: 'join', code, name: 'Bora' });
  game.handle(a, { t: 'start', mode, target, level });
  return { game, a, b, room: game.rooms.get(code), tick: (ms) => mock.timers.tick(ms) };
}

test('kariyer: kulüpler sırayla açılır, gizli bilgi sızmaz, doğru isim puan verir', (t) => {
  const { game, a, b, room, tick } = setup(t, 'career');
  assert.equal(lastState(a).phase, 'countdown');
  assert.ok(lastState(a).career.clubs.every((c) => c === null), 'geri sayımda kulüp görünmemeli');
  tick(3_000);
  const name = data.players[room.play.player].name;
  let s = lastState(a);
  assert.equal(s.phase, 'guess');
  assert.equal(s.career.clubs.filter(Boolean).length, 2);
  assert.ok(!JSON.stringify(s).includes(name), 'aranan oyuncu istemciye gitmemeli');
  tick(5_000);
  assert.equal(lastState(a).career.clubs.filter(Boolean).length, 3);
  // Yanlış cevap kısa süre kilitler
  const wrong = name === 'Lionel Messi' ? 'Diego Maradona' : 'Lionel Messi';
  game.handle(a, { t: 'guess', text: 'Xqzwk Jjqx' });
  assert.equal(a.player.lockUntil, 0, 'yazım hatası kilitlememeli');
  tick(700);
  game.handle(a, { t: 'guess', text: wrong });
  assert.equal(lastState(a).guesses.at(-1).ok, false);
  tick(1_000);
  game.handle(a, { t: 'guess', text: name });
  assert.equal(lastState(a).phase, 'guess', 'kilit süresince cevap işlenmemeli');
  game.handle(b, { t: 'guess', text: name });
  s = lastState(a);
  assert.equal(s.phase, 'result');
  assert.equal(s.result.winner, b.player.id);
  assert.equal(s.result.reveal.name, name);
  assert.ok(s.career.clubs.every(Boolean), 'sonuçta bütün kulüpler açık olmalı');
});

test('kariyer: kimse bilemezse ülke ipucundan sonra süre dolar', (t) => {
  const { a, room, tick } = setup(t, 'career');
  tick(3_000);
  tick((room.play.clubs.length - 1) * 5_000);
  assert.ok(lastState(a).career.country, 'en sonda ülke açılmalı');
  tick(12_000);
  assert.equal(lastState(a).result.reason, 'timeout');
});

test('ortak takım: ortak kulüp kabul, ortak olmayan nedeniyle reddedilir', (t) => {
  const { game, a, b, room, tick } = setup(t, 'common');
  tick(3_000);
  Object.assign(room.play, { pair: [player('Wesley Sneijder'), player('Mauro Icardi')], clubs: [club('Inter'), club('Galatasaray')] });
  game.handle(a, { t: 'guess', text: 'Real Madrid' });
  assert.match(lastState(a).guesses.at(-1).note, /Icardi.*Real Madrid/);
  game.handle(b, { t: 'guess', text: 'galatasaray' });
  const s = lastState(b);
  assert.equal(s.result.winner, b.player.id);
  assert.equal(s.result.reveal.clubs.length, 2);
});

test('zincir: ortak kulüp yanar, sıra geçer, takılan kaybeder', (t) => {
  const { game, a, b, room, tick } = setup(t, 'chain');
  tick(3_000);
  room.play.links[0].player = player('Wesley Sneijder');
  room.play.used = new Set([player('Wesley Sneijder')]);
  assert.equal(room.play.turn, a.player.id);
  game.handle(b, { t: 'say', text: "Samuel Eto'o" });
  assert.equal(room.play.links.length, 1, 'sırası olmayan oynayamaz');
  game.handle(a, { t: 'say', text: 'Lionel Messi' });
  assert.match(lastState(a).chain.note, /aynı kulüpte oynamadı/);
  assert.equal(lastState(b).chain.note, null, 'uyarı yalnızca yazana görünür');
  tick(700);
  game.handle(a, { t: 'say', text: "Samuel Eto'o" });
  let s = lastState(b);
  assert.equal(s.chain.name, "Samuel Eto'o");
  assert.equal(s.chain.turn, b.player.id);
  assert.equal(s.chain.clubs.filter((c) => !c.open).length, 1, 'bağı kuran kulüp yanmalı');
  game.handle(b, { t: 'say', text: 'Wesley Sneijder' });
  assert.match(lastState(b).chain.note, /zaten söylendi|ortak kulüp yandı/);
  tick(20_000);
  s = lastState(a);
  assert.equal(s.result.reason, 'stuck');
  assert.equal(s.result.winner, a.player.id);
  assert.ok(s.result.reveal.options.length > 0, 'söylenebilecek isimler gösterilmeli');
});

function rigBoard(room) {
  const heads = (names) => names.map((n) => ({ kind: 'club', i: club(n) }));
  const rows = heads(['Galatasaray', 'Inter', 'Chelsea']);
  const cols = [...heads(['Real Madrid', 'Juventus']), { kind: 'country', id: 'Q155' }];
  const answers = rows.flatMap((r) => cols.map((c) => (c.kind === 'club' ? data.commonPlayers(r.i, c.i) : data.clubCountryPlayers(r.i, c.id))));
  Object.assign(room.play, { rows, cols, answers });
  return answers.map((list) => list.map((i) => data.players[i].name));
}

test('xox: doğru cevap kutuyu alır, yanlış sırayı geçirir, üçleyen kazanır', (t) => {
  const { game, a, b, room, tick } = setup(t, 'grid', { target: 1 });
  tick(3_000);
  const names = rigBoard(room);
  const used = new Set();
  const play = (c, cell) => { const n = names[cell].find((x) => !used.has(x)); used.add(n); game.handle(c, { t: 'mark', cell, text: n }); tick(700); };
  play(a, 0);
  assert.equal(room.play.cells[0].by, a.player.id);
  game.handle(b, { t: 'mark', cell: 0, text: names[0][1] });
  assert.equal(lastError(b), 'Boş bir kutu seç.');
  game.handle(b, { t: 'mark', cell: 3, text: 'Xqzwk Jjqx' });
  assert.match(lastError(b), /bulunamadı/);
  assert.equal(room.play.turn, b.player.id, 'yazım hatası sırayı yakmaz');
  tick(700);
  game.handle(b, { t: 'mark', cell: 3, text: 'Lionel Messi' });
  assert.match(lastState(a).grid.last.note, /şuna uymuyor: .*Inter.*, Real Madrid/);
  assert.equal(room.play.turn, a.player.id, 'yanlış cevap sırayı geçirir');
  tick(700);
  play(a, 1);
  tick(30_000); // b süreyi doldurur
  assert.equal(room.play.turn, a.player.id);
  play(a, 2);
  const s = lastState(a);
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.grid.line, [0, 1, 2]);
  assert.equal(s.result.winner, a.player.id);
  assert.equal(s.result.reveal.cells.filter(Boolean).length, 6, 'boş kutulara örnek cevap verilmeli');
});

test('xox: üst üste altı boş sırada tahta kilitlenmez, hatalar eşitse berabere', (t) => {
  const { game, a, room, tick } = setup(t, 'grid', { target: 3 });
  tick(3_000);
  const names = rigBoard(room);
  game.handle(a, { t: 'mark', cell: 4, text: names[4][0] });
  for (let i = 0; i < 6; i++) tick(30_000);
  const s = lastState(a);
  assert.equal(s.result.reason, 'stalemate');
  assert.equal(s.result.winner, null, 'ilk başlayanın fazla kutusu üstünlük sayılmaz');
});

test('xox: üçleyen çıkmadan tahta dolarsa daha az hata yapan kazanır', (t) => {
  const { game, a, b, room, tick } = setup(t, 'grid', { target: 3 });
  // Kimsenin üçleyemediği dizilim: a 5, b 4 kutu. İlk turda a başlar (hatasız), ikincide b başlayıp bir sıra boş geçer.
  const fill = (errorBy) => {
    tick(3_000);
    const names = rigBoard(room);
    const used = new Set();
    const cells = { [a.player.id]: [0, 1, 5, 6, 7], [b.player.id]: [2, 3, 4, 8] };
    let wasted = false;
    while (room.phase === 'grid') {
      const c = [a, b].find((x) => x.player.id === room.play.turn);
      if (c.player.id === errorBy && !wasted) { wasted = true; tick(30_000); continue; }
      const cell = cells[c.player.id].shift();
      const name = names[cell].find((x) => !used.has(x));
      used.add(name);
      game.handle(c, { t: 'mark', cell, text: name });
      tick(700);
    }
    const s = lastState(a);
    assert.equal(s.result.reason, 'full');
    game.handle(a, { t: 'next' }); game.handle(b, { t: 'next' });
    return s.result.winner;
  };
  assert.equal(fill(null), null, 'hatasız oyunda berabere');
  assert.equal(fill(b.player.id), a.player.id);
});

test('bilmece: renkler Wordle kuralına uyar, rakibin harfleri gizlidir, ilk çözen alır', (t) => {
  assert.equal(scoreWord('sneijder', 'sneijder'), 'gggggggg');
  assert.equal(scoreWord('allee', 'apple'), 'gyxxg', 'tekrarlanan harf hedefteki sayısı kadar boyanır');
  assert.equal(cleanWord('Beşiktaş'), 'besiktas');
  const { game, a, b, room, tick } = setup(t, 'wordlePlayer');
  tick(3_000);
  Object.assign(room.play, { word: 'drogba', name: 'Didier Drogba' });
  game.handle(a, { t: 'word', word: 'icardi' });
  assert.equal(lastState(a).wordle.mine[0].word, 'icardi');
  assert.deepEqual(lastState(b).wordle.theirs[0], { marks: scoreWord('icardi', 'drogba'), word: null });
  game.handle(a, { t: 'word', word: 'xqzwkj' });
  assert.match(lastError(a), /futbolcu bulunamadı/);
  game.handle(a, { t: 'word', word: 'messi' });
  assert.match(lastError(a), /6 harfli/);
  assert.equal(lastState(a).wordle.mine.length, 1, 'geçersiz kelime hak yakmaz');
  tick(30_000);
  assert.equal(lastState(b).wordle.hints.length, 1);
  assert.ok(!JSON.stringify(lastState(b)).toLowerCase().includes('drogba'));
  game.handle(b, { t: 'word', word: 'Drogba' });
  const s = lastState(a);
  assert.equal(s.result.winner, b.player.id);
  assert.equal(s.wordle.theirs[0].word, 'drogba', 'sonuçta rakibin kelimeleri açılır');
});

test('bilmece: bir tarafın hakkı bitince öbürünün süresi kısalır, kimse bulamazsa puan yok', (t) => {
  const { game, a, room, tick } = setup(t, 'wordlePlayer');
  tick(3_000);
  Object.assign(room.play, { word: 'drogba', name: 'Didier Drogba' });
  for (const word of ['icardi', 'gullit', 'hazard', 'forlan', 'keegan', 'baggio', 'persie']) game.handle(a, { t: 'word', word });
  let s = lastState(a);
  assert.equal(s.wordle.mine.length, 6, 'yedinci hak yok');
  assert.equal(s.deadline - s.now, 45_000);
  tick(45_000);
  s = lastState(a);
  assert.equal(s.result.reason, 'timeout');
  assert.equal(s.result.winner, null);
  assert.equal(s.result.reveal.word, 'drogba');
});

test('soru üretici: her soru kendi kuralını sağlar', () => {
  // Aynı "sorulanlar" kümesiyle havuzun tamamı tekrarsız gezilir
  const sizes = puzzles.sizes();
  const asked = new Set();
  for (let i = 0; i < sizes.career; i++) {
    const c = puzzles.career(asked);
    assert.ok(c.clubs.length >= 3 && c.clubs.every((k) => data.players[c.player].clubs.includes(k)));
    const all = data.players[c.player].clubs;
    assert.equal(data.match(data.players[c.player].name, [c.player]), c.player, 'kendi adıyla bilinebilmeli');
    assert.equal(data.playersOf(all[0]).filter((p) => all.every((k) => data.players[p].clubs.includes(k))).length, 1, 'kulüpler tek kişiyi göstermeli');
  }
  assert.equal(asked.size, sizes.career, 'havuz bitmeden soru tekrarlanmamalı');
  for (let i = 0; i < 300; i++) {
    const { pair, clubs } = puzzles.pair(new Set());
    assert.ok(clubs.length && clubs.every((k) => pair.every((p) => data.players[p].clubs.includes(k))));
  }
  for (let i = 0; i < 40; i++) {
    const { rows, cols, answers } = puzzles.board();
    assert.equal(new Set([...rows, ...cols].map((h) => h.i ?? h.id)).size, 6, 'başlıklar farklı olmalı');
    assert.ok(answers.every((list) => list.filter((p) => data.players[p].pop >= 25).length >= 3), 'her kutunun bilinen cevabı olmalı');
  }
  for (const kind of ['club', 'player']) {
    const seen = new Set();
    for (let i = 0; i < sizes[`${kind}Words`]; i++) {
      const w = puzzles.word(kind, seen);
      assert.ok(puzzles.isWord(kind, w.word), `${w.word} tahmin olarak da geçerli olmalı`);
      assert.ok(!w.clues.some((x) => /undefined/.test(x) || x.split(/[^\p{L}\p{N}]+/u).some((t) => cleanWord(t) === w.word)), `${w.word} ipucunda geçmemeli: ${w.clues}`);
    }
  }
});

test('ilk 11: oyuncuların cevapları özel, tekrara puan yok ve 11’de tur biter', t => {
  const { game, room, a, b, tick } = setup(t, 'lineup');
  const players = room.play.team.players;
  const guess = text => game.handle(a, { t: 'guess', text });
  guess(players[0].name);
  tick(3000);
  assert.deepEqual(lastState(a).lineup.mine, []);
  assert.equal(lastState(a).duration, 90000);
  for (const p of players) {
    guess(p.name);
    tick(700);
    if (room.phase === 'over') break;
    guess(p.short);
    tick(700);
    assert.equal(lastState(a).lineup.mine.length, players.indexOf(p) + 1);
    assert.equal(lastState(b).lineup.count, players.indexOf(p) + 1);
    assert.ok(!JSON.stringify(lastState(b)).includes(p.name));
  }
  assert.equal(room.phase, 'over');
  assert.equal(lastState(b).lineup.theirs.length, 11);
  assert.equal(lastState(b).result.winner, a.player.id);
});

test('ilk 11: süre bitince eşitlik, yeni kadro, daha çok doğruyla galibiyet', t => {
  const { game, room, a, b, tick } = setup(t, 'lineup');
  const first = room.play.team;
  tick(3000);
  tick(90000);
  assert.equal(lastState(a).result.winner, null);
  for (const c of [a,b]) game.handle(c, { t: 'next' });
  assert.notEqual(room.play.team, first);
  tick(3000);
  game.handle(b, { t: 'guess', text: room.play.team.players[0].short });
  tick(90000);
  assert.equal(lastState(a).result.winner, b.player.id);
});

test('ilk 11: not yalnız yazana gider; istemci yeni yanlışı sırasından ayırır', (t) => {
  const { game, room, a, b, tick } = setup(t, 'lineup');
  tick(3_000);
  assert.equal(lastState(a).lineup.note, null);
  const say = (text) => { tick(700); game.handle(a, { t: 'guess', text }); return lastState(a).lineup.note; };
  assert.deepEqual(say('Xqzwk Jjqx'), { text: 'Xqzwk Jjqx bu ilk 11’de yok.', ok: false, n: 1 });
  assert.deepEqual(say('Xqzwk Jjqx'), { text: 'Xqzwk Jjqx bu ilk 11’de yok.', ok: false, n: 2 });
  const p = room.play.team.players[0];
  assert.deepEqual(say(p.name), { text: `${p.no} numara ${p.name}`, ok: true, n: 3 });
  assert.equal(lastState(b).lineup.note, null);
});

// Sonuç ekranı kalan oyuncuya çıkanın adını, skorunu ve bulduklarını göstermeye devam etmeli
for (const mode of Object.keys(MODES)) {
  test(`${mode}: maç bittikten sonra çıkan rakip sonuç ekranında kalır, lobide yeri boşalır`, (t) => {
    const errors = mock.method(console, 'error', () => {});
    t.after(() => errors.mock.restore());
    const { game, a, b, room, tick } = setup(t, mode);
    tick(3_000);
    if (room.phase === 'pick') tick(24_000);
    while (room.phase !== 'over') room.endRound(room.players[0], 'correct');
    const before = lastState(b);
    game.handle(a, { t: 'leave' });
    const after = lastState(b);
    assert.deepEqual(after.players.map((p) => [p.name, p.score, p.left]), [['Alper', room.target, true], ['Bora', 0, false]]);
    assert.deepEqual([after.lineup, after.wordle], [before.lineup, before.wordle], 'rakibin buldukları kaybolmamalı');
    assert.equal(after.host, b.player.id, 'kalan oyuncu kurucu olur');
    game.handle(b, { t: 'start' });
    assert.equal(b.sent.at(-1).msg, 'Rakip bekleniyor.');
    game.handle(b, { t: 'lobby' });
    assert.deepEqual(lastState(b).players.map((p) => p.name), ['Bora']);
    const c = conn();
    game.handle(c, { t: 'join', code: room.code, name: 'Can' });
    assert.equal(lastState(b).players.length, 2);
    game.handle(b, { t: 'leave' });
    game.handle(c, { t: 'leave' });
    assert.equal(game.rooms.size, 0);
    assert.equal(errors.mock.callCount(), 0, String(errors.mock.calls[0]?.arguments[0]?.stack));
  });
}

// Bilgisayar her modda maçı sonuna kadar götürebilmeli: insan hiç oynamasa da takılan, çöken bir tur olmamalı
for (const mode of Object.keys(MODES)) {
  test(`bilgisayara karşı ${mode}: maç takılmadan biter`, (t) => {
    const errors = mock.method(console, 'error', () => {});
    t.after(() => errors.mock.restore());
    const { game, a, room, tick } = setup(t, mode, { bot: true, level: 'hard' });
    assert.equal(lastState(a).players[1].bot, true);
    for (let i = 0; i < 4000 && room.phase !== 'over'; i++) {
      if (room.phase === 'result') game.handle(a, { t: 'next' });
      tick(1_000);
    }
    assert.equal(room.phase, 'over');
    assert.equal(lastState(a).result.winner, room.players[1].id);
    assert.equal(errors.mock.callCount(), 0, String(errors.mock.calls[0]?.arguments[0]?.stack));
    assert.equal(game.recentMatches.length, 0, 'bilgisayar maçları "Son maçlar"a yazılmaz');
    game.handle(a, { t: 'leave' });
    assert.equal(game.rooms.size, 0, 'insan çıkınca oda kapanmalı');
  });
}

// İstemciden gelen hiçbir mesaj sunucuda hata fırlatmamalı, tanımsız bir moda geçirmemeli
test('ülke modu: bilgisayar bilinen, bugün var olan ülkelerden seçer; boş tur az çıkar', () => {
  const list = puzzles.knownCountries();
  const names = list.map((c) => c.name);
  for (const n of ['Türkiye', 'Brezilya', 'Fransa', 'Almanya']) assert.ok(names.includes(n), n);
  assert.ok(!names.some((n) => /Sovyet|Yugoslavya|Çekoslovakya|Doğu Almanya/.test(n)), names.join(', '));
  const clubs = puzzles.famousClubs();
  const empty = clubs.reduce((n, k) => n + list.filter((c) => !data.clubCountryPlayers(k, c.id).length).length, 0);
  assert.ok(empty / (clubs.length * list.length) < 0.08, 'ünlü kulüplerin çoğunda bu ülkelerden oyuncu olmalı');
});

test('bozuk mesajlar her modda ve her aşamada zararsızdır', (t) => {
  const errors = mock.method(console, 'error', () => {});
  t.after(() => errors.mock.restore());
  const junk = [undefined, null, '', ' ', '🌍', 0, -1, 9, 1.5, NaN, true, {}, [], ['grid'], { length: 5 }, '__proto__', 'constructor', 'x'.repeat(3000)];
  const { game, a, b, tick } = setup(t, 'classic');
  for (const mode of Object.keys(MODES)) {
    game.handle(a, { t: 'leave' });
    game.handle(b, { t: 'leave' });
    game.handle(a, { t: 'create', name: 'Alper' });
    game.handle(b, { t: 'join', code: a.room.code, name: 'Bora' });
    for (const x of junk) game.handle(a, { t: 'settings', mode: x, level: x, target: x });
    assert.equal(a.room.mode, 'classic');
    game.handle(a, { t: 'start', mode });
    const types = ['settings', 'start', 'next', 'lobby', 'pick', 'pickCountry', 'guess', 'accept', 'say', 'mark', 'word', '__proto__', 'constructor', 'toString'];
    for (let step = 0; step < 4; step++) {
      for (const type of types) for (const x of junk) for (const c of [a, b]) {
        game.handle(c, { t: type, club: x, country: x, text: x, cell: x, word: x, guessId: x, mode: x, level: x, target: x });
      }
      tick(3_500);
    }
    assert.equal(a.room.mode, mode);
    assert.ok(MODES[mode].targets.includes(a.room.target));
  }
  for (const x of junk) for (const type of ['create', 'join', 'rejoin']) game.handle(conn(), { t: type, name: x, code: x, token: x, bot: x });
  assert.equal(errors.mock.callCount(), 0, String(errors.mock.calls[0]?.arguments[0]?.stack));
});

test('tur ortasında çıkan maçı kaybeder: rakip hükmen kazanır, lobiye dönebilir; bilgisayarla oynanan oda kapanır', (t) => {
  const errors = mock.method(console, 'error', () => {});
  t.after(() => errors.mock.restore());
  const { game, a, b, room, tick } = setup(t, 'grid');
  tick(3_000);
  assert.equal(room.phase, 'grid');
  const leaver = a.player.id;
  game.handle(a, { t: 'leave' });
  assert.equal(a.sent.at(-1).t, 'left');
  const s = lastState(b);
  assert.equal(s.phase, 'over');
  assert.equal(s.result.reason, 'forfeit');
  assert.equal(s.result.winner, b.player.id);
  assert.deepEqual(s.result.forfeit, { by: leaver, name: 'Alper', how: 'left' });
  assert.equal(s.host, b.player.id, 'kalan oyuncu kurucu olur');
  game.handle(b, { t: 'lobby' });
  assert.equal(lastState(b).phase, 'lobby');
  const c = conn();
  game.handle(c, { t: 'create', name: 'Can', bot: true });
  game.handle(c, { t: 'start', mode: 'wordleClub' });
  tick(10_000);
  game.handle(c, { t: 'leave' });
  assert.equal(game.rooms.size, 1);
  tick(200_000); // odadan kalan bir zamanlayıcı bir şey bozmamalı
  assert.equal(errors.mock.callCount(), 0);
});

test('ayarlar: mod değişince geçersiz kalan bitiş puanı modun varsayılanına döner', (t) => {
  const { game, a, room } = setup(t, 'classic', { target: 10 });
  room.endRound(null, 'timeout');
  room.players[0].score = 9;
  room.endRound(room.players[0], 'correct');
  game.handle(a, { t: 'lobby' });
  assert.equal(lastState(a).phase, 'lobby');
  game.handle(a, { t: 'settings', mode: 'grid', target: 10 });
  assert.equal(lastState(a).target, 2);
  assert.deepEqual(lastState(a).targets, [1, 2, 3]);
  game.handle(a, { t: 'settings', mode: 'constructor', level: '__proto__' });
  assert.equal(lastState(a).mode, 'grid', 'bilinmeyen mod yok sayılmalı');
});

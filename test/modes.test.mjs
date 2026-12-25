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
  assert.match(lastState(a).chain.note.text, /aynı kulüpte oynamadı/);
  assert.equal(lastState(b).chain.note, null, 'uyarı yalnızca yazana görünür');
  tick(700);
  game.handle(a, { t: 'say', text: "Samuel Eto'o" });
  let s = lastState(b);
  assert.equal(s.chain.name, "Samuel Eto'o");
  assert.equal(s.chain.turn, b.player.id);
  assert.equal(s.chain.clubs.filter((c) => !c.open).length, 1, 'bağı kuran kulüp yanmalı');
  game.handle(b, { t: 'say', text: 'Wesley Sneijder' });
  assert.match(lastState(b).chain.note.text, /zaten söylendi/);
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

test('zincir: tek kulüplü ünlüler kabul edilir, kulüpleri yeniden açılır', (t) => {
  const { game, a, b, room, tick } = setup(t, 'chain');
  tick(3_000);
  for (const [first, said, clubs] of [['Gabriel Batistuta', 'Francesco Totti', 1], ['Zlatan Ibrahimović', 'Paolo Maldini', 1], ['Neymar', 'Carles Puyol', 1]]) {
    room.play.links = [{ player: player(first), club: null, by: null }];
    room.play.used = new Set([player(first)]);
    room.play.burned = new Set();
    room.play.turn = a.player.id;
    game.handle(a, { t: 'say', text: said });
    const { chain } = lastState(b);
    assert.equal(chain.name, said, lastState(a).chain.note?.text);
    assert.equal(chain.reopened, true);
    assert.equal(chain.clubs.filter((c) => c.open).length, clubs);
    tick(700);
  }
});

test('zincir: kabul edilen her isimden sonra söylenebilecek biri kalır', (t) => {
  const { game, a, b, room, tick } = setup(t, 'chain');
  tick(3_000);
  let said = 0;
  for (let n = 0; n < 400; n++) {
    if (room.phase !== 'chain') break;
    if (room.play.links.length > 30) { room.play.links = room.play.links.slice(-1); room.play.used = new Set([room.play.links[0].player]); }
    const now = room.play.links.at(-1).player;
    // Zoru dene: aynı kulüplerden en az bilinen isimler
    const mates = data.players[now].clubs.filter((c) => !room.play.burned.has(c)).flatMap((c) => data.playersOf(c)).filter((i) => !room.play.used.has(i));
    assert.ok(mates.length, `${data.players[now].name}: söylenecek kimse kalmadı`);
    const c = room.play.turn === a.player.id ? a : b;
    const before = room.play.links.length;
    game.handle(c, { t: 'say', text: data.players[mates[(n * 7919) % mates.length]].name });
    if (room.play.links.length > before) said++;
    tick(700);
  }
  assert.ok(said > 100, `kabul edilen: ${said}`);
});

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

// Formayı seçip soyadını yazar
const letters = (game, c, shirt, word) => game.handle(c, { t: 'letters', shirt, word });

test('ilk 11: soyadı harf harf aranır, denemeler ve isimler rakibe sızmaz, 11’de tur biter', (t) => {
  const { game, room, a, b, tick } = setup(t, 'lineup');
  const { words, team } = room.play;
  letters(game, a, 0, words[0]);
  tick(3000);
  assert.deepEqual(lastState(a).lineup.mine, [], 'geri sayımda yazılan sayılmaz');
  assert.equal(lastState(a).duration, 180000);
  assert.deepEqual(lastState(a).lineup.players.map((p) => [p.length, p.name]), words.map((w) => [w.length, undefined]), 'yalnız harf sayısı görünür');
  words.forEach((w, i) => {
    if (room.phase === 'over') return;
    letters(game, a, i, w);
    if (i === words.length - 1) return;
    letters(game, a, i, w);
    const mine = lastState(a).lineup, theirs = lastState(b).lineup;
    assert.equal(mine.mine.length, i + 1, 'aynı isim iki kez sayılmaz');
    assert.deepEqual(mine.tries[i], [{ word: w, marks: 'g'.repeat(w.length) }]);
    assert.equal(theirs.count, i + 1);
    assert.ok(theirs.tries.every((r) => r.length === 0) && !JSON.stringify(lastState(b)).includes(team.players[i].name));
    assert.equal(theirs.theirs, undefined);
  });
  assert.equal(room.phase, 'over');
  assert.equal(lastState(b).lineup.theirs.length, 11);
  assert.equal(lastState(b).result.winner, a.player.id);
  assert.deepEqual(lastState(b).rounds, [{ winner: a.player.id, title: team.team, sub: `${team.game}, ${team.date.slice(0, 4)}`, found: { [a.player.id]: 11, [b.player.id]: 0 } }]);
});

test('ilk 11: forma başına 6 deneme; kısa, tekrar ve futbolcu olmayan kelime hakkı yakmaz', (t) => {
  const { game, room, a, tick } = setup(t, 'lineup');
  tick(3_000);
  const i = room.play.words.findIndex((w) => w.length >= 5 && w.length <= 8);
  const word = room.play.words[i];
  const rows = () => lastState(a).lineup.tries[i];
  letters(game, a, i, word.slice(1));
  assert.match(lastError(a), /harfli bir soyadı yaz/);
  letters(game, a, i, 'q'.repeat(word.length));
  assert.match(lastError(a), /futbolcu bulunamadı/);
  assert.equal(rows().length, 0);
  const others = puzzles.wordPool('player', word.length).filter((w) => w !== word).slice(0, 6);
  letters(game, a, i, others[0]);
  letters(game, a, i, others[0]);
  assert.match(lastError(a), /zaten denedin/);
  assert.deepEqual(rows(), [{ word: others[0], marks: scoreWord(others[0], word) }]);
  for (const w of others.slice(1)) letters(game, a, i, w);
  assert.equal(rows().length, 6);
  letters(game, a, i, word);
  assert.ok(!lastState(a).lineup.mine.includes(i), 'hak bitince doğru isim de sayılmaz');
  for (const shirt of [-1, 11, 1.5, '0', null]) letters(game, a, shirt, word);
  assert.equal(room.phase, 'lineup');
});

test('ilk 11: süre bitince eşitlik, yeni kadro, daha çok doğruyla galibiyet', (t) => {
  const { game, room, a, b, tick } = setup(t, 'lineup');
  const first = room.play.team;
  tick(3000);
  tick(180000);
  assert.equal(lastState(a).result.winner, null);
  for (const c of [a, b]) game.handle(c, { t: 'next' });
  assert.notEqual(room.play.team, first);
  tick(3000);
  letters(game, b, 0, room.play.words[0]);
  tick(180000);
  assert.equal(lastState(a).result.winner, b.player.id);
});

test('ilk 11: bütün hakları biten beklemez, ikisi de bitirince tur kapanır', (t) => {
  const { game, room, a, b, tick } = setup(t, 'lineup');
  tick(3_000);
  const { words, tries, found } = room.play;
  const spend = (c) => words.forEach((w, i) => { if (i) tries.get(c.player)[i] = Array.from({ length: 6 }, () => ({ word: '', marks: '' })); });
  spend(a);
  letters(game, a, 0, words[0]);
  assert.ok(lastState(a).deadline - Date.now() <= 45_000, 'rakibin süresi kısalır');
  spend(b);
  letters(game, b, 0, words[0]);
  assert.equal(lastState(a).result.reason, 'lineup');
  assert.equal(lastState(a).result.winner, null);
  assert.equal(found.get(b.player).size, 1);
});

test('ilk 11: bilgisayar isim bulur', (t) => {
  const { room, a, tick } = setup(t, 'lineup', { bot: true, level: 'hard' });
  tick(3_000);
  tick(60_000);
  assert.ok(lastState(a).lineup.count >= 2);
  assert.ok(['lineup', 'over'].includes(room.phase));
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

// Oyuncu seçimini yapar, bilgisayar bekletilmeden kendi hamlesini oynar
function duelRound(t, mode, human) {
  const { game, a, room, tick } = setup(t, mode, { bot: true });
  human(game, a, room);
  tick(10_000); // bilgisayarın seçmesi en çok 7 sn sürer
  return { a, room, rival: room.opponent(a.player) };
}

test('ülke: bilgisayar cevabı olmayan ülke seçerse cevabı olan bir ülkeyle değişir', (t) => {
  const fener = club('Fenerbahçe'), japan = data.countries.find((c) => c.name === 'Japonya').id;
  assert.equal(data.clubCountryPlayers(fener, japan).length, 0);
  t.mock.method(Math, 'random', () => 0.5);
  const { room, rival } = duelRound(t, 'country', (game, a, r) => {
    // Bilgisayar Japonya'yı seçmiş olsun, oyuncu sonra Fenerbahçe'yi açıklasın
    r.play.random.add(r.opponent(a.player).id);
    r.play.countryPicks.set(r.opponent(a.player).id, japan);
    game.handle(a, { t: 'pick', club: data.clubs[fener].id });
  });
  assert.ok(room.answers.length > 0);
  assert.notEqual(room.play.countryPicks.get(rival.id), japan);
  assert.ok(!room.match.usedCountries.has(japan), 'değişen ülke maçta kullanılmış sayılmamalı');
  assert.equal([...room.play.picks.values()][0], fener, 'oyuncunun seçimi değişmemeli');
});

test('klasik: bilgisayarın takımıyla ortak futbolcu yoksa takım değişir, oyuncununki kalır', (t) => {
  const mine = data.clubs.findIndex((c, i) => i > 200 && data.playersOf(i).length > 30
    && puzzles.famousClubs().some((f) => !data.commonPlayers(i, f).length) && puzzles.famousClubs().some((f) => data.commonPlayers(i, f).length));
  const bad = puzzles.famousClubs().find((f) => f !== mine && !data.commonPlayers(mine, f).length);
  const { a, room, rival } = duelRound(t, 'classic', (game, c, r) => {
    r.play.random.add(r.opponent(c.player).id);
    r.play.picks.set(r.opponent(c.player).id, bad);
    game.handle(c, { t: 'pick', club: data.clubs[mine].id });
  });
  assert.ok(room.answers.length > 0);
  assert.equal(room.play.picks.get(a.player.id), mine);
  assert.notEqual(room.play.picks.get(rival.id), bad);
});

test('ülke: iki oyuncunun kendi seçimlerine dokunulmaz, tur yine iptal olabilir', (t) => {
  const { game, a, b, room, tick } = setup(t, 'country');
  game.handle(a, { t: 'pick', club: data.clubs[club('Fenerbahçe')].id });
  game.handle(b, { t: 'pickCountry', country: data.countries.find((c) => c.name === 'Japonya').id });
  tick(3_000);
  assert.equal(room.answers.length, 0);
  assert.equal(lastState(a).result.reason, 'noCommon');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { drawTeam, groups, teams as asked } from '../modes/teams.js';
import { label, spots, surname } from '../public/squad.js';
import { kitOf, minKnown, parsePage, parseTeam, playerRef } from '../scripts/build-lineups.mjs';
import { classics, resolveClassics } from '../scripts/classics.mjs';

const teams = JSON.parse(fs.readFileSync(new URL('../data/lineups.json', import.meta.url), 'utf8')); // dosyadaki bütün kadrolar; oyunda sorulanlar: asked

// public/squad.js'teki SPOT tablosunun bildiği mevkiler (sahada yerini bulamayan mevki olmamalı)
const PITCH = new Set(['GK', 'SW', 'CB', 'DF', 'RB', 'LB', 'RWB', 'LWB', 'DM', 'CM', 'MF', 'RM', 'LM', 'AM', 'SS', 'RW', 'LW', 'RF', 'LF', 'CF', 'FW']);

test('kadro verisi: yüzlerce gerçek maç, her kadroda 11 oyuncu ve sahada yeri olan mevkiler', () => {
  assert.ok(teams.length >= 500, `kadro sayısı ${teams.length}`);
  const known = new Set(JSON.parse(fs.readFileSync(new URL('../data/football.json', import.meta.url), 'utf8')).players.map((p) => p.name));
  for (const t of teams) {
    const where = `${t.team} ${t.date}`;
    assert.ok(t.team && t.opponent && t.game, where);
    assert.match(t.date, /^\d{4}-\d{2}-\d{2}$/, where);
    assert.equal(t.kit.length, 3, where);
    assert.ok(t.kit.slice(0, 2).every((c) => /^#[0-9a-f]{6}$/.test(c)) && ['plain', 'half', 'stripe', 'band'].includes(t.kit[2]), where);
    assert.equal(t.players.length, 11, where);
    assert.equal(t.players.filter((p) => p.pos === 'GK').length, 1, `${where}: tek kaleci`);
    assert.equal(new Set(t.players.map((p) => p.no)).size, 11, `${where}: forma numaraları farklı`);
    for (const p of t.players) {
      assert.ok(PITCH.has(p.pos), `${where}: ${p.pos}`);
      assert.ok(known.has(p.name), `${where}: ${p.name} öneri listesinde olmalı`);
      assert.ok(p.short && Number.isFinite(p.pop), `${where}: ${p.name}`);
    }
  }
  // Türk izleyici için önemli maçlar yerinde
  const has = (team, date) => teams.some((t) => t.team === team && t.date === date);
  assert.ok(has('Galatasaray', '2000-05-17'), 'UEFA Kupası finali');
  assert.ok(has('Türkiye', '2002-06-22'), '2002 Senegal çeyrek finali');
});

test('büyük finaller: 1993 sonrası her Şampiyonlar Ligi ve 1966 sonrası her Dünya Kupası finalinin iki kadrosu da var', () => {
  const years = (game) => teams.filter((t) => t.game === game).reduce((m, t) => m.set(t.date.slice(0, 4), (m.get(t.date.slice(0, 4)) ?? 0) + 1), new Map());
  const ucl = years('Şampiyonlar Ligi finali');
  for (let y = 1993; y <= 2026; y++) assert.equal(ucl.get(String(y)), 2, `Şampiyonlar Ligi ${y}`);
  const cup = years('Dünya Kupası finali');
  for (let y = 1966; y <= 2026; y += 4) assert.equal(cup.get(String(y)), 2, `Dünya Kupası ${y}`);
  assert.equal(new Set(teams.map((t) => `${t.team} ${t.date}`)).size, teams.length, 'aynı kadro iki kez yazılmaz');
});

test('efsane maçlar: her futbolcu tek bir kayda bağlanır', () => {
  const football = JSON.parse(fs.readFileSync(new URL('../data/football.json', import.meta.url), 'utf8'));
  const { out, problems } = resolveClassics(football);
  assert.deepEqual(problems, []);
  assert.equal(out.length, classics.length);
  for (const m of out) assert.equal(new Set(m.players.map((p) => p.rec.id)).size, 11, `${m.team} ${m.date}`);
});

test('sorulan kadrolar: 2010 sonrası büyük maçlar, en az 200 soru, grup maçı yok', () => {
  assert.ok(asked.length >= 200, `soru sayısı ${asked.length}`);
  for (const t of asked) {
    assert.ok(t.date >= '2010', `${t.team} ${t.date}`);
    assert.match(t.game, /finali$|üçüncülük maçı$|son 16 turu$/, `${t.team} ${t.date}`);
  }
  const count = (game) => asked.filter((t) => t.game === game).length;
  assert.equal(count('Şampiyonlar Ligi finali'), 34);
  assert.equal(count('Dünya Kupası finali'), 10);
});

test('kadro seçimi: finaller öne çıkar, oynanan kadro yeniden gelmez', () => {
  const { club, nation } = groups(asked);
  assert.equal(club.length + nation.length, asked.length);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const drawn = Array.from({ length: 4000 }, () => drawTeam(undefined, random));
  const share = drawn.filter((t) => / finali$/.test(t.game) && !/(yarı|çeyrek) finali$/.test(t.game)).length / drawn.length;
  assert.ok(share > 0.6 && share < 0.7, `finallerin payı ${share}`);
  const seen = new Set();
  for (let t; (t = drawTeam((x) => seen.has(x), random)); ) { assert.ok(!seen.has(t)); seen.add(t); }
  assert.equal(seen.size, asked.length, 'sonunda bütün kadrolar çıkar');
});

test('eşik: finalde kadro tanınmasa da alınır, grup maçında alınmaz', () => {
  assert.deepEqual(['Şampiyonlar Ligi finali', 'Dünya Kupası finali', 'Avrupa Ligi finali', 'Dünya Kupası yarı finali', 'Dünya Kupası çeyrek finali', 'Dünya Kupası A Grubu'].map(minKnown), [0, 0, 3, 3, 6, 6]);
});

test('saha yerleşimi: hiçbir kadroda forma formanın üstüne binmez, herkes sahanın içindedir', () => {
  const shown = { 'Edwin van der Sar': 'van der Sar', 'Alessandro Del Piero': 'Del Piero', 'Juan Sebastián Verón': 'Verón', 'Cláudio Taffarel': 'Taffarel', 'Okan Buruk': 'Okan Buruk' };
  for (const [short, text] of Object.entries(shown)) assert.equal(label({ short }), text, 'uzun adda soyadı ekleriyle kalır');
  for (const t of teams) {
    const at = spots(t.players);
    at.forEach(([x, y], i) => {
      const who = `${t.team} ${t.date}: ${t.players[i].name}`;
      assert.ok(x > 15 && x < 345 && y > 15 && y < 350, `${who} saha dışında (${x}, ${y})`);
      at.slice(i + 1).forEach(([x2, y2], k) => assert.ok(Math.abs(x - x2) >= 36 || Math.abs(y - y2) >= 34, `${who} ile ${t.players[i + 1 + k].name} üst üste`));
    });
  }
});

test('aranan soyadı: her kadroda tahtaya sığan, yalnız harften oluşan bir kelime', () => {
  const words = { 'Edwin van der Sar': 'sar', 'Alessandro Del Piero': 'piero', 'Hakan Şükür': 'sukur', 'Colin Kazim-Richards': 'richards', 'Park Ji-sung': 'jisung', Kaká: 'kaka' };
  for (const [short, word] of Object.entries(words)) assert.equal(surname({ short }), word);
  for (const t of teams) for (const p of t.players) assert.match(surname(p), /^[a-z]{2,18}$/, `${t.team} ${t.date}: ${p.name}`);
});

test('kadro ayrıştırıcı: maç kutusu, forma, iki ilk 11; yedekler ve teknik direktör alınmaz', () => {
  const rows = (prefix) => [
    ['GK', 1], ['RCB', 2], ['CB', 3], ['LCB', 4], ['RWB', 5], ['CM', 6], ['CM', 7], ['LWB', 8], ['AM', 10], ['CF', 9], ['CF', 11],
  ].map(([pos, no]) => `|-\n|${pos} ||'''${no}''' ||{{flagicon|TUR}} [[${prefix} Oyuncu ${no} (footballer)|${prefix} ${no}]]`).join('\n');
  const text = `==Final==
{{#invoke:Football box|main|section=f
|date={{Start date|2002|6|22|df=y}}
|team1={{#invoke:flagg|main|unpre|avar=fb|TUR}}
|score={{score link|x|1–0}}
|team2={{fb|SEN}}
}}
{| width=92%
|{{Football kit |pattern_b=_x |leftarm=FF0000 |body=FF0000 |rightarm=FF0000 |shorts=FFFFFF |socks=FF0000 |title=Turkey}}
|{{Football kit |leftarm=FFFFFF |body=FFFFFF |rightarm=FFFFFF |shorts=FFFFFF |socks=FFFFFF |title=Senegal}}
|}
{| width="100%"
|valign="top"|
{| style="font-size:90%"
${rows('A')}
|-
|colspan=3|'''Substitutes:'''
|-
|MF ||'''17'''||[[Yedek Biri]]
|-
|colspan=3|'''Manager:'''
|-
|colspan=4|[[Teknik Direktör]]
|}
|valign="top"|
{| style="font-size:90%"
${rows('B').replace('[[B Oyuncu 9 (footballer)|B 9]]', '{{sortname|Elhadji|Diouf|El Hadji Diouf}}')}
|-
|colspan=3|'''Substitutes:'''
|}
|}`;
  const [m, ...extra] = parsePage({ title: '2002 FIFA World Cup knockout stage', text });
  assert.equal(extra.length, 0);
  assert.equal(m.stage, 'Dünya Kupası finali');
  assert.equal(m.date, '2002-06-22');
  assert.deepEqual(m.teams, [{ kind: 'nation', code: 'TUR' }, { kind: 'nation', code: 'SEN' }]);
  assert.deepEqual(m.score, [1, 0]);
  assert.deepEqual(m.lineups.map((l) => l.length), [11, 11]);
  assert.deepEqual(m.lineups[0].slice(0, 4).map((p) => p.pos), ['GK', 'CB', 'CB', 'CB'], 'sağ/sol stoper ortak mevkiye çevrilir');
  assert.deepEqual(m.lineups[0][0], { pos: 'GK', no: 1, target: 'A Oyuncu 1 (footballer)', text: 'A 1' });
  assert.ok(!m.lineups.flat().some((p) => /Yedek|Direktör/.test(p.target)));
  assert.deepEqual(m.lineups[1].find((p) => p.no === 9), { pos: 'CF', no: 9, target: 'El Hadji Diouf', text: 'Elhadji Diouf' });
  assert.deepEqual(kitOf('Türkiye', m.kits[0]), ['#e30a17', '#e30a17', 'plain'], 'takımın bilinen rengi');
  assert.deepEqual(kitOf('Tabloda Olmayan', m.kits[0]), ['#ff0000', '#ff0000', 'plain'], 'sayfadaki gövde rengi');
  assert.deepEqual(parseTeam('[[AC Milan|Milan]] {{fbaicon|ITA|2003}}'), { kind: 'club', text: 'Milan' });
  assert.deepEqual(playerRef('{{flagicon|BRA}} [[Dida (footballer, born 1973)|Dida]] ([[Captain (association football)|c]])'), { target: 'Dida (footballer, born 1973)', text: 'Dida' });
});

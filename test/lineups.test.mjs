import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { teams } from '../modes/teams.js';
import { findPlayer } from '../modes/lineup.js';
import { kitOf, parsePage, parseTeam, playerRef } from '../scripts/build-lineups.mjs';

// public/pitch.js'teki SPOT tablosunun bildiği mevkiler (sahada yerini bulamayan mevki olmamalı)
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

test('saha yerleşimi: hiçbir kadroda forma formanın üstüne binmez, herkes sahanın içindedir', async () => {
  globalThis.document ??= { getElementById: () => null, addEventListener() {} }; // pitch.js tarayıcı yardımcılarını içe aktarır
  globalThis.matchMedia ??= () => ({ matches: false });
  const { label, spots } = await import('../public/pitch.js');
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

test('kadroda isim bulma: tam ad, kısa ad, takma ad, soyadı, yazım hatası; aynı soyadında belirsizlik', () => {
  const team = { players: [
    { name: 'Cláudio Taffarel', short: 'Taffarel', aka: [] },
    { name: 'Gheorghe Hagi', short: 'Hagi', aka: ['Maradona of the Carpathians'] },
    { name: 'Gary Neville', short: 'Gary Neville', aka: [] },
    { name: 'Phil Neville', short: 'Phil Neville', aka: [] },
    { name: 'Hakan Şükür', short: 'Hakan Şükür', aka: [] },
  ] };
  assert.equal(findPlayer(team, 'Cláudio Taffarel'), 0);
  assert.equal(findPlayer(team, 'taffarel'), 0);
  assert.equal(findPlayer(team, 'HAGI'), 1);
  assert.equal(findPlayer(team, 'hakan sukur'), 4, 'Türkçe harfler olmadan da');
  assert.equal(findPlayer(team, 'Taffarell'), 0, 'küçük yazım hatası');
  assert.equal(findPlayer(team, 'Neville'), -2, 'iki Neville: belirsiz');
  assert.equal(findPlayer(team, 'phil neville'), 3);
  assert.equal(findPlayer(team, 'Messi'), -1);
  assert.equal(findPlayer(team, 'h'), -1);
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

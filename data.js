// Futbol verisini yükler, iki kulübün ortak oyuncularını bulur ve yazılan cevabı kontrol eder.

import fs from 'node:fs';
import { normalize, closeEnough } from './public/normalize.js';

// Kulüplerin çizilen forması: { kulüp kimliği: [ana renk, ikinci renk, desen, (kenar rengi)] }. Desenler public/art.js'te.
// Rengi bilinmeyen kulüp tabloda yoktur, gri formayla görünür.
const KITS = JSON.parse(fs.readFileSync(new URL('./data/kits.json', import.meta.url), 'utf8'));

export function loadData(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  // Aynı adı taşıyan iki kulüpten az bilineni ülkesiyle yazılır: "Liverpool FC (Uruguay)"
  const taken = new Set();
  const clubs = raw.clubs.map((c) => {
    if (!taken.has(c.name)) { taken.add(c.name); return c; }
    return { ...c, name: `${c.name} (${c.country})`, aliases: [c.name, ...c.aliases] };
  });
  const countries = raw.countries ?? [];
  const players = raw.players.map((p) => ({ ...p, keys: playerKeys(p) }));

  const clubIndex = new Map(clubs.map((c, i) => [c.id, i]));
  const countryIndex = new Map(countries.map((c) => [c.id, c]));
  const clubPlayers = clubs.map(() => []);
  players.forEach((p, i) => p.clubs.forEach((c) => clubPlayers[c].push(i)));

  // Tam isimle hızlı arama (yanlış cevaplarda "bu oyuncu orada oynamamış" diyebilmek için)
  // Oyuncular popülerliğe göre sıralı olduğundan aynı isimde ilk kayıt en bilineni olur.
  const byName = new Map();
  players.forEach((p, i) => {
    for (const full of p.keys.full) if (!byName.has(full)) byName.set(full, i);
  });
  players.forEach((p, i) => {
    for (const s of p.keys.surnames) if (!byName.has(s)) byName.set(s, i);
  });

  // Tam adlar önceliklidir; kalan tek kelimeler onu taşıyan en ünlü kulübü gösterir ("bremen" -> Werder Bremen)
  const clubByName = new Map();
  const nameClub = (key, i) => { if (!clubByName.has(key)) clubByName.set(key, i); };
  clubs.forEach((c, i) => clubKeys(c).forEach((k) => nameClub(k, i)));
  clubs.forEach((c, i) => normalize(c.name).split(' ').filter((w) => w.length > 3).forEach((w) => nameClub(w, i)));

  return {
    builtAt: raw.builtAt,
    clubs,
    countries,
    players,

    commonPlayers(a, b) {
      if (a === b) return clubPlayers[a].slice();
      const set = new Set(clubPlayers[a]);
      return clubPlayers[b].filter((i) => set.has(i)); // oyuncular popülerliğe göre sıralı geliyor
    },

    // Ülke modu: kulüpte oynamış VE belirtilen ülkenin vatandaşı oyuncular
    clubCountryPlayers(club, countryId) {
      return clubPlayers[club].filter((i) => players[i].countries?.includes(countryId));
    },

    // Cevabı, geçerli cevaplar arasında arar. Bulursa oyuncu indeksini döner.
    match(text, candidates) {
      return this.matchAll(text, candidates, 1)[0] ?? -1;
    },

    kitOf: (id) => KITS[id] ?? null,

    // Yazılana uyan adayların ilk `limit` tanesi (aynı soyadını taşıyanlar için)
    matchAll(text, candidates, limit) {
      const input = normalize(text);
      if (input.length < 2) return []; // iki harf ancak tam adsa tutar ("Jô"), bkz. keysMatch
      const tokens = input.split(' ');
      const hits = [];
      for (const i of candidates) {
        if (keysMatch(input, tokens, players[i].keys)) hits.push(i);
        if (hits.length === limit) break;
      }
      return hits;
    },

    lookup(text) {
      const i = byName.get(normalize(text));
      return i === undefined ? -1 : i;
    },

    // Kulüpte oynamış oyuncular, popülerlik sırasıyla
    playersOf(club) {
      return clubPlayers[club];
    },

    // Yazılan kulüp adını verilen kulüpler arasında arar. Bulursa kulüp indeksini döner.
    matchClub(text, candidates) {
      const input = normalize(text);
      if (input.length < 2) return -1; // iki harf ancak tam kısaltmaysa tutar ("GS")
      const named = clubByName.get(input);
      if (candidates.includes(named)) return named;
      return candidates.find((c) => clubKeys(clubs[c]).some((k) => closeEnough(input, k))) ?? -1;
    },

    lookupClub(text) {
      return clubByName.get(normalize(text)) ?? -1;
    },

    // İstemciye gönderilen kulüp bilgisi
    clubCard(i) {
      const { id, name, country } = clubs[i];
      return { name, country, kit: KITS[id] ?? null };
    },

    countriesOf(player) {
      return (players[player].countries ?? []).map((id) => countryIndex.get(id)?.name).filter(Boolean).join(' / ') || null;
    },

    clubIndexOf(id) {
      return clubIndex.get(id) ?? -1;
    },

    clubName(i) {
      return clubs[i]?.name;
    },

    countryName(id) {
      return countryIndex.get(id)?.name;
    },
  };
}

// Kulübün günlük dildeki adı: ekler ve sayılar düşer ("AS Roma" -> roma, "FC Schalke 04" -> schalke),
// Türk takımlarında "-spor" da düşebilir ("Trabzonspor" -> trabzon)
const CLUB_TAGS = new Set(['acf', 'afc', 'bsc', 'cfc', 'ogc', 'osc', 'rcd', 'ssc', 'tsg', 'vfb', 'vfl', 'calcio']);
function shortNames(name) {
  const core = name.split(' ').filter((t) => t.length > 2 && !CLUB_TAGS.has(t) && !/^\d+$/.test(t)).join(' ');
  return [core, core.replace(/(?<=\S{4})spor$/, '')];
}

function clubKeys(c) {
  const names = [c.name, ...c.aliases].map(normalize);
  return [...new Set([...names, ...names.flatMap(shortNames)])].filter(Boolean);
}

function playerKeys(p) {
  const names = [p.name, ...p.aliases].map(normalize).filter(Boolean);
  // Parantezli açıklamaları at: "Alex (footballer, born 1977)" gibi
  const full = new Set(names.map((n) => n.replace(/\s+(footballer|futbolcu|born|dogumlu).*$/, '')));
  const tokenSets = [...full].map((n) => n.split(' '));
  const surnames = new Set(tokenSets.filter((t) => t.length > 1).map((t) => t[t.length - 1]));
  return { full: [...full], tokenSets, surnames: [...surnames] };
}

function keysMatch(input, tokens, keys) {
  const compact = input.replace(/ /g, '');
  for (const full of keys.full) {
    if (closeEnough(input, full) || compact === full.replace(/ /g, '')) return true;
  }
  if (tokens.length === 1) {
    // Tek kelime: soyadı olmalı ("Sneijder", "Icardi")
    return input.length >= 3 && keys.surnames.some((s) => closeEnough(input, s));
  }
  // Birden çok kelime: her kelime ismin bir parçası olmalı ("Cristiano Ronaldo")
  return keys.tokenSets.some((nameTokens) =>
    tokens.every((t) => nameTokens.some((n) => closeEnough(t, n)))
  );
}

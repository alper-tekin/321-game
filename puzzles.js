// Sunucunun kendi sorduğu soruların üreticisi: Kariyer oyuncusu, Ortak takım çifti, XOX tahtası,
// Zincir başlangıcı ve bilmece kelimeleri. Havuzlar ilk kullanımda bir kez hesaplanır.

import { normalize } from './public/normalize.js';
import { LENGTHS, cleanWord, wordsIn } from './public/words.js';

// Vikipedi dil sayısı (pop) tek başına ün ölçüsü değil: Japonya ya da Peru liginden bazı oyuncular da
// onlarca dilde sayfa taşıyor. Bu yüzden soru başlığı olabilecek kulüpler bilinen liglerle sınırlanır,
// oyuncunun da bu kulüplerden en az ikisinde oynamış olması aranır.
const LEAGUES = new Set(['Türkiye', 'Birleşik Krallık', 'İspanya', 'İtalya', 'Almanya', 'Fransa', 'Hollanda', 'Portekiz']);
const TOP_CLUBS = 60;
const HOME_CLUBS = ['Q495299', 'Q6601875', 'Q172567', 'Q192641']; // Galatasaray, Fenerbahçe, Beşiktaş, Trabzonspor
const WORD_CLUBS = 120; // takım bilmecesinde sorulabilecek kulüp havuzu (bilinen Türk takımları buna eklenir)
const NICKNAMES = { Q631: 'inter' }; // resmî adından kelime çıkmayan ünlü kulüpler
const STAR = 45; // soru olarak sorulabilecek oyuncunun en düşük ünlülüğü
const KNOWN = 25; // XOX kutusunda "bilinen cevap" sayılma eşiği
const CELL_MIN = 3; // her XOX kutusunda en az bu kadar bilinen cevap olmalı
const MAX_CAREER = 7;
// Bugün olmayan ülkeler tahtada kafa karıştırır (SSCB, Yugoslavya, Çekoslovakya, Osmanlı, Doğu Almanya)
const PAST_COUNTRIES = new Set(['Q15180', 'Q36704', 'Q33946', 'Q12560', 'Q16957']);

export function createPuzzles(data, rng = Math.random) {
  const pick = (list) => list[Math.floor(rng() * list.length)];
  // Oyuncular ünlüden aza sıralı: iki çekilişin öndekini almak soruları tanıdık isimlere yaklaştırır
  const pickKnown = (list) => list[Math.floor(Math.min(rng(), rng()) * list.length)];
  const lazy = (fn) => { let v; return () => (v ??= fn()); };
  const stars = (i) => data.players[i].pop >= STAR;

  // Kulübün ünü: kaç bilinen oyuncu geçmiş
  const fameList = lazy(() => data.clubs.map((_, c) => data.playersOf(c).filter((i) => data.players[i].pop >= 40).length));
  const fame = (club) => fameList()[club];

  // Soru başlığı olabilecek kulüpler, ünlüden aza. Dört büyükler her zaman listede.
  const famousClubs = lazy(() => {
    const sorted = data.clubs.map((_, i) => i).filter((i) => LEAGUES.has(data.clubs[i].country)).sort((a, b) => fame(b) - fame(a));
    const home = HOME_CLUBS.map((id) => data.clubIndexOf(id)).filter((i) => i >= 0);
    return [...new Set([...sorted.slice(0, TOP_CLUBS), ...home])];
  });
  const famousSet = lazy(() => new Set(famousClubs()));
  const wordClubs = lazy(() => {
    const known = data.clubs.map((_, i) => i).filter((i) => LEAGUES.has(data.clubs[i].country)).sort((a, b) => fame(b) - fame(a));
    return [...new Set([...known.slice(0, WORD_CLUBS), ...known.filter((i) => data.clubs[i].country === 'Türkiye').slice(0, 14)])];
  });
  const homeClubs = lazy(() => famousClubs().filter((i) => data.clubs[i].country === 'Türkiye'));
  const headCountries = lazy(() => data.countries.filter((c) => !PAST_COUNTRIES.has(c.id)).slice(0, 45));
  // Ülke modunda bilgisayarın seçtikleri: ünlü kulüplerin çoğunda tanınmış oyuncusu olanlar (boş tur az çıksın)
  const knownCountries = lazy(() => {
    const spread = new Map(); // ülke -> tanınmış oyuncusunun geçtiği ünlü kulüp sayısı
    for (const club of famousClubs()) {
      const here = new Set(data.playersOf(club).filter((i) => data.players[i].pop >= KNOWN).flatMap((i) => data.players[i].countries ?? []));
      for (const id of here) spread.set(id, (spread.get(id) ?? 0) + 1);
    }
    const n = (c) => spread.get(c.id) ?? 0;
    return [...headCountries()].sort((a, b) => n(b) - n(a)).slice(0, 24);
  });

  // Kulüplerinden en az ikisi bilinen, ünlü oyuncular
  const starPool = lazy(() => data.players.map((_, i) => i).filter((i) => stars(i) && data.players[i].clubs.filter((c) => famousSet().has(c)).length >= 2));

  // Kulüpleri yalnızca kendisini gösteren oyuncular (başka kimse aynı kulüplerin hepsinde oynamamış)
  const careerPool = lazy(() => starPool().filter((i) => {
    const { clubs } = data.players[i];
    if (clubs.length < 3) return false;
    const rare = [...clubs].sort((a, b) => data.playersOf(a).length - data.playersOf(b).length)[0];
    return data.playersOf(rare).every((k) => k === i || !clubs.every((c) => data.players[k].clubs.includes(c)));
  }));

  // Maçta sorulmamış bir öğe seçer; havuz biterse baştan başlar
  function fresh(pool, seen, key = (x) => x) {
    const left = pool.filter((x) => !seen.has(key(x)));
    if (!left.length) seen.clear();
    const item = pickKnown(left.length ? left : pool);
    seen.add(key(item));
    return item;
  }

  function career(seen) {
    const player = fresh(careerPool(), seen);
    const clubs = [...data.players[player].clubs].sort((a, b) => fame(a) - fame(b)).slice(-MAX_CAREER);
    return { player, clubs };
  }

  // İki ünlü oyuncu ve ortak kulüpleri. Tek tük cevabı olan çiftler seçilir ki soru belirsizleşmesin.
  function pair(seen) {
    for (;;) {
      const club = pick(famousClubs());
      const squad = data.playersOf(club).filter((i) => stars(i));
      const a = pickKnown(squad), b = pickKnown(squad);
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (a === undefined || a === b || seen.has(key)) continue;
      const clubs = data.players[a].clubs.filter((c) => data.players[b].clubs.includes(c));
      if (clubs.length > 2) continue;
      seen.add(key);
      return { pair: [a, b], clubs: clubs.sort((x, y) => fame(y) - fame(x)) };
    }
  }

  const answersFor = (club, head) => (head.kind === 'club' ? data.commonPlayers(club, head.i) : data.clubCountryPlayers(club, head.id));

  // 3 takım satırı + takım/ülke karışık 3 sütun; her kutunun yeterince bilinen cevabı olur
  function board() {
    for (;;) {
      const rows = new Set(rng() < 0.7 ? [pick(homeClubs())] : []);
      while (rows.size < 3) rows.add(pickKnown(famousClubs()));
      const heads = [...rows];
      const playable = (head) => heads.every((c) => {
        let n = 0;
        for (const i of answersFor(c, head)) if (data.players[i].pop >= KNOWN && ++n >= CELL_MIN) return true;
        return false;
      });
      const clubs = famousClubs().filter((i) => !rows.has(i)).map((i) => ({ kind: 'club', i })).filter(playable);
      const countries = headCountries().map((c) => ({ kind: 'country', id: c.id })).filter(playable);
      const countryCols = Math.min(countries.length, 1 + Math.floor(rng() * 2)); // 1 ya da 2 ülke sütunu
      if (clubs.length < 3 - countryCols) continue;
      const cols = [];
      const take = (list) => cols.push(list.splice(list.indexOf(pickKnown(list)), 1)[0]);
      for (let i = 0; i < 3; i++) take(i < 3 - countryCols ? clubs : countries);
      const rowHeads = heads.sort(() => rng() - 0.5).map((i) => ({ kind: 'club', i }));
      return { rows: rowHeads, cols, answers: rowHeads.flatMap((r) => cols.map((c) => answersFor(r.i, c))) };
    }
  }

  // ---------- Bilmece kelimeleri ----------

  // Kulübün tek başına onu anlatan kelimesi: "FC Barcelona" -> barcelona, "Tottenham Hotspur" -> tottenham.
  // Birden çok bilinen kulübün paylaştığı kelime (united, madrid, manchester) sorulmaz; çok kelimeli adda
  // kelimenin gerçekten takma ad olarak kullanılması aranır. Uygun kelime yoksa null.
  function clubWord(i, shared) {
    const club = data.clubs[i];
    if (NICKNAMES[club.id]) return NICKNAMES[club.id];
    const own = wordsIn('club', club.name).filter((w) => shared.get(w) === 1);
    const tokens = normalize(club.name).split(' ').filter((t) => t.length > 3 && /^[a-z]+$/.test(t));
    if (tokens.length === 1) return own[0] ?? null;
    const nicks = new Set(club.aliases.map(normalize));
    return own.find((w) => nicks.has(w)) ?? null;
  }

  // Futbolcunun bilinen adı: soyadı ya da tek adı. Uzun nüfus adları ("Anderson Luís de Abreu Oliveira") atlanır.
  function playerWord(player) {
    const tokens = normalize(player.name).split(' ');
    const last = tokens[tokens.length - 1];
    const [min, max] = LENGTHS.player;
    return tokens.length <= 2 && /^[a-z]+$/.test(last) && last.length >= min && last.length <= max ? last : null;
  }

  // Sorulabilecek kelimeler: [{ word, answer }]
  const targets = {
    club: lazy(() => {
      const shared = new Map(); // kelime -> kaç bilinen kulübün adında geçiyor
      for (const i of wordClubs()) for (const w of new Set(wordsIn('club', data.clubs[i].name))) shared.set(w, (shared.get(w) ?? 0) + 1);
      return wordClubs().map((i) => ({ word: clubWord(i, shared), answer: i })).filter((t) => t.word);
    }),
    player: lazy(() => {
      const byWord = new Map(); // aynı soyadında en ünlüsü
      for (const i of starPool()) {
        const word = playerWord(data.players[i]);
        if (word && !byWord.has(word)) byWord.set(word, i);
      }
      return [...byWord].map(([word, answer]) => ({ word, answer }));
    }),
  };

  // Tahmin olarak kabul edilen bütün kelimeler
  const dictionary = {
    club: lazy(() => new Set(data.clubs.flatMap((c) => [c.name, ...c.aliases]).flatMap((n) => wordsIn('club', n)))),
    player: lazy(() => new Set(data.players.flatMap((p) => wordsIn('player', p.name)))),
  };
  // İlk 11'de denenebilecek soyadları: bilmecedekinden farklı olarak uzunluk sınırı yok
  const surnames = lazy(() => new Set(data.players.flatMap((p) => p.name.split(' ').flatMap((w) => [cleanWord(w), ...w.split('-').map(cleanWord)]))));

  function word(kind, seen) {
    const { word: text, answer } = fresh(targets[kind](), seen, (t) => t.word);
    const safe = (name) => !cleanWord(name).includes(text); // ipucu cevabı ele vermesin (Valencia'da oynamış Valencia gibi)
    if (kind === 'club') {
      const club = data.clubs[answer];
      const star = data.playersOf(answer).find((i) => safe(data.players[i].name));
      return { word: text, name: club.name, clues: [`Ülke: ${club.country}`, `Bu takımda oynadı: ${data.players[star].name}`] };
    }
    const top = [...data.players[answer].clubs].sort((a, b) => fame(b) - fame(a)).find((c) => safe(data.clubName(c)));
    return { word: text, name: data.players[answer].name, clues: [`Ülke: ${data.countriesOf(answer) ?? 'bilinmiyor'}`, `Oynadığı takım: ${data.clubName(top)}`] };
  }

  return {
    fame,
    famousClubs,
    knownCountries,
    career,
    pair,
    board,
    chainStart: (seen) => fresh(starPool().filter((i) => data.players[i].clubs.length >= 4), seen),
    word,
    isWord: (kind, w) => dictionary[kind]().has(w),
    isSurname: (w) => surnames().has(w),
    wordPool: (kind, length) => targets[kind]().map((t) => t.word).filter((w) => w.length === length),
    // Havuzları arka planda adım adım hazırlar ki ilk oyuncu beklemesin; arada gelen istekler yanıtlanır
    warm() {
      const steps = [careerPool, knownCountries, targets.club, targets.player, dictionary.club, dictionary.player, surnames];
      const next = () => { steps.shift()(); if (steps.length) setImmediate(next); };
      setImmediate(next);
    },
    sizes: () => ({ clubs: famousClubs().length, stars: starPool().length, career: careerPool().length, clubWords: targets.club().length, playerWords: targets.player().length }),
  };
}

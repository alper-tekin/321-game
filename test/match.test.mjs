// Gerçek veriyle cevap kontrolü testleri: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadData } from '../data.js';
import { normalize } from '../public/normalize.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = loadData(path.join(ROOT, 'data', 'football.json'));

function club(name) {
  const n = normalize(name);
  const i = data.clubs.findIndex((c) => normalize(c.name) === n || c.aliases.some((a) => normalize(a) === n));
  assert.ok(i >= 0, `kulüp bulunamadı: ${name}`);
  return i;
}

function accepts(a, b, text) {
  const answers = data.commonPlayers(club(a), club(b));
  return data.match(text, answers) >= 0;
}

test('normalize Türkçe karakterleri sadeleştirir', () => {
  assert.equal(normalize('Hakan ŞÜKÜR'), 'hakan sukur');
  assert.equal(normalize('İlhan Mansız'), 'ilhan mansiz');
  assert.equal(normalize('ICARDI'), 'icardi');
});

test('Galatasaray + Inter', () => {
  assert.ok(accepts('Galatasaray', 'Inter Milan', 'Sneijder'));
  assert.ok(accepts('Galatasaray', 'Inter Milan', 'Wesley Sneijder'));
  assert.ok(accepts('Galatasaray', 'Inter Milan', 'snejder'), 'küçük yazım hatası');
  assert.ok(accepts('Galatasaray', 'Inter Milan', 'hakan sukur'));
  assert.ok(accepts('Galatasaray', 'Inter Milan', 'Icardi'));
  assert.ok(!accepts('Galatasaray', 'Inter Milan', 'Drogba'));
  assert.ok(!accepts('Galatasaray', 'Inter Milan', 'Wesley'), 'sadece ön isim kabul edilmez');
});

test('Fenerbahçe + Real Madrid', () => {
  assert.ok(accepts('Fenerbahçe', 'Real Madrid', 'Roberto Carlos'));
  assert.ok(accepts('Fenerbahçe', 'Real Madrid', 'Mesut Özil'));
  assert.ok(accepts('Fenerbahçe', 'Real Madrid', 'ozil'));
});

test('Beşiktaş + Chelsea', () => {
  assert.ok(accepts('Beşiktaş', 'Chelsea', 'Quaresma'));
  assert.ok(accepts('Beşiktaş', 'Chelsea', 'Demba Ba'));
});

test('Barcelona + Inter (Eto\'o, Ibrahimović)', () => {
  assert.ok(accepts('FC Barcelona', 'Inter Milan', "Eto'o"));
  assert.ok(accepts('FC Barcelona', 'Inter Milan', 'Ibrahimovic'));
});

// Wikidata SPARQL truthy indeksindeki eksik NormalRank kayıtları yüzünden
// tamamen kaybolan oyuncular için regresyon testleri (Kovačić, Ronaldo, Di María).
test('Real Madrid + Chelsea (Kovacic)', () => {
  assert.ok(accepts('Real Madrid CF', 'Chelsea FC', 'Kovacic'));
  assert.ok(accepts('Real Madrid CF', 'Chelsea FC', 'Mateo Kovacic'));
});

test('Real Madrid + Manchester United (Cristiano Ronaldo)', () => {
  assert.ok(accepts('Real Madrid CF', 'Manchester United FC', 'Cristiano Ronaldo'));
  assert.ok(accepts('Real Madrid CF', 'Manchester United FC', 'Ronaldo'));
});

test('Real Madrid + PSG (Di María)', () => {
  assert.ok(accepts('Real Madrid CF', 'Paris Saint-Germain', 'Di Maria'));
});

// Wikidata gecikmesi düzeltmesi: Trossard'ın Beşiktaş transferi (Temmuz 2026)
// Wikidata'ya işlenmediği için data/overrides.json ile ekleniyor.
test('Beşiktaş + Arsenal (Trossard)', () => {
  assert.ok(accepts('Beşiktaş', 'Arsenal FC', 'Trossard'));
  assert.ok(accepts('Beşiktaş', 'Arsenal FC', 'Leandro Trossard'));
});

// İkincil kaynakların regresyon testleri: Wikidata'nın kaçırdığı transferler
// Transfermarkt birleşimi (tarih, 6 Temmuz 2026'ya kadar) ve Wikipedia güncel
// kadro şablonlarından geliyor.
test('Napoli + Torino (Giovanni Simeone, Transfermarkt)', () => {
  assert.ok(accepts('SSC Napoli', 'Torino FC', 'Giovanni Simeone'));
  assert.ok(accepts('SSC Napoli', 'Torino FC', 'Simeone'));
});

test('Bayern + Southampton (Daniel Peretz, Transfermarkt)', () => {
  assert.ok(accepts('FC Bayern Münih', 'Southampton FC', 'Daniel Peretz'));
  assert.ok(accepts('FC Bayern Münih', 'Southampton FC', 'Peretz'));
});

test('Beşiktaş + Leicester (Ndidi, Wikipedia kadrosu)', () => {
  assert.ok(accepts('Beşiktaş', 'Leicester City FC', 'Ndidi'));
  assert.ok(accepts('Beşiktaş', 'Leicester City FC', 'Wilfred Ndidi'));
});

test('iki harfli isim tam yazılınca kabul edilir (Jô)', () => {
  assert.ok(accepts('Galatasaray', 'Manchester City FC', 'Jô'));
  assert.ok(!accepts('Galatasaray', 'Manchester City FC', 'jx'));
});

// Transfermarkt eşlemesi isimle yapılırken "Sporting" (Lizbon) Sporting Gijón'a yazılıyor, adaşların
// kulüpleri birbirine karışıyordu. Artık Wikidata'daki Transfermarkt kimlikleri kullanılıyor.
test('Sporting CP kayıtları Sporting Gijón\'a karışmaz (Cristiano Ronaldo)', () => {
  assert.ok(accepts('Real Madrid CF', 'Sporting CP', 'Cristiano Ronaldo'));
  assert.ok(!accepts('Real Madrid CF', 'Sporting Gijón', 'Cristiano Ronaldo'));
});

test('adaş oyuncuların kulüpleri birleşmez (iki Aaron Ramsey)', () => {
  assert.ok(accepts('Arsenal FC', 'Juventus FC', 'Aaron Ramsey'));
  assert.ok(accepts('Burnley FC', 'Norwich City FC', 'Aaron Ramsey'));
  assert.ok(!accepts('Arsenal FC', 'Burnley FC', 'Aaron Ramsey'));
});

test('yalnızca Transfermarkt\'ta olan oyuncular yeniden derlemede kaybolmaz', () => {
  assert.ok(data.players.some((p) => p.id.startsWith('tm-')));
});

// ---------- Ülke modu: takım + ülke kesişimi ----------

function country(id) {
  const c = data.countries.find((x) => x.id === id);
  assert.ok(c, `ülke bulunamadı: ${id}`);
  return c;
}

function acceptsCountry(clubName, countryId, text) {
  const answers = data.clubCountryPlayers(club(clubName), country(countryId).id);
  return data.match(text, answers) >= 0;
}

test('ülke modu: takım + uyruk kesişimi doğru çalışır', () => {
  // Sneijder Hollandalı ve Galatasaray'da oynadı
  assert.ok(acceptsCountry('Galatasaray', 'Q55', 'Sneijder'));
  // Icardi Arjantinli ve Galatasaray'da oynadı
  assert.ok(acceptsCountry('Galatasaray', 'Q414', 'Icardi'));
  // Hakan Şükür Türk ama Inter'de oynamadı; Sneijder Inter'de oynadı ama Türk değil
  assert.ok(!acceptsCountry('Galatasaray', 'Q55', 'Hakan Şükür'), 'Hakan Şükür Hollandalı değil');
  assert.ok(!acceptsCountry('Galatasaray', 'Q43', 'Sneijder'), 'Sneijder Türk değil');
  assert.ok(!acceptsCountry('Galatasaray', 'Q43', 'Quaresma'), 'Quaresma Galatasarayda oynamadı');
});

test('ülke modu: kariyerini tek kulüpte geçirenler de cevaptır (Totti, Pelé, Maldini)', () => {
  assert.ok(acceptsCountry('AS Roma', 'Q38', 'Totti'));
  assert.ok(acceptsCountry('Santos FC', 'Q155', 'Pelé'));
  assert.ok(acceptsCountry('A.C. Milan', 'Q38', 'Maldini'));
});

test('ülke modu: ülkeler oyuncu sayısına göre sıralı ve takma adlı', () => {
  assert.ok(data.countries.length > 100, 'yeterince ülke olmalı');
  const pops = data.countries.map((c) => c.pop);
  assert.deepEqual(pops, [...pops].sort((a, b) => b - a), 'popülerlik sırası bozulmamalı');
  // Türkçe aramada takma adlar bulunmalı
  const abd = data.countries.find((c) => c.aliases?.includes('ABD'));
  assert.equal(abd?.name, 'Amerika Birleşik Devletleri');
  const sscb = data.countries.find((c) => c.aliases?.includes('SSCB'));
  assert.ok(sscb, 'SSCB takma adı olmalı');
});

// Spor ulusalitesi (P1532) regresyonu: Kaká'nın İtalyan, Messi'nin İtalyan/İspanyol
// pasaportu var (P27'de görünüyor) ama oyun açısından Brezilyalı / Arjantinli sayılırlar.
test('ülke modu: spor ulusalitesi yasal vatandaşlığa tercih edilir (Kaká, Messi, Di María)', () => {
  assert.ok(acceptsCountry('Real Madrid CF', 'Q155', 'Kaká'), 'Kaká Brezilyalı olmalı');
  assert.ok(!acceptsCountry('A.C. Milan', 'Q38', 'Kaká'), 'Kaká İtalyan sayılmamalı');
  assert.ok(!acceptsCountry('Real Madrid CF', 'Q29', 'Kaká'), 'Kaká İspanyol sayılmamalı');
  assert.ok(acceptsCountry('Paris Saint-Germain', 'Q414', 'Di María'), 'Di María Arjantinli olmalı');
  assert.ok(!acceptsCountry('Paris Saint-Germain', 'Q38', 'Di María'), 'Di María İtalyan sayılmamalı');
  assert.ok(acceptsCountry('FC Barcelona', 'Q414', 'Messi'), 'Messi Arjantinli olmalı');
  assert.ok(!acceptsCountry('FC Barcelona', 'Q38', 'Messi'), 'Messi İtalyan sayılmamalı');
  assert.ok(!acceptsCountry('FC Barcelona', 'Q29', 'Messi'), 'Messi İspanyol sayılmamalı');
  // Milli takımı olmayanlar da P27'den milliyetleriyle cevap olabilir
  assert.ok(
    data.players.filter((p) => p.countries.length).length > data.players.length * 0.8,
    'oyuncuların çoğu bir ülkeye bağlı olmalı',
  );
});

// ---------- Kulüp adları (Ortak takım modu) ----------

test('kulüpler günlük adlarıyla kabul edilir', () => {
  const says = (text, name) => { const i = data.clubs.findIndex((c) => c.name === name); assert.ok(i >= 0, name); return data.matchClub(text, [i]) === i; };
  for (const [text, name] of [['roma', 'AS Roma'], ['Lazio', 'SS Lazio'], ['schalke', 'FC Schalke 04'], ['bremen', 'SV Werder Bremen'],
    ['Fener', 'Fenerbahçe'], ['GS', 'Galatasaray'], ['trabzon', 'Trabzonspor'], ['beşiktaş', 'Beşiktaş'], ['man city', 'Manchester City FC']]) {
    assert.ok(says(text, name), `${text} -> ${name}`);
  }
  assert.ok(!says('manchester', 'Manchester City FC'), 'iki kulübün paylaştığı kelime en ünlüsünü gösterir');
  assert.ok(!says('madrid', 'Atlético Madrid'));
  assert.ok(!says('inter', 'A.C. Milan'));
});

test('aynı adlı kulüpler birbirinden ayrılır', () => {
  const names = data.clubs.map((c) => c.name);
  assert.equal(new Set(names).size, names.length, 'iki kulüp aynı adla görünmemeli');
  assert.equal(data.clubs.find((c) => c.name === 'Liverpool FC').country, 'Birleşik Krallık');
  assert.ok(names.includes('Liverpool FC (Uruguay)'));
});

// ---------- Elle düzeltmeler ----------

test('elle düzeltmeler (overrides.json) veriye işlenmiş', () => {
  const { add, remove } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'overrides.json'), 'utf8'));
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'football.json'), 'utf8'));
  const clubsOf = new Map(raw.players.map((p) => [p.id, new Set(p.clubs.map((i) => raw.clubs[i].id))]));
  for (const [p, ids] of Object.entries(add)) for (const c of ids) assert.ok(clubsOf.get(p)?.has(c), `${p} oyuncusuna ${c} eklenmeli: npm run build-data`);
  for (const [p, ids] of Object.entries(remove)) for (const c of ids) assert.ok(!clubsOf.get(p)?.has(c), `${p} oyuncusundan ${c} silinmeli: npm run build-data`);
});

test('kulüp kayıtları: bilinen kariyerler doğru', () => {
  assert.ok(accepts('AFC Ajax', 'Juventus FC', 'van der Sar'));
  assert.ok(accepts('Sakaryaspor', 'Galatasaray', 'Hakan Şükür'));
  assert.ok(accepts('Olympique de Marseille', 'Manchester United FC', 'Cantona'));
  assert.ok(!accepts('Juventus FC', 'A.S. Varese 1910', 'Trapattoni'), 'Trapattoni Juventus forması giymedi, orada teknik direktördü');
  assert.ok(!accepts('AFC Ajax', 'FC Barcelona', 'Romário'));
});

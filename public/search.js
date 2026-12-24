// Takım, ülke ve oyuncu listeleri ile bunların araması. Listeler sunucudan bir kez yüklenir.

import { normalize } from './normalize.js';
import { wordsIn } from './words.js';

export let clubs = [];      // [{id, name, country, kit, keys}] popülerlik sırasıyla
export let countries = [];  // [{id, name, keys}] oyuncu sayısına göre popülerlik sırasıyla
let playerNames = [];       // popülerlik sırasıyla tüm oyuncu isimleri
let playerKeys = null;      // playerNames'in normalize edilmiş hâli

const getJson = async (url) => (await fetch(url, { cache: 'no-cache' })).json();

export async function loadClubs() {
  clubs = (await getJson('/api/clubs')).map(([id, name, country, aliases, kit]) => ({
    id, name, country, kit,
    keys: [...new Set([name, ...aliases].map(normalize))],
  }));
}

export async function loadCountries() {
  countries = (await getJson('/api/countries')).map(([id, name, aliases]) => ({
    id, name,
    keys: [...new Set([name, ...aliases].map(normalize))],
  }));
}

export async function loadPlayers() {
  playerNames = await getJson('/api/players');
  // İlk harfte takılma olmasın: isimler boş zamanlarda parça parça hazırlanır
  const keys = [];
  const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 30));
  const step = () => {
    for (let n = 0; n < 4000 && keys.length < playerNames.length; n++) keys.push(normalize(playerNames[keys.length]));
    if (keys.length < playerNames.length) idle(step);
    else playerKeys = keys;
  };
  idle(step);
}

// Ülke araması: 3 = baştan eşleşme, 1 = içerme. Liste popülerlik sırasıyla geldiği
// için aynı puanda sıra korunur. Takma adlar (ABD, SSCB, İngiltere…) da aranır.
export function searchCountries(q) {
  const n = normalize(q);
  if (!n) return countries.slice(0, 8);
  const scored = [];
  for (const c of countries) {
    let s = 0;
    if (c.keys.some((k) => k.startsWith(n))) s = 3;
    else if (n.length >= 3 && c.keys.some((k) => k.includes(n))) s = 1;
    if (s) scored.push([s, c]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, 8).map((x) => x[1]);
}

export function searchClubs(q) {
  const n = normalize(q);
  if (!n) return clubs.filter((c) => c.kit).slice(0, 8); // forması bilinen en ünlü sekiz kulüp
  const scored = [];
  for (const c of clubs) {
    let s = 0;
    for (const k of c.keys) {
      if (k.startsWith(n)) s = Math.max(s, 3);
      else if (k.includes(' ' + n)) s = Math.max(s, 2);
      else if (n.length >= 3 && k.includes(n)) s = Math.max(s, 1);
    }
    if (s) scored.push([s, c]);
    if (scored.length > 400) break;
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, 8).map((x) => x[1]); // aynı puanda popülerlik sırası korunur
}

export const searchClubNames = (q) => (normalize(q).length < 2 ? [] : searchClubs(q).map((c) => c.name));

const nameKeys = () => (playerKeys ??= playerNames.map(normalize)); // hazırlık bitmeden yazıldıysa hemen hesaplanır

// İsim önerisi araması: tüm oyuncu havuzunda (popülerlik sırası korunur).
// 2 = ad ya da soyad başlangıcı ("guler" -> "Arda Güler"), 1 = içerme. Ad ve soyad eşit sayılır ki
// "kluiv" yazınca Patrick Kluivert, tanınmayan Kluiverth'in önünde çıksın.
export function searchPlayers(q) {
  if (!playerNames.length) return [];
  const keys = nameKeys();
  const n = normalize(q);
  if (n.length < 2) return [];
  const hits = [];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    let s = 0;
    if (k.startsWith(n) || k.includes(' ' + n)) s = 2;
    else if (n.length >= 4 && k.includes(n)) s = 1;
    if (s) hits.push([s, i]);
  }
  hits.sort((a, b) => b[0] - a[0] || a[1] - b[1]); // aynı puanda popülerlik sırası
  return hits.slice(0, 8).map((x) => playerNames[x[1]]);
}

// Bilmecede yazılabilecek, verilen harflerle başlayan kelimeler (sunucunun kabul ettiği sözlükle aynı kural).
// Liste ünlüden aza sıralı olduğu için dört kelime bulununca durulur.
export function searchWords(kind, length, prefix) {
  if (!playerNames.length || prefix.length < 2 || prefix.length > length) return [];
  const word = new RegExp(`(?:^| )(${prefix}[a-z]{${length - prefix.length}})(?= |$)`, 'g');
  const found = new Set();
  for (const key of kind === 'club' ? clubs.flatMap((c) => c.keys) : nameKeys()) {
    if (!key.includes(prefix)) continue;
    for (const [, w] of key.matchAll(word)) if (wordsIn(kind, w).length) found.add(w);
    if (found.size >= 4) break;
  }
  return [...found].slice(0, 4);
}

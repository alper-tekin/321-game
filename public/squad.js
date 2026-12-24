// İlk 11 kadrosunun sayfadan bağımsız kuralları: formaların sahadaki yeri, formanın altındaki ad ve aranan soyadı.
// Sunucu (modes/lineup.js) ve tarayıcı ortak kullanır.

import { cleanWord } from './words.js';

export const W = 360, H = 372, TOP = 40, BOTTOM = 26;
// x: 0 sol, 1 sağ; y: 0 kendi kalesi, 1 rakip kale
export const at = (x, y) => [W / 2 + (x - .5) * (W - 6) * (1 - .27 * y), H - BOTTOM - (y * (1.1 - .1 * y)) * (H - TOP - BOTTOM)];

// Kanatların yeri sabittir. Orta şerit sıralara (ROWS) bölünür, bir sıradaki oyuncular sayılarına göre yayılır.
const WING = {
  RB: [.89, .26], LB: [.11, .26], RWB: [.9, .4], LWB: [.1, .4], RM: [.9, .56], LM: [.1, .56],
  RW: [.87, .78], LW: [.13, .78], RF: [.85, .84], LF: [.15, .84],
};
const ROWS = [['SW', 'CB', 'DF'], ['DM'], ['CM', 'MF'], ['AM'], ['SS'], ['CF', 'FW']];
const ROW_Y = [.19, .38, .5, .7, .78, .93];
const GAP = .172; // iki sıra arasında forma ve altındaki ad için gereken en az boşluk
const SPREAD = [[], [.5], [.68, .32], [.76, .5, .24], [.86, .62, .38, .14], [.88, .69, .5, .31, .12], [.92, .75, .58, .42, .25, .08]];

// Yalnız mevkilere bakar: isimler açıldıkça formalar yer değiştirmez
export function spots(players) {
  const rows = ROWS.map((names, k) => ({ y: ROW_Y[k], who: players.filter((p) => names.includes(p.pos)) })).filter((r) => r.who.length);
  // Libero iki stoperin arasında durur
  const back = rows[0].who, libero = back.findIndex((p) => p.pos === 'SW');
  if (libero >= 0 && back.length === 3) back.splice(1, 0, ...back.splice(libero, 1));
  // Beşten çok sıra sahaya sığmaz: iki kısa sıra yan yana durur
  while (rows.length > 5) {
    const k = rows.findLastIndex((r, n) => n && r.who.length + rows[n - 1].who.length <= 3);
    if (k < 0) break;
    rows[k - 1].who.push(...rows.splice(k, 1)[0].who);
  }
  rows.forEach((r, k) => { if (k) r.y = Math.max(r.y, rows[k - 1].y + GAP); });
  for (let k = rows.length - 1; k >= 0; k--) rows[k].y = Math.min(rows[k].y, k === rows.length - 1 ? .94 : rows[k + 1].y - GAP);

  const has = (...pos) => players.some((p) => pos.includes(p.pos));
  const wingBack = has('RWB', 'LWB');
  return players.map((p) => {
    if (p.pos === 'GK') return at(.5, .02);
    if (WING[p.pos]) return at(WING[p.pos][0], WING[p.pos][1] + (wingBack && (p.pos === 'RM' || p.pos === 'LM') ? .08 : 0));
    const row = rows.find((r) => r.who.includes(p));
    const n = row.who.length, k = row.who.indexOf(p);
    const x = SPREAD[Math.min(n, 6)][Math.min(k, 5)];
    // Üçlü orta sahanın yanında kanat varsa aralık daralır, ortadaki biraz geride durur
    if (n !== 3 || row.y < .35 || row.y > .66 || !(wingBack || has('RM', 'LM'))) return at(x, row.y);
    return at(.5 + (x - .5) * .84, row.y - (k === 1 ? .05 : 0));
  });
}

// Uzun adda yalnız soyadı yazılır; soyadının parçası olan ekler kalır (Del Piero, van der Sar)
const PARTICLE = /^(van|der|den|de|del|della|di|da|do|dos|das|von|le|la|el|al|ter|ten)$/i;
export function label({ short }) {
  if (short.length <= 15) return short;
  const words = short.split(' ');
  let from = words.length - 1;
  while (from > 1 && PARTICLE.test(words[from - 1])) from--;
  const surname = words.slice(from).join(' ');
  return surname.length <= 15 ? surname : words.at(-1);
}

// Harf harf aranan soyadı: "Edwin van der Sar" -> sar. Tahtaya sığmayan çift soyadının son parçası aranır.
export function surname(p) {
  const last = label(p).split(' ').at(-1);
  const word = cleanWord(last);
  return word.length > 12 && last.includes('-') ? cleanWord(last.split('-').at(-1)) : word;
}

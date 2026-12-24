// Televizyondaki ilk 11 ekranı gibi perspektifli saha. Bilinmeyen formada yalnızca o maçtaki numara görünür.

import { esc } from './ui.js';

const W = 360, H = 372, TOP = 40, BOTTOM = 26;
// x: 0 sol, 1 sağ; y: 0 kendi kalesi, 1 rakip kale
const at = (x, y) => [W / 2 + (x - .5) * (W - 6) * (1 - .27 * y), H - BOTTOM - (y * (1.1 - .1 * y)) * (H - TOP - BOTTOM)];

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

const line = (...pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${at(x, y).map((v) => v.toFixed(1)).join(' ')}`).join('');
const box = (x1, x2, y1, y2) => `${line([x1, y1], [x1, y2], [x2, y2], [x2, y1])}Z`;
const stripes = Array.from({ length: 10 }, (_, i) => `<path d="${box(0, 1, i / 10, (i + 1) / 10)}" class="${i % 2 ? 'grass' : 'grass alt'}"/>`).join('');
const [cx, cy] = at(.5, .5);
const FIELD = `${stripes}<g class="chalk"><path d="${box(0, 1, 0, 1)}"/><path d="${line([0, .5], [1, .5])}"/><ellipse cx="${cx}" cy="${cy.toFixed(1)}" rx="46" ry="27"/><path d="${box(.22, .78, 0, .15)}"/><path d="${box(.22, .78, .85, 1)}"/><path d="${box(.37, .63, 0, .05)}"/><path d="${box(.37, .63, .95, 1)}"/></g>`;

const SHIRT = 'M-15-15-6-19Q0-14 6-19L15-15 21-4 13 1 12-2V17H-12V-2L-13 1-21-4Z';

function kit([a, b, kind], id) {
  if (kind === 'half') return `<linearGradient id="${id}"><stop offset=".5" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/></linearGradient>`;
  if (kind === 'stripe') return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="-6" x2="6" y1="0" y2="0" spreadMethod="repeat"><stop offset=".5" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/></linearGradient>`;
  if (kind === 'band') return `<linearGradient id="${id}">${[[.34, a], [.34, b], [.66, b], [.66, a]].map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  return `<linearGradient id="${id}"><stop stop-color="${a}"/></linearGradient>`;
}

// Beyaz ve sarı formada numara koyu yazılır
const isLight = ([a, , kind]) => kind === 'plain' && [.299, .587, .114].reduce((sum, w, i) => sum + w * parseInt(a.slice(1 + i * 2, 3 + i * 2), 16), 0) > 178;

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

// open(i): forma açık mı; cls(i): adın rengi (tur sonunda kim buldu); fresh: az önce bulunan
export function pitch(team, { open, cls = () => '', fresh = -1 }) {
  const id = `kit-${team.date}`;
  const where = spots(team.players), light = isLight(team.kit);
  const shirt = (p, i) => `
    <g transform="translate(${where[i].map((v) => v.toFixed(1)).join(' ')})"><g class="shirt ${open(i) ? 'open' : ''} ${light ? 'light' : ''} ${i === fresh ? 'fresh' : ''} ${cls(i)}">
      <path d="${SHIRT}" ${open(i) ? `fill="url(#${id})"` : ''}/><text class="no" y="6">${p.no}</text>${open(i) ? `<text class="who" y="30">${esc(label(p))}</text>` : ''}
    </g></g>`;
  return `<svg class="pitch" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(team.team)} kadrosu: ${team.players.filter((_, i) => open(i)).map((p) => esc(p.name)).join(', ') || 'henüz kimse bulunmadı'}">
    <defs>${kit(team.kit, id)}</defs>${FIELD}${team.players.map(shirt).join('')}</svg>`;
}

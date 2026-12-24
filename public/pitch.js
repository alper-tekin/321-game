// Televizyondaki ilk 11 ekranı gibi perspektifli saha. Bilinmeyen formada yalnızca o maçtaki numara görünür.

import { esc } from './ui.js';

const W = 360, H = 372, TOP = 40, BOTTOM = 26;
// x: 0 sol, 1 sağ; y: 0 kendi kalesi, 1 rakip kale
const at = (x, y) => [W / 2 + (x - .5) * (W - 6) * (1 - .27 * y), H - BOTTOM - (y * (1.1 - .1 * y)) * (H - TOP - BOTTOM)];

// Mevkinin sahadaki yeri. Orta şeritteki mevkiler (null) kaç kişilerse ona göre yayılır.
const SPOT = {
  GK: [.5, .02], SW: [.5, .12], CB: [null, .19], DF: [null, .2], RB: [.88, .26], LB: [.12, .26], RWB: [.9, .4], LWB: [.1, .4],
  DM: [null, .4], CM: [null, .5], MF: [null, .5], RM: [.88, .55], LM: [.12, .55], AM: [null, .7], SS: [null, .78],
  RW: [.85, .8], LW: [.15, .8], RF: [.82, .86], LF: [.18, .86], CF: [null, .93], FW: [null, .9],
};
const SPREAD = [[], [.5], [.66, .34], [.76, .5, .24], [.88, .63, .37, .12], [.9, .7, .5, .3, .1]];

export function spots(players) {
  const seen = {};
  return players.map((p) => {
    const [x, y] = SPOT[p.pos] ?? [null, .5];
    if (x !== null) return at(x, y);
    const all = players.filter((q) => q.pos === p.pos).length;
    seen[p.pos] = (seen[p.pos] ?? 0) + 1;
    return at(SPREAD[Math.min(all, 5)][seen[p.pos] - 1], y);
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
  return `<linearGradient id="${id}"><stop stop-color="${a}"/></linearGradient>`;
}

const label = (p) => (p.short.length > 15 ? p.short.split(' ').pop() : p.short);

// open(i): forma açık mı; cls(i): adın rengi (tur sonunda kim buldu); fresh: az önce bulunan
export function pitch(team, { open, cls = () => '', fresh = -1 }) {
  const id = `kit-${team.date}`;
  const where = spots(team.players);
  const shirt = (p, i) => `
    <g transform="translate(${where[i].map((v) => v.toFixed(1)).join(' ')})"><g class="shirt ${open(i) ? 'open' : ''} ${i === fresh ? 'fresh' : ''} ${cls(i)}">
      <path d="${SHIRT}" ${open(i) ? `fill="url(#${id})"` : ''}/><text class="no" y="6">${p.no}</text>${open(i) ? `<text class="who" y="30">${esc(label(p))}</text>` : ''}
    </g></g>`;
  return `<svg class="pitch" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(team.team)} kadrosu: ${team.players.filter((_, i) => open(i)).map((p) => esc(p.name)).join(', ') || 'henüz kimse bulunmadı'}">
    <defs>${kit(team.kit, id)}</defs>${FIELD}${team.players.map(shirt).join('')}</svg>`;
}

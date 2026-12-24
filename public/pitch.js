// Televizyondaki ilk 11 ekranı gibi perspektifli saha. Bilinmeyen formada yalnızca o maçtaki numara görünür.

import { esc } from './ui.js';
import { H, W, at, label, spots } from './squad.js';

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

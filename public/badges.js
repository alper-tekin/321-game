// Rozetlerin resmi. Kimlikler sunucudaki badges.js ile aynıdır; ad ve açıklama sunucudan gelir.
import { shirt } from './art.js';
const K = '#111111', C = `stroke="${K}" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"`;
const svg = (ic) => `<svg viewBox="0 0 68 68" aria-hidden="true">${ic}</svg>`;
const words = (t, x, y, s, r = K) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${s}" fill="${r}">${t}</text>`;
const cup = (t, r) => svg(`<path d="M17 14H6q0 17 14 19M51 14h11q0 17-14 19" fill="none" ${C}/><path d="M16 6h36v16q0 19-18 21Q16 41 16 22z" fill="${r}" ${C}/><path d="M34 43v9M21 61h26v-7H21z" fill="${r}" ${C}/>${words(t, 34, 31, 21)}`);
const arrows = (n, r) => svg(Array.from({ length: n }, (_, i) => { const h = n === 3 ? 17 : 10.5, y = 61 - i * h; return `<path d="M14 ${y}v-${h - 2}L34 ${y - h - 9}l20 11v${h - 2}L34 ${y - 11}z" fill="${r}" ${C} stroke-width="${n === 3 ? 3.4 : 2.8}"/>`; }).join(''));
const medal = (t, r) => svg(`<path d="M18 3h12l8 23H26zM50 3H38l-8 23h12z" fill="#d2122e" ${C}/><circle cx="34" cy="44" r="20" fill="${r}" ${C}/>${words(t, 34, 51, 19)}`);
export const BADGES = {
  'ilk-mac': svg(`<path d="M8 24h54v13H45a17 17 0 1 1-33-4L8 31z" fill="#ffd21f" ${C}/><circle cx="29" cy="41" r="7" fill="${K}"/><path d="M27 16V7M39 16l5-8M15 16l-5-8" fill="none" ${C}/>`),
  'ilk-galibiyet': cup('1', '#ffd21f'),
  'dereceli': svg(`<path d="M34 4q14 7 27 5v24q0 21-27 31Q7 54 7 33V9q13 2 27-5z" fill="#1555b5" ${C}/><path d="M34 16 20 31h8v17h12V31h8z" fill="#fff" ${C}/>`),
  'seri-3': arrows(3, '#23a455'),
  'seri-5': arrows(5, '#f3a23c'),
  'galibiyet-10': cup('10', '#cfd4da'),
  'galibiyet-50': cup('50', '#ffd21f'),
  'cok-yonlu': svg(`<rect x="5" y="5" width="58" height="58" rx="6" fill="#fff" ${C}/>${['#d2122e', '#1555b5', '#ffd21f', '#23a455', '#f3a23c', '#fff', '#1555b5', '#23a455', '#d2122e'].map((r, i) => `<rect x="${10 + (i % 3) * 17}" y="${10 + Math.floor(i / 3) * 17}" width="14" height="14" rx="2" fill="${r}" stroke="${K}" stroke-width="2"/>`).join('')}`),
  'makine': svg(`<path d="M34 14V6" ${C}/><circle cx="34" cy="6" r="4" fill="#d2122e" ${C}/><rect x="4" y="29" width="60" height="16" rx="4" fill="#85888d" ${C}/><rect x="11" y="15" width="46" height="45" rx="8" fill="#cfd4da" ${C}/><path d="m20 27 9 9m0-9-9 9M39 27l9 9m0-9-9 9M22 50h24" fill="none" ${C}/>`),
  'gol-yemeden': svg(`<path d="M20 64V46L8 34q-3-6 3-7l9 6V13q1-5 6-4l1 3V8q2-5 8-3l1 5q5-4 9 1v4q6-3 8 3v26q0 8-5 12v8z" fill="#23a455" ${C}/><path d="M27 12v17M36 10v19M45 13v16" fill="none" ${C}/><path d="M20 54h28v10H20z" fill="#fff" ${C}/>`),
  'tam-kadro': svg(`<g transform="translate(2 1)">${shirt('#d2122e', [], '11')}</g>`),
  'elo-1100': medal('1100', '#cfd4da'),
  'elo-1200': medal('1200', '#ffd21f'),
};

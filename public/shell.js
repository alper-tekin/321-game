// Bütün ekranlarda duran parçalar: soldaki oyun listesi ve araç düğmeleri.

import { $, fill, onAction } from './ui.js';
import { MODES } from './modes.js';
import { PICTURES } from './art.js';
import { toggleTheme } from './theme.js';

let onGame = () => {};
onAction({ game: (id) => onGame(id), theme: toggleTheme });

// pick(id): listeden oyun seçilince; off: seçilemez (misafir); ratings: hesap ekranında oyunların Elo'su (Genel de eklenir)
export function gameList(selected, pick, { off = false, general = false, ratings = null } = {}) {
  onGame = pick;
  const side = (id) => (ratings ? `<small>${ratings(id)}</small>` : '');
  $('.liste').classList.toggle('dokuzdan', general || !!ratings);
  fill('.liste', (general ? `<button type="button" data-do="game" data-v="all"><span class="harfsiz" aria-hidden="true">Elo</span><b>Genel</b>${side('all')}</button>` : '')
    + MODES.map((m) => `<button type="button" data-do="game" data-v="${m.id}">${PICTURES[m.id]}<b>${m.name}</b>${side(m.id)}</button>`).join(''));
  for (const b of $('.liste').children) {
    b.disabled = off;
    if (selected === null) b.removeAttribute('aria-pressed');
    else b.setAttribute('aria-pressed', b.dataset.v === selected);
  }
}

const ICONS = {
  games: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  board: '<path d="M4 20v-7h5v7M9.500 20V5h5v15M15 20v-10h5v10M2.500 20h19"/>',
  person: '<circle cx="12" cy="8" r="4.200"/><path d="M4 21q1-7 8-7t8 7"/>',
  theme: '<path d="M12 3a9 9 0 1 0 0 18c2 0 2-1.500 1.500-2.500-.8-1.700.3-3 2-3H18a3 3 0 0 0 3-3C21 7 17 3 12 3z"/><path d="M7.500 11h.01M11 7.500h.01M15.500 8.500h.01"/>',
  leave: '<path d="M14 4H5v16h9M10 12h11M17 8l4 4-4 4"/>',
};
export const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

// Araç düğmesi: [simge, yazı, data-do, data-v, aria-label]
export const toolbar = (items) => fill('.arac', items.filter(Boolean).map(([pic, text, act, value, label]) => `<button type="button" data-do="${act}"${value === undefined ? '' : ` data-v="${value}"`}${label ? ` aria-label="${label}"` : ''}${act === 'theme' ? ' data-tema' : ''} class="${pic === 'person' ? 'kisi' : ''}">${icon(pic)}${text}</button>`).join(''));
export const THEME = ['theme', 'Tema', 'theme', undefined, 'Renkleri değiştir'];

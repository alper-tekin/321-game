// İlk 11: sahadaki formaya dokunulur, o futbolcunun soyadı harf harf aranır; bulunan isim formanın altına oturur.

import { $, esc, fill, onAction } from './ui.js';
import { H, W, label, spots } from './squad.js';
import { GRASS, clubShirt, kitShirt } from './art.js';
import { aim, drawLetters, letterBoard, warning } from './letters.js';

let open = null;    // seçili forma (kadrodaki sıra); null: saha görünür
let round = null;   // seçim hangi turda yapıldı
let closing = null; // ismi bulunca ya da hak bitince sahaya dönüş
let last = null;    // { state, send }

function choose(i) {
  clearTimeout(closing);
  closing = null;
  open = i;
  draw();
}
onAction({ shirt: (v) => { if (!closing) choose(Number(v)); }, field: () => choose(null) });

export function drawLineup(state, send) {
  if (round !== `${state.code}:${state.round}`) { round = `${state.code}:${state.round}`; clearTimeout(closing); closing = null; open = null; }
  last = { state, send };
  draw();
}

function draw() {
  const { state, send } = last;
  const team = state.lineup;
  if (!team || state.phase !== 'lineup') return;
  if (open === null) {
    aim(null);
    fill('#sor', header(team));
    return fill('#tahta', field(team));
  }
  const p = team.players[open], rows = team.tries[open], shirt = open;
  const found = team.mine.includes(open), out = !found && rows.length >= team.maxTries;
  aim({ key: `${round}:${open}`, length: p.length, rows, tries: found ? rows.length : team.maxTries, submit: (word) => send({ t: 'letters', shirt, word }), draw });
  fill('#sor', `${p.no} numaranın soyadı`);
  fill('#tahta', letterBoard('ilk', `<div class="ustbilgi"><button type="button" class="geri" data-do="field"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H5m6-7-7 7 7 7"/></svg>Sahaya dön</button><p role="status" id="durum"></p><svg class="nofo" viewBox="0 0 64 62" aria-hidden="true">${kitShirt(team.kit, String(p.no))}</svg></div>`));
  fill('#durum', found ? 'Buldun' : out ? 'Deneme hakkın bitti' : esc(warning() || `${p.length} harf, ${team.maxTries - rows.length} hakkın kaldı`));
  drawLetters();
  if (found || out) closing ??= setTimeout(() => choose(null), 900); // sonucu görecek kadar bekle
}

export const header = (t) => `<span class="macbas"><span>${clubShirt(t)}${esc(t.team)}</span><strong>${esc(t.score || '–')}</strong><span>${clubShirt(null)}${esc(t.opponent)}</span></span><small>${esc(t.game)} ${esc(t.date.slice(0, 4))}</small>`;

function tag(p, rows, max) {
  const known = Array.from({ length: p.length }, (_, n) => rows.find((r) => r.marks[n] === 'g')?.word[n]);
  return `<span class="et"><b>${known.map((c) => (c ? c.toUpperCase() : '<i></i>')).join('')}</b><em class="${rows.length >= max ? 'bitti' : ''}">${rows.length}</em></span>`;
}

// Tur sürerken bulunan isimler ve denemeler; tur bitince bütün isimler, kimin bulduğunun rengiyle
export function field(team) {
  const where = spots(team.players), done = !!team.theirs;
  return `<div class="alan kadrom">${GRASS}${team.players.map((p, i) => {
    const mine = team.mine.includes(i), theirs = team.theirs?.includes(i), rows = team.tries[i], out = rows.length >= team.maxTries;
    const cls = done ? (mine && theirs ? 'iki11' : mine ? 'ben' : theirs ? 'o' : 'kayip') : mine ? `acik ${i === team.mine.at(-1) ? 'yeni' : ''}` : out ? 'bosa' : '';
    const inner = `<svg viewBox="0 0 64 62" aria-hidden="true">${kitShirt(team.kit, String(p.no))}</svg>${p.short ? `<span class="et ad">${esc(label(p))}</span>` : tag(p, rows, team.maxTries)}`;
    const at = `style="left:${(where[i][0] / W * 100).toFixed(1)}%;top:${(where[i][1] / H * 100).toFixed(1)}%"`;
    return done || mine || out ? `<div class="oyuncu ${cls}" ${at}>${inner}</div>`
      : `<button type="button" class="oyuncu" data-do="shirt" data-v="${i}" ${at} aria-label="${p.no} numara, ${p.length} harf, ${rows.length} deneme">${inner}</button>`;
  }).join('')}</div>`;
}

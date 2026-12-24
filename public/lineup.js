// İlk 11 ekranı: üstte bulunan isim sayıları, ortada o maçın forma numaralarıyla boş saha. Bulunan isim yerine oturur.
import { $, answerForm, app, bindAnswerForm, esc, fill, hasMouse, shakeForm } from './ui.js';
import { searchPlayers } from './search.js';
import { pitch } from './pitch.js';

let seen = 0; // son gösterilen notun sırası: yanlış cevap bir kez sallanır

function title(team) {
  const date = new Date(`${team.date}T12:00`).toLocaleDateString('tr-TR', { dateStyle: 'long' });
  return `<div class="match"><h2>${esc(team.team)}</h2><p>${esc(team.game)}, <span>${esc(team.opponent)} maçı${team.score ? ` (${esc(team.score)})` : ''},</span> ${date}</p></div>`;
}

export function renderLineup({ lineup: team }, same, { head, send }) {
  const { note } = team;
  if (!same) {
    app.innerHTML = `<div class="lineup">${head}${title(team)}
      ${answerForm('Kadrodan bir isim…')}
      <p class="note-line" id="note" role="status"></p><div id="field"></div></div>`;
    bindAnswerForm({ search: searchPlayers, submit: (text) => send({ t: 'guess', text }) });
    if (hasMouse) $('#guess').focus();
    seen = note?.n ?? 0;
  }
  fill('#note', !note ? 'Numaralar o maçtaki forma numaraları.' : note.ok ? `<b class="me">${esc(note.text)}</b>` : esc(note.text));
  if (note && note.n !== seen) {
    seen = note.n;
    if (!note.ok) shakeForm();
  }
  fill('#field', pitch(team, { open: (i) => team.mine.includes(i), fresh: team.mine.at(-1) }));
}

// Tur sonu: bütün isimler açılır, rengi kimin bulduğunu gösterir
export function finalPitch(team) {
  const cls = (i) => (team.mine.includes(i) ? (team.theirs.includes(i) ? 'both' : 'me') : team.theirs.includes(i) ? 'rival' : 'missed');
  const missed = team.players.some((_, i) => cls(i) === 'missed');
  return title(team) + pitch(team, { open: () => true, cls }) + (missed ? '<p class="center muted small">Soluk olanları kimse bulamadı.</p>' : '');
}

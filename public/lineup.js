import { $, answerForm, app, bindAnswerForm, esc, hasMouse } from './ui.js';
import { searchPlayers } from './search.js';
import { pitch } from './pitch.js';

function title(team) {
  const date = new Date(team.date + 'T12:00').toLocaleDateString('tr-TR', { dateStyle: 'long' });
  const rival = team.opponent ? ` · rakip ${esc(team.opponent)}${team.score ? ` (${esc(team.score)})` : ''}` : '';
  return `<div class="match"><h2>${esc(team.team)}</h2><p>${esc(team.game)}${rival} · ${date}</p></div>`;
}

export function renderLineup({ lineup: team }, same, { head, send }) {
  if (!same) {
    app.innerHTML = `<div class="lineup">${head}${title(team)}
      <div id="progress"></div>${answerForm('Kadrodan bir isim…')}
      <p class="note-line" id="note" role="status"></p><div id="field"></div></div>`;
    bindAnswerForm({ search: searchPlayers, submit: text => send({ t: 'guess', text }) });
    if (hasMouse) $('#guess').focus();
  }
  $('#progress').innerHTML = `<b class="me">Sen ${team.mine.length}/11</b> · <b class="rival">Rakip ${team.count}/11</b>`;
  $('#note').textContent = team.note || '90 saniyede en çok ismi bul. Soyadı yeterli.';
  const field = $('#field');
  if (field.dataset.count !== String(team.mine.length)) {
    field.dataset.count = team.mine.length;
    field.innerHTML = pitch(team, { open: i => team.mine.includes(i), fresh: team.mine.at(-1) });
  }
}

export function finalPitch(team) {
  const cls = i => team.mine.includes(i) ? (team.theirs.includes(i) ? 'both' : 'me')
    : team.theirs.includes(i) ? 'rival' : 'missed';
  return title(team) + pitch(team, { open: () => true, cls }) +
    '<p class="center small"><b class="me">Sen</b> · <b class="rival">Rakip</b> · <b class="both-name">İkiniz</b> · Beyaz kalanları kimse bulamadı.</p>';
}

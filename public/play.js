// Yeni modların ekranları: Kariyer ve Ortak takım ipuçları, Zincir, XOX, Wordle tarzı bilmece.
// Ekran tur başında bir kez kurulur, sonraki durumlarda yalnızca değişen parçalar yenilenir (yazılan metin silinmez).

import { $, answerForm, app, bindAnswerForm, esc, logoImg, toast } from './ui.js';
import { searchPlayers, searchWords } from './search.js';
import { finalPitch } from './lineup.js';
import { normalize } from './normalize.js';

const rivalOf = (state) => state.players.find((p) => p.id !== state.you);
const whoClass = (state, id) => (id === state.you ? 'me' : 'rival');

// İçerik değişmediyse DOM'a dokunmaz; animasyonlar boş yere yeniden başlamaz
function fill(sel, html) {
  const el = $(sel);
  if (el && el.lastHtml !== html) { el.lastHtml = html; el.innerHTML = html; }
}

function turnLine(state, turn, mine) {
  return turn === state.you
    ? `<b class="my-turn">${mine}</b>`
    : `<span class="spinner"></span> ${esc(rivalOf(state).name)} düşünüyor…`;
}

// ---------- Kariyer ve Ortak takım: tahmin ekranının üstündeki soru ----------

// club: tur bitince boş armaya oturan ortak takım
export function clue(state, club) {
  if (state.career) {
    const { clubs, country } = state.career;
    return `
      <div class="career">
        ${clubs.map((c) => (c
          ? `<div class="career-club">${logoImg(c.logo, 'club-logo')}<span>${esc(c.name)}</span></div>`
          : '<div class="career-club closed" aria-label="Henüz açılmadı">?</div>')).join('')}
      </div>
      <p class="center clue-hint">${country ? `Ülkesi: <b>${esc(country)}</b>` : '<span class="muted">Son ipucu: ülkesi</span>'}</p>`;
  }
  const { players, hint } = state.common;
  const card = (p) => `<div class="club-card"><span class="name">${esc(p.name)}</span><span class="muted small">${esc(p.country ?? '')}</span></div>`;
  return `
    <div class="versus">${card(players[0])}<span class="slot crest ${club ? 'filled' : ''}">${club ? logoImg(club.logo, 'badge') : '?'}</span>${card(players[1])}</div>
    <p class="center clue-hint">${hint ? `İpucu: <b>${esc(hint)}</b> takımı` : '<span class="muted">Hangi takımda ikisi de oynadı?</span>'}</p>`;
}

// ---------- Zincir ----------

const chainClubs = (c) => c.clubs.map((k) => `<span class="chip ${k.open ? '' : 'burned'}">${logoImg(k.logo, 'logo-xs')}${esc(k.name)}</span>`).join('');

const chainLinks = (state, max) => [...state.chain.links].reverse().slice(0, max).map((l) => `
  <div class="link-row ${l.by ? whoClass(state, l.by) : ''}">
    <b>${esc(l.name)}</b>${l.club ? `<span class="muted small">${esc(l.club)}</span>` : '<span class="muted small">başlangıç</span>'}
  </div>`).join('');

export function renderChain(state, same, { head, send }) {
  const { chain } = state;
  const mine = chain.turn === state.you;
  if (!same) {
    app.innerHTML = `
      ${head}
      <div class="card stack center" id="chain-now"></div>
      <div class="status-line" id="turn"></div>
      ${answerForm('Futbolcu adı…')}
      <p class="note-line" id="chain-note" role="status"></p>
      <div class="chain-links" id="chain-links"></div>`;
    bindAnswerForm({ search: searchPlayers, submit: (text) => { send({ t: 'say', text }); } });
  }
  fill('#chain-now', `<p class="muted small">Yanmamış kulüplerinden birinde oynamış birini söyle</p><div class="big-name">${esc(chain.name)}</div><div class="chips">${chainClubs(chain)}</div>`);
  fill('#turn', turnLine(state, chain.turn, 'Sıra sende'));
  fill('#chain-note', esc(chain.note ?? ''));
  fill('#chain-links', chainLinks(state));
  $('#guess').placeholder = mine ? 'Futbolcu adı…' : 'Rakibin sırası';
  setTurn(mine, true);
}

// Sıra bende değilken form kapanır; sıra gelince (istenirse) imleç hazır olur
function setTurn(mine, focus) {
  const input = $('#guess');
  const was = input.dataset.on === '1';
  input.disabled = $('#guess-send').disabled = !mine;
  input.dataset.on = mine ? '1' : '';
  if (mine !== was) input.value = '';
  if (mine && !was) {
    if (focus) input.focus({ preventScroll: true });
    navigator.vibrate?.(60);
  }
}

// ---------- XOX ----------

let picked = null; // seçili kutu
let pickedFor = null; // seçim hangi tur ve sıra için yapıldı

function boardHtml(state, examples) {
  const { rows, cols, cells, line, turn } = state.grid;
  const playing = state.phase === 'grid' && turn === state.you;
  const at = playing && !examples && picked !== null ? [Math.floor(picked / 3), picked % 3] : [];
  const dir = line && { 1: 'row', 3: 'col', 4: 'down', 2: 'up' }[line[1] - line[0]];
  const headCell = (h, on) => `<div class="head ${on ? 'on' : ''}">${h.logo ? logoImg(h.logo, 'head-logo') : h.kind === 'country' ? '<span class="head-flag">🌍</span>' : ''}<span>${esc(h.name)}</span></div>`;
  const cell = (i) => {
    const c = cells[i];
    const where = `${rows[Math.floor(i / 3)].name} ve ${cols[i % 3].name}`;
    if (c) return `<div class="cell ${whoClass(state, c.by)} ${line?.includes(i) ? `won ${dir}` : ''}" aria-label="${esc(where)}: ${esc(c.name)}"><i>${c.by === state.players[0].id ? 'X' : 'O'}</i><span>${esc(c.name)}</span></div>`;
    if (examples) return `<div class="cell example">${examples[i].map((n) => `<span>${esc(n)}</span>`).join('')}</div>`;
    return `<button class="cell ${picked === i ? 'picked' : ''}" data-cell="${i}" ${playing ? '' : 'disabled'} aria-label="${esc(where)}, boş kutu" aria-pressed="${picked === i}"></button>`;
  };
  return `<div class="board"><div></div>${cols.map((c, x) => headCell(c, x === at[1])).join('')}${rows.map((r, y) => headCell(r, y === at[0]) + [0, 1, 2].map((x) => cell(y * 3 + x)).join('')).join('')}</div>`;
}

function lastMove(state) {
  const { last } = state.grid;
  if (!last) return '';
  const mine = last.by === state.you;
  if (!last.text) return mine ? 'Süren doldu, sıra geçti.' : `${esc(rivalOf(state).name)} süreyi doldurdu.`;
  return `<b class="${whoClass(state, last.by)}">${mine ? 'Sen' : esc(rivalOf(state).name)}</b>: ${last.ok ? `${esc(last.text)} ✓` : `<s>${esc(last.text)}</s> ${esc(last.note)}`}`;
}

let gridState = null; // tıklama dinleyicisi tur boyunca aynı kalır, durumu buradan okur

function drawBoard() {
  const { grid, you } = gridState;
  const where = picked === null ? null : `${grid.rows[Math.floor(picked / 3)].name} + ${grid.cols[picked % 3].name}`;
  fill('#board', boardHtml(gridState));
  fill('#turn', turnLine(gridState, grid.turn, where ? esc(where) : 'Sıra sende: bir kutu seç'));
  $('#guess').placeholder = grid.turn !== you ? 'Rakibin sırası' : where ? 'İkisine de uyan futbolcu…' : 'Önce bir kutu seç…';
}

export function renderGrid(state, same, { head, send }) {
  const turnKey = `${state.round}:${state.deadline}`;
  if (pickedFor !== turnKey) { picked = null; pickedFor = turnKey; }
  gridState = state;
  if (!same) {
    app.innerHTML = `
      ${head}
      <div id="board"></div>
      <div class="status-line" id="turn"></div>
      ${answerForm('Önce bir kutu seç…')}
      <p class="note-line" id="last" role="status"></p>`;
    bindAnswerForm({
      search: searchPlayers,
      submit(text) {
        if (picked === null) { toast('Önce tahtadan bir kutu seç.'); return false; }
        send({ t: 'mark', cell: picked, text });
        return false; // isim bulunamazsa düzeltilebilsin; sıra geçince kutu zaten temizlenir
      },
    });
    $('#board').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cell]');
      if (!btn) return;
      picked = Number(btn.dataset.cell);
      drawBoard();
      $('#guess').focus();
    });
  }
  drawBoard();
  fill('#last', lastMove(state));
  setTurn(state.grid.turn === state.you, false); // önce kutu seçilir, odak o zaman verilir
}

// ---------- Wordle tarzı bilmece ----------

const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const MARK_NAME = { g: 'yerinde', y: 'başka yerde', x: 'yok' };
let typed = '';
let current = null; // klavye dinleyicisinin kullandığı son durum ve gönderici

const tile = (ch, mark) => `<span class="tile ${mark ? `m-${mark}` : ch ? 'typed' : ''}" ${mark ? `aria-label="${ch}, ${MARK_NAME[mark]}"` : ''}>${esc(ch.toUpperCase())}</span>`;

function wordBoard({ length, tries, mine }, live) {
  const rows = Array.from({ length: tries }, (_, r) => {
    const row = mine[r];
    const text = row ? row.word : live && r === mine.length ? typed : '';
    return `<div class="tiles">${Array.from({ length }, (_, i) => tile(text[i] ?? '', row?.marks[i])).join('')}</div>`;
  });
  return `<div class="wordle" style="--n:${length}">${rows.join('')}</div>`;
}

const miniBoard = ({ length, tries, theirs }) => `<div class="mini" style="--n:${length}" aria-hidden="true">${Array.from({ length: tries }, (_, r) => Array.from({ length }, (_, i) => `<i class="${theirs[r] ? `m-${theirs[r].marks[i]}` : ''}"></i>`).join('')).join('')}</div>`;

function keyboard({ mine }) {
  const best = {}; // harfin bilinen en iyi durumu
  for (const { word, marks } of mine) [...word].forEach((ch, i) => { if (!best[ch] || marks[i] === 'g' || (marks[i] === 'y' && best[ch] === 'x')) best[ch] = marks[i]; });
  const key = (k, label = k.toUpperCase(), cls = '') => `<button type="button" class="key ${cls} ${best[k] ? `m-${best[k]}` : ''}" data-key="${k}"${best[k] ? ` aria-label="${k}, ${MARK_NAME[best[k]]}"` : ''}>${label}</button>`;
  return KEYS.map((row, i) => `<div class="keys">${i === 2 ? key('enter', 'Gönder', 'wide') : ''}${[...row].map((k) => key(k)).join('')}${i === 2 ? key('back', '⌫', 'wide') : ''}</div>`).join('');
}

function press(k) {
  const { state, send } = current;
  const { kind, length, mine, tries } = state.wordle;
  if (mine.length >= tries) return;
  if (k === 'back') typed = typed.slice(0, -1);
  else if (k === 'enter') {
    if (typed.length < length) return toast(`${length} harfli bir kelime yaz.`);
    return send({ t: 'word', word: typed });
  } else if (typed.length < length) typed += k;
  fill('#word-board', wordBoard(state.wordle, true));
  fill('#word-suggest', searchWords(kind, length, typed).filter((w) => w !== typed).map((w) => `<button type="button" class="chip" data-word="${w}">${w.toUpperCase()}</button>`).join(''));
}

document.addEventListener('keydown', (e) => {
  if (current?.state.phase !== 'wordle' || !$('#word-board') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Enter' && e.target.closest?.('button')) return; // odaktaki düğmenin kendi tıklaması çalışsın
  const k = e.key === 'Enter' ? 'enter' : e.key === 'Backspace' ? 'back' : e.key.length === 1 ? normalize(e.key) : '';
  if (!/^([a-z]|enter|back)$/.test(k)) return;
  e.preventDefault();
  press(k);
});

export function renderWordle(state, same, { head, send }) {
  const w = state.wordle;
  const rival = rivalOf(state);
  if (!same || current?.state.wordle?.mine.length !== w.mine.length) typed = ''; // kelime kabul edildi ya da yeni tur
  current = { state, send };
  if (!same) {
    app.innerHTML = `
      ${head}
      <div class="wordle-top"><div id="mini"></div><div id="word-hints"></div></div>
      <div id="word-board"></div>
      <div class="chips" id="word-suggest"></div>
      <div class="kb" id="kb"></div>`;
    $('#kb').addEventListener('click', (e) => { const b = e.target.closest('[data-key]'); if (b) press(b.dataset.key); });
    $('#kb').addEventListener('mousedown', (e) => e.preventDefault()); // odak düğmede kalıp Enter'ı yutmasın
    $('#word-suggest').addEventListener('click', (e) => {
      const b = e.target.closest('[data-word]');
      if (b) { typed = b.dataset.word; press('enter'); fill('#word-board', wordBoard(current.state.wordle, true)); }
    });
  }
  const out = w.mine.length >= w.tries;
  fill('#mini', `${miniBoard(w)}<span class="small rival-name">${esc(rival.name)} ${w.theirs.length}/${w.tries}</span>`);
  fill('#word-hints', `
    <p><b>${w.kind === 'club' ? 'Gizli takım' : 'Gizli futbolcunun soyadı'}</b>: ${w.length} harf</p>
    ${w.hints.map((h) => `<p>${esc(h)}</p>`).join('') || '<p class="muted small">30 saniye sonra ipucu gelecek. Ş=S, Ç=C, Ğ=G.</p>'}
    ${out ? '<p class="muted small">Hakkın bitti, rakip hâlâ arıyor.</p>' : w.theirs.length >= w.tries ? '<p class="small my-turn">Rakibin hakkı bitti, süren kısaldı!</p>' : ''}`);
  fill('#word-board', wordBoard(w, true));
  if (!typed) fill('#word-suggest', '');
  fill('#kb', keyboard(w));
}

// ---------- Tur sonucu ----------

// Moda göre başlık ve açıklama; null dönerse app.js'teki ortak metin kullanılır
export function resultText(state) {
  const { result: r, mode } = state;
  const won = r.winner === state.you;
  const name = esc(state.players.find((p) => p.id === r.winner)?.name ?? '');
  const line = (mineText, theirs) => (won ? mineText : theirs);
  switch (mode) {
    case 'lineup': return { title: r.winner ? line('Turu aldın! +1', 'Rakip turu aldı') : 'Berabere', sub: 'Bulunan isimler · ' + state.lineup.mine.length + ' – ' + state.lineup.count };
    case 'career': return r.reason === 'timeout' ? { title: 'Süre doldu', sub: `Aranan oyuncu: <b>${esc(r.reveal.name)}</b>` } : null;
    case 'chain':
      return r.reason === 'chainLimit'
        ? { title: 'Zincir bitmedi!', sub: 'En uzun zincire ulaştınız, tur berabere.' }
        : { title: line('Rakip takıldı! +1', 'Süren doldu'), sub: `Zincir: ${r.reveal.total} halka` };
    case 'grid': {
      const end = { line: line('Üçledin.', 'Üçledi.'), full: 'Tahta doldu', stalemate: 'İki taraf da tıkandı' }[r.reason];
      if (!r.winner) return { title: 'Berabere', sub: `${end}, hata sayınız eşit. Kimse puan almadı.` };
      return { title: line('Turu aldın! +1', `${name} turu aldı`), sub: r.reason === 'line' ? end : `${end}, daha az hata yapan kazandı.` };
    }
    case 'wordleClub':
    case 'wordlePlayer':
      return {
        title: r.winner ? line('Sen buldun! +1', `${name} buldu`) : r.reason === 'timeout' ? 'Süre doldu' : 'Kimse bulamadı',
        sub: `Cevap: <b>${esc(r.reveal.word.toUpperCase())}</b> (${esc(r.reveal.name)})`,
      };
    default: return null;
  }
}

export function resultBody(state) {
  const { result: r, mode } = state;
  const names = (title, list) => (list.length ? `<div class="card stack"><h3>${title}</h3><div class="answer-list">${list.map((n) => `<span>${esc(n)}</span>`).join('')}</div></div>` : '');
  switch (mode) {
    case 'lineup': return finalPitch(state.lineup);
    case 'career': return clue(state);
    case 'common': return clue({ ...state, common: { ...state.common, hint: null } }, r.reveal.clubs[0]).replace(/<p class="center clue-hint">.*<\/p>/s, '')
      + `<div class="card stack"><h3>${r.reveal.clubs.length > 1 ? 'Ortak takımlar' : 'Ortak takım'}</h3><div class="chips">${r.reveal.clubs.map((c) => `<span class="chip">${logoImg(c.logo, 'logo-xs')}${esc(c.name)}</span>`).join('')}</div></div>`;
    case 'chain': return names(`${esc(state.chain.name)} için söylenebilirdi`, r.reveal.options)
      + `<div class="card stack"><h3>Son halkalar</h3><div class="chain-links">${chainLinks(state, 5)}</div></div>`;
    case 'grid': return `${boardHtml(state, r.reveal.cells.map((c) => c ?? []))}${r.reveal.cells.some(Boolean) ? '<p class="center muted small">Boş kutularda örnek cevaplar görünüyor.</p>' : ''}`;
    case 'wordleClub':
    case 'wordlePlayer': {
      const board = (who, rows) => `<div class="stack"><p class="center small ${who === 'Sen' ? 'me-name' : 'rival-name'}">${esc(who)}</p>${wordBoard({ ...state.wordle, tries: Math.max(1, rows.length), mine: rows }, false)}</div>`;
      return `<div class="two-boards">${board('Sen', state.wordle.mine)}${board(rivalOf(state).name, state.wordle.theirs)}</div>`;
    }
    default: return null;
  }
}

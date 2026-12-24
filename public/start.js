// Giriş ve oda tek ekrandır: 3 oyununu seç, 2 rakibini seç, 1 başla. Yanda seçilen oyunun bir turu oynar.

import { $, answerForm, app, bindAnswerForm, esc, logoImg, toast } from './ui.js';
import { LEVELS, MODES, modeOf } from './modes.js';
import { bindSample, playSample } from './stage.js';

let tools; // app.js'ten gelir: store, send, create, join
let room;  // odadaysak sunucudaki durum, girişteysek null
const pick = {}; // girişteki seçimler: mode, rival ('friend' | 'bot' | 'code'), level

let invited = new URLSearchParams(location.search).get('oda') || ''; // davet linkindeki oda; girilince ya da oda yoksa silinir
const isBot = () => (room ? room.players.some((p) => p.bot) : pick.rival === 'bot');
const isHost = () => !room || room.host === room.you;
const other = () => room?.players.find((p) => p.id !== room.you);
const current = () => (room ? room.mode : pick.mode);

function fill(sel, html) { // değişmeyen parça yeniden çizilmez: odak ve animasyon korunur
  const el = $(sel);
  if (el.lastHtml !== html) { el.lastHtml = html; el.innerHTML = html; }
}

export function renderStart(state, given) {
  tools = given;
  room = state;
  if (room) invited = '';
  pick.mode ??= MODES.some((m) => m.id === tools.store.get('mode')) ? tools.store.get('mode') : 'grid';
  pick.rival ??= tools.store.get('rival') === 'bot' ? 'bot' : 'friend';
  pick.level ??= LEVELS.some(([id]) => id === tools.store.get('level')) ? tools.store.get('level') : 'medium';
  if (!$('.start')) build();
  draw();
}

// Davet edilen oda kapanmış ya da doluysa normal giriş açılır
export function dropInvite() {
  if (!invited) return;
  invited = '';
  history.replaceState(null, '', '/');
  draw();
}

function build() {
  app.innerHTML = `
    <div class="start">
      <header class="start-head"><p class="brand">3<i>·</i>2<i>·</i>1</p><h1 id="say" aria-live="polite"></h1></header>
      <section class="stage" aria-label="Örnek tur">
        <p class="stage-line" id="rule"></p>
        <div class="scene" id="scene"></div>
        ${answerForm('')}
        <p class="note-line" id="stage-note" role="status"></p>
      </section>
      <div class="steps">
        <div class="step" id="step3"><span class="digit" aria-hidden="true">3</span><div><div id="games"></div><p id="brief" aria-live="polite"></p></div></div>
        <div class="step" id="step2"><span class="digit" aria-hidden="true">2</span><div id="rival"></div></div>
        <div class="step" id="step1"><span class="digit" aria-hidden="true">1</span><div id="go"></div></div>
      </div>
      <section class="recent" id="recent" hidden><h2>Son maçlar</h2><div class="match-list" id="recent-list"></div></section>
    </div>`;
  bindSample(bindAnswerForm);
  $('.steps').addEventListener('click', onClick);
  $('.steps').addEventListener('submit', onSubmit);
}

const segment = (key, label, options, value) => `
  <div class="segment" role="group" aria-label="${label}">${options.map(([v, text]) => `<button type="button" data-${key}="${v}" aria-pressed="${v === value}">${text}</button>`).join('')}</div>`;

function draw() {
  const mode = modeOf(current());
  const rival = other();
  const full = !!rival;
  app.querySelector('.start').dataset.step = room ? (full ? '1' : '2') : '0';
  $('.start').classList.toggle('in-room', !!room);
  $('.start').classList.toggle('by-code', !room && pick.rival === 'code'); // oyunu odayı açan seçer

  fill('#say', !room
    ? (invited ? 'Arkadaşın seni maça çağırdı' : 'Arkadaşınla futbol bilgisi maçı yap')
    : !isHost() ? `${esc(rival?.name)} başlatınca maç açılır`
    : isBot() ? 'Sıradaki oyunu seç'
    : full ? `${esc(rival.name)} geldi, maçı başlat` : 'Kodu arkadaşına gönder');

  // 3: oyun
  $('#step3').hidden = !room && !!invited;
  fill('#games', isHost()
    ? `<div class="games" role="group" aria-label="Oyun">${MODES.map((m) => `<button type="button" data-mode="${m.id}" aria-pressed="${m.id === mode.id}">${m.name}</button>`).join('')}</div>`
    : `<p class="chosen">${mode.name}</p>`);

  fill('#brief', {
    classic: 'İki kulübün ortak oyuncusunu bul.',
    country: 'Takıma ve ülkeye uyan ismi bul.',
    grid: 'Doğru isimlerle üç kutuyu birleştir.',
    career: 'Kulüplerinden futbolcuyu tanı.',
    common: 'İki ismin ortak takımını bul.',
    chain: 'Ortak takımla zinciri sürdür.',
    wordleClub: 'Altı denemede takımı bul.',
    wordlePlayer: 'Altı denemede soyadını bul.',
    lineup: '90 saniyede ilk 11’i tamamla.',
  }[mode.id]);

  // 2: rakip
  $('#step2').hidden = !room && !!invited;
  fill('#rival', !room
    ? `<div class="pair" role="group" aria-label="Rakip">
         ${[['friend', 'Arkadaş'], ['bot', 'Bilgisayar'], ['code', 'Kodum var']].map(([id, text]) => `<button type="button" data-rival="${id}" aria-pressed="${pick.rival === id}">${text}</button>`).join('')}
       </div>${isBot() ? segment('level', 'Bilgisayarın seviyesi', LEVELS, pick.level) : ''}`
    : isBot() ? `<div class="target"><span>Bilgisayar</span>${segment('level', 'Bilgisayarın seviyesi', LEVELS, room.level)}</div>`
    : full ? `<p class="chosen">${esc(rival.name)}</p>`
    : `<p class="code-line"><b>${room.code}</b><span class="status-line"><span class="spinner"></span>Rakip bekleniyor</span></p>`);

  // 1: başla
  const name = tools.store.get('name') || '';
  const nameField = `<input id="name" maxlength="16" autocomplete="nickname" placeholder="Adın" aria-label="Adın" value="${esc(name)}">`;
  const target = room && isHost() ? `<div class="target"><span>Kaç puanda bitsin?</span>${segment('target', 'Kaç puanda bitsin?', room.targets.map((n) => [n, n]), room.target)}</div>` : '';
  fill('#go', room
    ? (!isHost() ? `<p class="status-line left"><span class="spinner"></span>${room.target} puana ulaşan kazanır</p>`
      : `${target}<button type="button" class="primary full" data-do="${full ? 'start' : 'share'}">${full ? 'Maçı başlat' : `Davet linkini ${navigator.share ? 'gönder' : 'kopyala'}`}</button>`)
    : invited ? `<form>${nameField}<input type="hidden" id="code" value="${esc(invited)}"><button class="primary">Odaya gir</button></form>`
    : pick.rival === 'code' ? `<form>${nameField}<input id="code" class="code" inputmode="numeric" maxlength="4" placeholder="Kod" aria-label="Oda kodu"><button class="primary">Katıl</button></form>`
    : isBot() ? '<form><button class="primary full">Maçı başlat</button></form>'
    : `<form>${nameField}<button class="primary">Arkadaşını çağır</button></form>`);

  if ($('.stage').dataset.mode !== mode.id) {
    $('.stage').dataset.mode = mode.id;
    fill('#rule', mode.line);
    playSample(mode.id);
  }
  $('#recent').hidden = !!room || !$('#recent-list').childElementCount;
}

function choose(change) {
  if (room) return tools.send({ t: 'settings', ...change });
  Object.assign(pick, change);
  for (const [k, v] of Object.entries(change)) tools.store.set(k, v);
  draw();
}

async function share() {
  const url = `${location.origin}/?oda=${room.code}`;
  try {
    if (navigator.share) await navigator.share({ title: '3-2-1', text: `Oda kodu: ${room.code}`, url });
    else { await navigator.clipboard.writeText(url); toast('Link kopyalandı, arkadaşına gönder.'); }
  } catch {}
}

function onClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  const { mode, rival, level, target } = b.dataset;
  if (mode) choose({ mode });
  else if (rival) choose({ rival });
  else if (level) choose({ level });
  else if (target) choose({ target: Number(target) });
  else if (b.dataset.do === 'start') tools.send({ t: 'start' });
  else if (b.dataset.do === 'share') share();
}

// Girişteki tek ana düğme: seçime göre odaya katılır, maçı başlatır ya da oda açar
function onSubmit(e) {
  e.preventDefault();
  const bot = !invited && isBot();
  const name = $('#name')?.value.trim() || (bot && (tools.store.get('name') || 'Oyuncu'));
  if (!name) { toast('Adını yaz.'); return $('#name').focus(); }
  if (!bot) tools.store.set('name', name);
  if (!$('#code')) return tools.create({ name, bot, mode: pick.mode, level: pick.level });
  const code = $('#code').value.trim();
  if (!/^\d{4}$/.test(code)) { toast('4 haneli oda kodunu yaz.'); return $('#code').focus(); }
  tools.join(name, code);
}

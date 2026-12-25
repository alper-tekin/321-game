// Maç ekranı: skor, süre, takım seçimi, geri sayım, cevap kutusu, tur ve maç sonucu. Yedi oyunun tahtası play.js'ten gelir.

import { $, answerForm, bindAnswerForm, closeDialog, esc, fill, frame, isWide, nameTag, onAction, openDialog, setClass, setHint, shakeForm } from './ui.js';
import { clubs, countries, searchClubs, searchCountries, searchPlayers } from './search.js';
import { modeOf } from './modes.js';
import { clubShirt, emptyShirt, flag, nameShirt } from './art.js';
import { BADGES } from './badges.js';
import { gameList, icon } from './shell.js';
import { BOARDS, guessed, meOf, rivalOf } from './play.js';
import { letterError } from './letters.js';

let state, tools; // tools: send
let wrongs = 0;   // gösterilen yanlış cevapların sayısı: yenisi kutuyu bir kez sallar
let wasOpen = false;
let finalSeen = false; // maçı bitiren turun sonucu görüldü mü: önce o, sonra maç sonucu açılır
let finale = false;    // şu an o tur gösteriliyor

const isDuel = () => state.mode === 'classic' || state.mode === 'country';
const isCountry = () => state.mode === 'country';
const STAGES = { pick: 'sec', guess: 'oyun', chain: 'oyun', grid: 'oyun', wordle: 'oyun', lineup: 'oyun', result: 'turson', over: 'macson' };
const CLOCK = '<div class="sure" id="sure" role="timer"><i></i><span></span></div>';
const tile = (html, cls = '') => `<div class="k ${cls}">${html}</div>`;
const choice = (p) => (p.pickKind === 'country' ? p.country : p.club);
const picture = (p) => (p.pickKind === 'country' ? flag(p.country?.name ?? '') : clubShirt(p.club));
const side = (p, who, cls = '') => tile(`${picture(p)}<span>${esc(choice(p)?.name ?? '')}</span><span class="kim">${esc(who)}</span>`, cls);

// Odadan çıkma düğmesi hiç maç çizilmeden de basılabilir: araçlar başta verilir
export const initMatch = (given) => { tools = given; };

export function renderMatch(next, given) {
  state = next;
  tools = given;
  if (state.phase !== 'over') finalSeen = false;
  finale = state.phase === 'over' && !finalSeen && !state.result.forfeit;
  const phase = finale ? 'result' : state.phase;
  const board = BOARDS[state.mode], me = meOf(state);
  const stage = phase === 'countdown' ? (isDuel() ? 'say' : 'geri') : phase === 'guess' && isDuel() ? 'tahmin' : STAGES[phase];
  setClass(['e-mac', `d-${stage}`, phase === 'pick' && choice(me) ? 'secili' : '', state.host === state.you ? '' : 'konuk', board ? 'oyunlu' : '', board?.keys ? 'klavyeli' : board?.top ? 'ustte' : ''].join(' '));
  fill('.skor', score());
  const key = `${state.code}:${phase}:${state.round}:${stage}`;
  if (phase === 'pick') drawPick(key, me);
  else if (phase === 'countdown') drawCountdown(key, me);
  else if (phase === 'result') drawRound(key);
  else if (phase === 'over') drawOver(key);
  else drawTurn(key, board);
  if (phase === 'result' || phase === 'over') return;
  drawPanel(board);
}

// Sunucunun hata iletisi harf tahtasında görünüyorsa ayrıca bildirim çıkmaz
export const matchError = (msg) => {
  shakeForm();
  return letterError(msg);
};

// ---------- Skor ----------

const leaveButton = (text) => `<button type="button" class="cik" data-do="leave" aria-label="${text}">${icon('leave')}<span>${text}</span></button>`;

function score() {
  if (state.phase === 'over' && !finale) return leaveButton('Odadan çık');
  const me = meOf(state), rival = rivalOf(state), turn = state.chain?.turn ?? state.grid?.turn;
  const counts = BOARDS[state.mode]?.counts?.(state);
  const [mine, theirs] = counts ?? [me.score, rival?.score ?? 0];
  const status = (p) => (!p.online ? '<small class="kop">koptu</small>'
    : state.phase === 'pick' ? `<small>${p.picked || choice(p) ? 'seçti' : 'seçiyor'}</small>`
    : state.phase !== 'result' && !finale && turn === p.id ? `<small>${p === me ? 'sırada' : 'oynuyor'}</small>`
    : p.elo ? `<small>${p.elo} Elo</small>` : '');
  const cell = (p, n, own) => `<div class="oy ${own ? '' : 'o'}">${nameShirt(p.name, own)}<div><b>${esc(p.name)}</b>${status(p)}</div><strong class="${state.result?.winner === p.id ? 'arti' : ''}">${n}</strong></div>`;
  const middle = !counts ? `Tur ${state.round}<br>${state.target} puana` : state.target > 1 ? `Maç ${me.score} – ${rival?.score ?? 0}<br>${state.target} puana` : 'Bulunan<br>futbolcu';
  return `${cell(me, mine, true)}<div class="bilgi">${middle}</div>${rival ? cell(rival, theirs, false) : ''}${leaveButton(finale ? 'Odadan çık' : 'Maçtan çık')}`;
}

// ---------- Takım ya da ülke seçimi ----------

function drawPick(key, me) {
  const country = me.pickKind === 'country', rival = rivalOf(state);
  const chosen = choice(me);
  if (chosen) {
    frame(`${key}:secili`, `<h2 class="sor" id="sor"></h2>${CLOCK}<div class="alan iki" id="ikili"></div><button type="button" class="degis" data-do="repick">Seçimimi değiştir</button>`);
    const their = rival.pickKind === 'country' ? 'ülke' : 'takım';
    fill('#sor', rival.picked ? `${esc(rival.name)} ${their} seçti` : `${esc(rival.name)} ${their} seçiyor`);
    return fill('#ikili', `${side(me, 'Senin seçimin', 'ac')}${tile(`${emptyShirt()}<span>${esc(rival.name)}</span><span class="kim">${rival.picked ? 'seçti' : 'seçiyor'}</span>`, 'b')}`);
  }
  const ask = country ? 'Ülke ara' : 'Takım ara';
  if (!frame(`${key}:ara`, `<h2 class="sor">${country ? 'Ülkeni seç' : 'Takımını seç'}</h2>${CLOCK}<div class="ara"><input id="ara" placeholder="${ask}" aria-label="${ask}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"></div><div class="kulupler" id="kulupler"></div>`)) return;
  const input = $('#ara');
  const used = new Set((country ? state.usedCountries : state.usedClubs) ?? []);
  const update = () => fill('#kulupler', (country ? searchCountries : searchClubs)(input.value).map((c) => `<button type="button" class="k" data-do="pick" data-v="${esc(c.id)}" ${used.has(c.id) ? 'disabled' : ''}>${country ? flag(c.name) : clubShirt(c)}<span>${esc(c.name)}</span>${used.has(c.id) ? '<small>bu maçta seçildi</small>' : ''}</button>`).join('') || `<p class="k yokk">${country ? 'Ülke' : 'Takım'} bulunamadı</p>`);
  input.addEventListener('input', update);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#kulupler button:not(:disabled)')?.click(); });
  update();
  if (isWide()) input.focus({ preventScroll: true });
}

onAction({
  pick(id) {
    const me = meOf(state), country = me.pickKind === 'country';
    const c = (country ? countries : clubs).find((x) => x.id === id);
    if (state.phase !== 'pick' || !c) return;
    if (country) me.country = c; else me.club = c;
    tools.send(country ? { t: 'pickCountry', country: id } : { t: 'pick', club: id });
    renderMatch(state, tools);
  },
  repick() {
    const me = meOf(state);
    me.club = me.country = null;
    renderMatch(state, tools);
  },
});

// ---------- Geri sayım ----------

function drawCountdown(key, me) {
  if (!isDuel()) return frame(key, `<h2 class="sor">${state.round === 1 ? 'Maç başlıyor' : `Tur ${state.round} başlıyor`}</h2><div class="k say"><span id="count">3</span></div>`);
  const rival = rivalOf(state);
  return frame(key, `<h2 class="sor">${isCountry() ? 'Takım ve ülke açılıyor' : 'Takımlar açılıyor'}</h2><div class="sure yok"></div><div class="alan iki">${side(me, 'Senin seçimin')}${tile(`${emptyShirt()}<span>${esc(rival.name)}</span><span class="kim">seçti</span>`, 'b')}<div class="k say"><span id="count">3</span></div></div>`);
}

// ---------- Cevap ----------

function drawTurn(key, board) {
  const built = frame(key, `<h2 class="sor" id="sor" aria-live="polite"></h2>${CLOCK}${board ? '<div class="tahta" id="tahta"></div>' : '<div class="alan iki" id="ikili"></div>'}${board?.keys ? '' : answerForm(board?.hint(state) ?? 'Futbolcu yaz')}`);
  if (built) { wrongs = feed().filter((x) => x.mine).length; wasOpen = false; navigator.vibrate?.(60); }
  board?.before?.(state, () => renderMatch(state, tools));
  if (board?.draw) {
    if (state.mode !== 'lineup') fill('#sor', board.ask(state));
    return board.draw(state, tools.send);
  }
  if (board) {
    fill('#sor', board.ask(state));
    fill('#tahta', board.board(state, false));
  } else {
    fill('#sor', isCountry() ? 'Bu ülkeden kim oynadı?' : 'İkisinde de kim oynadı?');
    fill('#ikili', side(meOf(state), meOf(state).name) + side(rivalOf(state), rivalOf(state).name, 'b ac'));
  }
  if (built) {
    bindAnswerForm({
      search: board?.search ?? searchPlayers,
      submit(text) {
        if (tools.now() < state.lockUntil) return false; // yanlış cevap kilidi: yazılan silinmez
        return board ? board.submit(text, tools.send) : tools.send({ t: 'guess', text });
      },
    });
  }
  // Sıra bende değilken kutu kapalıdır; sıra gelince imleç hazır olur
  const input = $('#guess'), open = board ? board.open(state) : true;
  input.disabled = $('#guess-send').disabled = !open;
  setHint(board?.hint(state) ?? 'Futbolcu yaz');
  if (!open && wasOpen) { input.value = ''; $('#suggest').innerHTML = ''; }
  if (open && !wasOpen) input.focus({ preventScroll: true });
  wasOpen = open;
}

// Yanlış cevaplar, yenisi üstte: { mine, name, note, accept: rakibin cevabı doğru sayılabilir }
function feed() {
  const rival = rivalOf(state), note = (text) => (text ?? '').replace(/\.$/, '');
  if (state.phase === 'guess') {
    return state.guesses.filter((g) => !g.ok).map((g) => (g.by === state.you
      ? { mine: true, name: g.text, note: note(g.note) }
      : { name: g.text, note: `${rival.name} yazdı, kabul edilmedi`, accept: isDuel() && !rival.bot ? g.id : null })).reverse();
  }
  const last = state.grid?.last;
  if (last && !last.ok) {
    const mine = last.by === state.you;
    if (!last.text) return [{ mine, name: mine ? meOf(state).name : rival.name, note: 'Süresi doldu, sıra geçti' }];
    const text = note(last.note);
    return [{ mine, name: last.text, note: mine ? text[0].toLocaleUpperCase('tr') + text.slice(1) : `${rival.name} yazdı, ${text}` }];
  }
  if (state.chain?.note) return [{ mine: true, ...state.chain.note, note: state.chain.note.text }];
  return [];
}

// Bağlantısı kopan rakibin dönme süresi (saniyeyi app.js sayar)
const dropped = (rival) => rival?.graceUntil ? `<p class="kopuk" role="status">${esc(rival.name)} bağlantısını kaybetti. <span data-until="${rival.graceUntil}"></span> saniye içinde dönmezse maçı kazanırsın.</p>` : '';

function drawPanel(board) {
  const mode = modeOf(state.mode), rival = rivalOf(state), me = meOf(state);
  const text = state.phase === 'pick' ? (choice(me) ? 'Rakibin seçtiğini göremez.' : 'Rakibin seçimini geri sayımdan sonra görürsün. Seçtiğin maç boyunca bir daha seçilemez.')
    : state.phase === 'countdown' && isDuel() ? `Geri sayım bitince ${isCountry() ? 'takım ve ülke' : 'iki takım da'} açılır.` : null;
  const items = state.phase === 'countdown' ? [] : feed();
  fill('.panel', `<h1>${mode.name}</h1>${text ? `<p>${text}</p>` : `<p class="oyun-tarif">${mode.brief}</p>`}
    ${dropped(rival)}
    <ul class="yanlis" aria-live="polite">${items.slice(0, board?.top && !isWide() ? 1 : 9).map((x) => `<li class="${x.mine ? '' : 'o'}"><b>${esc(x.name)}</b>${x.accept ? `<button type="button" data-do="accept" data-v="${x.accept}">Doğru say</button>` : ''}<small>${esc(x.note)}</small></li>`).join('')}</ul>`);
  // Yeni yanlış cevap kutuyu bir kez sallar
  const count = state.chain ? state.chain.note?.n ?? 0 : items.filter((x) => x.mine).length;
  if (count > wrongs) shakeForm();
  wrongs = count;
}

// ---------- Tur sonucu ----------

function drawRound(key) {
  const board = BOARDS[state.mode], r = state.result, me = meOf(state), rival = rivalOf(state);
  const cls = !r.winner ? '' : r.winner === state.you ? 'ben' : 'o';
  if (board) {
    const end = board.end(state);
    frame(key, `<h2 class="sor" aria-live="polite">${end.title}</h2><div class="tahta">${board.board(state, true)}</div><div class="cvp ${cls}"><b>${end.b}</b>${end.s ? `<span>${end.s}</span>` : ''}</div>`);
    return fill('.panel', `<div class="yan">${board.side(state)}</div><span></span>${nextButton(me, rival)}`);
  }
  const title = {
    correct: guessed(state), accepted: r.winner === state.you ? `${esc(rival.name)} cevabını doğru saydı` : `Doğru saydın, puan ${esc(rival.name)} adına`,
    timeout: 'Süre doldu', sameClub: 'Aynı takımı seçtiniz', noCommon: isCountry() ? 'Uyan futbolcu yok' : 'Ortak futbolcu yok',
  }[r.reason];
  const said = r.guess?.name ?? r.guess?.text;
  const answer = said ? `<b>${esc(said)}</b>` : `<b>${r.reason === 'timeout' ? 'Kimse bulamadı' : 'Bu tur sayılmaz'}</b><span>${{
    timeout: 'Puan değişmedi', sameClub: 'Yeni turda farklı takımlar seçin', noCommon: isCountry() ? 'Bu takımda oynamış, bu ülkeden biri kayıtlarda yok' : 'Bu iki takımda da oynamış biri kayıtlarda yok',
  }[r.reason]}</span>`;
  frame(key, `<h2 class="sor" aria-live="polite">${title}</h2><div class="alan iki">${side(me, me.name)}${side(rival, rival.name, 'b')}<div class="cvp ${cls}">${answer}</div></div>`);
  const answers = r.reason === 'sameClub' ? [] : r.answers ?? [];
  fill('.panel', `${answers.length ? `<h2>Doğru cevaplar <small>${r.total} futbolcu${r.total > answers.length ? `, en bilinen ${answers.length}` : ''}</small></h2>` : '<span></span>'}
    <ul class="dogrular" tabindex="0">${answers.map((n) => `<li class="${n === r.guess?.name ? 'bu' : ''}">${esc(n)}</li>`).join('')}</ul>${nextButton(me, rival)}`);
}

const nextButton = (me, rival) => finale ? '<div class="dugme"><button type="button" class="ana" data-do="final">Maç sonucu</button></div>' : `<div class="dugme">${dropped(rival)}<button type="button" class="ana" data-do="next" ${me.ready ? 'disabled' : ''}>${me.ready ? `${esc(rival.name)} bekleniyor` : 'Sonraki tur'}</button></div>`;

// ---------- Maç sonucu ----------

function drawOver(key) {
  const me = meOf(state), rival = rivalOf(state), { forfeit, winner } = state.result;
  const mine = winner === state.you, host = state.host === state.you;
  const title = !forfeit ? (mine ? 'Maçı kazandın' : `${esc(rival.name)} maçı kazandı`)
    : !mine ? 'Bağlantın koptu, maçı kaybettin'
    : forfeit.how === 'left' ? `${esc(forfeit.name)} maçtan çıktı, maç senin` : `${esc(forfeit.name)} geri dönmedi, maç senin`;
  const player = (p, own) => tile(`${nameShirt(p.name, own)}${nameTag(p.name)}<strong>${p.score}</strong>`, `${own ? '' : 'b'} ${winner === p.id ? (own ? 'ben' : 'o') : ''}`);
  // Taraflar bir kez çizilir; Elo sonradan gelir, canlandırma tekrarlanmaz
  frame(key, `<h2 class="sor" aria-live="polite">${title}</h2><div class="alan iki">${player(me, true)}${player(rival, false)}<div class="elo" id="elo" hidden></div></div>`);
  const elo = outcome(me, rival);
  $('#elo').hidden = !elo;
  fill('#elo', elo);

  const rounds = state.rounds ?? [];
  const color = (r) => (!r.winner ? '' : r.winner === state.you ? 'ben' : 'o');
  const row = (r) => {
    const title = esc(r.title) + (r.found ? `, ${r.found[me.id]} – ${r.found[rival.id]}` : ''), sub = `<b>${title}</b><small>${esc(r.sub)}</small>`;
    return `<li class="${color(r)}">${r.answers?.length ? `<details><summary>${sub}</summary><p>Doğru cevaplar: ${r.answers.map(esc).join(', ')}</p></details>` : sub}</li>`;
  };
  fill('.panel', `${rounds.length ? '<h2>Turlar</h2>' : '<span></span>'}<ul class="turlar" tabindex="0">${rounds.map(row).join('')}</ul>
    <div class="dugme">${rival.left ? '<button type="button" class="ana" data-do="lobby">Yeni rakip bekle</button>' : host ? '<button type="button" class="ana" data-do="rematch">Rövanş</button><button type="button" data-do="lobby">Başka oyun seç</button>' : `<p>${esc(rival.name)} rövanşı başlatabilir</p>`}</div>`);
  gameList(state.mode, (mode) => { tools.send({ t: 'lobby' }); tools.send({ t: 'settings', mode }); }, { off: !host });
}

const signed = (n) => `<b class="${n < 0 ? 'eks' : 'art'}">${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n)}</b>`;

// Hesaplı oyuncu için Elo değişimi ve yeni rozetler (kayıt birkaç yüz milisaniye sürebilir)
function outcome(me, rival) {
  const o = state.outcome;
  if (!me.account || !o) return '';
  if (o.pending) return '<span>Elo hesaplanıyor…</span>';
  if (o.error) return '<span>Maç kaydedilemedi, Elo değişmedi.</span>';
  const mine = o[state.you];
  if (!mine) return '';
  const badges = (mine.badges ?? []).map((b) => `<span class="genis yeni-rozet">${BADGES[b.id] ?? ''}Yeni rozet: ${esc(b.name)}</span>`).join('');
  if (!mine.rated) return `<span>${rival.bot ? 'Bilgisayara karşı maçlar Elo’yu değiştirmez.' : 'Rakibinin hesabı olmadığı için Elo değişmedi.'} Maç profiline yazıldı.</span>${badges}`;
  return `<span>Genel Elo <b>${mine.rating}</b> ${signed(mine.delta)}</span><span>${modeOf(state.mode).name} <b>${mine.modeRating}</b></span>${mine.delta && Math.abs(mine.delta) < 8 ? '<span class="genis">Aynı rakiple art arda oynadıkça değişim azalır</span>' : ''}${badges}`;
}

onAction({
  accept: (id) => tools.send({ t: 'accept', guessId: Number(id) }),
  next: () => tools.send({ t: 'next' }),
  final: () => { finalSeen = true; renderMatch(state, tools); },
  rematch: () => tools.send({ t: 'start' }),
  lobby: () => tools.send({ t: 'lobby' }),
  leaveNow: () => { closeDialog(); tools.send({ t: 'leave' }); },
  leave() {
    const live = state && state.phase !== 'over' && document.body.classList.contains('e-mac') && !rivalOf(state)?.bot;
    if (!live) return tools.send({ t: 'leave' });
    openDialog('<h2>Maçtan çık?</h2><p>Şimdi çıkarsan maçı kaybetmiş sayılırsın.</p><div><button type="button" class="don" data-do="close">Maça dön</button><button type="button" data-do="leaveNow">Maçtan çık</button></div>');
  },
});

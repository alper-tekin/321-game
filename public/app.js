import { $, answerForm, app, bindAnswerForm, esc, fill, hasMouse, logoImg, shakeForm, toast } from './ui.js';
import { clubs, countries, loadClubs, loadCountries, loadPlayers, searchClubNames, searchClubs, searchCountries, searchPlayers } from './search.js';
import { modeOf } from './modes.js';
import { clue, renderChain, renderGrid, renderWordle, resultBody, resultText } from './play.js';
import { dropInvite, renderStart } from './start.js';
import { renderLineup } from './lineup.js';
import { accountRoute, loadMe, me as account, onSessionChange, renderAccount, updateAccountButton } from './account.js';

const connEl = document.getElementById('conn');
const exitBtn = document.getElementById('exit-btn');
const accountBtn = document.getElementById('account-btn');

let ws = null;
let state = null;       // sunucudan gelen oda durumu
let clockOffset = 0;    // sunucu saati - yerel saat
let screenKey = null;   // ekran değişmediyse input'ları silmemek için
let pending = null;     // girişte seçilen oyun; oda açılınca sunucuya iletilir
let queued = null;      // bağlantı kurulmadan basılan oda isteği; bağlanınca gider
const seenGuesses = new Set(); // sadece yeni tahminler animasyonla gelsin

// İsim kalıcı (localStorage); oda bilgisi sekmeye özel (sessionStorage), böylece aynı tarayıcıda iki sekme iki ayrı oyuncu olabilir
const storage = (area) => ({
  get(k) { try { return window[area].getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? window[area].removeItem(k) : window[area].setItem(k, v); } catch {} },
});
const store = storage('localStorage');
const session = storage('sessionStorage');

// ---------- Bağlantı ----------

function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => {
    connEl.hidden = true;
    const code = session.get('room');
    const token = session.get('token');
    if (code && token) send({ t: 'rejoin', code, token });
    else if (queued) send(queued);
    queued = null;
  };
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = () => {
    if (state) connEl.hidden = false;
    setTimeout(connect, 1200);
  };
}

// Giriş ya da çıkıştan sonra sunucu oyuncuyu yeni oturumla tanısın diye bağlantı yenilenir
function reconnect() {
  if (ws) { ws.onclose = null; ws.close(); }
  connect();
}

function send(msg) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
  else toast('Bağlantı bekleniyor…');
}

function onMessage(msg) {
  switch (msg.t) {
    case 'joined':
      session.set('room', msg.code);
      session.set('token', msg.token);
      history.replaceState(null, '', '/');
      break;
    case 'rejoinFailed':
    case 'left':
      session.set('room', null);
      session.set('token', null);
      state = null;
      render();
      break;
    case 'state':
      clockOffset = msg.state.now - Date.now();
      const prev = state;
      state = msg.state;
      const mine = state.outcome?.[state.you];
      if (mine?.rating && account.user) account.user.ratings = { ...account.user.ratings, all: mine.rating }; // sağ üstteki puan güncel kalsın
      if (pending && state.phase === 'lobby') {
        const { bot, mode, level } = pending;
        // Önce oyun seçilir (sunucu bitiş puanını oyununkine çeker), sonra maç başlar. Arada oda ekranı görünmez.
        if (state.mode !== mode) { send({ t: 'settings', mode }); break; }
        pending = null;
        if (bot) { send({ t: 'start', mode, level }); break; }
      }
      render(prev);
      break;
    case 'error':
      toast(msg.msg);
      if (!state) dropInvite();
      break;
  }
}

const serverNow = () => Date.now() + clockOffset;

// ---------- Ortak parçalar ----------

const me = () => state.players.find((p) => p.id === state.you);
const rival = () => state.players.find((p) => p.id !== state.you);

// Hesaplı oyuncunun bu oyundaki Elo'su adının yanında
const elo = (p) => (p?.elo ? ` <small class="elo-tag">${p.elo}</small>` : '');

// Tur sürerken ekranın kalanı yeniden çizilmez; bu bölümü render her durumda tazeler (skor, kopan rakibin dönme süresi)
const scoreboard = () => `<div id="score">${scoreHtml()}</div>`;

function scoreHtml() {
  const a = me(), b = rival();
  // İlk 11'de büyük rakamlar bulunan isim sayısıdır; maç skoru birden çok turluk maçta ortada yazar
  const squad = state.mode === 'lineup' && state.result?.reason !== 'forfeit';
  const [mine, theirs] = squad ? [state.lineup?.mine.length ?? 0, state.lineup?.count ?? 0] : [a.score, b?.score ?? 0];
  const mid = !squad ? `Tur ${state.round}<br>${state.target} puana`
    : state.target === 1 ? '11 forma' : `Maç ${a.score}–${b?.score ?? 0}<br>${state.target} puana`;
  return `
    <div class="scoreboard">
      <div class="sb-player">
        <span class="sb-name me"><span>${esc(a.name)} (sen)</span>${elo(a)}</span>
        <span class="sb-score">${mine}</span>
      </div>
      <div class="sb-mid">${mid}</div>
      <div class="sb-player right">
        <span class="sb-name rival"><span>${esc(b?.name ?? '—')}</span>${elo(b)}</span>
        <span class="sb-score">${theirs}</span>
        ${b?.left ? '<span class="offline">odadan çıktı</span>' : b && !b.online ? `<span class="offline">bağlantı yok${b.graceUntil ? ` · <b data-until="${b.graceUntil}"></b>` : ''}</span>` : ''}
      </div>
    </div>
    ${b?.graceUntil ? '<p class="grace-note" role="status">Rakibinin bağlantısı koptu. Süre bitmeden dönmezse maçı kazanırsın.</p>' : ''}`;
}

const timerBar = () => `<div class="clock"><div class="timer" id="timer"><i></i></div><b id="secs"></b></div>`;

// ---------- Ekranlar ----------

function render(prev) {
  const route = state ? null : account.accounts && accountRoute(); // odadayken hesap ekranları açılmaz
  const key = state ? `${state.phase}:${state.round}` : route ? `hesap:${location.hash}` : 'home';
  const same = key === screenKey;
  screenKey = key;
  app.classList.toggle('still', same); // aynı ekran yenilenirken giriş animasyonları tekrarlanmasın
  // XOX ya da bilmece dakikalarca sürebilir; tur ortasında da çıkılabilsin (diğer ekranların kendi bağlantısı var)
  exitBtn.hidden = !state || ['result', 'over'].includes(state.phase);
  updateAccountButton(!!state || !!route);

  if (route) {
    const hash = location.hash;
    if (!same) renderAccount(route, () => !state && location.hash === hash);
    return;
  }
  if (!state || state.phase === 'lobby') {
    renderStart(state, tools);
    if (!state) loadRecentMatches();
    return;
  }
  const screens = { lineup: turnScreen(renderLineup), pick: renderPick, countdown: renderCountdown, guess: renderGuess, chain: turnScreen(renderChain), grid: turnScreen(renderGrid), wordle: turnScreen(renderWordle), result: renderResult, over: renderResult };
  screens[state.phase](same, prev);
  fill('#score', scoreHtml());
}

// play.js'teki ekranlar ortak başlığı ve göndericiyi buradan alır
const turnScreen = (draw) => (same) => draw(state, same, { head: scoreboard() + timerBar(), send });

function timeAgo(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return 'şimdi';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
  return `${Math.floor(s / 86400)} gün önce`;
}

async function loadRecentMatches() {
  try {
    const res = await fetch('/api/matches', { cache: 'no-cache' });
    const matches = await res.json();
    const box = $('#recent');
    if (!box || !matches.length) return; // liste boşsa ya da ekran değiştiyse gösterme
    box.hidden = false;
    $('#recent-list').innerHTML = matches.map((m) => {
      const [a, b] = m.players;
      return `
        <div class="match-row">
          <span class="mp ${a.score > b.score ? 'win' : ''}">${esc(a.name)}</span>
          <span class="mid"><span class="ms">${a.score} – ${b.score}</span><time>${esc(modeOf(m.mode).name)} · ${timeAgo(m.at)}</time></span>
          <span class="mp r ${b.score > a.score ? 'win' : ''}">${esc(b.name)}</span>
        </div>`;
    }).join('');
  } catch {} // liste yüklenemezse giriş ekranı olduğu gibi kalır
}

function renderPick(same) {
  const mine = me(), other = rival();
  if (!same) {
    app.innerHTML = `
      ${scoreboard()}
      ${timerBar()}
      <div class="stack" id="pick-area"></div>
      <div class="status-line" id="rival-status"></div>`;
  }
  const myKind = mine.pickKind ?? 'club';
  const theirKind = other.pickKind ?? 'club';
  $('#rival-status').innerHTML = other.picked
    ? `✓ Rakip ${theirKind === 'country' ? 'ülke' : 'takım'} seçti`
    : `<span class="spinner"></span> ${esc(other.name)} ${theirKind === 'country' ? 'ülke' : 'takım'} seçiyor…`;

  const area = $('#pick-area');
  const isCountry = myKind === 'country';
  const myPick = isCountry ? mine.country : mine.club;
  if (myPick) {
    area.innerHTML = `
      <div class="card picked-box">
        <p class="muted">Seçimin (rakip göremez)</p>
        ${isCountry ? '' : logoImg(myPick.logo, 'club-logo')}
        <div class="club">${esc(myPick.name)}</div>
        <p class="muted small">${isCountry ? 'ülke' : esc(myPick.country)}</p>
      </div>
      <button class="link" id="change">Değiştir</button>`;
    $('#change').addEventListener('click', () => {
      if (isCountry) mine.country = null; else mine.club = null;
      renderPick(true);
    });
    return;
  }
  if ($('#pick-search')) return; // arama kutusu zaten açık; yazılanı silme
  area.innerHTML = `
    <div>
      <p class="phase-title">${isCountry ? 'Ülkeni seç' : 'Takımını seç'}</p>
      <p class="muted small">Rakibin seçimini geri sayımdan sonra göreceksin. Bu maçta seçilen ${isCountry ? 'ülkeler' : 'takımlar'} bir daha seçilemez.</p>
    </div>
    <input id="pick-search" placeholder="${isCountry ? 'Ülke ara: Türkiye, Brezilya…' : 'Takım ara: Galatasaray, Inter…'}" autocomplete="off" autocapitalize="off" spellcheck="false">
    <div class="results" id="pick-results"></div>`;
  const input = $('#pick-search');
  const list = isCountry ? countries : clubs;
  const used = new Set(isCountry ? (state.usedCountries || []) : (state.usedClubs || []));
  const update = () => {
    const found = isCountry ? searchCountries(input.value) : searchClubs(input.value);
    $('#pick-results').innerHTML = found.map((c) => {
      const main = isCountry
        ? `<span class="opt-main"><span class="opt-name">${esc(c.name)}</span></span>`
        : `<span class="opt-main">${logoImg(c.logo, 'logo-sm')}<span class="opt-name">${esc(c.name)}</span></span>`;
      return used.has(c.id)
        ? `<button class="club-opt" disabled>${main}<small>bu maçta seçildi</small></button>`
        : `<button class="club-opt" data-id="${c.id}">${main}<small>${isCountry ? 'ülke' : esc(c.country)}</small></button>`;
    }).join('');
  };
  input.addEventListener('input', update);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#pick-results .club-opt:not([disabled])')?.click(); });
  $('#pick-results').addEventListener('click', (e) => {
    const btn = e.target.closest('.club-opt');
    if (!btn) return;
    const c = list.find((x) => x.id === btn.dataset.id);
    if (isCountry) {
      mine.country = { id: c.id, name: c.name };
      send({ t: 'pickCountry', country: c.id });
    } else {
      mine.club = { name: c.name, country: c.country, logo: c.logo };
      send({ t: 'pick', club: c.id });
    }
    renderPick(true);
  });
  update();
  input.focus();
}

function renderCountdown(same) {
  if (!same) app.innerHTML = `${scoreboard()}<div class="countdown"><div class="count-num" id="count"></div></div><p class="center muted">${modeOf(state.mode).name}</p>`;
}

function versus() {
  const a = me(), b = rival();
  // Ülke modunda bir taraf kulüp, diğer taraf ülke kartı gösterir
  const card = (p, cls) => p.pickKind === 'country'
    ? `<div class="club-card ${cls} country"><span class="who">${esc(p.name)}</span><span class="flag">🌍</span><span class="name">${esc(p.country?.name ?? '')}</span><span class="muted small">ülke</span></div>`
    : `<div class="club-card ${cls}"><span class="who">${esc(p.name)}</span>${logoImg(p.club?.logo, 'club-logo')}<span class="name">${esc(p.club?.name ?? '')}</span><span class="muted small">${esc(p.club?.country ?? '')}</span></div>`;
  return `
    <div class="versus">
      ${card(a, 'me')}
      <div class="vs">+</div>
      ${card(b, 'rival')}
    </div>`;
}

const ASK = {
  classic: 'İkisinde de oynayan kim?',
  country: 'Bu ülkeden kim oynadı?',
  career: 'Bu futbolcu kim?',
  common: 'İkisinin de oynadığı takım…',
};

let shownClue = null; // soru değişmediyse yeniden çizilmez

function renderGuess(same, prev) {
  const duel = state.mode === 'classic' || state.mode === 'country';
  const question = duel ? versus() : clue(state);
  if (!same) {
    app.innerHTML = `
      ${scoreboard()}
      <div class="stack" id="clue"></div>
      ${timerBar()}
      ${answerForm(ASK[state.mode])}
      <div class="feed" id="feed"></div>`;
    shownClue = null;
    bindAnswerForm({
      search: state.mode === 'common' ? searchClubNames : searchPlayers,
      submit(text) {
        if (serverNow() < state.lockUntil) return false; // yanlış cevap kilidi: yazılan silinmez
        send({ t: 'guess', text });
      },
    });
    $('#feed').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-accept]');
      if (btn) send({ t: 'accept', guessId: Number(btn.dataset.accept) });
    });
    if (hasMouse || !state.career) $('#guess').focus();
    navigator.vibrate?.(80);
  }
  if (question !== shownClue) { shownClue = question; $('#clue').innerHTML = question; }

  const prevCount = prev?.phase === 'guess' ? prev.guesses.length : 0;
  const latest = state.guesses[state.guesses.length - 1];
  if (latest && state.guesses.length > prevCount && latest.by === state.you && !latest.ok) {
    shakeForm();
  }

  $('#feed').innerHTML = state.guesses.map((g) => {
    const mine = g.by === state.you;
    const who = mine ? 'Sen' : esc(rival().name);
    return `
      <div class="feed-item ${mine ? 'mine' : 'theirs'}${seenGuesses.has(g.id) ? '' : ' new'}">
        <div class="top">
          <span><span class="who">${who}</span> · <span class="txt">${esc(g.text)}</span></span>
          ${mine || !duel || rival().bot ? '' : `<button data-accept="${g.id}" title="Bu cevabı doğru say, puan rakibe gitsin">Doğru say</button>`}
        </div>
        ${mine && g.note ? `<div class="note">${esc(g.note)}</div>` : ''}
      </div>`;
  }).join('');
  state.guesses.forEach((g) => seenGuesses.add(g.id));
}

function renderResult() {
  const r = state.result;
  const a = me(), b = rival();
  const over = state.phase === 'over';
  const iWon = r.winner === state.you;
  const winnerName = r.winner ? state.players.find((p) => p.id === r.winner)?.name : null;

  // Hükmen biten maç: kaçan ya da süresinde dönmeyen kaybeder; turun ayrıntısı gösterilmez
  const forfeit = r.reason === 'forfeit' ? r.forfeit : null;
  const own = forfeit ? null : resultText(state);
  let cls = 'none', title, sub = '';
  if (forfeit) {
    const lost = forfeit.by === state.you;
    cls = lost ? 'lose' : 'win';
    title = lost ? 'Maçı kaybettin' : '🏆 Maçı kazandın!';
    sub = lost ? 'Bağlantın koptu, süresinde dönmedin.'
      : forfeit.how === 'left' ? `${esc(forfeit.name)} maçtan çıktı, maç senin.` : `${esc(forfeit.name)} bağlantısı kopup süresinde dönmedi, maç senin.`;
  } else if (own) {
    cls = !r.winner ? 'none' : iWon ? 'win' : 'lose';
    ({ title, sub } = own);
  } else if (r.reason === 'sameClub') {
    title = 'Aynı takım!';
    sub = 'İkiniz de aynı takımı seçtiniz, tur iptal. Yeni turda farklı takımlar seçin.';
  } else if (r.reason === 'noCommon') {
    title = 'Ortak oyuncu yok';
    sub = state.mode === 'country'
      ? 'Verilere göre bu takımda oynamış bu ülkeden futbolcu bulunamadı. Tur geçersiz.'
      : 'Verilere göre bu iki takımda birden oynamış futbolcu bulunamadı. Tur geçersiz.';
  } else if (r.reason === 'timeout') {
    title = 'Süre doldu';
    sub = 'Kimse bulamadı.';
  } else {
    cls = iWon ? 'win' : 'lose';
    title = iWon ? 'Sen buldun! +1' : `${esc(winnerName)} buldu`;
    const said = r.guess?.name ?? r.guess?.text;
    sub = r.reason === 'accepted' ? `“${esc(r.guess.text)}” rakip tarafından kabul edildi.` : `Cevap: <b>${esc(said)}</b>`;
  }
  if (over && !forfeit) {
    const champ = a.score > (b?.score ?? 0);
    cls = champ ? 'win' : 'lose';
    title = champ ? '🏆 Maçı kazandın!' : `🏆 ${esc(b?.name ?? 'Rakibin')} kazandı`;
    if (state.mode !== 'lineup') sub = `Son tur · ${sub}`; // İlk 11'de bu satır sahadaki renkleri anlatır
  }

  const hitName = r.guess?.name;
  app.innerHTML = `
    ${scoreboard()}
    ${!forfeit && b && (a.club || a.country) ? versus() : ''}
    <div class="banner ${cls}"><h2>${title}</h2><p>${sub}</p></div>
    ${over ? outcomeCard(a, b) : ''}
    ${forfeit ? '' : resultBody(state) ?? ''}
    ${r.total ? `
      <div class="card stack">
        <h3>Doğru cevaplar <span class="muted small">(${r.total} oyuncu${r.total > r.answers.length ? `, en bilinen ${r.answers.length}` : ''})</span></h3>
        <div class="answer-list">${r.answers.map((n) => `<span class="${n === hitName ? 'hit' : ''}">${esc(n)}</span>`).join('')}</div>
      </div>` : ''}
    <div class="grow"></div>
    ${over
      ? (state.host === state.you
          ? (b && !b.left ? '<button class="primary full" id="again">Rövanş</button><button class="full" id="change-mode">Başka oyun seç</button>'
            : '<button class="primary full" id="change-mode">Yeni rakip bekle</button>') // rakip odadan çıktı
          : '<p class="center muted">Kurucu rövanşı başlatabilir.</p>')
      : `<button class="primary full" id="next" ${a.ready ? 'disabled' : ''}>${a.ready ? 'Rakip bekleniyor…' : 'Sonraki tur'}</button>`}
    <button class="link" id="leave">Odadan çık</button>`;

  $('#next')?.addEventListener('click', () => send({ t: 'next' }));
  $('#again')?.addEventListener('click', () => send({ t: 'start' }));
  $('#change-mode')?.addEventListener('click', () => send({ t: 'lobby' }));
  $('#leave').addEventListener('click', leave);
}

const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');

// Maç sonunda hesaplı oyuncu için Elo değişimi ve yeni rozetler (kayıt birkaç yüz milisaniye sürebilir)
function outcomeCard(a, b) {
  const o = state.outcome;
  if (!a.account) return '';
  if (!o) return '';
  if (o.pending) return '<p class="center muted small">Elo hesaplanıyor…</p>';
  if (o.error) return '<p class="center muted small">Maç kaydedilemedi, Elo değişmedi.</p>';
  const mine = o[state.you];
  if (!mine) return '';
  const elo = mine.rated
    ? `<p>Genel Elo <b>${mine.rating - mine.delta} → ${mine.rating}</b> <span class="${mine.delta >= 0 ? 'up' : 'down'}">${signed(mine.delta)}</span></p>
       <p class="muted small">${modeOf(state.mode).name}: ${mine.modeRating} (${signed(mine.modeDelta)})${mine.delta && Math.abs(mine.delta) < 8 ? ' · aynı rakiple art arda oynadıkça değişim azalır' : ''}</p>`
    : `<p class="muted small">${b?.bot ? 'Bilgisayara karşı maçlar Elo’yu etkilemez.' : 'Rakibinin hesabı olmadığı için Elo değişmedi.'} Maç profiline yazıldı.</p>`;
  const badges = mine.badges?.length
    ? `<div class="chips">${mine.badges.map((x) => `<span class="chip new-badge" title="${esc(x.desc)}">Yeni rozet: ${esc(x.name)}</span>`).join('')}</div>`
    : '';
  return `<div class="card stack center outcome">${elo}${badges}</div>`;
}

// Oda açma ve katılma isteği bağlantı gelene kadar bekler
function enter(msg) {
  if (ws?.readyState === 1) return send(msg);
  queued = msg;
  toast('Bağlanıyor…');
}

const tools = {
  store,
  send,
  create({ name, bot, mode, level }) { pending = { bot, mode, level }; enter({ t: 'create', name, bot }); },
  join(name, code) { pending = null; enter({ t: 'join', code, name }); },
  get user() { return account.user; },
};

function leave() {
  if (!state) return render();
  const alone = state?.phase === 'lobby' && state.players.every((p) => p.bot || p.id === state.you);
  const live = !['lobby', 'over'].includes(state.phase) && rival() && !rival().bot; // insana karşı süren maç
  if (!alone && !confirm(live ? 'Maç sürerken çıkarsan maçı kaybetmiş sayılırsın. Çıkmak istiyor musun?' : 'Odadan çıkmak istediğine emin misin?')) return;
  send({ t: 'leave' });
}

// ---------- Sayaçlar ----------

let lastCount = null;
function tick() {
  if (state?.deadline) {
    const left = state.deadline - serverNow();
    const bar = document.querySelector('#timer');
    if (bar) {
      bar.firstElementChild.style.transform = `scaleX(${Math.max(0, Math.min(1, left / state.duration))})`;
      bar.classList.toggle('low', left < (state.phase === 'pick' ? 10000 : 5000));
      const text = `${Math.max(0, Math.ceil(left / 1000))} sn`;
      if (bar.nextElementSibling.textContent !== text) bar.nextElementSibling.textContent = text;
    }
    const count = document.querySelector('#count');
    if (count) {
      const n = Math.max(1, Math.ceil(left / 1000));
      if (n !== lastCount) {
        lastCount = n;
        count.textContent = n;
        count.style.animation = 'none';
        void count.offsetWidth;
        count.style.animation = '';
        navigator.vibrate?.(30);
      }
    } else lastCount = null;
    const btn = state.phase === 'guess' && document.querySelector('#guess-send');
    if (btn) {
      const wait = Math.ceil((state.lockUntil - serverNow()) / 1000);
      const label = wait > 0 ? `${wait} sn` : 'Gönder';
      if (btn.textContent !== label) { btn.textContent = label; btn.disabled = wait > 0; }
    }
  }
  // Bağlantısı kopan rakibin dönme süresi
  for (const el of document.querySelectorAll('[data-until]')) {
    const text = `${Math.max(0, Math.ceil((Number(el.dataset.until) - serverNow()) / 1000))} sn`;
    if (el.textContent !== text) el.textContent = text;
  }
  requestAnimationFrame(tick);
}

// ---------- Başlat ----------

exitBtn.addEventListener('click', leave);
accountBtn.addEventListener('click', () => {
  location.hash = account.user ? `oyuncu/${encodeURIComponent(account.user.name)}` : 'hesap';
});
window.addEventListener('hashchange', () => { if (!state) render(); });
onSessionChange(() => { screenKey = null; reconnect(); render(); });
render();
// Hesap düğmesi ve ad kutusu oturuma göre; oyun sürüyorsa ekran yeniden çizilmez (yazılan cevap silinmesin)
loadMe().then(() => {
  if (state) return updateAccountButton(true);
  screenKey = null;
  render();
});
loadClubs().catch(() => toast('Takım listesi yüklenemedi.'));
loadCountries().catch(() => toast('Ülke listesi yüklenemedi.'));
loadPlayers().catch(() => {}); // öneri listesi yüklenmezse sessizce devam et
connect();
requestAnimationFrame(tick);

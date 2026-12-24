import { $, answerForm, app, bindAnswerForm, esc, hasMouse, logoImg, toast } from './ui.js';
import { clubs, countries, loadClubs, loadCountries, loadPlayers, searchClubNames, searchClubs, searchCountries, searchPlayers } from './search.js';
import { LEVELS, MODES, modeOf } from './modes.js';
import { clue, renderChain, renderGrid, renderWordle, resultBody, resultText } from './play.js';

const connEl = document.getElementById('conn');
const exitBtn = document.getElementById('exit-btn');

let ws = null;
let state = null;       // sunucudan gelen oda durumu
let clockOffset = 0;    // sunucu saati - yerel saat
let screenKey = null;   // ekran değişmediyse input'ları silmemek için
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
  };
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = () => {
    if (state) connEl.hidden = false;
    setTimeout(connect, 1200);
  };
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
      render(prev);
      break;
    case 'error':
      toast(msg.msg);
      break;
  }
}

const serverNow = () => Date.now() + clockOffset;

// ---------- Ortak parçalar ----------

const me = () => state.players.find((p) => p.id === state.you);
const rival = () => state.players.find((p) => p.id !== state.you);

function scoreboard() {
  const a = me(), b = rival();
  return `
    <div class="scoreboard">
      <div class="sb-player">
        <span class="sb-name me">${esc(a.name)} (sen)</span>
        <span class="sb-score">${a.score}</span>
      </div>
      <div class="sb-mid">Tur ${state.round}<br>${state.target} puana</div>
      <div class="sb-player right">
        <span class="sb-name rival">${esc(b?.name ?? '—')}</span>
        <span class="sb-score">${b?.score ?? 0}</span>
        ${b && !b.online ? '<span class="offline">bağlantı yok</span>' : ''}
      </div>
    </div>`;
}

const timerBar = () => `<div class="timer" id="timer"><i></i></div>`;

// ---------- Ekranlar ----------

function render(prev) {
  const key = state ? `${state.phase}:${state.round}` : 'home';
  const same = key === screenKey;
  screenKey = key;
  app.classList.toggle('still', same); // aynı ekran yenilenirken giriş animasyonları tekrarlanmasın
  // XOX ya da bilmece dakikalarca sürebilir; tur ortasında da çıkılabilsin (diğer ekranların kendi bağlantısı var)
  exitBtn.hidden = !state || ['lobby', 'result', 'over'].includes(state.phase);

  if (!state) return same ? null : renderHome();
  const screens = { lobby: renderLobby, pick: renderPick, countdown: renderCountdown, guess: renderGuess, chain: turnScreen(renderChain), grid: turnScreen(renderGrid), wordle: turnScreen(renderWordle), result: renderResult, over: renderResult };
  screens[state.phase](same, prev);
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

function renderHome() {
  const params = new URLSearchParams(location.search);
  const invited = params.get('oda') || '';
  app.innerHTML = `
    <div class="logo">3<span>·</span>2<span>·</span>1</div>
    <p class="tagline">Arkadaşınla ya da bilgisayara karşı<br>futbol bilgi düellosu: <b>${MODES.length} farklı oyun</b>.</p>
    <div class="card stack">
      <div>
        <label for="name">Adın</label>
        <input id="name" maxlength="16" autocomplete="nickname" placeholder="Adın" value="${esc(store.get('name') || '')}">
      </div>
      ${invited ? '' : '<button class="primary full" id="create">Arkadaşınla oyna</button><button class="full" id="create-bot">Bilgisayara karşı oyna</button><div class="divider">ya da odaya katıl</div>'}
      <div class="row">
        <input id="code" class="code" inputmode="numeric" maxlength="4" placeholder="Kod" value="${esc(invited)}">
        <button class="${invited ? 'primary' : ''}" id="join">Katıl</button>
      </div>
    </div>
    <div class="card stack" id="recent" hidden>
      <h3>Son maçlar</h3>
      <div class="match-list" id="recent-list"></div>
    </div>`;

  const name = () => {
    const v = $('#name').value.trim();
    if (!v) { toast('Önce adını yaz.'); $('#name').focus(); return null; }
    store.set('name', v);
    return v;
  };
  $('#create')?.addEventListener('click', () => { const n = name(); if (n) send({ t: 'create', name: n }); });
  $('#create-bot')?.addEventListener('click', () => { const n = name(); if (n) send({ t: 'create', name: n, bot: true }); });
  $('#join').addEventListener('click', () => {
    const n = name();
    const code = $('#code').value.trim();
    if (!n) return;
    if (!/^\d{4}$/.test(code)) return toast('4 haneli oda kodunu yaz.');
    send({ t: 'join', code, name: n });
  });
  $('#code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#join').click(); });
  loadRecentMatches();
}

// Tek seçimlik düğme sırası (bitiş puanı, zorluk)
const segment = (id, label, options, value) => `
  <div role="group" aria-label="${label}">
    <p class="field-label">${label}</p>
    <div class="segment">${options.map(([v, text]) => `<button type="button" id="${id}-${v}" data-${id}="${v}" aria-pressed="${v === value}">${text}</button>`).join('')}</div>
  </div>`;

function renderLobby() {
  const isHost = state.host === state.you;
  const full = state.players.length >= 2;
  const bot = state.players.some((p) => p.bot);
  const mode = modeOf(state.mode);
  const link = `${location.origin}/?oda=${state.code}`;
  const focused = document.activeElement?.id; // ekran yeniden kurulunca klavye odağı kaybolmasın
  app.innerHTML = `
    ${bot ? '<h2 class="phase-title center">Bilgisayara karşı</h2>' : `
      <div class="card stack center">
        <p class="muted">Oda kodu</p>
        <div class="room-code">${state.code}</div>
        <button class="full" id="share">Davet linkini paylaş</button>
      </div>
      <div class="card stack">
        <h3>Oyuncular</h3>
        <div class="player-list">
          ${state.players.map((p) => `
            <div class="player-chip"><span class="dot ${p.online ? '' : 'off'}"></span>
              ${esc(p.name)}${p.id === state.you ? ' <span class="muted">(sen)</span>' : ''}${p.id === state.host ? ' <span class="muted small">· kurucu</span>' : ''}
            </div>`).join('')}
          ${full ? '' : '<div class="player-chip waiting"><span class="spinner"></span> Rakip bekleniyor…</div>'}
        </div>
      </div>`}
    ${isHost ? `
      <div class="card stack">
        <h3>Oyun seç</h3>
        <div class="mode-list" role="group" aria-label="Oyun">
          ${MODES.map((m) => `<button type="button" class="mode-card" id="mode-${m.id}" data-mode="${m.id}" aria-pressed="${m.id === mode.id}">${m.icon}<span><b>${m.name}</b><small>${m.tag}</small></span></button>`).join('')}
        </div>
        <p class="mode-how">${mode.how}</p>
        ${bot ? segment('level', 'Zorluk', LEVELS, state.level) : ''}
        ${segment('target', 'Kaç puanda biter?', state.targets.map((n) => [n, n]), state.target)}
        <button class="primary full" id="start" ${full ? '' : 'disabled'}>${full ? 'Başla' : 'Rakip bekleniyor'}</button>
      </div>` : `
      <div class="card stack">
        <h3>Maç ayarları</h3>
        <div class="setting-row"><span class="muted">Oyun</span><b>${mode.name}</b></div>
        <div class="setting-row"><span class="muted">Bitiş puanı</span><b>${state.target} puan</b></div>
        <p class="mode-how">${mode.how}</p>
      </div>
      <p class="center muted">Kurucunun oyunu başlatması bekleniyor…</p>`}
    <div class="grow"></div>
    <button class="link" id="leave">${bot ? 'Girişe dön' : 'Odadan çık'}</button>`;
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });

  $('#share')?.addEventListener('click', async () => {
    try {
      if (navigator.share) await navigator.share({ title: '3-2-1 Futbol', text: `Oda kodu: ${state.code}`, url: link });
      else { await navigator.clipboard.writeText(link); toast('Link kopyalandı'); }
    } catch {}
  });
  $('#start')?.addEventListener('click', () => send({ t: 'start' }));
  // Kurucu ayarı değiştirir değiştirmez 2. oyuncunun ekranına yansır
  app.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => send({ t: 'settings', mode: b.dataset.mode })));
  app.querySelectorAll('[data-level]').forEach((b) => b.addEventListener('click', () => send({ t: 'settings', level: b.dataset.level })));
  app.querySelectorAll('[data-target]').forEach((b) => b.addEventListener('click', () => send({ t: 'settings', target: Number(b.dataset.target) })));
  $('#leave').addEventListener('click', leave);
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
    const form = $('#guess-form');
    form.classList.remove('shake');
    void form.offsetWidth;
    form.classList.add('shake');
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

  const own = resultText(state);
  let cls = 'none', title, sub = '';
  if (own) {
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
  if (over) {
    const champ = a.score > (b?.score ?? 0);
    cls = champ ? 'win' : 'lose';
    title = champ ? '🏆 Maçı kazandın!' : `🏆 ${esc(b.name)} kazandı`;
    sub = `Son tur · ${sub}`;
  }

  const hitName = r.guess?.name;
  app.innerHTML = `
    ${scoreboard()}
    ${a.club || a.country ? versus() : ''}
    <div class="banner ${cls}"><h2>${title}</h2><p>${sub}</p></div>
    ${resultBody(state) ?? ''}
    ${r.total ? `
      <div class="card stack">
        <h3>Doğru cevaplar <span class="muted small">(${r.total} oyuncu${r.total > r.answers.length ? `, en bilinen ${r.answers.length}` : ''})</span></h3>
        <div class="answer-list">${r.answers.map((n) => `<span class="${n === hitName ? 'hit' : ''}">${esc(n)}</span>`).join('')}</div>
      </div>` : ''}
    <div class="grow"></div>
    ${over
      ? (state.host === state.you
          ? '<button class="primary full" id="again">Rövanş</button><button class="full" id="change-mode">Başka oyun seç</button>'
          : '<p class="center muted">Kurucu rövanşı başlatabilir.</p>')
      : `<button class="primary full" id="next" ${a.ready ? 'disabled' : ''}>${a.ready ? 'Rakip bekleniyor…' : 'Sonraki tur'}</button>`}
    <button class="link" id="leave">Odadan çık</button>`;

  $('#next')?.addEventListener('click', () => send({ t: 'next' }));
  $('#again')?.addEventListener('click', () => send({ t: 'start' }));
  $('#change-mode')?.addEventListener('click', () => send({ t: 'lobby' }));
  $('#leave').addEventListener('click', leave);
}

function leave() {
  if (!confirm('Odadan çıkmak istediğine emin misin?')) return;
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
  requestAnimationFrame(tick);
}

// ---------- Başlat ----------

exitBtn.addEventListener('click', leave);
render();
loadClubs().catch(() => toast('Takım listesi yüklenemedi.'));
loadCountries().catch(() => toast('Ülke listesi yüklenemedi.'));
loadPlayers().catch(() => {}); // öneri listesi yüklenmezse sessizce devam et
connect();
requestAnimationFrame(tick);

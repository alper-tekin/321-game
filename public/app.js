// Sunucu bağlantısı, ekran seçimi ve sayaçlar. Ekranlar: start.js (giriş, oda), match.js (maç), account.js (hesap).

import { $, closeDialog, toast } from './ui.js';
import { loadClubs, loadCountries, loadPlayers } from './search.js';
import { chooseMode, dropInvite, renderStart } from './start.js';
import { matchError, renderMatch } from './match.js';
import { accountRoute, loadMe, me as account, onPlay, onSessionChange, renderAccount } from './account.js';

let ws = null;
let state = null;       // sunucudan gelen oda durumu
let clockOffset = 0;    // sunucu saati - yerel saat
let pending = null;     // girişte seçilen oyun; oda açılınca sunucuya iletilir
let queued = null;      // bağlantı kurulmadan basılan oda isteği; bağlanınca gider
let shownRoute = null;  // ekrandaki hesap sayfası

// İsim kalıcı (localStorage); oda bilgisi sekmeye özel (sessionStorage), böylece aynı tarayıcıda iki sekme iki ayrı oyuncu olabilir
const storage = (area) => ({
  get(k) { try { return window[area].getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? window[area].removeItem(k) : window[area].setItem(k, v); } catch {} },
});
const store = storage('localStorage');
const session = storage('sessionStorage');
const now = () => Date.now() + clockOffset; // sunucu saati

// ---------- Bağlantı ----------

function connect() {
  if (ws && ws.readyState < 2) return; // zaten bağlı ya da bağlanıyor
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const socket = ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => {
    $('#conn').hidden = true;
    const code = session.get('room');
    const token = session.get('token');
    if (code && token) send({ t: 'rejoin', code, token });
    else if (queued) send(queued);
    queued = null;
  };
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = () => {
    if (ws !== socket) return;
    if (state) $('#conn').hidden = false;
    setTimeout(connect, 1200);
  };
}

// Giriş ya da çıkıştan sonra sunucu oyuncuyu yeni oturumla tanısın diye bağlantı yenilenir
function reconnect() {
  if (ws) { ws.onclose = null; ws.close(); }
  connect();
}

// Başka sayfaya geçilince tarayıcı bu sayfayı bellekte tutabilir: rakip bizi hâlâ bağlı sanmasın, dönünce yeniden bağlanılsın
window.addEventListener('pagehide', () => ws.close());
window.addEventListener('pageshow', (e) => { if (e.persisted) connect(); });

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
      closeDialog();
      render();
      break;
    case 'state': {
      clockOffset = msg.state.now - Date.now();
      state = msg.state;
      const mine = state.outcome?.[state.you];
      if (mine?.rating && account.user) account.user.ratings = { ...account.user.ratings, all: mine.rating }; // girişteki puan güncel kalsın
      if (pending && state.phase === 'lobby') {
        const { bot, mode, level } = pending;
        // Önce oyun seçilir (sunucu bitiş puanını oyununkine çeker), sonra maç başlar. Arada oda ekranı görünmez.
        if (state.mode !== mode) { send({ t: 'settings', mode }); break; }
        pending = null;
        if (bot) { send({ t: 'start', mode, level }); break; }
      }
      render();
      break;
    }
    case 'error':
      if (!(state && matchError(msg.msg))) toast(msg.msg);
      if (!state) dropInvite();
      break;
  }
}

// ---------- Ekran ----------

function render() {
  const route = state ? null : account.accounts && accountRoute(); // odadayken hesap ekranları açılmaz
  if (route) {
    const hash = location.hash, key = `${hash}:${route.page}`;
    if (shownRoute === key) return;
    shownRoute = key;
    return renderAccount(route, () => !state && shownRoute === key);
  }
  shownRoute = null;
  if (!state || state.phase === 'lobby') renderStart(state, tools);
  else {
    if (state.phase === 'over') closeDialog(); // "maçtan çık" sorusu açık kaldıysa
    renderMatch(state, tools);
  }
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
  now,
  create({ name, bot, mode, level }) { pending = { bot, mode, level }; enter({ t: 'create', name, bot }); },
  join(name, code) { pending = null; enter({ t: 'join', code, name }); },
  get user() { return account.user; },
};

// ---------- Sayaçlar ----------

const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
let lastCount = null;

function tick() {
  if (state?.deadline) {
    const left = Math.max(0, state.deadline - now());
    const clock = $('#sure');
    if (clock) {
      clock.firstElementChild.style.transform = `scaleX(${Math.min(1, left / state.duration)})`;
      clock.classList.toggle('az', left < 5000);
      setText(clock.lastElementChild, String(Math.ceil(left / 1000)));
    }
    const count = $('#count');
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
    const btn = $('.gonder');
    if (btn) {
      const wait = Math.ceil((state.lockUntil - now()) / 1000);
      setText(btn, wait > 0 ? `${wait} sn` : 'Gönder');
      btn.classList.toggle('kilitli', wait > 0);
    }
  }
  // Bağlantısı kopan rakibin dönme süresi
  for (const el of document.querySelectorAll('[data-until]')) setText(el, String(Math.max(0, Math.ceil((Number(el.dataset.until) - now()) / 1000))));
  requestAnimationFrame(tick);
}

// ---------- Başlat ----------

window.addEventListener('hashchange', () => { closeDialog(); if (!state) render(); });
onSessionChange(() => { shownRoute = null; reconnect(); render(); });
onPlay((mode) => {
  if (mode) chooseMode(mode);
  location.hash = '';
  render();
});
render();
// Hesap düğmesi ve ad kutusu oturuma göre; oyun sürüyorsa ekrana dokunulmaz
loadMe().then(() => { if (!state) render(); });
loadClubs().catch(() => toast('Takım listesi yüklenemedi.'));
loadCountries().catch(() => toast('Ülke listesi yüklenemedi.'));
loadPlayers().catch(() => {}); // öneri listesi yüklenmezse sessizce devam et
connect();
requestAnimationFrame(tick);

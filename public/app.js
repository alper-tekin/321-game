// Sunucu bağlantısı, ekran seçimi ve sayaçlar. Ekranlar: start.js (giriş, oda), match.js (maç), account.js (hesap).

import { $, closeDialog, toast } from './ui.js';
import { loadClubs, loadCountries, loadPlayers } from './search.js';
import { chooseMode, dropInvite, renderStart } from './start.js';
import { initMatch, matchError, renderMatch } from './match.js';
import { accountRoute, loadMe, me as account, onPlay, onSessionChange, renderAccount } from './account.js';
import { firstDraw, guardBack, initPhone, installed } from './phone.js';

let ws = null;
let state = null;       // sunucudan gelen oda durumu
let clockOffset = 0;    // sunucu saati - yerel saat
let pending = null;     // girişte seçilen oyun; oda açılınca sunucuya iletilir
let queued = null;      // bağlantı kurulmadan basılan oda isteği; bağlanınca gider
let invite = new URLSearchParams(location.search).get('oda'); // davetle açıldıysa: eski odaya dönülünce davet kaybolmasın
let rejoining = false;  // eski odaya dönme isteği yanıt bekliyor
let waiting = null;     // istek beklerken ana düğmenin yazısı
let hiddenAt = 0;       // uygulamanın arka plana geçtiği an
let shownRoute = null;  // ekrandaki hesap sayfası

// İsim kalıcı (localStorage); oda bilgisi sekmeye özel (sessionStorage), böylece aynı tarayıcıda iki sekme iki ayrı oyuncu olabilir.
// Telefona kurulu sürüm tek pencere: oda bilgisi kalıcı durur, telefon uygulamayı kapatsa da oyuncu odasına döner.
const storage = (area) => ({
  get(k) { try { return window[area].getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? window[area].removeItem(k) : window[area].setItem(k, v); } catch {} },
});
const store = storage('localStorage');
const session = storage(installed ? 'localStorage' : 'sessionStorage');
const now = () => Date.now() + clockOffset; // sunucu saati

// ---------- Bağlantı ----------

function connect() {
  if (ws && ws.readyState < 2) return; // zaten bağlı ya da bağlanıyor
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const socket = ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => {
    $('#conn').hidden = true;
    loadLists();
    const code = session.get('room');
    const token = session.get('token');
    rejoining = !!(code && token);
    if (rejoining) send({ t: 'rejoin', code, token }); // bekleyen istek, bunun yanıtından sonra
    else sendQueued();
  };
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = (e) => {
    if (ws !== socket) return;
    const moved = e.code === 4001; // aynı oyuncu başka pencereden bağlandı; bu pencere öne gelince yeniden bağlanır
    $('#conn').textContent = moved ? 'Oyun başka bir pencerede açık' : 'Bağlantı koptu, yeniden bağlanılıyor…';
    if (state) $('#conn').hidden = false;
    if (moved) return;
    setTimeout(connect, 1200);
  };
}

// Giriş ya da çıkıştan sonra sunucu oyuncuyu yeni oturumla tanısın diye bağlantı yenilenir
function reconnect() {
  const old = ws;
  ws = null;
  if (old) {
    old.onopen = old.onmessage = old.onclose = null;
    // Odadayken eski bağlantıyı sunucu kapatır: önce biz kapatırsak odada bekleyen misafir çıkmış sayılır
    if (!state || old.readyState === 0) old.close();
  }
  connect();
}

function sendQueued() {
  if (!queued) return;
  send(queued);
  queued = null;
  wait(null);
}

// Başka sayfaya geçilince tarayıcı bu sayfayı bellekte tutabilir: rakip bizi hâlâ bağlı sanmasın, dönünce yeniden bağlanılsın
window.addEventListener('pagehide', () => ws.close());
window.addEventListener('pageshow', (e) => { if (e.persisted) connect(); });
window.addEventListener('online', () => { if (queued) wait('Bağlanıyor…'); connect(); });
// Telefon arka plandaki bağlantıyı haber vermeden kesebilir: uzun aradan dönünce yenisi kurulur, oyuncu ölü bağlantıda beklemez
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > 20_000) reconnect();
  else connect();
});

function send(msg) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
  else toast('Bağlantı bekleniyor…');
}

function leftRoom() {
  session.set('room', null);
  session.set('token', null);
  state = null;
  closeDialog();
  render();
}

function onMessage(msg) {
  switch (msg.t) {
    case 'joined':
      session.set('room', msg.code);
      session.set('token', msg.token);
      history.replaceState(null, '', '/');
      if (rejoining && queued) { queued = pending = null; wait(null); } // eski odasına döndü: yeni istek o odaya karışmasın
      rejoining = false;
      break;
    case 'rejoinFailed': {
      rejoining = false;
      // Telefon arka plandayken lobiden düşen misafir aynı odaya yeniden girer
      const me = state?.players.find((p) => p.id === state.you);
      if (!queued && me && state.phase === 'lobby' && state.host !== state.you) queued = { t: 'join', code: state.code, name: me.name };
      leftRoom();
      sendQueued();
      break;
    }
    case 'left':
      leftRoom();
      break;
    case 'state': {
      clockOffset = msg.state.now - Date.now();
      state = msg.state;
      if (invite && invite !== state.code) {
        invite = null;
        if (['lobby', 'over'].includes(state.phase)) { send({ t: 'leave' }); break; } // oynanmayan eski oda bırakılır, davet açılır
        toast('Süren maçın var. Bitince davet linkini yeniden aç.');
      }
      invite = null;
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
  guardBack();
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
  wait(navigator.onLine === false ? 'İnternet bekleniyor…' : 'Bağlanıyor…');
}

// Ücretsiz sunucu boşta kalınca uyur; dört saniyede bağlanılamadıysa oyuncu neyi beklediğini görür
let waitTimer = null;
function wait(text) {
  clearTimeout(waitTimer);
  waiting = text;
  if (text === 'Bağlanıyor…') waitTimer = setTimeout(() => { wait('Sunucu uyanıyor…'); toast('Bir dakikayı bulabilir, maç kendiliğinden açılır.'); }, 4000);
  if (!state) render();
}

const tools = {
  store,
  send,
  now,
  create({ name, bot, mode, level }) { pending = { bot, mode, level }; enter({ t: 'create', name, bot }); },
  join(name, code) { pending = null; enter({ t: 'join', code, name }); },
  cancel() { if (queued) { queued = pending = null; clearTimeout(waitTimer); waiting = null; } },
  get waiting() { return waiting; },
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

// Listeler bağlantı kurulunca yüklenir; çevrimdışı açılışta yüklenemeyen, bağlantı gelince yeniden denenir
const lists = [loadClubs, loadCountries, loadPlayers].map((load) => ({ load, done: false }));
function loadLists() {
  for (const list of lists) {
    if (list.done) continue;
    list.done = true;
    list.load().then(() => $('#ara')?.dispatchEvent(new Event('input'))) // açık takım arama kutusu dolsun
      .catch(() => { list.done = false; if (list.load !== loadPlayers) toast('Listeler yüklenemedi.'); });
  }
}

initMatch(tools);
initPhone({
  inRoom: () => !!state,
  live: () => !!state && !['lobby', 'over'].includes(state.phase) && !state.players.some((p) => p.bot),
  leave: () => send({ t: 'leave' }),
});
window.addEventListener('hashchange', () => { closeDialog(); if (!state) render(); });
onSessionChange(() => { shownRoute = null; reconnect(); render(); });
onPlay((mode) => {
  tools.cancel();
  if (mode) chooseMode(mode);
  location.hash = '';
  render();
});
render();
firstDraw();
// Hesap düğmesi ve ad kutusu oturuma göre; oyun sürüyorsa ekrana dokunulmaz
loadMe().then(() => { if (!state) render(); });
connect();
requestAnimationFrame(tick);

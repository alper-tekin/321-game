// Hesap ekranları: giriş / kayıt, profil (oyun bazında puan ve maçlar, rozetler, hesap silme) ve sıralama.
// Adresler: #hesap, #oyuncu/<ad>, #siralama/<oyun>. Hesapsız oynamak aynen sürer; hesaplar kapalıysa bu ekranlar görünmez.

import { $, closeDialog, esc, fill, frame, onAction, openDialog, setClass, toast } from './ui.js';
import { MODES, modeOf } from './modes.js';
import { BADGES } from './badges.js';
import { SHIRT, emptyShirt, nameShirt, plainShirt } from './art.js';
import { THEME, gameList, toolbar } from './shell.js';

export const me = { accounts: false, user: null };
let changed = () => {}; // app.js: oturum değişince oyun bağlantısını yeniler
let playMode = () => {}; // app.js: seçilen oyunla girişe döner
let register = true;     // hesap ekranı kayıtla açılır; giriş ikinci sekmedir
let mode = 'all';        // profilde seçili oyun
let tab = 'matches';     // profilde açık sekme
let shown = null;        // ekrandaki profil

export function onSessionChange(fn) { changed = fn; }
export function onPlay(fn) { playMode = fn; }

export async function loadMe() {
  try {
    const res = await fetch('/api/me', { cache: 'no-store' });
    if (res.ok) Object.assign(me, await res.json());
  } catch {} // ağ yoksa hesap düğmesi görünmez, oyun yine açılır
  return me;
}

export function accountRoute() {
  let h = '';
  try { h = decodeURIComponent(location.hash.slice(1)); } catch {}
  if (h === 'hesap') return { page: me.user ? 'profile' : 'login', name: me.user?.name };
  if (h.startsWith('oyuncu/')) return { page: 'profile', name: h.slice('oyuncu/'.length) };
  if (h === 'siralama' || h.startsWith('siralama/')) return { page: 'board', mode: MODES.some((m) => m.id === h.split('/')[1]) ? h.split('/')[1] : 'all' };
  return null;
}

const link = (hash) => '#' + hash.split('/').map(encodeURIComponent).join('/');
const boardOf = (id) => (id === 'all' ? '#siralama' : `#siralama/${id}`);
const nameOf = (id) => (id === 'all' ? 'Genel' : modeOf(id).name);
const profileOf = (name) => link(`oyuncu/${name}`);

// Girişteki hesap düğmeleri; hesaplar kapalıysa görünmez
export const accountButtons = {
  board: () => me.accounts && ['board', 'Sıralama', 'go', '#siralama'],
  person: () => me.accounts && (me.user
    ? ['person', `<span>${esc(me.user.name)}</span>${me.user.ratings?.all ? `<b>${me.user.ratings.all}</b>` : ''}`, 'go', '#hesap', `Profilin: ${esc(me.user.name)}`]
    : ['person', '<span>Giriş yap</span>', 'go', '#hesap']),
};
onAction({ go: (hash) => { location.hash = hash; } });

async function request(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  }).catch(() => { throw new Error('Bağlantı sorunu, tekrar dene.'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Bağlantı sorunu, tekrar dene.');
  return data;
}

function ago(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'şimdi';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
  if (s < 30 * 86400) return `${Math.floor(s / 86400)} gün önce`;
  return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
}
const tally = (games, wins) => `${games} maçta ${wins} galibiyet`;

// current(): kullanıcı hâlâ bu sayfada mı (yükleme sürerken başka ekrana geçtiyse üstüne yazılmaz)
export async function renderAccount(route, current = () => true) {
  const key = `hesap:${location.hash}:${route.page}`;
  delete document.body.dataset.rakip;
  setClass(`e-hesap d-${{ login: 'giris', profile: 'profil', board: 'siralama' }[route.page]}`);
  if (route.page === 'login') return renderLogin();
  shown = null;
  if (route.page === 'profile') tab = 'matches';
  const title = route.page === 'board' ? 'Sıralama' : esc(route.name);
  const message = (text) => {
    frame(`${key}:${text}`, `<h2 class="sor">${title}</h2><div></div><div class="kay"><p class="bilgi" role="status">${esc(text)}</p></div>`);
    fill('.panel', `<h1>${title}</h1>${route.page === 'board' ? '' : '<button type="button" class="ana" data-do="go" data-v="#siralama">Sıralamaya dön</button>'}`);
  };
  const own = me.user?.name === route.name;
  toolbar([['games', 'Oyunlar', 'go', '#'], route.page === 'profile' && own ? accountButtons.board() : null,
    route.page === 'profile' && own ? null : me.user ? ['person', 'Profilim', 'go', '#hesap'] : ['person', 'Giriş yap', 'go', '#hesap'], THEME]);
  if (route.page === 'board') gameList(route.mode, (id) => { location.hash = boardOf(id); }, { general: true });
  else gameList(mode, chooseGame, { general: true, ratings: () => '–' });
  message('Yükleniyor…');
  try {
    const data = await request(route.page === 'board' ? `/api/leaderboard?mode=${encodeURIComponent(route.mode)}` : `/api/profile/${encodeURIComponent(route.name)}`);
    if (!current()) return;
    if (route.page === 'board') return renderBoard(route.mode, data.rows, key);
    shown = data;
    renderProfile();
  } catch (err) {
    if (current()) message(err.message);
  }
}

// ---------- Sıralama ----------

const PODIUM = [['#f2c230', '#111'], ['#cfd4da', '#111'], ['#c07a3e', '#111']];

function renderBoard(id, rows, key) {
  const mine = (r) => (me.user?.name === r.name ? 'ben' : '');
  const podium = PODIUM.map(([color, ink], i) => {
    const r = rows[i];
    return r ? `<a class="${mine(r)}" href="${profileOf(r.name)}">${plainShirt(color, String(i + 1), ink)}<span class="ad">${esc(r.name)}</span><b>${r.rating}</b></a>` : `<div>${emptyShirt()}<span class="ad">Boş</span></div>`;
  }).join('');
  const rest = rows.slice(3).map((r) => `<li style="display:contents"><a class="${mine(r)}" href="${profileOf(r.name)}">${plainShirt(mine(r) ? '#123f80' : '#1b1c1e', String(r.rank))}<span style="min-width:0"><span class="ad">${esc(r.name)}</span><small>${tally(r.games, r.wins)}</small></span><b>${r.rating}</b></a></li>`).join('');
  frame(`${key}:tablo`, `<h2 class="sor">${id === 'all' ? 'Genel Elo sıralaması' : `${nameOf(id)} sıralaması`}</h2><div class="kursu">${podium}</div>${rows.length
    ? `<ol class="sira kay" start="4" tabindex="0" aria-label="Dördüncü ve sonrası">${rest}</ol>`
    : '<div class="kay"><p class="bilgi">Bu oyunda henüz dereceli maç yok. Hesabı olan bir arkadaşınla oyna, listeye ilk sen gir.</p></div>'}`);
  fill('.panel', `<h1>Sıralama</h1><p class="oyun-tarif">Hesabı olan iki oyuncunun maçı Elo puanını değiştirir. Herkes 1000 puanla başlar.</p><div class="ikili">${me.user
    ? '<button type="button" class="ana" data-do="play">Maça başla</button>'
    : '<button type="button" class="ana" data-do="open">Hesap aç</button>'}<button type="button" class="yan" data-do="elo">Elo nasıl hesaplanır?</button></div>`);
}

// ---------- Profil ----------

function chooseGame(id) {
  mode = id;
  if (shown) renderProfile();
}

function renderProfile() {
  const p = shown, own = me.user?.name === p.name;
  const x = mode === 'all' ? p.all : p.modes[mode];
  const has = new Set(p.badges.map((b) => b.id));
  const matches = p.history.filter((h) => mode === 'all' || h.mode === mode);
  gameList(mode, chooseGame, { general: true, ratings: (id) => { const s = id === 'all' ? p.all : p.modes[id]; return s?.rated ? s.rating : '–'; } });

  const row = (h) => {
    const o = h.opponent, name = o.kind === 'bot' ? `Bilgisayar${h.level ? ` (${{ easy: 'Kolay', medium: 'Orta', hard: 'Zor' }[h.level]})` : ''}` : o.name;
    return `<li class="mac ${h.won ? 'g' : ''}"><span class="s"><span class="gizli">${h.won ? 'Galibiyet' : 'Mağlubiyet'}</span>${h.score.join('–')}</span><span style="min-width:0">${o.kind === 'account' && name !== 'Silinmiş hesap' ? `<a class="ad" href="${profileOf(name)}">${esc(name)}</a>` : `<span class="ad">${esc(name)}</span>`}<small>${mode === 'all' ? `${modeOf(h.mode).name}, ` : ''}${h.reason === 'forfeit' ? 'hükmen, ' : ''}${ago(h.at)}</small></span><b class="d">${h.rated ? `${h.delta < 0 ? '−' : '+'}${Math.abs(h.delta)}` : ''}</b></li>`;
  };
  const list = tab === 'badges'
    ? `<ul class="rozetler">${[...p.catalog].sort((a, b) => has.has(b.id) - has.has(a.id)).map((b) => `<li class="${has.has(b.id) ? '' : 'yok'}">${BADGES[b.id] ?? ''}<b>${esc(b.name)}</b><small>${esc(b.desc)}</small></li>`).join('')}</ul>`
    : matches.length ? `<ul class="maclar">${matches.map(row).join('')}</ul>`
    : `<p class="bilgi">${p.history.length ? `Son ${p.history.length} maç arasında ${nameOf(mode)} yok.` : own ? 'Henüz maç yok. İlk maçını bitirince burada görünür.' : 'Henüz maç yok.'}</p>`;

  frame(`profil:${p.name}`, `<h2 class="sor ${p.name.length > 11 ? 'uzun' : ''}">${esc(p.name)}</h2><div><div class="kim" id="kim"></div><div class="sekme" id="sekme" role="group" aria-label="Görünüm"></div></div><div class="kay" id="kay" tabindex="0"></div>`);
  fill('#kim', `${nameShirt(p.name, own)}<div><strong>${x.rating}</strong><p>${nameOf(mode)} Elo</p><p class="say">${x.played ? tally(x.played, x.won) : 'Henüz maç yok'}</p>${x.rated ? `<p class="say der">Dereceli: ${tally(x.rated, x.ratedWon)}</p>` : ''}</div>${mode === 'all' && p.rank ? `<div class="yer">${p.rank}. <small>sırada</small></div>` : ''}`);
  fill('#sekme', [['matches', 'Son maçlar'], ['badges', `Rozetler ${has.size}/${p.catalog.length}`]].map(([id, text]) => `<button type="button" data-do="tab" data-v="${id}" aria-pressed="${tab === id}">${text}</button>`).join(''));
  fill('#kay', list);

  const board = `<button type="button" class="yan" data-do="go" data-v="${boardOf(mode)}">${nameOf(mode)} sıralaması</button>`.replace('Genel sıralaması', 'Genel sıralama');
  fill('.panel', own
    ? `<h1>Profilin</h1><p class="oyun-tarif">Soldan bir oyun seçince o oyundaki puanın ve maçların görünür.</p><div class="ikili"><button type="button" class="ana" data-do="play">Maça başla</button>${board}</div><div class="ikili sessiz"><button type="button" data-do="logout">Çıkış yap</button><button type="button" data-do="askDelete">Hesabı sil</button></div>`
    : `<h1>${esc(p.name)}</h1><p class="oyun-tarif">Soldan bir oyun seçince o oyundaki puanı ve maçları görünür.</p>${board}`);
}

// ---------- Giriş ve kayıt ----------

// Formanın sırtında yazılan ad görünür
function backShirt(name) {
  const text = (name || 'Adın').toLocaleUpperCase('tr'), n = [...text].length;
  return `<svg viewBox="0 3 64 58" role="img" aria-label="Formanın arkasında adın"><path d="${SHIRT.replace('q-10 9-20 0', 'q-10 5-20 0')}" fill="#2b86ff" stroke="#111" stroke-width="2.4" stroke-linejoin="round"/><text x="32" y="23.5" text-anchor="middle" font-size="${Math.min(9.5, 71.3 / Math.max(4, n)).toFixed(1)}" fill="#fff"${n > 9 ? ' textLength="27" lengthAdjust="spacingAndGlyphs"' : ''}>${esc(text)}</text><text x="32" y="43" text-anchor="middle" font-size="${register ? 14 : 21}" fill="#fff">${register ? 1000 : 10}</text></svg>`;
}

function renderLogin() {
  const typed = $('#hesap-form [name=username]')?.value ?? '';
  gameList(null, (id) => playMode(id));
  toolbar([['games', 'Oyunlar', 'go', '#'], accountButtons.board(), THEME]);
  frame(`giris:${register}`, `<h2 class="sor">${register ? 'Herkes 1000 puanla başlar' : 'Hesabına gir'}</h2><div class="sirt" id="sirt"></div>`);
  fill('#sirt', backShirt(typed));
  fill('.panel', `<h1>${register ? 'Hesap aç' : 'Giriş yap'}</h1><p class="oyun-tarif">Maç geçmişin, Elo puanın ve rozetlerin hesabında saklanır. Hesapsız da oynayabilirsin.</p>
    <div class="iki-sec" role="group" aria-label="Hesap aç ya da giriş yap">${[['new', 'Hesap aç', register], ['old', 'Giriş yap', !register]].map(([v, text, on]) => `<button type="button" data-do="entry" data-v="${v}" aria-pressed="${on}">${text}</button>`).join('')}</div>
    <form class="gir" id="hesap-form" novalidate>
      <label>Kullanıcı adı<input name="username" autocomplete="username" maxlength="16" autocapitalize="off" spellcheck="false">${register ? '<small>3-16 karakter: harf, rakam, nokta, alt çizgi</small>' : ''}</label>
      <label>Şifre<input name="password" type="password" autocomplete="${register ? 'new-password' : 'current-password'}" maxlength="200">${register ? '<small>En az 8 karakter</small>' : ''}</label>
      <p class="hata" id="hata" role="alert"></p><button class="ana">${register ? 'Hesabımı aç' : 'Giriş yap'}</button>
    </form>`);
  $('#hesap-form [name=username]').value = typed;
}

const HOW = `<h2>Elo nasıl hesaplanır?</h2><p>Kazanan puan alır, kaybeden aynı puanı verir. Rakibin ne kadar güçlüyse o kadar çok kazanırsın.</p>
  <div class="ornek"><div>Senden 200 puan yukarıdaki rakibi yenmek <b>+24</b></div><div>Aynı puandaki rakibi yenmek <b>+16</b></div><div>Senden 200 puan aşağıdaki rakibi yenmek <b>+8</b></div></div>
  <p>Aynı rakiple 24 saat içinde her yeni maçta değişim yarıya iner. Bilgisayara ya da hesabı olmayan birine karşı maçlar Elo’yu değiştirmez.</p><button type="button" data-do="close">Tamam</button>`;
const DELETE = `<h2>Hesabını sil</h2><p>Hesabın, maç geçmişin, Elo puanların ve rozetlerin kalıcı olarak silinir. Rakiplerinin geçmişinde adın “Silinmiş hesap” olarak görünür. Bu geri alınamaz.</p>
  <form id="sil-form" novalidate><label>Şifren<input type="password" name="password" maxlength="200" autocomplete="current-password"></label><p class="hata" role="alert"></p><div class="dugmeler"><button type="button" data-do="close">Vazgeç</button><button class="sil">Hesabımı kalıcı olarak sil</button></div></form>`;

function signedOut(text) {
  me.user = null;
  mode = 'all';
  location.hash = '';
  changed();
  toast(text);
}

onAction({
  tab: (v) => { tab = v; renderProfile(); },
  entry: (v) => { register = v === 'new'; renderLogin(); $('#hesap-form [name=username]').focus(); },
  open: () => { register = true; location.hash = '#hesap'; },
  play: () => playMode(mode === 'all' ? null : mode),
  elo: () => openDialog(HOW),
  askDelete: () => openDialog(DELETE),
  async logout(_, button) {
    button.disabled = true;
    try {
      await request('/api/logout', { method: 'POST', body: {} });
      signedOut('Çıkış yaptın.');
    } catch (err) {
      button.disabled = false;
      toast(err.message);
    }
  },
});

document.addEventListener('input', (e) => { if (e.target.matches('#hesap-form [name=username]')) fill('#sirt', backShirt(e.target.value.trim())); });

document.addEventListener('submit', async (e) => {
  const form = e.target;
  if (!form.matches('#hesap-form,#sil-form')) return;
  e.preventDefault();
  const send = form.querySelector('button:not([type=button])'), error = form.querySelector('.hata');
  send.disabled = true;
  error.textContent = '';
  try {
    if (form.id === 'sil-form') {
      await request('/api/account', { method: 'DELETE', body: { password: form.elements.password.value } });
      closeDialog();
      return signedOut('Hesabın silindi.');
    }
    const fresh = register;
    const { user } = await request(fresh ? '/api/register' : '/api/login', { method: 'POST', body: { username: form.elements.username.value.trim(), password: form.elements.password.value } });
    await loadMe();
    mode = 'all';
    location.hash = fresh ? '#hesap' : '';
    changed();
    toast(fresh ? `Hesabın açıldı, hoş geldin ${user.name}.` : `Hoş geldin, ${user.name}.`);
  } catch (err) {
    error.textContent = err.message;
    send.disabled = false;
  }
});

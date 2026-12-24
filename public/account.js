// Hesap ekranları: giriş / kayıt, profil (maç geçmişi, oyun bazında galibiyet, rozetler, hesap silme) ve sıralama.
// Adresler: #hesap, #oyuncu/<ad>, #siralama/<oyun>. Hesapsız oynamak aynen sürer; hesaplar kapalıysa bu ekranlar görünmez.

import { $, app, esc, toast } from './ui.js';
import { MODES, modeOf } from './modes.js';

export const me = { accounts: false, user: null };
let changed = () => {}; // app.js: oturum değişince oyun bağlantısını yeniler
let tab = 'login';

export function onSessionChange(fn) { changed = fn; }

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
  if (h === 'siralama' || h.startsWith('siralama/')) return { page: 'board', mode: h.split('/')[1] || 'all' };
  return null;
}

const link = (hash) => '#' + hash.split('/').map(encodeURIComponent).join('/');
const back = '<a class="back-link" href="#">← Oyuna dön</a>';

// Sağ üstteki hesap düğmesi: girişte "Giriş", hesapla "Ad · Elo"
export function updateAccountButton(inRoom) {
  const btn = document.getElementById('account-btn');
  btn.hidden = !me.accounts || inRoom;
  const rating = me.user?.ratings?.all;
  btn.innerHTML = me.user ? `<span>${esc(me.user.name)}</span>${rating ? `<b>${rating}</b>` : ''}` : '<span>Giriş</span>';
  btn.setAttribute('aria-label', me.user ? `Profilin: ${me.user.name}` : 'Giriş yap ya da hesap aç');
}

async function request(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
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

const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');

// current(): kullanıcı hâlâ bu sayfada mı (yükleme sürerken başka ekrana geçtiyse üstüne yazılmaz)
export async function renderAccount(route, current = () => true) {
  if (route.page === 'login') return renderLogin();
  app.innerHTML = `<div class="acct">${back}<p class="muted center">Yükleniyor…</p></div>`;
  try {
    const data = await request(route.page === 'board' ? `/api/leaderboard?mode=${encodeURIComponent(route.mode)}` : `/api/profile/${encodeURIComponent(route.name)}`);
    if (!current()) return;
    return route.page === 'board' ? renderBoard(route.mode, data) : renderProfile(data);
  } catch (err) {
    if (!current()) return;
    app.innerHTML = `<div class="acct">${back}<h1>${route.page === 'board' ? 'Sıralama' : esc(route.name)}</h1><p class="form-error">${esc(err.message)}</p></div>`;
  }
}

function renderLogin() {
  const register = tab === 'register';
  app.innerHTML = `
    <div class="acct">
      ${back}
      <h1>${register ? 'Hesap aç' : 'Hesabına gir'}</h1>
      <p class="muted">Hesapla maç geçmişin, galibiyetlerin ve rozetlerin saklanır. İki hesaplı oyuncunun maçı Elo puanını değiştirir. Hesapsız oynamak da serbest.</p>
      <div class="segment" role="group" aria-label="Giriş ya da kayıt">
        <button type="button" data-tab="login" aria-pressed="${!register}">Giriş yap</button>
        <button type="button" data-tab="register" aria-pressed="${register}">Hesap aç</button>
      </div>
      <form id="acct-form" class="acct-form" novalidate>
        <label>Kullanıcı adı<input id="acct-name" name="username" autocomplete="username" maxlength="16" required autocapitalize="off" spellcheck="false"></label>
        <label>Şifre<input id="acct-pass" name="password" type="password" autocomplete="${register ? 'new-password' : 'current-password'}" maxlength="200" required></label>
        ${register ? '<p class="muted small">Kullanıcı adı 3-16 karakter: harf, rakam, nokta, alt çizgi. Şifre en az 8 karakter.</p>' : ''}
        <p class="form-error" id="acct-error" role="alert"></p>
        <button class="primary full" id="acct-send">${register ? 'Hesap aç' : 'Giriş yap'}</button>
      </form>
      <a class="text-link" href="#siralama">Sıralama tablosu</a>
    </div>`;
  app.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; renderLogin(); $('#acct-name').focus(); }));
  $('#acct-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const send = $('#acct-send');
    send.disabled = true;
    $('#acct-error').textContent = '';
    try {
      const { user } = await request(register ? '/api/register' : '/api/login', { method: 'POST', body: { username: $('#acct-name').value, password: $('#acct-pass').value } });
      await loadMe();
      location.hash = '';
      changed();
      toast(register ? `Hesabın açıldı, hoş geldin ${user.name}.` : `Hoş geldin, ${user.name}.`);
    } catch (err) {
      $('#acct-error').textContent = err.message;
      send.disabled = false;
    }
  });
}

function renderProfile(p) {
  const own = me.user && me.user.name === p.name;
  const has = new Set(p.badges.map((b) => b.id));
  const modes = MODES.map((m) => ({ m, s: p.modes[m.id] })).filter(({ s }) => s.played > 0);
  app.innerHTML = `
    <div class="acct">
      ${back}
      <h1>${esc(p.name)}</h1>
      <div class="elo-big">
        <b>${p.all.rating}</b>
        <span>Genel Elo · ${p.all.rated ? `${p.all.rated} dereceli maç, ${p.all.ratedWon} galibiyet${p.rank ? ` · ${p.rank}.&nbsp;sırada` : ''}` : 'henüz dereceli maç yok'}</span>
      </div>
      <section>
        <h2>Oyunlar</h2>
        ${modes.length ? `<div class="table">${modes.map(({ m, s }) => `
          <a class="table-row" href="${link(`siralama/${m.id}`)}"><span>${m.name}</span><span class="muted">${s.won} / ${s.played} galibiyet</span><b>${s.rated ? s.rating : '—'}</b></a>`).join('')}
        </div>` : '<p class="muted">Henüz maç yok.</p>'}
      </section>
      <section>
        <h2>Rozetler <span class="muted small">${has.size} / ${p.catalog.length}</span></h2>
        <ul class="badges">${p.catalog.map((b) => `<li class="${has.has(b.id) ? 'got' : ''}" title="${esc(b.desc)}"><b>${esc(b.name)}</b><span>${esc(b.desc)}</span></li>`).join('')}</ul>
      </section>
      <section>
        <h2>Son maçlar</h2>
        ${p.history.length ? `<div class="table">${p.history.map((h) => `
          <div class="table-row history ${h.won ? 'won' : 'lost'}">
            <span><b>${h.won ? 'G' : 'M'}</b> ${modeOf(h.mode).name} · ${h.opponent.kind === 'bot' ? `Bilgisayar${h.level ? ` (${{ easy: 'kolay', medium: 'orta', hard: 'zor' }[h.level]})` : ''}` : h.opponent.kind === 'account' && h.opponent.name !== 'Silinmiş hesap' ? `<a href="${link(`oyuncu/${h.opponent.name}`)}">${esc(h.opponent.name)}</a>` : esc(h.opponent.name)}</span>
            <span class="muted">${h.score.join('–')}${h.reason === 'forfeit' ? ' · hükmen' : ''} · ${ago(h.at)}</span>
            <b class="${h.delta > 0 ? 'up' : h.delta < 0 ? 'down' : ''}">${h.rated ? signed(h.delta) : ''}</b>
          </div>`).join('')}</div>` : '<p class="muted">Henüz maç yok.</p>'}
      </section>
      ${own ? `
      <section class="own">
        <button type="button" class="full" id="logout">Çıkış yap</button>
        <details>
          <summary>Hesabı sil</summary>
          <form id="delete-form" class="acct-form" novalidate>
            <p class="muted small">Hesabın, maç geçmişin, Elo puanların ve rozetlerin kalıcı olarak silinir. Rakiplerinin geçmişinde adın "Silinmiş hesap" olarak görünür. Bu geri alınamaz.</p>
            <label>Şifren<input id="delete-pass" type="password" autocomplete="current-password" maxlength="200" required></label>
            <p class="form-error" id="delete-error" role="alert"></p>
            <button class="danger full" id="delete-send">Hesabımı kalıcı olarak sil</button>
          </form>
        </details>
      </section>` : ''}
      <a class="text-link" href="#siralama">Sıralama tablosu</a>
    </div>`;
  if (!own) return;
  $('#logout').addEventListener('click', async () => {
    await request('/api/logout', { method: 'POST', body: {} }).catch(() => {});
    me.user = null;
    location.hash = '';
    changed();
    toast('Çıkış yaptın.');
  });
  $('#delete-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#delete-send').disabled = true;
    try {
      await request('/api/account', { method: 'DELETE', body: { password: $('#delete-pass').value } });
      me.user = null;
      location.hash = '';
      changed();
      toast('Hesabın silindi.');
    } catch (err) {
      $('#delete-error').textContent = err.message;
      $('#delete-send').disabled = false;
    }
  });
}

function renderBoard(mode, { rows }) {
  const tabs = [{ id: 'all', name: 'Genel' }, ...MODES];
  app.innerHTML = `
    <div class="acct">
      ${back}
      <h1>Sıralama</h1>
      <nav class="mode-pills" aria-label="Oyun">${tabs.map((m) => `<a href="${link(`siralama/${m.id}`)}" ${m.id === mode ? 'aria-current="page"' : ''}>${m.name}</a>`).join('')}</nav>
      ${rows.length ? `<ol class="table ranking">${rows.map((r) => `
        <li class="table-row ${me.user?.name === r.name ? 'mine' : ''}"><span class="rank">${r.rank}</span><a href="${link(`oyuncu/${r.name}`)}">${esc(r.name)}</a><span class="muted">${r.wins} / ${r.games}</span><b>${r.rating}</b></li>`).join('')}
      </ol>` : '<p class="muted">Bu oyunda henüz dereceli maç yok. Hesabı olan bir arkadaşınla oyna, listeye ilk sen gir.</p>'}
      <p class="muted small">Herkes 1000 puanla başlar. Yalnız iki hesaplı oyuncunun maçı puanı değiştirir; aynı ikilinin 24 saatteki her yeni maçında değişim yarıya iner.</p>
      ${me.user ? `<a class="text-link" href="${link(`oyuncu/${me.user.name}`)}">Profilin</a>` : `<a class="text-link" href="#hesap">Giriş yap ya da hesap aç</a>`}
    </div>`;
}

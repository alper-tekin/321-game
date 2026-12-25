// Giriş (oyun, rakip, ad) ve oda (kod, iki oyuncu, ayarlar) ekranları.

import { $, esc, fill, frame, nameTag, onAction, setClass, toast } from './ui.js';
import { HEADLINE, LEVELS, MODES, modeOf } from './modes.js';
import { PICTURES, emptyShirt, nameShirt } from './art.js';
import { THEME, gameList, toolbar } from './shell.js';
import { accountButtons } from './account.js';
import { sample } from './stage.js';
import { canShare, shareLink } from './phone.js';

let tools; // app.js'ten gelir: store, send, create, join, user, waiting, cancel
let room;  // odadaysak sunucudaki durum, girişteysek null
const pick = {}; // girişteki seçimler: mode, rival ('friend' | 'bot' | 'code'), level
let shared = null; // davet linki bu oda için kopyalandı
let typed = null; // yazılmakta olan ad: panel yeniden çizilirse kaybolmasın

let invited = new URLSearchParams(location.search).get('oda') || ''; // davet linkindeki oda; girilince ya da oda yoksa silinir

export function renderStart(state, given) {
  tools = given;
  room = state;
  const { store } = tools;
  pick.mode ??= MODES.some((m) => m.id === store.get('mode')) ? store.get('mode') : 'classic';
  pick.rival ??= store.get('rival') === 'bot' ? 'bot' : 'friend';
  pick.level ??= LEVELS.some(([id]) => id === store.get('level')) ? store.get('level') : 'medium';
  typed ??= store.get('name') || '';
  if (room) { invited = ''; drawRoom(); } else drawHome();
}

// Hesap ekranından oyun seçerek dönülünce
export function chooseMode(mode) {
  pick.mode = mode;
}

// Davet edilen oda kapanmış ya da doluysa normal giriş açılır
export function dropInvite() {
  if (!invited) return;
  invited = '';
  history.replaceState(null, '', '/');
  drawHome();
}

const group = (cls, act, label, options, value) => `<div class="${cls}" role="group" aria-label="${label}">${options.map(([v, text]) => `<button type="button" data-do="${act}" data-v="${v}" aria-pressed="${v === value}">${text}</button>`).join('')}</div>`;

// ---------- Giriş ----------

function drawHome() {
  const mode = modeOf(pick.mode);
  setClass(`e-giris ${invited ? 'd-davet' : ''}`);
  document.body.dataset.rakip = invited ? 'davet' : { friend: 'arkadas', bot: 'bot', code: 'kod' }[pick.rival];
  gameList(mode.id, (id) => choose({ mode: id }), { off: !!invited });
  toolbar([accountButtons.board(), THEME, accountButtons.person()]);
  sample(mode.id);

  const bot = !invited && pick.rival === 'bot';
  // Hesapla girildiyse ad sorulmaz: oyuncu hesabın adıyla oynar
  const name = tools.user || bot ? '' : `<input name="ad" value="${esc(typed)}" placeholder="Adın" aria-label="Adın" maxlength="16" autocomplete="nickname">`;
  const code = !invited && pick.rival === 'code' ? '<input name="kod" placeholder="Kod" aria-label="Oda kodu" inputmode="numeric" maxlength="4" autocomplete="off">' : '';
  fill('.panel', `<h1>${invited ? 'Arkadaşın seni maça çağırdı' : HEADLINE}</h1>
    <p class="oyun-tarif" aria-live="polite">${invited ? `Oda kodu ${esc(invited)}. Oyunu odayı kuran seçer.` : mode.brief}</p>
    ${group('rakip', 'rival', 'Rakip', [['friend', 'Arkadaş'], ['bot', 'Bilgisayar'], ['code', 'Kodum var']], pick.rival)}
    ${group('seviye', 'level', 'Bilgisayarın seviyesi', LEVELS, pick.level)}
    <form class="basla" id="basla">${name}${code}<button class="ana" ${tools.waiting ? 'disabled' : ''}>${tools.waiting ? tools.waiting : invited || code ? 'Odaya gir' : bot ? 'Maçı başlat' : 'Arkadaşını çağır'}</button></form>`);
}

function choose(change) {
  if (room) return tools.send({ t: 'settings', ...change });
  tools.cancel(); // beklerken seçim değişirse eski istek gitmesin
  Object.assign(pick, change);
  for (const [k, v] of Object.entries(change)) if (v !== 'code') tools.store.set(k, v);
  drawHome();
}

document.addEventListener('input', (e) => { if (e.target.matches('#basla [name=ad]')) typed = e.target.value; });

// Tek ana düğme: seçime göre odaya katılır, maçı başlatır ya da oda açar
document.addEventListener('submit', (e) => {
  if (!e.target.matches('#basla')) return;
  e.preventDefault();
  const bot = !invited && pick.rival === 'bot';
  const nameBox = $('#basla [name=ad]'), codeBox = $('#basla [name=kod]');
  const name = nameBox?.value.trim() || tools.user?.name || (bot && (typed.trim() || 'Oyuncu'));
  if (!name) { toast('Adını yaz.'); return nameBox.focus(); }
  if (nameBox) tools.store.set('name', name);
  const code = invited || codeBox?.value.trim();
  if (code === undefined) return tools.create({ name, bot, mode: pick.mode, level: pick.level });
  if (!/^\d{4}$/.test(code)) {
    toast('4 haneli oda kodunu yaz.');
    if (invited) dropInvite(); // bozuk davet linki
    return codeBox?.focus();
  }
  tools.join(name, code);
});

// ---------- Oda ----------

function drawRoom() {
  const mode = modeOf(room.mode);
  const me = room.players.find((p) => p.id === room.you), rival = room.players.find((p) => p.id !== room.you);
  const host = room.host === room.you, bot = !!rival?.bot;
  const stage = !rival ? 'bekle' : !host ? 'misafir' : bot ? 'bot' : 'geldi';
  delete document.body.dataset.rakip;
  setClass(`e-oda d-${stage}`);
  gameList(mode.id, (id) => choose({ mode: id }), { off: !host });
  toolbar([THEME, ['leave', 'Odadan çık', 'leave']]);
  frame(`oda:${room.code}`, '<h1 class="sor" id="sor" aria-live="polite"></h1><div class="alan oda"><div class="k" id="benim"></div><div class="k b" id="onun"></div><div id="alt"></div></div>');
  fill('#sor', { bekle: 'Kodu arkadaşına gönder', geldi: `${esc(rival?.name)} geldi, maçı başlat`, misafir: `${esc(rival?.name)} başlatınca maç açılır`, bot: 'Sıradaki oyunu seç' }[stage]);

  const side = (p, mine) => `${nameShirt(p.name, mine)}${nameTag(p.name)}${p.elo ? `<small>${p.elo} Elo</small>` : ''}`;
  fill('#benim', side(me, true));
  fill('#onun', rival ? side(rival, false) : `${emptyShirt()}<span class="ad">Arkadaşın</span>`);
  $('#onun').className = `k b ${rival && !bot ? 'geldi' : ''}`;
  $('#alt').className = rival ? 'kural' : 'kod';
  fill('#alt', rival ? `${PICTURES[mode.id]}<p>${mode.rule}</p>` : `<b>${room.code}</b><span role="status">${shared === room.code ? 'Link kopyalandı, arkadaşın bekleniyor' : 'Arkadaşın bekleniyor'}</span>`);

  fill('.panel', `<h1>${mode.name}</h1><p class="oyun-tarif">${mode.brief}</p>${room.rated ? '<p class="elo-not">Elo maçı: ikinizin de hesabı var</p>' : ''}${host
    ? `<div class="puan oda-dar"><span>Kaç puanda bitsin?</span>${group('secenek sayi', 'target', 'Kaç puanda bitsin?', room.targets.map((n) => [n, n]), room.target)}</div>${bot ? group('secenek', 'level', 'Bilgisayarın seviyesi', LEVELS, room.level) : ''}
       <button type="button" class="ana" data-do="${rival ? 'start' : 'share'}">${rival ? 'Maçı başlat' : `Davet linkini ${canShare() ? 'gönder' : 'kopyala'}`}</button>`
    : `<p class="bekle">${room.target} puana ulaşan kazanır</p>`}`);
}

async function share() {
  const { code } = room;
  const url = `${location.origin}/?oda=${code}`;
  try {
    if (canShare()) return await shareLink({ title: '3-2-1', text: `Oda kodu: ${code}`, url });
    await navigator.clipboard.writeText(url);
    shared = code;
    if (room?.code === code && room.phase === 'lobby') drawRoom();
  } catch (err) {
    if (err.name !== 'AbortError') toast(`Link kopyalanamadı. Oda kodu: ${code}`);
  }
}

onAction({
  rival: (v) => choose({ rival: v }),
  level: (v) => choose({ level: v }),
  target: (v) => choose({ target: Number(v) }),
  start: () => tools.send({ t: 'start' }),
  share,
});

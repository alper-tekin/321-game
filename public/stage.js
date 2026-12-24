// Giriş ekranındaki örnek: seçilen oyunun bir turu kendi kendine oynar. Kutuya dokunan ziyaretçi turu devralır.
// Bütün örnekler aynı dili konuşur: bir boşluk (?) vardır, cevap oraya oturur.

import { $, esc, logoImg } from './ui.js';
import { clubs, searchClubNames, searchPlayers } from './search.js';
import { closeEnough, normalize } from './normalize.js';
import { cleanWord } from './words.js';
import { LINEUPS, SAMPLES } from './samples.js';
import { pitch } from './pitch.js';

const FLAGS = {
  br: '<svg viewBox="0 0 60 42" class="flag-svg" aria-hidden="true"><rect width="60" height="42" rx="4" fill="#1f9d4d"/><path d="M30 5 54 21 30 37 6 21z" fill="#ffd93b"/><circle cx="30" cy="21" r="8.500" fill="#25408f"/></svg>',
  de: '<svg viewBox="0 0 60 42" class="flag-svg" aria-hidden="true"><rect width="60" height="42" rx="4" fill="#1b1b1b"/><path d="M0 14h60v14H0z" fill="#d6202a"/><path d="M0 28h60v10a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4z" fill="#ffce2e"/></svg>',
};
const badge = (c) => (c.flag ? FLAGS[c.flag] : logoImg(c.logo, 'badge'));
const side = (c) => `<span class="side">${badge(c)}<b>${esc(c.name)}</b></span>`;
const slot = (said) => `<span class="slot ${said ? 'filled' : ''}">${said ? esc(said) : '?'}</span>`;

const pairing = (s, said) => `<div class="pairing">${side(s.a)}${slot(said)}${side(s.b)}</div>`;

function tiles(s, said, typed) {
  const row = (word, marks) => `<div class="tiles" style="--n:${s.word.length}">${Array.from({ length: s.word.length }, (_, i) => `<span class="tile ${marks ? `m-${marks[i]}` : word[i] ? 'typed' : ''}">${(word[i] ?? '').toUpperCase()}</span>`).join('')}</div>`;
  return `<div class="wordle">${s.rows.map((r) => row(r.word, r.marks)).join('')}${said ? row(s.word, 'g'.repeat(s.word.length)) : row(typed ?? '')}</div>`;
}

const SCENES = {
  classic: { ask: 'İkisinde de oynayan kim?', draw: pairing },
  country: { ask: 'Fener’den bir Brezilyalı…', draw: pairing },
  common: {
    ask: 'İkisinin de oynadığı takım…',
    draw: (s, said) => `<div class="pairing people"><b>${esc(s.a)}</b><span class="slot crest ${said ? 'filled' : ''}">${said ? logoImg(clubs.find((c) => c.name === said)?.logo ?? s.logo, 'badge') : '?'}</span><b>${esc(s.b)}</b></div>`,
  },
  career: { ask: 'Bu futbolcu kim?', draw: (s, said) => `<div class="path ${said ? 'open' : ''}">${s.clubs.map((c, i) => `<span style="--i:${i}">${badge(c)}</span>`).join('')}</div>${slot(said)}` },
  chain: {
    ask: 'Kaká ile oynamış biri…',
    draw: (s, said) => `<div class="links">${s.links.map((l, i) => `<b>${esc(l.name)}</b><span>${i < s.links.length - 1 || said ? badge(l.club) : '<i>?</i>'}</span>`).join('')}${slot(said)}</div>`,
  },
  grid: {
    ask: 'Beşiktaş + Almanya: kim?',
    draw(s, said) {
      const head = (h, on) => `<div class="head ${on ? 'on' : ''}">${badge(h)}<span>${esc(h.name)}</span></div>`;
      const cell = (i) => {
        const c = i === s.open && said ? ['X', said] : s.cells[i];
        const won = said && s.line.includes(i) ? 'won down' : '';
        return c ? `<div class="cell ${c[0] === 'X' ? 'me' : 'rival'} ${won}"><i>${c[0]}</i><span>${esc(c[1])}</span></div>` : `<div class="cell ${i === s.open ? 'picked' : ''}">${i === s.open ? '<i>?</i>' : ''}</div>`;
      };
      return `<div class="board"><div></div>${s.cols.map((c, x) => head(c, !said && x === s.open % 3)).join('')}${s.rows.map((r, y) => head(r, !said && y === Math.floor(s.open / 3)) + [0, 1, 2].map((x) => cell(y * 3 + x)).join('')).join('')}</div>`;
    },
  },
  wordleClub: { ask: '8 harfli bir takım…', draw: tiles, live: true },
  wordlePlayer: { ask: '6 harfli bir soyadı…', draw: tiles, live: true },
  lineup: {
    ask: 'Kadrodan bir isim…',
    draw(s, said) {
      const team = LINEUPS[0];
      const open = new Set(team.players.flatMap((p, i) => ([1, 7, 9, 3, 22].includes(p.no) ? [i] : [])));
      const hit = said ? team.players.findIndex((p) => p.name === said) : -1;
      if (hit >= 0) open.add(hit);
      return pitch(team, { open: (i) => open.has(i), fresh: hit });
    },
  },
};

// Yazılan, kabul edilen adlardan birine uyuyor mu? Soyadı da yeter.
export function findName(text, names) {
  const n = normalize(text);
  if (n.length < 2) return null;
  return names.find((x) => normalize(x) === n)
    ?? names.find((x) => { const k = normalize(x); const last = k.split(' ').pop(); return last === n || closeEnough(n, k) || closeEnough(n, last); }) ?? null;
}

const accepts = (id) => (id === 'lineup' ? LINEUPS[0].players.map((p) => p.name) : SAMPLES[id].accept);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
let run = 0; // yeni örnek başlayınca eskisinin zamanlayıcıları geçersiz kalır
let now = null; // ekrandaki örneğin kimliği

const show = (said, typed) => {
  const scene = $('#scene');
  if (!scene) return;
  scene.className = `scene ${said ? 'done' : ''}`;
  scene.innerHTML = SCENES[now].draw(SAMPLES[now], said, typed);
};

const answerOf = (id) => SAMPLES[id].answer ?? SAMPLES[id].word;

export async function playSample(id) {
  const mine = ++run;
  now = id;
  const input = $('#guess');
  input.value = '';
  input.placeholder = SCENES[id].ask;
  input.setAttribute('aria-label', SCENES[id].ask);
  $('#stage-note').textContent = '';
  show(null);
  while (!reduced.matches) {
    const on = () => mine === run && input.isConnected;
    await wait(2800);
    for (const ch of answerOf(id)) {
      if (!on()) return;
      input.value += ch;
      if (SCENES[id].live) show(null, input.value);
      await wait(SCENES[id].live ? 150 : 55);
    }
    await wait(380);
    if (!on()) return;
    input.value = '';
    show(answerOf(id));
    await wait(4600);
    if (!on()) return;
    show(null);
  }
}

// Ziyaretçi kutuya dokununca örnek durur ve aynı soruyu kendisi cevaplar
export function bindSample(bind) {
  const input = $('#guess');
  input.addEventListener('focus', () => {
    run++;
    input.value = '';
    $('#stage-note').textContent = '';
    show(null);
  });
  input.addEventListener('input', () => { if (SCENES[now].live) show(null, cleanWord(input.value)); });
  bind({
    search: (q) => (SCENES[now].live ? [] : now === 'common' ? searchClubNames(q) : searchPlayers(q)),
    submit(text) {
      const { word, accept } = SAMPLES[now];
      const hit = word ? (cleanWord(text) === word ? word : null) : findName(text, accepts(now));
      const note = $('#stage-note');
      if (hit) { show(hit); note.innerHTML = '<b class="my-turn">Doğru!</b>'; return; }
      note.innerHTML = `${esc(text)} olmadı. <button type="button" class="link" id="reveal">Cevabı göster</button>`;
      $('#reveal').addEventListener('click', () => { input.value = ''; note.textContent = ''; show(answerOf(now)); });
      const form = $('#guess-form');
      form.classList.remove('shake');
      void form.offsetWidth;
      form.classList.add('shake');
      return false;
    },
  });
}

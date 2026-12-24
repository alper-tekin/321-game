// Girişteki örnek: seçilen oyunun bir turu kendi kendine oynar. Kutuya dokunan ziyaretçi turu devralır.

import { $, esc, frame, setHint } from './ui.js';
import { closeEnough, normalize } from './normalize.js';
import { cleanWord } from './words.js';
import { LINEUPS, SAMPLES } from './samples.js';
import { label, spots, H, W } from './squad.js';
import { GRASS, PEOPLE, clubShirt, flag, kitShirt } from './art.js';

// Örneklerde geçen takımların forması (kulüp listesi yüklenmeden de çizilsin)
const KITS = {
  Galatasaray: ['#fdb912', '#b3082f', 'half'], 'Fenerbahçe': ['#ffdf00', '#0b2f7d', 'stripe'], 'Beşiktaş': ['#ffffff', '#161616', 'thin'],
  Barcelona: ['#a50044', '#1555b5', 'wide'], 'Real Madrid': ['#ffffff', '#c9a13b', 'plain'], Chelsea: ['#1650b8', '#ffffff', 'plain'],
  Inter: ['#1555b5', '#111111', 'stripe'], Milan: ['#d2122e', '#111111', 'stripe'], Nice: ['#c8102e', '#111111', 'stripe'],
  Ajax: ['#ffffff', '#d2122e', 'band'], 'Al-Gharafa': ['#ffd400', '#0a4b9b', 'plain'],
};
// Klasik'in örnek soruları sırayla döner
const DUELS = [
  ['Galatasaray', 'Barcelona', SAMPLES.classic.accept],
  ['Fenerbahçe', 'Real Madrid', ['Roberto Carlos', 'Nicolas Anelka', 'Mesut Özil', 'Arda Güler', 'Marco Asensio', 'Roberto Soldado', 'Elvir Baljić']],
  ['Beşiktaş', 'Chelsea', ['Demba Ba', 'Ricardo Quaresma', 'Michy Batshuayi', 'Tammy Abraham', 'Gökhan Töre']],
  ['Galatasaray', 'Inter', ['Wesley Sneijder', 'Hakan Şükür', 'Emre Belözoğlu', 'Okan Buruk', 'Lukas Podolski', 'Yūto Nagatomo', 'Mauro Icardi', 'Goran Pandev', 'Felipe Melo', 'Alex Telles', 'Nicolò Zaniolo', 'Ümit Davala', 'Caner Erkin']],
];

const tile = (html, cls = '') => `<div class="k ${cls}">${html}</div>`;
const picture = (name, isFlag) => (isFlag ? flag(name) : clubShirt({ kit: KITS[name] }));
const team = (name, i, text = name, isFlag = false) => tile(`${picture(name, isFlag)}<span>${esc(text)}</span>`, i % 2 ? 'b' : '');
const answerTile = (said, cls = '') => tile(esc(said ?? '?'), `yer ${said ? 'boya' : ''} ${cls}`);
const letters = (w, marks) => `<div>${[...w].map((c, i) => `<i class="${marks[i]}">${c.toUpperCase()}</i>`).join('')}</div>`;
const words = (s, said) => s.rows.map((r) => letters(r.word, r.marks)).join('') + (said ? letters(s.word, 'g'.repeat(s.word.length)) : `<div>${'<i class="bos"></i>'.repeat(s.word.length)}</div>`);
const S = SAMPLES;

// type: site.css'teki tahta düzeni; answer: kendi kendine yazılan; accept: kabul edilenler
const SCENES = {
  classic: (n) => { const [a, b, accept] = DUELS[n % DUELS.length]; return { type: 'iki', ask: 'İkisinde de kim oynadı?', answer: accept[0], accept, draw: (said) => team(a, 0) + team(b, 1) + answerTile(said) }; },
  country: () => ({ type: 'iki', ask: 'Fenerbahçe’de oynayan Brezilyalı kim?', ...S.country, draw: (said) => team('Fenerbahçe', 0) + team('Brezilya', 1, 'Brezilya', true) + answerTile(said) }),
  career: () => ({ type: 'kariyer', ask: 'Bu kulüplerde kim oynadı?', ...S.career, draw: (said) => S.career.clubs.map((c, i) => team(c.name, i)).join('') + answerTile(said, 'b') }),
  chain: () => ({ type: 'zincir', ask: 'Kaká ile kim oynadı?', ...S.chain, draw: (said) => S.chain.links.map((l, i) => team(l.club.name, i === 2 ? 1 : i, l.name)).join('') + answerTile(said) }),
  common: () => ({ type: 'ortak', ask: 'İkisi de hangi takımda oynadı?', answer: S.common.answer, accept: [S.common.answer, 'Arsenal'], draw: (said) => [S.common.a, S.common.b].map((x, i) => tile(`${PEOPLE[i]}<span>${esc(x)}</span>`, i ? 'b' : '')).join('') + answerTile(said) }),
  grid: () => ({
    type: 'xox', ask: 'Beşiktaş ve Almanya: kim?', ...S.grid,
    draw: (said) => {
      const head = (h) => tile(`${picture(h.name, h.flag)}<span>${esc(h.name)}</span>`, 'bas');
      return tile('', 'bas') + S.grid.cols.map(head).join('') + S.grid.rows.map((r, y) => head(r) + [0, 1, 2].map((x) => {
        const i = y * 3 + x, c = S.grid.cells[i];
        return i === S.grid.open ? answerTile(said) : tile(esc(c?.[1] ?? ''), c?.[0] ?? '');
      }).join('')).join('');
    },
  }),
  wordleClub: () => ({ type: 'harf', ask: '8 harfli hangi takım?', answer: 'Beşiktaş', accept: ['Beşiktaş'], draw: (said) => words(S.wordleClub, said) }),
  wordlePlayer: () => ({ type: 'harf', ask: '6 harfli hangi soyadı?', answer: 'Drogba', accept: ['Drogba', 'Didier Drogba'], draw: (said) => words(S.wordlePlayer, said) }),
  lineup: () => {
    const squad = LINEUPS[0], where = spots(squad.players);
    return {
      type: 'kadro', ask: '2000 UEFA finali: 10 numara kim?', answer: S.lineup.answer, accept: [S.lineup.answer],
      draw: (said) => GRASS + squad.players.map((p, i) => {
        const asked = p.name === S.lineup.answer;
        return `<div class="oyuncu ${asked && said ? 'yeni' : ''}" style="left:${(where[i][0] / W * 100).toFixed(1)}%;top:${(where[i][1] / H * 100).toFixed(1)}%"><svg viewBox="0 0 64 62" aria-hidden="true">${kitShirt(KITS.Galatasaray, String(p.no))}</svg><span>${asked && !said ? '?' : esc(label(p).split(' ').at(-1))}</span></div>`;
      }).join(''),
    };
  },
};

// Yazılan, kabul edilen adlardan birine uyuyor mu? Soyadı da yeter.
export function findName(text, names) {
  const n = normalize(text);
  if (n.length < 2) return null;
  return names.find((x) => normalize(x) === n || cleanWord(x) === cleanWord(text))
    ?? names.find((x) => { const k = normalize(x); const last = k.split(' ').pop(); return last === n || closeEnough(n, k) || closeEnough(n, last); }) ?? null;
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
let run = 0; // yeni örnek başlayınca eskisinin zamanlayıcıları geçersiz kalır
let turn = 0;
let id = null;
let scene = null;

function show(said) {
  const board = $('#ornek');
  if (!board) return;
  $('#sor').textContent = scene.ask;
  board.className = `alan ${scene.type}`;
  board.innerHTML = scene.draw(said);
}

const next = () => { scene = SCENES[id](turn); setHint(id === 'common' || id === 'wordleClub' ? 'Takım yaz' : 'Futbolcu yaz'); show(null); };

async function play() {
  const mine = ++run;
  const on = () => mine === run && $('#ornek');
  next();
  while (!reduced.matches) {
    await wait(3000);
    if (!on()) return;
    show(scene.answer);
    await wait(3600);
    if (!on()) return;
    turn++;
    next();
  }
}

// Giriş kartını kurar; aynı oyun zaten oynuyorsa dokunmaz
export function sample(mode) {
  const built = frame('giris', '<h2 class="sor" id="sor"></h2><div class="alan" id="ornek"></div><form class="cevap" autocomplete="off"><input id="guess" aria-label="Cevabın" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="send"><button>Dene</button></form>');
  if (built) bind();
  else if (mode === id) return;
  id = mode;
  turn = 0;
  $('#guess').value = '';
  play();
}

function bind() {
  const input = $('#guess');
  input.addEventListener('focus', () => { run++; show(null); });
  input.addEventListener('blur', () => { if (!input.value) play(); });
  input.form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!input.value.trim()) return;
    const hit = findName(input.value, scene.accept);
    input.value = '';
    if (!hit) { input.placeholder = 'O değil, tekrar dene'; return; }
    const mine = ++run;
    show(hit);
    wait(3000).then(() => { if (mine === run && $('#ornek')) { turn++; input.blur(); play(); } });
  });
}

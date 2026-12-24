// Klasik ve Ülke dışındaki yedi oyunun tahtası, soru cümlesi ve tur sonu. Çerçeve (skor, süre, cevap kutusu, sonuç) match.js'te.
// Oyun nesnesi: ask(durum) başlık, board(durum, bitti) tahta, open(durum) yazılabilir mi, hint(durum) kutudaki yazı,
//   search, submit(metin, send), end(durum) tur sonu { title, b, s }, side(durum) sonucun yanı, draw(durum, send) tahtayı kendi çizen oyun
//   keys: harf klavyesi var; top: telefonda cevap kutusu tahtanın üstünde durur

import { $, esc, fill, onAction, toast } from './ui.js';
import { searchClubNames, searchPlayers } from './search.js';
import { PEOPLE, clubShirt, emptyShirt, flag } from './art.js';
import { aim, drawLetters, letterBoard, letterRow, topLine, warning } from './letters.js';
import { drawLineup, field } from './lineup.js';

export const meOf = (s) => s.players.find((p) => p.id === s.you);
export const rivalOf = (s) => s.players.find((p) => p.id !== s.you);
const tile = (html, cls = '') => `<div class="k ${cls}">${html}</div>`;
const color = (s, id) => (id === null || id === undefined ? '' : id === s.you ? 'ben' : 'o');
const rivalName = (s) => esc(rivalOf(s)?.name);
const won = (s) => s.result.winner === s.you;
// Bilme yarışının sonucu
export const guessed = (s) => (!s.result.winner ? (s.result.reason === 'timeout' ? 'Süre doldu' : 'Kimse bulamadı') : won(s) ? 'Bildin, puan senin' : `${rivalName(s)} bildi`);
const roundWon = (s) => (!s.result.winner ? 'Berabere' : won(s) ? 'Turu kazandın' : `${rivalName(s)} turu kazandı`);
const list = (names) => `<ul class="dogrular">${names.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;

// ---------- Kariyer ----------

const career = {
  ask: () => 'Bu futbolcu kim?', open: () => true, hint: () => 'Futbolcu yaz', search: searchPlayers,
  submit: (text, send) => send({ t: 'guess', text }),
  board(s, done) {
    const { clubs, country } = s.career;
    const cols = clubs.length <= 4 ? 2 : clubs.length <= 6 ? 3 : 4, rows = Math.ceil(clubs.length / cols), last = clubs.findLastIndex(Boolean);
    const shade = (i) => ((i % cols) + Math.floor(i / cols)) % 2 ? 'b' : '';
    return `<div class="alan kariyer ${clubs.length > 6 || clubs.some((c) => c?.name.length > 24) ? 'uzunad' : ''}" style="--c:${cols};--r:${rows}">${Array.from({ length: cols * rows }, (_, i) => {
      const c = clubs[i];
      if (i >= clubs.length) return tile('', shade(i));
      return c ? tile(`${clubShirt(c)}<span>${esc(c.name)}</span>`, `${shade(i)} ${!done && i === last ? 'ac' : ''}`) : tile(`${emptyShirt('?')}<span>&nbsp;</span>`, `kapali ${shade(i)}`);
    }).join('')}${tile(`<span>${country ? `Ülkesi: ${esc(country)}` : 'Son ipucu ülkesi'}</span>`, `ulke ${!done && country ? 'belli' : ''}`)}</div>`;
  },
  end: (s) => ({ title: guessed(s), b: esc(s.result.reveal.name), s: s.result.winner ? '' : 'Kimse bulamadı' }),
  side: () => '',
};

// ---------- Ortak takım ----------

const common = {
  ask: () => 'İkisi de hangi takımda oynadı?', open: () => true, hint: () => 'Takım yaz', search: searchClubNames,
  submit: (text, send) => send({ t: 'guess', text }),
  board: (s, done) => `<div class="alan ortak">${s.common.players.map((p, i) => tile(`${PEOPLE[i]}<span>${esc(p.name)}</span><span class="kim">${esc(p.country ?? '')}</span>`, i ? 'b' : '')).join('')}${done ? '' : tile(`<span>${s.common.hint ? `İpucu: ${esc(s.common.hint)} takımı` : '10 saniye sonra ipucu'}</span>`, `ulke ${s.common.hint ? 'belli' : ''}`)}</div>`,
  end: (s) => ({ title: guessed(s), b: s.result.winner ? esc(s.result.guess?.name) : 'Kimse bulamadı', s: s.result.winner ? '' : 'Puan değişmedi' }),
  side: (s) => { const { clubs } = s.result.reveal; return `<h2>${clubs.length > 1 ? 'Ortak takımlar' : 'Ortak takım'}</h2><div class="kapilar az">${clubs.map((c) => tile(`${clubShirt(c)}<span>${esc(c.name)}</span>`)).join('')}</div>`; },
};

// ---------- Zincir ----------

const chain = {
  ask: (s) => (s.chain.turn === s.you ? `${esc(s.chain.name)} ile kim oynadı?` : `Sıra ${rivalName(s)} adında`),
  open: (s) => s.chain.turn === s.you, hint: (s) => (s.chain.turn === s.you ? 'Futbolcu yaz' : 'Rakibin sırası'), search: searchPlayers,
  submit: (text, send) => { send({ t: 'say', text }); return false; }, // kabul edilince sıra geçer ve kutu boşalır; yanlışta düzeltilebilsin
  board(s, done) {
    const { clubs, links, name, reopened } = s.chain;
    const layout = clubs.length > 8 ? 'yigin' : clubs.length > 4 ? 'cok' : '';
    return `<div class="alan zincirim"><div class="simdi ${color(s, links.at(-1)?.by)}"><b>${esc(name)}</b></div>
      <div class="kapilar ${layout}" style="--s:${Math.ceil(clubs.length / 2)}">${clubs.map((c) => tile(`${clubShirt(c)}<span>${esc(c.name)}</span>${c.open ? '' : '<small>kullanıldı</small>'}`, c.open ? '' : 'yandi')).join('')}</div>
      ${done ? '' : `<div class="iz">${reopened ? '<em>Kulübü kalmadığı için yeniden açıldı</em>' : links.slice(0, -1).slice(-3).map((l) => `<span class="${color(s, l.by)}">${esc(l.name)}</span>`).join('') || '<em>Zincirin ilk futbolcusu</em>'}</div>`}</div>`;
  },
  end: (s) => ({
    title: s.result.reason === 'chainLimit' ? 'Berabere' : roundWon(s),
    b: s.result.reason === 'chainLimit' ? 'Zincir hiç kopmadı' : won(s) ? `${rivalName(s)} takıldı` : 'Süren doldu',
    s: `Zincir ${s.result.reveal.total} halka sürdü`,
  }),
  side: (s) => (s.result.reveal.options.length && s.result.reason !== 'chainLimit' ? `<h2>Söylenebilirdi</h2>${list(s.result.reveal.options)}` : ''),
};

// ---------- XOX ----------

let picked = null;    // seçili kutu
let pickedFor = null; // seçim hangi tur ve sıra için yapıldı
let redraw = () => {};
onAction({
  cell(v) {
    picked = Number(v);
    redraw();
    $('#guess')?.focus({ preventScroll: true });
  },
});
const place = (g, i) => `${g.rows[Math.floor(i / 3)].name} ve ${g.cols[i % 3].name}`;
const headTile = (h, on) => tile(`${h.kind === 'country' ? flag(h.name) : clubShirt(h)}<span>${esc(h.name)}</span>`, `bas ${on ? 'on' : ''}`);

const grid = {
  top: true, search: searchPlayers,
  before(s, again) {
    const key = `${s.code}:${s.round}:${s.deadline}`;
    if (pickedFor !== key) { picked = null; pickedFor = key; }
    redraw = again;
  },
  ask: (s) => (s.grid.turn !== s.you ? `Sıra ${rivalName(s)} adında` : picked === null ? 'Sıra sende, bir kutu seç' : `${esc(place(s.grid, picked))}: kim?`),
  open: (s) => s.grid.turn === s.you && picked !== null,
  hint: (s) => (s.grid.turn !== s.you ? 'Rakibin sırası' : picked === null ? 'Önce bir kutu seç' : 'Futbolcu yaz'),
  submit(text, send) {
    if (picked === null) { toast('Önce tahtadan bir kutu seç.'); return false; }
    send({ t: 'mark', cell: picked, text });
    return false; // isim bulunamazsa düzeltilebilsin; sıra geçince kutu zaten temizlenir
  },
  board(s, done) {
    const { rows, cols, cells, line, turn } = s.grid;
    const at = done || picked === null ? [] : [Math.floor(picked / 3), picked % 3];
    const cell = (i) => {
      const c = cells[i];
      if (c) return tile(`<span>${esc(c.name)}</span>`, `${c.by === s.you ? 'X' : 'O'} ${line ? (line.includes(i) ? 'cizgi' : 'sonuk') : ''}`);
      if (done) return tile((s.result.reveal?.cells[i] ?? []).map((n) => `<span>${esc(n)}</span>`).join(''), 'ornek');
      return `<button type="button" class="k kutu ${picked === i ? 'secik' : ''}" data-do="cell" data-v="${i}" ${turn === s.you ? '' : 'disabled'} aria-pressed="${picked === i}" aria-label="${esc(place(s.grid, i))}, boş kutu"></button>`;
    };
    return `<div class="alan xox">${tile('', 'bas')}${cols.map((c, x) => headTile(c, x === at[1])).join('')}${rows.map((r, y) => headTile(r, y === at[0]) + [0, 1, 2].map((x) => cell(y * 3 + x)).join('')).join('')}</div>`;
  },
  end: (s) => ({
    title: roundWon(s),
    b: { line: 'Üçlü tamam', full: 'Tahta doldu', stalemate: 'İki taraf da tıkandı' }[s.result.reason] ?? '',
    s: s.result.reason === 'line' ? '' : s.result.winner ? 'Daha az hata yapan kazandı' : 'Hata sayınız eşit, puan yok',
  }),
  side: (s) => (s.result.reveal?.cells.some((c) => c?.length) ? '<p>Boş kutularda örnek cevaplar yazıyor.</p>' : ''),
};

// ---------- Bilmeceler ----------

const wordle = {
  keys: true,
  ask: (s) => `${s.wordle.length} harfli ${s.wordle.kind === 'club' ? 'gizli takım' : 'gizli soyadı'}`,
  draw(s, send) {
    const w = s.wordle, out = w.mine.length >= w.tries;
    const again = () => wordle.draw(s, send);
    aim({ key: `${s.code}:${s.round}:${s.mode}`, length: w.length, rows: w.mine, tries: w.tries, words: w.kind, submit: (word) => send({ t: 'word', word }), draw: again });
    fill('#tahta', letterBoard('', '<div class="ustbilgi" id="durum"></div>'));
    fill('#durum', `<div class="mini" style="--n:${w.length}" aria-hidden="true">${Array.from({ length: w.tries * w.length }, (_, i) => `<i class="${w.theirs[Math.floor(i / w.length)]?.marks[i % w.length] ?? ''}"></i>`).join('')}</div>
      ${topLine(`${rivalName(s)}: ${w.theirs.length}/${w.tries} deneme`, warning() || (out ? 'Hakkın bitti, rakibin hâlâ arıyor' : `${w.theirs.length >= w.tries ? 'Rakibin hakkı bitti, süren kısaldı. ' : ''}${w.hints.length ? w.hints.join(', ') : '30 saniye sonra ipucu gelir'}`))}`);
    drawLetters();
  },
  board: (s) => `<div class="alan ikitahta">${[['ben', meOf(s), s.wordle.mine], ['o', rivalOf(s), s.wordle.theirs]].map(([cls, p, rows]) => `<div class="k"><span class="${cls}">${esc(p.name)}</span><div class="harfler" style="--n:${s.wordle.length}">${rows.map((r) => letterRow(r.word, r.marks, s.wordle.length)).join('') || '<em>Deneme yok</em>'}</div></div>`).join('')}</div>`,
  end: (s) => ({ title: guessed(s), b: esc(s.result.reveal.name), s: s.result.winner ? `${s.result.reveal.tries}. denemede bulundu` : 'Kimse bulamadı' }),
  side: () => '<p>Yeşil harf doğru yerde, sarı harf kelimede var ama yeri farklı.</p>',
};

// ---------- İlk 11 ----------

const lineup = {
  keys: true,
  counts: (s) => [s.lineup?.mine.length ?? 0, s.lineup?.count ?? 0], // skor tahtasındaki büyük rakamlar
  ask: () => '', // başlığı lineup.js yazar
  draw: drawLineup,
  board: (s) => field(s.lineup),
  end: (s) => ({ title: roundWon(s), b: `${s.lineup.mine.length} – ${s.lineup.count}`, s: 'Bulunan futbolcu sayısı' }),
  side: (s) => `<ul class="anahtar"><li class="ben">Yalnız ${esc(meOf(s).name)} buldu</li><li class="o">Yalnız ${rivalName(s)} buldu</li><li class="iki11">İkiniz de buldunuz</li><li>Kimse bulamadı</li></ul>`,
};

export const BOARDS = { grid, career, chain, common, wordleClub: wordle, wordlePlayer: wordle, lineup };

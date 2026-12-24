// Harf harf arama: bilmeceler ve İlk 11 aynı harf tahtasını, klavyeyi ve uyarı satırını kullanır.

import { $, esc, fill, onAction } from './ui.js';
import { normalize } from './normalize.js';
import { searchWords } from './search.js';

const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const MARK_NAME = { g: 'yerinde', y: 'başka yerde', x: 'yok' };
let target = null; // { key, length, rows, tries, words, submit(kelime), draw() }: aranan kelime
let typed = '';
let notice = '';

// Her çizimde çağrılır. Aranan değişince ya da deneme kabul edilince yazılan ve uyarı silinir.
export function aim(next) {
  if (!next || next.key !== target?.key || next.rows.length !== target.rows.length) { typed = ''; notice = ''; }
  target = next;
}
export const warning = () => notice;

// Sunucunun reddettiği deneme (sözlükte yok, tekrar) tahtanın üstünde görünür
export function letterError(msg) {
  if (!target || !$('#harfler')) return false;
  notice = msg.replace(/\.$/, '');
  target.draw();
  return true;
}

export const letterRow = (word, marks, length) => `<div>${Array.from({ length }, (_, i) => `<i class="${marks ? marks[i] : word[i] ? 'yazi' : 'bos'}"${marks ? ` role="img" aria-label="${word[i]}, ${MARK_NAME[marks[i]]}"` : ''}>${(word[i] ?? '').toUpperCase()}</i>`).join('')}</div>`;

export const letterBoard = (cls, top) => `<div class="alan harfli ${cls}">${top}<div id="harfler" class="harfler" style="--n:${target.length}"></div>${target.words ? '<div class="kelimeler" id="kelimeler"></div>' : ''}<div class="klavye" id="klavye"></div></div>`;

export function drawLetters() {
  const { rows, length, tries, words } = target;
  fill('#harfler', Array.from({ length: tries }, (_, i) => (rows[i] ? letterRow(rows[i].word, rows[i].marks, length) : letterRow(i === rows.length ? typed : '', null, length))).join(''));
  if (words) fill('#kelimeler', typed.length < length ? searchWords(words, length, typed).map((w) => `<button type="button" data-do="word" data-v="${w}">${w.toUpperCase()}</button>`).join('') : '');
  const best = {}; // harfin bilinen en iyi durumu
  for (const { word, marks } of rows) [...word].forEach((ch, i) => { if (!best[ch] || marks[i] === 'g' || (marks[i] === 'y' && best[ch] === 'x')) best[ch] = marks[i]; });
  const key = (k, text = k.toUpperCase(), cls = '') => `<button type="button" class="${cls} ${best[k] ?? ''}" data-do="key" data-v="${k}"${best[k] ? ` aria-label="${k}, ${MARK_NAME[best[k]]}"` : ''}>${text}</button>`;
  fill('#klavye', KEYS.map((row, i) => `<div>${i === 2 ? key('enter', 'Gönder', 'genis') : ''}${[...row].map((k) => key(k)).join('')}${i === 2 ? key('back', 'Sil', 'genis') : ''}</div>`).join(''));
}

function press(k) {
  if (!target || !$('#harfler') || target.rows.length >= target.tries) return;
  notice = '';
  if (k === 'back') typed = typed.slice(0, -1);
  else if (k !== 'enter') { if (typed.length < target.length) typed += k; }
  else if (typed.length < target.length) notice = `${target.length} harfli bir kelime yaz`;
  else if (target.rows.some((r) => r.word === typed)) notice = 'Bunu zaten denedin';
  else target.submit(typed);
  target.draw();
}
onAction({ key: press, word: (w) => { typed = w; press('enter'); } });

// Bilgisayarın klavyesi de yazar
document.addEventListener('keydown', (e) => {
  if (!target || !$('#harfler') || $('dialog').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Enter' && e.target.closest?.('button:not([data-do=key]),a')) return; // odaktaki düğmenin kendi tıklaması çalışsın
  const k = e.key === 'Enter' ? 'enter' : e.key === 'Backspace' ? 'back' : e.key.length === 1 ? normalize(e.key) : '';
  if (!/^([a-z]|enter|back)$/.test(k)) return;
  e.preventDefault();
  press(k);
});
document.addEventListener('mousedown', (e) => { if (e.target.closest('.klavye')) e.preventDefault(); }); // odak düğmede kalıp Enter'ı yutmasın

export const topLine = (title, text) => `<p><b>${title}</b><span role="status">${esc(text)}</span></p>`;

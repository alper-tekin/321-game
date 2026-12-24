// Wordle tarzı bilmecenin sunucu ve tarayıcıda ortak kelime kuralları.
// Harfler sadeleştirilir (Ş=S, Ç=C, I=İ): "Beşiktaş" -> "besiktas".

import { normalize } from './normalize.js';

export const LENGTHS = { club: [4, 11], player: [4, 10] };

// Tek başına bir kulübü anlatmayan ekler bilmecede kelime sayılmaz
const CLUB_NOISE = new Set(['club', 'football', 'futbol', 'futebol', 'futbal', 'spor', 'kulubu', 'calcio', 'clube', 'sport', 'sports', 'sporting', 'sportive', 'united', 'city', 'town', 'real', 'royal', 'villa', 'palace', 'county', 'albion', 'rovers', 'wanderers', 'athletic', 'racing', 'association', 'associazione', 'deportivo', 'esporte', 'fussball', 'team', 'the', 'and', 'del', 'des']);

export const cleanWord = (text) => normalize(text).replace(/[^a-z]/g, '');

// Bir isimdeki tahmin edilebilir kelimeler: "Robin van Persie" -> robin, persie
export function wordsIn(kind, name) {
  const [min, max] = LENGTHS[kind];
  return normalize(name).split(' ').filter((w) => /^[a-z]+$/.test(w) && w.length >= min && w.length <= max && !(kind === 'club' && CLUB_NOISE.has(w)));
}

// Tahminin renkleri: g = doğru yerde, y = başka yerde, x = yok. Tekrarlanan harfler hedefteki sayısı kadar boyanır.
export function scoreWord(guess, target) {
  const marks = Array(guess.length).fill('x');
  const left = {};
  for (let i = 0; i < target.length; i++) {
    if (guess[i] === target[i]) marks[i] = 'g';
    else left[target[i]] = (left[target[i]] ?? 0) + 1;
  }
  for (let i = 0; i < guess.length; i++) {
    if (marks[i] === 'x' && left[guess[i]] > 0) { marks[i] = 'y'; left[guess[i]]--; }
  }
  return marks.join('');
}

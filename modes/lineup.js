// İlk 11: gerçek bir maçın ilk 11'i. Oyuncular aynı kadroda birbirinden habersiz oynar: formayı seçer, o futbolcunun
// soyadını harf harf arar (forma başına 6 deneme; yeşil = doğru yerde, sarı = başka yerde). Bulunan isimler ve denemeler
// yalnız sahibine görünür, rakibin yalnız kaç isim bulduğu görünür. Süre bitince ya da biri on biri tamamlayınca
// daha çok bulan turu alır.
import { cleanWord, scoreWord } from '../public/words.js';
import { surname } from '../public/squad.js';
import { teams } from './teams.js';

const ROUND_MS = 180_000;
const LAST_MS = 45_000; // bir tarafın bütün hakları bitince öbürüne kalan en uzun süre
export const MAX_TRIES = 6;
const pace = { easy: [26, 40], medium: [18, 30], hard: [12, 20] }; // bilgisayarın iki isim arasındaki süresi (sn)

function start(room) {
  const seen = room.seen('lineup');
  if (seen.size >= teams.length) seen.clear();
  const pool = teams.filter((t) => !seen.has(t) && t !== room.lastTeam);
  const team = pool[Math.floor(Math.random() * pool.length)];
  seen.add(team);
  room.lastTeam = team;
  room.play = {
    team,
    words: team.players.map(surname),
    found: new Map(room.players.map((p) => [p, new Set()])),
    tries: new Map(room.players.map((p) => [p, team.players.map(() => [])])),
  };
  room.countdown(() => room.setPhase('lineup', ROUND_MS, () => finish(room)));
}

function finish(room) {
  const [a, b] = room.players;
  const diff = room.play.found.get(a).size - room.play.found.get(b).size;
  room.endRound(diff > 0 ? a : diff < 0 ? b : null, 'lineup');
}

function find(room, player, i) {
  const mine = room.play.found.get(player);
  mine.add(i);
  if (mine.size === room.play.words.length) {
    room.feat(player, 'lineup11');
    finish(room);
    return true;
  }
  return false;
}

// Oyuncunun deneyebileceği forma kaldı mı?
const open = ({ words, found, tries }, player) => words.some((_, i) => !found.get(player).has(i) && tries.get(player)[i].length < MAX_TRIES);

// { t: 'letters', shirt: kadrodaki sıra, word }
function letters(room, player, msg) {
  if (room.phase !== 'lineup' || Date.now() >= room.deadline) return;
  const { play } = room;
  const i = msg.shirt;
  if (!Number.isInteger(i) || !play.words[i] || play.found.get(player).has(i)) return;
  const word = play.words[i];
  const rows = play.tries.get(player)[i];
  const guess = cleanWord(msg.word);
  if (rows.length >= MAX_TRIES) return;
  if (guess.length !== word.length) return room.error(player, `${word.length} harfli bir soyadı yaz.`);
  if (rows.some((r) => r.word === guess)) return room.error(player, 'Bunu zaten denedin.');
  if (guess !== word && !room.puzzles.isSurname(guess)) return room.error(player, 'Bu soyadında bir futbolcu bulunamadı.');
  rows.push({ word: guess, marks: scoreWord(guess, word) });
  if (guess === word && find(room, player, i)) return;
  if (!open(play, player)) {
    if (!open(play, room.opponent(player))) return finish(room);
    room.hurry(LAST_MS, () => finish(room));
  }
  room.broadcast();
}

// Bilgisayar harf aramaz, isimleri tanınma sırasına yakın bir sırayla bulur; hızı seviyeye göre
function bot(room, me) {
  if (room.phase !== 'lineup') return;
  const [lo, hi] = pace[room.level] ?? pace.medium;
  const order = room.play.team.players.map((p, i) => ({ i, weight: p.pop * (0.6 + Math.random() * 0.8) }));
  let delay = 0;
  for (const { i } of order.sort((a, b) => b.weight - a.weight)) {
    delay += (lo + Math.random() * (hi - lo)) * 1000;
    room.after(delay, () => { if (!find(room, me, i)) room.broadcast(); });
  }
}

function view(room, me) {
  if (room.phase === 'countdown') return {};
  const { team, words, found, tries } = room.play;
  const done = room.phase === 'result' || room.phase === 'over';
  const mine = found.get(me), other = found.get(room.opponent(me));
  const players = team.players.map(({ no, pos, name, short }, i) => ({ no, pos, length: words[i].length, ...(done || mine.has(i) ? { name, short } : null) }));
  const { team: name, opponent, game, date, score, kit } = team;
  return {
    lineup: { team: name, opponent, game, date, score, kit, players, maxTries: MAX_TRIES, tries: tries.get(me), mine: [...mine], count: other.size,
      theirs: done ? [...other] : undefined },
  };
}

// found: { [oyuncu kimliği]: bulduğu isim sayısı }
const summary = ({ play, players }) => ({
  title: play.team.team,
  sub: `${play.team.game}, ${play.team.date.slice(0, 4)}`,
  found: Object.fromEntries(players.map((p) => [p.id, play.found.get(p).size])),
});

export const lineup = { targets: [1, 2, 3], defaultTarget: 1, start, bot, view, summary, actions: { letters }, result: () => ({}) };

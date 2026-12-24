// İlk 11: gerçek bir maçın ilk 11'i. İki oyuncu 90 saniyede aynı kadrodan isim bulur; bulunan isimler yalnız bulana görünür,
// rakibin yalnız kaç isim bulduğu görünür. Süre bitince ya da biri on biri tamamlayınca daha çok bulan turu alır.
import { closeEnough, normalize } from '../public/normalize.js';
import { teams } from './teams.js';

const ROUND_MS = 90_000;
const pace = { easy: [12, 20], medium: [8, 14], hard: [5, 9] }; // bilgisayarın iki isim arasındaki süresi (sn)

function start(room) {
  const seen = room.seen('lineup');
  if (seen.size >= teams.length) seen.clear();
  const pool = teams.filter((t) => !seen.has(t) && t !== room.lastTeam);
  const team = pool[Math.floor(Math.random() * pool.length)];
  seen.add(team);
  room.lastTeam = team;
  room.play = { team, found: new Map(room.players.map((p) => [p, new Set()])), notes: new Map() };
  room.countdown(() => room.setPhase('lineup', ROUND_MS, () => finish(room)));
}

function finish(room) {
  const [a, b] = room.players;
  const diff = room.play.found.get(a).size - room.play.found.get(b).size;
  room.endRound(diff > 0 ? a : diff < 0 ? b : null, 'lineup');
}

// Yazılan isim kadroda kimi gösteriyor: tam ad, kısa ad, takma ad ya da tek bir oyuncuya uyan soyadı.
// Uzun isimlerde küçük yazım hataları kabul edilir. Dönüş: oyuncu sırası, -1 (yok) ya da -2 (birden çok oyuncuya uyuyor)
export function findPlayer(team, text) {
  const key = normalize(text);
  if (key.length < 2) return -1;
  const names = team.players.map((p) => [p.name, p.short, ...(p.aka ?? [])].map(normalize));
  const last = (n) => n.split(' ').at(-1);
  const only = (hits) => {
    const set = [...new Set(hits)];
    return set.length === 1 ? set[0] : set.length > 1 ? -2 : -1;
  };
  const exact = only(names.flatMap((list, i) => (list.includes(key) ? [i] : [])));
  if (exact !== -1) return exact;
  const surname = only(names.flatMap((list, i) => (list.some((n) => last(n) === key) ? [i] : [])));
  if (surname !== -1) return surname;
  return only(names.flatMap((list, i) => (list.some((n) => closeEnough(key, n) || (key.length >= 5 && closeEnough(key, last(n)))) ? [i] : [])));
}

function guess(room, player, msg) {
  if (room.phase !== 'lineup' || Date.now() >= room.deadline || typeof msg.text !== 'string') return;
  const text = room.readText(player, msg.text);
  if (!text) return;
  const { team, found, notes } = room.play;
  const i = findPlayer(team, text);
  const mine = found.get(player);
  // n: istemci yeni notu eskisinden ayırsın (yanlış cevapta kutu sallanır)
  const say = (line, ok = false) => notes.set(player, { text: line, ok, n: (notes.get(player)?.n ?? 0) + 1 });
  if (i === -2) say(`${text}: birden çok futbolcuya uyuyor, adını da yaz.`);
  else if (i < 0) say(`${text} bu ilk 11’de yok.`);
  else if (mine.has(i)) say(`${team.players[i].name} zaten sahada.`);
  else {
    mine.add(i);
    say(`${team.players[i].no} numara ${team.players[i].name}`, true);
    if (mine.size === team.players.length) {
      room.feat(player, 'lineup11');
      return finish(room);
    }
  }
  room.broadcast();
}

// Bilgisayar önce tanınan isimleri bulur; hızı seviyeye göre
function bot(room, me) {
  if (room.phase !== 'lineup') return;
  const [lo, hi] = pace[room.level] ?? pace.medium;
  const order = room.play.team.players.map((p) => ({ name: p.name, weight: p.pop * (0.6 + Math.random() * 0.8) }));
  let delay = 0;
  for (const { name } of order.sort((a, b) => b.weight - a.weight)) {
    delay += (lo + Math.random() * (hi - lo)) * 1000;
    room.after(delay, () => guess(room, me, { text: name }));
  }
}

function view(room, me) {
  if (room.phase === 'countdown') return {};
  const { team, found, notes } = room.play;
  const done = room.phase === 'result' || room.phase === 'over';
  const mine = found.get(me), other = found.get(room.opponent(me));
  const players = team.players.map(({ no, pos, name, short }, i) => (done || mine.has(i) ? { no, pos, name, short } : { no, pos }));
  const { team: name, opponent, game, date, score, kit } = team;
  return {
    lineup: { team: name, opponent, game, date, score, kit, players, mine: [...mine], count: other.size,
      theirs: done ? [...other] : undefined, note: notes.get(me) ?? null },
  };
}

export const lineup = { targets: [1, 2, 3], defaultTarget: 1, start, bot, view, actions: { guess }, result: () => ({}) };

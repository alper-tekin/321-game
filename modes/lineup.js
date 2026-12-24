import { normalize } from '../public/normalize.js';
import { teams } from './teams.js';

const pace = { easy: [12, 20], medium: [8, 14], hard: [5, 9] };

function start(room) {
  const seen = room.seen('lineup');
  if (seen.size === teams.length) seen.clear();
  const pool = teams.filter(t => !seen.has(t) && t !== room.lastTeam);
  const team = pool[Math.floor(Math.random() * pool.length)];
  seen.add(team);
  room.lastTeam = team;
  room.play = { team, found: new Map(room.players.map(p => [p, new Set()])), notes: new Map() };
  room.countdown(() => room.setPhase('lineup', 90_000, () => finish(room)));
}

function finish(room) {
  const [a, b] = room.players;
  const diff = room.play.found.get(a).size - room.play.found.get(b).size;
  room.endRound(diff > 0 ? a : diff < 0 ? b : null, 'lineup');
}

function guess(room, player, msg) {
  if (room.phase !== 'lineup' || Date.now() >= room.deadline || typeof msg.text !== 'string') return;
  const text = room.readText(player, msg.text);
  if (!text) return;
  const { team, found, notes } = room.play;
  const key = normalize(text);
  const matches = p => [p.name, p.short].map(normalize);
  let i = team.players.findIndex(p => matches(p).includes(key));
  if (i < 0 && key.length >= 2) {
    const candidates = team.players.filter(p => matches(p).some(n => n.split(' ').at(-1) === key));
    if (candidates.length === 1) i = team.players.indexOf(candidates[0]);
  }
  const mine = found.get(player);
  if (i < 0) notes.set(player, text + ' bu ilk 11’de yok.');
  else if (mine.has(i)) notes.set(player, 'Bu futbolcu zaten sahada.');
  else {
    mine.add(i);
    notes.set(player, '✓ ' + team.players[i].name);
    if (mine.size === 11) return finish(room);
  }
  room.broadcast();
}

function bot(room, me) {
  if (room.phase !== 'lineup') return;
  const [lo, hi] = pace[room.level];
  const order = room.play.team.players.map(p => ({ name: p.name, weight: p.pop * (.6 + Math.random() * .8) }));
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
  const players = team.players.map(({ no, pos, name, short }, i) =>
    done || mine.has(i) ? { no, pos, name, short } : { no, pos });
  return { lineup: { ...team, players, mine: [...mine], count: other.size,
    theirs: done ? [...other] : undefined, note: notes.get(me) } };
}

export const lineup = { targets: [1, 2, 3], defaultTarget: 1, start, bot, view, actions: { guess }, result: () => ({}) };

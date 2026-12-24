// Ortak takım: klasik modun tersi. İki futbolcu gösterilir, ikisinin de oynadığı kulübü ilk yazan alır.

const GUESS_MS = 20_000;
const HINT_MS = 10_000;
const LOCK_MS = 2_500;

function start(room) {
  const { pair, clubs } = room.puzzles.pair(room.seen('common'));
  room.play = { pair, clubs, hint: null };
  room.countdown(() => {
    room.setPhase('guess', GUESS_MS, () => room.endRound(null, 'timeout'));
    room.after(HINT_MS, () => {
      room.play.hint = room.data.clubs[clubs[0]].country;
      room.broadcast();
    });
  });
}

function guess(room, player, { text }) {
  text = room.readGuess(player, text);
  if (!text) return;
  const { data, play } = room;
  const hit = data.matchClub(text, play.clubs);
  if (hit >= 0) return room.addGuess(player, text, { ok: true, name: data.clubName(hit) });
  const club = data.lookupClub(text);
  if (club >= 0) player.lockUntil = Date.now() + LOCK_MS; // yazım hatası cezasız
  room.addGuess(player, text, { ok: false, note: club >= 0 ? whyNot(room, club) : 'Böyle bir takım bulunamadı.' });
}

function whyNot({ data, play }, club) {
  const missing = play.pair.filter((i) => !data.players[i].clubs.includes(club)).map((i) => data.players[i].name);
  return `${missing.join(' ve ')} verilere göre ${data.clubName(club)} formasını giymemiş.`;
}

function bot(room, me, brain) {
  if (room.phase !== 'guess') return;
  const { data, play } = room;
  if (!brain.knows(data.players[Math.max(...play.pair)])) return; // sıra ünlüden aza: az bilinenini tanıması yeter
  room.after(brain.wait(5_500, 14_000), () => guess(room, me, { text: data.clubName(play.clubs[0]) }));
}

export const common = {
  targets: [3, 5, 7, 10],
  defaultTarget: 5,
  start,
  actions: { guess },
  view(room) {
    const { play, data, phase } = room;
    if (!play.pair || phase === 'countdown') return {};
    return { common: { players: play.pair.map((i) => ({ name: data.players[i].name, country: data.countriesOf(i) })), hint: play.hint } };
  },
  summary: ({ play, data }) => ({ title: play.clubs.map((c) => data.clubName(c)).join(', '), sub: play.pair.map((i) => data.players[i].name).join(', ') }),
  result: (room) => ({ reveal: { clubs: room.play.clubs.map((c) => room.data.clubCard(c)) } }),
  bot,
};

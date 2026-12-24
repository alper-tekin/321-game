// Kariyer: gizli bir futbolcunun kulüpleri az bilinenden çok bilinene doğru teker teker açılır,
// en sonda ülkesi gelir. Adını ilk yazan puanı alır.

const START_OPEN = 2;
const STEP_MS = 5_000;
const LAST_MS = 12_000;
const LOCK_MS = 2_500; // yanlış cevabın bedeli: kısa süre yazamaz

const steps = (play) => play.clubs.length - START_OPEN + 1; // kalan kulüpler + ülke ipucu

function start(room) {
  const { player, clubs } = room.puzzles.career(room.seen('career'));
  room.play = { player, clubs, open: START_OPEN, country: false };
  room.answers = [player];
  room.countdown(() => {
    room.setPhase('guess', steps(room.play) * STEP_MS + LAST_MS, () => room.endRound(null, 'timeout'));
    for (let i = 1; i <= steps(room.play); i++) room.after(i * STEP_MS, () => openNext(room));
  });
}

function openNext(room) {
  if (room.play.open < room.play.clubs.length) room.play.open++;
  else room.play.country = true;
  room.broadcast();
}

function guess(room, player, { text }) {
  text = room.readGuess(player, text);
  if (!text) return;
  const { data, play } = room;
  if (data.match(text, room.answers) >= 0) return room.addGuess(player, text, { ok: true, name: data.players[play.player].name });
  const known = data.players[data.lookup(text)];
  if (known) player.lockUntil = Date.now() + LOCK_MS; // yazım hatası cezasız
  room.addGuess(player, text, { ok: false, note: known ? whyNot(room, known) : 'Böyle bir oyuncu bulunamadı.' });
}

function whyNot(room, p) {
  const missing = room.play.clubs.slice(0, room.play.open).find((c) => !p.clubs.includes(c));
  return missing === undefined
    ? `${p.name} de bu kulüplerde oynadı ama aranan o değil.`
    : `${p.name} verilere göre ${room.data.clubName(missing)} formasını giymemiş.`;
}

function bot(room, me, brain) {
  if (room.phase !== 'guess') return;
  const { play, data } = room;
  const target = data.players[play.player];
  if (!brain.knows(target)) return;
  // Her açılan kulüpte tanıma ihtimali artar
  for (let i = 0; i <= steps(play); i++) {
    const share = Math.min(1, (START_OPEN + i) / play.clubs.length);
    if (brain.chance(share * share * 0.5)) {
      return room.after(i * STEP_MS + brain.wait(2_000, 4_500), () => guess(room, me, { text: target.name }));
    }
  }
}

export const career = {
  targets: [3, 5, 7, 10],
  defaultTarget: 5,
  start,
  actions: { guess },
  view(room) {
    const { play, data, phase } = room;
    if (!play.clubs) return {};
    const done = phase === 'result' || phase === 'over';
    const open = done ? play.clubs.length : phase === 'guess' ? play.open : 0;
    return {
      career: {
        clubs: play.clubs.map((c, i) => (i < open ? data.clubCard(c) : null)),
        country: done || play.country ? data.countriesOf(play.player) : null,
      },
    };
  },
  summary: ({ play, data }) => ({ title: data.players[play.player]?.name, sub: (play.clubs ?? []).map((c) => data.clubName(c)).join(', ') }),
  result: (room) => ({ reveal: { name: room.data.players[room.play.player].name } }),
  bot,
};

// XOX: 3x3 tahtanın satır ve sütun başlıklarında takım/ülke var. Sırası gelen bir kutu seçip iki başlığa da
// uyan futbolcuyu yazar. Yanlış cevap ya da süre dolması sırayı rakibe geçirir. Üçleyen turu alır.
// Üçleyen çıkmazsa daha az hata yapan kazanır: kutu saymak, ilk başlayana hep 5-4 üstünlük verirdi.
// Veritabanında hiç bulunmayan isim (yazım hatası) sırayı yakmaz.

const TURN_MS = 30_000;
const MAX_MISSES = 6; // üst üste bu kadar boş sıra: iki taraf da tıkandı
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

function start(room) {
  const { rows, cols, answers } = room.puzzles.board();
  const starter = room.players[(room.round - 1) % room.players.length];
  room.play = { rows, cols, answers, cells: Array(9).fill(null), used: new Set(), turn: starter.id, misses: 0, errors: new Map(), last: null, line: null };
  room.countdown(() => nextTurn(room));
}

function nextTurn(room) {
  room.setPhase('grid', TURN_MS, () => miss(room, { by: room.play.turn, text: null, note: null })); // süre doldu
}

function pass(room) {
  room.play.turn = room.players.find((p) => p.id !== room.play.turn).id;
  nextTurn(room);
}

function miss(room, last) {
  const { play } = room;
  play.last = { ...last, ok: false };
  play.errors.set(last.by, (play.errors.get(last.by) ?? 0) + 1);
  if (++play.misses >= MAX_MISSES) return finishByErrors(room, 'stalemate');
  pass(room);
}

function finishByErrors(room, reason) {
  const [a, b] = room.players;
  const diff = (room.play.errors.get(a.id) ?? 0) - (room.play.errors.get(b.id) ?? 0);
  room.endRound(diff === 0 ? null : diff < 0 ? a : b, reason);
}

const free = (play, cell) => play.answers[cell].filter((i) => !play.used.has(i));

function mark(room, player, { cell, text }) {
  const { play, data } = room;
  if (room.phase !== 'grid' || play.turn !== player.id) return;
  if (!Number.isInteger(cell) || cell < 0 || cell > 8 || play.cells[cell]) return room.error(player, 'Boş bir kutu seç.');
  text = room.readText(player, text);
  if (!text) return;
  const hit = data.match(text, free(play, cell));
  if (hit < 0) {
    const known = data.lookup(text);
    if (known < 0) return room.error(player, `“${text}” bulunamadı, tekrar dene.`);
    return miss(room, { by: player.id, cell, text: data.players[known].name, note: whyNot(room, cell, known) });
  }
  play.cells[cell] = { by: player.id, name: data.players[hit].name };
  play.used.add(hit);
  play.misses = 0;
  play.last = { by: player.id, cell, text: data.players[hit].name, ok: true };
  play.line = LINES.find((line) => line.every((c) => play.cells[c]?.by === player.id)) ?? null;
  if (play.line) return room.endRound(player, 'line');
  if (play.cells.every(Boolean)) return finishByErrors(room, 'full');
  pass(room);
}

const fits = (p, head) => (head.kind === 'club' ? p.clubs.includes(head.i) : p.countries.includes(head.id));
const headName = (data, head) => (head.kind === 'club' ? data.clubName(head.i) : data.countryName(head.id));

function whyNot({ play, data }, cell, known) {
  if (play.used.has(known)) return 'bu tahtada zaten kullanıldı.';
  const wrong = [play.rows[Math.floor(cell / 3)], play.cols[cell % 3]].filter((h) => !fits(data.players[known], h));
  return `şuna uymuyor: ${wrong.map((h) => headName(data, h)).join(', ')}.`;
}

function bot(room, me, brain) {
  if (room.phase !== 'grid' || room.play.turn !== me.id) return;
  const { play, data } = room;
  const open = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((c) => !play.cells[c]);
  const known = open
    .map((cell) => ({ cell, player: free(play, cell).slice(0, 3).find((i) => brain.knows(data.players[i])) }))
    .filter((m) => m.player !== undefined);
  // Bir hamlede biten çizgi: önce kendi üçlüsünü tamamla, sonra rakibinkini kapat
  const completes = (cell, id) => LINES.some((line) => line.includes(cell) && line.every((c) => c === cell || play.cells[c]?.by === id));
  const worth = ({ cell }) => (completes(cell, me.id) ? 100 : 0) + (completes(cell, room.opponent(me).id) ? 50 : 0) + (cell === 4 ? 3 : cell % 2 === 0 ? 2 : 1);
  const shuffled = brain.shuffle(known);
  const move = brain.careless() ? shuffled[0] : shuffled.sort((a, b) => worth(b) - worth(a))[0];
  const delay = brain.wait(3_500, 9_000);
  if (move && !brain.slips()) return room.after(delay, () => mark(room, me, { cell: move.cell, text: data.players[move.player].name }));
  // Bilmiyor ya da yanılıyor: tek başlığa uyan birini dener, sıra geçer
  const cell = move?.cell ?? brain.pick(open);
  const row = play.rows[Math.floor(cell / 3)];
  const wrong = data.playersOf(row.i).slice(0, 30).filter((i) => !play.answers[cell].includes(i));
  if (wrong.length) room.after(delay, () => mark(room, me, { cell, text: data.players[brain.pick(wrong)].name }));
}

export const grid = {
  targets: [1, 2, 3],
  defaultTarget: 2,
  start,
  actions: { mark },
  view(room) {
    const { play, data, phase } = room;
    if (!play.cells || phase === 'countdown') return {};
    const card = (h) => (h.kind === 'club' ? { kind: 'club', ...data.clubCard(h.i) } : { kind: 'country', name: data.countryName(h.id) });
    return { grid: { rows: play.rows.map(card), cols: play.cols.map(card), cells: play.cells, turn: play.turn, last: play.last, line: play.line } };
  },
  summary: ({ play, data, endReason, roundWinner }) => ({
    title: !roundWinner ? 'Berabere' : endReason === 'line' ? 'Üçlüyle bitti' : 'Hata sayısıyla bitti',
    sub: play.rows.map((h) => headName(data, h)).join(', '),
  }),
  // Boş kalan kutulara kimler yazılabilirdi?
  result: (room) => ({
    reveal: { cells: room.play.cells.map((c, i) => (c ? null : free(room.play, i).slice(0, 2).map((p) => room.data.players[p].name))) },
  }),
  bot,
};

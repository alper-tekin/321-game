// Bilmece (Wordle tarzı): iki oyuncu aynı gizli kelimeyi (takım adı ya da futbolcu soyadı) aynı anda arar.
// 6 hak var; yeşil = doğru yerde, sarı = kelimede ama başka yerde. İlk çözen puanı alır.
// Rakibin harfleri değil yalnızca renkleri görünür.

import { cleanWord, scoreWord } from '../public/words.js';

const ROUND_MS = 120_000;
const HINT_MS = [30_000, 60_000];
const LAST_MS = 45_000; // bir tarafın hakkı bitince öbürüne kalan en uzun süre (boşuna beklenmesin)
export const MAX_TRIES = 6;

const start = (kind) => (room) => {
  room.play = { kind, ...room.puzzles.word(kind, room.seen(kind)), rows: new Map(room.players.map((p) => [p.id, []])), hints: 0 };
  room.countdown(() => {
    room.setPhase('wordle', ROUND_MS, () => timeout(room));
    for (const ms of HINT_MS) room.after(ms, () => { room.play.hints++; room.broadcast(); });
  });
};

const timeout = (room) => room.endRound(null, 'timeout');

function word(room, player, msg) {
  if (room.phase !== 'wordle') return;
  const { play } = room;
  const rows = play.rows.get(player.id);
  const guess = cleanWord(msg.word);
  if (rows.length >= MAX_TRIES) return;
  if (guess.length !== play.word.length) return room.error(player, `${play.word.length} harfli bir kelime yaz.`);
  if (rows.some((r) => r.word === guess)) return room.error(player, 'Bunu zaten denedin.');
  if (!room.puzzles.isWord(play.kind, guess)) return room.error(player, play.kind === 'club' ? 'Bu isimde bir takım bulunamadı.' : 'Bu isimde bir futbolcu bulunamadı.');
  rows.push({ word: guess, marks: scoreWord(guess, play.word) });
  if (guess === play.word) play.solved = rows.length;
  if (guess === play.word) return room.endRound(player, 'correct');
  if ([...play.rows.values()].every((r) => r.length >= MAX_TRIES)) return room.endRound(null, 'noSolve');
  if (rows.length >= MAX_TRIES) room.hurry(LAST_MS, () => timeout(room));
  room.broadcast();
}

// Bilgisayar, renklere uyan kelimeler arasından seçerek insan gibi daraltır. Havuzun yalnızca bir kısmını
// hatırlar; aranan kelime dışarıda kaldıysa bulamaz.
function bot(room, me, brain) {
  if (room.phase !== 'wordle') return;
  const { play } = room;
  const vocab = room.puzzles.wordPool(play.kind, play.word.length).filter(() => brain.remembers());
  const next = () => {
    const rows = play.rows.get(me.id);
    if (rows.length >= MAX_TRIES) return;
    const left = vocab.filter((w) => !rows.some((r) => r.word === w));
    const fits = left.filter((w) => rows.every((r) => scoreWord(r.word, w) === r.marks));
    const guess = brain.pick(fits.length && !brain.careless() ? fits : left);
    if (guess) word(room, me, { word: guess });
    if (room.phase === 'wordle') room.after(brain.wait(14_000, 26_000), next);
  };
  room.after(brain.wait(10_000, 20_000), next);
}

const wordle = (kind) => ({
  targets: [1, 3, 5],
  defaultTarget: 3,
  start: start(kind),
  actions: { word },
  view(room, me) {
    const { play, phase } = room;
    if (!play.rows || phase === 'countdown') return {};
    const done = phase === 'result' || phase === 'over';
    const rows = (id) => play.rows.get(id).map((r) => ({ marks: r.marks, word: id === me.id || done ? r.word : null }));
    return {
      wordle: {
        kind,
        length: play.word.length,
        tries: MAX_TRIES,
        mine: rows(me.id),
        theirs: rows(room.opponent(me).id),
        hints: play.clues.slice(0, done ? play.clues.length : play.hints),
      },
    };
  },
  summary: ({ play }) => ({ title: play.name, sub: play.solved ? `${play.solved}. denemede bulundu` : 'Kimse bulamadı' }),
  result: ({ play }) => ({ reveal: { word: play.word, name: play.name, tries: play.solved } }),
  bot,
});

export const wordleClub = wordle('club');
export const wordlePlayer = wordle('player');

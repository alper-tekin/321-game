// Zincir: sırayla oynanır. Söylenen futbolcu, bir öncekiyle AÇIK bir kulüpte ortak olmalı; bağı kuran
// kulüp yanar ve bir daha kullanılamaz. Söylenen futbolcunun tanınan açık kulübü kalmazsa (tek kulüplü Totti, Maldini)
// kulüpleri yeniden açılır: doğru cevap hep geçerlidir. Süresi içinde bulamayan turu kaybeder.

const MAX_LINKS = 40; // buraya gelen tur berabere biter
const DOOR_FAME = 20; // "açık kapı" sayılması için kulüpte bu kadar bilinen…
const DOOR_MIN = 5; //   …en az bu kadar oyuncu kalmış olmalı

const turnMs = (links) => Math.max(10_000, 20_000 - Math.floor(links / 4) * 2_000); // zincir uzadıkça hızlanır

const current = (play) => play.links[play.links.length - 1].player;
const openClubs = (room, player) => room.data.players[player].clubs.filter((c) => !room.play.burned.has(c));

function start(room) {
  const first = room.puzzles.chainStart(room.seen('chain'));
  const starter = room.players[(room.round - 1) % room.players.length];
  room.play = { links: [{ player: first, club: null, by: null }], burned: new Set(), used: new Set([first]), turn: starter.id };
  room.countdown(() => nextTurn(room));
}

function nextTurn(room) {
  const onTurn = room.players.find((p) => p.id === room.play.turn);
  room.setPhase('chain', turnMs(room.play.links.length - 1), () => room.endRound(room.opponent(onTurn), 'stuck'));
}

// Sıradaki oyuncunun söyleyebileceği futbolcular (popülerlik sırasıyla)
function candidates(room) {
  const { play, data } = room;
  const set = new Set();
  for (const c of openClubs(room, current(play))) for (const i of data.playersOf(c)) if (!play.used.has(i)) set.add(i);
  return [...set].sort((a, b) => a - b);
}

const sharedOpen = (room, player) => openClubs(room, current(room.play)).filter((c) => room.data.players[player].clubs.includes(c));

// Bağı en ünlü ortak kulüp kurar: ünlü kulüpler erken yanınca tur kısalır
const linkClub = (room, player) => sharedOpen(room, player).sort((a, b) => room.puzzles.fame(b) - room.puzzles.fame(a))[0];

const left = (room, player, club, fame = 0) => room.data.playersOf(club).filter((i) => i !== player && !room.play.used.has(i) && room.data.players[i].pop >= fame);
const isDoor = (room, player, club) => left(room, player, club, DOOR_FAME).length >= DOOR_MIN;

// Kapı kalmadıysa yeniden açılacak kulüpler: önce bağı kuran dışındakiler, onlar da yetmezse hepsi
function reopened(room, player, link) {
  const { clubs } = room.data.players[player];
  if (clubs.some((c) => !room.play.burned.has(c) && isDoor(room, player, c))) return [];
  const others = clubs.filter((c) => c !== link);
  return others.some((c) => isDoor(room, player, c)) ? others : clubs;
}

// Kulüplerinde söylenmemiş kimse kalmayan futbolcudan sonra oynanamaz
const playable = (room, player) => room.data.players[player].clubs.some((c) => left(room, player, c).length);

function say(room, player, { text }) {
  if (room.phase !== 'chain' || room.play.turn !== player.id) return;
  text = room.readText(player, text);
  if (!text) return;
  const { data, play } = room;
  // Tam yazılan ad, ona benzeyen daha ünlü bir addan önce gelir (Scotti ile Totti)
  const known = candidates(room);
  const exact = data.lookup(text);
  const hit = known.includes(exact) && playable(room, exact) ? exact : data.matchAll(text, known, 10).find((i) => playable(room, i));
  if (hit === undefined) {
    play.note = { by: player.id, n: (play.note?.n ?? 0) + 1, ...whyNot(room, text) };
    return room.broadcast();
  }
  const club = linkClub(room, hit);
  play.links.push({ player: hit, club, by: player.id });
  play.burned.add(club);
  play.used.add(hit);
  const again = reopened(room, hit, club);
  again.forEach((c) => play.burned.delete(c));
  play.reopened = again.length > 0;
  play.note = null;
  if (play.links.length > MAX_LINKS) return room.endRound(null, 'chainLimit');
  play.turn = room.opponent(player).id;
  nextTurn(room);
}

function whyNot(room, text) {
  const { data, play } = room;
  const known = data.lookup(text);
  const now = data.players[current(play)];
  const p = data.players[known];
  if (!p) return { name: text, text: 'Böyle bir futbolcu bulunamadı' };
  const say = (line) => ({ name: p.name, text: line });
  if (play.used.has(known)) return say('Bu turda zaten söylendi');
  const shared = p.clubs.filter((c) => now.clubs.includes(c));
  if (shared.some((c) => !play.burned.has(c))) return say('Kulüplerinde söylenmemiş futbolcu kalmadı');
  return say(shared.length ? `Ortak kulüpleri bu turda kullanıldı: ${shared.map((c) => data.clubName(c)).join(', ')}` : `${now.name} ile aynı kulüpte oynamadı`);
}

function bot(room, me, brain) {
  if (room.phase !== 'chain' || room.play.turn !== me.id) return;
  if (brain.stuck(room.play.links.length)) return; // aklına gelmedi: süresi dolacak
  const known = candidates(room).slice(0, 300).filter((i) => brain.knows(room.data.players[i]));
  const good = brain.shuffle(known).find((i) => playable(room, i));
  if (good === undefined) return;
  room.after(brain.wait(2_500, 7_000), () => say(room, me, { text: room.data.players[good].name }));
}

export const chain = {
  targets: [3, 5, 7],
  defaultTarget: 3,
  start,
  actions: { say },
  view(room, me) {
    const { play, data, phase } = room;
    if (!play.links || phase === 'countdown') return {};
    const now = data.players[current(play)];
    return {
      chain: {
        turn: play.turn,
        name: now.name,
        clubs: now.clubs.map((c) => ({ ...data.clubCard(c), open: !play.burned.has(c) })),
        links: play.links.slice(-12).map((l) => ({ name: data.players[l.player].name, club: l.club === null ? null : data.clubName(l.club), by: l.by })),
        total: play.links.length - 1,
        reopened: !!play.reopened, // son söylenenin kulüpleri yeniden açıldı
        note: play.note?.by === me.id ? { n: play.note.n, name: play.note.name, text: play.note.text } : null,
      },
    };
  },
  summary: ({ play, data }) => ({ title: `${(play.links?.length ?? 1) - 1} halka`, sub: (play.links ?? []).slice(-3).map((l) => data.players[l.player].name).join(', ') }),
  // Takılınan yerde söylenebilecek en bilinen isimler
  result(room) {
    const options = [];
    for (const i of candidates(room)) {
      if (playable(room, i)) options.push(room.data.players[i].name);
      if (options.length === 6) break;
    }
    return { reveal: { options, total: room.play.links.length - 1 } };
  },
  bot,
};

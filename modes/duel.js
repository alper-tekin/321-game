// Klasik (takım + takım) ve Ülke (takım + ülke): oyuncular gizlice seçer, seçimler aynı anda açılır,
// ikisine de uyan futbolcuyu ilk yazan puanı alır.

const PICK_MS = 20_000;
const GUESS_MS = 15_000;
const SHOWN_ANSWERS = 20;

// Ülke modunda roller turlar boyunca sırayla değişir: bir tur bir oyuncu takım seçer,
// sonraki tur öbürü. Klasik modda herkes takım seçer.
function clubPicker(room) {
  return room.mode === 'country' ? room.players[(room.round - 1 + room.players.length) % room.players.length] : null;
}

function pickKind(room, player) {
  if (room.mode !== 'country') return 'club';
  return clubPicker(room) === player ? 'club' : 'country';
}

function start(room) {
  room.match.used ??= new Set(); // bu maçta seçilmiş kulüpler (indeks); iki oyuncu için ortak kilit
  room.match.usedCountries ??= new Set(); // bu maçta seçilmiş ülkeler (kimlik)
  room.play = {
    picks: new Map(), countryPicks: new Map(), // playerId -> kulüp indeksi / ülke kimliği
    random: new Set(), // seçimi rastgele yapılanlar: bilgisayar ve süresi dolan oyuncu
  };
  room.setPhase('pick', PICK_MS, () => autoPick(room));
}

function afterPick(room) {
  const { picks, countryPicks } = room.play;
  const done = room.players.every((p) => (pickKind(room, p) === 'club' ? picks : countryPicks).has(p.id));
  if (done) reveal(room);
  else room.broadcast();
}

function pick(room, player, { club: clubId }) {
  if (room.phase !== 'pick') return;
  if (pickKind(room, player) !== 'club') return room.error(player, 'Bu turda sen ülke seçeceksin.');
  const club = room.data.clubIndexOf(clubId);
  if (club < 0) return room.error(player, 'Takım bulunamadı, sayfayı yenile.');
  if (room.match.used.has(club)) return room.error(player, 'Bu takım bu maçta zaten seçildi.');
  room.play.picks.set(player.id, club);
  afterPick(room);
}

function pickCountry(room, player, { country: countryId }) {
  if (room.phase !== 'pick') return;
  if (pickKind(room, player) !== 'country') return room.error(player, 'Bu turda sen takım seçeceksin.');
  if (!room.data.countryName(countryId)) return room.error(player, 'Ülke bulunamadı, sayfayı yenile.');
  if (room.match.usedCountries.has(countryId)) return room.error(player, 'Bu ülke bu maçta zaten seçildi.');
  room.play.countryPicks.set(player.id, countryId);
  afterPick(room);
}

// Süre biterse seçmeyen oyuncuya, bu maçta kullanılmamış popüler seçeneklerden rastgele biri verilir
function autoPick(room) {
  const { clubs, countries } = room.data;
  const { used, usedCountries } = room.match;
  const { picks, countryPicks } = room.play;
  const random = (pool) => pool[Math.floor(Math.random() * pool.length)];
  for (const p of room.players) {
    if (!(pickKind(room, p) === 'club' ? picks : countryPicks).has(p.id)) room.play.random.add(p.id);
    if (pickKind(room, p) === 'club') {
      if (picks.has(p.id)) continue;
      const taken = new Set(picks.values()); // bu turda zaten seçilenler (aynı takım çakışmasın)
      const free = clubs.map((_, i) => i).filter((i) => !used.has(i) && !taken.has(i));
      const popular = free.filter((i) => i < 80);
      picks.set(p.id, random(popular.length ? popular : free.length ? free : [0]));
    } else {
      if (countryPicks.has(p.id)) continue;
      const free = countries.filter((c) => !usedCountries.has(c.id));
      const popular = room.puzzles.knownCountries().filter((c) => !usedCountries.has(c.id));
      countryPicks.set(p.id, random(popular.length ? popular : free.length ? free : countries).id);
    }
  }
  reveal(room);
}

// İki seçimin ortak futbolcuları
function common(room) {
  const { data, players, play: { picks, countryPicks } } = room;
  if (room.mode !== 'country') return data.commonPlayers(...players.map((p) => picks.get(p.id)));
  const picker = clubPicker(room);
  return data.clubCountryPlayers(picks.get(picker.id), countryPicks.get(room.opponent(picker).id));
}

// Seçimler uymuyorsa, rastgele yapılmış olan cevabı bulunan bir seçenekle değişir. Seçimler hâlâ gizli
// olduğundan kimse bir şey kaybetmez; oyuncunun kendi seçimine dokunulmaz.
function avoidEmptyRound(room) {
  const { data, match, play, puzzles } = room;
  if (!play.random.size || common(room).length) return;
  const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
  for (const p of room.players.filter((x) => play.random.has(x.id))) {
    const isClub = pickKind(room, p) === 'club', picks = isClub ? play.picks : play.countryPicks;
    const old = picks.get(p.id), other = play.picks.get(room.opponent(p).id);
    const pool = isClub
      ? puzzles.famousClubs().filter((i) => !match.used.has(i) && i !== other)
      : puzzles.knownCountries().map((c) => c.id).filter((id) => !match.usedCountries.has(id));
    for (const option of shuffled(pool)) {
      picks.set(p.id, option);
      if (common(room).length) return;
    }
    picks.set(p.id, old);
  }
}

function reveal(room) {
  const { picks, countryPicks } = room.play;
  avoidEmptyRound(room);
  if (room.mode === 'country') {
    const picker = clubPicker(room);
    const club = picks.get(picker.id);
    const country = countryPicks.get(room.opponent(picker).id);
    // Seçimler açıklandı: bu maçta bir daha hiç kimse seçemesin (iptal edilen tur yakmaz)
    room.match.used.add(club);
    room.match.usedCountries.add(country);
    room.answers = common(room);
  } else {
    const [a, b] = room.players.map((p) => picks.get(p.id));
    // İki oyuncu aynı takımı seçtiyse tur anlamsız olur: iptal edip yeni turdan devam
    if (a === b) return room.endRound(null, 'sameClub');
    room.match.used.add(a).add(b);
    room.answers = common(room);
  }
  room.countdown(() => {
    if (room.answers.length === 0) room.endRound(null, 'noCommon');
    else room.setPhase('guess', GUESS_MS, () => room.endRound(null, 'timeout'));
  });
}

function guess(room, player, { text }) {
  text = room.readGuess(player, text);
  if (!text) return;
  const hit = room.data.match(text, room.answers);
  room.addGuess(player, text, { ok: hit >= 0, name: room.data.players[hit]?.name, note: hit < 0 ? whyNot(room, text) : null });
}

// Yanlış tahminin nedeni: oyuncu hangi takımda/ülkede oynamamış?
function whyNot(room, text) {
  const { data, play } = room;
  const known = data.lookup(text);
  const p = known >= 0 ? data.players[known] : null;
  if (room.mode === 'country') {
    const picker = clubPicker(room);
    const club = play.picks.get(picker.id);
    const country = play.countryPicks.get(room.opponent(picker).id);
    const noClub = p && !p.clubs.includes(club);
    const noCountry = p && !(p.countries ?? []).includes(country);
    if (noClub && noCountry) return `${p.name} ${data.clubName(club)} forması giymemiş ve ${data.countryName(country)} milli takımında da oynamamış.`;
    if (noClub) return `${p.name} verilere göre ${data.clubName(club)} formasını giymemiş.`;
    if (noCountry) return `${p.name} ${data.countryName(country)} milli takımında oynamadı.`;
    return 'Bu isim bu takım ve ülke kombinasyonuna uyan oyuncular arasında yok.';
  }
  const missing = p ? [...new Set(play.picks.values())].filter((c) => !p.clubs.includes(c)) : [];
  if (missing.length) return `${p.name} verilere göre ${missing.map((c) => data.clubName(c)).join(' ve ')} formasını giymemiş.`;
  return 'Bu isim bu iki takımın ortak oyuncuları arasında yok.';
}

// Rakip, reddedilen bir cevabı doğru kabul ederse puan cevabı yazana gider
function accept(room, player, { guessId }) {
  if (room.phase !== 'guess') return;
  const g = room.guesses.find((x) => x.id === guessId);
  if (!g || g.ok || g.by === player.id) return;
  g.accepted = true;
  room.endRound(room.players.find((p) => p.id === g.by), 'accepted', g);
}

function bot(room, me, brain) {
  const { data, play, match } = room;
  if (room.phase === 'pick') {
    const act = () => {
      play.random.add(me.id);
      if (pickKind(room, me) === 'club') {
        const free = room.puzzles.famousClubs().filter((i) => !match.used.has(i));
        pick(room, me, { club: data.clubs[brain.pick(free)]?.id });
      } else {
        const free = room.puzzles.knownCountries().filter((c) => !match.usedCountries.has(c.id));
        pickCountry(room, me, { country: brain.pick(free)?.id });
      }
    };
    room.after(brain.wait(1_500, 5_000), act); // seçemezse süre dolunca autoPick devreye girer
  }
  if (room.phase === 'guess') {
    const known = room.answers.slice(0, 6).find((i) => brain.knows(data.players[i])); // akla önce en ünlüler gelir
    if (known !== undefined) {
      const obscure = Math.max(0, 70 - data.players[known].pop) * 60; // az bilinen isim geç akla gelir
      room.after(brain.wait(4_500, 10_000) + obscure, () => guess(room, me, { text: data.players[known].name }));
    } else if (brain.slips()) {
      const club = brain.pick([...play.picks.values()]);
      const wrong = data.playersOf(club).slice(0, 25).filter((i) => !room.answers.includes(i));
      if (wrong.length) room.after(brain.wait(4_000, 9_000), () => guess(room, me, { text: data.players[brain.pick(wrong)].name }));
    }
  }
}

const mode = {
  targets: [3, 5, 7, 10],
  defaultTarget: 5,
  start,
  actions: { pick, pickCountry, guess, accept },
  view: (room) => ({
    usedClubs: [...(room.match.used ?? [])].map((i) => room.data.clubs[i].id),
    usedCountries: [...(room.match.usedCountries ?? [])],
  }),
  // Rakibin seçimi sayaç bitene kadar gizli
  playerView(room, p, me) {
    const kind = pickKind(room, p);
    const club = room.play.picks?.get(p.id);
    const country = room.play.countryPicks?.get(p.id);
    const show = p === me || !['pick', 'countdown'].includes(room.phase);
    return {
      picked: (kind === 'club' ? club : country) !== undefined,
      pickKind: kind,
      club: show && kind === 'club' && club !== undefined ? room.data.clubCard(club) : null,
      country: show && kind === 'country' && country !== undefined ? { id: country, name: room.data.countryName(country) } : null,
    };
  },
  // Seçilen iki taraf ve doğru cevap; maç sonundaki tur listesinde doğru cevaplar da açılır
  summary(room) {
    const { data, play, players } = room;
    const picks = players.map((p) => (pickKind(room, p) === 'club' ? data.clubName(play.picks.get(p.id)) : data.countryName(play.countryPicks.get(p.id))));
    const guess = room.winningGuess;
    return {
      title: guess ? guess.name ?? guess.text : ['sameClub', 'noCommon'].includes(room.endReason) ? 'Bu tur sayılmadı' : 'Kimse bulamadı',
      sub: picks.filter(Boolean).join(', '),
      answers: room.endReason === 'sameClub' ? [] : room.answers.slice(0, SHOWN_ANSWERS).map((i) => data.players[i].name),
    };
  },
  result: (room) => ({
    total: room.answers.length,
    answers: room.answers.slice(0, SHOWN_ANSWERS).map((i) => room.data.players[i].name),
  }),
  bot,
};

export const classic = mode;
export const country = mode;

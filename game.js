// Oda, sıra, süre ve skor. Oyunun kuralları modes/ altındaki modlardadır.
// Sunucu tek doğruluk kaynağıdır; istemcilere her değişiklikte oda durumu gönderilir.

import crypto from 'node:crypto';
import { MODES } from './modes/index.js';
import { createBrain, DEFAULT_LEVEL, LEVELS } from './bot.js';
import { createPuzzles } from './puzzles.js';
import { START_RATING } from './elo.js';

const COUNTDOWN_MS = 3_000;
const GUESS_COOLDOWN_MS = 600;
const ROOM_IDLE_MS = 15 * 60_000;
const MAX_PLAYERS = 2;
// Maç sürerken bağlantısı kopan oyuncunun dönme süresi; dönmezse maçı kaybeder
export const GRACE_MS = 60_000;

export class GameServer {
  // record: biten maçı kalıcı kayda yazan işlev (hesaplar açıksa); oyunculara Elo değişimini döndürür
  constructor(data, { record = null, graceMs = GRACE_MS } = {}) {
    this.data = data;
    this.puzzles = createPuzzles(data);
    this.rooms = new Map();
    this.recentMatches = []; // giriş ekranındaki "Son maçlar" listesi (yalnızca biten maçlar)
    this.record = record;
    this.graceMs = graceMs;
    setInterval(() => this.cleanup(), 60_000).unref();
  }

  recordMatch(match) {
    this.recentMatches.unshift(match);
    if (this.recentMatches.length > 15) this.recentMatches.length = 15;
  }

  handle(conn, msg) {
    try {
      switch (msg.t) {
        case 'create': return this.create(conn, msg);
        case 'join': return this.join(conn, msg);
        case 'rejoin': return this.rejoin(conn, msg);
      }
      const room = conn.room;
      const player = conn.player;
      if (!room || !player) return send(conn, { t: 'error', msg: 'Önce bir odaya katıl.' });
      room.lastActive = Date.now();
      switch (msg.t) {
        case 'start': return room.start(player, msg);
        case 'settings': return room.setSettings(player, msg);
        case 'next': return room.ready(player);
        case 'lobby': return room.backToLobby(player);
        case 'leave': return this.leave(conn);
        default: return room.act(player, msg);
      }
    } catch (err) {
      console.error(err);
      send(conn, { t: 'error', msg: 'Sunucu hatası.' });
    }
  }

  // bot: true ise ikinci oyuncu bilgisayardır. Bağlantıda hesap varsa (conn.user) oyuncu hesabın adıyla girer.
  create(conn, { name, bot }) {
    name = conn.user ? conn.user.name : cleanName(name);
    if (!name) return send(conn, { t: 'error', msg: 'Bir isim yaz.' });
    let code;
    do code = String(Math.floor(1000 + Math.random() * 9000));
    while (this.rooms.has(code));
    const room = new Room(code, this.data, this.puzzles, { onMatchEnd: (m) => this.recordMatch(m), record: this.record, graceMs: this.graceMs });
    this.rooms.set(code, room);
    const player = room.addPlayer(name, false, conn.user);
    if (bot === true) room.addPlayer('Bilgisayar', true);
    this.attach(conn, room, player);
  }

  join(conn, { code, name }) {
    name = conn.user ? conn.user.name : cleanName(name);
    const room = this.rooms.get(String(code || '').trim());
    if (!name) return send(conn, { t: 'error', msg: 'Bir isim yaz.' });
    if (!room) return send(conn, { t: 'error', msg: 'Bu kodla bir oda yok.' });
    if (room.present.length >= MAX_PLAYERS) return send(conn, { t: 'error', msg: 'Oda dolu.' });
    if (room.phase !== 'lobby') return send(conn, { t: 'error', msg: 'Oyun başlamış.' });
    if (conn.user && room.players.some((p) => p.user?.id === conn.user.id)) return send(conn, { t: 'error', msg: 'Bu hesap zaten bu odada.' });
    this.attach(conn, room, room.addPlayer(name, false, conn.user));
  }

  rejoin(conn, { code, token }) {
    const room = this.rooms.get(String(code || ''));
    const player = room?.present.find((p) => p.token === token);
    if (!player) return send(conn, { t: 'rejoinFailed' });
    if (player.conn && player.conn !== conn) player.conn.close?.(4001); // istemci bu kodu görünce yeniden bağlanmaz (iki pencere birbirini düşürmesin)
    this.attach(conn, room, player);
  }

  attach(conn, room, player) {
    player.conn = conn;
    conn.room = room;
    conn.player = player;
    room.reconnected(player);
    send(conn, { t: 'joined', code: room.code, token: player.token, you: player.id });
    room.broadcast();
  }

  leave(conn) {
    const { room, player } = conn;
    if (!room || !player) return;
    room.leave(player);
    conn.room = conn.player = null;
    send(conn, { t: 'left' });
    if (room.present.every((p) => p.bot)) this.deleteRoom(room);
  }

  disconnected(conn) {
    const { room, player } = conn;
    if (!room || !player || player.conn !== conn) return;
    player.conn = null;
    if (room.phase === 'lobby' && room.players.length > 1 && player !== room.players[0]) {
      room.removePlayer(player);
    } else {
      room.dropped(player);
      room.broadcast();
    }
  }

  deleteRoom(room) {
    room.clearTimer();
    room.players.forEach((p) => room.reconnected(p)); // dönme süresi sayaçları da kapansın
    this.rooms.delete(room.code);
  }

  cleanup() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      const anyone = room.players.some((p) => p.conn);
      if (!anyone && now - room.lastActive > ROOM_IDLE_MS) this.deleteRoom(room);
    }
  }
}

class Room {
  constructor(code, data, puzzles, { onMatchEnd = null, record = null, graceMs = GRACE_MS } = {}) {
    this.code = code;
    this.data = data;
    this.puzzles = puzzles;
    this.onMatchEnd = onMatchEnd;
    this.record = record;
    this.graceMs = graceMs;
    this.live = false; // maç başladı ve henüz bitmedi: kaçan ya da dönmeyen oyuncu kaybeder
    this.feats = new Map(); // oyuncu -> bu maçtaki başarılar (rozetler için; ör. İlk 11'de on bir isim)
    this.outcome = null; // biten maçın Elo ve rozet sonucu (kayıt bitince dolar)
    this.forfeited = null; // { by, name, how: 'left' | 'disconnect' } maç hükmen bittiyse
    this.matchNo = 0;
    this.players = [];
    this.mode = 'classic'; // bkz. modes/index.js
    this.level = DEFAULT_LEVEL; // bilgisayar rakibin zorluğu
    this.phase = 'lobby'; // lobby | pick | countdown | guess | chain | grid | wordle | lineup | result | over
    this.target = this.game.defaultTarget;
    this.match = {}; // maç boyunca süren mod durumu (kullanılmış takımlar, sorulmuş sorular)
    this.round = 0;
    this.deadline = null;
    this.duration = null;
    this.timer = null;
    this.side = new Set(); // faz değişince iptal olan yan zamanlayıcılar (ipuçları, bilgisayarın hamleleri)
    this.lastActive = Date.now();
    this.nextId = 1;
    this.resetRound();
  }

  get game() {
    return MODES[this.mode];
  }

  resetRound() {
    this.play = {}; // turun moda özel durumu
    this.answers = [];
    this.guesses = [];
    this.roundWinner = null;
    this.winningGuess = null;
    this.endReason = null;
    this.players.forEach((p) => { p.lockUntil = 0; });
  }

  // user: { id, name, ratings } hesaplı oyuncu; yoksa misafir
  addPlayer(name, bot = false, user = null) {
    const player = {
      id: this.nextId++,
      name,
      bot,
      user: bot ? null : user ? { id: user.id, name: user.name, ratings: { ...user.ratings } } : null,
      token: crypto.randomBytes(16).toString('hex'),
      score: 0,
      ready: false,
      lastGuessAt: 0,
      lockUntil: 0,
      conn: null,
      graceTimer: null,
      graceUntil: null,
    };
    this.players.push(player);
    return player;
  }

  // Odadaki oyuncular. Biten maçtan çıkan oyuncu, sonuç ekranı bozulmasın diye kalan kişi lobiye dönene kadar players'ta durur.
  get present() {
    return this.players.filter((p) => !p.left);
  }

  get host() {
    return this.present[0];
  }

  removePlayer(player) {
    this.reconnected(player);
    player.left = true;
    player.conn = null;
    if (this.phase === 'lobby') this.players = this.present;
    else if (this.phase !== 'over') this.toLobby(); // yarıda kalan maç
    this.broadcast();
  }

  toLobby() {
    this.clearTimer();
    this.live = false;
    this.phase = 'lobby';
    this.deadline = this.duration = null;
    this.players = this.present;
    this.players.forEach((p) => { p.score = 0; p.ready = false; });
    this.match = {};
    this.forfeited = null;
    this.resetRound();
  }

  // Maç sürerken çıkan oyuncu kaçmış sayılır, rakibi kazanır. Rakip de bağlantıda değilse maç sonuçsuz kapanır.
  leave(player) {
    const other = this.opponent(player);
    if (this.live && other && !other.bot) {
      if (other.conn) this.forfeit(player, 'left');
      else this.toLobby();
    }
    this.removePlayer(player);
  }

  // Bağlantısı kopan oyuncuya dönme süresi (yalnız insana karşı oynanan, süren maçta)
  dropped(player) {
    const other = this.opponent(player);
    if (!this.live || !other || other.bot || player.graceTimer) return;
    player.graceUntil = Date.now() + this.graceMs;
    player.graceTimer = setTimeout(() => safely(() => this.graceOver(player)), this.graceMs);
  }

  reconnected(player) {
    clearTimeout(player.graceTimer);
    player.graceTimer = null;
    player.graceUntil = null;
  }

  graceOver(player) {
    this.reconnected(player);
    if (!this.live || player.conn || !this.players.includes(player)) return;
    if (this.opponent(player)?.conn) this.forfeit(player, 'disconnect');
    else { this.toLobby(); this.broadcast(); } // ikisi de yok: sonuçsuz
  }

  forfeit(loser, how) {
    const winner = this.opponent(loser);
    if (!this.live || !winner) return;
    this.clearTimer();
    this.roundWinner = winner.id;
    this.winningGuess = null;
    this.endReason = 'forfeit';
    this.forfeited = { by: loser.id, name: loser.name, how };
    this.finishMatch(winner);
    this.setPhase('over', null);
  }

  // Bu maçta kazanılan başarı (rozet koşulu); modlar çağırır
  feat(player, id) {
    if (!this.feats.has(player)) this.feats.set(player, new Set());
    this.feats.get(player).add(id);
  }

  // İki oyuncu da hesaplıysa (ve aynı hesap değilse) maç Elo'yu etkiler
  get rated() {
    const [a, b] = this.players;
    return !!(a?.user && b?.user && a.user.id !== b.user.id);
  }

  // Maç bitti (normal ya da hükmen): "Son maçlar" listesi ve hesaplı oyuncular için kalıcı kayıt
  finishMatch(winner) {
    if (!this.live) return;
    this.live = false;
    const forfeit = this.endReason === 'forfeit';
    const hasBot = this.players.some((p) => p.bot);
    if (!forfeit && !hasBot) {
      this.onMatchEnd?.({ players: this.players.map((p) => ({ name: p.name, score: p.score })), mode: this.mode, at: Date.now() });
    }
    const players = this.players.map((p) => ({
      kind: p.bot ? 'bot' : p.user ? 'account' : 'guest',
      userId: p.user?.id ?? null,
      name: p.name,
      score: p.score,
      won: p === winner,
      feats: [...(this.feats.get(p) ?? [])],
    }));
    if (!this.record || !players.some((p) => p.kind === 'account')) return;
    const no = ++this.matchNo;
    const seats = this.players.slice();
    this.outcome = { pending: true };
    Promise.resolve()
      .then(() => this.record({ mode: this.mode, level: hasBot ? this.level : null, reason: forfeit ? 'forfeit' : 'normal', target: this.target, players }))
      .then((result) => {
        if (no !== this.matchNo) return; // bu arada yeni maç başladıysa eski sonucu gösterme
        const byPlayer = {};
        for (const p of seats) {
          const r = p.user && result?.[p.user.id];
          if (!r) continue;
          byPlayer[p.id] = r;
          p.user.ratings.all = r.rating;
          p.user.ratings[this.mode] = r.modeRating;
        }
        this.outcome = byPlayer;
        this.broadcast();
      })
      .catch((err) => {
        console.error('Maç kaydedilemedi:', err.message);
        if (no === this.matchNo) { this.outcome = { error: true }; this.broadcast(); }
      });
  }

  opponent(player) {
    return this.players.find((p) => p !== player);
  }

  error(player, msg) {
    send(player.conn, { t: 'error', msg });
  }

  // Bu maçta daha önce sorulanlar; soru üretici tekrar etmemek için kullanır
  seen(key) {
    return (this.match[`seen:${key}`] ??= new Set());
  }

  // Geçerli ayarları uygular; bir şey değiştiyse true döner
  applySettings({ target, mode, level }) {
    const before = `${this.mode}|${this.target}|${this.level}`;
    const last = this.mode;
    if (typeof mode === 'string' && Object.hasOwn(MODES, mode)) this.mode = mode;
    if (typeof level === 'string' && Object.hasOwn(LEVELS, level)) this.level = level;
    if (this.game.targets.includes(target)) this.target = target;
    else if (this.mode !== last || !this.game.targets.includes(this.target)) this.target = this.game.defaultTarget; // her oyun kendi puanıyla açılır
    return before !== `${this.mode}|${this.target}|${this.level}`;
  }

  // Kurucu lobideyken ayarı değiştirince herkese anında yansır (2. oyuncu da ayarları görür).
  setSettings(player, msg) {
    if (player !== this.host) return this.error(player, 'Ayarları yalnızca kurucu değiştirebilir.');
    if (this.phase !== 'lobby') return;
    if (this.applySettings(msg)) this.broadcast();
  }

  start(player, msg) {
    if (this.phase !== 'lobby' && this.phase !== 'over') return;
    if (this.present.length < 2) return this.error(player, 'Rakip bekleniyor.');
    this.applySettings(msg);
    this.players.forEach((p) => { p.score = 0; });
    this.match = {}; // yeni maç: kilitler sıfırlanır
    this.round = 0;
    this.live = true;
    this.feats = new Map();
    this.outcome = null;
    this.forfeited = null;
    this.matchNo++;
    this.startRound();
  }

  // Maç bitince kurucu odayı bozmadan lobiye dönüp başka mod seçebilir
  backToLobby(player) {
    if (player !== this.host || this.phase !== 'over') return;
    this.toLobby();
    this.broadcast();
  }

  startRound() {
    this.resetRound();
    this.round++;
    this.players.forEach((p) => { p.ready = false; });
    this.game.start(this);
  }

  // Moda özel mesajlar (seçim, tahmin, hamle)
  act(player, msg) {
    if (Object.hasOwn(this.game.actions, msg.t)) this.game.actions[msg.t](this, player, msg);
  }

  countdown(next) {
    this.setPhase('countdown', COUNTDOWN_MS, next);
  }

  // Yazılan metni ayıklar; boşsa ya da çok sık geliyorsa null döner
  readText(player, text) {
    text = String(text || '').trim().slice(0, 60);
    const now = Date.now();
    if (!text || now < player.lockUntil || now - player.lastGuessAt < GUESS_COOLDOWN_MS) return null;
    player.lastGuessAt = now;
    return text;
  }

  readGuess(player, text) {
    return this.phase === 'guess' ? this.readText(player, text) : null;
  }

  // name: doğru cevabın tam adı (kullanıcı yalnızca soyadını yazmış olabilir)
  addGuess(player, text, { ok, name = null, note = null }) {
    const g = { id: this.nextId++, by: player.id, text, ok, name: ok ? name : null, note };
    this.guesses.push(g);
    if (ok) this.endRound(player, 'correct', g);
    else this.broadcast();
  }

  endRound(winner, reason, guess = null) {
    this.roundWinner = winner?.id ?? null;
    this.winningGuess = guess;
    this.endReason = reason;
    if (winner) winner.score++;
    (this.match.rounds ??= []).push({ winner: this.roundWinner, ...this.game.summary?.(this) });
    const champion = this.players.find((p) => p.score >= this.target);
    if (champion) this.finishMatch(champion); // "Son maçlar" (bilgisayar maçları hariç) ve hesap kaydı
    this.setPhase(champion ? 'over' : 'result', null);
  }

  ready(player) {
    if (this.phase !== 'result') return;
    player.ready = true;
    if (this.players.every((p) => p.ready || p.bot)) this.startRound();
    else this.broadcast();
  }

  setPhase(phase, ms, onTimeout) {
    this.clearTimer();
    this.phase = phase;
    this.deadline = ms ? Date.now() + ms : null;
    this.duration = ms || null;
    if (ms) this.timer = setTimeout(() => safely(onTimeout), ms);
    this.broadcast();
    const bot = this.players.find((p) => p.bot);
    if (bot && ms) safely(() => this.game.bot(this, bot, createBrain(this.level)));
  }

  // Fazın kalan süresini kısaltır (hiç uzatmaz); yan işler sürer
  hurry(ms, onTimeout) {
    if (this.deadline - Date.now() <= ms) return;
    clearTimeout(this.timer);
    this.deadline = Date.now() + ms;
    this.timer = setTimeout(() => safely(onTimeout), ms);
  }

  // Faz bitmeden çalışacak yan iş (ipucu açma, bilgisayarın hamlesi); faz değişirse iptal olur
  after(ms, fn) {
    const t = setTimeout(() => { this.side.delete(t); safely(fn); }, ms);
    this.side.add(t);
  }

  clearTimer() {
    clearTimeout(this.timer);
    this.timer = null;
    for (const t of this.side) clearTimeout(t);
    this.side.clear();
  }

  broadcast() {
    for (const p of this.players) if (p.conn) send(p.conn, { t: 'state', state: this.view(p) });
  }

  // Oyuncuya özel görünüm. Gizli bilgi (rakibin seçimi, aranan oyuncu) modun view'ında süzülür.
  view(me) {
    // Hükmen biten maçta tur yarım kalmış olabilir; modun tur görünümü gösterilmez
    const forfeit = this.endReason === 'forfeit';
    const playing = this.phase !== 'lobby' && !forfeit;
    const ended = this.phase === 'result' || this.phase === 'over';
    return {
      code: this.code,
      phase: this.phase,
      round: this.round,
      target: this.target,
      mode: this.mode,
      level: this.level,
      targets: this.game.targets,
      deadline: this.deadline,
      duration: this.duration,
      now: Date.now(),
      you: me.id,
      host: this.host?.id,
      lockUntil: me.lockUntil,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        bot: p.bot,
        score: p.score,
        online: p.bot || !!p.conn,
        left: !!p.left, // maç bittikten sonra odadan çıktı
        ready: p.ready,
        account: !!p.user,
        elo: p.user ? p.user.ratings?.[this.mode] ?? START_RATING : null,
        graceUntil: p.graceUntil, // bağlantısı koptuysa dönmesi gereken son an
        ...(playing ? this.game.playerView?.(this, p, me) : null),
      })),
      rated: this.rated,
      guesses: this.guesses.map((g) => ({
        id: g.id,
        by: g.by,
        text: g.text,
        ok: g.ok,
        accepted: !!g.accepted,
        note: g.note,
      })),
      ...(playing ? this.game.view(this, me) : null),
      result: ended
        ? {
            winner: this.roundWinner,
            reason: this.endReason,
            guess: this.winningGuess ? { text: this.winningGuess.text, name: this.winningGuess.name } : null,
            ...(forfeit ? { forfeit: this.forfeited } : this.game.result(this)),
          }
        : null,
      rounds: this.phase === 'over' ? this.match.rounds ?? [] : undefined, // oynanan turların özeti
      // Maç bitince: { [oyuncu id]: { rated, rating, delta, modeRating, modeDelta, badges } }, kayıt sürerken { pending }
      outcome: this.phase === 'over' ? this.outcome : null,
    };
  }
}

function cleanName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim().slice(0, 16);
}

function send(conn, msg) {
  if (conn && conn.readyState === 1) conn.send(JSON.stringify(msg));
}

// Zamanlayıcıdan gelen bir hata bütün sunucuyu (ve diğer odaları) düşürmesin
function safely(fn) {
  try { fn(); } catch (err) { console.error(err); }
}

// Oda, sıra, süre ve skor. Oyunun kuralları modes/ altındaki modlardadır.
// Sunucu tek doğruluk kaynağıdır; istemcilere her değişiklikte oda durumu gönderilir.

import crypto from 'node:crypto';
import { MODES } from './modes/index.js';
import { createBrain, DEFAULT_LEVEL, LEVELS } from './bot.js';
import { createPuzzles } from './puzzles.js';

const COUNTDOWN_MS = 3_000;
const GUESS_COOLDOWN_MS = 600;
const ROOM_IDLE_MS = 15 * 60_000;
const MAX_PLAYERS = 2;

export class GameServer {
  constructor(data) {
    this.data = data;
    this.puzzles = createPuzzles(data);
    this.rooms = new Map();
    this.recentMatches = []; // giriş ekranındaki "Son maçlar" listesi (yalnızca biten maçlar)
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

  // bot: true ise ikinci oyuncu bilgisayardır
  create(conn, { name, bot }) {
    name = cleanName(name);
    if (!name) return send(conn, { t: 'error', msg: 'Bir isim yaz.' });
    let code;
    do code = String(Math.floor(1000 + Math.random() * 9000));
    while (this.rooms.has(code));
    const room = new Room(code, this.data, this.puzzles, (m) => this.recordMatch(m));
    this.rooms.set(code, room);
    const player = room.addPlayer(name);
    if (bot === true) room.addPlayer('Bilgisayar', true);
    this.attach(conn, room, player);
  }

  join(conn, { code, name }) {
    name = cleanName(name);
    const room = this.rooms.get(String(code || '').trim());
    if (!name) return send(conn, { t: 'error', msg: 'Bir isim yaz.' });
    if (!room) return send(conn, { t: 'error', msg: 'Bu kodla bir oda yok.' });
    if (room.players.length >= MAX_PLAYERS) return send(conn, { t: 'error', msg: 'Oda dolu.' });
    if (room.phase !== 'lobby') return send(conn, { t: 'error', msg: 'Oyun başlamış.' });
    this.attach(conn, room, room.addPlayer(name));
  }

  rejoin(conn, { code, token }) {
    const room = this.rooms.get(String(code || ''));
    const player = room?.players.find((p) => p.token === token);
    if (!player) return send(conn, { t: 'rejoinFailed' });
    if (player.conn && player.conn !== conn) player.conn.close?.();
    this.attach(conn, room, player);
  }

  attach(conn, room, player) {
    player.conn = conn;
    conn.room = room;
    conn.player = player;
    send(conn, { t: 'joined', code: room.code, token: player.token, you: player.id });
    room.broadcast();
  }

  leave(conn) {
    const { room, player } = conn;
    if (!room || !player) return;
    room.removePlayer(player);
    conn.room = conn.player = null;
    send(conn, { t: 'left' });
    if (room.players.every((p) => p.bot)) this.deleteRoom(room);
  }

  disconnected(conn) {
    const { room, player } = conn;
    if (!room || !player || player.conn !== conn) return;
    player.conn = null;
    if (room.phase === 'lobby' && room.players.length > 1 && player !== room.players[0]) {
      room.removePlayer(player);
    } else {
      room.broadcast();
    }
  }

  deleteRoom(room) {
    room.clearTimer();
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
  constructor(code, data, puzzles, onMatchEnd = null) {
    this.code = code;
    this.data = data;
    this.puzzles = puzzles;
    this.onMatchEnd = onMatchEnd;
    this.players = [];
    this.mode = 'classic'; // bkz. modes/index.js
    this.level = DEFAULT_LEVEL; // bilgisayar rakibin zorluğu
    this.phase = 'lobby'; // lobby | pick | countdown | guess | chain | grid | wordle | result | over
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

  addPlayer(name, bot = false) {
    const player = {
      id: this.nextId++,
      name,
      bot,
      token: crypto.randomBytes(16).toString('hex'),
      score: 0,
      ready: false,
      lastGuessAt: 0,
      lockUntil: 0,
      conn: null,
    };
    this.players.push(player);
    return player;
  }

  removePlayer(player) {
    this.players = this.players.filter((p) => p !== player);
    if (this.phase !== 'lobby') {
      this.clearTimer();
      this.phase = 'lobby';
      this.players.forEach((p) => { p.score = 0; p.ready = false; });
      this.match = {};
      this.resetRound();
    }
    this.broadcast();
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
    if (player !== this.players[0]) return this.error(player, 'Ayarları yalnızca kurucu değiştirebilir.');
    if (this.phase !== 'lobby') return;
    if (this.applySettings(msg)) this.broadcast();
  }

  start(player, msg) {
    if (this.phase !== 'lobby' && this.phase !== 'over') return;
    if (this.players.length < 2) return this.error(player, 'Rakip bekleniyor.');
    this.applySettings(msg);
    this.players.forEach((p) => { p.score = 0; });
    this.match = {}; // yeni maç: kilitler sıfırlanır
    this.round = 0;
    this.startRound();
  }

  // Maç bitince kurucu odayı bozmadan lobiye dönüp başka mod seçebilir
  backToLobby(player) {
    if (player !== this.players[0] || this.phase !== 'over') return;
    this.players.forEach((p) => { p.score = 0; p.ready = false; });
    this.match = {};
    this.resetRound();
    this.setPhase('lobby', null);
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
    const champion = this.players.find((p) => p.score >= this.target);
    if (champion && this.phase !== 'over' && !this.players.some((p) => p.bot)) {
      // Maç bitti: giriş ekranındaki "Son maçlar" listesi için kaydet (bilgisayara karşı oynananlar hariç)
      this.onMatchEnd?.({
        players: this.players.map((p) => ({ name: p.name, score: p.score })),
        mode: this.mode,
        at: Date.now(),
      });
    }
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
    const playing = this.phase !== 'lobby';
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
      host: this.players[0]?.id,
      lockUntil: me.lockUntil,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        bot: p.bot,
        score: p.score,
        online: p.bot || !!p.conn,
        ready: p.ready,
        ...(playing ? this.game.playerView?.(this, p, me) : null),
      })),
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
            ...this.game.result(this),
          }
        : null,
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

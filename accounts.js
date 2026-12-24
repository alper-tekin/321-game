// Hesaplar: kayıt, giriş, oturum, hesap silme, profil, sıralama ve maç sonuçlarının kaydı (Elo, istatistik, rozet).
// Hesapsız oynamak aynen sürer; bu modül yalnız DATABASE_URL tanımlıysa çalışır.

import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { normalize } from './public/normalize.js';
import { MODES } from './modes/index.js';
import { PAIR_WINDOW_HOURS, START_RATING, pairFactor, winnerGain } from './elo.js';
import { BADGES, badgeInfo, newBadges } from './badges.js';
import { createLimiter, createSemaphore } from './limits.js';

const scrypt = promisify(crypto.scrypt);
// scrypt için OWASP'ın eşdeğer önerilerinden biri (N=2^14, r=8, p=5): 16 MiB bellek, sunucuyu yormadan yavaş
export const PASSWORD_COST = { N: 2 ** 14, r: 8, p: 5 };
const KEY_LENGTH = 32;
const MAX_MEM = 64 * 1024 * 1024;
const SESSION_DAYS = 30;
const MODE_IDS = Object.keys(MODES);
const NAME = /^[A-Za-z0-9ÇĞİÖŞÜçğıöşü_.]{3,16}$/u;
const RESERVED = new Set(['bilgisayar', 'misafir', 'admin', 'yonetici', 'sistem', 'moderator', 'silinmishesap', 'rakip', 'oyuncu']);
const COMMON = new Set(['12345678', '123456789', '1234567890', '87654321', '12341234', '11111111', '00000000', 'password', 'password1',
  'qwertyui', 'qwerty123', 'asdfghjk', 'abcd1234', 'iloveyou', 'aaaaaaaa', 'sifre123', 'şifre123', 'football', 'futbol123',
  'galatasaray', 'fenerbahce', 'fenerbahçe', 'besiktas', 'beşiktaş', 'trabzonspor']);

export class AccountError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    Object.assign(this, extra);
  }
}

// "Çağrı", "cagri", "ÇAĞRI" aynı hesaptır; nokta ve alt çizgi benzer adları ayırmaz
export const nameKey = (name) => normalize(String(name ?? '')).replace(/\s+/g, '');

export async function hashPassword(password, cost = PASSWORD_COST) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(password).normalize('NFKC'), salt, KEY_LENGTH, { ...cost, maxmem: MAX_MEM });
  return ['scrypt', cost.N, cost.r, cost.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const [alg, N, r, p, salt, hash] = String(stored).split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64');
  const got = await scrypt(String(password).normalize('NFKC'), Buffer.from(salt, 'base64'), want.length, { N: Number(N), r: Number(r), p: Number(p), maxmem: MAX_MEM });
  return crypto.timingSafeEqual(got, want);
}

const tokenHash = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const minutes = (ms) => Math.max(1, Math.ceil(ms / 60_000));

function checkName(raw) {
  const name = String(raw ?? '').trim();
  if (!NAME.test(name)) throw new AccountError(400, 'Kullanıcı adı 3-16 karakter olmalı: harf, rakam, nokta ya da alt çizgi.');
  const key = nameKey(name);
  if (key.length < 3) throw new AccountError(400, 'Kullanıcı adında en az 3 harf ya da rakam olmalı.');
  if (RESERVED.has(key)) throw new AccountError(400, 'Bu kullanıcı adı alınamaz.');
  return { name, key };
}

function checkPassword(raw, name) {
  const password = String(raw ?? '');
  if ([...password].length < 8) throw new AccountError(400, 'Şifre en az 8 karakter olmalı.');
  if (password.length > 200) throw new AccountError(400, 'Şifre en çok 200 karakter olabilir.');
  if (COMMON.has(password.toLowerCase()) || nameKey(password) === nameKey(name)) throw new AccountError(400, 'Bu şifre kolay tahmin edilir, başka bir şifre seç.');
  return password;
}

// Saatler testte değiştirilebilsin diye dışarıdan verilebilir
export function createAccounts(db, { cost = PASSWORD_COST, clock = Date.now, limits = {} } = {}) {
  const L = { pair: 5, user: 20, ip: 50, windowMs: 15 * 60_000, register: 5, registerWindowMs: 60 * 60_000, ...limits };
  const pairLimit = createLimiter({ limit: L.pair, windowMs: L.windowMs, clock });   // aynı hesap + aynı adres
  const userLimit = createLimiter({ limit: L.user, windowMs: L.windowMs, clock });   // aynı hesaba her yerden
  const ipLimit = createLimiter({ limit: L.ip, windowMs: L.windowMs, clock });       // aynı adresten her hesaba
  const registerLimit = createLimiter({ limit: L.register, windowMs: L.registerWindowMs, clock });
  const hashing = createSemaphore(2);
  // Olmayan hesaba giriş denemesi de aynı sürede yanıtlansın (kullanıcı adları sızmasın)
  const dummy = hashPassword(crypto.randomBytes(12).toString('hex'), cost);

  async function newSession(q, userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    await q('insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)', [tokenHash(token), userId, new Date(clock() + SESSION_DAYS * 86_400_000)]);
    return token;
  }

  function guard(key, ip) {
    const wait = Math.max(pairLimit.blocked(`${key}|${ip}`), userLimit.blocked(key), ipLimit.blocked(ip));
    if (wait) throw new AccountError(429, `Çok fazla yanlış deneme. ${minutes(wait)} dakika sonra tekrar dene.`, { retryAfter: Math.ceil(wait / 1000) });
  }

  function failed(key, ip) {
    pairLimit.hit(`${key}|${ip}`);
    userLimit.hit(key);
    ipLimit.hit(ip);
  }

  async function checkPasswordOf(row, password, key, ip) {
    guard(key, ip);
    const ok = await hashing.run(async () => verifyPassword(String(password ?? '').slice(0, 1000), row?.pass_hash ?? await dummy));
    if (!row || !ok) {
      failed(key, ip);
      return false;
    }
    pairLimit.clear(`${key}|${ip}`);
    return true;
  }

  return {
    sessionDays: SESSION_DAYS,

    async register(name, password, ip = '-') {
      const wait = registerLimit.blocked(ip);
      if (wait) throw new AccountError(429, `Bu bağlantıdan çok fazla hesap açıldı. ${minutes(wait)} dakika sonra tekrar dene.`, { retryAfter: Math.ceil(wait / 1000) });
      const n = checkName(name);
      const pass = checkPassword(password, n.name);
      const hash = await hashing.run(() => hashPassword(pass, cost));
      try {
        const result = await db.tx(async (q) => {
          const [u] = await q('insert into users (username, username_key, pass_hash) values ($1, $2, $3) returning id, username', [n.name, n.key, hash]);
          return { user: { id: u.id, name: u.username }, token: await newSession(q, u.id) };
        });
        registerLimit.hit(ip);
        return result;
      } catch (err) {
        if (err.code === '23505') throw new AccountError(409, 'Bu kullanıcı adı alınmış.');
        throw err;
      }
    },

    async login(name, password, ip = '-') {
      const key = nameKey(name);
      const [row] = key ? await db.query('select id, username, pass_hash from users where username_key = $1', [key]) : [];
      if (!(await checkPasswordOf(row, password, key, ip))) throw new AccountError(401, 'Kullanıcı adı ya da şifre yanlış.');
      await db.query('delete from sessions where expires_at < now()');
      return { user: { id: row.id, name: row.username }, token: await newSession(db.query, row.id) };
    },

    async logout(token) {
      if (token) await db.query('delete from sessions where token_hash = $1', [tokenHash(token)]);
    },

    async userBySession(token) {
      if (!token || String(token).length > 200) return null;
      const [row] = await db.query('select u.id, u.username from sessions s join users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > $2', [tokenHash(token), new Date(clock())]);
      return row ? { id: row.id, name: row.username } : null;
    },

    // Hesap ve ona bağlı her şey silinir. Rakiplerin geçmişinde maç kalır, ad "Silinmiş hesap" olur.
    async deleteAccount(userId, password, ip = '-') {
      const [row] = await db.query('select id, username_key, pass_hash from users where id = $1', [userId]);
      if (!row) throw new AccountError(404, 'Hesap bulunamadı.');
      if (!(await checkPasswordOf(row, password, row.username_key, ip))) throw new AccountError(401, 'Şifre yanlış.');
      await db.tx(async (q) => {
        await q("update matches set p1_name = 'Silinmiş hesap' where p1_user = $1", [userId]);
        await q("update matches set p2_name = 'Silinmiş hesap' where p2_user = $1", [userId]);
        await q('delete from users where id = $1', [userId]);
        await q('delete from matches where p1_user is null and p2_user is null'); // artık kimsenin geçmişinde görünmeyen maçlar
      });
    },

    async ratingsOf(userId) {
      const rows = await db.query('select mode, rating from stats where user_id = $1', [userId]);
      return Object.fromEntries(rows.map((r) => [r.mode, r.rating]));
    },

    async leaderboard(mode = 'all', limit = 50) {
      if (mode !== 'all' && !MODE_IDS.includes(mode)) throw new AccountError(400, 'Böyle bir oyun yok.');
      const rows = await db.query(
        `select u.username, s.rating, s.rated, s.rated_won from stats s join users u on u.id = s.user_id
         where s.mode = $1 and s.rated > 0 order by s.rating desc, s.rated desc, u.username limit $2`, [mode, limit]);
      return rows.map((r, i) => ({ rank: i + 1, name: r.username, rating: r.rating, games: r.rated, wins: r.rated_won }));
    },

    async profile(name) {
      const [u] = await db.query('select id, username, created_at from users where username_key = $1', [nameKey(name)]);
      if (!u) return null;
      const stats = await db.query('select mode, rating, rated, rated_won, played, won, best_streak from stats where user_id = $1', [u.id]);
      const all = stats.find((s) => s.mode === 'all');
      const [{ rank } = {}] = all?.rated
        ? await db.query("select count(*)::int + 1 as rank from stats where mode = 'all' and rated > 0 and rating > $1", [all.rating])
        : [];
      const badges = await db.query('select badge, earned_at from badges where user_id = $1 order by earned_at, badge', [u.id]);
      const history = await db.query('select * from matches where p1_user = $1 or p2_user = $1 order by played_at desc, id desc limit 20', [u.id]);
      const stat = (s) => ({ rating: s?.rating ?? START_RATING, rated: s?.rated ?? 0, ratedWon: s?.rated_won ?? 0, played: s?.played ?? 0, won: s?.won ?? 0 });
      return {
        name: u.username,
        since: new Date(u.created_at).toISOString(),
        rank: rank ?? null,
        bestStreak: all?.best_streak ?? 0,
        all: stat(all),
        modes: Object.fromEntries(MODE_IDS.map((m) => [m, stat(stats.find((s) => s.mode === m))])),
        badges: badges.map((b) => ({ ...badgeInfo(b.badge), at: new Date(b.earned_at).toISOString() })).filter((b) => b.id),
        catalog: BADGES.map(({ id, name, desc }) => ({ id, name, desc })), // kazanılmamış rozetler de soluk görünsün
        history: history.map((m) => {
          const me = m.p1_user === u.id ? 1 : 2, them = 3 - me;
          return {
            mode: m.mode,
            at: new Date(m.played_at).toISOString(),
            rated: m.rated,
            reason: m.reason,
            level: m.level,
            won: m.winner === me,
            score: [m[`p${me}_score`], m[`p${them}_score`]],
            delta: m[`p${me}_delta`],
            modeDelta: m[`p${me}_mode_delta`],
            opponent: { name: m[`p${them}_name`], kind: m[`p${them}_kind`] },
          };
        }),
      };
    },

    // Biten maçın kaydı. players: [{ kind: 'account'|'guest'|'bot', userId, name, score, won, feats }] (oyundaki sırayla)
    // Dönüş: hesabı olan her oyuncu için { rated, rating, delta, modeRating, modeDelta, badges }
    async recordMatch({ mode, level = null, reason = 'normal', target = 0, players }) {
      if (!MODE_IDS.includes(mode) || players?.length !== 2) return null;
      const accounts = players.filter((p) => p.kind === 'account' && p.userId);
      if (!accounts.length) return null; // hesapsız maçlar kalıcı kayda girmez
      const [a, b] = players;
      const rated = a.kind === 'account' && b.kind === 'account' && a.userId !== b.userId && a.won !== b.won;
      const scopes = ['all', mode];

      return db.tx(async (q) => {
        const rows = new Map();
        for (const p of accounts) {
          for (const scope of scopes) {
            await q('insert into stats (user_id, mode) values ($1, $2) on conflict do nothing', [p.userId, scope]);
            const [row] = await q('select * from stats where user_id = $1 and mode = $2 for update', [p.userId, scope]);
            rows.set(`${p.userId}|${scope}`, row);
          }
        }

        const delta = new Map();
        if (rated) {
          const since = new Date(clock() - PAIR_WINDOW_HOURS * 3_600_000);
          const [{ n }] = await q(
            `select count(*)::int as n from matches where rated and played_at > $3
             and ((p1_user = $1 and p2_user = $2) or (p1_user = $2 and p2_user = $1))`, [a.userId, b.userId, since]);
          const factor = pairFactor(n);
          const [w, l] = a.won ? [a, b] : [b, a];
          for (const scope of scopes) {
            const gain = winnerGain(rows.get(`${w.userId}|${scope}`).rating, rows.get(`${l.userId}|${scope}`).rating, factor);
            delta.set(`${w.userId}|${scope}`, gain);
            delta.set(`${l.userId}|${scope}`, -gain);
          }
        }

        const d = (p, scope) => (p.kind === 'account' && rated ? delta.get(`${p.userId}|${scope}`) : null);
        await q(
          `insert into matches (mode, level, played_at, rated, reason, winner,
             p1_user, p1_name, p1_kind, p1_score, p1_delta, p1_mode_delta,
             p2_user, p2_name, p2_kind, p2_score, p2_delta, p2_mode_delta)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
          [mode, level, new Date(clock()), rated, reason, a.won ? 1 : b.won ? 2 : null,
            a.userId ?? null, a.name, a.kind, a.score, d(a, 'all'), d(a, mode),
            b.userId ?? null, b.name, b.kind, b.score, d(b, 'all'), d(b, mode)]);

        const out = {};
        for (const p of accounts) {
          const other = p === a ? b : a;
          const after = {};
          for (const scope of scopes) {
            const s = rows.get(`${p.userId}|${scope}`);
            const change = delta.get(`${p.userId}|${scope}`) ?? 0;
            const streak = p.won ? s.streak + 1 : 0;
            await q(
              `update stats set rating = rating + $3, rated = rated + $4, rated_won = rated_won + $5, played = played + 1,
                 won = won + $6, streak = $7, best_streak = greatest(best_streak, $7) where user_id = $1 and mode = $2`,
              [p.userId, scope, change, rated ? 1 : 0, rated && p.won ? 1 : 0, p.won ? 1 : 0, streak]);
            after[scope] = { rating: s.rating + change, played: s.played + 1, won: s.won + (p.won ? 1 : 0), streak };
          }
          const wonModes = await q("select count(*)::int as n from stats where user_id = $1 and mode <> 'all' and won > 0", [p.userId]);
          const have = new Set((await q('select badge from badges where user_id = $1', [p.userId])).map((r) => r.badge));
          const earned = newBadges({
            won: p.won, rated, reason, level, target, feats: p.feats ?? [],
            opponent: other.kind, theirScore: other.score,
            played: after.all.played, wins: after.all.won, streak: after.all.streak, rating: rated ? after.all.rating : 0,
            modesWon: wonModes[0].n, modeCount: MODE_IDS.length,
          }, have);
          for (const id of earned) await q('insert into badges (user_id, badge, earned_at) values ($1, $2, $3) on conflict do nothing', [p.userId, id, new Date(clock())]);
          out[p.userId] = {
            rated,
            rating: after.all.rating,
            delta: delta.get(`${p.userId}|all`) ?? 0,
            modeRating: after[mode].rating,
            modeDelta: delta.get(`${p.userId}|${mode}`) ?? 0,
            badges: earned.map(badgeInfo),
          };
        }
        return out;
      });
    },
  };
}

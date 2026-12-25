// Kalıcı veri: hesaplar, oturumlar, Elo ve istatistikler, maç geçmişi, rozetler.
//
// DATABASE_URL bir Postgres adresiyse (Neon, Supabase…) pg ile bağlanılır. Adres repoya yazılmaz, ortam değişkeninden okunur.
// "pglite:memory" ya da "pglite:./klasör" verilirse bilgisayarda çalışan PGlite kullanılır (yalnız geliştirme ve testler;
// paket devDependencies içindedir). DATABASE_URL yoksa hesaplar kapalıdır, oyun hesapsız çalışmaya devam eder.

// Her adım bir kez uygulanır; yeni değişiklik listenin sonuna eklenir, eskiler değiştirilmez
const MIGRATIONS = [
  `create table users (
     id serial primary key,
     username text not null,
     username_key text not null unique,
     pass_hash text not null,
     created_at timestamptz not null default now()
   );
   create table sessions (
     token_hash text primary key,
     user_id integer not null references users(id) on delete cascade,
     expires_at timestamptz not null
   );
   create index sessions_user_idx on sessions (user_id);
   -- mode: 'all' (genel) ya da oyun kimliği. rating ve rated*: yalnız iki hesaplı oyuncunun maçları; played/won: bütün maçlar
   create table stats (
     user_id integer not null references users(id) on delete cascade,
     mode text not null,
     rating integer not null default 1000,
     rated integer not null default 0,
     rated_won integer not null default 0,
     played integer not null default 0,
     won integer not null default 0,
     streak integer not null default 0,
     best_streak integer not null default 0,
     primary key (user_id, mode)
   );
   create index stats_board_idx on stats (mode, rating desc) where rated > 0;
   -- p1/p2_kind: 'account' | 'guest' | 'bot'. Hesap silinince adı "Silinmiş hesap" olur, bağ kopar.
   create table matches (
     id serial primary key,
     mode text not null,
     level text,
     played_at timestamptz not null default now(),
     rated boolean not null,
     reason text not null,
     winner smallint,
     p1_user integer references users(id) on delete set null,
     p1_name text not null,
     p1_kind text not null,
     p1_score integer not null,
     p1_delta integer,
     p1_mode_delta integer,
     p2_user integer references users(id) on delete set null,
     p2_name text not null,
     p2_kind text not null,
     p2_score integer not null,
     p2_delta integer,
     p2_mode_delta integer
   );
   create index matches_p1_idx on matches (p1_user, played_at desc);
   create index matches_p2_idx on matches (p2_user, played_at desc);
   create table badges (
     user_id integer not null references users(id) on delete cascade,
     badge text not null,
     earned_at timestamptz not null default now(),
     primary key (user_id, badge)
   );`,
];

export async function openDatabase(url, { log = console } = {}) {
  if (!url) return null;
  const db = url.startsWith('pglite:') ? await openPglite(url.slice('pglite:'.length)) : await openPostgres(url, log);
  try {
    await migrate(db);
  } catch (err) {
    await db.close().catch(() => {}); // yeniden denemelerde yarım kalan bağlantılar birikmesin
    throw err;
  }
  return db;
}

// query(sql, params) -> satırlar; tx(fn) fn'e aynı arayüzü verir, hata olursa geri alır
async function openPglite(dir) {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = new PGlite(dir && dir !== 'memory' ? dir : undefined);
  const wrap = (c) => async (sql, params = []) => (await c.query(sql, params)).rows;
  return {
    kind: 'pglite',
    query: wrap(pg),
    exec: (sql) => pg.exec(sql),
    tx: (fn) => pg.transaction((t) => fn(wrap(t))),
    close: () => pg.close(),
  };
}

async function openPostgres(url, log) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 4, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 15_000 });
  pool.on('error', (err) => log.error('Veritabanı bağlantı hatası:', err.message)); // boşta kopan bağlantı sunucuyu düşürmesin
  const wrap = (c) => async (sql, params = []) => (await c.query(sql, params)).rows;
  return {
    kind: 'postgres',
    query: wrap(pool),
    exec: (sql) => pool.query(sql),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const result = await fn(wrap(client));
        await client.query('commit');
        return result;
      } catch (err) {
        await client.query('rollback').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function migrate(db) {
  await db.exec('create table if not exists schema_version (version integer not null)');
  const [row] = await db.query('select max(version) as v from schema_version');
  for (let v = (row?.v ?? 0) + 1; v <= MIGRATIONS.length; v++) {
    await db.tx(async (q) => {
      for (const statement of MIGRATIONS[v - 1].split(/;\s*(?:\n|$)/).filter((s) => s.replace(/--.*$/gm, '').trim())) await q(statement);
      await q('insert into schema_version (version) values ($1)', [v]);
    });
  }
}

import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { keepConnecting } from '../connect.js';
import { openDatabase } from '../db.js';

const quiet = () => ({ lines: [], log(...a) { this.lines.push(a.join(' ')); }, error(...a) { this.lines.push(a.join(' ')); } });
const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

test('bağlantı: ilk deneme sürerken beklenir, başarılıysa servis döner', async () => {
  const get = keepConnecting(async () => 'servis', { log: quiet() });
  assert.equal(await get(), 'servis');
  assert.equal(get(), 'servis');
});

test('bağlantı: veritabanı sonradan gelirse hesaplar kendiliğinden açılır', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  let calls = 0;
  const log = quiet();
  const get = keepConnecting(async () => { if (++calls < 3) throw new Error('kapalı'); return 'servis'; }, { log });
  assert.equal(await get(), null, 'oyun hesapsız sürer, istek beklemez');
  mock.timers.tick(5_000);
  await settle();
  assert.deepEqual([calls, get()], [2, null]);
  mock.timers.tick(14_999);
  await settle();
  assert.equal(calls, 2, 'denemeler seyrekleşir');
  mock.timers.tick(1);
  await settle();
  assert.deepEqual([calls, get()], [3, 'servis']);
  mock.timers.tick(600_000);
  await settle();
  assert.equal(calls, 3, 'bağlandıktan sonra yeniden denenmez');
  assert.match(log.lines.at(-1), /hesaplar açık/);
});

test('bağlantı: ulaşılamayan Postgres hata verir', async () => {
  await assert.rejects(openDatabase('postgres://x:y@127.0.0.1:1/z', { log: quiet() }));
});

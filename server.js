// Giriş noktası: veriyi yükler, veritabanını (varsa) açar, sunucuyu başlatır. Sunucunun kendisi site.js'te.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadData } from './data.js';
import { openDatabase } from './db.js';
import { createAccounts } from './accounts.js';
import { createSite } from './site.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3210;

const data = loadData(path.join(ROOT, 'data', 'football.json'));
console.log(`Veri yüklendi: ${data.clubs.length} kulüp, ${data.players.length} oyuncu (${data.builtAt})`);

// Hesaplar yalnız DATABASE_URL tanımlıysa açılır (adres ortam değişkeninden okunur, repoya yazılmaz).
// Bağlantı arka planda kurulur: sayfa ve hesapsız oyun veritabanını beklemez.
const url = process.env.DATABASE_URL?.trim();
const accounts = url
  ? openDatabase(url)
      .then((db) => { console.log(`Veritabanı hazır (${db.kind}), hesaplar açık`); return createAccounts(db); })
      .catch((err) => { console.error('Veritabanına bağlanılamadı, hesaplar kapalı:', err.message); return null; })
  : null;
if (!url) console.log('DATABASE_URL tanımlı değil: hesaplar kapalı, oyun hesapsız çalışır');

const { server, game } = createSite({ data, accounts });
server.listen(PORT, () => {
  console.log(`3-2-1 oyunu çalışıyor: http://localhost:${PORT}`);
  game.puzzles.warm(); // sayfa, soru havuzlarının hazırlanmasını beklemesin
});

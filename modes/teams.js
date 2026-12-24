// İlk 11 kadroları: gerçek maçların ilk 11'leri. Kaynak İngilizce Vikipedi'deki final ve turnuva sayfaları;
// futbolcular data/football.json'daki kayıtlarla eşleştirilir. Yenilemek için: node scripts/build-lineups.mjs
import fs from 'node:fs';

export const teams = JSON.parse(fs.readFileSync(new URL('../data/lineups.json', import.meta.url), 'utf8'));

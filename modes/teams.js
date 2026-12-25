// İlk 11 kadroları: gerçek maçların ilk 11'leri. Kaynak İngilizce Vikipedi'deki final ve turnuva sayfaları;
// futbolcular data/football.json'daki kayıtlarla eşleştirilir. Yenilemek için: node scripts/build-lineups.mjs
import fs from 'node:fs';

const all = JSON.parse(fs.readFileSync(new URL('../data/lineups.json', import.meta.url), 'utf8'));

// Oyunda yalnız yakın dönemin büyük maçları sorulur: kulüplerde Avrupa kupası finalleri, millilerde Dünya Kupası'nın
// son 16'dan, Avrupa Şampiyonası'nın çeyrek finalden sonrası. Türkiye'nin eleme turu maçları da girer.
// Dosyadaki eski maçlar ve grup maçları durur ama sorulmaz.
export const SINCE = '2010';
const CLUB = /^(Şampiyonlar Ligi|Avrupa Ligi) finali$/;
const STAGES = [/^(Dünya Kupası|Avrupa Şampiyonası) finali$/, /yarı finali$|üçüncülük maçı$/, /çeyrek finali$/, /^Dünya Kupası son 16 turu$/];
const WEIGHT = [5, 2.5, 1, 0.5];
const stage = (t) => STAGES.findIndex((r) => r.test(t.game));
const big = (t) => t.date >= SINCE && (CLUB.test(t.game) || stage(t) >= 0 || (t.team === 'Türkiye' && /son 16 turu$/.test(t.game)));

export const teams = all.filter(big);

// Hangi kümeden çıkacağı SHARE ile, küme içinde hangisinin çıkacağı weight ile belirlenir: finaller en sık gelir.
export const SHARE = { club: 0.45, nation: 0.55 };

export function groups(list) {
  const out = { club: [], nation: [] };
  for (const t of list) {
    if (CLUB.test(t.game)) out.club.push({ team: t, weight: /^Şampiyon/.test(t.game) ? 2 : 1 });
    else out.nation.push({ team: t, weight: t.team === 'Türkiye' ? 1 : WEIGHT[stage(t)] });
  }
  return out;
}

const grouped = groups(teams);

// Bir kadro çeker; skip'teki kadrolar çıkmaz, biten kümenin payı öbürlerine kalır
export function drawTeam(skip = () => false, random = Math.random) {
  const pools = Object.entries(grouped).map(([k, list]) => ({ weight: SHARE[k], list: list.filter((x) => !skip(x.team)) })).filter((p) => p.list.length);
  const pick = (list) => {
    let r = random() * list.reduce((n, x) => n + x.weight, 0);
    return list.find((x) => (r -= x.weight) < 0) ?? list.at(-1);
  };
  return pools.length ? pick(pick(pools).list).team : null;
}

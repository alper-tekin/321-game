// İlk 11 kadroları: gerçek maçların ilk 11'leri. Kaynak İngilizce Vikipedi'deki final ve turnuva sayfaları;
// futbolcular data/football.json'daki kayıtlarla eşleştirilir. Yenilemek için: node scripts/build-lineups.mjs
import fs from 'node:fs';

export const teams = JSON.parse(fs.readFileSync(new URL('../data/lineups.json', import.meta.url), 'utf8'));

// Kadrolar üç kümeye ayrılır; hangi kümeden çıkacağı SHARE ile, küme içinde hangisinin çıkacağı weight ile belirlenir.
// Yoksa sayıca çok olan grup maçları finalleri boğar.
//   kulüp: Avrupa kupası finalleri · milli: Türkiye, final / yarı final / çeyrek final ve her ülkenin en ileri gittiği maç · diğer
export const SHARE = { club: 0.45, nation: 0.47, other: 0.08 };

const STAGES = [/^(Dünya Kupası|Avrupa Şampiyonası) finali$/, /yarı finali$|üçüncülük maçı$/, /çeyrek finali$/, /son 16 turu$/, /Grubu$/];
const CLUB = /^(Şampiyonlar Ligi|Şampiyon Kulüpler Kupası|UEFA Kupası|Avrupa Ligi) finali$|^UEFA Süper Kupası$/;
const fame = (t) => t.players.reduce((n, p) => n + p.pop, 0);

export function groups(all) {
  const out = { club: [], nation: [], other: [] };
  const stage = (t) => STAGES.findIndex((r) => r.test(t.game));
  const best = new Map(); // ülkenin en ileri gittiği maç, eşitse en tanınan kadrosu
  for (const t of all) {
    if (CLUB.test(t.game)) continue;
    const b = best.get(t.team);
    if (!b || stage(t) < stage(b) || (stage(t) === stage(b) && fame(t) > fame(b))) best.set(t.team, t);
  }
  for (const t of all) {
    if (CLUB.test(t.game)) out.club.push({ team: t, weight: /^Şampiyon/.test(t.game) || t.team === 'Galatasaray' ? 2 : 1 });
    else if (t.team === 'Türkiye' || stage(t) <= 2 || best.get(t.team) === t) out.nation.push({ team: t, weight: [5, 2.5, 1][stage(t)] ?? 1 });
    else out.other.push({ team: t, weight: 1 });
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

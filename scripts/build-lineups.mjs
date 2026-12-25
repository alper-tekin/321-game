// İngilizce Vikipedi'deki final ve turnuva sayfalarından gerçek maçların ilk 11'lerini çıkarıp data/lineups.json'a yazar.
// Futbolcular data/football.json'daki kayıtlarla Wikidata kimliğinden eşleştirilir; on biri de eşleşmeyen kadro alınmaz.
// Kullanım: node scripts/build-lineups.mjs   (ilk çalıştırma birkaç dakika sürer, sayfalar scripts/.cache/lineups altında saklanır)

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveClassics } from './classics.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'scripts', '.cache', 'lineups');
const OUT = path.join(ROOT, 'data', 'lineups.json');
const API = 'https://en.wikipedia.org/w/api.php';
const UA = 'football-lineup-builder/1.0 (Node.js fetch)';

// Kadrosu tanınan futbolculardan oluşmayan maçlar oyunda çok zor kalır
const KNOWN_POP = 40;  // bu popülerliğin üstü "tanınan futbolcu" sayılır
const MIN_KNOWN = 6;   // on birden en az bu kadarı tanınmalı (Türk takımlarında aranmaz)
// Büyük maçların kadrosu daha az tanınsa da alınır (2004 Porto, 1997 Dortmund, 1998 Hırvatistan…)
export function minKnown(stage) {
  if (/^(Şampiyonlar Ligi|Dünya Kupası|Avrupa Şampiyonası) finali$/.test(stage)) return 0;
  return /yarı finali$|^(UEFA Kupası|Avrupa Ligi) finali$|Süper Kupası$/.test(stage) ? 3 : MIN_KNOWN;
}
const TURKISH = new Set(['Türkiye', 'Galatasaray', 'Fenerbahçe', 'Beşiktaş', 'Trabzonspor']);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Sayfa listesi ----------

function titles() {
  const list = [];
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  for (const y of range(1993, 2025)) list.push(`${y} UEFA Champions League final`);
  for (const y of range(1998, 2009)) list.push(`${y} UEFA Cup final`);
  for (const y of range(2010, 2025)) list.push(`${y} UEFA Europa League final`);
  list.push('2000 UEFA Super Cup');
  for (const y of [1998, 2002, 2006, 2010, 2014, 2018, 2022]) {
    for (const g of 'ABCDEFGH') list.push(`${y} FIFA World Cup Group ${g}`);
    list.push(`${y} FIFA World Cup knockout stage`, `${y} FIFA World Cup final`);
  }
  for (const y of [2000, 2004, 2008, 2012, 2016, 2020, 2024]) {
    for (const g of (y >= 2016 ? 'ABCDEF' : 'ABCD')) list.push(`UEFA Euro ${y} Group ${g}`);
    list.push(`UEFA Euro ${y} knockout stage`, `UEFA Euro ${y} final`);
  }
  return list;
}

// ---------- Vikipedi API (önbellekli) ----------

async function api(params) {
  const url = new URL(API);
  for (const [k, v] of Object.entries({ format: 'json', formatversion: '2', maxlag: '5', ...params })) url.searchParams.set(k, v);
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } }).catch(() => null);
    if (res?.ok) {
      const json = await res.json();
      if (json.error?.code === 'maxlag' && attempt < 8) { await sleep(5000); continue; }
      if (json.error) throw new Error(`Vikipedi: ${json.error.info}`);
      await sleep(1200); // nazik ol: istekler arasında ara
      return json;
    }
    if (attempt >= 10) throw new Error(`Vikipedi isteği başarısız (${res?.status ?? 'ağ'}): ${url}`);
    // 429: Vikipedi'nin istediği kadar (Retry-After), yoksa giderek uzayan süre bekle
    const after = Number(res?.headers.get('retry-after'));
    await sleep(Math.min(60_000, after > 0 ? after * 1000 : 3000 * 2 ** (attempt - 1)));
  }
}

async function cached(key, fn) {
  const file = path.join(CACHE, crypto.createHash('sha1').update(key).digest('hex').slice(0, 16) + '.json');
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch {}
  const value = await fn();
  await fs.mkdir(CACHE, { recursive: true });
  await fs.writeFile(file, JSON.stringify(value));
  return value;
}

async function wikitexts(list) {
  const out = [];
  for (let i = 0; i < list.length; i += 20) {
    const part = list.slice(i, i + 20);
    const json = await cached('wt:' + part.join('|'), () => api({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: part.join('|') }));
    for (const p of json.query.pages) if (!p.missing && p.revisions) out.push({ title: p.title, text: p.revisions[0].slots.main.content });
    process.stdout.write(`\r  sayfalar: ${out.length}`);
  }
  console.log();
  return out;
}

// Sayfa adı -> Wikidata kimliği (yönlendirmeler izlenir)
async function wikidataIds(list) {
  const ids = new Map();
  const uniq = [...new Set(list)];
  for (let i = 0; i < uniq.length; i += 50) {
    const part = uniq.slice(i, i + 50);
    const json = await cached('pp:' + part.join('|'), () => api({ action: 'query', prop: 'pageprops', ppprop: 'wikibase_item', redirects: '1', titles: part.join('|') }));
    const q = json.query;
    const final = new Map(part.map((t) => [t, t]));
    for (const n of q.normalized ?? []) for (const [k, v] of final) if (v === n.from) final.set(k, n.to);
    for (const r of q.redirects ?? []) for (const [k, v] of final) if (v === r.from) final.set(k, r.to);
    const byTitle = new Map(q.pages.map((p) => [p.title, p.pageprops?.wikibase_item]));
    for (const [k, v] of final) if (byTitle.get(v)) ids.set(k, byTitle.get(v));
    process.stdout.write(`\r  futbolcu sayfaları: ${Math.min(i + 50, uniq.length)}/${uniq.length}`);
  }
  console.log();
  return ids;
}

// ---------- Vikimetin ayrıştırma ----------

// {{...}} şablonunun kapanışını bulur (iç içe şablon ve bağlantılar dahil)
function closeOf(text, start) {
  let depth = 0;
  for (let i = start; i < text.length - 1; i++) {
    const two = text.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; i++; }
    else if (two === '}}' || two === ']]') { depth--; i++; if (depth === 0) return i + 1; }
  }
  return text.length;
}

// Şablon parametreleri: |ad = değer (iç içe yapıların içindeki | ayırıcı sayılmaz)
function params(template) {
  const inner = template.slice(2, -2);
  const parts = [];
  let depth = 0, cur = '';
  for (let i = 0; i < inner.length; i++) {
    const two = inner.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if (two === '}}' || two === ']]') { depth--; cur += two; i++; continue; }
    if (inner[i] === '|' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += inner[i];
  }
  parts.push(cur);
  const named = {}, positional = [];
  for (const p of parts.slice(1)) {
    const m = /^\s*([\w ]+?)\s*=([\s\S]*)$/.exec(p);
    if (m) named[m[1].toLowerCase()] = m[2].trim();
    else positional.push(p.trim());
  }
  return { named, positional };
}

const POSITIONS = new Set(['GK', 'SW', 'RB', 'CB', 'LB', 'RWB', 'LWB', 'DM', 'CM', 'RM', 'LM', 'AM', 'RW', 'LW', 'RF', 'LF', 'SS', 'CF', 'DF', 'MF', 'FW']);
// Bazı sayfalar orta şeridi sağ/sol diye ayırır; sahada sıraları korunarak ortak mevkiye çevrilir
const POSITION_ALIAS = { RCB: 'CB', LCB: 'CB', RCM: 'CM', LCM: 'CM', RDM: 'DM', LDM: 'DM', RAM: 'AM', LAM: 'AM', RCF: 'CF', LCF: 'CF', ST: 'CF' };
const ROW = /^\|\s*([A-Z]{2,3})\s*\|\|\s*'{0,3}\s*(\d{1,2})\s*'{0,3}\s*\|\|(.*)$/;

// Kadro satırındaki futbolcu: [[Hedef|Yazı]] ya da {{sortname|Ad|Soyad|Hedef}}
export function playerRef(cell) {
  const s = cell.replace(/\{\{\s*flag(icon|deco|country)[^}]*\}\}/gi, '');
  const link = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/.exec(s);
  const sort = /\{\{\s*sortname\s*\|([^}]*)\}\}/i.exec(s);
  if (sort && (!link || sort.index < link.index)) {
    const { named, positional } = params(`{{x|${sort[1]}}}`);
    const [first = '', last = '', target] = positional;
    const text = `${first} ${last}`.trim();
    if (named.nolink) return null;
    return { target: target || (named.dab ? `${text} (${named.dab})` : text), text };
  }
  if (!link) return null;
  return { target: link[1].trim(), text: (link[2] ?? link[1]).replace(/\s*\(.*?\)\s*$/, '').trim() };
}

// Kulüp bağlantıyla yazılır; milli takım şablonla: {{fb-rt|GER}}, {{fb|PAR|1990}}, {{#invoke:flagg|main|unpre|avar=fb|QAT}}
export function parseTeam(value = '') {
  const link = /\[\[([^\]|#]+)(?:\|([^\]]+))?\]\]/.exec(value);
  if (link && !/national (football|soccer|under)/i.test(link[1])) return { kind: 'club', text: (link[2] ?? link[1]).trim() };
  const code = [...value.matchAll(/\|\s*([A-Z]{3})\s*(?=\||\}\})/g)].at(-1);
  return code ? { kind: 'nation', code: code[1] } : null;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
function parseDate(value = '') {
  const t = /\{\{\s*start date\s*\|\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})/i.exec(value);
  if (t) return `${t[1]}-${t[2].padStart(2, '0')}-${t[3].padStart(2, '0')}`;
  const d = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/.exec(value);
  if (d && MONTHS.includes(d[2].toLowerCase())) return `${d[3]}-${String(MONTHS.indexOf(d[2].toLowerCase()) + 1).padStart(2, '0')}-${d[1].padStart(2, '0')}`;
  return null;
}

function parseScore(value = '') {
  const all = [...value.replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '').matchAll(/(\d+)\s*[–-]\s*(\d+)/g)];
  return all.length ? [Number(all.at(-1)[1]), Number(all.at(-1)[2])] : null;
}

// Sayfa ve bölüm başlığından Türkçe maç adı
function stageOf(title, heading) {
  let m;
  if ((m = /^\d{4} UEFA Champions League final$/.exec(title))) return 'Şampiyonlar Ligi finali';
  if ((m = /^\d{4} UEFA Cup final$/.exec(title))) return 'UEFA Kupası finali';
  if ((m = /^\d{4} UEFA Europa League final$/.exec(title))) return 'Avrupa Ligi finali';
  if ((m = /^\d{4} UEFA Super Cup$/.exec(title))) return 'UEFA Süper Kupası';
  const cup = /FIFA World Cup/.test(title) ? 'Dünya Kupası' : /UEFA Euro/.test(title) ? 'Avrupa Şampiyonası' : null;
  if (!cup) return null;
  if ((m = /Group ([A-H])$/.exec(title))) return `${cup} ${m[1]} Grubu`;
  if (/final$/.test(title)) return `${cup} finali`;
  const h = heading.toLowerCase();
  if (h.includes('round of 16')) return `${cup} son 16 turu`;
  if (h.includes('quarter')) return `${cup} çeyrek finali`;
  if (h.includes('semi')) return `${cup} yarı finali`;
  if (h.includes('third')) return `${cup} üçüncülük maçı`;
  if (/^final\b/.test(h)) return `${cup} finali`;
  return null;
}

// Bir sayfadaki bütün maçlar: maç kutusu, ardından iki forma ve iki kadro tablosu
export function parsePage({ title, text }) {
  const headings = [...text.matchAll(/^(={2,4})\s*(.+?)\s*\1\s*$/gm)].map((h) => ({ at: h.index, text: h[2] }));
  // Maç kutusu iki biçimde yazılır: {{Football box|…}} ya da {{#invoke:Football box|main|…}}
  const starts = [...text.matchAll(/\{\{\s*(?:#invoke:\s*)?football ?box(?: collapsible)?\s*\n?\s*\|/gi)].map((m) => m.index);
  const matches = [];
  starts.forEach((start, k) => {
    const chunk = text.slice(start, starts[k + 1] ?? text.length);
    const boxEnd = closeOf(chunk, 0);
    const box = params(chunk.slice(0, boxEnd)).named;
    // Eleme sayfalarında maçın hemen üstündeki başlık maçın adıdır ("Switzerland vs Poland"); tur adı daha yukarıdadır
    const above = headings.filter((h) => h.at < start).reverse();
    const heading = above.find((h) => /round of 16|quarter|semi|third|^final\b/i.test(h.text))?.text ?? '';
    const stage = stageOf(title, heading);
    const teams = [parseTeam(box.team1), parseTeam(box.team2)];
    const date = parseDate(box.date);
    if (!stage || !date || teams.some((t) => !t)) return;

    const rest = chunk.slice(boxEnd);
    const kits = [...rest.matchAll(/\{\{\s*football kit/gi)].slice(0, 2).map((m) => params(rest.slice(m.index, closeOf(rest, m.index))).named);

    // Kadro tabloları: yedekler satırına kadar olanlar ilk 11; tablo kapanınca sıradaki takım başlar
    const lineups = [[], []];
    let t = 0, open = true;
    for (const line of rest.split('\n')) {
      if (t > 1) break;
      // Kadro satırının dipnotunda da "substitution" geçebilir (2022 finali)
      if (!/^\|\s*(\{\{abbr\||[A-Z]{2,3}\s*\|\|)/.test(line) && /substitut|^\|\s*colspan.*manager/i.test(line)) { open = false; continue; }
      if (/^\|\}/.test(line)) { if (lineups[t].length) { t++; open = true; } continue; }
      const row = ROW.exec(line.replace(/\{\{abbr\|([A-Z]{2,3})\|[^}]*\}\}/, '$1')); // kimi sayfada {{abbr|RB|Right-back}}
      const pos = row && (POSITION_ALIAS[row[1]] ?? row[1]);
      if (!row || !open || !POSITIONS.has(pos)) continue;
      const ref = playerRef(row[3]);
      if (ref) lineups[t].push({ pos, no: Number(row[2]), ...ref });
    }
    if (lineups.some((l) => l.length !== 11)) return;
    matches.push({ title, stage, date, teams, score: parseScore(box.score), kits, lineups });
  });
  return matches;
}

// ---------- Takım adları ve formalar ----------

const NATIONS = {
  ALB: 'Arnavutluk', ALG: 'Cezayir', ANG: 'Angola', ARG: 'Arjantin', AUS: 'Avustralya', AUT: 'Avusturya', BEL: 'Belçika',
  BIH: 'Bosna-Hersek', BRA: 'Brezilya', BUL: 'Bulgaristan', CAN: 'Kanada', CHI: 'Şili', CHN: 'Çin', CIV: 'Fildişi Sahili',
  CMR: 'Kamerun', COL: 'Kolombiya', CRC: 'Kosta Rika', CRO: 'Hırvatistan', CZE: 'Çekya', DEN: 'Danimarka', ECU: 'Ekvador',
  EGY: 'Mısır', ENG: 'İngiltere', ESP: 'İspanya', FIN: 'Finlandiya', FRA: 'Fransa', FRY: 'Yugoslavya', GEO: 'Gürcistan',
  GER: 'Almanya', GHA: 'Gana', GRE: 'Yunanistan', HON: 'Honduras', HUN: 'Macaristan', IRL: 'İrlanda', IRN: 'İran',
  ISL: 'İzlanda', ITA: 'İtalya', JAM: 'Jamaika', JPN: 'Japonya', KOR: 'Güney Kore', KSA: 'Suudi Arabistan', LVA: 'Letonya',
  MAR: 'Fas', MEX: 'Meksika', MKD: 'Kuzey Makedonya', NED: 'Hollanda', NGA: 'Nijerya', NIR: 'Kuzey İrlanda', NOR: 'Norveç',
  NZL: 'Yeni Zelanda', PAN: 'Panama', PAR: 'Paraguay', PER: 'Peru', POL: 'Polonya', POR: 'Portekiz', PRK: 'Kuzey Kore',
  QAT: 'Katar', ROU: 'Romanya', RSA: 'Güney Afrika', RUS: 'Rusya', SCG: 'Sırbistan-Karadağ', SCO: 'İskoçya', SEN: 'Senegal',
  SRB: 'Sırbistan', SUI: 'İsviçre', SVK: 'Slovakya', SVN: 'Slovenya', SWE: 'İsveç', TOG: 'Togo', TRI: 'Trinidad ve Tobago',
  TUN: 'Tunus', TUR: 'Türkiye', UKR: 'Ukrayna', URU: 'Uruguay', USA: 'ABD', WAL: 'Galler', UAE: 'BAE', SAU: 'Suudi Arabistan',
};
// İngilizce kısa kulüp adı Türkçede farklı yazılıyorsa
const CLUBS = {
  'Bayern Munich': 'Bayern Münih', 'Inter Milan': 'Inter', Internazionale: 'Inter', Marseille: 'Marsilya',
  'Red Star Belgrade': 'Kızılyıldız', 'Dynamo Kyiv': 'Dinamo Kiev', 'Shakhtar Donetsk': 'Şahtar Donetsk',
  'CSKA Moscow': 'CSKA Moskova', 'Zenit Saint Petersburg': 'Zenit', 'Sporting CP': 'Sporting', 'Paris Saint-Germain': 'PSG',
  'Manchester United': 'Manchester United', 'Atlético Madrid': 'Atlético Madrid', Dnipro: 'Dnipro',
};
// Takımların bilinen forma renkleri. Sayfadaki gövde rengi güvenilmez: desenli formalarda çoğu kez beyaz yazar,
// gerçek renk ayrı bir resimdedir. [renk] düz, [renk, renk, tür]: half yarım yarım, stripe çubuklu, band ortası şeritli.
const WHITE = '#f4f4f4', BLACK = '#141414';
const KITS = {
  Fransa: ['#1f3a93'], Almanya: [WHITE], İngiltere: [WHITE], İspanya: ['#c8102e'], İtalya: ['#1f5fbf'], Hollanda: ['#ff6a13'],
  Portekiz: ['#a6192e'], Brezilya: ['#ffdc02'], Hırvatistan: ['#e0202b', WHITE, 'stripe'], Arjantin: ['#75aadb', WHITE, 'stripe'],
  İsviçre: ['#d52b1e'], Belçika: ['#d4121a'], Türkiye: ['#e30a17'], Japonya: ['#1b2f7f'], İsveç: ['#ffcd00'], Danimarka: ['#c8102e'],
  Rusya: ['#b5121b'], Yunanistan: ['#0d5eaf'], Uruguay: ['#6cabdd'], Çekya: ['#c8102e'], Polonya: [WHITE], Slovakya: ['#0b4ea2'],
  Meksika: ['#006847'], Kolombiya: ['#fcd116'], Sırbistan: ['#c6363c'], Şili: ['#d52b1e'], İzlanda: ['#02529c'], Fas: ['#c1272d'],
  Kamerun: ['#007a5e'], 'Fildişi Sahili': ['#ff8200'], Galler: ['#c8102e'], Avusturya: ['#d3202b'], Avustralya: ['#ffcd00'],
  Ukrayna: ['#ffd500'], Nijerya: ['#008751'], İrlanda: ['#169b62'], 'Bosna-Hersek': ['#002f6c'], Gana: [WHITE], Senegal: [WHITE], ABD: [WHITE],
  'Real Madrid': [WHITE], 'Manchester United': ['#da291c'], Liverpool: ['#c8102e'], Milan: ['#c8102e', BLACK, 'stripe'], Sevilla: [WHITE],
  Barcelona: ['#a50044', '#004d98', 'stripe'], Juventus: [BLACK, WHITE, 'stripe'], Inter: ['#0068a8', BLACK, 'stripe'],
  'Bayern Münih': ['#dc052d'], Chelsea: ['#034694'], 'Atlético Madrid': ['#cb3524', WHITE, 'stripe'], Ajax: [WHITE, '#d2122e', 'band'],
  Arsenal: ['#ef0107'], 'Borussia Dortmund': ['#fde100'], Marsilya: [WHITE], Galatasaray: ['#f6b221', '#a4123f', 'half'],
  Fenerbahçe: ['#ffed00', '#00296b', 'stripe'], Beşiktaş: [BLACK, WHITE, 'stripe'], Trabzonspor: ['#7a1f3d', '#3aa0dc', 'stripe'],
  Benfica: ['#e30613'], PSG: ['#0b1f4b', '#da291c', 'band'], 'Manchester City': ['#6cabdd'], Parma: ['#ffd400', '#1b3f94', 'half'],
  Valencia: [WHITE], 'CSKA Moskova': ['#c8102e', '#1b3f94', 'half'], Zenit: ['#0090d0'], 'Şahtar Donetsk': ['#ff6600'],
  'Werder Bremen': ['#1d9053'], Porto: ['#00428c', WHITE, 'stripe'], 'Athletic Bilbao': ['#ee2523', WHITE, 'stripe'],
  'Tottenham Hotspur': [WHITE], Villarreal: ['#ffe667'], Roma: ['#8e1f2f'], Atalanta: ['#1e71b8', BLACK, 'stripe'], 'Bayer Leverkusen': ['#e32221'],
  'Batı Almanya': [WHITE], 'Sovyetler Birliği': ['#c8102e'], Kızılyıldız: ['#d4121a', WHITE, 'stripe'], Sampdoria: ['#1b5cab', WHITE, 'band'],
  'Aston Villa': ['#670e36', '#95bfe5', 'half'], Lazio: ['#87d8f7'], Celtic: ['#018749', WHITE, 'stripe'], Monaco: ['#e2001a', WHITE, 'half'],
};

const teamName = (t) => (t.kind === 'nation' ? NATIONS[t.code] ?? null : CLUBS[t.text] ?? t.text);

// Tabloda olmayan takımda sayfadaki gövde rengi; o da yazmıyorsa koyu gri
export function kitOf(name, kit = {}) {
  const [a, b = a, kind = 'plain'] = KITS[name] ?? [/^[0-9a-f]{6}$/i.test(kit.body ?? '') ? `#${kit.body.toLowerCase()}` : '#3a4a63'];
  return [a, b, kind];
}

// ---------- Ana akış ----------

// Kadrodaki bir futbolcunun dosyaya yazılan hali
function entry(rec, { pos, no, text }) {
  const aka = [...new Set([text, ...(rec.aliases ?? [])])].filter((a) => a !== rec.name && a.length >= 3 && a.length <= 30).slice(0, 4);
  return { pos, no, name: rec.name, short: text, pop: rec.pop, aka };
}

async function main() {
  const football = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'football.json'), 'utf8'));
  const byId = new Map(football.players.map((p) => [p.id, p]));

  console.log('Vikipedi sayfaları alınıyor…');
  const pages = await wikitexts(titles());
  const matches = pages.flatMap(parsePage);
  console.log(`  ${matches.length} maçta iki takımın da ilk 11'i okundu`);

  const ids = await wikidataIds(matches.flatMap((m) => m.lineups.flat().map((p) => p.target)));

  const seen = new Set();
  const lineups = [];
  const skipped = { unknownTeam: 0, noFormation: 0, unmatched: 0, obscure: 0, duplicate: 0 };
  for (const m of matches) {
    const names = m.teams.map(teamName);
    if (names.some((n) => !n)) { skipped.unknownTeam += 2; continue; }
    const key = `${m.date}|${[...names].sort().join('|')}`;
    if (seen.has(key)) { skipped.duplicate += 2; continue; }
    seen.add(key);
    m.lineups.forEach((list, side) => {
      if (list.some((p) => ['DF', 'MF', 'FW'].includes(p.pos))) { skipped.noFormation++; return; } // dizilişi yazılmamış, sahaya yerleşmez
      const players = list.map((p) => {
        const rec = byId.get(ids.get(p.target));
        return rec ? entry(rec, p) : null;
      });
      if (players.some((p) => !p)) { skipped.unmatched++; return; }
      const team = names[side], opponent = names[1 - side];
      const known = players.filter((p) => p.pop >= KNOWN_POP).length;
      if (known < minKnown(m.stage) && !TURKISH.has(team)) { skipped.obscure++; return; }
      const score = m.score && (side === 0 ? m.score : [m.score[1], m.score[0]]);
      lineups.push({ team, opponent, game: m.stage, date: m.date, score: score ? score.join('–') : null, kit: kitOf(team, m.kits[side]), players });
    });
  }
  // Taranan sayfaların dışındaki efsane maçlar
  const { out: classics, problems } = resolveClassics(football);
  if (problems.length) throw new Error(`scripts/classics.mjs: bulunamayan futbolcular\n  ${problems.join('\n  ')}`);
  for (const { team, opponent, game, date, score, players } of classics) {
    if (lineups.some((l) => l.team === team && l.date === date)) continue;
    lineups.push({ team, opponent, game, date, score, kit: kitOf(team), players: players.map(({ pos, no, short, rec }) => entry(rec, { pos, no, text: short })) });
  }
  lineups.sort((a, b) => a.date.localeCompare(b.date) || a.team.localeCompare(b.team, 'tr'));
  await fs.writeFile(OUT, '[\n' + lineups.map((l) => JSON.stringify(l)).join(',\n') + '\n]\n');
  console.log(`${lineups.length} kadro yazıldı: ${path.relative(ROOT, OUT)}`);
  console.log('  alınmayanlar:', JSON.stringify(skipped));
}

// Testler ayrıştırıcıyı içe aktarır; ağa yalnız betik doğrudan çalıştırılınca çıkılır
if (import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((err) => { console.error(err); process.exit(1); });

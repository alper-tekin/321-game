// Oyunun bütün çizimleri: kulüp formaları, bayraklar, oyun resimleri, İlk 11'in çimi.
// Hepsi aynı kalın koyu çizgi ve düz renkle çizilir. Aynı girdi hep aynı metni verir: değişmeyen parça yeniden çizilmez.

import { esc } from './ui.js';

const K = '#111111'; // çizgi
export const SHIRT = 'M22 7 8 14 2 30l11 5 4-6v29h30V29l4 6 11-5-6-16-14-7q-10 9-20 0z';
const BOX = 'viewBox="0 3 64 58" aria-hidden="true"';

// parts: [renk, x, genişlik] dikey parçalar ya da hazır çizim. Kırpma yolu (#shirt-clip) index.html'dedir.
export const shirt = (color, parts = [], text = '', ink = '#fff') => {
  const inner = typeof parts === 'string' ? parts : parts.map(([c, x, w]) => `<rect x="${x}" width="${w}" height="64" fill="${c}"/>`).join('');
  return `<path d="${SHIRT}" fill="${color}"/>${inner && `<g clip-path="url(#shirt-clip)">${inner}</g>`}<path d="${SHIRT}" fill="none" stroke="${K}" stroke-width="3.4" stroke-linejoin="round"/>${text && `<text x="32" y="47" text-anchor="middle" font-size="25"${ink === K ? ' class="koyu"' : ''} fill="${ink}">${esc(text)}</text>`}`;
};

// Kulüp ve milli takım formaları: [ana renk, ikinci renk, desen, (kenar rengi)]
const row = (c, y, h) => `<rect y="${y}" width="64" height="${h}" fill="${c}"/>`;
const PATTERNS = {
  half: (a, b) => [[b, 32, 32]],
  stripe: (a, b) => [[b, 17, 6], [b, 29, 6], [b, 41, 6]],
  thin: (a, b) => [[b, 13.5, 6], [b, 24, 5.5], [b, 34.5, 5.5], [b, 45, 5.5]],
  wide: (a, b) => [[b, 0, 9], [b, 18, 7], [b, 32, 7], [b, 46, 7]],
  band: (a, b, edge) => (edge ? [[edge, 24, 16], [b, 27, 10]] : [[b, 23, 18]]),
  hoop: (a, b) => [12, 26, 40, 54].map((y) => row(b, y, 7)).join(''),
  chest: (a, b) => row(b, 26, 11),
  sash: (a, b) => `<path d="M14 4 52 60" stroke="${b}" stroke-width="10"/>`,
  diag: (a, b) => `<path d="M0 64 64 0v64z" fill="${b}"/>`,
};
const UNKNOWN = ['#8d9095', '#8d9095', 'plain']; // rengi bilinmeyen kulüp
const isLight = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 165; };
export function kitShirt(kit, text = '', ink) {
  const [a, b, kind, edge] = kit ?? UNKNOWN;
  if (text && !ink && (kind === 'plain' || kind === 'sleeve') && isLight(a)) ink = K; // açık renk formada koyu numara
  if (kind === 'sleeve') return shirt(b, [[a, 17, 30]], text, ink); // kollar ikinci renk
  const collar = kind === 'plain' && a !== b ? `<path d="M22 7q10 9 20 0" fill="none" stroke="${b}" stroke-width="3"/>` : '';
  return shirt(a, PATTERNS[kind]?.(a, b, edge) ?? '', text, ink) + collar;
}
export const clubShirt = (club) => `<svg ${BOX}>${kitShirt(club?.kit)}</svg>`;
export const plainShirt = (color, text = '', ink) => `<svg ${BOX}>${shirt(color, [], text, ink)}</svg>`;
// Oyuncunun forması: ben mavi, rakip kırmızı, üstünde adının ilk harfi
export const ME = '#2b86ff', RIVAL = '#e0443a';
export const nameShirt = (name, mine) => plainShirt(mine ? ME : RIVAL, ([...name][0] ?? '?').toLocaleUpperCase('tr'));
export const emptyShirt = (text = '') => `<svg class="bosforma" ${BOX}><path d="${SHIRT}"/>${text ? `<text x="32" y="43" text-anchor="middle" font-size="27" fill="currentColor">${text}</text>` : ''}</svg>`;

// Bayraklar sade çizilir: şerit ya da haç, gerekirse tek işaret. Listede olmayan ülke beyaz bayrakta baş harfleriyle görünür.
const star = (x, y, r, c) => `<path d="${Array.from({ length: 10 }, (_, i) => { const q = i % 2 ? r * 0.4 : r, a = (i * Math.PI) / 5; return `${i ? 'L' : 'M'}${(x + q * Math.sin(a)).toFixed(1)} ${(y - q * Math.cos(a)).toFixed(1)}`; }).join('')}z" fill="${c}"/>`;
const disc = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const line = (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
const area = (d, c) => `<path d="${d}" fill="${c}"/>`;
const nordic = (bg, cross, inner) => [bg, line('M0 21h60M21 0v42', cross, inner ? 11 : 7) + (inner ? line('M0 21h60M21 0v42', inner, 5) : '')];
const moon = (x, y, r, c, bg) => disc(x, y, r, c) + disc(x + r * 0.3, y, r * 0.8, bg);
const UK = line('M0 0 60 42M60 0 0 42', '#fff', 9) + line('M0 0 60 42M60 0 0 42', '#c8102e', 3.5) + line('M30 0v42M0 21h60', '#fff', 14) + line('M30 0v42M0 21h60', '#c8102e', 8);
const south = `<g transform="scale(.5)"><rect width="60" height="42" fill="#012169"/>${UK}</g>` + star(46, 12, 4, '#fff') + star(46, 32, 4, '#fff') + star(54, 21, 3.4, '#fff') + star(38, 21, 3.4, '#fff');
const greek = [2, 6].map((n) => line(`M0 ${n * 4.67 + 2.3}h60`, '#fff', 4.67)).join('') + [1, 3].map((n) => line(`M24 ${n * 4.67 + 2.3}h36`, '#fff', 4.67)).join('') + line('M0 11.700h23.300M11.700 0v23.300', '#fff', 4.67);
// '-renk renk': yatay şerit, '|renk renk': dikey şerit, 'renk': tek zemin; ikinci öğe üstüne çizilen işaret
const FLAGS = {
  'Birleşik Krallık': ['#012169', UK], 'İtalya': ['|#0a8f45 #fff #d3212d'], 'Brezilya': ['#009739', area('M30 4 56 21 30 38 4 21z', '#fedd00') + disc(30, 21, 9, '#012169')], 'İspanya': ['-#c60b1e #ffc400 #ffc400 #c60b1e'],
  'Almanya': ['-#111 #d00 #ffce00'], 'Fransa': ['|#0b3a9b #fff #e1202f'], 'Japonya': ['#fff', disc(30, 21, 12, '#bc002d')], 'Arjantin': ['-#74acdf #fff #74acdf', disc(30, 21, 4.5, '#f6b40e')], 'Rusya': ['-#fff #0039a6 #d52b1e'], 'Hollanda': ['-#ae1c28 #fff #21468b'],
  'İsveç': nordic('#1565ad', '#ffcd00'), 'Türkiye': ['#e30a17', disc(24, 21, 10.5, '#fff') + disc(27, 21, 8.4, '#e30a17') + area('m35 21 9.500-3.100-5.900 8.100v-10l5.900 8.100z', '#fff')], 'Sovyet Sosyalist Cumhuriyetler Birliği': ['#cc0000', star(14, 12, 7, '#ffd700')],
  'Sırbistan': ['-#c6363c #0c4076 #fff'], 'Portekiz': ['|#046a38 #046a38 #da291c #da291c #da291c', disc(24, 21, 8, '#ffe000') + disc(24, 21, 4.5, '#da291c')], 'Polonya': ['-#fff #dc143c'], 'Romanya': ['|#002b7f #fcd116 #ce1126'], 'Belçika': ['|#111 #fdda24 #ef3340'],
  'Ukrayna': ['-#0057b7 #ffd700'], 'Uruguay': ['-#fff #0038a8 #fff #0038a8 #fff #0038a8 #fff', area('M0 0h22v18H0z', '#fff') + disc(11, 9, 5.5, '#fcd116')], 'Amerika Birleşik Devletleri': ['-#b22234 #fff #b22234 #fff #b22234 #fff #b22234', area('M0 0h27v24H0z', '#3c3b6e') + [7, 20].flatMap((x) => [7, 17].map((y) => star(x, y, 3.6, '#fff'))).join('')],
  'Norveç': nordic('#ba0c2f', '#fff', '#00205b'), 'Avusturya': ['-#ed2939 #fff #ed2939'], 'Meksika': ['|#006847 #fff #ce1126', disc(30, 21, 4.5, '#8c6a3a')], 'Hırvatistan': ['-#e1001a #fff #171796', area('M24 11h12v14l-6 6-6-6z', '#e1001a') + area('M27 11h3v4h-3zM33 11h3v4h-3zM24 15h3v4h-3zM30 15h3v4h-3zM27 19h3v4h-3zM33 19h3v4h-3z', '#fff')],
  'Macaristan': ['-#ce2939 #fff #477050'], 'İrlanda': ['|#169b62 #fff #ff883e'], 'İsviçre': ['#da291c', line('M30 9v24M18 21h24', '#fff', 7.5)], 'Güney Kore': ['#fff', disc(30, 21, 9, '#cd2e3a') + area('M21 21a4.500 4.500 0 0 0 9 0 4.500 4.500 0 0 1 9 0 9 9 0 0 1-18 0z', '#0047a0') + line('M10 9l6-4M44 5l6 4M10 33l6 4M44 37l6-4', '#111', 3)],
  'Çekya': ['-#fff #d7141a', area('M0 0 30 21 0 42z', '#11457e')], 'Çekoslovakya': ['-#fff #d7141a', area('M0 0 30 21 0 42z', '#11457e')], 'Kolombiya': ['-#fcd116 #fcd116 #003893 #ce1126'], 'Ekvador': ['-#fd0 #fd0 #034ea2 #ed1c24', disc(30, 21, 5, '#8c6a3a')], 'Belarus': ['-#ce1720 #ce1720 #007c30'], 'Yunanistan': ['#0d5eaf', greek],
  'Nijerya': ['|#0a8751 #fff #0a8751'], 'Bulgaristan': ['-#fff #00966e #d62612'], 'Slovakya': ['-#fff #0b4ea2 #ee1c25', area('M9 11h16v13l-8 7-8-7z', '#ee1c25') + line('M17 14v12M12 19h10', '#fff', 2.6)], 'Slovenya': ['-#fff #005da4 #ed1c24', area('M9 7h10v9l-5 5-5-5z', '#005da4')], 'Şili': ['-#fff #d52b1e', area('M0 0h21v21H0z', '#0039a6') + star(10.5, 10.5, 7, '#fff')],
  'Bosna Hersek': ['#002395', area('M18 0h34v42z', '#fecb00') + [6, 18, 30].map((v) => star(12 + v * 0.8, v + 3, 4, '#fff')).join('')], 'Avustralya': ['#012169', south], 'Yeni Zelanda': ['#012169', south.replace(/fill="#fff"\/>$/, 'fill="#c8102e"/>')], 'Danimarka': nordic('#c8102e', '#fff'), 'Finlandiya': nordic('#fff', '#003580'), 'İzlanda': nordic('#02529c', '#fff', '#dc1e35'),
  'Paraguay': ['-#d52b1e #fff #0038a8', disc(30, 21, 4, '#009739')], 'Arnavutluk': ['#e41e20', area('M30 8l5 6 11-3-5 9 4 7-9-1-6 9-6-9-9 1 4-7-5-9 11 3z', '#111')], 'İsrail': ['#fff', line('M0 7h60M0 35h60', '#0038b8', 5) + line('M30 13l7 12H23zM30 29l-7-12h14z', '#0038b8', 1.8)], 'Galler': ['-#fff #00ab39', area('M14 27l5-12 9-5 4 6 12-2-4 7 6 8-9-2-4 6-7-6z', '#d30731')],
  'Gana': ['-#ce1126 #fcd116 #006b3f', star(30, 21, 7, '#111')], 'Kamerun': ['|#007a5e #ce1126 #fcd116', star(30, 21, 7, '#fcd116')], 'Senegal': ['|#00853f #fdef42 #e31b23', star(30, 21, 7, '#00853f')], 'Cezayir': ['|#006233 #fff', moon(30, 21, 10, '#d21034', '#fff') + star(35, 21, 5, '#d21034')], 'Tunus': ['#e70013', disc(30, 21, 12, '#fff') + moon(29, 21, 8.5, '#e70013', '#fff') + star(34, 21, 4.5, '#e70013')],
  'Fas': ['#c1272d', line('M30 10l7 20-17.500-12.500h21L23 30z', '#006233', 2.4)], 'Suudi Arabistan': ['#006c35', line('M15 17h30M15 31h28', '#fff', 3)], 'İran': ['-#239f40 #fff #da0000', disc(30, 21, 3.6, '#da0000')], 'Fildişi Sahili': ['|#f77f00 #fff #009e60'], 'Peru': ['|#d91023 #fff #d91023'],
  'Yugoslavya': ['-#003893 #fff #de0000', star(30, 21, 11, '#de0000')], 'Yugoslavya Sosyalist Federal Cumhuriyeti': ['-#003893 #fff #de0000', star(30, 21, 11, '#de0000')], 'Sırbistan-Karadağ': ['-#003893 #fff #de0000'], 'Gürcistan': ['#fff', line('M30 0v42M0 21h60', '#e8112d', 7) + line('M15 7v8M11 11h8M45 7v8M41 11h8M15 27v8M11 31h8M45 27v8M41 31h8', '#e8112d', 2.6)], 'Çin Halk Cumhuriyeti': ['#ee1c25', star(14, 13, 8, '#ff0') + star(27, 7, 2.8, '#ff0') + star(31, 14, 2.8, '#ff0') + star(27, 21, 2.8, '#ff0')],
  'Güney Afrika': ['-#e03c31 #fff #001489', line('M0 0l28 21h32M0 42l28-21', '#fff', 14) + line('M0 0l28 21h32M0 42l28-21', '#007749', 8.5) + area('M0 9 16 21 0 33z', '#111')], 'Kuzey İrlanda': ['#fff', line('M30 0v42M0 21h60', '#c8102e', 8) + star(30, 21, 6, '#fff')], 'Kazakistan': ['#00afca', disc(30, 19, 8, '#fec50c')], 'Karadağ': ['#c40308', line('M2 2h56v38H2z', '#d3ae3b', 4) + disc(30, 21, 6, '#d3ae3b')],
  'Kuzey Makedonya': ['#d20000', area('M0 0h9L30 21zM60 0h-9L30 21zM0 42h9l21-21zM60 42h-9L30 21zM26 0h8l-4 21zM26 42h8l-4-21zM0 16v10l30-5zM60 16v10l-30-5z', '#ffe600') + disc(30, 21, 6.5, '#ffe600')], 'Kongo Demokratik Cumhuriyeti': ['#007fff', line('M0 42 60 0', '#f7d618', 13) + line('M0 42 60 0', '#ce1021', 8) + star(11, 10, 6.5, '#f7d618')], 'Kanada': ['|#f00 #fff #fff #f00', area('M30 8l3 6 5-2-1 8 5 0-6 7 1 3-6-1v5h-2v-5l-6 1 1-3-6-7 5 0-1-8 5 2z', '#f00')],
  'Kosta Rika': ['-#002b7f #fff #ce1126 #ce1126 #fff #002b7f'], 'Mısır': ['-#ce1126 #fff #111', disc(30, 21, 4, '#c09300')], 'Irak': ['-#ce1126 #fff #111', line('M20 21h20', '#007a3d', 4)], 'Kıbrıs': ['#fff', area('M16 21q8-8 18-6l12-5-9 9q-9 8-21 2z', '#d57800')], 'Moldova': ['|#0046ae #ffd200 #cc092f', disc(30, 21, 5, '#8c6a3a')], 'Özbekistan': ['-#0099b5 #fff #1eb53a'], 'Azerbaycan': ['-#00b5e2 #ef3340 #509e2f', moon(29, 21, 5.5, '#fff', '#ef3340')],
  'Mali': ['|#14b53a #fcd116 #ce1126'], 'Gine': ['|#ce1126 #fcd116 #009460'], 'Bolivya': ['-#d52b1e #f9e300 #007934'], 'Estonya': ['-#0072ce #111 #fff'], 'Litvanya': ['-#fdb913 #006a44 #c1272d'], 'Ermenistan': ['-#d90012 #0033a0 #f2a800'], 'Malta': ['|#fff #cf142b'], 'Venezuela': ['-#fc0 #00247d #cf142b', [22, 27, 33, 38].map((x) => star(x, 21, 3, '#fff')).join('')], 'Letonya': ['-#9e3039 #9e3039 #fff #9e3039 #9e3039'],
  'Endonezya': ['-#ce1126 #fff'], 'Tayland': ['-#a51931 #f4f5f8 #2d2a4a #2d2a4a #f4f5f8 #a51931'], 'Katar': ['|#fff #8a1538 #8a1538'], 'Doğu Almanya': ['-#111 #d00 #ffce00', disc(30, 21, 6, '#d00') + disc(30, 21, 3, '#ffce00')], 'Jamaika': ['#009b3a', area('M0 5v32l23-16zM60 5v32L37 21z', '#111') + line('M0 0 60 42M60 0 0 42', '#fed100', 7)], 'Lüksemburg': ['-#ed2939 #fff #00a1de'], 'Honduras': ['-#0073cf #fff #0073cf', star(30, 21, 4, '#0073cf')],
  'Kosova': ['#244aa5', area('M22 24l8-9 9 5-2 9-8 3z', '#d0a650') + [18, 24, 30, 36, 42].map((x) => star(x, 9, 2.6, '#fff')).join('')], 'Burkina Faso': ['-#ef2b2d #009e49', star(30, 21, 7, '#fcd116')], 'Togo': ['-#006a4e #ffce00 #006a4e #ffce00 #006a4e', area('M0 0h25v25H0z', '#d21034') + star(12.5, 12.5, 7, '#fff')], 'Gabon': ['-#009e60 #fcd116 #3a75c4'], 'Birleşik Arap Emirlikleri': ['-#00732f #fff #111', area('M0 0h16v42H0z', '#f00')], 'Panama': ['#fff', area('M30 0h30v21H30z', '#da121a') + area('M0 21h30v21H0z', '#072357') + star(15, 10, 6, '#072357') + star(45, 31, 6, '#da121a')],
  'Angola': ['-#cc092f #111', star(30, 21, 8, '#ffcb00')], 'Kongo': ['#fbde4a', area('M0 0h42L0 42z', '#009543') + area('M60 0v42H18z', '#dc241f')], 'Gine-Bissau': ['-#fcd116 #009e49', area('M0 0h20v42H0z', '#ce1126') + star(10, 21, 6, '#111')], 'Cabo Verde': ['-#003893 #003893 #fff #cf2027 #fff #003893', star(22, 27, 5, '#f7d116')], 'Gambiya': ['-#ce1126 #0c1c8c #3a7728', line('M0 14h60M0 28h60', '#fff', 2.5)], 'Faroe Adaları': nordic('#fff', '#0065bd', '#ed2939'), 'Trinidad ve Tobago': ['#ce1126', line('M8-4 52 46', '#fff', 17) + line('M8-4 52 46', '#111', 11)],
};
export function flag(name) {
  const [ground, mark = ''] = FLAGS[name] ?? ['#fff', `<text x="30" y="30" text-anchor="middle" font-size="25" fill="${K}">${esc([...name].slice(0, 2).join('').toLocaleUpperCase('tr'))}</text>`];
  const colors = ground.replace(/^[-|]/, '').split(' '), n = colors.length;
  const bands = colors.map((c, i) => (ground[0] === '|' ? `<rect x="${(i * 60 / n).toFixed(1)}" width="${(60 / n + 0.5).toFixed(1)}" height="42" fill="${c}"/>` : `<rect y="${(i * 42 / n).toFixed(1)}" width="60" height="${(42 / n + 0.5).toFixed(1)}" fill="${c}"/>`)).join('');
  return `<svg class="bayrak" viewBox="0 0 60 42" aria-hidden="true"><g clip-path="url(#flag-clip)">${bands}${mark}</g></svg>`;
}

// Dokuz oyunun resmi (modes/index.js'teki kimliklerle)
const GS = () => shirt('#fdb912', [['#b3082f', 32, 32]]);
const BARCA = () => shirt('#a50044', [['#1555b5', 0, 9], ['#1555b5', 18, 7], ['#1555b5', 32, 7], ['#1555b5', 46, 7]]);
const BJK = () => shirt('#fff', [['#161616', 13.500, 6], ['#161616', 24, 5.500], ['#161616', 34.500, 5.500], ['#161616', 45, 5.500]]);
const FB = (y) => shirt('#ffdf00', [['#0b2f7d', 17, 6], ['#0b2f7d', 29, 6], ['#0b2f7d', 41, 6]], y);
const place = (x, y, s, ic) => `<g transform="translate(${x} ${y}) scale(${s})">${ic}</g>`;
const person = (ten, sac, top) => `<path d="M4 64q0-19 18-21h20q18 2 18 21z" fill="${top}" stroke="${K}" stroke-width="3.4"/><path d="M25 34h14v11q-7 7-14 0z" fill="${ten}" stroke="${K}" stroke-width="3"/><ellipse cx="32" cy="23" rx="13" ry="16" fill="${ten}" stroke="${K}" stroke-width="3.4"/>${sac ? `<path d="M18 22Q15 3 33 4q16 1 13 18-3-8-9-10-10 5-19 10z" fill="${sac}" stroke="${K}" stroke-width="3" stroke-linejoin="round"/>` : ''}`;
const svg = (ic, w = 96) => `<svg viewBox="0 0 ${w} 68" aria-hidden="true">${ic}</svg>`;
const letter = (x, y, h, r, s = 20) => `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="3" fill="${r}" stroke="${K}" stroke-width="3"/><text x="${x + s / 2}" y="${y + s * 0.77}" text-anchor="middle" font-size="${s * 0.78}" fill="${K}">${h}</text>`;

export const PICTURES = {
  classic: svg(place(1, 3, 0.86, GS()) + place(40, 9, 0.86, BARCA())),
  country: svg(place(2, 3, 0.94, FB()) + `<circle cx="72" cy="45" r="19" fill="#009739" stroke="${K}" stroke-width="3.4"/><path d="m72 31 15 14-15 14-15-14z" fill="#fedd00"/><circle cx="72" cy="45" r="6.5" fill="#1b2f8a"/>`),
  grid: svg(`<rect x="16" y="2" width="64" height="64" rx="5" fill="#fff" stroke="${K}" stroke-width="3.4"/><path d="M37.500 3v62M58.500 3v62M17 23.500h62M17 44.500h62" stroke="${K}" stroke-width="3"/><g fill="none" stroke-width="5" stroke-linecap="round"><path d="m22 8 10 10m0-10L22 18M43 29l10 10m0-10L43 39M64 50l10 10m0-10L64 60" stroke="#1555b5"/><circle cx="69" cy="13" r="5.500" stroke="#e23b1e"/><circle cx="27" cy="55" r="5.500" stroke="#e23b1e"/></g>`),
  career: svg(place(0, 27, 0.6, shirt('#fff', [['#d2122e', 23, 18]])) + place(29, 14, 0.6, shirt('#1555b5', [['#111', 17, 6], ['#111', 29, 6], ['#111', 41, 6]])) + place(58, 1, 0.6, BJK()) + `<path d="M12 23 47 6m-9-1 10 1-5 9" transform="translate(-8 -2)" fill="none" stroke="#fff" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/>`),
  chain: svg(`<g fill="none" stroke-linecap="round"><g transform="rotate(-24 48 34)"><rect x="6" y="21" width="42" height="26" rx="13" stroke="${K}" stroke-width="13"/><rect x="6" y="21" width="42" height="26" rx="13" stroke="#ffd21f" stroke-width="6.500"/><rect x="48" y="21" width="42" height="26" rx="13" stroke="${K}" stroke-width="13"/><rect x="48" y="21" width="42" height="26" rx="13" stroke="#fff" stroke-width="6.500"/><path d="M34 34h28" stroke="${K}" stroke-width="13"/><path d="M34 34h28" stroke="#e23b1e" stroke-width="6.500"/></g></g>`),
  common: svg(place(0, 5, 0.86, person('#f0b98d', '#5b2f14', '#d2122e')) + place(41, 5, 0.86, person('#8d5a37', '#17110d', '#d2122e'))),
  wordleClub: svg(`<path d="M48 3q12 6 24 4v24q0 22-24 34Q24 53 24 31V7q12 2 24-4z" fill="#fff" stroke="${K}" stroke-width="3.400" stroke-linejoin="round"/><path d="M48 4v60Q25 52 25 31V8q12 2 23-4z" fill="#1555b5"/><path d="M48 3q12 6 24 4v24q0 22-24 34Q24 53 24 31V7q12 2 24-4z" fill="none" stroke="${K}" stroke-width="3.400" stroke-linejoin="round"/>` + letter(12, 26, 'A', '#46c263') + letter(38, 26, 'J', '#ffd21f') + letter(64, 26, '?', '#fff')),
  wordlePlayer: svg(place(16, 2, 1, person('#fff', '', '#1555b5')) + `<text x="48" y="34" text-anchor="middle" font-size="27" fill="${K}">?</text>`),
  lineup: svg(place(15, 2, 1.02, shirt('#d2122e', [], '11'))),
};
export const PEOPLE = [svg(person('#f0b98d', '#5b2f14', '#ffcf24'), 64), svg(person('#e0a87c', '#17110d', '#ffcf24'), 64)];

// İlk 11'in sahası
export const GRASS = `<svg class="cim" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect y="${i * 100 / 7}" width="100" height="14.500" fill="${i % 2 ? '#4a9c12' : '#3f8a0d'}"/>`).join('')}<g fill="none" stroke="#7ed12c" stroke-width="7"><path d="M0 0H100V100H0Z" stroke-width="14"/><path d="M0 50H100M23 0V19H77V0M23 100V81H77V100"/><ellipse cx="50" cy="50" rx="17" ry="12"/></g></svg>`;

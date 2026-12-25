// Uygulama ikonu tek yerden: çizimi ve renkleri burada, bütün boylar buradan üretilir (node scripts/build-icons.mjs).
// Çıktı: public/icons (site ve ana ekran), android/app/src/main/res/drawable (uygulama), android/store (Play Store ikonu ve öne çıkan görsel).
// PNG için bilgisayardaki Edge ya da Chrome görünmez açılır; başka yerdeyse BROWSER ile verilir.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ZEMIN = '#0c0c0d', MAVI = '#2b86ff', KIRMIZI = '#e0443a', SARI = '#f3a23c', BEYAZ = '#ffffff'; // sitenin renkleri

// Küçülen 3, 2, 1 ve altındaki çizgi (rakamlar Barlow Condensed 800'ün çizimi). Ortası MX,MY; en uzak köşe ortadan 232 birim.
const UC = 'M210 280.6Q210 288.9 209.3 304.1Q207.9 331.6 188.7 348.2Q169.5 364.9 138.4 364.9Q117 364.9 100.4 357.1Q83.7 349.3 74.3 335.2Q64.9 321.1 64.5 303Q63.8 290.7 63.8 283.8Q63.8 279.5 68.1 279.5H119.5Q123.9 279.5 123.9 283.8Q123.9 288.9 124.6 296.8Q125.3 304.4 128.9 308.8Q132.6 313.1 138.4 313.1Q144.2 313.1 148 309Q151.8 304.8 152.5 297.6Q152.8 289.6 152.8 274Q152.8 258.1 152.1 250.9Q151.8 244 148 239.8Q144.2 235.7 138.4 235.7Q132.6 235.7 126.1 241.5Q124.6 242.9 123.2 242.9Q122.1 242.9 119.9 241.5L93.5 213.9Q92 211.8 92 210.7Q92 209.2 93.5 207.8L136.2 161.8Q137.6 159.6 135.5 159.6H73.2Q71.4 159.6 70.1 158.4Q68.9 157.1 68.9 155.3V112.9Q68.9 111.1 70.1 109.9Q71.4 108.6 73.2 108.6H205.3Q207.1 108.6 208.4 109.9Q209.7 111.1 209.7 112.9V156.7Q209.7 159.6 207.5 161.8L168.4 207.1Q167 209.2 169.1 209.2Q185.4 210.3 196.6 224.4Q207.9 238.6 209 258.5Q210 269.3 210 280.6Z';
const IKI = 'M281.1 322.8H336.3Q337.7 322.8 338.7 323.8Q339.6 324.7 339.6 326.1V358.7Q339.6 360.1 338.7 361Q337.7 362 336.3 362H228.1Q226.8 362 225.8 361Q224.8 360.1 224.8 358.7V325Q224.8 323.1 226.2 320.9Q225.4 322 240.6 304Q251.1 291.6 261 279.3Q270.9 267.1 277.3 257.7Q291.1 236.4 291.1 221.2Q291.1 213.5 288.2 209.6Q285.3 205.8 280.6 205.8Q275.9 205.8 273 209.6Q270.1 213.5 270.4 219.6V231.5Q270.4 232.8 269.4 233.8Q268.4 234.8 267.1 234.8H227.3Q225.9 234.8 225 233.8Q224 232.8 224 231.5V217.7Q225.4 194.7 241.7 180.7Q258 166.6 282.8 166.6Q298.8 166.6 311.2 173.5Q323.6 180.4 330.5 192.8Q337.4 205.2 337.4 221.5Q337.4 236.1 332.9 248.7Q328.3 261.3 318.1 275.6Q309.8 287.5 291.4 308.2L280.3 321.2Q279.8 321.7 280 322.3Q280.3 322.8 281.1 322.8Z';
const BIR = 'M384.6 224.8H413.2Q414.1 224.8 414.8 225.5Q415.5 226.2 415.5 227.2V359.6Q415.5 360.6 414.8 361.3Q414.1 362 413.2 362H385.3Q384.4 362 383.7 361.3Q383 360.6 383 359.6V256.4Q383 255.4 382 255.4L367.5 256.2Q365.1 256.2 365.1 254L364.8 233.2Q364.8 231.3 366.7 230.7L381.6 225.4Q383.2 224.8 384.6 224.8Z';
const CIZGI = 'M64 388H415.5V412H64Z';
const MX = 239.8, MY = 260.3;
const PARTS = [[UC, MAVI], [IKI, BEYAZ], [BIR, KIRMIZI], [CIZGI, SARI]];

const mark = (scale) => `<g transform="translate(256 256) scale(${scale}) translate(${-MX} ${-MY})">${PARTS.map(([d, color]) => `<path d="${d}" fill="${color}"/>`).join('')}</g>`;
const svg = (scale, radius = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${radius}" fill="${ZEMIN}"/>${mark(scale)}</svg>`;

const root = path.resolve(import.meta.dirname, '..');
const out = (file, body) => { const f = path.join(root, file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); return f; };

out('public/icons/icon.svg', svg(1, 112));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ikon-'));
const BROWSER = process.env.BROWSER ?? ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((f) => fs.existsSync(f));
function png(file, width, body, height = width) {
  const page = path.join(tmp, 'ikon.html');
  fs.writeFileSync(page, `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${height}px;height:${height}px}</style>${body}`);
  const target = out(file, '');
  execFileSync(BROWSER, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=00000000', `--user-data-dir=${path.join(tmp, 'profil')}`, '--allow-file-access-from-files', `--window-size=${width},${height}`, `--screenshot=${target}`, pathToFileURL(page).href], { stdio: 'ignore' });
  if (!fs.statSync(target).size) throw new Error(`${file} çizilemedi`);
}
png('public/icons/icon-192.png', 192, svg(1, 112));
png('public/icons/icon-512.png', 512, svg(1, 112));
png('public/icons/maskable-512.png', 512, svg(0.87));    // telefon kenarları kırpar: rakamlar ortadaki güvenli dairede kalır
png('public/icons/apple-touch-icon.png', 180, svg(0.95)); // iPhone köşeleri kendisi yuvarlar
png('android/store/ikon-512.png', 512, svg(0.95));        // Play Store da kendisi yuvarlar
const font = (name, file) => `@font-face{font-family:${name};src:url(${pathToFileURL(path.join(root, 'public/fonts', file)).href})}`;
png('android/store/tanitim-1024x500.png', 1024, `<meta charset="utf-8"><style>${font('B', 'barlow-condensed-latin-800-normal.woff2')}${font('E', 'barlow-condensed-latin-ext-800-normal.woff2')}body{display:flex;align-items:center;background:${ZEMIN};color:${BEYAZ};font:76px/1.05 B,E}p{margin:0 0 0 20px}</style>${svg(1.02)}<p>İki kişilik<br>futbol bilgi<br>yarışması</p>`, 500);

const vector = (paths) => `<?xml version="1.0" encoding="utf-8"?>
<!-- scripts/build-icons.mjs üretir, elle değiştirme -->
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <group android:translateX="54" android:translateY="54" android:scaleX="0.148" android:scaleY="0.148">
        <group android:translateX="${-MX}" android:translateY="${-MY}">
${paths.map(([d, color]) => `            <path android:fillColor="${color}" android:pathData="${d}" />`).join('\n')}
        </group>
    </group>
</vector>
`;
const RES = 'android/app/src/main/res/drawable';
out(`${RES}/ic_ikon.xml`, vector(PARTS));
out(`${RES}/ic_ikon_tek.xml`, vector(PARTS.map(([d]) => [d, '#ffffff']))); // temalı ikon tek renktir
console.log('İkonlar hazır');

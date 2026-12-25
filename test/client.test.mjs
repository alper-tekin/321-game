import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const dir = new URL('../public/', import.meta.url);
const files = fs.readdirSync(dir).filter((f) => /\.(js|html)$/.test(f));

// site.js'teki güvenlik politikası satır içi olay işleyicilerini sessizce engeller: onerror="…" yazılırsa hiç çalışmaz
test('istemcide satır içi olay işleyicisi yok (güvenlik politikası çalıştırmaz)', () => {
  for (const f of files) {
    const hit = /\son[a-z]+\s*=\s*\\?["']/.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
    assert.equal(hit, null, `${f}: ${hit?.[0]}`);
  }
});

// Düğmeler data-do ile konuşur: karşılığı yazılmamış bir ad sessizce hiçbir şey yapmaz
test('her düğmenin bir karşılığı var', () => {
  const code = files.filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(new URL(f, dir), 'utf8').replaceAll('\r\n', '\n'));
  const known = new Set(code.flatMap((c) => [...c.matchAll(/onAction\(\{(\n[\s\S]*?\n|.*)\}\);/g)].flatMap((m) => [...m[1].matchAll(/(?:^|[\s,{])(?:async )?(\w+)(?=\s*[:(,]|\s*$)/g)].map((x) => x[1]))));
  const used = new Set(code.flatMap((c) => [...c.matchAll(/data-do="(\w+)"/g)].map((m) => m[1])));
  assert.ok(used.size > 15);
  for (const name of used) assert.ok(known.has(name), name);
});

test('oyun listesi sunucudaki oyunlarla aynı', async () => {
  const [{ MODES }, server] = await Promise.all([import('../public/modes.js'), import('../modes/index.js')]);
  assert.deepEqual(MODES.map((m) => m.id).sort(), Object.keys(server.MODES).sort());
});

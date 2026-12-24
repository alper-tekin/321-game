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

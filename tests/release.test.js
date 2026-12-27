const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');

test('the page and the offline copy use the same version of every file', () => {
  const sw = read('sw.js');
  const files = [...read('index.html').matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map((m) => m[1]);
  assert.equal(files.length, 13);
  const version = sw.match(/weathermap-v(\d+)/)[1];
  for (const f of files) {
    assert.ok(f.endsWith(`?v=${version}`), f);
    assert.ok(sw.includes(`'./${f}'`), `${f} is not in sw.js`);
  }
});

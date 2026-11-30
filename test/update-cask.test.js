'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const { renderCask } = require('../scripts/update-cask');

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);

test('renders the cask with version and hashes', () => {
  const rb = renderCask({ version: '1.2.3', armSha: A, intelSha: B });
  assert.match(rb, /^cask "pastewise" do$/m);
  assert.match(rb, /^  version "1\.2\.3"$/m);
  assert.match(rb, new RegExp(`sha256 "${A}"[\\s\\S]*Pastewise-#\\{version\\}-arm64\\.dmg`));
  assert.match(rb, new RegExp(`sha256 "${B}"[\\s\\S]*Pastewise-#\\{version\\}-x64\\.dmg`));
  assert.match(rb, /app "Pastewise\.app"/);
  assert.match(rb, /"\{\{appdir\}\}\/Pastewise\.app"/);
  assert.match(rb, /uninstall quit: "com\.akshatgg\.pastewise"/);
  assert.ok(rb.endsWith('end\n'));
});

test('rejects bad input', () => {
  assert.throws(() => renderCask({ version: '1.2.3', armSha: 'nope', intelSha: B }));
  assert.throws(() => renderCask({ version: 'v1.2', armSha: A, intelSha: B }));
});

test('cli hashes local dmgs found recursively', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cask-'));
  fs.mkdirSync(path.join(dir, 'macos'));
  fs.writeFileSync(path.join(dir, 'macos', 'Pastewise-0.2.0-arm64.dmg'), 'arm');
  fs.writeFileSync(path.join(dir, 'macos', 'Pastewise-0.2.0-x64.dmg'), 'intel');
  const out = path.join(dir, 'pastewise.rb');
  execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'update-cask.js'), '--version', '0.2.0', '--dmg-dir', dir, '--out', out]);
  const rb = fs.readFileSync(out, 'utf8');
  const h = (s) => crypto.createHash('sha256').update(s).digest('hex');
  assert.ok(rb.includes(`sha256 "${h('arm')}"`));
  assert.ok(rb.includes(`sha256 "${h('intel')}"`));
});

test('cli fails clearly when a dmg is missing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cask-'));
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'update-cask.js'), '--version', '0.2.0', '--dmg-dir', dir, '--out', path.join(dir, 'x.rb')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Pastewise-0\.2\.0-arm64\.dmg/);
});

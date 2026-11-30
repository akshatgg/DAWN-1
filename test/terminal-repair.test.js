'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { repairTerminal } = require('../src/core/terminal-repair');

const read = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
const TABLE = [
  '| Plan | Price | Best for |',
  '| --- | --- | --- |',
  '| Free | $0 | Trying the product out for a few days before deciding whether it is worth paying for |',
  '| Pro | $20/month | Individuals |',
  '| Team | $50/month | Small teams that need shared workspaces and admin controls |',
].join('\n');
const CODE = '```\ndef hello(name):\n    return f"Hello, {name}!"\n```';
const TAIL = 'This paragraph is deliberately long so that it has to wrap across more than one line in a normal terminal window, which is exactly the case we need to repair.';

test('repairs a Claude Code screen copy', () => {
  const expected = [
    '### Pricing comparison',
    `Here is a quick summary of the three plans, with inline code and a link. ${TAIL}`,
    TABLE,
    '### Steps',
    '1. Copy the reply\n2. Press the shortcut\n   - nested bullet one\n   - nested bullet two\n3. Done',
    CODE,
    '> A short quote line.',
  ].join('\n\n');
  assert.equal(repairTerminal(read('claude-code-terminal.txt')), expected);
});

test('repairs an agy screen copy', () => {
  const expected = [
    '### Pricing comparison',
    `Here is a quick summary of the three plans, with inline code and a link https://example.com. ${TAIL}`,
    TABLE,
    '### Steps',
    '1. Copy the reply\n2. Press the shortcut\n    - nested bullet one\n    - nested bullet two\n3. Done',
    CODE,
    '> A short quote line.',
  ].join('\n\n');
  assert.equal(repairTerminal(read('agy-terminal.txt')), expected);
});

test('joins hard-wrapped paragraph lines', () => {
  assert.equal(repairTerminal('  hello there my\n  friend, how are you.'), 'hello there my friend, how are you.');
});

test('joins wrapped list items and normalises bullets', () => {
  assert.equal(repairTerminal('• first item that\n  wraps here\n• second'), '- first item that wraps here\n- second');
});

test('drops Claude Code status lines', () => {
  assert.equal(repairTerminal('⏺ Done it.\n\n✻ Baked for 3s · done 12:27 AM'), 'Done it.');
});

test('first line without indent does not turn the reply into code', () => {
  assert.equal(
    repairTerminal('Pricing comparison\n\n  Here is a para that\n  wraps.\n\n  1. one\n  2. two'),
    '### Pricing comparison\n\nHere is a para that wraps.\n\n1. one\n2. two'
  );
});
test('windows marker and CRLF', () => {
  assert.equal(repairTerminal('● Done it.\r\n\r\n  Second para\r\n  wraps here.'), 'Done it.\n\nSecond para wraps here.');
});
test('pipes inside terminal table cells are escaped', () => {
  const md = repairTerminal('┌───────┬──────┐\n│ Expr  │ Note │\n├───────┼──────┤\n│ a | b │ pipe │\n└───────┴──────┘');
  assert.match(md, /^\| a \\\| b \| pipe \|$/m);
});
test('partial selection: middle rows of a Claude Code box table', () => {
  const L = read('claude-code-terminal.txt').split('\n');
  assert.equal(
    repairTerminal(L.slice(8, 14).join('\n')),
    '| Free | $0 | Trying the product out for a few days before deciding whether it is worth paying for |\n| --- | --- | --- |\n| Pro | $20/month | Individuals |'
  );
});
test('partial selection: box table starting at the header row (no top border)', () => {
  const L = read('claude-code-terminal.txt').split('\n');
  assert.equal(repairTerminal(L.slice(7, 16).join('\n')), TABLE);
});
test('partial selection: agy table rows without header separator', () => {
  const L = read('agy-terminal.txt').split('\n');
  assert.equal(
    repairTerminal(L.slice(9, 13).join('\n')),
    '| Free | $0 | Trying the product out for a few days before deciding whether it is worth paying for |\n| --- | --- | --- |\n| Pro | $20/month | Individuals |\n| Team | $50/month | Small teams that need shared workspaces and admin controls |'
  );
});
test('two-column open rows become a table; multi-line quotes stay quotes', () => {
  assert.equal(repairTerminal('A │ B\nC │ D'), '| A | B |\n| --- | --- |\n| C | D |');
  assert.equal(repairTerminal('│ one\n│ two'), '> one two');
});

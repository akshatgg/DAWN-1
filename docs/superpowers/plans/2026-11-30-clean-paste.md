# Clean Paste Implementation Plan

> **For agentic workers:** Implement task by task, in order. Steps use checkbox (`- [ ]`) syntax. Every task ships with its full tests. Write the implementation so that those tests pass **without editing the tests or fixtures**. If a test looks wrong, stop and report it instead of changing it.

**Goal:** Build a macOS + Windows tray app with a "Paste formatted" global shortcut. It turns whatever AI answer is on the clipboard (Markdown, site HTML or a terminal drawing) into clean rich text for Notion, Confluence and Medium.

**Architecture:** A pure Node core (`src/core/`) normalises every clipboard input to Markdown. It splits the Markdown into pickable pieces and renders clean semantic HTML. A thin Electron shell (`src/app/`) owns the tray, the global shortcut, the picker window, clipboard writes and the paste keystroke. Spec: `docs/superpowers/specs/2026-11-30-clean-paste-design.md`.

**Tech Stack:** Node 24, CommonJS, Electron (latest stable), electron-builder, marked, turndown, turndown-plugin-gfm, `node:test`.

## Global Constraints

- Language: plain JavaScript, CommonJS (`require`/`module.exports`), `'use strict';` at the top of every file. No TypeScript, no bundler.
- Runtime dependencies: exactly `marked@15` (v15 is the last CommonJS-friendly major — do NOT use 16+, they are ESM-only), `turndown`, `turndown-plugin-gfm`. Dev dependencies: exactly `electron`, `electron-builder`. Pin the exact versions that `npm install` resolves (`--save-exact`).
- Tests: `node:test` + `node:assert/strict` only. `npm test` = `node --test "test/**/*.test.js"`.
- `src/core/**` must never `require('electron')`.
- The fixtures in `test/fixtures/` are real captures. Never edit them.
- No network access at runtime, no telemetry, no auto-update.
- Default shortcut: macOS `Control+Command+V`, Windows `Control+Alt+Shift+V`.
- Product name `Clean Paste`, appId `com.akshatgg.cleanpaste`.
- Git commits: plain conventional messages. **No authorship attribution** (no `Co-Authored-By` lines, no "generated with …") in commits or files. Naming Claude Code, agy and ChatGPT as supported *sources* in docs/code is fine.

## File Structure

```
package.json                  scripts, deps, electron-builder config
bin/convert.js                CLI around the core (debug/testing)
src/core/render.js            Markdown → clean HTML; tableToText
src/core/pieces.js            Markdown → pickable pieces
src/core/html-to-markdown.js  site HTML → Markdown
src/core/terminal-repair.js   terminal screen text → Markdown
src/core/detect.js            classify clipboard content
src/core/pipeline.js          prepare() + buildOutput()
src/app/settings.js           settings.json load/save
src/app/keystroke.js          send Cmd+V / Ctrl+V
src/app/paste-flow.js         shortcut flow (deps injected)
src/app/table-image.js        table markdown → PNG NativeImage
src/app/picker/picker.html    picker UI
src/app/picker/picker.js      picker renderer logic
src/app/picker/preload.js     contextBridge API for the picker
src/app/main.js               tray, shortcut, picker window, self-test
scripts/make-icons.js         generates PNG icons (no deps)
assets/                       generated tray icons
build/icon.png                generated 512px app icon
README.md                     user guide (Mac + Windows)
test/*.test.js                unit tests
test/fixtures/*               real captures (do not edit)
```

---

### Task 1: Project scaffold

**Files:**
- Create: `package.json`, `.gitignore`, `test/smoke.test.js`

**Interfaces:**
- Produces: `npm test` runs all `test/**/*.test.js`.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "clean-paste",
  "productName": "Clean Paste",
  "version": "0.1.0",
  "description": "Paste AI answers with real formatting into Notion, Confluence and Medium",
  "main": "src/app/main.js",
  "private": true,
  "license": "MIT",
  "author": "Akshat Gupta",
  "scripts": {
    "test": "node --test \"test/**/*.test.js\"",
    "start": "electron .",
    "self-test": "electron . --self-test test/fixtures/source.md",
    "icons": "node scripts/make-icons.js",
    "dist:mac": "electron-builder --mac",
    "dist:win": "electron-builder --win"
  },
  "engines": { "node": ">=20" }
}
```

- [ ] **Step 2: Install dependencies**

Run: `npm install --save-exact marked@15 turndown turndown-plugin-gfm && npm install --save-exact --save-dev electron electron-builder`

- [ ] **Step 3: Create `.gitignore`**

```
node_modules/
dist/
.DS_Store
```

- [ ] **Step 4: Write `test/smoke.test.js`**

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('runtime dependencies load', () => {
  assert.equal(typeof require('marked').marked.parse, 'function');
  assert.equal(typeof require('turndown'), 'function');
  assert.equal(typeof require('turndown-plugin-gfm').gfm, 'function');
});
```

- [ ] **Step 5: Run `npm test`.** Expected: 1 pass.
- [ ] **Step 6: Commit** with `git add -A && git commit -m "chore: scaffold clean-paste project"`.

---

### Task 2: Markdown → clean HTML (`src/core/render.js`)

**Files:**
- Create: `src/core/render.js`
- Test: `test/render.test.js`

**Interfaces:**
- Produces:
  - `renderHtml(markdown: string, opts?: { tables?: 'html' | 'text' }): string`
  - `tableToText(tableMarkdown: string): string`

**Rules:**
- Use `marked` with GFM. The output is wrapped exactly as `<div data-clean-paste="1">` + body + `</div>`. Trim the body; there's no newline right after the opening tag or right before the closing tag.
- There are no `style` attributes anywhere. The only `class` attribute allowed is `class="language-xxx"` on `<code>` inside `<pre>` for fenced code that has a language.
- Raw HTML in the Markdown, block or inline, is **escaped** and never passed through.
- Fenced code renders as `<pre><code…>` + escaped code text + `</code></pre>` with **no trailing newline** inside.
- `tables: 'text'` replaces every table with `<pre><code>` + escaped `tableToText(raw)` + `</code></pre>`.
- `tableToText` works like this. Each cell is the cell's raw inline text, trimmed. Column width is the maximum `.length` in that column, header included. Every row is its cells `padEnd`ed to the column width and joined with `' | '`, then `trimEnd()`ed. The line after the header is, per column, `'-'.repeat(width)`, joined with `'-+-'`. Lines are joined with `'\n'`.

- [ ] **Step 1: Write the failing test `test/render.test.js`**

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { renderHtml, tableToText } = require('../src/core/render');

const source = fs.readFileSync(path.join(__dirname, 'fixtures/source.md'), 'utf8');

test('wraps output in a marker div', () => {
  const html = renderHtml('Hello');
  assert.ok(html.startsWith('<div data-clean-paste="1">'), html);
  assert.ok(html.endsWith('</div>'), html);
  assert.ok(html.includes('<p>Hello</p>'));
});

test('renders headings, bold, inline code and links', () => {
  const html = renderHtml('## Title\n\nSome **bold** and `code` and [a](https://x.y).');
  assert.match(html, /<h2>Title<\/h2>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /<a href="https:\/\/x\.y">a<\/a>/);
});

test('renders GFM tables as plain <table>', () => {
  const html = renderHtml(source);
  assert.match(html, /<table>/);
  assert.match(html, /<th>Plan<\/th>/);
  assert.match(html, /<td>Free<\/td>/);
  assert.match(html, /<td>Small teams that need shared workspaces and admin controls<\/td>/);
});

test('emits no style attributes and only language classes', () => {
  const html = renderHtml(source);
  assert.doesNotMatch(html, /style=/);
  const classes = html.match(/class="[^"]*"/g) || [];
  for (const c of classes) assert.match(c, /^class="language-[\w+#-]+"$/);
  assert.match(html, /<pre><code class="language-python">/);
});

test('escapes raw HTML instead of passing it through', () => {
  const html = renderHtml('<script>alert(1)</script>\n\nhi <b>x</b>');
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(html, /&lt;script&gt;/);
});

test('tableToText aligns columns', () => {
  assert.equal(
    tableToText('| A | Bee |\n|---|---|\n| 1 | 2 |'),
    'A | Bee\n--+----\n1 | 2'
  );
});

test("tables: 'text' renders tables as preformatted text", () => {
  const html = renderHtml('Intro\n\n| A | Bee |\n|---|---|\n| 1 | 2 |', { tables: 'text' });
  assert.doesNotMatch(html, /<table/);
  assert.ok(html.includes('<pre><code>A | Bee\n--+----\n1 | 2</code></pre>'), html);
  assert.ok(html.includes('<p>Intro</p>'));
});
```

- [ ] **Step 2: Run `node --test test/render.test.js`.** Expected: FAIL (module not found).
- [ ] **Step 3: Implement `src/core/render.js`** following the rules above. Use a dedicated `new Marked({ gfm: true })` instance with renderer overrides: `html` tokens escaped, `code` without a language gives `<pre><code>`, and with a language gives `<pre><code class="language-x">`. For `tables: 'text'`, walk the tokens with `marked.lexer`, swap each `table` token for a placeholder, and render it as text through `tableToText(token.raw)`.
- [ ] **Step 4: Run `node --test test/render.test.js`.** Expected: all pass.
- [ ] **Step 5: Commit** with `git add -A && git commit -m "feat(core): render markdown to clean html"`.

---

### Task 3: Pickable pieces (`src/core/pieces.js`)

**Files:**
- Create: `src/core/pieces.js`
- Test: `test/pieces.test.js`

**Interfaces:**
- Produces: `splitPieces(markdown: string): Array<{ id: string, kind: 'all'|'section'|'table'|'code', label: string, markdown: string }>`

**Rules:**
- Empty or whitespace-only input returns `[]`.
- Piece 0 is always `{ id: 'all', kind: 'all', label: 'Whole reply', markdown: <input unchanged> }`.
- The other pieces come from **top-level** `marked.lexer` tokens, in document order:
  - **Section:** a heading token with depth 1–3. Its markdown is the `raw` of that heading plus every following token up to, but not including, the next heading with depth ≤ its own, trimmed. **Skip** a section whose trimmed markdown equals the trimmed whole input. Label: `Section: <heading text>`.
  - **Table:** label `Table N: <header cell texts joined with ' · '>`. If the joined header text is longer than 40 characters, cut it to 40 and add `…`. Markdown is the token's `raw`, trimmed.
  - **Code:** a fenced code token. Label `Code: <lang or 'text'> (<n> lines)`, or `(1 line)` when n is 1, where n = `text.split('\n').length`. Markdown is the token's `raw`, trimmed.
- Ids are numbered per kind, counting only the pieces that are kept: `section-1`, `table-1`, `table-2`, `code-1`, and so on.

- [ ] **Step 1: Write the failing test `test/pieces.test.js`**

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { splitPieces } = require('../src/core/pieces');

const source = fs.readFileSync(path.join(__dirname, 'fixtures/source.md'), 'utf8');

test('splits the sample reply into ordered pieces', () => {
  const pieces = splitPieces(source);
  assert.deepEqual(pieces.map((p) => [p.id, p.kind, p.label]), [
    ['all', 'all', 'Whole reply'],
    ['table-1', 'table', 'Table 1: Plan · Price · Best for'],
    ['section-1', 'section', 'Section: Steps'],
    ['code-1', 'code', 'Code: python (2 lines)'],
  ]);
  assert.equal(pieces[0].markdown, source);
});

test('table piece holds the complete table', () => {
  const table = splitPieces(source).find((p) => p.id === 'table-1');
  const lines = table.markdown.split('\n');
  assert.equal(lines.length, 5);
  assert.equal(lines[0], '| Plan | Price | Best for |');
});

test('section runs until the next heading of same or higher level', () => {
  const section = splitPieces(source).find((p) => p.id === 'section-1');
  assert.ok(section.markdown.startsWith('### Steps'));
  assert.ok(section.markdown.includes('```python'));
  assert.ok(section.markdown.endsWith('> A short quote line.'));
});

test('code piece is the fenced block', () => {
  const code = splitPieces(source).find((p) => p.id === 'code-1');
  assert.equal(code.markdown, '```python\ndef hello(name):\n    return f"Hello, {name}!"\n```');
});

test('plain paragraph gives a single piece', () => {
  assert.deepEqual(splitPieces('Just one paragraph.').map((p) => p.id), ['all']);
});

test('empty input gives no pieces', () => {
  assert.deepEqual(splitPieces('   \n '), []);
});

test('numbers tables and truncates long headers', () => {
  const md = '| A | B |\n|---|---|\n| 1 | 2 |\n\ntext\n\n| A very long column header | Another very long header |\n|---|---|\n| x | y |\n\n```\none\n```';
  const pieces = splitPieces(md);
  assert.deepEqual(pieces.map((p) => p.label), [
    'Whole reply',
    'Table 1: A · B',
    'Table 2: A very long column header · Another very…',
    'Code: text (1 line)',
  ]);
});
```

- [ ] **Step 2: Run `node --test test/pieces.test.js`.** Expected: FAIL.
- [ ] **Step 3: Implement `src/core/pieces.js`** per the rules.
- [ ] **Step 4: Run `node --test test/pieces.test.js`.** Expected: all pass.
- [ ] **Step 5: Commit** with `git add -A && git commit -m "feat(core): split markdown into pickable pieces"`.

---

### Task 4: Site HTML → Markdown (`src/core/html-to-markdown.js`)

**Files:**
- Create: `src/core/html-to-markdown.js`
- Test: `test/html-to-markdown.test.js`

**Interfaces:**
- Produces: `htmlToMarkdown(html: string): string` (trimmed Markdown)

**Rules (Turndown + `turndown-plugin-gfm`):**
- Options: `headingStyle: 'atx'`, `codeBlockStyle: 'fenced'`, `bulletListMarker: '-'`, `emDelimiter: '*'`, `strongDelimiter: '**'`.
- `remove(['button', 'svg', 'style', 'script', 'noscript', 'nav', 'meta', 'title'])`.
- Custom rule **pre**, which overrides the default. For any `PRE`, find the first descendant `CODE`. If there is none, use the `PRE` itself. Language comes from a `language-xxx` class on that `CODE`. Output is fenced: `` ```lang\n<textContent with trailing newlines trimmed>\n``` ``.
- Custom rule **language label** (removes the stray "python" label on Claude web without deleting real content). It matches only a `DIV` or `SPAN` that:
  - has no element children, and its trimmed text matches `/^[\w+#-]{1,20}$/`;
  - has no ancestor among `P, LI, TD, TH, H1–H6, A, CODE, PRE, STRONG, EM, BLOCKQUOTE`;
  - has, within 3 ancestor levels, a closest ancestor containing a `pre`, and that ancestor contains **exactly one** `pre code[class*="language-"]`, whose language equals the text case-insensitively.
  Replacement: `''`.
- Custom rule **KaTeX**. An element with class `katex-display` becomes `$$\n<tex>\n$$`. An element with class `katex` (not inside `katex-display`) becomes `$<tex>$`. `<tex>` is the `annotation[encoding="application/x-tex"]` text.
- Custom rule **list item**, replacing Turndown's default. Use `'- '` for bullets and `'N. '` for ordered items, with a single space. Nested content is indented by the marker's width. Item content is trimmed. Paragraphs inside an item don't add blank lines between items.
- After conversion, collapse 3+ newlines into 2 and trim.

- [ ] **Step 1: Write the failing test `test/html-to-markdown.test.js`**

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { htmlToMarkdown } = require('../src/core/html-to-markdown');

const read = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
const CODE = '```python\ndef hello(name):\n    return f"Hello, {name}!"\n```';

function commonChecks(md) {
  assert.match(md, /^## Pricing comparison$/m);
  assert.match(md, /Here is a \*\*quick summary\*\* of the three plans, with `inline code` and a \[link\]\(https:\/\/example\.com\)\./);
  assert.match(md, /^\| Plan \| Price \| Best for \|$/m);
  assert.match(md, /^\| Free \| \$0 \| Trying the product out for a few days before deciding whether it is worth paying for \|$/m);
  assert.match(md, /^\| Team \| \$50\/month \| Small teams that need shared workspaces and admin controls \|$/m);
  assert.match(md, /^### Steps$/m);
  assert.match(md, /^1\. Copy the reply$/m);
  assert.match(md, /^2\. Press the shortcut$/m);
  assert.match(md, /^ {3}- nested bullet one$/m);
  assert.match(md, /^3\. Done$/m);
  assert.ok(md.includes(CODE), md);
  assert.match(md, /^> A short quote line\.$/m);
  assert.doesNotMatch(md, /Copy code|Copy to clipboard/);
  assert.doesNotMatch(md, /^python$/m);
  assert.doesNotMatch(md, /rgb\(|style=|class=/);
}

test('ChatGPT web selection becomes clean markdown', () => {
  const md = htmlToMarkdown(read('chatgpt-selection.html'));
  commonChecks(md);
  assert.match(md, /Einstein said \$E = mc\^2\$\./);
});

test('Claude web selection becomes clean markdown', () => {
  commonChecks(htmlToMarkdown(read('claude-web-selection.html')));
});

test('plain span HTML becomes plain text', () => {
  assert.equal(htmlToMarkdown('<meta charset="utf-8"><span>plain</span>'), 'plain');
});

test('language-label rule keeps real words that equal the language', () => {
  const md = htmlToMarkdown('<div><p>Install <code>python</code> first.</p><div>python</div><pre><code class="language-python">x=1</code></pre></div>');
  assert.match(md, /Install `python` first\./);
  assert.ok(md.includes('```python\nx=1\n```'));
  assert.doesNotMatch(md, /^python$/m);
});
```

- [ ] **Step 2: Run `node --test test/html-to-markdown.test.js`.** Expected: FAIL.
- [ ] **Step 3: Implement `src/core/html-to-markdown.js`** per the rules.
- [ ] **Step 4: Run `node --test test/html-to-markdown.test.js`.** Expected: all pass.
- [ ] **Step 5: Commit** with `git add -A && git commit -m "feat(core): convert site html to markdown"`.

---

### Task 5: Terminal drawing → Markdown (`src/core/terminal-repair.js`)

**Files:**
- Create: `src/core/terminal-repair.js`
- Test: `test/terminal-repair.test.js`

**Interfaces:**
- Produces: `repairTerminal(text: string): string`. Markdown blocks are joined by `'\n\n'`, with no trailing newline.

**Algorithm (in order):**
1. Split into lines and `trimEnd` each one. Drop lines whose trimmed text starts with `✻`. Replace a leading `⏺ ` or `⎿ ` (after any indentation) with two spaces, so columns stay aligned.
2. Dedent by the minimum indentation of the non-empty lines.
3. Scan the lines into blocks, checking the rules in this order at each position (blank lines separate blocks):
   - **Box table:** the trimmed line starts with `┌`. Collect lines through the one starting with `└`. A line starting with `│` is a content line: split it on `│`, drop the first and last (empty) parts, and trim each cell. Lines starting with `├` separate rows. The first row is the header. Inside one row, several content lines merge per column by joining the non-empty parts with a space. If there's no `├` between body rows, use the continuation rule from the open table instead.
   - **Open table (agy):** the line contains `│`, and the next line's trimmed text matches `/^─[─┼]*$/` and contains `┼`. The header is this line split on `│`, with cells trimmed. Skip the `─┼─` separator line. Each following line that contains `│` is a row. A row whose first cell is empty is a **continuation**: each of its non-empty cells is appended to the previous row's cell with a space.
   - Both table types output GFM: `| h1 | h2 |`, then `| --- | --- |`, then `| c1 | c2 |`.
   - **Quote:** the trimmed line starts with `▎`, or starts with `│` and contains exactly one `│`. Consecutive quote lines become `> ` plus the text after the marker, trimmed, with lines joined by a space.
   - **List:** the line matches `/^(\s*)([-*•]|\d+[.)])\s+(.*)$/`. Consecutive list lines form one block, and `•` and `*` are written as `-`. Each item keeps its original relative indentation. A non-marker line indented deeper than the current item's marker column (its leading-space count) is a **continuation** and is appended to that item with a space. Items are joined with `'\n'`.
   - **Code:** a run of consecutive non-empty lines (stopping at any table, quote or list start) where the first line's indentation is ≥ 2 **or** the lines have different indentation. Dedent it by its minimum indentation and wrap it in a plain fence (`` ``` `` then the lines then `` ``` ``).
   - **Heading:** a single non-empty line, 60 characters or fewer, not ending in `.,:;!?`, with a blank line (or the start) before it and a blank line (or the end) after it. Output `### <text>`.
   - **Paragraph:** otherwise, consecutive non-empty lines, trimmed and joined with a single space.

- [ ] **Step 1: Write the failing test `test/terminal-repair.test.js`**

```js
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
```

- [ ] **Step 2: Run `node --test test/terminal-repair.test.js`.** Expected: FAIL.
- [ ] **Step 3: Implement `src/core/terminal-repair.js`** per the algorithm.
- [ ] **Step 4: Run `node --test test/terminal-repair.test.js`.** Expected: all pass.
- [ ] **Step 5: Commit** with `git add -A && git commit -m "feat(core): repair terminal-drawn replies into markdown"`.

---

### Task 6: Detection, pipeline and CLI

**Files:**
- Create: `src/core/detect.js`, `src/core/pipeline.js`, `bin/convert.js`
- Test: `test/detect.test.js`, `test/pipeline.test.js`, `test/cli.test.js`

**Interfaces:**
- Consumes: `renderHtml`, `splitPieces`, `htmlToMarkdown`, `repairTerminal` (Tasks 2–5).
- Produces:
  - `detectSource({ text?: string, html?: string }): 'ours'|'empty'|'terminal'|'html'|'markdown'`
  - `prepare({ text?: string, html?: string }): { source, markdown: string, pieces: Piece[], error?: string }`
  - `buildOutput(piece: Piece, opts?: { medium?: boolean }): { html: string|null, text: string, imageTableMarkdown?: string }`
  - CLI: `node bin/convert.js [--text FILE] [--html FILE] [--piece ID] [--medium] [--out markdown|html|pieces]`. `--out` defaults to `html`, `--piece` defaults to `all`. `pieces` prints `JSON.stringify(pieces.map(({id,kind,label}) => ({id,kind,label})), null, 2)`. If the piece id is unknown, exit with code 2.

**Rules:**
- `detectSource`, checked in this order:
  1. `html` contains `data-clean-paste="1"` → `'ours'`.
  2. Both trimmed values are empty → `'empty'`.
  3. Let `t = text.replace(/^```[\s\S]*?^```/gm, '')` (ignore fenced code, so file trees like `├──` in Markdown don't count). If `t` matches `/[┌└├┼]|^\s*[⏺▎⎿]/m`, **or** `text` has at least 2 non-empty lines and every non-empty line starts with at least 2 spaces → `'terminal'`.
  4. `html` contains a tag from `h1-h6, p, table, ul, ol, li, pre, code, strong, b, em, a, blockquote` → `'html'`.
  5. Otherwise → `'markdown'`.
- `prepare` picks the Markdown by source. For `ours` and `markdown` it's `text`. For `html` it's `htmlToMarkdown(html)`. For `terminal` it's `repairTerminal(text)`. For `empty` it's `''`, with pieces `[]`. Never set an `error` key unless there was an error (tests use strict `deepEqual`). If a converter throws, the result is `{ source: 'markdown', markdown: text, pieces: splitPieces(text), error: e.message }`.
- `buildOutput`:
  - With `medium` true and `piece.kind === 'table'`, return `{ html: null, text: piece.markdown, imageTableMarkdown: piece.markdown }`.
  - Otherwise return `{ html: renderHtml(piece.markdown, { tables: medium ? 'text' : 'html' }), text: piece.markdown }`.

- [ ] **Step 1: Write `test/detect.test.js`**

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { detectSource } = require('../src/core/detect');

const read = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');

test('recognises our own output', () => {
  assert.equal(detectSource({ text: '**x**', html: '<div data-clean-paste="1"><strong>x</strong></div>' }), 'ours');
});
test('empty clipboard', () => {
  assert.equal(detectSource({ text: '  \n', html: '' }), 'empty');
  assert.equal(detectSource({}), 'empty');
});
test('terminal drawings', () => {
  assert.equal(detectSource({ text: read('claude-code-terminal.txt') }), 'terminal');
  assert.equal(detectSource({ text: read('agy-terminal.txt') }), 'terminal');
});
test('box characters inside fenced code are still markdown', () => {
  assert.equal(detectSource({ text: '## Tree\n\n```\nsrc\n├── a.js\n└── b.js\n```' }), 'markdown');
});
test('indented terminal text without tables is terminal', () => {
  assert.equal(detectSource({ text: '  Steps\n\n  1. One\n      • two' }), 'terminal');
});
test('terminal wins over html from terminals that also copy html', () => {
  assert.equal(detectSource({ text: read('claude-code-terminal.txt'), html: '<pre>x</pre>' }), 'terminal');
});
test('site html', () => {
  assert.equal(detectSource({ text: 'whatever', html: read('chatgpt-selection.html') }), 'html');
  assert.equal(detectSource({ text: 'whatever', html: read('claude-web-selection.html') }), 'html');
});
test('markdown text', () => {
  assert.equal(detectSource({ text: read('source.md'), html: '' }), 'markdown');
  assert.equal(detectSource({ text: '# Hi', html: '<meta charset="utf-8"><div><span># Hi</span></div>' }), 'markdown');
});
```

- [ ] **Step 2: Write `test/pipeline.test.js`**

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { prepare, buildOutput } = require('../src/core/pipeline');

const read = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
const source = read('source.md');

test('markdown input passes through', () => {
  const r = prepare({ text: source, html: '' });
  assert.equal(r.source, 'markdown');
  assert.equal(r.markdown, source);
  assert.equal(r.pieces.length, 4);
});
test('terminal input is repaired', () => {
  const r = prepare({ text: read('agy-terminal.txt') });
  assert.equal(r.source, 'terminal');
  assert.match(r.markdown, /^\| Plan \| Price \| Best for \|$/m);
});
test('html input is converted', () => {
  const r = prepare({ text: 'ignored', html: read('chatgpt-selection.html') });
  assert.equal(r.source, 'html');
  assert.match(r.markdown, /^## Pricing comparison$/m);
});
test('empty input', () => {
  assert.deepEqual(prepare({ text: '', html: '' }), { source: 'empty', markdown: '', pieces: [] });
});
test('buildOutput renders html and keeps markdown text', () => {
  const [all] = prepare({ text: source }).pieces;
  const out = buildOutput(all);
  assert.match(out.html, /<table>/);
  assert.equal(out.text, source);
});
test('medium mode turns tables into text inside larger pieces', () => {
  const [all] = prepare({ text: source }).pieces;
  const out = buildOutput(all, { medium: true });
  assert.doesNotMatch(out.html, /<table/);
  assert.match(out.html, /<pre><code>Plan \| Price/);
});
test('medium mode sends a lone table to the image path', () => {
  const table = prepare({ text: source }).pieces.find((p) => p.kind === 'table');
  assert.deepEqual(buildOutput(table, { medium: true }), {
    html: null, text: table.markdown, imageTableMarkdown: table.markdown,
  });
});
```

- [ ] **Step 3: Write `test/cli.test.js`**

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const run = (args) => execFileSync(process.execPath, ['bin/convert.js', ...args], { cwd: root, encoding: 'utf8' });

test('cli repairs terminal text to markdown', () => {
  const out = run(['--text', 'test/fixtures/agy-terminal.txt', '--out', 'markdown']);
  assert.match(out, /^\| Plan \| Price \| Best for \|$/m);
});
test('cli lists pieces as json', () => {
  const pieces = JSON.parse(run(['--text', 'test/fixtures/source.md', '--out', 'pieces']));
  assert.deepEqual(pieces.map((p) => p.id), ['all', 'table-1', 'section-1', 'code-1']);
});
test('cli renders html for a chosen piece', () => {
  const out = run(['--html', 'test/fixtures/claude-web-selection.html', '--piece', 'table-1']);
  assert.match(out, /^<div data-clean-paste="1"><table>/);
});
test('cli exits 2 for unknown piece', () => {
  const r = spawnSync(process.execPath, ['bin/convert.js', '--text', 'test/fixtures/source.md', '--piece', 'nope'], { cwd: root });
  assert.equal(r.status, 2);
});
```

- [ ] **Step 4: Run `npm test`.** Expected: the new tests FAIL.
- [ ] **Step 5: Implement `src/core/detect.js`, `src/core/pipeline.js` and `bin/convert.js`** (with a `#!/usr/bin/env node` shebang).
- [ ] **Step 6: Run `npm test`.** Expected: all pass.
- [ ] **Step 7: Commit** with `git add -A && git commit -m "feat(core): detect clipboard source, pipeline and cli"`.

---

### Task 7: App logic: settings, keystroke, paste flow

**Files:**
- Create: `src/app/settings.js`, `src/app/keystroke.js`, `src/app/paste-flow.js`
- Test: `test/settings.test.js`, `test/keystroke.test.js`, `test/paste-flow.test.js`

None of these three files may `require('electron')`. Electron objects are passed in.

**Interfaces:**
- Consumes: `prepare`, `buildOutput` (Task 6).
- Produces:
  - `defaultSettings(platform): { shortcut: string, medium: false, openAtLogin: false }`. The shortcut is `'Control+Command+V'` on darwin and `'Control+Alt+Shift+V'` everywhere else.
  - `loadSettings(dir, platform = process.platform)` reads `<dir>/settings.json` and merges it over the defaults. A missing or corrupt file gives the defaults.
  - `saveSettings(dir, settings)` writes pretty JSON to `<dir>/settings.json`, creating `dir` if needed.
  - `pasteCommand(platform): { cmd, args }`. Throws `Error('Unsupported platform: <p>')` on anything other than darwin or win32.
  - `pasteCommand` waits (up to 2 s) until the user has released all modifier keys, then presses Cmd+V / Ctrl+V. Exact values are in the test below.
  - `sendPaste(platform = process.platform, execFileImpl = require('node:child_process').execFile): Promise<void>` calls `execFileImpl(cmd, args, { windowsHide: true, timeout: 10000 }, cb)`; `windowsHide` stops PowerShell from opening a console window that would steal focus. Rejects when the command fails.
  - `runPasteFlow(deps): Promise<'empty'|'cancelled'|'pasted'|'copied'>`, where deps is `{ clipboard: {readText(), readHTML(), write(data)}, showPicker(pieces, medium) → Promise<{id, medium}|null>, sendPaste() → Promise, renderTableImage(markdown) → Promise<image>, notify(message), settings, saveSettings(settings), platform }`.

**`runPasteFlow` steps:**
1. Read `text` and `html` and call `prepare`. If the result has `error`, `notify('Could not convert — pasting the original text')` and continue. With no pieces, call `notify('Nothing to paste — copy something first')` and return `'empty'`.
2. With more than one piece, call `choice = await showPicker(pieces.map(({id,kind,label}) => ({id,kind,label})), settings.medium)`. With one piece, `choice = { id: 'all', medium: settings.medium }`. A `null` choice returns `'cancelled'`.
3. If `choice.medium !== settings.medium`, call `saveSettings({ ...settings, medium: choice.medium })`.
4. `out = buildOutput(piece, { medium: choice.medium })`. If `out.imageTableMarkdown`, call `clipboard.write({ image: await renderTableImage(out.imageTableMarkdown) })` (image **only**: if text is also present, Medium may paste the text instead). If `renderTableImage` rejects or returns an image whose `isEmpty?.()` is true, fall back to `buildOutput({ ...piece, kind: 'all' }, { medium: true })` (table as text) and `notify('Could not draw the table image — pasted it as text')`. Otherwise call `clipboard.write({ html: '<meta charset="utf-8">' + out.html, text: out.text })`.
5. `await sendPaste()` and return `'pasted'`. If it rejects, call `notify('Formatted — press Cmd+V to paste')` (`Ctrl+V` when the platform is not darwin) and return `'copied'`.

- [ ] **Step 1: Write `test/settings.test.js`**

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { defaultSettings, loadSettings, saveSettings } = require('../src/app/settings');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cp-settings-'));

test('platform defaults', () => {
  assert.deepEqual(defaultSettings('darwin'), { shortcut: 'Control+Command+V', medium: false, openAtLogin: false });
  assert.equal(defaultSettings('win32').shortcut, 'Control+Alt+Shift+V');
});
test('missing file gives defaults', () => {
  assert.deepEqual(loadSettings(tmp(), 'darwin'), defaultSettings('darwin'));
});
test('round trip', () => {
  const dir = path.join(tmp(), 'nested');
  saveSettings(dir, { shortcut: 'Control+Command+V', medium: true, openAtLogin: false });
  assert.equal(loadSettings(dir, 'darwin').medium, true);
});
test('corrupt file gives defaults', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'settings.json'), '{nope');
  assert.deepEqual(loadSettings(dir, 'win32'), defaultSettings('win32'));
});
```

- [ ] **Step 2: Write `test/keystroke.test.js`**

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pasteCommand, sendPaste } = require('../src/app/keystroke');

test('mac waits for modifiers to be released, then sends Cmd+V via System Events', () => {
  assert.deepEqual(pasteCommand('darwin'), {
    cmd: 'osascript',
    args: [
      '-l', 'JavaScript', '-e',
      'ObjC.import("CoreGraphics"); for (let i = 0; i < 100 && ($.CGEventSourceFlagsState(1) & 0x1E0000); i++) delay(0.02); Application("System Events").keystroke("v", { using: "command down" });',
    ],
  });
});
test('windows waits for modifiers to be released, then sends Ctrl+V', () => {
  assert.deepEqual(pasteCommand('win32'), {
    cmd: 'powershell.exe',
    args: [
      '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command',
      "Add-Type -AssemblyName System.Windows.Forms; $i=0; while ([System.Windows.Forms.Control]::ModifierKeys -ne 'None' -and $i -lt 100) { Start-Sleep -Milliseconds 20; $i++ }; [System.Windows.Forms.SendKeys]::SendWait('^v')",
    ],
  });
});
test('other platforms throw', () => {
  assert.throws(() => pasteCommand('linux'), /Unsupported platform: linux/);
});
test('sendPaste runs the command hidden and propagates failure', async () => {
  const calls = [];
  await sendPaste('darwin', (cmd, args, opts, cb) => { calls.push([cmd, args, opts]); cb(null); });
  assert.equal(calls[0][0], 'osascript');
  assert.equal(calls[0][2].windowsHide, true);
  await assert.rejects(sendPaste('darwin', (c, a, o, cb) => cb(new Error('not allowed'))), /not allowed/);
});
```

- [ ] **Step 3: Write `test/paste-flow.test.js`**

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runPasteFlow } = require('../src/app/paste-flow');

const source = fs.readFileSync(path.join(__dirname, 'fixtures/source.md'), 'utf8');

function harness({ text = '', html = '', pick = null, medium = false, pasteFails = false } = {}) {
  const log = { writes: [], notes: [], pickerCalls: [], saved: [], pastes: 0, images: [] };
  const deps = {
    clipboard: { readText: () => text, readHTML: () => html, write: (d) => log.writes.push(d) },
    showPicker: async (pieces, m) => { log.pickerCalls.push([pieces, m]); return pick; },
    sendPaste: async () => { log.pastes++; if (pasteFails) throw new Error('denied'); },
    renderTableImage: async (md) => { log.images.push(md); return { fake: 'image' }; },
    notify: (m) => log.notes.push(m),
    settings: { shortcut: 'Control+Command+V', medium, openAtLogin: false },
    saveSettings: (s) => log.saved.push(s),
    platform: 'darwin',
  };
  return { deps, log };
}

test('empty clipboard notifies and stops', async () => {
  const { deps, log } = harness();
  assert.equal(await runPasteFlow(deps), 'empty');
  assert.match(log.notes[0], /Nothing to paste/);
  assert.equal(log.writes.length, 0);
});

test('single piece skips the picker and pastes', async () => {
  const { deps, log } = harness({ text: 'Some **bold** text' });
  assert.equal(await runPasteFlow(deps), 'pasted');
  assert.equal(log.pickerCalls.length, 0);
  assert.match(log.writes[0].html, /^<meta charset="utf-8"><div data-clean-paste="1">/);
  assert.match(log.writes[0].html, /<strong>bold<\/strong>/);
  assert.equal(log.writes[0].text, 'Some **bold** text');
  assert.equal(log.pastes, 1);
});

test('empty table image falls back to text', async () => {
  const { deps, log } = harness({ text: source, pick: { id: 'table-1', medium: true } });
  deps.renderTableImage = async () => ({ isEmpty: () => true });
  assert.equal(await runPasteFlow(deps), 'pasted');
  assert.match(log.writes[0].html, /<pre><code>Plan \| Price/);
  assert.match(log.notes.join('\n'), /as text/);
});

test('multi piece uses the picker choice', async () => {
  const { deps, log } = harness({ text: source, pick: { id: 'table-1', medium: false } });
  assert.equal(await runPasteFlow(deps), 'pasted');
  assert.deepEqual(log.pickerCalls[0][0].map((p) => p.id), ['all', 'table-1', 'section-1', 'code-1']);
  assert.equal(log.pickerCalls[0][0][0].markdown, undefined);
  assert.match(log.writes[0].html, /<table>/);
  assert.doesNotMatch(log.writes[0].html, /Steps/);
});

test('cancel does nothing', async () => {
  const { deps, log } = harness({ text: source, pick: null });
  assert.equal(await runPasteFlow(deps), 'cancelled');
  assert.equal(log.writes.length, 0);
  assert.equal(log.pastes, 0);
});

test('medium table goes to image and setting is saved', async () => {
  const { deps, log } = harness({ text: source, pick: { id: 'table-1', medium: true } });
  assert.equal(await runPasteFlow(deps), 'pasted');
  assert.ok(log.images[0].startsWith('| Plan |'));
  assert.deepEqual(log.writes[0].image, { fake: 'image' });
  assert.equal(log.writes[0].text, undefined);
  assert.equal(log.writes[0].html, undefined);
  assert.equal(log.saved[0].medium, true);
});

test('paste failure leaves formatted clipboard and tells the user', async () => {
  const { deps, log } = harness({ text: 'Some **bold** text', pasteFails: true });
  assert.equal(await runPasteFlow(deps), 'copied');
  assert.equal(log.writes.length, 1);
  assert.match(log.notes[0], /press Cmd\+V/);
});
```

- [ ] **Step 4: Run `npm test`.** Expected: the new tests FAIL.
- [ ] **Step 5: Implement the three modules.**
- [ ] **Step 6: Run `npm test`.** Expected: all pass.
- [ ] **Step 7: Commit** with `git add -A && git commit -m "feat(app): settings, paste keystroke and paste flow"`.

---

### Task 8: Electron shell: icons, table image, picker, main, self-test

**Files:**
- Create: `scripts/make-icons.js`, `assets/trayTemplate.png`, `assets/trayTemplate@2x.png`, `assets/tray-win.png`, `build/icon.png` (generated), `src/app/table-image.js`, `src/app/picker/picker.html`, `src/app/picker/picker.js`, `src/app/picker/preload.js`, `src/app/main.js`

**Interfaces:**
- Consumes: everything in `src/app/*.js` and `src/core/pipeline.js`.
- Produces:
  - `renderTableImage(markdown): Promise<Electron.NativeImage>` in `table-image.js`.
  - The picker preload exposes `window.picker = { onData(cb), choose(id, medium), cancel() }`. IPC channels: `picker:data` (main → renderer, payload `{ pieces: [{id,kind,label}], medium }`), `picker:choose` (renderer → main, `{ id, medium }`) and `picker:cancel`.

**Requirements:**
- **`scripts/make-icons.js`**: no dependencies; use `node:zlib` to write RGBA PNGs.
  - Tray template icons are 16×16 and 32×32, black with alpha (a simple clipboard glyph: board outline plus clip). macOS treats `*Template.png` as a template image.
  - `assets/tray-win.png` is 32×32 light grey (`#E5E7EB`) so it shows on dark taskbars.
  - `build/icon.png` is 512×512: a rounded square in `#4F46E5` with a white clipboard glyph.
  - Run it via `npm run icons` and commit the PNGs.
- **`table-image.js`**:
  - Create a hidden `BrowserWindow` with `{ show: false, width: 1200, height: 800, webPreferences: { offscreen: false } }` and use `useContentSize`.
  - Load a `data:text/html` page that holds `renderHtml(markdown)` styled with white background, 15px system-ui font, `border-collapse: collapse`, `1px solid #d0d7de` cell borders, `6px 12px` padding and a `#f6f8fa` header row.
  - Page CSS includes `body{margin:0;padding:1px}`. Load with `'data:text/html;charset=utf-8,' + encodeURIComponent(page)`.
  - Get the table's bounding rect with `executeJavaScript`, call `win.setContentSize(ceil(w) + 2, ceil(h) + 2)`, wait one frame (~50 ms), then `capturePage()`; destroy the window (in `finally`) and return the image.
- **Picker window** (created in `main.js`):
  - Frameless, `width: 460`, height `min(9, n) * 40 + 70`, not resizable, `alwaysOnTop`, `skipTaskbar`, `show: false`, `contextIsolation: true`, `nodeIntegration: false`, with the preload set.
  - Centre it on the display nearest `screen.getCursorScreenPoint()`.
  - Rows show `1`–`9` hints. ↑/↓ move the selection. Enter, a click or a digit chooses. `M` toggles Medium mode, and the footer shows its state. Esc or losing focus (`blur`) cancels.
  - Light and dark styles come from `prefers-color-scheme`.
  - `showPicker` returns a Promise that settles once per show.
  - The picker window is **created once and hidden/shown**, never closed.
  - Focus on show: `picker.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`, `picker.setAlwaysOnTop(true, 'pop-up-menu')`, then on macOS `app.focus({ steal: true })`, then `picker.show(); picker.focus()`. Ignore `blur` for the first 300 ms after showing.
  - On a choice the picker hides itself immediately. On cancel (Esc or blur) it hides and on macOS calls `app.hide()` so focus goes back to the previous app.
- **`main.js`**:
  - `app.on('window-all-closed', () => {})` so the tray app never quits when a window closes. Keep `tray` and `picker` in module-scope variables (no garbage collection).
  - On Windows call `app.setAppUserModelId('com.akshatgg.cleanpaste')` at startup (needed for notifications).
  - Handle `--self-test` **before** taking the single-instance lock.
  - `app.requestSingleInstanceLock()`, and quit if the lock isn't granted.
  - On macOS: `app.dock?.hide()`. If `systemPreferences.isTrustedAccessibilityClient(false)` is false, call it with `true` once to prompt.
  - Settings load from `app.getPath('userData')`. `app.setLoginItemSettings({ openAtLogin })` follows the setting.
  - Tray: `assets/trayTemplate.png` on macOS and `assets/tray-win.png` on Windows. Tooltip `Clean Paste`. The menu has:
    - `Paste formatted (<shortcut>)`
    - a separator
    - a checkbox `Tables as images (Medium)`
    - a checkbox `Open at login`
    - a separator
    - `How to use…`: a `dialog.showMessageBox` with the 4 usage steps from the README
    - `Quit`
  - The global shortcut is registered with `globalShortcut.register(settings.shortcut, trigger)`. If that fails, notify `Shortcut <x> is taken by another app. Use the tray menu instead.`
  - `trigger` runs:
    1. Ignore the trigger if a flow is already running.
    2. Run `runPasteFlow` with the real clipboard, `showPicker` and `renderTableImage`, `notify` via `new Notification({ title: 'Clean Paste', body })`, settings and save, and `platform: process.platform`.
    3. Its `sendPaste` wrapper: unregister the shortcut. If the picker was shown, call `app.hide()` on macOS and wait 150 ms. Then wait 100 ms (the keystroke command itself waits for modifier keys to be released), call `keystroke.sendPaste()`, and re-register the shortcut after 400 ms (in a `finally`).
    - When the flow is started from the **tray menu on Windows**, focus is on the taskbar, so use a `sendPaste` that rejects immediately (the flow then notifies "press Ctrl+V"). On macOS the tray menu does not take focus, so paste normally.
    - main's `saveSettings` wrapper updates the in-memory settings object and the tray checkbox state, then calls `settings.saveSettings(userData, s)`.
    4. Any thrown error is notified with its message and the flow is released.
- **Self-test mode:** `electron . --self-test <file>` creates no tray and registers no shortcut.
  - It writes the file's text to the clipboard with `clipboard.writeText` and runs `runPasteFlow` with `showPicker` resolving `{ id: 'all', medium: false }` and `sendPaste` resolving immediately.
  - It checks that `clipboard.readHTML()` contains `data-clean-paste="1"` and `<table>`.
  - It then calls `renderTableImage` on the first table piece and checks that `getSize()` has both dimensions above 0.
  - It prints `SELFTEST OK html=<len> image=<w>x<h>` and calls `app.exit(0)`. On failure it prints `SELFTEST FAIL <reason>` and calls `app.exit(1)`.

#### Task 8 review fix: Electron 45 async clipboard (BLOCKER)

The pinned Electron (45) changed its clipboard to a W3C-style async API. `clipboard.readText(): Promise<string>`, `clipboard.read(): Promise<ClipboardItem[]>`, `clipboard.write(items: ClipboardItem[]): Promise<void>`, `clipboard.writeText(text): Promise<void>`. **`readHTML` and `write({html,text,image})` no longer exist.** `ClipboardItem` is exported from `require('electron')`; its constructor takes `Record<mime, string | Blob>` and items expose `.types` and `getType(mime) → Promise<Blob>`.

- Create `src/app/clipboard-adapter.js` exporting `createClipboardAdapter(electronClipboard, ClipboardItemClass)`. It returns `{ readText, readHTML, write, writeText }`, all async:
  - `readText()` → `electronClipboard.readText()`.
  - `readHTML()` → first item from `read()` whose `types` include `'text/html'`, `(await item.getType('text/html')).text()`. Returns `''` when there is none or when `read()` rejects.
  - `write({ html, text, image })` → one `new ClipboardItemClass(record)` written with `electronClipboard.write([item])`. `text` → `'text/plain'` string, `html` → `'text/html'` string, `image` (NativeImage) → `'image/png'`: `new Blob([image.toPNG()], { type: 'image/png' })`. Only keys whose value was given are included.
  - `writeText(t)` → `electronClipboard.writeText(t)`.
- `paste-flow.js` must `await` `clipboard.readText()`, `clipboard.readHTML()` and `clipboard.write(...)`. The existing sync fakes keep working, because `await` on a plain value is fine.
- `main.js` (both the real flow and self-test) passes `createClipboardAdapter(clipboard, ClipboardItem)` instead of the raw `clipboard`, and self-test uses `await adapter.writeText(...)` / `await adapter.readHTML()`.
- Test `test/clipboard-adapter.test.js` (verbatim):

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createClipboardAdapter } = require('../src/app/clipboard-adapter');

class FakeItem {
  constructor(rec) { this.rec = rec; this.types = Object.keys(rec); }
  async getType(t) {
    if (!(t in this.rec)) throw new Error('missing ' + t);
    const v = this.rec[t];
    return typeof v === 'string' ? new Blob([v], { type: t }) : v;
  }
}
function fake(items = [], { readFails = false } = {}) {
  const state = { written: null, text: null };
  return {
    state,
    readText: async () => 'plain',
    read: async () => { if (readFails) throw new Error('boom'); return items; },
    write: async (arr) => { state.written = arr; },
    writeText: async (t) => { state.text = t; },
  };
}

test('readHTML returns the text/html payload', async () => {
  const a = createClipboardAdapter(fake([new FakeItem({ 'text/plain': 'x', 'text/html': '<p>x</p>' })]), FakeItem);
  assert.equal(await a.readHTML(), '<p>x</p>');
  assert.equal(await a.readText(), 'plain');
});
test('readHTML is empty when there is no html or read fails', async () => {
  assert.equal(await createClipboardAdapter(fake([new FakeItem({ 'text/plain': 'x' })]), FakeItem).readHTML(), '');
  assert.equal(await createClipboardAdapter(fake([], { readFails: true }), FakeItem).readHTML(), '');
});
test('write puts html and text in one item', async () => {
  const cb = fake();
  await createClipboardAdapter(cb, FakeItem).write({ html: '<p>x</p>', text: 'x' });
  assert.equal(cb.state.written.length, 1);
  const [item] = cb.state.written;
  assert.deepEqual([...item.types].sort(), ['text/html', 'text/plain']);
  assert.equal(await (await item.getType('text/html')).text(), '<p>x</p>');
});
test('write image only as png', async () => {
  const cb = fake();
  await createClipboardAdapter(cb, FakeItem).write({ image: { toPNG: () => Buffer.from([1, 2, 3]) } });
  const [item] = cb.state.written;
  assert.deepEqual(item.types, ['image/png']);
  const blob = await item.getType('image/png');
  assert.equal(blob.type, 'image/png');
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [1, 2, 3]);
});
test('writeText delegates', async () => {
  const cb = fake();
  await createClipboardAdapter(cb, FakeItem).writeText('hi');
  assert.equal(cb.state.text, 'hi');
});
```

- After the fix, `npm run self-test` must print `SELFTEST OK …` and exit 0. Also check on macOS with `osascript -e 'the clipboard as «class HTML»' | head -c 200` right after self-test: it should show hex-encoded HTML, which proves the `public.html` flavour was written.

- [ ] **Step 1: Write `scripts/make-icons.js`, run `npm run icons`, and check the 4 PNGs exist.**
- [ ] **Step 2: Implement `table-image.js`, the picker files and `main.js`.**
- [ ] **Step 3: Run `npm test`.** Expected: all pass, with no regressions.
- [ ] **Step 4: Run `npm run self-test`.** Expected: stdout contains `SELFTEST OK html=` and the exit code is 0.
- [ ] **Step 5: Commit** with `git add -A && git commit -m "feat(app): tray app, picker window and table images"`.

---

### Task 9: Packaging and README

**Files:**
- Modify: `package.json` (add a `"build"` section)
- Create: `README.md`

**Requirements:**
- `package.json` `"build"` section:

```json
{
  "appId": "com.akshatgg.cleanpaste",
  "productName": "Clean Paste",
  "directories": { "output": "dist" },
  "files": ["src/**/*", "assets/**/*", "package.json"],
  "mac": {
    "category": "public.app-category.productivity",
    "target": [{ "target": "dmg", "arch": ["arm64", "x64"] }, { "target": "zip", "arch": ["arm64", "x64"] }],
    "icon": "build/icon.png",
    "extendInfo": {
      "LSUIElement": true,
      "NSAppleEventsUsageDescription": "Clean Paste presses Cmd+V for you after formatting."
    }
  },
  "win": {
    "target": [{ "target": "nsis", "arch": ["x64"] }],
    "icon": "build/icon.png",
    "signAndEditExecutable": false
  },
  "nsis": { "oneClick": true, "perMachine": false }
}
```

- `README.md` (plain, friendly English) covers:
  1. What it does: one paragraph.
  2. Install on Mac. Open the dmg and drag the app to Applications. The app is unsigned: open it once, then go to System Settings → Privacy & Security and click **Open Anyway** (right-click → Open no longer works on macOS 15+). Then allow it under Privacy & Security → **Accessibility**, and accept the **Automation → System Events** prompt; both are needed to press Cmd+V for you. After installing a new build, Accessibility may need to be re-granted.
  3. Install on Windows. Run the installer. If SmartScreen appears, choose More info → Run anyway.
  4. How to use:
     - Copy with `/copy` in Claude Code or agy, or the Copy button on ChatGPT or Claude. Mouse selection works too.
     - Press `Ctrl+Cmd+V` on Mac or `Ctrl+Alt+Shift+V` on Windows.
     - Pick a piece, or press Enter for the whole reply.
     - Medium mode.
  5. Accuracy table, the same as the spec.
  6. Changing the shortcut: edit `settings.json` in the app data folder (give the macOS and Windows paths) and restart.
  7. Developing: `npm install`, `npm test`, `npm start`, `npm run self-test`, `npm run dist:mac`, `npm run dist:win`, and `node bin/convert.js --help`-style usage examples.
- [ ] **Step 1: Add the build config and write the README.**
- [ ] **Step 2: Run `npm run dist:mac`.** Expected: `dist/` contains `Clean Paste-0.1.0-arm64.dmg` and the x64 dmg. Then run `codesign --verify --deep "dist/mac-arm64/Clean Paste.app"`. If it fails (the app would show as "damaged"), add `"identity": "-"` (ad-hoc signing) to the `mac` build config and rebuild.
- [ ] **Step 3: Run `npm run dist:win`.** Expected: `dist/Clean Paste Setup 0.1.0.exe`. If it fails because Wine is missing, record the exact error in the README under "Building for Windows" and say it must be built on a Windows machine with `npm run dist:win`.
- [ ] **Step 4: Run `npm test`** one final time. Expected: all pass.
- [ ] **Step 5: Commit** with `git add -A && git commit -m "build: packaging for mac and windows, readme"`.

---

### Task 10: Code-review fixes

A Claude code review of Tasks 1–9 found the issues below. Fix them all. Add the tests **verbatim** as new `test(...)` blocks appended to the named existing test files, so that no existing test is changed or removed (except the one `pasteCommand('darwin')` expectation, which is replaced as shown).

**Files:** `src/core/terminal-repair.js`, `src/core/detect.js`, `src/core/html-to-markdown.js`, `src/core/pieces.js`, `src/core/pipeline.js`, `src/core/render.js`, `src/app/keystroke.js`, `src/app/picker-window.js`, `src/app/main.js`, `package.json`, `README.md`, and the tests named below.

#### Fix rules

1. **Terminal dedent (BLOCKER).** In `repairTerminal`:
   - Normalise `\r\n?` to `\n` first.
   - Strip a leading `●` marker exactly like `⏺` (Claude Code on Windows draws `●`).
   - Compute `minIndent` over non-empty lines, skipping the first line when its indent is 0 and skipping lines matching `/^> /`. Use `reduce`, not `Math.min(...arr)`, because a large spread overflows the stack.
   - Dedent each line by `Math.min(ownIndent, minIndent)`.
2. **Detection (BLOCKER).** In `detectSource`, after the `ours`/`empty` checks:
   - If `html` contains a tag from `h1-h6, p, table, ul, ol, li, strong, b, em, a, blockquote`, return `'html'`. Here `pre`/`code`/`span`/`div` alone do NOT count, so terminals that copy `<pre>` still go through the terminal check.
   - Then the terminal check, applied to text with **all code removed using `marked.lexer`** (drop every `code` token, including ones inside list items; joining the `raw` of the remaining top-level tokens is fine for nested items if you walk `tokens` recursively). The check uses the regex `/^\s*[┌└├│▎⏺●⎿]|┼/m`.
   - The uniform-indent rule runs on that same code-stripped text, and skips the first line when its indent is 0.
   - Keep `'markdown'` as the default.
3. **Pipes in table cells.**
   - Terminal tables: escape `|` as `\|` inside cell text when writing GFM.
   - HTML: add a turndown rule for `TD`/`TH` (or post-process cells) so that a literal `|` in cell content becomes `\|`.
4. **Google Docs HTML.**
   - A `B` or `STRONG` with `id` starting `docs-internal-guid`, or an inline style containing `font-weight:normal` (ignore spaces), returns just its content (no `**`).
   - A `SPAN` whose style has `font-weight:700` or `font-weight:bold` becomes `**content**` (skip it when the content is whitespace).
   - Likewise `font-style:italic` → `*content*`.
5. **No blank-line collapse inside code.** The final `\n{3,}` → `\n\n` collapse in `htmlToMarkdown` must not touch text inside fenced code blocks.
6. **Lone table/code.** In `splitPieces`, skip a table or code piece whose trimmed `raw` equals the trimmed input. When the input's only non-space top-level token is a table, the `all` piece gets `kind: 'table'`; when it is code, `kind: 'code'`. The label stays `'Whole reply'`.
7. **CRLF.** `prepare()` normalises `text` with `text.replace(/\r\n?/g, '\n')` before anything else.
8. **Unsafe URLs.** In `render.js`, links and images whose href/src does not match `/^(https?:|mailto:|#|\/)/i` render as plain escaped text: the link text, or the alt text for images.
9. **Picker labels are plain text.** Strip inline Markdown from section/table labels: `` ` ``, `**`, `__`, `*`, `_` emphasis markers, and `[text](url)` → `text`.
10. **macOS keystroke without System Events.** Use CoreGraphics key events through the JXA ObjC bridge; this needs Accessibility only, with no Automation prompt. This replaces the darwin test expectation.
11. **Picker robustness** (`picker-window.js`):
    - After `show`, add `setTimeout(() => { if (pendingResolve && !win.isFocused()) cancelActive(); }, 300)`, so a picker that never got focus can't jam the app.
    - `win.webContents.on('will-navigate', e => e.preventDefault())` and `win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))`.
    - Add `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'">` to `picker.html`.
12. **main.js hardening:**
    - Wrap `globalShortcut.register` in try/catch, so an invalid accelerator also triggers the "Shortcut … is taken" notification.
    - Add a `second-instance` handler that notifies `Clean Paste is already running — use the menu bar / tray icon.`
    - On Windows, `tray.on('click', () => tray.popUpContextMenu())`.
    - Set the quitting flag on `app.on('session-end')` as well as `before-quit`.
    - Prompt for Accessibility only when not trusted **and** the setting `accessibilityPrompted` is not true; then save `accessibilityPrompted: true`. This is a new key, added by main.js on save; `defaultSettings` stays unchanged.
13. **Windows build without NSIS.**
    - On Apple Silicon, electron-builder's `makensis` cannot run (spawn error -86). Add a `zip` target for win x64 next to `nsis`, and make the script `"dist:win": "electron-builder --win zip"`.
    - Keep `nsis` buildable on Windows with a new script `"dist:win-installer": "electron-builder --win nsis"`.
    - The README explains both: the zip is portable (unzip, run `Clean Paste.exe`), and the installer must be built on Windows.

#### Tests to append (verbatim)

`test/terminal-repair.test.js`:
```js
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
```

`test/detect.test.js`:
```js
test('web html with a tree code block stays html', () => {
  assert.equal(detectSource({ text: 'Layout\nsrc/\n├── core/', html: '<p>Layout</p><pre><code>src/\n├── core/</code></pre>' }), 'html');
});
test('tilde fences and fences inside lists are ignored', () => {
  assert.equal(detectSource({ text: '## Tree\n\n~~~\nsrc\n├── a.js\n~~~' }), 'markdown');
  assert.equal(detectSource({ text: '1. Layout:\n   ```\n   src\n   └── a.js\n   ```' }), 'markdown');
});
test('windows claude code marker is terminal', () => {
  assert.equal(detectSource({ text: '● Done it.\n  more text here' }), 'terminal');
});
test('terminal copy whose first line has no indent is terminal', () => {
  assert.equal(detectSource({ text: 'Steps\n\n  1. One\n      • two' }), 'terminal');
});
```

`test/html-to-markdown.test.js`:
```js
test('pipes inside html table cells are escaped', () => {
  const md = htmlToMarkdown('<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td><code>a | b</code></td><td>x|y</td></tr></tbody></table>');
  assert.match(md, /^\| `a \\\| b` \| x\\\|y \|$/m);
});
test('google docs wrapper does not add stray bold', () => {
  const md = htmlToMarkdown('<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-abc"><p dir="ltr"><span style="font-weight:700;">Bold</span><span> plain </span><span style="font-style:italic;">it</span></p></b>');
  assert.equal(md, '**Bold** plain *it*');
});
test('blank lines inside code blocks survive', () => {
  assert.equal(htmlToMarkdown('<pre><code>a\n\n\n\nb</code></pre>'), '```\na\n\n\n\nb\n```');
});
```

`test/pieces.test.js`:
```js
test('a lone table is one piece of kind table', () => {
  const pieces = splitPieces('| A | B |\n|---|---|\n| 1 | 2 |\n');
  assert.deepEqual(pieces.map((p) => [p.id, p.kind]), [['all', 'table']]);
});
test('a lone code block is one piece of kind code', () => {
  assert.deepEqual(splitPieces('```js\nx\n```').map((p) => [p.id, p.kind]), [['all', 'code']]);
});
test('labels are plain text', () => {
  const s = splitPieces('# Intro\n\nx\n\n## The `render()` **function**\n\ny').find((p) => p.kind === 'section');
  assert.equal(s.label, 'Section: The render() function');
});
```

`test/pipeline.test.js`:
```js
test('CRLF text is normalised and does not duplicate pieces', () => {
  const r = prepare({ text: '# Title\r\n\r\nBody' });
  assert.equal(r.markdown, '# Title\n\nBody');
  assert.deepEqual(r.pieces.map((p) => p.id), ['all']);
});
test('a lone table in medium mode goes to the image path', () => {
  const [all] = prepare({ text: '| A | B |\n|---|---|\n| 1 | 2 |' }).pieces;
  assert.ok(buildOutput(all, { medium: true }).imageTableMarkdown);
});
```

`test/render.test.js`:
```js
test('unsafe link and image urls are dropped', () => {
  const html = renderHtml('[x](javascript:alert(1)) [y](https://ok.com) ![pic](javascript:z) [m](mailto:a@b.c)');
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /<a href="https:\/\/ok\.com">y<\/a>/);
  assert.match(html, /<a href="mailto:a@b\.c">m<\/a>/);
  assert.match(html, />x /);
  assert.match(html, /pic/);
});
```

`test/keystroke.test.js`: **replace** the body of the `'mac waits for modifiers…'` test's expected args with:
```js
    args: [
      '-l', 'JavaScript', '-e',
      'ObjC.import("CoreGraphics"); for (let i = 0; i < 100 && ($.CGEventSourceFlagsState(1) & 0x1E0000); i++) delay(0.02); const s = $.CGEventSourceCreate(1); for (const down of [true, false]) { const e = $.CGEventCreateKeyboardEvent(s, 9, down); $.CGEventSetFlags(e, 0x100000); $.CGEventPost(0, e); }',
    ],
```
and rename the test to `'mac waits for modifiers to be released, then posts Cmd+V key events'`. Do NOT run this script for real (it would paste into the terminal); its bridge calls were verified separately.

- [ ] **Step 1:** Append the tests; run `npm test` and expect the new tests to FAIL.
- [ ] **Step 2:** Implement fixes 1–13.
- [ ] **Step 3:** `npm test`. Expected: all pass.
- [ ] **Step 4:** `npm run self-test`. Expected: `SELFTEST OK`.
- [ ] **Step 5:** `npm run dist:mac` then `codesign --verify --deep "dist/mac-arm64/Clean Paste.app"`, and `npm run dist:win`. Expected: `dist/Clean Paste-0.1.0-win.zip` exists.
- [ ] **Step 6:** Commit with `git add -A && git commit -m "fix: code review fixes for detection, terminal repair, html, picker and packaging"`.

---

### Task 11: Partial table selections

Users often drag-select **just some rows** of a table in the terminal, without its top border or header separator. Today that produces garbage: Claude Code rows collapse into one paragraph line, and agy rows become a code block. Fix `src/core/terminal-repair.js`. Only change `detect.js` if a test below needs it.

**Rules:**
- **Box table (Claude Code), relaxed start.**
  - A block also starts at a line whose trimmed text starts with `├` or `│` *and* contains at least 2 `│`. A quote line has exactly one `│`, so it is never mistaken for a table.
  - Collect consecutive lines whose trimmed text starts with `┌ ├ │ └`, stopping after a `└` line.
  - Ignore leading and trailing `├`/`┌`/`└` border lines.
  - Rows are delimited by `├` lines when there are any, and the content lines within one row are merged per column, as before.
  - Without a `┌…├` header block, the **first row becomes the header**.
- **Open table (agy) without its `─┼─` separator.**
  - A run of at least 2 consecutive non-empty lines that each contain the same number N ≥ 1 of `│` is a table, provided the first line of the run does not start (trimmed) with `│`.
  - The first row is the header.
  - The existing continuation rule applies: a row whose first cell is empty merges into the previous row.
- All existing tests must still pass. In particular, the quote `│ A short quote line.` stays a quote.

**Tests to append verbatim to `test/terminal-repair.test.js`:**
```js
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
```

- [ ] **Step 1:** Append the tests and run `node --test test/terminal-repair.test.js`. Expected: the new tests FAIL.
- [ ] **Step 2:** Implement the rules.
- [ ] **Step 3:** Run `npm test`. Expected: all pass, including all earlier tests.
- [ ] **Step 4:** Commit with `git add -A && git commit -m "fix(core): repair partial terminal table selections"`.

---

### Task 12: Release pipeline (tag → GitHub Release → Homebrew cask)

Follow the proven pattern of `akshatgg/loupe/.github/workflows/release.yml`, simplified: there are no native helpers and no auto-update manifests.

**Files:**
- Create: `.github/workflows/release.yml`, `.github/workflows/ci.yml`, `scripts/update-cask.js`, `test/update-cask.test.js`, `.gitattributes`
- Modify: `package.json` (artifact names + release scripts), `README.md` (a "Releasing" section)

**Requirements:**
1. **`.gitattributes`:**
   ```
   * text=auto eol=lf
   test/fixtures/** -text
   *.png binary
   ```
   Without it, Windows CI checks out the fixtures with CRLF and the exact-match tests fail.
2. **`package.json` `build`:**
   - `mac.artifactName: "Clean-Paste-${version}-${arch}.${ext}"`. This gives `Clean-Paste-0.1.0-arm64.dmg` and `Clean-Paste-0.1.0-x64.dmg`.
   - `nsis.artifactName: "Clean-Paste-Setup-${version}-x64.${ext}"`.
   - Win zip artifact name: `Clean-Paste-${version}-win-x64.zip`. Set it via a `zip` target-level `artifactName` if supported; otherwise rename it in the workflow.
   - Scripts:
     - `"release:patch": "npm version patch -m \"Release %s\" && git push --follow-tags"`
     - `:minor` and `:major` likewise.
     - `"cask:update": "node scripts/update-cask.js"`.
3. **`scripts/update-cask.js`** exports `renderCask({ version, armSha, intelSha })` and `sha256File(path)`. When run directly, its CLI takes `--version X --dmg-dir DIR --out FILE`. It finds `Clean-Paste-X-arm64.dmg` and `Clean-Paste-X-x64.dmg` anywhere under DIR (recursively), hashes them, and writes the cask. It exits 1 with a clear message if a DMG is missing. `renderCask` throws on a non-64-hex sha or a bad version. The cask text is **exactly**:

```ruby
# Homebrew cask for Clean Paste -- generated by scripts/update-cask.js in
# github.com/akshatgg/clean-paste; edit that, not this file.
#
# Homebrew ADDS com.apple.quarantine to casks by default. The postflight
# clears it, which is the same permission System Settings -> Privacy &
# Security -> Open Anyway grants by hand: the app is ad-hoc signed, not
# notarized (that needs a paid Apple Developer ID).

cask "clean-paste" do
  version "${version}"

  on_arm do
    sha256 "${armSha}"

    url "https://github.com/akshatgg/clean-paste/releases/download/v#{version}/Clean-Paste-#{version}-arm64.dmg"
  end
  on_intel do
    sha256 "${intelSha}"

    url "https://github.com/akshatgg/clean-paste/releases/download/v#{version}/Clean-Paste-#{version}-x64.dmg"
  end

  name "Clean Paste"
  desc "Paste AI answers into Notion, Confluence and Medium with real formatting"
  homepage "https://github.com/akshatgg/clean-paste"

  depends_on macos: :ventura

  app "Clean Paste.app"

  postflight_steps do
    run "/usr/bin/xattr",
        args:         ["-dr", "com.apple.quarantine", "{{appdir}}/Clean Paste.app"],
        must_succeed: false
  end

  uninstall quit: "com.akshatgg.cleanpaste"

  zap trash: [
    "~/Library/Application Support/Clean Paste",
    "~/Library/Preferences/com.akshatgg.cleanpaste.plist",
    "~/Library/Saved Application State/com.akshatgg.cleanpaste.savedState",
  ]
end
```

(`${version}`, `${armSha}` and `${intelSha}` are JS template substitutions. `#{version}` and `{{appdir}}` are literal Ruby/Homebrew text.)

4. **`.github/workflows/ci.yml`:** on push to `main` and on PRs, run `npm ci && npm test` on `ubuntu-latest`, `windows-2022` and `macos-15` (matrix), with Node 22 and `actions/setup-node@v4` npm cache. Set `ELECTRON_SKIP_BINARY_DOWNLOAD: 1`; the unit tests don't need Electron.
5. **`.github/workflows/release.yml`**, modelled on Loupe's:
   - **Triggers:** `on: push: tags: ['v*']` and `workflow_dispatch` with an optional `version` input. `permissions: contents: write`. `concurrency: release`.
   - **`prepare` job** (ubuntu): decide the version. On a tag push the tag must equal `package.json`, or the run fails with the fix-it message. A manual run uses the given version and publishes; a blank version means build-only. Validate the semver regex. On a manual publish, refuse a version that already exists.
   - **`macos` job** (`macos-15`):
     - `npm version <v> --no-git-tag-version --allow-same-version`, then `npm ci`, then `npm test`, then `npx electron-builder --mac dmg --arm64 --x64 --publish never`.
     - Verify both DMGs exist. Mount each one (`hdiutil attach -nobrowse -readonly`) and run `codesign --verify --strict --deep` on `Clean Paste.app`.
     - Upload artifact `macos` with `dist/*.dmg`.
   - **`windows` job** (`windows-2022`):
     - Same version step, then `npm ci`, then `npm test`, then `npx electron-builder --win nsis zip --x64 --publish never`.
     - Verify `dist/Clean-Paste-Setup-<v>-x64.exe` and the win zip exist (rename the zip to `Clean-Paste-<v>-win-x64.zip` if needed).
     - Silent-install the exe with `/S`, check that `%LOCALAPPDATA%/Programs/Clean Paste/Clean Paste.exe` exists, then silent-uninstall.
     - Upload artifact `windows`.
   - **`release` job** (ubuntu, only when publishing):
     - Download the artifacts and verify there are 2 DMGs, 1 exe and 1 zip.
     - On a manual run, write the version back and tag, exactly as Loupe does, but on branch `main`.
     - Publish with `softprops/action-gh-release@v2`, using tag `v<v>`, name `Clean Paste <v>`, all 4 files, `fail_on_unmatched_files: true` and `generate_release_notes: true`.
     - The body has short **Install** notes: the brew command, the Homebrew install one-liner, DMG + Open Anyway, the Accessibility permission, and the Windows exe/zip + SmartScreen "More info → Run anyway". It also has a **How to use** note: copy, then press Ctrl+Cmd+V / Ctrl+Alt+Shift+V.
   - **`homebrew` job** (ubuntu, needs `release`):
     - `node scripts/update-cask.js --version <v> --dmg-dir artifacts --out dist/clean-paste.rb` and upload it as artifact `homebrew-cask`.
     - Then, if the secret `HOMEBREW_TAP_TOKEN` is set, clone `akshatgg/homebrew-tap` with it, copy the file to `Casks/clean-paste.rb`, commit `clean-paste <v>` as `akshatgg <akshatgg@users.noreply.github.com>`, and push. Without the secret, emit a `::warning::` explaining how to update the tap by hand, and exit 0.
6. **README "Releasing" section:**
   - `npm run release:patch` (or `:minor` / `:major`), which bumps, tags and pushes; or Actions → Release → Run workflow.
   - The optional `HOMEBREW_TAP_TOKEN` secret.

**Test `test/update-cask.test.js` (verbatim):**
```js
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
  assert.match(rb, /^cask "clean-paste" do$/m);
  assert.match(rb, /^  version "1\.2\.3"$/m);
  assert.match(rb, new RegExp(`sha256 "${A}"[\\s\\S]*Clean-Paste-#\\{version\\}-arm64\\.dmg`));
  assert.match(rb, new RegExp(`sha256 "${B}"[\\s\\S]*Clean-Paste-#\\{version\\}-x64\\.dmg`));
  assert.match(rb, /app "Clean Paste\.app"/);
  assert.match(rb, /"\{\{appdir\}\}\/Clean Paste\.app"/);
  assert.match(rb, /uninstall quit: "com\.akshatgg\.cleanpaste"/);
  assert.ok(rb.endsWith('end\n'));
});

test('rejects bad input', () => {
  assert.throws(() => renderCask({ version: '1.2.3', armSha: 'nope', intelSha: B }));
  assert.throws(() => renderCask({ version: 'v1.2', armSha: A, intelSha: B }));
});

test('cli hashes local dmgs found recursively', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cask-'));
  fs.mkdirSync(path.join(dir, 'macos'));
  fs.writeFileSync(path.join(dir, 'macos', 'Clean-Paste-0.2.0-arm64.dmg'), 'arm');
  fs.writeFileSync(path.join(dir, 'macos', 'Clean-Paste-0.2.0-x64.dmg'), 'intel');
  const out = path.join(dir, 'clean-paste.rb');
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
  assert.match(r.stderr, /Clean-Paste-0\.2\.0-arm64\.dmg/);
});
```

- [ ] **Step 1:** Write the test and run `node --test test/update-cask.test.js`. Expected: FAIL.
- [ ] **Step 2:** Implement `scripts/update-cask.js`. Run `npm test`; expected: all pass.
- [ ] **Step 3:** Write `.gitattributes`, both workflows, the `package.json` changes and the README section.
- [ ] **Step 4:** Validate the YAML: `node -e "require('fs').readFileSync('.github/workflows/release.yml','utf8')"` and `ruby -ryaml -e 'YAML.load_file(".github/workflows/release.yml"); YAML.load_file(".github/workflows/ci.yml"); puts "yaml ok"'`.
- [ ] **Step 5:** Commit with `git add -A && git commit -m "ci: release pipeline with homebrew cask"`.

---

### Task 13: A visible "it's running" window

**User report:** "if I open the app, nothing happens." It's a menu-bar-only app (`LSUIElement`). On notched MacBooks the tray icon is often hidden behind the notch, and opening the app again (Finder, Spotlight, Launchpad) shows nothing, because the second instance just quits. Users think the app is broken.

**Files:**
- Create: `src/app/status.js` (pure, no electron), `src/app/status-window.js`, `src/app/status/status.html`, `src/app/status/status.js`, `src/app/status/preload.js`, `test/status.test.js`
- Modify: `src/app/main.js`

**Interfaces:**
- `buildStatus({ platform, shortcut, accessibilityTrusted })` returns `{ title, shortcutLabel, steps: string[], permission: { needed: boolean, ok: boolean, label: string } }`.
  - **`shortcutLabel`:** on darwin, the accelerator shown with symbols: `Control+Command+V` becomes `⌃⌘V` (Control `⌃`, Command `⌘`, Alt/Option `⌥`, Shift `⇧`, joined with no separator, key upper-case). Elsewhere, the accelerator with `+` kept and `Control` written `Ctrl`: `Control+Alt+Shift+V` becomes `Ctrl+Alt+Shift+V`.
  - **`title`:** always `'Clean Paste is running'`.
  - **`permission`, darwin:**
    - Trusted: `{ needed: true, ok: true, label: 'Accessibility permission is on' }`.
    - Not trusted: `{ needed: true, ok: false, label: 'Turn on Accessibility for Clean Paste so it can paste for you' }`.
  - **`permission`, win32:** `{ needed: false, ok: true, label: '' }`.
  - **`steps`:** exactly 3 strings: `'Copy an AI answer (or select part of it) as usual'`, `'Click where you want it — Notion, Confluence, Medium'`, `` `Press ${shortcutLabel} instead of normal paste` ``.
- **The status window** (`status-window.js`, `createStatusWindow()` returning `{ show() }`):
  - Size 440×360, `resizable: false`, frame on (normal titlebar), centred, `contextIsolation`, no `nodeIntegration`, created lazily and reused.
  - On close it hides (unless quitting).
  - `show()` recomputes the status each time, from `systemPreferences.isTrustedAccessibilityClient(false)` on darwin and the current settings, sends it over IPC `status:data`, and shows and focuses the window. On macOS, call `app.focus({ steal: true })` first.
  - The page shows the title with a green check, the 3 numbered steps with the shortcut in a `<kbd>` style, and the permission row (green check or amber warning).
  - When `!ok`, an **Open Accessibility settings** button sends IPC `status:open-accessibility`. Main opens `x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility` with `shell.openExternal`.
  - A small note: on Mac, "Can't see the icon? The menu bar may hide it behind the notch — Clean Paste still works." On Windows, "Clean Paste lives in the system tray (click ^ near the clock)."
  - Buttons: **Got it** (hides) and **Quit Clean Paste** (sends `status:quit`).
  - It must also re-check the permission whenever the window regains focus (`focus` event → resend data), so the row turns green after the user enables it.
  - CSP meta like `picker.html`. Labels are set with `textContent` only.
  - Light and dark via `prefers-color-scheme`.
- **`main.js`:**
  - Show the status window on **first launch** (when the settings have no `welcomed: true`; then save `welcomed: true`).
  - Show it on `second-instance` (replacing the notification).
  - Show it on macOS `app.on('activate')`.
  - Add a tray menu item `Status & help…` at the top, which also replaces `How to use…`.

**Test `test/status.test.js` (verbatim):**
```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildStatus } = require('../src/app/status');

test('mac status with permission', () => {
  const s = buildStatus({ platform: 'darwin', shortcut: 'Control+Command+V', accessibilityTrusted: true });
  assert.equal(s.title, 'Clean Paste is running');
  assert.equal(s.shortcutLabel, '⌃⌘V');
  assert.deepEqual(s.permission, { needed: true, ok: true, label: 'Accessibility permission is on' });
  assert.equal(s.steps.length, 3);
  assert.equal(s.steps[2], 'Press ⌃⌘V instead of normal paste');
});

test('mac status without permission', () => {
  const s = buildStatus({ platform: 'darwin', shortcut: 'Control+Command+V', accessibilityTrusted: false });
  assert.equal(s.permission.ok, false);
  assert.match(s.permission.label, /Turn on Accessibility/);
});

test('mac symbols for option and shift', () => {
  assert.equal(buildStatus({ platform: 'darwin', shortcut: 'Shift+Alt+Command+P', accessibilityTrusted: true }).shortcutLabel, '⇧⌥⌘P');
});

test('windows status', () => {
  const s = buildStatus({ platform: 'win32', shortcut: 'Control+Alt+Shift+V', accessibilityTrusted: false });
  assert.equal(s.shortcutLabel, 'Ctrl+Alt+Shift+V');
  assert.deepEqual(s.permission, { needed: false, ok: true, label: '' });
});
```

- [ ] **Step 1:** Write the test and run it. Expected: FAIL.
- [ ] **Step 2:** Implement `status.js`. Run `npm test`; expected: all pass.
- [ ] **Step 3:** Implement the window, page and `main.js` wiring.
- [ ] **Step 4:** Run `npm test` and `npm run self-test`. Expected: all pass and `SELFTEST OK`.
- [ ] **Step 5:** Commit if permitted; otherwise leave the work uncommitted and say so.

---

### Task 14: Auto-format on copy — plain Cmd+V / Ctrl+V just works (default ON)

**User request:** "fix it in by default cmd+v". Instead of needing the special shortcut, Clean Paste watches the clipboard. When the user copies an AI answer, it **adds** a clean `text/html` flavour next to the user's **original, unchanged** plain text. Rich editors (Notion, Confluence, Google Docs, Medium) paste the HTML on a normal Cmd+V. Plain-text targets (terminals, code editors) still get the original text. No keystroke is sent, so no Accessibility permission is needed for this path. The `Ctrl+Cmd+V` picker stays for choosing one piece.

**Files:**
- Create: `src/core/auto.js`, `src/app/clipboard-watcher.js`, `test/auto.test.js`, `test/clipboard-watcher.test.js`
- Modify: `src/app/settings.js` (+ its test expectation, see below), `src/app/main.js`, `src/app/status.js` (+ a new test), `README.md`

**`src/core/auto.js`** exports `autoConvert({ text = '', html = '', medium = false })`, which returns `null` or `{ html, text }`:
1. Return `null` when the text is longer than 200 000 characters or `detectSource` is `'ours'` or `'empty'`.
2. `'terminal'`: `md = repairTerminal(text)`, then return `{ html: renderHtml(md, { tables: medium ? 'text' : 'html' }), text }`, with `text` being the **original** text.
3. `'html'`: convert only when the HTML looks like an AI chat answer, i.e. it matches `/class="[^"]*\b(markdown|prose|standard-markdown|font-claude-message)\b/`. Then `md = htmlToMarkdown(html)` and return `{ html: renderHtml(md, {tables…}), text }`. Any other site's HTML gives `null`.
4. `'markdown'`: convert only when `html` is empty (text-only copies; editors like VS Code always add HTML, so code copies are left alone) **and** the text has Markdown structure. Structure means it matches at least one of: `^#{1,6} ` (heading), `^\s*[-*+] ` or `^\s*\d+[.)] ` on **2+ lines** (list), `^\|.*\|\s*$` on 2+ lines (table), a ```` ``` ```` fence, `\*\*[^*\n]+\*\*`, or `\[[^\]\n]+\]\([^)\s]+\)`. Then return `{ html: renderHtml(text, {tables…}), text }`.
5. Otherwise return `null`.

Always use `renderHtml` (so the output carries `data-clean-paste="1"`, which makes the watcher skip its own writes).

**`src/app/clipboard-watcher.js`** exports `createClipboardWatcher({ readText, readHTML, write, convert, isEnabled, intervalMs = 500, setIntervalImpl = setInterval, clearIntervalImpl = clearInterval })` and returns `{ start(), stop(), tick() }`, all async-safe. `tick()`:
- If `!isEnabled()`, return `'disabled'`.
- `text = await readText()`. If `text === lastText`, return `'same'`. Set `lastText = text`.
- `html = await readHTML()`, then `out = convert({ text, html })`. When there is no result, return `'skipped'`.
- Otherwise `await write({ html: '<meta charset="utf-8">' + out.html, text: out.text })` and return `'converted'`.
- Errors are caught and return `'error'`. Never throw from the interval.
- `start()` primes `lastText` with the **current** clipboard text first, so whatever was already on the clipboard at launch is not rewritten, then polls with `tick`.

**Settings:** `defaultSettings(platform)` adds `autoFormat: true`. **Update the one expectation** in `test/settings.test.js` for `defaultSettings('darwin')` to `{ shortcut: 'Control+Command+V', medium: false, openAtLogin: false, autoFormat: true }`. This is the only existing test you may change.

**`main.js`:**
- Create the watcher with the clipboard adapter. `convert` is `(c) => autoConvert({ ...c, medium: currentSettings.medium })` and `isEnabled` is `() => currentSettings.autoFormat !== false`.
- Start it when the app is ready (not in self-test). Stop it on quit.
- Add a tray checkbox **`Format automatically on copy`** at the top of the menu, bound to `autoFormat`.

**`status.js`:** `buildStatus` takes an optional `autoFormat` (default `false`, so the Task 13 tests stay valid). When `true`:
- `steps[2]` is `` `Press ${pasteLabel} as usual — or ${shortcutLabel} to pick one part` ``, where `pasteLabel` is `⌘V` on darwin and `Ctrl+V` elsewhere.
- On darwin, `permission.label` when not trusted becomes `'Optional: turn on Accessibility to use the pick-a-part shortcut'`.

`status-window`/`main` pass `currentSettings.autoFormat`.

**Tests — `test/auto.test.js` (verbatim):**
```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { autoConvert } = require('../src/core/auto');

const read = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');

test('terminal copy gets html, original text kept', () => {
  const text = read('claude-code-terminal.txt');
  const out = autoConvert({ text });
  assert.match(out.html, /data-clean-paste="1"/);
  assert.match(out.html, /<table>/);
  assert.equal(out.text, text);
});
test('markdown text copy (/copy) gets html', () => {
  const text = read('source.md');
  const out = autoConvert({ text });
  assert.match(out.html, /<h2>Pricing comparison<\/h2>/);
  assert.equal(out.text, text);
});
test('chatgpt and claude web html is cleaned', () => {
  assert.match(autoConvert({ text: 'x', html: read('chatgpt-selection.html') }).html, /<table>/);
  assert.match(autoConvert({ text: 'x', html: read('claude-web-selection.html') }).html, /<table>/);
});
test('ordinary copies are left alone', () => {
  assert.equal(autoConvert({ text: 'just a normal sentence.' }), null);
  assert.equal(autoConvert({ text: 'const a = **b**;', html: '<div><span>const a = **b**;</span></div>' }), null);
  assert.equal(autoConvert({ text: 'Hello', html: '<p class="article">Hello <b>there</b></p>' }), null);
  assert.equal(autoConvert({ text: '- one item only' }), null);
  assert.equal(autoConvert({ text: '', html: '' }), null);
  assert.equal(autoConvert({ text: '**x**', html: '<div data-clean-paste="1"><strong>x</strong></div>' }), null);
});
test('medium mode renders tables as text', () => {
  const out = autoConvert({ text: read('source.md'), medium: true });
  assert.doesNotMatch(out.html, /<table/);
});
```

**`test/clipboard-watcher.test.js` (verbatim):**
```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createClipboardWatcher } = require('../src/app/clipboard-watcher');

function setup({ text = 'a', html = '', convert = () => ({ html: '<div data-clean-paste="1">A</div>', text }), enabled = true } = {}) {
  const state = { text, html, writes: [], enabled };
  const w = createClipboardWatcher({
    readText: async () => state.text,
    readHTML: async () => state.html,
    write: async (d) => { state.writes.push(d); },
    convert,
    isEnabled: () => state.enabled,
    setIntervalImpl: () => 1,
    clearIntervalImpl: () => {},
  });
  return { w, state };
}

test('start primes with the current clipboard and does not rewrite it', async () => {
  const { w, state } = setup({ text: 'already there' });
  await w.start();
  assert.equal(await w.tick(), 'same');
  assert.equal(state.writes.length, 0);
});
test('a new copy is converted once', async () => {
  const { w, state } = setup({ text: 'old' });
  await w.start();
  state.text = '## new';
  assert.equal(await w.tick(), 'converted');
  assert.match(state.writes[0].html, /^<meta charset="utf-8"><div data-clean-paste="1">/);
  assert.equal(state.writes[0].text, '## new');
  assert.equal(await w.tick(), 'same');
});
test('skips when convert returns null and when disabled', async () => {
  const { w, state } = setup({ text: 'old', convert: () => null });
  await w.start();
  state.text = 'plain';
  assert.equal(await w.tick(), 'skipped');
  state.enabled = false;
  state.text = 'other';
  assert.equal(await w.tick(), 'disabled');
});
test('errors never throw', async () => {
  const { w, state } = setup({ text: 'old', convert: () => { throw new Error('boom'); } });
  await w.start();
  state.text = 'new';
  assert.equal(await w.tick(), 'error');
});
```

**Append to `test/status.test.js`:**
```js
test('auto-format status on mac', () => {
  const s = buildStatus({ platform: 'darwin', shortcut: 'Control+Command+V', accessibilityTrusted: false, autoFormat: true });
  assert.equal(s.steps[2], 'Press ⌘V as usual — or ⌃⌘V to pick one part');
  assert.match(s.permission.label, /^Optional:/);
});
```

- [ ] **Step 1:** Write and append the tests (and the one settings expectation change). Run `npm test`. Expected: the new tests FAIL.
- [ ] **Step 2:** Implement everything above.
- [ ] **Step 3:** Run `npm test` and `npm run self-test`. Expected: all pass and `SELFTEST OK`.
- [ ] **Step 4:** Update `README.md` "How to use": copy as usual and press normal paste. Mention the tray toggle and the pick-a-part shortcut.
- [ ] **Step 5:** Commit if permitted; otherwise leave the work uncommitted and say so.

---

### Task 15: Landing page at paste.akshatgg.in

A static site in `web/`, deployed on Vercel, with the same structure as `akshatgg/loupe/web`. **Only create files under `web/`.** No build step, no frameworks, no JS libraries, no analytics or trackers. Fonts from Google Fonts are allowed. Product facts must match the README; don't invent features.

**Files:** `web/index.html`, `web/style.css`, `web/site.js`, `web/vercel.json`, `web/og.html` (a 1200×630 social card layout; the reviewer renders it to `og.png`), `web/robots.txt`, `web/sitemap.xml`, `web/site.webmanifest`. The icons (`icon-512.png`, `icon-192.png`, `apple-touch-icon.png`, `favicon-32.png`) and `og.png` are produced by the reviewer. Reference them by those names.

**Design direction:** dark, calm, precise, a sibling of Loupe but with its own accent.
- Ground `#141416`, raised `#1c1c20`.
- Ink `#ececf1`, secondary `#b4b4bf`.
- Accent indigo `#818cf8`, with `#4f46e5` for buttons (the app icon's colour).
- Terminal green `#7ee787` used only inside the terminal mock.
- Fonts: "Inter Tight" (or Archivo) for display and text, and a system monospace stack for terminal and code.
- Generous spacing, max width 1120px, responsive down to 360px, no horizontal scroll. Respect `prefers-reduced-motion`.

**Page sections (in order):**
1. **Header:** wordmark "Clean Paste" plus links "How it works", "Download", "GitHub" (https://github.com/akshatgg/clean-paste).
2. **Hero:**
   - H1: **"Your AI answers, pasted properly."**
   - Subtitle: "Copy from Claude Code, agy, ChatGPT or Claude. Paste into Notion, Confluence or Medium with real tables, headings and lists, not pipes and asterisks."
   - Primary CTA "Download for Mac". Secondary "Windows".
   - A copyable code box: `brew install --cask akshatgg/tap/clean-paste` with a Copy button (`navigator.clipboard.writeText`, button label → "Copied").
   - Small print: "Free and open source · macOS 13+ · Windows 10/11".
3. **Before / after demo** (pure HTML/CSS, no images). Two panels side by side (stacked on mobile):
   - **Left:** a terminal window mock with three dots, showing this exact box-drawn table in monospace:
     ```
     ┌──────┬───────────┬──────────────────────┐
     │ Plan │   Price   │ Best for             │
     ├──────┼───────────┼──────────────────────┤
     │ Free │ $0        │ Trying it out        │
     │ Pro  │ $20/month │ Individuals          │
     │ Team │ $50/month │ Small teams          │
     └──────┴───────────┴──────────────────────┘
     ```
   - **Right:** a document mock with a light page (`#ffffff` with dark ink, a deliberate contrast inside the dark site) and a segmented toggle **"Normal paste" | "Clean Paste"** (default: Clean Paste).
     - "Normal paste" shows the broken result: the same box characters as one ugly run-on paragraph in a proportional font.
     - "Clean Paste" shows a real rendered `<table>` with a heading "Pricing" above it.
     - The toggle uses buttons with `aria-pressed` and works by keyboard.
4. **How it works** (3 numbered steps):
   - "Copy as usual: `/copy`, the Copy button, or select with your mouse."
   - "Paste with ⌘V. Clean Paste has already added a formatted version."
   - "Want just one table? Press ⌃⌘V and pick it from the list."
5. **Works with:** two rows of plain text chips (no brand logos).
   - "Copy from": Claude Code · agy · ChatGPT · Claude · any terminal
   - "Paste into": Notion · Confluence · Medium · Google Docs
6. **Features** (6 cards, each with an icon drawn in inline SVG; no icon libraries):
   - **Fixes terminal tables:** box-drawn tables, wrapped lines and ⏺ markers become clean Markdown.
   - **Normal ⌘V just works:** formatting is added on copy; plain-text apps still get your original text.
   - **Pick one part:** ⌃⌘V opens a list of tables, sections and code blocks.
   - **Medium mode:** Medium has no tables, so a table becomes an image or aligned text.
   - **Private by design:** everything happens on your computer; nothing is sent anywhere.
   - **Mac and Windows:** menu bar or system tray, Homebrew or installer.
7. **Download (`id="download"`):**
   - Mac: buttons "Apple Silicon (.dmg)" and "Intel (.dmg)" plus the brew box again.
   - Windows: "Installer (.exe)" and "Portable (.zip)".
   - `site.js` fetches `https://api.github.com/repos/akshatgg/clean-paste/releases/latest` and fills the hrefs from asset names ending `-arm64.dmg`, `-x64.dmg`, `Setup-*-x64.exe` and `-win-x64.zip`, and shows the version "v0.1.1". Until the fetch succeeds, or if it fails, every button links to https://github.com/akshatgg/clean-paste/releases/latest.
   - Note: "Not notarized yet: on first open, use System Settings → Privacy & Security → Open Anyway. Homebrew handles this for you."
8. **FAQ** (`<details>`):
   - **Is it free?** Yes, MIT licensed.
   - **Does it read or upload my clipboard?** It reads the clipboard only to format AI answers locally. There is no network access and no analytics.
   - **Why does macOS ask for Accessibility?** Only the pick-a-part shortcut needs it, to press ⌘V for you. Normal ⌘V works without it.
   - **Where is it on my Mac?** In the menu bar. On MacBooks with a notch the icon can be hidden; open the app again to see its status window.
   - **Windows?** Yes: the system tray, with Ctrl+Alt+Shift+V for pick-a-part.
9. **Footer:** "Made by Akshat Gupta" (link https://github.com/akshatgg) · GitHub · MIT.

**`index.html` head:**
- Title: "Clean Paste: paste AI answers with real formatting into Notion, Confluence and Medium". A meta description.
- Canonical `https://paste.akshatgg.in/`.
- Open Graph and Twitter card tags pointing to `https://paste.akshatgg.in/og.png` (1200×630, with alt text).
- `theme-color #141416`, `color-scheme dark`.
- Icons and manifest links.
- JSON-LD `SoftwareApplication`: offers price 0, `operatingSystem` "macOS 13 or later, Windows 10 or later", `downloadUrl` `https://paste.akshatgg.in/#download`.

**`og.html`:** a standalone 1200×630 page (`body` exactly that size, no scroll). It shows the wordmark "Clean Paste", the line "Copy from Claude Code. Paste real tables in Notion.", and a mini before→after: a small terminal box table, an arrow, a small clean table.

**`vercel.json`:** `cleanUrls: true`, `trailingSlash: false`. Security headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, and a CSP allowing self, Google Fonts and `api.github.com` for `connect-src`. Image caching like Loupe's.

**Quality bar:**
- Valid HTML5 and semantic landmarks (`header`/`main`/`section`/`footer`).
- One h1, in order, and alt text or `aria-label` on everything meaningful.
- Visible focus rings.
- Colour contrast AA.
- No layout shift from fonts (`display=swap`).
- Total page weight under 150 KB excluding fonts.

---

### Task 16: Faster, sturdier auto-format

**User report:** "when I paste it's unstructured, but after 3–4 s it's structured." That couldn't be reproduced locally (0.2–0.5 s), so the fix covers the likely causes:
1. Some terminals and apps **write the same text to the clipboard twice** (on selection, then again on ⌘C). The second write drops our HTML, and the watcher sees `text === lastText` and never re-adds it.
2. **macOS App Nap** throttles timers of background menu-bar apps.
3. The **500 ms poll** loses races with fast pastes.

**Files:** `src/app/clipboard-watcher.js`, `test/clipboard-watcher.test.js`, `src/app/main.js`

**Watcher changes:**
- `intervalMs` default **150**.
- New option `checkEvery = 4`. Track `convertedText` (the text we last converted) and `reconverts` (a count, reset whenever the text changes).
- In `tick()`, when `text === lastText`:
  - If `convertedText === text`, `reconverts < 3`, and this is every `checkEvery`-th "same" tick, read the HTML.
  - If the HTML does **not** contain `data-clean-paste="1"`, run `convert` again. On success, write (same format as now), increment `reconverts`, and return `'reconverted'`.
  - Otherwise return `'same'`.
- When the text changes: reset `reconverts = 0`, run the conversion as now, and set `convertedText = text` on success, or `null` when skipped.

**`main.js`:** on macOS, while auto-format is enabled, hold `powerSaveBlocker.start('prevent-app-suspension')` (this disables App Nap for the app). Release it with `powerSaveBlocker.stop(id)` when the tray toggle turns auto-format off, and start it again when the toggle is turned back on. Clean up on quit.

**Tests.** In `test/clipboard-watcher.test.js`, change the `setup()` harness's `write` to also mirror the clipboard: `write: async (d) => { state.writes.push(d); state.html = d.html; },`. This is the only change allowed to existing test code. Then append verbatim:
```js
test('default poll interval is 150ms', async () => {
  let ms = null;
  const w = createClipboardWatcher({
    readText: async () => 'x', readHTML: async () => '', write: async () => {},
    convert: () => null, isEnabled: () => true,
    setIntervalImpl: (fn, t) => { ms = t; return 1; }, clearIntervalImpl: () => {},
  });
  await w.start();
  assert.equal(ms, 150);
});
test('re-adds formatting when another app rewrites the same text', async () => {
  const { w, state } = setup({ text: 'old' });
  await w.start();
  state.text = '## new';
  assert.equal(await w.tick(), 'converted');
  state.html = '';
  const results = [];
  for (let i = 0; i < 4; i++) results.push(await w.tick());
  assert.ok(results.includes('reconverted'), results.join(','));
  assert.equal(state.writes.length, 2);
});
test('gives up after 3 re-adds of the same text', async () => {
  const { w, state } = setup({ text: 'old' });
  await w.start();
  state.text = '## new';
  await w.tick();
  let re = 0;
  for (let i = 0; i < 40; i++) {
    state.html = '';
    if ((await w.tick()) === 'reconverted') re++;
  }
  assert.equal(re, 3);
});
test('no re-add while our html is still there', async () => {
  const { w, state } = setup({ text: 'old' });
  await w.start();
  state.text = '## new';
  await w.tick();
  for (let i = 0; i < 12; i++) assert.equal(await w.tick(), 'same');
  assert.equal(state.writes.length, 1);
});
```
- [ ] **Step 1:** Update the harness line and append the tests.
- [ ] **Step 2:** Implement the watcher and `main.js` changes.
- [ ] **Step 3:** The reviewer runs `npm test` and `npm run self-test`. Shell commands are disabled for the implementer.

---

### Task 17: Rename the product to **Pastewise**

The user chose the new name "Pastewise", because "CleanPaste" already exists on Product Hunt. Rename everything user-facing and in packaging. Shell commands are disabled for the implementer, so only edit files. **Do not edit `docs/superpowers/**`** (historical) and **do not edit `README.md`** (the reviewer rewrites it).

**Mapping (apply exactly):**

| Old | New |
|---|---|
| `Clean Paste` (display name everywhere: tray tooltip, notifications, dialogs, window titles, status title "Clean Paste is running", picker, web pages, og card, manifest, JSON-LD) | `Pastewise` |
| package.json `name` "clean-paste" | `pastewise` |
| package.json `productName` "Clean Paste" | `Pastewise` |
| `build.appId` / `APP_ID` `com.akshatgg.cleanpaste` | `com.akshatgg.pastewise` |
| artifact names `Clean-Paste-${version}-${arch}.${ext}`, `Clean-Paste-${version}-win-${arch}.${ext}`, `Clean-Paste-Setup-${version}-x64.${ext}` | `Pastewise-${version}-${arch}.${ext}`, `Pastewise-${version}-win-${arch}.${ext}`, `Pastewise-Setup-${version}-x64.${ext}` |
| Homebrew cask token `clean-paste`, file `clean-paste.rb`, `akshatgg/tap/clean-paste` | `pastewise`, `pastewise.rb`, `akshatgg/tap/pastewise` |
| `Clean Paste.app`, `Clean Paste.exe`, `Uninstall Clean Paste.exe` | `Pastewise.app`, `Pastewise.exe`, `Uninstall Pastewise.exe` |
| GitHub `akshatgg/clean-paste` (all URLs: repo, releases, API `repos/akshatgg/clean-paste/releases/latest`) | `akshatgg/pastewise` |
| cask zap paths `~/Library/Application Support/Clean Paste`, `com.akshatgg.cleanpaste.plist`, `com.akshatgg.cleanpaste.savedState` | `~/Library/Application Support/Pastewise`, `com.akshatgg.pastewise.plist`, `com.akshatgg.pastewise.savedState` |
| cask `desc` | keep the same text |
| bridge names `cleanPasteStatus`, `cleanPastePicker` (if present) | `pastewiseStatus`, `pastewisePicker` |
| website canonical `https://paste.akshatgg.in/` | **unchanged** (the domain stays) |

**Keep unchanged:** the internal clipboard marker attribute `data-clean-paste="1"` (tests and the watcher rely on it), and the test fixtures.

**Files:** every file listed by `git grep -i "clean paste\|clean-paste\|cleanpaste"` outside `docs/superpowers` and `README.md`, i.e. `.github/workflows/release.yml`, `web/index.html`, `web/og.html`, `web/site.webmanifest`, `web/site.js`, `scripts/update-cask.js`, `package.json`, `src/app/main.js`, `src/app/status.js`, `src/app/status-window.js`, `src/app/status/status.js`, `src/app/status/status.html`, `src/app/status/preload.js`, `src/app/picker/picker.html`, `src/app/clipboard-watcher.js` and `src/core/render.js` (comments only; the marker attribute stays). Also update `package-lock.json`'s top-level `"name"` fields (the first two occurrences) to `pastewise`.

**Tests that must change (this is the only allowed test editing):**
- `test/status.test.js`: the expected title becomes `'Pastewise is running'`.
- `test/update-cask.test.js`: the expected strings follow the mapping (`cask "pastewise"`, `Pastewise-#{version}-arm64.dmg`, `Pastewise-#{version}-x64.dmg`, `app "Pastewise.app"`, `"{{appdir}}/Pastewise.app"`, `uninstall quit: "com.akshatgg.pastewise"`, DMG file names `Pastewise-0.2.0-arm64.dmg` / `Pastewise-0.2.0-x64.dmg`, and the missing-DMG message regex `/Pastewise-0\.2\.0-arm64\.dmg/`).
- `src/app/main.js` self-test: the expected status title `Pastewise is running`.

When done, `git grep -i "clean paste\|clean-paste\|cleanpaste"` outside `docs/superpowers`, `README.md` and `test/fixtures` must only find `data-clean-paste` marker uses.

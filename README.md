<p align="center">
  <img src="web/icon-192.png" width="96" height="96" alt="Pastewise icon">
</p>

<h1 align="center">Pastewise</h1>

<p align="center">
  <strong>Copy from Claude Code or ChatGPT. Paste real tables in Notion.</strong><br>
  A tiny menu-bar app for Mac and Windows that turns AI answers into clean, formatted text when you paste them into Notion, Confluence, Medium or Google Docs.
</p>

<p align="center">
  <a href="https://github.com/akshatgg/pastewise/releases/latest"><img src="https://img.shields.io/github/v/release/akshatgg/pastewise?label=release&color=4f46e5" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/platform-macOS%2013%2B%20%7C%20Windows%2010%2F11-555" alt="Platforms">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22c55e" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://pastewise.akshatgg.in">Website</a> ·
  <a href="#install">Install</a> ·
  <a href="#how-to-use">How to use</a> ·
  <a href="#faq">FAQ</a>
</p>

<p align="center">
  <img src="docs/images/before-after.png" alt="A box-drawn table copied from a terminal, pasted into a document as a real table">
</p>

---

## The problem

AI answers rarely paste well:

- **Claude Code, agy and other terminal agents** *draw* their replies. Copy a table and you get `┌─┬─┐ │` characters, lines cut at your window width, and `⏺` markers. Notion receives a picture made of symbols, not a table.
- **The Copy button** in ChatGPT and Claude gives you Markdown. Most editors paste it literally, with `**`, `#` and `|---|` everywhere.
- **Selecting text on a website** brings along the site's dark-mode colours, wrapper boxes, "Copy code" labels and duplicated maths.

## What Pastewise does

Pastewise runs quietly in your menu bar (or the Windows system tray). When you copy an AI answer, it adds a clean, formatted version to the clipboard right away. Then:

- **Notion, Confluence, Google Docs and Medium** paste the formatted version: real tables, headings, lists, bold, links and code blocks.
- **Terminals, code editors and plain-text apps** still get your **original text, unchanged**.

You keep pressing **⌘V** (Ctrl+V on Windows) exactly as before.

## Install

### macOS 13 or later

**Homebrew (recommended):**

```bash
brew install --cask akshatgg/tap/pastewise
```

**Or download the DMG** from [Releases](https://github.com/akshatgg/pastewise/releases/latest): `-arm64` for Apple Silicon, `-x64` for Intel. Drag Pastewise to Applications.

> Pastewise is not notarized by Apple yet. If you install from the DMG, open it once, then go to **System Settings → Privacy & Security** and click **Open Anyway**. Homebrew handles this for you.

### Windows 10 / 11 (64-bit)

Download from [Releases](https://github.com/akshatgg/pastewise/releases/latest):

- **`Pastewise-Setup-…-x64.exe`**: the installer, no admin needed.
- **`Pastewise-…-win-x64.zip`**: the portable version; unzip and run `Pastewise.exe`.

If SmartScreen says "Windows protected your PC", click **More info → Run anyway**. The app isn't code-signed yet.

## How to use

| Step | What you do |
|---|---|
| 1 | **Copy** an AI answer as usual: `/copy` in Claude Code or agy, the Copy button in ChatGPT or Claude, or select any part with your mouse and press **⌘C**. |
| 2 | **Click** where you want it in Notion, Confluence, Medium or Google Docs. |
| 3 | **Paste with ⌘V.** It arrives formatted. |

**Want just one table from a long answer?** Press **⌃⌘V** (Ctrl+Alt+Shift+V on Windows). A small list appears with the whole reply plus every table, section and code block. Pick one with ↑↓ and Enter, or press its number.

**Pasting into Medium?** Medium has no tables. Turn on **Tables as images (Medium)** in the menu-bar menu, or press **M** in the pick list. A table you paste on its own becomes an image; tables inside a longer paste become neatly aligned text.

**Menu-bar options:** Format automatically on copy · Tables as images (Medium) · Open at login · Status & help · Quit.

> **Tip:** in Claude Code and agy terminals, copy with **⌘C**, not Ctrl+C. Ctrl+C stops the agent.

## What it understands

| You copy | Pastewise gives you | Accuracy |
|---|---|---|
| Markdown from `/copy` or a Copy button | Formatted text, exactly as written | Exact |
| A mouse selection on ChatGPT or Claude web | The same content without the website's colours, boxes and button labels | High |
| A mouse selection in a terminal (Claude Code, agy) | Repaired tables, re-joined lines and lists, `⏺`/`●` markers removed, even for a few rows of a table | Best effort: links, bold and heading levels never appear in a terminal, so they can't be recovered |
| Anything else (normal text, code from an editor, other websites) | Left exactly as it was | — |

## Privacy

Everything happens on your computer. Pastewise has **no network access, no account and no analytics**. It reads the clipboard only to format AI answers and never stores or sends what you copy.

## Permissions

- **macOS Accessibility** (optional) is only needed for the pick-a-part shortcut (⌃⌘V), so Pastewise can press ⌘V for you after you choose. Normal ⌘V works without it.
- **Windows** asks for nothing.

## FAQ

<details>
<summary><strong>I opened Pastewise and nothing happened.</strong></summary>

It lives in the menu bar, not the Dock. On MacBooks with a notch the icon can be hidden behind the notch when the menu bar is full, but Pastewise still works. Open the app again to see its status window, which shows whether it's running and whether permissions are set.
</details>

<details>
<summary><strong>My paste still came out plain.</strong></summary>

Check that **Format automatically on copy** is ticked in the menu-bar menu. Pastewise only formats things that look like AI answers (Markdown structure, terminal drawings, or ChatGPT/Claude web HTML), so ordinary sentences are deliberately left alone. If a specific app still pastes plain, please [open an issue](https://github.com/akshatgg/pastewise/issues) naming the app you copied from and the one you pasted into.
</details>

<details>
<summary><strong>Does it change what I paste into my terminal or code editor?</strong></summary>

No. Plain-text apps read the original text, which Pastewise never changes. It only *adds* a formatted version for apps that understand rich text.
</details>

<details>
<summary><strong>How do I change the pick-a-part shortcut?</strong></summary>

Quit Pastewise, edit `settings.json`, then start it again:

- macOS: `~/Library/Application Support/Pastewise/settings.json`
- Windows: `%APPDATA%\Pastewise\settings.json`

Set `"shortcut"` to any [Electron accelerator](https://www.electronjs.org/docs/latest/api/accelerator), for example `"Control+Alt+V"`.
</details>

<details>
<summary><strong>How do I uninstall it?</strong></summary>

`brew uninstall --cask pastewise` (add `--zap` to remove its settings too), or drag Pastewise out of Applications. On Windows, use **Settings → Apps**.
</details>

## How it works

Every input is normalised to Markdown, then rendered as clean, style-free HTML:

```
clipboard ─┬─ Markdown ─────────────────────────────┐
           ├─ ChatGPT / Claude web HTML ─ Turndown ─┤
           └─ terminal drawing ─ repair ────────────┴─▶ Markdown ─▶ clean HTML + original text ─▶ clipboard
```

- `src/core/` is the pure conversion engine: detection, terminal repair, HTML → Markdown, splitting into pieces, rendering. It's covered by unit tests built on real terminal captures.
- `src/app/` is the Electron shell: the clipboard watcher, tray menu, pick-a-part window, status window and paste keystroke.
- `web/` is the website at [pastewise.akshatgg.in](https://pastewise.akshatgg.in).

## Development

Requires Node.js 20+.

```bash
npm install
npm test            # unit tests
npm start           # run the app from source
npm run self-test   # headless check of the real clipboard path, table images and status window
```

Try the converter without the app:

```bash
node bin/convert.js --text test/fixtures/claude-code-terminal.txt --out markdown
node bin/convert.js --text test/fixtures/source.md --out pieces
node bin/convert.js --html test/fixtures/chatgpt-selection.html --piece table-1
```

Build installers locally:

```bash
npm run dist:mac            # DMGs for Apple Silicon and Intel
npm run dist:win            # portable Windows zip (works on macOS too)
npm run dist:win-installer  # Windows installer (run on Windows)
```

## Releasing

```bash
npm run release:patch   # or release:minor / release:major
```

This bumps the version, tags it and pushes. GitHub Actions then builds and checks the Mac DMGs and the Windows installer (including a silent install test on Windows), publishes the release and generates the Homebrew cask. With a `HOMEBREW_TAP_TOKEN` secret set, the cask in [akshatgg/homebrew-tap](https://github.com/akshatgg/homebrew-tap) updates itself.

## License

[MIT](LICENSE) © Akshat Gupta

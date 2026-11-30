# Clean Paste

Clean Paste is a lightweight macOS menu bar and Windows system tray app that turns AI answers on your clipboard—whether copied as Markdown, web selection HTML, or terminal box-drawn text—into clean, semantic rich text that pastes cleanly into Notion, Confluence, and Medium.

## Install on Mac

**With Homebrew (easiest):**

```bash
brew install --cask akshatgg/tap/clean-paste
```

Then allow Clean Paste under **System Settings → Privacy & Security → Accessibility**, so it can press `Cmd+V` for you.

**By hand:** download the DMG from [Releases](https://github.com/akshatgg/clean-paste/releases).

1. Open the `.dmg` (`Clean-Paste-0.1.0-arm64.dmg` for Apple Silicon or `Clean-Paste-0.1.0-x64.dmg` for Intel) and drag **Clean Paste** to **Applications**.
2. The app is unsigned. Open it once from Applications, then open **System Settings → Privacy & Security** and click **Open Anyway** (right-click → Open no longer bypasses Gatekeeper on macOS 15+).
3. Allow Clean Paste under **System Settings → Privacy & Security → Accessibility** so Clean Paste can press `Cmd+V` for you after formatting the clipboard.
4. After installing a new build, you may need to re-grant **Accessibility** permission in System Settings.

## Install on Windows

- **Portable ZIP:** Download `Clean-Paste-0.1.0-win-x64.zip` from [Releases](https://github.com/akshatgg/clean-paste/releases), unzip it and run `Clean Paste.exe`.
- **Installer:** Run `Clean-Paste-Setup-0.1.0-x64.exe` (must be built on Windows).
- If Windows SmartScreen appears, click **More info** → **Run anyway**.

## How to use

1. **Copy an AI answer** using `/copy` in Claude Code or `agy`, the Copy button in ChatGPT or Claude on the web, or normal mouse selection from a terminal or browser.
2. **Paste as usual** with `Cmd+V` on Mac or `Ctrl+V` on Windows. Clean Paste automatically formats AI answers on your clipboard in the background (toggle **Format automatically on copy** in the tray menu), while leaving ordinary copies and plain text intact for terminals and code editors.
3. **Pick a part** (optional): press `Ctrl+Cmd+V` on Mac or `Ctrl+Alt+Shift+V` on Windows (or choose **Paste formatted** from the tray menu) to pick a single table, section, or code block. Use the arrow keys or `1`–`9` to select a piece, `Enter` for the highlighted row (defaulting to *Whole reply*), or `Esc` to cancel. Single-piece replies skip the picker and paste immediately.
4. **Medium mode**: Medium does not support HTML tables. Toggle **Tables as images (Medium)** in the tray menu or press `M` inside the picker (your choice is remembered):
   - Picking a single table with the pick-a-part shortcut pastes it as a **PNG image**, which Medium accepts.
   - Automatic formatting on copy and any other piece convert tables into aligned monospace code blocks.

## Accuracy

Using `/copy` or web Copy buttons gives exact results, while mouse selection in a terminal is best effort because links, bold styling, and heading levels are already lost on screen.

| Clipboard content | Path | Accuracy |
|---|---|---|
| Markdown (`/copy`, Copy buttons) | used as-is | exact |
| Web selection HTML | HTML → Markdown (Turndown) with site junk stripped | high |
| Terminal drawing | heuristic repair → Markdown | best effort; links, bold and heading levels are already lost on screen |
| Our own output (re-paste) | read the Markdown text flavour | exact |

## Changing the shortcut

Clean Paste stores its settings in `settings.json` inside the app data folder:

- **macOS:** `~/Library/Application Support/Clean Paste/settings.json`
- **Windows:** `%APPDATA%\Clean Paste\settings.json`

Edit the `"shortcut"` value using an Electron accelerator string (default is `"Control+Command+V"` on macOS and `"Control+Alt+Shift+V"` on Windows) and restart Clean Paste.

## Developing

```sh
# Install dependencies
npm install

# Run unit tests
npm test

# Start the tray app locally
npm start

# Run the headless Electron clipboard & table-image self-test
npm run self-test

# Build macOS DMG and ZIP packages (arm64 + x64)
npm run dist:mac

# Build Windows portable ZIP (x64)
npm run dist:win

# Build Windows NSIS installer (x64, must be run on Windows)
npm run dist:win-installer
```

### Building for Windows

`npm run dist:win` builds the portable Windows ZIP (`dist/Clean-Paste-0.1.0-win-x64.zip`), which can be built on macOS as well as Windows—unzip it and run `Clean Paste.exe`.

Building the Windows NSIS installer (`Clean-Paste-Setup-0.1.0-x64.exe`) on Apple Silicon fails because `electron-builder`'s bundled `makensis` binary cannot run on this host (`spawn Unknown system error -86`). The NSIS installer must be built on a Windows machine with:

```sh
npm run dist:win-installer
```

### CLI converter (`bin/convert.js`)

You can inspect and test conversions directly from the terminal without running Electron:

```sh
# Show all CLI flags
node bin/convert.js --help

# Convert a Markdown or terminal-captured file to clean HTML
node bin/convert.js --text test/fixtures/source.md

# Repair a terminal capture and print normalized Markdown
node bin/convert.js --text test/fixtures/claude-code-terminal.txt --out markdown

# List pickable pieces as JSON
node bin/convert.js --text test/fixtures/source.md --out pieces

# Render a specific piece in Medium mode (tables as aligned code blocks)
node bin/convert.js --text test/fixtures/source.md --piece section-1 --medium

# Convert an HTML selection file
node bin/convert.js --html test/fixtures/chatgpt-selection.html --out markdown
```

## Releasing

Cut a release either from your machine or from GitHub Actions:

- **From your machine:** run `npm run release:patch` (or `npm run release:minor` / `npm run release:major`). This bumps `package.json` and `package-lock.json`, creates a `v<version>` tag, and pushes to trigger the Release workflow.
- **From GitHub:** open **Actions → Release → Run workflow**, enter a version such as `0.2.0` to build, tag, and publish a GitHub Release, or leave the version blank to build the installers without publishing.

The optional `HOMEBREW_TAP_TOKEN` repository secret (a token with push access to `akshatgg/homebrew-tap`) lets the workflow update `Casks/clean-paste.rb` automatically after a release. Without it, the workflow still uploads `clean-paste.rb` as the `homebrew-cask` artifact so you can copy it to the tap by hand (or generate it locally from DMGs in `dist/` with `npm run cask:update`).

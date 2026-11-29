# Clean Paste — Design

Date: 2026-11-30 · Status: approved by user (chat), build requested

## Problem

AI answers lose their formatting between the place they are copied from and the
page they are pasted into.

Sources (where the user copies from):
- Claude Code in a terminal (`/copy`, or mouse selection of the drawn screen)
- Antigravity CLI `agy` in a terminal (`/copy`, `/copy n`, or mouse selection)
- ChatGPT web and Claude web (Copy button, or mouse selection)

Destinations (where the user pastes): Notion, Confluence, Medium. They are used
in the browser or in desktop apps.

What breaks:
- `/copy` and the Copy buttons give **Markdown text**. Destinations paste it as
  literal `**`, `|---|`, `#`.
- Mouse selection in a terminal gives a **drawing** of the answer: box-drawn
  tables (`┌─┬─┐ │`) with cells split over several lines, paragraphs hard-wrapped
  at the window width, `⏺`/`▎` markers, and formatting lost.
- Mouse selection on the web gives **site HTML**: dark-mode inline colours,
  wrapper divs around tables, "Copy code" button labels, maths printed twice.

Real captures of the terminal output are in `test/fixtures/` (see
`source.md` for the Markdown the model was told to print).

## Solution

A small cross-platform tray app (macOS menu bar, Windows system tray) with one
global shortcut: **Paste formatted**.

1. The user copies as usual, from any source.
2. In the destination, the user presses the shortcut instead of the normal paste:
   `Ctrl+Cmd+V` on macOS, `Ctrl+Alt+Shift+V` on Windows.
3. The app reads the clipboard and turns whatever is there into clean Markdown.
4. If the content has more than one piece (tables, sections, code blocks), a
   small picker opens: *Whole reply*, *Table 1: …*, *Section: …*, *Code: …*.
   Enter picks the highlighted row, 1–9 pick directly, Esc cancels. A single
   piece skips the picker.
5. The chosen piece is written to the clipboard as clean semantic HTML and as
   Markdown text. The app then sends the normal paste keystroke.

Normal `Cmd+V`/`Ctrl+V` is never changed. The app only acts when its shortcut is
pressed. This was the recommended option; the user said "build it" without
choosing, so we went with the recommendation.

### Medium mode

Medium has no tables. A tray toggle and a picker toggle (`M` key), both
remembered, switch on **Medium mode**:
- A single picked table is pasted as a **PNG image**, which Medium accepts.
- In any other piece, tables become aligned monospace code blocks, which are
  reliable everywhere.

### Accuracy levels

| Clipboard content | Path | Accuracy |
|---|---|---|
| Markdown (`/copy`, Copy buttons) | used as-is | exact |
| Web selection HTML | HTML → Markdown (Turndown) with site junk stripped | high |
| Terminal drawing | heuristic repair → Markdown | best effort; links, bold and heading levels are already lost on screen |
| Our own output (re-paste) | read the Markdown text flavour | exact |

The README tells users that `/copy` gives exact results and mouse selection in a
terminal is best effort.

## Architecture

The pure core in `src/core/` has no Electron imports and is fully unit-tested
with `node --test`. Everything flows through Markdown as the one internal
format.

```
clipboard {text, html}
   └─ detect.js ── 'ours' | 'markdown' | 'html' | 'terminal' | 'empty'
        ├─ html-to-markdown.js   (site HTML  → Markdown)
        └─ terminal-repair.js    (screen text → Markdown)
   └─ pieces.js   Markdown → [{id, kind, label, markdown}]
   └─ render.js   Markdown → clean HTML (tables as <table> or as text)
   └─ pipeline.js prepare() / buildOutput() glue
```

The thin Electron shell lives in `src/app/`:
- `settings.js`: JSON settings in `userData`.
- `keystroke.js`: sends Cmd+V/Ctrl+V through `osascript` or PowerShell `SendKeys`.
- `table-image.js`: renders a table into an offscreen window and captures it as a PNG.
- `paste-flow.js`: the shortcut flow, with dependencies injected so it can be unit-tested.
- `picker/`: a frameless, always-on-top list window with a preload IPC bridge.
- `main.js`: tray, global shortcut, single instance, focus handling, `--self-test`.

`bin/convert.js` is a CLI around the core, used for testing and debugging.

## Error handling

- Empty clipboard: show a notification "Nothing to paste — copy something first".
- Shortcut can't be registered (another app owns it): show a notification. The
  tray menu still offers "Paste formatted".
- Paste keystroke fails (no macOS Accessibility permission): the clipboard stays
  formatted. Show a notification "Formatted — press Cmd+V", and on macOS prompt
  for Accessibility once.
- Conversion throws: fall back to pasting the original clipboard text unchanged,
  and show a notification.

## Testing

- Unit tests (`node --test`) cover every core module against the real fixtures.
  They also cover `paste-flow.js` with fakes, and `settings.js` and
  `keystroke.js` command building.
- `--self-test` runs the real Electron clipboard path on macOS headlessly: it
  writes a fixture, runs the flow, and checks that the HTML clipboard flavour
  contains a `<table>`.
- Manual check: paste into Notion/Confluence in the browser.

## Out of scope (YAGNI)

Auto-converting every copy, per-destination detection, a settings window for
rebinding the shortcut (it is editable in `settings.json`), code signing,
auto-update, Linux.

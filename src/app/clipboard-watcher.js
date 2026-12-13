'use strict';

const HTML_PREFIX = '<meta charset="utf-8">';
const CLEAN_PASTE_MARKER = 'data-clean-paste="1"';
const MAX_RECONVERTS = 3;

/**
 * Poll the clipboard and add a clean HTML flavour next to unchanged plain text
 * whenever an AI answer is copied.
 * @param {object} opts
 * @returns {{ start(): Promise<void>, stop(): void, tick(): Promise<'disabled'|'same'|'skipped'|'converted'|'reconverted'|'error'> }}
 */
function createClipboardWatcher({
  readText,
  readHTML,
  write,
  convert,
  isEnabled = () => true,
  intervalMs = 150,
  isAway = () => false,
  checkEvery = 4,
  setIntervalImpl = setInterval,
  clearIntervalImpl = clearInterval,
}) {
  let lastText = null;
  let convertedText = null;
  let reconverts = 0;
  let sameTicks = 0;
  let timer = null;
  let running = false;
  let inFlight = null;

  async function writeFormatted(text, out) {
    await write({
      html: HTML_PREFIX + out.html,
      text,
    });
  }

  async function runTick() {
    try {
      if (!isEnabled()) {
        return 'disabled';
      }
      if (isAway()) {
        return 'away';
      }

      const text = await readText();
      if (text === lastText) {
        sameTicks += 1;
        if (
          convertedText === text &&
          reconverts < MAX_RECONVERTS &&
          sameTicks % checkEvery === 0
        ) {
          const html = await readHTML();
          if (!html || !html.includes(CLEAN_PASTE_MARKER)) {
            const out = convert({ text, html });
            if (out && out.html) {
              await writeFormatted(text, out);
              reconverts += 1;
              return 'reconverted';
            }
          }
        }
        return 'same';
      }

      lastText = text;
      convertedText = null;
      reconverts = 0;
      sameTicks = 0;

      const html = await readHTML();
      const out = convert({ text, html });
      if (!out || !out.html) {
        return 'skipped';
      }

      await writeFormatted(text, out);
      convertedText = text;
      return 'converted';
    } catch {
      return 'error';
    }
  }

  function tick() {
    if (inFlight) {
      return inFlight;
    }
    inFlight = runTick().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  async function start() {
    stop();
    running = true;
    convertedText = null;
    reconverts = 0;
    sameTicks = 0;
    try {
      lastText = await readText();
    } catch {
      lastText = null;
    }
    if (!running) {
      return;
    }
    timer = setIntervalImpl(() => {
      void tick();
    }, intervalMs);
    timer?.unref?.();
  }

  function stop() {
    running = false;
    if (timer !== null && timer !== undefined) {
      clearIntervalImpl(timer);
      timer = null;
    }
  }

  return { start, stop, tick };
}

module.exports = { createClipboardWatcher };

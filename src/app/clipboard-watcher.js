'use strict';

const HTML_PREFIX = '<meta charset="utf-8">';

/**
 * Poll the clipboard and add a clean HTML flavour next to unchanged plain text
 * whenever an AI answer is copied.
 * @param {object} opts
 * @returns {{ start(): Promise<void>, stop(): void, tick(): Promise<'disabled'|'same'|'skipped'|'converted'|'error'> }}
 */
function createClipboardWatcher({
  readText,
  readHTML,
  write,
  convert,
  isEnabled = () => true,
  intervalMs = 500,
  setIntervalImpl = setInterval,
  clearIntervalImpl = clearInterval,
}) {
  let lastText = null;
  let timer = null;
  let running = false;
  let inFlight = null;

  async function runTick() {
    try {
      if (!isEnabled()) {
        return 'disabled';
      }

      const text = await readText();
      if (text === lastText) {
        return 'same';
      }
      lastText = text;

      const html = await readHTML();
      const out = convert({ text, html });
      if (!out || !out.html) {
        return 'skipped';
      }

      await write({
        html: HTML_PREFIX + out.html,
        text,
      });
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

'use strict';

/**
 * Wrap Electron 45's async W3C-style clipboard API behind the adapter interface
 * expected by paste-flow and self-test.
 * @param {import('electron').Clipboard} electronClipboard
 * @param {typeof import('electron').ClipboardItem} ClipboardItemClass
 */
function createClipboardAdapter(electronClipboard, ClipboardItemClass) {
  return {
    async readText() {
      return electronClipboard.readText();
    },

    async readHTML() {
      let items;
      try {
        items = await electronClipboard.read();
      } catch {
        return '';
      }
      if (!Array.isArray(items)) return '';

      const htmlItem = items.find((item) => item?.types?.includes?.('text/html'));
      if (!htmlItem) return '';

      try {
        const blob = await htmlItem.getType('text/html');
        return await blob.text();
      } catch {
        return '';
      }
    },

    async write(data = {}) {
      const record = {};
      if (data.text !== undefined && data.text !== null) {
        record['text/plain'] = data.text;
      }
      if (data.html !== undefined && data.html !== null) {
        record['text/html'] = data.html;
      }
      if (data.image !== undefined && data.image !== null) {
        record['image/png'] = new Blob([data.image.toPNG()], { type: 'image/png' });
      }
      const item = new ClipboardItemClass(record);
      await electronClipboard.write([item]);
    },

    async writeText(text) {
      await electronClipboard.writeText(text);
    },
  };
}

module.exports = { createClipboardAdapter };

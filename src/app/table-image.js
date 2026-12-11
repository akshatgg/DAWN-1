'use strict';

const { BrowserWindow } = require('electron');
const { renderHtml } = require('../core/render');

const TABLE_STYLES = [
  'html, body { background: #ffffff; color: #1f2328; }',
  'body { margin: 0; padding: 1px; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 15px; line-height: 1.5; }',
  'table { border-collapse: collapse; }',
  'th, td { border: 1px solid #d0d7de; padding: 6px 12px; text-align: left; }',
  'th { background: #f6f8fa; font-weight: 600; }',
].join('\n');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let warmWindow = null;

function createRendererWindow() {
  return new BrowserWindow({
    show: false, width: 1200, height: 800, useContentSize: true, backgroundColor: '#ffffff',
    webPreferences: { offscreen: false, contextIsolation: true, nodeIntegration: false },
  });
}

function prewarmTableRenderer() {
  if (warmWindow) return;
  const win = createRendererWindow();
  const ready = win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(buildTablePage('')));
  ready.catch(() => {});
  warmWindow = { win, ready };
}

function releaseTableRenderer() {
  if (warmWindow && !warmWindow.win.isDestroyed()) warmWindow.win.destroy();
  warmWindow = null;
}

/**
 * Build a standalone HTML document wrapping rendered table markup for capture.
 * @param {string} markdown
 * @returns {string}
 */
function buildTablePage(markdown) {
  const body = renderHtml(markdown);
  return `<!doctype html><html><head><meta charset="utf-8"><style>${TABLE_STYLES}</style></head><body>${body}</body></html>`;
}

/**
 * Render a Markdown table into an offscreen Electron BrowserWindow and capture it as a PNG NativeImage.
 * @param {string} markdown
 * @returns {Promise<import('electron').NativeImage>}
 */
async function renderTableImage(markdown) {
  const warm = warmWindow;
  warmWindow = null;
  const win = warm ? warm.win : createRendererWindow();

  try {
    if (warm) {
      await warm.ready;
      await win.webContents.executeJavaScript(`document.body.innerHTML = ${JSON.stringify(renderHtml(markdown))}; 1`);
    } else {
      const page = buildTablePage(markdown);
      await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page));
    }

    const rect = await win.webContents.executeJavaScript(`(() => {
      const table = document.querySelector('table');
      if (!table) return null;
      const r = table.getBoundingClientRect();
      return { width: r.width, height: r.height };
    })()`);

    if (!rect || rect.width <= 0 || rect.height <= 0) {
      throw new Error('Could not measure rendered table bounds');
    }

    const contentWidth = Math.ceil(rect.width) + 2;
    const contentHeight = Math.ceil(rect.height) + 2;
    win.setContentSize(contentWidth, contentHeight);
    await sleep(50);

    return await win.capturePage();
  } finally {
    if (!win.isDestroyed()) {
      win.destroy();
    }
  }
}

module.exports = { renderTableImage, prewarmTableRenderer, releaseTableRenderer };

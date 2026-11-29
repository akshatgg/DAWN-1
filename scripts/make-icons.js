'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.resolve(__dirname, '..');

/**
 * Compute standard IEEE 802.3 CRC32 over a Buffer.
 * @param {Buffer} buf
 * @returns {number}
 */
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 1) ? ((crc >>> 1) ^ 0xedb88320) : (crc >>> 1);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Build a single PNG chunk (length + type + data + CRC).
 * @param {string} type
 * @param {Buffer} data
 * @returns {Buffer}
 */
function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Encode an RGBA pixel buffer (width * height * 4 bytes) as a PNG buffer.
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array} rgba
 * @returns {Buffer}
 */
function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, rowStart + 1);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Signed distance to an axis-aligned rounded rectangle centered at (cx, cy).
 * Negative inside, positive outside.
 */
function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - halfW + radius;
  const qy = Math.abs(py - cy) - halfH + radius;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - radius;
}

/**
 * Compute anti-aliased alpha [0..1] from signed distance with 1px feather.
 */
function coverageFromSdf(dist, feather = 1.0) {
  const t = 0.5 - dist / feather;
  return Math.max(0, Math.min(1, t));
}

/**
 * Composite foreground RGBA (straight alpha) over pixel buffer at (x, y).
 */
function blendPixel(buf, width, x, y, r, g, b, alpha) {
  if (alpha <= 0) return;
  const idx = (y * width + x) * 4;
  const a = Math.min(1, Math.max(0, alpha));
  const dstA = buf[idx + 3] / 255;
  const outA = a + dstA * (1 - a);
  if (outA <= 0) return;

  buf[idx] = Math.round((r * a + buf[idx] * dstA * (1 - a)) / outA);
  buf[idx + 1] = Math.round((g * a + buf[idx + 1] * dstA * (1 - a)) / outA);
  buf[idx + 2] = Math.round((b * a + buf[idx + 2] * dstA * (1 - a)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

/**
 * Draw a crisp clipboard glyph into an RGBA buffer of size x size in the given RGB color.
 * Uses vector SDF scaled to `size` for 32+ px, and crisp pixel-aligned geometry for 16px.
 */
function drawClipboardGlyph(size, color) {
  const buf = new Uint8Array(size * size * 4);
  const [cr, cg, cb] = color;

  if (size === 16) {
    // Hand-aligned 16x16 bitmap for razor-sharp macOS 1x menu bar rendering.
    const rows = [
      '................',
      '.....######.....',
      '....##....##....',
      '..####....####..',
      '..#..........#..',
      '..#..........#..',
      '..#..######..#..',
      '..#..........#..',
      '..#..######..#..',
      '..#..........#..',
      '..#..####....#..',
      '..#..........#..',
      '..#..........#..',
      '..#..........#..',
      '..############..',
      '................',
    ];
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        if (rows[y][x] === '#') {
          blendPixel(buf, 16, x, y, cr, cg, cb, 1);
        }
      }
    }
    return buf;
  }

  // Normalized coordinates [0..1] for 32px tray and 512px icon glyph.
  const s = size;
  const feather = 1.0 / s;

  for (let y = 0; y < s; y += 1) {
    for (let x = 0; x < s; x += 1) {
      const px = (x + 0.5) / s;
      const py = (y + 0.5) / s;

      // Outer board rounded rect and inner cutout -> hollow board outline
      const boardOuter = sdRoundedBox(px, py, 0.5, 0.555, 0.34, 0.365, 0.065);
      const boardInner = sdRoundedBox(px, py, 0.5, 0.555, 0.27, 0.295, 0.03);
      const boardRing = Math.max(boardOuter, -boardInner);

      // Top clip notch cutout so clip reads cleanly over board top border
      const clipCutout = sdRoundedBox(px, py, 0.5, 0.19, 0.185, 0.095, 0.045);
      const boardMasked = Math.max(boardRing, -clipCutout);

      // Clip itself (pill / rounded arch)
      const clipOuter = sdRoundedBox(px, py, 0.5, 0.175, 0.155, 0.08, 0.04);
      const clipInner = sdRoundedBox(px, py, 0.5, 0.175, 0.085, 0.025, 0.015);
      const clipShape = Math.max(clipOuter, -clipInner);

      // Three clean text lines inside the clipboard
      const line1 = sdRoundedBox(px, py, 0.5, 0.43, 0.18, 0.03, 0.015);
      const line2 = sdRoundedBox(px, py, 0.5, 0.56, 0.18, 0.03, 0.015);
      const line3 = sdRoundedBox(px, py, 0.44, 0.69, 0.12, 0.03, 0.015);

      const dist = Math.min(boardMasked, clipShape, line1, line2, line3);
      const alpha = coverageFromSdf(dist, feather);
      blendPixel(buf, s, x, y, cr, cg, cb, alpha);
    }
  }

  return buf;
}

/**
 * Draw the 512x512 app icon: #4F46E5 rounded square with centered white clipboard glyph.
 */
function drawAppIcon(size = 512) {
  const buf = new Uint8Array(size * size * 4);
  const feather = 1.0 / size;

  // Background rounded square in #4F46E5
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const px = (x + 0.5) / size;
      const py = (y + 0.5) / size;
      const bgDist = sdRoundedBox(px, py, 0.5, 0.5, 0.44, 0.44, 0.18);
      const bgAlpha = coverageFromSdf(bgDist, feather);
      blendPixel(buf, size, x, y, 0x4f, 0x46, 0xe5, bgAlpha);
    }
  }

  // White clipboard glyph scaled nicely inside the rounded square
  const glyphSize = Math.round(size * 0.68);
  const offset = Math.round((size - glyphSize) / 2);
  const glyph = drawClipboardGlyph(glyphSize, [0xff, 0xff, 0xff]);
  for (let gy = 0; gy < glyphSize; gy += 1) {
    for (let gx = 0; gx < glyphSize; gx += 1) {
      const srcIdx = (gy * glyphSize + gx) * 4;
      const alpha = glyph[srcIdx + 3] / 255;
      if (alpha > 0) {
        blendPixel(buf, size, offset + gx, offset + gy, 0xff, 0xff, 0xff, alpha);
      }
    }
  }

  return buf;
}

function writePng(relPath, width, height, rgba) {
  const fullPath = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, encodePng(width, height, rgba));
}

function main() {
  writePng('assets/trayTemplate.png', 16, 16, drawClipboardGlyph(16, [0x00, 0x00, 0x00]));
  writePng('assets/trayTemplate@2x.png', 32, 32, drawClipboardGlyph(32, [0x00, 0x00, 0x00]));
  writePng('assets/tray-win.png', 32, 32, drawClipboardGlyph(32, [0xe5, 0xe7, 0xeb]));
  writePng('build/icon.png', 512, 512, drawAppIcon(512));
  console.log('Generated icons in assets/ and build/icon.png');
}

main();

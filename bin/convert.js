#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { prepare, buildOutput } = require('../src/core/pipeline');

const USAGE = [
  'Usage: node bin/convert.js [--text FILE] [--html FILE] [--piece ID] [--medium] [--out markdown|html|pieces]',
  '',
  'Options:',
  '  --text FILE    Read plain text input from FILE (use - for stdin)',
  '  --html FILE    Read HTML input from FILE',
  '  --piece ID     Piece id to output (default: all)',
  '  --medium       Use Medium mode (tables rendered as preformatted text)',
  '  --out FORMAT   Output format: html (default), markdown, or pieces',
  '  -h, --help     Show this help message',
].join('\n');

/**
 * Read a CLI argument value, exiting with code 2 if missing.
 * @param {Array<string>} argv
 * @param {number} index
 * @param {string} flag
 * @returns {string}
 */
function requireValue(argv, index, flag) {
  if (index + 1 >= argv.length) {
    console.error(`Missing value for ${flag}`);
    process.exit(2);
  }
  return argv[index + 1];
}

/**
 * Parse CLI arguments into an options object.
 * @param {Array<string>} argv
 * @returns {{ textFile: string | null, htmlFile: string | null, pieceId: string, medium: boolean, out: string, help: boolean }}
 */
function parseArgs(argv) {
  const opts = {
    textFile: null,
    htmlFile: null,
    pieceId: 'all',
    medium: false,
    out: 'html',
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--text') {
      opts.textFile = requireValue(argv, i, arg);
      i += 1;
    } else if (arg === '--html') {
      opts.htmlFile = requireValue(argv, i, arg);
      i += 1;
    } else if (arg === '--piece') {
      opts.pieceId = requireValue(argv, i, arg);
      i += 1;
    } else if (arg === '--medium') {
      opts.medium = true;
    } else if (arg === '--out') {
      opts.out = requireValue(argv, i, arg);
      i += 1;
    } else {
      console.error(`Unknown option: ${arg}`);
      process.exit(2);
    }
  }

  return opts;
}

function readInputFile(filePath) {
  if (filePath === '-') {
    return fs.readFileSync(0, 'utf8');
  }
  return fs.readFileSync(filePath, 'utf8');
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(USAGE);
    return;
  }

  if (!['html', 'markdown', 'pieces'].includes(opts.out)) {
    console.error(`Unknown --out format: ${opts.out}`);
    process.exit(2);
  }

  const text = opts.textFile !== null
    ? readInputFile(opts.textFile)
    : (opts.htmlFile === null && !process.stdin.isTTY ? fs.readFileSync(0, 'utf8') : '');
  const html = opts.htmlFile !== null ? readInputFile(opts.htmlFile) : '';

  const result = prepare({ text, html });

  if (opts.out === 'pieces') {
    const summary = result.pieces.map(({ id, kind, label }) => ({ id, kind, label }));
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  const piece = result.pieces.find((p) => p.id === opts.pieceId);
  if (!piece) {
    console.error(`Unknown piece: ${opts.pieceId}`);
    process.exit(2);
  }

  if (opts.out === 'markdown') {
    process.stdout.write(`${piece.markdown}\n`);
    return;
  }

  const output = buildOutput(piece, { medium: opts.medium });
  process.stdout.write(`${output.html !== null ? output.html : output.text}\n`);
}

main();

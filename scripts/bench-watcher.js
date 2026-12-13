'use strict';

// Benchmark for the clipboard watcher's polling strategy.
// Runs the real watcher on a virtual clock through a simulated workday and reports:
//   - pasteboard reads (each one is an IPC round-trip to the OS clipboard)
//   - worst-case delay from a copy to formatted HTML being on the clipboard
// No Electron needed: the clipboard, the timer and the user's keyboard and mouse input are all simulated.

const { createClipboardWatcher } = require('../src/app/clipboard-watcher');

const BUDGET_MS = 300; // a copy must be formatted before the user can paste it
const AWAY_AFTER_MS = 60_000; // no keyboard or mouse input for 60 s = the user is away

// Simulated workday: minutes active at the Mac, then minutes away (meetings, lunch, breaks).
const WORKDAY = [
  [90, 'active'], [15, 'away'],
  [120, 'active'], [60, 'away'],
  [100, 'active'], [45, 'away'],
  [60, 'active'], [30, 'away'],
];

// Polling strategies to compare. Each one runs through the same workday.
const STRATEGIES = [
  { name: 'Current: fixed 150 ms', intervalMs: 150 },
  { name: 'Easy fix: fixed 1 s', intervalMs: 1000 },
  { name: 'Away-aware 150 ms', intervalMs: 150, awayAware: true },
];

// Small seeded random generator, so every run produces the same copies at the same times.
function seededRandom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Copy times (ms) during active periods: one copy every 5 to 90 seconds.
function buildCopyTimes() {
  const random = seededRandom(42);
  const copies = [];
  let start = 0;
  for (const [minutes, state] of WORKDAY) {
    const end = start + minutes * 60_000;
    if (state === 'active') {
      let t = start + 2_000 + Math.floor(random() * 3_000); // first copy right after coming back
      while (t < end) {
        copies.push(t);
        t += 5_000 + Math.floor(random() * 85_000);
      }
    }
    start = end;
  }
  return { copies, dayMs: start };
}

function isActiveAt(ms) {
  let start = 0;
  for (const [minutes, state] of WORKDAY) {
    const end = start + minutes * 60_000;
    if (ms < end) return state === 'active';
    start = end;
  }
  return false;
}

async function runStrategy(strategy, { copies, dayMs }) {
  let now = 0;
  let lastInputAt = 0;
  let clipboardText = 'start of day';
  let clipboardHtml = '';
  let reads = 0;
  let pendingCopyAt = null;
  let worstDelayMs = 0;
  let lateCopies = 0;
  let tickEveryMs = null;

  const watcher = createClipboardWatcher({
    readText: async () => {
      reads += 1;
      return clipboardText;
    },
    readHTML: async () => {
      reads += 1;
      return clipboardHtml;
    },
    write: async ({ html }) => {
      clipboardHtml = html;
      if (pendingCopyAt !== null) {
        const delay = now - pendingCopyAt;
        worstDelayMs = Math.max(worstDelayMs, delay);
        if (delay > BUDGET_MS) lateCopies += 1;
        pendingCopyAt = null;
      }
    },
    convert: ({ text }) => ({ html: `<p data-clean-paste="1">${text}</p>` }),
    intervalMs: strategy.intervalMs,
    isAway: strategy.awayAware ? () => now - lastInputAt >= AWAY_AFTER_MS : undefined,
    setIntervalImpl: (_fn, ms) => {
      tickEveryMs = ms;
      return 1;
    },
    clearIntervalImpl: () => {},
  });

  await watcher.start();
  reads = 0; // don't count the start-up read

  let nextCopy = 0;
  for (now = tickEveryMs; now <= dayMs; now += tickEveryMs) {
    if (isActiveAt(now)) lastInputAt = now; // keyboard and mouse activity while at the Mac
    while (nextCopy < copies.length && copies[nextCopy] <= now) {
      clipboardText = `copy #${nextCopy + 1}`;
      clipboardHtml = '';
      pendingCopyAt = copies[nextCopy];
      lastInputAt = Math.max(lastInputAt, copies[nextCopy]); // pressing Cmd+C is input too
      nextCopy += 1;
    }
    await watcher.tick();
  }
  watcher.stop();

  const hours = dayMs / 3_600_000;
  return {
    strategy: strategy.name,
    'reads / hour': Math.round(reads / hours),
    'worst delay (ms)': worstDelayMs,
    'late copies': lateCopies,
    [`within ${BUDGET_MS} ms`]: lateCopies === 0 ? 'PASS' : 'FAIL',
  };
}

async function main() {
  const day = buildCopyTimes();
  console.log(
    `Simulated workday: ${(day.dayMs / 3_600_000).toFixed(1)} h, ${day.copies.length} copies, ` +
      `budget ${BUDGET_MS} ms\n`,
  );
  const rows = [];
  for (const strategy of STRATEGIES) {
    rows.push(await runStrategy(strategy, day));
  }
  console.table(rows);
}

main();

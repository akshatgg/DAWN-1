'use strict';

// Benchmark for Medium-mode table images ("Tables as images (Medium)").
// Runs Pastewise's real table renderer inside Electron and reports, for each renderer strategy:
//   - paste-time latency: from the user's click in the picker until the table image is ready
//   - idle memory: extra memory the app keeps while nobody is pasting
// Run it with the green arrow next to "bench:tables" in package.json.

const { app } = require('electron');
const tableImage = require('../src/app/table-image');

const BUDGET_MS = 100; // a paste has to feel instant
const IDLE_BUDGET_MB = 5; // Pastewise sits in the menu bar all day, so idle memory must not grow
const PASTES = 8; // pastes per strategy
const PICKER_OPEN_MS = 800; // how long the picker is on screen while the user chooses
const IDLE_GAP_MS = 1000; // quiet time between pastes

const TABLE = [
  '| Strategy | Reads per hour | Worst delay |',
  '| --- | --- | --- |',
  '| Current | 30000 | 149 ms |',
  '| Easy fix | 4521 | 989 ms |',
  '| Presence-aware | 21595 | 149 ms |',
].join('\n');

// Renderer strategies to compare.
const STRATEGIES = [
  { name: 'Current: new renderer per paste', warm: 'never' },
  { name: 'Easy fix: renderer always warm', warm: 'always' },
  { name: 'Warm only while the picker is open', warm: 'picker' },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const memoryMB = () => app.getAppMetrics().reduce((sum, m) => sum + m.memory.workingSetSize, 0) / 1024;

async function runStrategy({ name, warm }) {
  await sleep(IDLE_GAP_MS);
  const baseline = memoryMB();
  if (warm === 'always') tableImage.prewarmTableRenderer();
  const times = [];
  let idle = 0;
  for (let i = 0; i < PASTES; i += 1) {
    await sleep(IDLE_GAP_MS);
    idle = Math.max(idle, memoryMB() - baseline);
    if (warm === 'picker') {
      tableImage.prewarmTableRenderer();
      await sleep(PICKER_OPEN_MS);
    }
    const start = performance.now();
    await tableImage.renderTableImage(TABLE);
    times.push(performance.now() - start);
    if (warm === 'always') tableImage.prewarmTableRenderer();
  }
  tableImage.releaseTableRenderer();
  times.sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)];
  return {
    strategy: name,
    'median ms': Math.round(median),
    'worst ms': Math.round(times[times.length - 1]),
    'idle MB': Math.round(idle),
    latency: median <= BUDGET_MS ? 'PASS' : 'FAIL',
    memory: idle <= IDLE_BUDGET_MB ? 'PASS' : 'FAIL',
  };
}

// Each render closes its hidden window; keep the benchmark alive like the real menu-bar app does.
app.on('window-all-closed', () => {});

app.whenReady().then(async () => {
  // One untimed render first: it starts Electron's shared GPU process, which every strategy needs anyway.
  await tableImage.renderTableImage(TABLE);
  const rows = [];
  for (const strategy of STRATEGIES) {
    rows.push(await runStrategy(strategy));
  }
  console.table(rows);
  console.log(`Budgets: ${BUDGET_MS} ms median per paste, ${IDLE_BUDGET_MB} MB extra idle memory.`);
  app.quit();
});

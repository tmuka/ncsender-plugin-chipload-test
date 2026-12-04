// The test grids and their programs, checked by running the G-code through
// a small simulator rather than comparing text.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const F = require('../lib/feeds-test.cjs');
const { startingFeeds } = require('ncsender-feeds');

const LIM = { maxFeed: 5000, maxPlunge: 1000, maxRpm: 24000, minRpm: 8000 };
const T5 = { dia: 6.35, flutes: 2, number: 5, name: '1/4 in 2 flute upcut', rpm: 18000, feed: 2743, depth: 3.175, plunge: 823 };
const T7 = { dia: 3.175, flutes: 1, number: 7, name: '1/8 in O flute', rpm: 18000, feed: 1500, depth: 1.6, plunge: 450 };

function params(testName, extra = {}) {
  const base = { rpm: 18000, feed: 2743, depth: 3.175, stepoverPct: 45 };
  const d = F.defaults(testName, base, LIM);
  const kind = { speeds: 'rpm', depth: 'depth', stepover: 'stepover' }[testName];
  return Object.assign({
    test: testName,
    rows: kind ? F.spread(d.rFrom, d.rTo, d.rows, F.stepFor(kind, d.rFrom, d.rTo)) : [],
    cols: F.spread(d.cFrom, d.cTo, d.cols, F.stepFor(testName === 'tools' ? 'feedPct' : 'feed', d.cFrom, d.cTo)),
    tool: T5, tools: [T5, T7], rpm: 18000, feed: 2743, plunge: 823, depth: 3.175, stepoverPct: 45,
    slotLength: 40, pocketSize: 25, gap: 6, labels: 'letters', clearance: 5, rampAngle: 5,
    safeZCommand: true, spindleDelay: 4, toolChange: true, lim: LIM, material: 'MDF / Plywood',
  }, extra);
}

// Runs a program: every G1 segment with its feed, every G0, the spindle
// speed and tool at each move.
function run(gcode) {
  const pos = { x: 0, y: 0, z: null }, moves = [];
  let f = null, s = null, t = null, units = null;
  for (const raw of gcode.split('\n')) {
    const line = raw.replace(/\(.*?\)/g, '').replace(/;.*$/, '').trim();
    if (!line) continue;
    if (/^\$SAFEZ/.test(line) || /G53/.test(line)) { pos.z = Infinity; continue; }
    const w = {};
    for (const m of line.matchAll(/([A-Z])(-?\d+(?:\.\d+)?)/g)) {
      if (m[1] === 'G' || m[1] === 'M') (w[m[1]] = w[m[1]] || []).push(+m[2]); else w[m[1]] = +m[2];
    }
    if (w.G && w.G.includes(21)) units = 'mm';
    if (w.M && w.M.includes(3)) s = w.S;
    if (w.M && w.M.includes(5)) s = null;
    if (w.M && w.M.includes(6)) t = w.T;
    if (w.F != null) f = w.F;
    const motion = w.G && (w.G.includes(0) ? 0 : w.G.includes(1) ? 1 : null);
    if (motion == null) continue;
    const to = { x: w.X ?? pos.x, y: w.Y ?? pos.y, z: w.Z ?? pos.z };
    moves.push({ g: motion, from: { ...pos }, to, f, s, t, units });
    Object.assign(pos, to);
  }
  return moves;
}

test('spread: evenly from a to b, rounded to the step', () => {
  assert.deepEqual(F.spread(1000, 3000, 5, 50), [1000, 1500, 2000, 2500, 3000]);
  assert.deepEqual(F.spread(7, 7, 1), [7]);
  assert.deepEqual(F.spread(0.5, 1.5, 3, 0.05), [0.5, 1, 1.5]);
});

test('defaults sit around the starting feeds and inside the machine', () => {
  const base = { rpm: 18000, feed: 2743, depth: 3.175, stepoverPct: 45 };
  const s = F.defaults('speeds', base, LIM);
  // 18000 x 0.75 = 13500, x 1.25 = 22500; feed 2743 x 0.6 = 1645.8 -> 1650, x 1.4 = 3840.2 -> 3850
  assert.deepEqual(s, { rFrom: 13500, rTo: 22500, rows: 3, cFrom: 1650, cTo: 3850, cols: 5 });
  // A spindle that tops out at 20000 and a 3000 mm/min machine hold the grid
  const held = F.defaults('speeds', base, { maxFeed: 3000, maxRpm: 20000, minRpm: 15000 });
  assert.equal(held.rFrom, 15000);
  assert.equal(held.rTo, 20000);
  assert.ok(held.cTo <= 3000);
  const d = F.defaults('depth', base, LIM);
  // 3.175 x 0.5 = 1.5875 -> 1.6; x 1.5 = 4.7625 -> 4.75
  assert.equal(d.rFrom, 1.6);
  assert.equal(d.rTo, 4.75);
  const so = F.defaults('stepover', base, LIM);
  // 45 x 0.5 = 22.5 -> 25 (to 5s: 4.5 rounds to 5); 45 x 1.5 = 67.5 -> 70
  assert.deepEqual([so.rFrom, so.rTo], [25, 70]);
});

test('refine: one step either side of the picked cell, as many cells as before', () => {
  const o = { rFrom: 13500, rTo: 22500, rows: 3, cFrom: 1650, cTo: 3850, cols: 5 };
  // row step 4500, column step 550: around 18000 and 2750
  const n = F.refine('speeds', o, { row: 18000, col: 2750 }, LIM);
  assert.deepEqual([n.rFrom, n.rTo, n.rows, n.cFrom, n.cTo, n.cols], [13500, 22500, 3, 2200, 3300, 5]);
  // At the spindle's top the range shifts down rather than past it
  const top = F.refine('speeds', o, { row: 22500, col: 3850 }, LIM);
  assert.ok(top.rTo <= 24000 && top.rFrom >= 8000, JSON.stringify(top));
  assert.equal(top.rTo - top.rFrom, 9000);
  assert.ok(top.cTo <= 5000);
  // A second round is finer
  const again = F.refine('speeds', n, { row: 18000, col: 2750 }, LIM);
  assert.ok(again.cTo - again.cFrom < n.cTo - n.cFrom);
});

test('each cell carries its own setting and chip load', () => {
  const cells = F.settings(params('speeds'));
  assert.equal(cells.length, 15);
  const a1 = cells.find((c) => c.r === 0 && c.c === 0);
  // 1650 / (13500 x 2) = 0.0611
  assert.equal(a1.rpm, 13500);
  assert.equal(a1.feed, 1650);
  assert.ok(Math.abs(a1.chip - 0.0611) < 1e-4);
  const tools = F.settings(params('tools'));
  const b3 = tools.find((c) => c.r === 1 && c.c === 2);
  // T7 at 100% of its 1500 feed, 1 flute: 1500 / 18000 = 0.0833
  assert.equal(b3.tool, T7);
  assert.equal(b3.feed, 1500);
  assert.ok(Math.abs(b3.chip - 0.0833) < 1e-4);
});

for (const name of ['speeds', 'depth', 'stepover', 'tools']) {
  test(`${name}: every line fits Grbl, grblHAL and FluidNC`, () => {
    const r = F.program(params(name, { labels: 'values', rowText: (v) => String(v), colText: (v) => String(v) }));
    for (const line of r.gcode.split('\n')) {
      assert.ok(line.length <= 79, line);
      assert.ok(!/[^\x20-\x7e]|[!?~]/.test(line), line);
    }
  });

  test(`${name}: cuts only inside the test, at each cell's depth, ramping in`, () => {
    const p = params(name);
    const r = F.program(p);
    assert.equal(r.problem, undefined);
    const L = r.layout, moves = run(r.gcode);
    const tan = Math.tan(5 * Math.PI / 180);
    const deepest = Math.max(...L.cells.map((c) => c.depth));
    for (const m of moves) {
      assert.equal(m.units, 'mm');
      if (m.g === 0) {
        // rapids never go below the lead-in height, and never sideways low
        assert.ok(m.to.z == null || m.to.z === Infinity || m.to.z >= 0.5 - 1e-9, JSON.stringify(m));
        if (m.to.x !== m.from.x || m.to.y !== m.from.y) assert.ok(m.from.z == null || m.from.z >= 5 - 1e-9, JSON.stringify(m));
        continue;
      }
      assert.ok(m.s > 0, 'spindle on while cutting');
      assert.ok(m.to.z >= -deepest - 1e-9);
      assert.ok(m.to.x >= -1e-9 && m.to.y >= -1e-9 && m.to.x <= L.size[0] + 1e-9 && m.to.y <= L.size[1] + 1e-9);
      // into the stock: never steeper than the ramp, except a label's plunge
      const dz = m.from.z - m.to.z, dxy = Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y);
      if (dz > 1e-9 && m.to.z < 0 && m.to.z < -0.3 - 1e-9) assert.ok(dz <= dxy * tan + 0.002, JSON.stringify(m)); // coordinates to 0.001
    }
    // Every cell: its whole path cut at its own depth, feed and speed
    for (const c of L.cells) {
      const r2 = c.dia / 2;
      const at = moves.filter((m) => m.g === 1 && Math.abs(m.to.z + c.depth) < 1e-6 && Math.abs(m.from.z + c.depth) < 1e-6
        && m.to.x >= c.x - 1e-3 && m.to.x <= c.x + c.w + 1e-3 && m.to.y >= c.y - 1e-3 && m.to.y <= c.y + c.h + 1e-3);
      assert.ok(at.length, c.name + ' cut at depth');
      for (const m of at) {
        assert.equal(m.f, Math.round(c.feed), c.name);
        assert.equal(m.s, Math.round(c.rpm), c.name);
        if (name === 'tools') assert.equal(m.t, c.tool.number, c.name);
      }
      // the bit stays inside its cell
      for (const m of at) {
        // (coordinates are written to 0.001 mm)
        assert.ok(m.to.x - r2 >= c.x - 1e-3 && m.to.x + r2 <= c.x + c.w + 1e-3, c.name + ' x ' + m.to.x);
        assert.ok(m.to.y - r2 >= c.y - 1e-3 && m.to.y + r2 <= c.y + c.h + 1e-3, c.name + ' y ' + m.to.y);
      }
      if (!L.pocket) {
        // the slot's full length at depth, every 0.5 mm
        const y = c.y + c.h / 2;
        for (let x = c.x + r2; x <= c.x + c.w - r2 + 1e-9; x += 0.5) {
          assert.ok(at.some((m) => Math.min(m.from.x, m.to.x) - 1e-3 <= x && x <= Math.max(m.from.x, m.to.x) + 1e-3 && Math.abs(m.to.y - y) < 1e-3), `${c.name} at x ${x}`);
        }
      } else {
        // the floor cleared: rows no further apart than the stepover
        const ys = [...new Set(at.filter((m) => m.from.y === m.to.y).map((m) => +m.to.y.toFixed(6)))].sort((a, b) => a - b);
        assert.ok(ys[0] <= c.y + r2 + 1e-3 && ys[ys.length - 1] >= c.y + c.h - r2 - 1e-3, c.name);
        for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] <= c.dia * c.stepoverPct / 100 + 1e-3, c.name);
      }
    }
    // Cells keep at least the Gap between them
    for (const a of L.cells) for (const b of L.cells) {
      if (a === b) continue;
      const apartX = a.x + a.w + p.gap - 1e-6 <= b.x || b.x + b.w + p.gap - 1e-6 <= a.x;
      const apartY = a.y + a.h + p.gap - 1e-6 <= b.y || b.y + b.h + p.gap - 1e-6 <= a.y;
      assert.ok(apartX || apartY, a.name + ' vs ' + b.name);
    }
  });
}

test('the spindle changes speed once per row, the slowest feed first in each row', () => {
  const r = F.program(params('speeds'));
  const m3 = r.gcode.split('\n').filter((l) => /^M3 /.test(l));
  assert.deepEqual(m3.map((l) => +l.match(/S(\d+)/)[1]), [13500, 18000, 22500]);
  const order = r.gcode.split('\n').filter((l) => /^\([A-Z]\d+:/.test(l)).slice(15).map((l) => l.slice(1, 3));
  assert.deepEqual(order.slice(0, 5), ['A1', 'A2', 'A3', 'A4', 'A5']);
  assert.equal((r.gcode.match(/^G4 P4$/gm) || []).length, 3, 'a wait after each speed change');
});

test('tools: a tool change before each row, the spindle off first; one tool: M6 only with a tool changer', () => {
  const r = F.program(params('tools'));
  const lines = r.gcode.split('\n');
  const m6 = lines.filter((l) => /^M6 /.test(l));
  assert.deepEqual(m6.map((l) => l.split(' ')[1]), ['T5', 'T7']);
  const i = lines.indexOf(m6[1]);
  assert.ok(lines.slice(i - 3, i).includes('M5 ; Spindle off'));
  assert.ok(!/^M6 /m.test(F.program(params('speeds', { toolChange: false })).gcode));
});

test('safe Z: $SAFEZ when ncSender has it, else G53 to the Safe Z setting or machine Z0', () => {
  assert.match(F.program(params('speeds')).gcode, /^\$SAFEZ/m);
  const g53 = F.program(params('speeds', { safeZCommand: false, safeZMm: -5 })).gcode;
  assert.match(g53, /^G53 G0 Z-5 ; Safe Z$/m);
  assert.doesNotMatch(g53, /\$SAFEZ/);
  assert.match(F.program(params('speeds', { safeZCommand: false, safeZMm: null })).gcode, /^G53 G0 Z0 /m);
  // inches again at the end for an inch machine
  assert.match(F.program(params('speeds', { imperial: true })).gcode, /G20 ; Back to inches\nM30\n$/);
});

test('the machine limits hold a cell back, and say so', () => {
  const r = F.program(params('speeds', { cols: [4000, 6000], lim: { maxFeed: 5000, maxRpm: 20000, minRpm: 15000 } }));
  assert.ok(!/F6000/.test(r.gcode));
  assert.ok(!/S22500|S13500/.test(r.gcode));
  assert.ok(r.warnings.some((w) => /held to the machine max 5000/.test(w)));
  assert.ok(r.warnings.some((w) => /spindle max 20000/.test(w)));
  assert.ok(r.warnings.some((w) => /spindle min 15000/.test(w)));
});

test('labels: letters, values or none; refused when too small for the bit', () => {
  const letters = F.layout(params('speeds'));
  assert.ok(letters.labels.length > 0);
  assert.ok(letters.labelH >= 3 * 6.35);
  assert.equal(F.layout(params('speeds', { labels: 'off' })).labels.length, 0);
  const tight = F.layout(params('speeds', { labels: 'values', rowText: (v) => String(v), colText: (v) => String(v), slotLength: 20, gap: 2 }));
  assert.ok(tight.problems.some((p) => /labels are too small/.test(p)));
  assert.match(F.program(params('speeds', { slotLength: 10 })).problem, /Slot Length must be at least 3x the bit/);
});

test('works from startingFeeds for every material', () => {
  const { MATERIALS } = require('ncsender-feeds');
  for (const m of Object.keys(MATERIALS)) {
    const b = startingFeeds(3.175, 2, m, LIM);
    const base = { rpm: b.rpm, feed: b.feedMm, depth: b.stepMm, stepoverPct: b.stepoverPct };
    for (const t of ['speeds', 'depth', 'stepover']) {
      const d = F.defaults(t, base, LIM);
      const kind = { speeds: 'rpm', depth: 'depth', stepover: 'stepover' }[t];
      const tool = { dia: 3.175, flutes: 2, number: 0 };
      const r = F.program(Object.assign(params(t), {
        tool, rpm: b.rpm, feed: b.feedMm, plunge: b.plungeMm, depth: b.stepMm, stepoverPct: b.stepoverPct,
        rows: F.spread(d.rFrom, d.rTo, d.rows, F.stepFor(kind, d.rFrom, d.rTo)),
        cols: F.spread(d.cFrom, d.cTo, d.cols, F.stepFor('feed', d.cFrom, d.cTo)), rampAngle: MATERIALS[m].ramp,
      }));
      assert.equal(r.problem, undefined, m + ' ' + t);
      assert.ok(r.minutes > 0 && r.minutes < 60, m + ' ' + t + ' ' + r.minutes);
      assert.ok(r.layout.cells.every((c) => c.feed > 0 && c.feed <= 5000 && c.depth > 0), m + ' ' + t);
    }
  }
});

// Chipload Test: a grid of test cuts in a scrap of the material, each
// cell at its own setting, so the best one can be picked by its chips, its
// sound and its finish. Like ncLaser's material test (power across, speed
// up), for an end mill in a spindle: the columns are feed rates, the rows
// spindle speeds, depths of cut, stepovers or tools. The starting point
// comes from ncsender-feeds' startingFeeds; this file only lays out the
// grid and writes the program.
//
// Sizes in mm, feeds in mm/min; programs are written in mm (G21). X0 Y0 is
// the front left corner of the test (labels included), Z0 the top of the
// stock. Plain ES5: config.html runs it inline.
var FeedsTest = (function () {
  var font = typeof module !== 'undefined' && module.exports && typeof require === 'function'
    ? require('./stroke-font.cjs')
    : { textStrokes: textStrokes, textWidth: textWidth };

  // What each test varies. Columns are always the feed rate (in mm/min, or
  // for Tools a % of each tool's own starting feed).
  var TESTS = {
    speeds: { name: 'Speeds', rows: 'rpm', cell: 'slot',
      about: 'Spindle RPM up, feed rate across: one slot per cell at one depth. Finds the chip load.' },
    depth: { name: 'Depth', rows: 'depth', cell: 'slot',
      about: 'Depth of cut up, feed rate across, at one RPM. Finds how deep a pass the machine takes.' },
    stepover: { name: 'Stepover', rows: 'stepover', cell: 'pocket',
      about: 'Stepover up, feed rate across: a small pocket per cell. Compare the floors for finish.' },
    tools: { name: 'Tools', rows: 'tool', cell: 'slot',
      about: 'One row per tool, each at its own starting feeds, feed (% of it) across. Compares bits.' }
  };

  var LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  var MAX_ROWS = 12, MAX_COLS = 12;

  function round(v, step) {
    var dec = Math.max(0, -Math.floor(Math.log(step) / Math.LN10 + 1e-9));
    return +(Math.round(v / step) * step).toFixed(dec);
  }
  // n values from a to b, evenly spaced, rounded to `step` (ncLaser's spread)
  function spread(a, b, n, step) {
    n = Math.max(1, Math.min(50, Math.floor(n) || 1));
    step = step || 1;
    var out = [];
    for (var i = 0; i < n; i++) out.push(round(n === 1 ? a : a + ((b - a) * i) / (n - 1), step));
    return out;
  }
  // The step values of each kind are rounded to.
  function stepFor(kind, lo, hi) {
    var span = Math.abs(hi - lo);
    if (kind === 'rpm') return span >= 4000 ? 500 : 100;
    if (kind === 'feed') return span >= 1000 ? 50 : span >= 50 ? 10 : 1;
    if (kind === 'depth') return span >= 2 ? 0.1 : 0.05;
    if (kind === 'stepover' || kind === 'feedPct') return span >= 20 ? 5 : 1;
    return 1;
  }
  var clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };

  // The first round's grid around the starting feeds. base: { rpm, feed,
  // depth, stepoverPct } (startingFeeds' rpm, feedMm, stepMm, stepoverPct),
  // and the bit's dia and fluteLength when known; lim: { maxFeed, maxRpm,
  // minRpm }. Wide on purpose: every machine finds a good cell somewhere;
  // Refine then narrows around it. Feeds stop at the machine's max, or at
  // 4000 mm/min (startingFeeds' starting cap) when it isn't known; depths
  // at the flutes and at one bit diameter (a full-width slot).
  // Returns { rFrom, rTo, rows, cFrom, cTo, cols } (Tools: rows from the list).
  function defaults(test, base, lim) {
    lim = lim || {};
    var maxFeed = lim.maxFeed > 0 ? lim.maxFeed : 4000;
    var maxRpm = lim.maxRpm > 0 ? lim.maxRpm : 24000, minRpm = lim.minRpm > 0 ? lim.minRpm : 0;
    var feedRange = function (lo, hi, n) {
      var a = Math.min(base.feed * lo, maxFeed), b = Math.min(base.feed * hi, maxFeed);
      var st = stepFor('feed', a, b);
      return { cFrom: round(a, st), cTo: round(b, st), cols: n };
    };
    var o;
    if (test === 'speeds') {
      var a = clamp(base.rpm * 0.75, minRpm, maxRpm), b = clamp(base.rpm * 1.25, minRpm, maxRpm);
      var st = stepFor('rpm', a, b);
      o = { rFrom: round(a, st), rTo: round(b, st), rows: b - a >= 1000 ? 3 : 1 };
      return mix(o, feedRange(0.6, 1.4, 5));
    }
    if (test === 'depth') {
      var deepest = base.depth * 1.5;
      if (base.fluteLength > 0) deepest = Math.min(deepest, base.fluteLength);
      if (base.dia > 0) deepest = Math.min(deepest, base.dia);
      var d0 = Math.min(round(base.depth * 0.5, 0.05), deepest), d1 = Math.floor(deepest / 0.05 + 1e-9) * 0.05;
      d1 = +Math.max(d0, d1).toFixed(2);
      o = { rFrom: d0, rTo: d1, rows: d1 - d0 >= 0.1 ? 3 : 1 };
      return mix(o, feedRange(0.7, 1.3, 4));
    }
    if (test === 'stepover') {
      var s0 = clamp(Math.round(base.stepoverPct * 0.5 / 5) * 5, 5, 90);
      var s1 = clamp(Math.round(base.stepoverPct * 1.5 / 5) * 5, s0, 90);
      o = { rFrom: s0, rTo: s1, rows: s1 > s0 ? 3 : 1 };
      return mix(o, feedRange(0.8, 1.2, 3));
    }
    return { rFrom: null, rTo: null, rows: null, cFrom: 70, cTo: 130, cols: 5 };
  }
  function mix(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }

  // The next round around a picked cell: half a row step and half a column
  // step either side (to the midpoints with its neighbours), as many rows and
  // columns as before, so each round is (count - 1) times finer: 3 rows
  // halve the range, 5 columns quarter it. o: the grid's { rFrom, rTo, rows, cFrom,
  // cTo, cols }; cell: { row, col } values (row: RPM, depth or stepover;
  // col: feed, or % for Tools). Returns new settings (o is not changed).
  function refine(test, o, cell, lim) {
    lim = lim || {};
    var n = mix(o, {});
    var around = function (v, from, to, count, lo, hi, kind) {
      var stepV = count > 1 ? Math.abs(to - from) / (count - 1) : Math.abs(v) * 0.2;
      var a = v - stepV / 2, b = v + stepV / 2;
      if (a < lo) { b += lo - a; a = lo; }
      if (b > hi) { a = Math.max(lo, a - (b - hi)); b = hi; }
      var st = stepFor(kind, a, b);
      return [round(a, st), round(b, st)];
    };
    var cr = test === 'tools'
      ? around(cell.col, o.cFrom, o.cTo, o.cols, 10, 300, 'feedPct')
      : around(cell.col, o.cFrom, o.cTo, o.cols, 10, lim.maxFeed > 0 ? lim.maxFeed : 1e6, 'feed');
    n.cFrom = cr[0]; n.cTo = cr[1];
    if (test === 'speeds' || test === 'depth' || test === 'stepover') {
      var lo = test === 'speeds' ? (lim.minRpm > 0 ? lim.minRpm : 5000) : test === 'depth' ? 0.05 : 1;
      var hi = test === 'speeds' ? (lim.maxRpm > 0 ? lim.maxRpm : 24000) : test === 'depth' ? 1e3 : 100;
      var rr = around(cell.row, o.rFrom, o.rTo, o.rows, lo, hi, test === 'speeds' ? 'rpm' : test);
      n.rFrom = rr[0]; n.rTo = rr[1];
      if (n.rows < 2) n.rows = 3;
    }
    return n;
  }

  // Each cell's own settings. p: { test, rows: [...], cols: [...], tool:
  // { dia, flutes }, rpm, feed, plunge, depth, stepoverPct (the values the
  // test holds), tools: [{ dia, flutes, number, name, rpm, feed, plunge,
  // depth }] for Tools }. Returns [{ r, c, rpm, feed, plunge, depth,
  // stepoverPct, dia, flutes, tool, chip }].
  function settings(p) {
    var out = [];
    var rows = p.test === 'tools' ? (p.tools || []) : p.rows;
    for (var r = 0; r < rows.length; r++) {
      for (var c = 0; c < p.cols.length; c++) {
        var s = {
          r: r, c: c, rpm: p.rpm, feed: p.cols[c], plunge: p.plunge, depth: p.depth,
          stepoverPct: p.stepoverPct, dia: p.tool.dia, flutes: p.tool.flutes, tool: p.tool
        };
        if (p.test === 'speeds') s.rpm = rows[r];
        else if (p.test === 'depth') s.depth = rows[r];
        else if (p.test === 'stepover') s.stepoverPct = rows[r];
        else {
          var t = rows[r];
          s.tool = t; s.dia = t.dia; s.flutes = t.flutes; s.rpm = t.rpm; s.depth = t.depth;
          s.plunge = t.plunge; s.feed = Math.round(t.feed * p.cols[c] / 100);
          s.pct = p.cols[c];
        }
        s.chip = s.rpm > 0 && s.flutes > 0 ? s.feed / (s.rpm * s.flutes) : 0;
        // Material removed, cm3/min: a slot is the bit's width.
        var width = TESTS[p.test].cell === 'pocket' ? s.dia * s.stepoverPct / 100 : s.dia;
        s.mrr = width * s.depth * s.feed / 1000;
        out.push(s);
      }
    }
    return out;
  }

  // The order the cells are cut in. Depth and Stepover: easiest first, by
  // how much each removes (depth or stepover x feed; the RPM is held), so
  // every cut is at least as hard as the one before and stopping when one
  // sounds too hard leaves only harder ones. Speeds and Tools: row by row,
  // slowest feed first, as each row is one spindle speed or one tool.
  function cutOrder(cells, test) {
    var load = test === 'depth' ? function (s) { return s.depth * s.feed; }
      : test === 'stepover' ? function (s) { return s.stepoverPct * s.feed; } : null;
    return cells.slice().sort(function (a, b) {
      return (load ? load(a) - load(b) : a.r - b.r) || a.feed - b.feed || a.r - b.r || a.c - b.c;
    });
  }

  // The grid on the stock: cells, their cutting paths and the labels.
  // p (as settings, plus): slotLength, pocketSize, gap (wall between cells),
  // labels ('off' leaves them out of the program; they are still laid out
  // and drawn), labelH, rowText(v, r), colText(v, c): the values. Returns
  // { cells: [settings + x, y, w, h, name], labels: [strokes], engrave,
  // labelDia, labelH, size: [w, h], problems: [] }.
  function layout(p) {
    var cells = settings(p), problems = [];
    var len = p.lenText || function (mm) { return round(mm, 0.1) + ' mm'; };
    // Values that round to nothing (a Feed From of 20 to steps of 50)
    var none = function (what) { problems.push(what + ' comes to 0 in a cell: raise the From'); };
    if (cells.some(function (s) { return !(s.feed > 0); })) none(p.test === 'tools' ? 'Feed %' : 'Feed');
    if (cells.some(function (s) { return !(s.rpm > 0); })) none('Spindle RPM');
    if (cells.some(function (s) { return !(s.depth > 0); })) none('Depth of Cut');
    if (TESTS[p.test].cell === 'pocket' && cells.some(function (s) { return !(s.stepoverPct > 0); })) none('Stepover');
    // Rows or columns rounded to the same value cut the same cell twice
    var twice = function (list) { for (var i = 1; i < list.length; i++) if (list.indexOf(list[i]) < i) return true; return false; };
    if (p.test !== 'tools' && twice(p.rows)) problems.push('Two rows come to the same value: fewer Rows, or a wider range');
    if (twice(p.cols)) problems.push('Two columns come to the same value: fewer Columns, or a wider range');
    // Past the flutes, the shank rubs and a slot packs with chips
    cells.forEach(function (s) {
      var fl = s.tool && s.tool.fluteLength;
      if (fl > 0 && s.depth > fl + 1e-9 && !problems.some(function (q) { return /past the flutes/.test(q); })) {
        problems.push('Depth of Cut ' + len(s.depth) + ' is past the flutes (' + len(fl) + ')');
      }
    });
    // Tools: every row's tool must have a number to change to
    if (p.test === 'tools') {
      (p.tools || []).forEach(function (t, i) {
        if (!(t.number > 0)) problems.push((t.name || 'Row ' + (i + 1)) + ': the tool needs a tool number to change to');
      });
    }
    var pocket = TESTS[p.test].cell === 'pocket';
    var rowsN = p.test === 'tools' ? (p.tools || []).length : p.rows.length;
    var gap = Math.max(1, p.gap || 0);
    var maxDia = 0;
    cells.forEach(function (s) { maxDia = Math.max(maxDia, s.dia); });
    var cellW = pocket ? p.pocketSize : p.slotLength;
    if (!(cellW > 0)) problems.push(pocket ? 'Pocket Size must be more than 0' : 'Slot Length must be more than 0');
    if (!pocket && cellW < 3 * maxDia) problems.push('Slot Length must be at least 3x the bit (' + len(3 * maxDia) + ')');
    if (pocket && cellW < 3 * maxDia) problems.push('Pocket Size must be at least 3x the bit (' + len(3 * maxDia) + ')');
    // Row heights: a slot is the bit wide; a pocket is square.
    var rowH = [];
    for (var r = 0; r < rowsN; r++) {
      var d = p.test === 'tools' ? p.tools[r].dia : p.tool.dia;
      rowH.push(pocket ? cellW : d);
    }
    // Labels are cut with the last tool the program has in the spindle.
    var labelDia = p.test === 'tools' && rowsN ? p.tools[rowsN - 1].dia : p.tool.dia;
    // The values are always laid out, so the preview shows them; off only
    // leaves them out of the program.
    var engrave = p.labels !== 'off', labels = [];
    var rowText = p.rowText || function (v) { return v && typeof v === 'object' ? 'T' + v.number : String(v); };
    var colText = p.colText || function (v) { return String(v); };
    // Auto: 3.5x the bit (legible from 3x), at least 5 mm
    var h = p.labelH > 0 ? p.labelH : Math.max(5, 3.5 * labelDia);
    var pad = Math.max(gap, labelDia) + labelDia / 2;
    // Each row as far from the next as its label needs (a slot is narrower
    // than a legible label), the slot in the middle of its band.
    var rowY = [], y = 0, band = [];
    for (r = 0; r < rowsN; r++) {
      var need = h + labelDia + 1;
      band.push(Math.max(rowH[r] + gap, need));
    }
    for (r = 0; r < rowsN; r++) {
      rowY.push(y + (band[r] - gap - rowH[r]) / 2);
      y += band[r];
    }
    var gridTop = rowsN ? rowY[rowsN - 1] + rowH[rowsN - 1] : 0;
    var left = 0, smallest = Infinity;
    var rowsV = p.test === 'tools' ? p.tools : p.rows;
    if (rowsN) {
      var widest = 0;
      for (r = 0; r < rowsN; r++) widest = Math.max(widest, font.textWidth(rowText(rowsV[r], r), 1));
      // Row labels as tall as the row pitch allows
      var pitch = Infinity;
      for (r = 0; r < rowsN; r++) pitch = Math.min(pitch, band[r] - labelDia - 1);
      var hr = Math.min(h, Math.max(pitch, 0));
      left = widest * hr + pad;
      for (r = 0; r < rowsN; r++) {
        var t = rowText(rowsV[r], r), hh = hr;
        if (!(hh > 0)) continue;
        smallest = Math.min(smallest, hh);
        labels = labels.concat(font.textStrokes(t, left - pad - font.textWidth(t, hh), rowY[r] + rowH[r] / 2 - hh / 2, hh));
      }
    }
    cutOrder(cells, p.test).forEach(function (q, k) { q.seq = k + 1; });
    for (var i = 0; i < cells.length; i++) {
      var s = cells[i];
      s.x = left + s.c * (cellW + gap); s.y = rowY[s.r]; s.w = cellW; s.h = rowH[s.r];
      s.name = rowText(rowsV[s.r], s.r) + ' / ' + colText(p.cols[s.c], s.c);
    }
    var width = left + p.cols.length * (cellW + gap) - gap;
    if (p.cols.length) {
      var wc = 0;
      for (var c = 0; c < p.cols.length; c++) wc = Math.max(wc, font.textWidth(colText(p.cols[c], c), 1));
      // a bit's width of wall between neighbouring labels, as between letters
      var room = cellW + gap - 2 * labelDia;
      // Upright, a label's cut is its height plus the bit; half a bit of
      // wall is enough between them (the strokes run across it, not along).
      var hc = Math.min(h, room / wc), hu = Math.min(h, cellW + gap - 1.5 * labelDia);
      var top = gridTop + pad;
      if (hc >= hu) {
        smallest = Math.min(smallest, hc);
        for (c = 0; c < p.cols.length; c++) {
          var tc = colText(p.cols[c], c);
          labels = labels.concat(font.textStrokes(tc, left + c * (cellW + gap) + cellW / 2 - font.textWidth(tc, hc) / 2, top, hc));
        }
      } else {
        // Too long to fit flat (a 4-digit feed over a short slot): upright,
        // read from the front. Columns too narrow to engrave legibly take
        // turns in two lines, so each label has two columns' width.
        var two = hu < 3 * labelDia && p.cols.length > 1;
        if (two) hu = Math.min(h, 2 * (cellW + gap) - 1.5 * labelDia);
        smallest = Math.min(smallest, hu);
        var lift = wc * hu + pad;
        for (c = 0; c < p.cols.length; c++) {
          var cx = left + c * (cellW + gap) + cellW / 2 + hu / 2, cy = top + (two && c % 2 ? lift : 0);
          labels = labels.concat(font.textStrokes(colText(p.cols[c], c), 0, 0, hu).map(function (st) {
            return st.map(function (q) { return { x: cx - q.y, y: cy + q.x }; });
          }));
        }
      }
    }
    // A label is legible when its strokes are well apart: about 3x the bit.
    if (engrave && isFinite(smallest) && smallest < 3 * labelDia) {
      problems.push('The labels are too small to engrave with a ' + len(labelDia) + ' bit: a longer ' +
        (pocket ? 'Pocket Size' : 'Slot Length') + ', a wider Gap, or Engraved Labels Off');
    }
    // Everything, the labels' cut width too, right of and behind X0 Y0.
    var minX = 0, minY = 0, maxX = width, maxY = gridTop;
    labels.forEach(function (st) {
      st.forEach(function (q) {
        minX = Math.min(minX, q.x - labelDia / 2); minY = Math.min(minY, q.y - labelDia / 2);
        maxX = Math.max(maxX, q.x + labelDia / 2); maxY = Math.max(maxY, q.y + labelDia / 2);
      });
    });
    var dx = -minX, dy = -minY;
    if (dx || dy) {
      cells.forEach(function (q) { q.x += dx; q.y += dy; });
      labels.forEach(function (st) { st.forEach(function (q) { q.x += dx; q.y += dy; }); });
    }
    return { cells: cells, labels: labels, engrave: engrave, labelDia: labelDia, labelH: isFinite(smallest) ? smallest : 0,
      size: [round(maxX + dx, 0.001), round(maxY + dy, 0.001)], problems: problems, pocket: pocket };
  }

  // ----- G-code -----
  function num(v) {
    var s = (+v.toFixed(3)).toString();
    return s === '-0' ? '0' : s;
  }
  // A comment: printable ASCII without the realtime characters ! ? ~ and
  // without parentheses (comments can't nest), in a 79 character line.
  function note(text) {
    var t = String(text).replace(/[^\x20-\x7e]|[!?~()]/g, '').replace(/\s+/g, ' ').trim();
    return ('(' + t).slice(0, 78) + ')';
  }
  function cellNote(s, test, head) {
    var bits = [Math.round(s.rpm) + ' RPM', 'F' + Math.round(s.feed)];
    if (test === 'depth' || test === 'tools') bits.push('DOC ' + num(s.depth));
    if (test === 'stepover') bits.push('stepover ' + s.stepoverPct + '%');
    if (test === 'tools') bits.push('T' + (s.tool.number || '?'));
    bits.push(num(+s.chip.toFixed(4)) + ' mm/tooth');
    return note((head || '') + bits.join(' '));
  }

  // The program. p: the layout's p, plus clearance (mm above Z0), lead (mm
  // above Z0 where ramps start, default 0.5), rampAngle (deg), safeZCommand
  // ($SAFEZ: ncSender 2.0.228 / Pro 2.0.326 on), safeZMm (machine Z for G53,
  // or null), spindleDelay (s), toolChange (M6 for the one tool), imperial
  // (G20 again at the end), labelDepth, labelFeed, labelPlunge, rapid
  // (mm/min, for the time), lim { maxFeed, maxPlunge, maxRpm, minRpm },
  // material, style. Returns { gcode, minutes, warnings, layout }.
  function program(p) {
    var L = layout(p), warnings = [], lines = [];
    if (L.problems.length) return { gcode: '', minutes: 0, warnings: L.problems, layout: L, problem: L.problems[0] };
    var lim = p.lim || {};
    var feedT = p.feedText || function (mm) { return Math.round(mm) + ' mm/min'; };
    var lenT = p.lenText || function (mm) { return num(mm) + ' mm'; };
    var clear = p.clearance > 0 ? p.clearance : 5, lead = p.lead > 0 ? Math.min(p.lead, clear) : Math.min(0.5, clear);
    var tan = Math.tan(clamp(p.rampAngle || 3, 0.5, 45) * Math.PI / 180);
    var rapid = p.rapid > 0 ? p.rapid : 3000;
    var pos = { x: 0, y: 0, z: null }, minutes = 0;
    var emit = function (s) { lines.push(s); };
    var g0 = function (x, y, z) {
      var w = [];
      if (x != null) w.push('X' + num(x));
      if (y != null) w.push('Y' + num(y));
      if (z != null) w.push('Z' + num(z));
      if (!w.length) return;
      var nx = x != null ? x : pos.x, ny = y != null ? y : pos.y, nz = z != null ? z : pos.z;
      minutes += Math.sqrt(Math.pow(nx - pos.x, 2) + Math.pow(ny - pos.y, 2) + Math.pow((nz || 0) - (pos.z || 0), 2)) / rapid;
      pos = { x: nx, y: ny, z: nz };
      emit('G0 ' + w.join(' '));
    };
    var lastF = null;
    var g1 = function (x, y, z, f) {
      var w = [];
      if (x != null && Math.abs(x - pos.x) > 1e-9) w.push('X' + num(x));
      if (y != null && Math.abs(y - pos.y) > 1e-9) w.push('Y' + num(y));
      if (z != null && (pos.z == null || Math.abs(z - pos.z) > 1e-9)) w.push('Z' + num(z));
      if (!w.length) return;
      var nx = x != null ? x : pos.x, ny = y != null ? y : pos.y, nz = z != null ? z : pos.z;
      minutes += Math.sqrt(Math.pow(nx - pos.x, 2) + Math.pow(ny - pos.y, 2) + Math.pow(nz - pos.z, 2)) / f;
      pos = { x: nx, y: ny, z: nz };
      var fr = Math.round(f);
      if (fr !== lastF) { w.push('F' + fr); lastF = fr; }
      emit('G1 ' + w.join(' '));
    };
    var safe = function (why) {
      if (p.safeZCommand) emit('$SAFEZ ; ' + why);
      else if (p.safeZMm != null && isFinite(p.safeZMm)) emit('G53 G0 Z' + num(p.safeZMm) + ' ; ' + why);
      else emit('G53 G0 Z0 ; ' + why + ': machine Z0');
      pos.z = null;
    };
    var hop = function () { g0(null, null, clear); };

    // Machine limits: a cell asking for more is held to them, and said so.
    var cells = L.cells.slice();
    cells.forEach(function (s) {
      if (lim.maxFeed > 0 && s.feed > lim.maxFeed) {
        warnings.push(s.name + ': feed ' + feedT(s.feed) + ' held to the machine max ' + feedT(lim.maxFeed));
        s.feed = lim.maxFeed;
      }
      if (lim.maxRpm > 0 && s.rpm > lim.maxRpm) {
        warnings.push(s.name + ': ' + Math.round(s.rpm) + ' RPM held to the spindle max ' + Math.round(lim.maxRpm));
        s.rpm = lim.maxRpm;
      }
      if (lim.minRpm > 0 && s.rpm < lim.minRpm) {
        warnings.push(s.name + ': ' + Math.round(s.rpm) + ' RPM raised to the spindle min ' + Math.round(lim.minRpm));
        s.rpm = lim.minRpm;
      }
      s.chip = s.feed / (s.rpm * s.flutes);
    });
    var plungeOf = function (s) {
      var pl = s.plunge > 0 ? s.plunge : s.feed * 0.3;
      if (lim.maxPlunge > 0) pl = Math.min(pl, lim.maxPlunge);
      return pl;
    };

    // ----- header -----
    var T = TESTS[p.test];
    emit(note('Chipload Test: ' + T.name + ', ' + (p.material || 'material') + (p.style && p.style !== 'average' ? ', ' + p.style : '')));
    if (p.test === 'tools') {
      p.tools.forEach(function (t, i) {
        emit(note('Row ' + (i + 1) + ': T' + (t.number || '?') + ', ' + num(t.dia) + ' mm, ' + t.flutes + (t.flutes === 1 ? ' flute' : ' flutes') + (t.name ? ', ' + t.name : '')));
      });
    } else {
      // the name last: a long one is cut, not the size
      emit(note('Tool: ' + (p.tool.number > 0 ? 'T' + p.tool.number + ', ' : '') + num(p.tool.dia) + ' mm, ' + p.tool.flutes + (p.tool.flutes === 1 ? ' flute' : ' flutes') + (p.tool.name ? ', ' + p.tool.name : '')));
    }
    emit(note('X0 Y0: front left of the test. Z0: top of the stock.'));
    emit(note('Size: ' + num(L.size[0]) + ' x ' + num(L.size[1]) + ' mm. Rows A front, columns 1 left.'));
    if (T.cell === 'slot') emit(note('Each cell: one slot, one pass, ramped in at ' + num(p.rampAngle || 3) + ' deg'));
    else emit(note('Each cell: a pocket cleared in one pass, back and forth along X'));
    cells.forEach(function (s) { emit(cellNote(s, p.test)); });
    emit('');
    emit('G21 ; mm');
    emit('G90 G17 G94');
    safe('Safe Z');

    // ----- the cells, in cutOrder: the preview numbers them the same -----
    var spinning = null, toolNow = null;
    var spindle = function (rpm) {
      if (spinning === rpm) return;
      emit('M3 S' + Math.round(rpm) + (spinning == null ? ' ; Spindle on' : ' ; Spindle speed'));
      if (p.spindleDelay > 0) { emit('G4 P' + num(p.spindleDelay)); minutes += p.spindleDelay / 60; }
      spinning = rpm;
    };
    var change = function (t) {
      if (spinning != null) { safe('Safe Z'); emit('M5 ; Spindle off'); spinning = null; }
      var name = String(t.name || '').replace(/[^\x20-\x7e]|[!?~()]/g, '').replace(/\s+/g, ' ').trim();
      emit(('M6 T' + t.number + ' ; Tool change' + (name ? ': ' + name : '')).slice(0, 79).trim());
      emit('G21 G90 ; mm and absolute again after it');
      safe('Safe Z');
      minutes += 0.5;
      toolNow = t;
    };
    if (p.test !== 'tools' && p.toolChange && p.tool.number > 0) change(p.tool);

    var order = cells.slice().sort(function (a, b) { return a.seq - b.seq; });
    order.forEach(function (s) {
      if (p.test === 'tools' && toolNow !== s.tool) {
        change(s.tool);
      }
      spindle(s.rpm);
      emit(cellNote(s, p.test, 'Cut ' + s.seq + ': '));
      if (T.cell === 'slot') slot(s); else pocketCell(s);
    });

    function rampDown(xa, ya, xb, yb, depth, f, pl) {
      // Back and forth between B and A, down at the ramp angle, to full
      // depth; returns the end it stopped at ('A' or 'B'). The part of the
      // last leg before it reached the depth isn't at full depth yet.
      var len = Math.sqrt(Math.pow(xb - xa, 2) + Math.pow(yb - ya, 2));
      g0(xb, yb, null);
      g0(null, null, clear);
      g0(null, null, lead);
      var z = lead, atB = true, guard = 0;
      var rf = Math.min(f, pl / Math.max(tan, 1e-6) * 1);
      while (z > -depth + 1e-9 && guard++ < 1000) {
        var drop = len * tan, tx = atB ? xa : xb, ty = atB ? ya : yb;
        if (z - drop <= -depth) {
          // Reaches the depth part way along this leg, then on at depth
          var k = (z + depth) / drop;
          var fx = (atB ? xb : xa) + (tx - (atB ? xb : xa)) * k, fy = (atB ? yb : ya) + (ty - (atB ? yb : ya)) * k;
          g1(fx, fy, -depth, rf);
          z = -depth;
          g1(tx, ty, null, f);
        } else {
          z -= drop;
          g1(tx, ty, z, rf);
        }
        atB = !atB;
      }
      return atB ? 'B' : 'A';
    }
    function slot(s) {
      var r = s.dia / 2, yc = s.y + s.h / 2, xa = s.x + r, xe = s.x + s.w - r;
      var run = (s.depth + lead) / tan, xb = Math.min(xe, xa + run);
      // Stopped at B: the last leg (from A) reached the depth part way, so
      // back to A at depth; then on to the end unless the ramp spanned it.
      // Stopped at A: on to the end covers the rest.
      if (rampDown(xa, yc, xb, yc, s.depth, s.feed, plungeOf(s)) === 'B') {
        g1(xa, yc, null, s.feed);
        if (xb < xe - 1e-9) g1(xe, yc, null, s.feed);
      } else g1(xe, yc, null, s.feed);
      hop();
    }
    function pocketCell(s) {
      var r = s.dia / 2, x0 = s.x + r, x1 = s.x + s.w - r, y0 = s.y + r, y1 = s.y + s.h - r;
      var step = Math.max(0.01, s.dia * s.stepoverPct / 100), ys = [];
      for (var yy = y0; yy < y1 - 1e-6; yy += step) ys.push(yy);
      ys.push(y1);
      var run = (s.depth + lead) / tan;
      // From A the first row's pass covers what the ramp left.
      if (rampDown(x0, y0, Math.min(x1, x0 + run), y0, s.depth, s.feed, plungeOf(s)) === 'B') g1(x0, y0, null, s.feed);
      var atLeft = true;
      for (var i = 0; i < ys.length; i++) {
        if (i > 0) g1(null, ys[i], null, s.feed);
        g1(atLeft ? x1 : x0, ys[i], null, s.feed);
        atLeft = !atLeft;
      }
      hop();
    }

    // ----- labels, with the tool now in the spindle -----
    if (L.engrave && L.labels.length) {
      var lt = p.test === 'tools' ? toolNow || p.tools[p.tools.length - 1] : p.tool;
      var ld = p.labelDepth > 0 ? p.labelDepth : 0.3;
      var lf = p.labelFeed > 0 ? p.labelFeed : (lt.feed || p.feed || 1000);
      var lp = p.labelPlunge > 0 ? p.labelPlunge : lf * 0.3;
      if (lim.maxFeed > 0) lf = Math.min(lf, lim.maxFeed);
      if (lt.plunge > 0) lp = Math.min(lp, lt.plunge);
      if (lim.maxPlunge > 0) lp = Math.min(lp, lim.maxPlunge);
      if (spinning == null) spindle(lt.rpm || p.rpm);
      emit(note('Labels: ' + num(ld) + ' mm deep, F' + Math.round(lf)));
      L.labels.forEach(function (st) {
        g0(st[0].x, st[0].y, null);
        g0(null, null, clear);
        g0(null, null, lead);
        g1(null, null, -ld, lp);
        for (var i = 1; i < st.length; i++) g1(st[i].x, st[i].y, null, lf);
        hop();
      });
    }

    safe('Safe Z');
    if (spinning != null) emit('M5 ; Spindle off');
    if (p.imperial) emit('G20 ; Back to inches');
    emit('M30');
    var gcode = lines.join('\n') + '\n';
    return { gcode: gcode, minutes: minutes, warnings: warnings, layout: L };
  }

  return {
    TESTS: TESTS, LETTERS: LETTERS, cutOrder: cutOrder, MAX_ROWS: MAX_ROWS, MAX_COLS: MAX_COLS,
    spread: spread, stepFor: stepFor, round: round, defaults: defaults, refine: refine,
    settings: settings, layout: layout, program: program, note: note
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = FeedsTest;

/* What the interface knows about each type of part, one entry per type. The calculation of a part is in src/core.
 * A new part needs an entry here and one in ALL_PRESETS (js/presets.js); everything is optional, except `draw` for a type with a symbol.
 *
 *   draw(D, e, g, s)  symbol; D: canvas, colours and drawing functions, g: geometry of the line, s: colours of the ends, pressure, mark, open.
 *                     A part with two ends returns the distance of its label from the line, or nothing if it has written its own.
 *   half              half length of the symbol along the line: number or function of e
 *   ownLine           draws its connecting lines itself      isLine   lies under the other parts
 *   gap(g)            free space for the flow dots before a symbol at the end of its line
 *   dist(e, w, g)     distance of the point w from the symbol
 *   posts(e)          number of ends to be connected, if not all
 *   spin(e)           rotation of the symbol in rad/s
 *   title(e)          name of the kind of part               short(e) name written beside the symbol
 *   usual             first values that differ from those of vacuum lines: oil, liquid, duct (ventilation), air (compressed air)
 *   used(e, k)        false if the value k plays no role now
 *   spec              values that belong to one kind of flow data only
 *   rare              values that a first design rarely needs
 *   trace(e)          [unit, value] of the curve in the scope, if it is not that of the sensor (sensorOf in src/core/sequence.ts)
 *   temp(e)           temperature of the part itself         byTemp   liquids are coloured by temperature because of it
 *   rows(e)           all readings, or more(e, p) for further ones; first: the reading that stands on top; noFlow, noDp: left out
 *   results(e, S, p)  further rows [name, value] of the steady state; p: pressures at the ends
 *   scope             shown in the scope after loading a circuit: 'gas' or 'liquid'
 *   toggle(e), flip(e), goal(e, v), rank, hint, meter: see where they are used
 */
(function (G) {
  'use strict';
  const VAC = G.VAC, { TYPES, GAUGES, PATM, clamp, fmtNum, fmtP, fmtT, fmtBarG, fmtLmin, fmtW } = VAC;
  const SYMBOL = '600 11.5px "Sofia Sans Semi Condensed", sans-serif', DIGITS = '600 12px "IBM Plex Mono", monospace';
  const CYL = 34; // half of the length of the cylinder symbol

  // ---- Shapes used by several parts ---------------------------------------------
  // point at (along the line, across it), seen from (x, y)
  const along = (g, x, y) => (a, b) => [x + g.ux * a + g.nx * b, y + g.uy * a + g.ny * b];
  function shape(D, at, points, fill, ink, w) {
    const { cx } = D;
    cx.beginPath(); for (const q of points) cx.lineTo(...at(...q)); cx.closePath();
    if (fill) { cx.fillStyle = fill; cx.fill(); }
    if (ink) { cx.strokeStyle = ink; cx.lineWidth = w || 1.8; cx.stroke(); }
  }
  const BOW = [[-10, 8], [-10, -8], [10, 8], [10, -8]]; // two triangles, tip to tip
  const bow = (D, at, open) => shape(D, at, BOW, open ? D.BG : D.C.body, open ? D.C.ink : D.C.body);
  const inkOf = (D, e) => (e.warn ? D.C.warn : D.C.ink), labelCol = (D, e) => (e.warn ? D.C.warn : D.C.label);
  const mark = (D, col, lines) => { if (!col) return; D.cx.lineCap = 'round'; for (const [a, b] of lines) D.line(a.x, a.y, b.x, b.y, col, 16); D.cx.lineCap = 'butt'; };
  // name and values above a valve with three or four ports; v: direction away from them
  const rowsAbove = (D, e, rows, q, v) => { const side = Math.abs(v.x) > 0.5; rows.forEach((r, i) => D.text(r, q[0], q[1] + (side ? (i - (rows.length - 1) / 2) : v.y < 0 ? i : i - rows.length + 1) * 13, labelCol(D, e), side ? (v.x > 0 ? 'right' : 'left') : 'center')); };
  const box = (D, x, y, w, h, fill, ink) => { const { cx } = D; if (fill) { cx.fillStyle = fill; cx.fillRect(x - w, y - h, 2 * w, 2 * h); } if (ink) { cx.strokeStyle = ink; cx.strokeRect(x - w, y - h, 2 * w, 2 * h); } };
  // temperature on a plate, so that the channel does not run through the digits
  function tempPlate(D, x, y, t) {
    D.cx.font = DIGITS;
    const w = D.cx.measureText(fmtT(t)).width + 8;
    D.cx.fillStyle = D.PLATE; D.cx.fillRect(x - w / 2, y - 8, w, 17);
    D.text(fmtT(t), x, y + 1, D.C.ink, 'center', DIGITS);
  }

  // DIN symbol of a pump: circle with converging lines pointing to the outlet; glyph(cx, size) draws the kind into it
  const pump = glyph => (D, e, g, s) => {
    const { cx, C } = D, T = TYPES[e.t], two = T.n === 2, x = two ? g.mx : e.x2, y = two ? g.my : e.y2, r = 16, col = e.warn ? C.warn : T.toggle && !e[T.toggle] ? C.off : C.ink;
    D.circle(x, y, r, D.BG, col, 2);
    if (two) {
      const nx = -g.uy, ny = g.ux;
      cx.strokeStyle = col; cx.lineWidth = 1.5; cx.beginPath();
      cx.moveTo(x + nx * r * 0.98 - g.ux * 2, y + ny * r * 0.98 - g.uy * 2);
      cx.lineTo(x + g.ux * r, y + g.uy * r);
      cx.lineTo(x - nx * r * 0.98 - g.ux * 2, y - ny * r * 0.98 - g.uy * 2);
      cx.stroke();
    }
    cx.save(); cx.translate(x, y); cx.rotate(e._rot || 0);
    cx.strokeStyle = col; cx.fillStyle = col; cx.lineWidth = 1.5;
    glyph(cx, r * 0.45, D);
    cx.restore();
    if (two) return 22;
    if (D.labels) D.text((e.name ? e.name + ' ' : '') + s.off + T.label(e), x, y + 26, labelCol(D, e));
  };
  const turned = (cx, n, draw) => { for (let k = 0; k < n; k++) { cx.rotate(Math.PI * 2 / n); cx.beginPath(); draw(); } };

  const HIGHVAC = ['K0', 'pcrit', 'tup', 'dmm'];
  const FLOWDATA = { iso: ['C', 'b'], kv: ['Kv'], cv: ['Cv'], dia: ['deq'] };
  const CHANNEL = ['dch', 'Lch', 'K', 'eps', 'Rc'], SHEET = ['Rth', 'qdp', 'dpn'];
  const mirror = e => { e.mirror = !e.mirror; };

  VAC.partViews = function (app) {
    const { sim, isLiq, gaugeUnit, byMass, pOf, tOf, ncol, pcol, tcol, flowText, gasFlow, gasFlowRow, fmtUnit, labelOf } = app;
    const pText = (e, i) => (isLiq() ? fmtBarG : fmtP)(pOf(e, i));
    const flowOf = (m, q) => (byMass() ? VAC.fmtG(m) : isLiq() ? fmtLmin(q) : gasFlow(VAC.slmOf(q, sim.ctx)));
    const massTrace = e => ['g/s', (e._m || 0) * 1000];

    // heat exchanger: zigzag in a box, coloured by the temperature t of the part, if it has one
    function exchanger(D, e, g, s, t) {
      const { cx, C } = D, w = 30, h = 20;
      cx.save(); cx.translate(g.mx, g.my); cx.rotate(Math.atan2(g.uy, g.ux)); cx.lineWidth = 2;
      box(D, 0, 0, w, h, D.BG); box(D, 0, 0, w, h, t != null && tcol(t, 0.3), t != null ? tcol(t) : C.body);
      const zg = cx.createLinearGradient(-w, 0, w, 0); zg.addColorStop(0, s.ca); zg.addColorStop(1, s.cb);
      cx.strokeStyle = zg; cx.lineWidth = 2.5; cx.beginPath(); cx.moveTo(-w, 0);
      for (let k = 0; k < 6; k++) cx.lineTo(-w + 7 + k * 9.2, k % 2 ? 14 : -14);
      cx.lineTo(w, 0); cx.stroke(); cx.restore();
      if (t != null) tempPlate(D, g.mx, g.my, t);
      return 32;
    }
    // ISO 1219: square with an arrow, spring above, dashed control line from the side it reacts to (1: outlet, -1: inlet)
    const spring = side => (D, e, g, s) => {
      const { cx, C } = D, at = along(g, g.mx, g.my), w = 12, off = s.live ? 0 : 5;
      shape(D, at, [[-w, -w], [w, -w], [w, w], [-w, w]], D.BG, C.ink);
      D.line(...at(-w, off), ...at(w - 5, off), C.ink, 1.5); D.line(...at(w, off), ...at(w - 6, off - 3.5), C.ink, 1.5); D.line(...at(w, off), ...at(w - 6, off + 3.5), C.ink, 1.5);
      cx.beginPath(); for (const q of [[-4, -w], [4, -w - 3], [-4, -w - 6], [4, -w - 9], [-4, -w - 12]]) cx.lineTo(...at(...q)); cx.lineWidth = 1.5; cx.stroke();
      cx.setLineDash([3, 2.5]); cx.beginPath(); for (const q of [[side * (w + 6), 0], [side * (w + 6), w + 6], [0, w + 6], [0, w]]) cx.lineTo(...at(...q)); cx.lineWidth = 1.2; cx.stroke(); cx.setLineDash([]);
      return 26;
    };
    const supplied = (e, S = sim) => VAC.netFlow(S, e);

    return {
      // ---- Lines and valves ---------------------------------------------------------
      wire: { ownLine: true, isLine: true, noDp: true, draw: (D, e, g, s) => { D.line(e.x1, e.y1, e.x2, e.y2, s.ca, 3); return 12; } },
      pipe: {
        ownLine: true, isLine: true, rare: ['K', 'ends', 'bend', 'rough'],
        usual: { oil: { dmm: 10 }, liquid: { dmm: 10 }, duct: { dmm: 100, lm: 2 }, air: { dmm: 6 } },
        used: (e, k) => (k === 'bend' ? !isLiq() && !!e.bend : k === 'dz' ? isLiq() : undefined),
        draw(D, e, g, s) {
          const { cx, line } = D, w = clamp(1.5 + 2.2 * Math.log2((e.dmm || 10) / 10 + 1), 2.5, 10), gr = s.grad();
          cx.globalAlpha = 0.28; line(e.x1, e.y1, e.x2, e.y2, gr, 2 * w); cx.globalAlpha = 1;
          for (const k of [-1, 1]) line(e.x1 + g.nx * w * k, e.y1 + g.ny * w * k, e.x2 + g.nx * w * k, e.y2 + g.ny * w * k, gr, 1.5);
          line(e.x1 - g.nx * w, e.y1 - g.ny * w, e.x1 + g.nx * w, e.y1 + g.ny * w, s.ca, 1.5);
          line(e.x2 - g.nx * w, e.y2 - g.ny * w, e.x2 + g.nx * w, e.y2 + g.ny * w, s.cb, 1.5);
          return w + 9;
        },
      },
      // valve and cvalve are one part for the user, see js/valve.js
      valve: {
        half: 11, title: () => 'Valve', usual: { duct: { dmm: 100, lmm: 100 }, air: { dmm: 6, lmm: 20 } },
        draw(D, e, g) { bow(D, along(g, g.mx, g.my), e.open); if (e.angle) D.circle(g.mx, g.my, 2.5, D.C.ink); return 14; },
      },
      cvalve: {
        half: e => (e.sw === false ? 7 : 11), title: e => (e.sw === false ? 'Fitting' : 'Valve'),
        spec: { ...FLOWDATA, K: ['K', 'd'], dia: ['deq', 'inlet', 'shape'], dp: ['dpn', 'qdp', 'pdp'] },
        used: (e, k) => (k === 'pdp' && isLiq() || e.sw === false && (k === 'pos' || k === 'open' && e.open) ? false : undefined),
        draw(D, e, g) {
          const { cx, C, BG } = D, at = along(g, g.mx, g.my);
          if (e.sw === false) { // connector: two coupling halves
            for (const k of [-3.5, 3.5]) shape(D, at, [[k - 3, 6], [k + 3, 6], [k + 3, -6], [k - 3, -6]], BG, C.ink);
            return 11;
          }
          bow(D, at, e.open);
          cx.lineWidth = 1.5; box(D, ...at(0, -15), 5, 5, BG, C.ink); // solenoid
          D.line(...at(0, -8), ...at(0, -10), C.ink, 1.5);
          return 14;
        },
      },
      needle: {
        half: 11, usual: { oil: { amax: 10, open: 50 }, liquid: { amax: 50, open: 50 }, air: { amax: 5, open: 50 } },
        toggle: e => { e.open = e.open > 0 ? 0 : 10; },
        draw(D, e, g) {
          const { cx, C, line } = D, at = along(g, g.mx, g.my);
          bow(D, at, e.open > 0);
          if (e.back) { // check valve in the bypass
            cx.beginPath(); for (const q of [[-19, 0], [-19, -19], [19, -19], [19, 0]]) cx.lineTo(...at(...q)); cx.strokeStyle = C.ink; cx.lineWidth = 1.3; cx.stroke();
            D.circle(...at(1, -19), 3, D.BG, C.ink, 1.3); line(...at(-3, -19), ...at(2, -24), C.ink, 1.3); line(...at(-3, -19), ...at(2, -14), C.ink, 1.3);
          }
          line(...at(-8, -13), ...at(8, 13), C.ink, 1.5);
          return 14;
        },
      },
      // a triangle for each port, filled while its path is closed; actuator opposite port 3
      valve3: {
        half: 11, ownLine: true, flip: mirror, rare: ['tsw', 'cross', 'mirror'],
        spec: { iso: ['C', 'C2', 'b', 'b2'], kv: ['Kv', 'Kv2'], cv: ['Cv', 'Cv2'], dia: ['deq', 'deq2'] },
        rows(e) {
          const s = VAC.shares(e), st = app.stateText(e._n[0]);
          return [['State', s[0] === 1 && !s[1] ? '1 ↔ 2 open, 3 closed' : s[1] === 1 && !s[0] ? '2 ↔ 3 open, 1 closed' : 'switching'], ['Coil', e.on ? 'on' : 'off'],
            ...e._n.map((_, i) => [`p port ${i + 1}`, pText(e, i)]),
            ...e._parts.map((q, i) => [`Flow ${i + 1} → ${i + 2}`, flowOf(q._m || 0, q._Q || 0)]),
            ...(st ? [['State of substance at 1', st]] : [])];
        },
        draw(D, e, g, s) {
          const { cx, C, line } = D, l = VAC.postsOf(e), m = VAC.middle(e), [s12, s23] = VAC.shares(e), cols = [s.ca, s.cb, ncol(e, 2)];
          const dir = p => { const d = Math.hypot(p.x - m.x, p.y - m.y) || 1; return { x: (p.x - m.x) / d, y: (p.y - m.y) / d }; };
          mark(D, s.mark, [[m, l[2]]]);
          l.forEach((p, i) => {
            const u = dir(p), open = [s12 > 0, true, s23 > 0][i], a = 11, b = 7;
            line(p.x, p.y, m.x + u.x * a, m.y + u.y * a, cols[i], 3);
            shape(D, (x, y) => [m.x + u.x * x - u.y * y, m.y + u.y * x + u.x * y], [[0, 0], [a, b], [a, -b]], open ? D.BG : C.body, open ? C.ink : C.body, 1.6);
            if (D.labels) D.text(String(i + 1), m.x + u.x * 19 + (Math.abs(u.x) > 0.5 ? 0 : 7), m.y + u.y * 19 - (Math.abs(u.x) > 0.5 ? 8 : 0), C.label);
          });
          const v = dir(l[2]);
          line(m.x, m.y, m.x - v.x * 10, m.y - v.y * 10, C.ink, 1.5);
          cx.lineWidth = 1.5; box(D, m.x - v.x * 15, m.y - v.y * 15, 5, 5, D.BG, C.ink);
          const k = Math.abs(v.x) > 0.5 ? 25 : 28;
          if (D.labels) rowsAbove(D, e, [e.name, `${e.no === 'no' ? 'NO' : 'NC'} · ${TYPES.valve3.label(e)}`].filter(Boolean), [m.x - v.x * k, m.y - v.y * k], v);
        },
      },
      // a box with the paths that are open now, port names, actuator
      valve4: {
        half: 20, ownLine: true, spec: FLOWDATA, rare: ['no', 'tsw', 'cross', 'mirror'], usual: { oil: { Kv: 3 }, liquid: { Kv: 3 } },
        dist(e, w) { const l = VAC.leadsOf(e); return Math.hypot(...['x', 'y'].map(k => { const v = l.map(p => p[k]); return Math.max(Math.min(...v) - w[k], w[k] - Math.max(...v), 0); })); },
        rows(e) {
          const f = VAC.portFlows(e, x => (byMass() ? x._m : x._Q) || 0), s = VAC.shares(e);
          return [['State', s[0] === 1 && !s[1] ? 'P → A, B → R' : s[1] === 1 && !s[0] ? 'P → B, A → R' : 'switching'], ['Coil', e.on ? 'on' : 'off'],
            ...['P', 'A', 'B', 'R'].map((n, i) => [`Port ${n}`, `${pText(e, i)} · ${flowOf(Math.abs(f[i]), Math.abs(f[i]))}`])];
        },
        draw(D, e, g, sty) {
          const { C, line } = D, l = VAC.postsOf(e), m = VAC.leadsOf(e), s = VAC.shares(e);
          const c = { x: (m[0].x + m[2].x) / 2, y: (m[0].y + m[2].y) / 2 }, d = Math.hypot(m[3].x - m[0].x, m[3].y - m[0].y), v = { x: (m[0].x - m[3].x) / d, y: (m[0].y - m[3].y) / d };
          const at = along({ ux: g.ux, uy: g.uy, nx: v.x, ny: v.y }, c.x, c.y), w = Math.hypot(m[1].x - m[0].x, m[1].y - m[0].y) / 2, h = d / 2 + 11;
          mark(D, sty.mark, [[m[2], l[2]], [m[3], l[3]]]);
          l.forEach((p, i) => line(p.x, p.y, m[i].x, m[i].y, ncol(e, i), 3));
          const frame = (a, b, a2, b2) => shape(D, at, [[a, b], [a2, b], [a2, b2], [a, b2]], D.BG, inkOf(D, e));
          line(...at(0, h), ...at(0, h + 5), C.ink, 1.5); frame(-6, h + 5, 6, h + 15); frame(-w, -h, w, h);
          VAC.PATHS.valve4.forEach(([i, j], k) => { if (s[k] > 0) { const a = m[i], b = m[j], x = b.x - a.x, y = b.y - a.y, n = Math.hypot(x, y); line(a.x + x / n * 3, a.y + y / n * 3, b.x - x / n * 3, b.y - y / n * 3, C.ink, 1.6); } });
          if (!D.labels) return;
          ['P', 'A', 'B', 'R'].forEach((n, i) => { const o = i === 1 || i === 2 ? 1 : -1; D.text(n, ...at(o * (w + 8), (i > 1 ? -1 : 1) * (d / 2 + 9)), C.label); });
          rowsAbove(D, e, [e.name, TYPES.valve4.label(e)].filter(Boolean), at(0, -h - 11), v);
        },
      },
      check: { // ball on a seat, opens in drawing direction
        half: 8, spec: FLOWDATA,
        draw(D, e, g, s) {
          const { C } = D, at = along(g, g.mx, g.my);
          D.line(...at(1, -9), ...at(-8, 0), C.ink, 1.8); D.line(...at(1, 9), ...at(-8, 0), C.ink, 1.8);
          D.circle(...at(1.5, 0), 5.5, s.live ? D.BG : C.body, C.ink, 1.8);
          return 14;
        },
      },
      regulator: { half: 12, spec: FLOWDATA, usual: { oil: { pset: 5e4 + 1013 } }, draw: spring(1) },
      relief: { half: 12, spec: FLOWDATA, usual: { oil: { pset: 1e5 + 1013 } }, draw: spring(-1) },
      orifice: {
        half: 4, rare: ['cd'], usual: { duct: { dia: 50 } }, used: (e, k) => (k === 'cd' && isLiq() ? false : undefined),
        draw(D, e, g, s) {
          const at = along(g, g.mx, g.my);
          for (const k of [-1, 1]) D.line(...at(0, 3.5 * k), ...at(0, 13 * k), D.C.ink, 4);
          D.line(e.x1, e.y1, e.x2, e.y2, s.grad(), 1);
          return 18;
        },
      },

      // ---- Volumes and supplies -----------------------------------------------------
      chamber: {
        gap: g => (Math.abs(g.ux) > Math.abs(g.uy) ? 42 : 24), noFlow: true, hint: 'Initial pressure applies on Reset.', usual: { duct: { V: 200 }, air: { V: 2 } },
        dist: (e, w) => Math.hypot(Math.max(Math.abs(w.x - e.x2) - 42, 0), Math.max(Math.abs(w.y - e.y2) - 24, 0)),
        used: (e, k) => (k === 'A' ? e.mat !== 'none' : k === 'mat' ? e.mat !== 'none' || !gaugeUnit() : undefined),
        draw(D, e, g, s) {
          const { C, text } = D, x = e.x2, y = e.y2;
          D.cx.lineWidth = 2; box(D, x, y, 40, 22, D.BG); box(D, x, y, 40, 22, pcol(s.pa, 0.22), s.ca);
          text(fmtNum(e.V) + ' l', x, y - 8, C.ink, 'center', '600 13px "Sofia Sans Semi Condensed", sans-serif');
          text(fmtP(s.pa), x, y + 8, C.ink, 'center', '10px "IBM Plex Mono", monospace');
          if (D.labels && e.name) text(e.name, x, g.uy > 0.5 ? y + 31 : y - 30, C.label, 'center'); // not across its lead
        },
      },
      source: {
        title: e => (e.p == null ? TYPES.source.name : Math.abs(e.p - PATM) < 1 ? (isLiq() ? 'Return / open tank' : 'Atmosphere') : isLiq() ? 'Supply' : 'Gas supply'),
        used: (e, k) => (k === 'Vt' ? isLiq() && !sim.two : undefined),
        more(e) {
          if (!sim.net) return [];
          const net = supplied(e), name = net >= 0 ? 'Supplied flow' : 'Returned flow', q = Math.abs(net);
          return [[name, isLiq() ? flowOf(q, q) : gasFlowRow('', q)[1]]];
        },
        results: (e, S) => (!S.two && supplied(e, S) > 0 && (S.domain === 'liquid' || gaugeUnit()) ? [['supplied flow', S.domain === 'liquid' ? fmtLmin(supplied(e, S)) : gasFlow(VAC.slmOf(supplied(e, S), S.ctx))]] : []),
        draw(D, e, g) {
          const { cx, C, text } = D, x = e.x2, y = e.y2, at = along(g, x, y);
          if (isLiq()) { // tank or mains
            const t = TYPES.source.fixedT(e, sim.Tamb);
            cx.lineWidth = 2; box(D, x, y, 14, 10, D.BG, C.body); cx.fillStyle = tcol(t, 0.6); cx.fillRect(x - 13, y - 2, 26, 11);
            if (D.labels) { text(e.name || 'Supply', x + 20, y - 6, C.label, 'left'); text(labelOf(e) + ' · ' + fmtT(t), x + 20, y + 8, C.label, 'left'); }
          } else if (Math.abs(e.p - PATM) < 1) {
            for (let k = 0; k < 3; k++) D.line(...at(k * 4, k * 4 - 12), ...at(k * 4, 12 - k * 4), C.body, 2);
            if (D.labels) text('atm', ...at(26, 0), C.label);
          } else {
            cx.fillStyle = D.BG; cx.strokeStyle = C.body; cx.lineWidth = 2;
            cx.beginPath(); cx.roundRect(x - 9, y - 15, 18, 30, 7); cx.fill(); cx.stroke();
            text(fmtP(e.p), x + 14, y, C.label, 'left');
          }
        },
      },
      // gas above, liquid below, as high as it is filled; the bladder is the line between them
      accu: {
        usual: { oil: { ppre: 6e4 + 1013, gasn: 'fast' } }, results: e => [['liquid in it', `${fmtNum(e._vl || 0)} l`]],
        draw(D, e, g) {
          const { cx, C, icon } = D, x = e.x2, y = e.y2, f = icon || !e._n ? 0.5 : clamp((e._vl || 0) / e.V, 0, 1), yl = y + 16 - 32 * f, side = Math.abs(g.uy) > 0.5;
          cx.beginPath(); cx.roundRect(x - 11, y - 18, 22, 36, 11); cx.fillStyle = D.BG; cx.fill();
          cx.save(); cx.clip(); cx.fillStyle = icon || !e._n ? C.body : ncol(e, 0); cx.globalAlpha *= 0.55; cx.fillRect(x - 11, yl, 22, 40); cx.restore();
          cx.beginPath(); cx.roundRect(x - 11, y - 18, 22, 36, 11); cx.strokeStyle = inkOf(D, e); cx.lineWidth = 1.8; cx.stroke();
          if (f > 0.02) D.line(x - 10, Math.max(yl, y - 13), x + 10, Math.max(yl, y - 13), C.ink, 1.5);
          if (!D.labels) return;
          const rows = [e.name, TYPES.accu.label(e)].filter(Boolean);
          rows.forEach((r, i) => (side ? D.text(r, x + 16, y + (i - (rows.length - 1) / 2) * 13, labelCol(D, e), 'left') : D.text(r, x, y + 27 + i * 13, labelCol(D, e))));
        },
      },
      leak: {
        usual: { air: { QL: 10 * PATM / 60000 } },
        draw(D, e) {
          const { cx, C } = D, x = e.x2, y = e.y2;
          D.circle(x, y, 9, D.BG, C.leak, 1.5);
          cx.strokeStyle = C.leak; cx.lineWidth = 1.5; cx.beginPath();
          cx.moveTo(x - 5, y + 2); cx.quadraticCurveTo(x - 2, y - 5, x, y); cx.quadraticCurveTo(x + 2, y + 5, x + 5, y - 2); cx.stroke();
          if (D.labels) D.text('leak ' + (gaugeUnit() ? fmtNum(VAC.slmOf(e.QL, sim.ctx) * 1000) + ' ml/min' : VAC.fmtQ(e.QL)), x, y + 18, C.label);
        },
      },
      mfc: {
        draw(D, e) {
          const x = e.x2, y = e.y2, col = e.on ? D.C.ink : D.C.off;
          D.cx.lineWidth = 1.8; box(D, x, y, 18, 10, D.BG, col);
          D.text('MFC', x, y + 0.5, col, 'center', SYMBOL);
          if (D.labels) D.text(fmtNum(e.sccm) + ' sccm', x, y + 20, D.C.label);
        },
      },

      // ---- Pumps ------------------------------------------------------------------------
      rotary: {
        half: 17, short: () => 'Backing pump', spin: e => (e.on ? 5 : 0), used: (e, k) => (k === 'S' ? !e.curve : undefined),
        draw: pump((cx, g) => { cx.beginPath(); cx.arc(g * 0.3, 0, g * 0.7, 0, Math.PI * 2); cx.stroke(); cx.beginPath(); cx.moveTo(-g * 0.4, 0); cx.lineTo(g, 0); cx.stroke(); }),
      },
      roots: {
        half: 17, spin: e => 5 * e.f, short: () => 'Roots', rare: ['K0', 'pon'],
        draw: pump((cx, g) => { for (const s of [-1, 1]) { cx.beginPath(); cx.ellipse(0, s * g * 0.45, g * 0.75, g * 0.35, 0, 0, Math.PI * 2); cx.stroke(); } }),
      },
      turbo: {
        half: 17, spin: e => 14 * e.f, short: () => 'Turbo', rare: HIGHVAC,
        draw: pump((cx, g) => turned(cx, 5, () => { cx.moveTo(0, 0); cx.quadraticCurveTo(g * 0.6, -g * 0.3, g, 0); cx.stroke(); })),
      },
      diffusion: {
        half: 17, short: () => 'Diffusion', rare: HIGHVAC,
        draw: pump((cx, g) => { for (const s of [-1, 0, 1]) { cx.beginPath(); cx.moveTo(-g * 0.6, s * g * 0.6 + g * 0.2); cx.lineTo(0, s * g * 0.6 - g * 0.2); cx.lineTo(g * 0.6, s * g * 0.6 + g * 0.2); cx.stroke(); } }),
      },
      cryo: {
        spin: e => 0.4 * e.f, rare: ['cap', 'pult', 'tup'],
        draw: pump((cx, g) => { for (let k = 0; k < 3; k++) { cx.rotate(Math.PI / 3); cx.beginPath(); cx.moveTo(-g, 0); cx.lineTo(g, 0); cx.stroke(); } }),
      },
      ion: { draw: pump((cx, g) => { cx.beginPath(); cx.rect(-g * 0.8, -g * 0.8, g * 1.6, g * 1.6); cx.stroke(); cx.beginPath(); cx.moveTo(-g * 0.8, 0); cx.lineTo(g * 0.8, 0); cx.stroke(); }) },
      fan: {
        half: 17, short: () => 'Fan',
        draw: pump((cx, g) => turned(cx, 3, () => { cx.moveTo(0, 0); cx.quadraticCurveTo(g * 0.2, -g * 0.9, g, -g * 0.25); cx.quadraticCurveTo(g * 0.7, g * 0.15, 0, 0); cx.fill(); })),
      },
      lpump: {
        half: 17, spin: e => (e.on ? 7 : 0), usual: { oil: { prelief: 200 } },
        title: e => (e.kind === 'positive' ? 'Gear pump' : 'Centrifugal pump'), short: e => (e.kind === 'positive' ? 'Gear pump' : 'Pump'),
        // a pump curve replaces the single values; otherwise only those of the chosen type count
        used(e, k) { const kind = { H0: 'centrifugal', Qmax: 'centrifugal', Qset: 'positive', prelief: 'positive' }[k]; return kind ? !e.curve && kind === e.kind : undefined; },
        draw: pump((cx, g, D) => { turned(cx, 4, () => { cx.moveTo(g * 0.2, 0); cx.quadraticCurveTo(g * 0.7, g * 0.1, g, g * 0.5); cx.stroke(); }); D.circle(0, 0, g * 0.22, null, cx.strokeStyle, 1.5); }),
      },
      compressor: { // piston in its cylinder
        half: 17, spin: e => (e.on ? 9 : 0), rare: ['c', 'eta'], trace: massTrace,
        draw: pump((cx, g, D) => { cx.beginPath(); cx.arc(0, 0, g * 0.75, 0, Math.PI * 2); cx.stroke(); D.circle(g * 0.35, 0, g * 0.25, cx.fillStyle); }),
      },
      // nozzle and diffuser in a box, the vacuum port beside it
      ejector: {
        half: 19, ownLine: true, flip: mirror, rare: ['mirror'],
        rows(e) {
          const f = VAC.portFlows(e, x => x._Q || 0), pr = pOf(e, 1), row = (n, what, i, q) => [`Port ${n}, ${what}`, `${fmtP(pOf(e, i))} · ${gasFlow(VAC.slmOf(q, sim.ctx))}`];
          return [['State', pOf(e, 0) - pr < 100 ? 'no compressed air' : 'running'], ['Vacuum at V', `${Math.round(Math.max(0, 1 - pOf(e, 2) / PATM) * 100)} %`],
            row('P', 'consumed', 0, f[0]), row('V', 'drawn in', 2, f[2]), row('R', 'blown out', 1, -f[1])];
        },
        draw(D, e, g, s) {
          const { C, line } = D, l = VAC.postsOf(e), m = VAC.middle(e), d = Math.hypot(l[2].x - m.x, l[2].y - m.y) || 1, v = { x: (l[2].x - m.x) / d, y: (l[2].y - m.y) / d };
          const at = along({ ux: g.ux, uy: g.uy, nx: v.x, ny: v.y }, m.x, m.y), w = 19, h = 11, ink = inkOf(D, e);
          mark(D, s.mark, [[m, l[2]]]);
          line(l[2].x, l[2].y, ...at(0, h), ncol(e, 2), 3); line(e.x1, e.y1, ...at(-w, 0), s.ca, 3); line(...at(w, 0), e.x2, e.y2, s.cb, 3);
          shape(D, at, [[-w, -h], [w, -h], [w, h], [-w, h]], D.BG, ink); shape(D, at, [[-w, -7], [-2, -1.5], [-2, 1.5], [-w, 7]], s.ca, ink); shape(D, at, [[4, -3], [w, -7], [w, 7], [4, 3]], D.BG, ink);
          if (!D.labels) return;
          D.text('P', ...at(-w - 8, -9), C.label); D.text('R', ...at(w + 8, -9), C.label); D.text('V', ...at(9, h + 9), C.label);
          rowsAbove(D, e, [e.name, TYPES.ejector.label(e)].filter(Boolean), at(0, -h - 11), v);
        },
      },

      // ---- Cooling ----------------------------------------------------------------------
      lpart: {
        half: 30, temp: e => e.T, byTemp: true, scope: 'liquid', first: 'Part temperature', rare: ['K', 'eps', 'Rc', 'hamb', 'T0', 'target', 'tdir'],
        used: (e, k) => (CHANNEL.includes(k) || SHEET.includes(k) ? (e.cool === 'sheet' && !sim.two) === SHEET.includes(k) : k === 'cool' && sim.two ? false : undefined), // evaporation needs the size of the channel
        results: (e, S) => (S.domain === 'liquid' && !S.two && S.elements.filter(x => x.t === 'lpart').length > 1 ? [['flow', fmtLmin(Math.abs(e._Q || 0))]] : []),
        draw(D, e, g) {
          const { cx, C } = D, t = e.T == null ? 20 : e.T, w = 30, h = 20, x = g.mx, y = g.my;
          cx.save(); cx.translate(x, y); cx.rotate(Math.atan2(g.uy, g.ux)); cx.lineWidth = 2;
          box(D, 0, 0, w, h, D.BG); box(D, 0, 0, w, h, tcol(t, 0.35), tcol(t));
          cx.strokeStyle = C.channel; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(-w, 0);
          for (let k = 0; k < 5; k++) cx.lineTo(-w + 8 + k * 11, k % 2 ? 12 : -12);
          cx.lineTo(w, 0); cx.stroke(); cx.restore();
          tempPlate(D, x, y, e.T);
          const tm = TYPES.lpart.timer(e, sim.ctx);
          if (tm) D.timer(tm, x - 40, y - 40, e.tHit != null);
          return 30;
        },
      },
      radiator: {
        half: 30, byTemp: true, rare: ['K'], draw: exchanger,
        results: (e, S) => (S.domain === 'liquid' && !S.two ? [['heat given off', fmtW(e._Qh || 0)]] : []),
      },

      // ---- Refrigeration ----------------------------------------------------------------
      condenser: { half: 30, trace: massTrace, draw: exchanger },
      evaporator: {
        half: 30, temp: e => (sim.two ? TYPES.evaporator.T(e, sim) : null), trace: e => ['°C', TYPES.evaporator.T(e, sim)],
        used: (e, k) => (['T0', 'C', 'UAi', 'load'].includes(k) ? e.med !== 'fixed' : k === 'Tm' ? e.med === 'fixed' : undefined),
        draw: (D, e, g, s) => exchanger(D, e, g, s, !e._off && e.med !== 'fixed' ? TYPES.evaporator.T(e, sim) : null),
      },
      txv: {
        half: 11, short: () => 'Expansion valve', trace: massTrace,
        draw(D, e, g) {
          const at = along(g, g.mx, g.my);
          bow(D, at, true); D.line(...at(0, 0), ...at(0, -13), D.C.ink, 1.5); D.circle(...at(0, -13), 6, D.BG, D.C.ink, 1.5); // diaphragm of the sensing bulb
          return 14;
        },
      },
      receiver: {
        gap: g => (Math.abs(g.ux) > Math.abs(g.uy) ? 13 : 22), trace: e => ['bar', pOf(e, 0)],
        draw(D, e) {
          const { cx, C } = D, x = e.x2, y = e.y2, st = sim.two && sim._st && e._n && !e._off ? sim._st[e._n[0]] : null, lv = st ? 1 - st.vol : 0;
          cx.save(); cx.beginPath(); cx.roundRect(x - 11, y - 20, 22, 40, 10); cx.fillStyle = D.BG; cx.fill(); cx.clip();
          cx.fillStyle = tcol(tOf(e), 0.6); cx.fillRect(x - 11, y + 20 - 40 * lv, 22, 40 * lv); cx.restore();
          cx.beginPath(); cx.roundRect(x - 11, y - 20, 22, 40, 10); cx.strokeStyle = C.body; cx.lineWidth = 2; cx.stroke();
          if (D.labels) { D.text(e.name || 'Receiver', x + 17, y - 6, labelCol(D, e), 'left'); D.text(TYPES.receiver.label(e), x + 17, y + 8, labelCol(D, e), 'left'); }
        },
      },

      // ---- Drives -----------------------------------------------------------------------
      cyl: { // beside its line; the piston stands where it is
        half: CYL - 9, ownLine: true, rank: 0, rare: ['mass', 'fric', 'start'], posts: e => (e.act === 'single' ? 1 : 2),
        usual: { oil: { dbore: 40, drod: 25, stroke: 300, load: 5000, mass: 50 }, liquid: { dbore: 40, drod: 25, stroke: 300, load: 500, mass: 50 } },
        used: (e, k) => (k === 'spring' ? e.act === 'single' : undefined),
        dist: (e, w, g) => { const dx = w.x - g.mx, dy = w.y - g.my; return Math.hypot(Math.max(0, Math.abs(dx * g.ux + dy * g.uy) - CYL), Math.max(0, Math.abs(dx * g.nx + dy * g.ny + 17) - 15)); },
        goal: (e, v) => { const op = v > e.stroke / 2 ? '<' : '>'; return { op, v: +(e.stroke * (op === '<' ? 0.01 : 0.99)).toPrecision(4) }; }, // it moves to its other end
        results: (e, S, p) => [['force on the rod', fmtNum(VAC.pistonForce(e, p[0], p[1], S.domain === 'liquid')) + ' N']], quantity: ', position',
        draw(D, e, g, s) {
          const { cx, line } = D, at = (a, b) => [g.mx + g.ux * a - g.nx * b, g.my + g.uy * a - g.ny * b], w = CYL, one = e.act === 'single', f = VAC.position(e) / Math.max(e.stroke / 1000, 1e-9);
          const body = (a, a2, fill, ink) => shape(D, at, [[a, 4], [a2, 4], [a2, 30], [a, 30]], fill, ink, 2);
          const xp = -w + 7 + f * (2 * w - 14), col = inkOf(D, e);
          line(e.x1, e.y1, ...at(-w + 6, 0), s.ca, 3); line(...at(-w + 6, -1.5), ...at(-w + 6, 4), s.ca, 3);
          if (!one) { line(e.x2, e.y2, ...at(w - 6, 0), s.cb, 3); line(...at(w - 6, -1.5), ...at(w - 6, 4), s.cb, 3); }
          body(-w, w, D.BG);
          cx.globalAlpha = 0.3; body(-w, xp, s.ca); if (!one) body(xp, w, s.cb); cx.globalAlpha = 1;
          if (one) { cx.beginPath(); for (let k = 0; k <= 8; k++) cx.lineTo(...at(xp + 3 + (w - xp - 3) * k / 8, k % 2 ? 24 : 10)); cx.strokeStyle = col; cx.lineWidth = 1.2; cx.stroke(); }
          body(-w, w, null, col);
          line(...at(xp, 5), ...at(xp, 29), col, 5); line(...at(xp, 17), ...at(w + 8 + f * (2 * w - 14), 17), col, 4);
          return 12;
        },
      },
      hmotor: { // like a pump, but with the triangles pointing inwards; the line turns with the shaft
        half: 17, quantity: ', speed', spin: e => clamp(VAC.speed(e) / 100, -14, 14),
        draw(D, e, g, s) {
          const at = along(g, g.mx, g.my), x = g.mx, y = g.my, col = inkOf(D, e), a = e._rot || 0;
          D.circle(x, y, 16, D.BG, col, 2);
          for (const k of [-1, 1]) shape(D, at, [[16 * k, -4], [16 * k, 4], [8 * k, 0]], col);
          D.line(x - 6 * Math.cos(a), y - 6 * Math.sin(a), x + 6 * Math.cos(a), y + 6 * Math.sin(a), col, 2); D.circle(x, y, 2, col);
          if (s.live && !e._off) D.lcd(fmtUnit(VAC.speed(e), 'rpm'), ...at(0, -21), -g.nx, -g.ny);
          return 22;
        },
      },
      // open away from its line; the workpiece lies in front of it
      cup: {
        rare: ['vcup', 'dopen'], results: (e, S, p) => (e.on ? [['holding force', fmtNum(VAC.holdingForce(e, p[0])) + ' N']] : []),
        draw(D, e, g) {
          const { cx, C, icon } = D, x = e.x2, y = e.y2, at = along(g, x, y), held = !icon && e._n && VAC.holdingForce(e, pOf(e, 0));
          const cup = [[-5, -4], [0, -5], [9, -15], [9, 15], [0, 5], [-5, 4]];
          cx.globalAlpha *= icon ? 1 : 0.45; shape(D, at, cup, icon || !e._n ? D.BG : ncol(e, 0));
          cx.globalAlpha = e._off ? 0.35 : 1; shape(D, at, cup, null, inkOf(D, e));
          const k = e.on ? 12 : 22; // taken away: at a distance and dashed
          cx.setLineDash(e.on ? [] : [4, 3]); D.line(...at(k, -24), ...at(k, 24), e.on ? C.body : C.off, e.on ? 5 : 1.5); cx.setLineDash([]);
          if (!D.labels) return;
          const rows = [e.name, TYPES.cup.label(e), e.on && held ? fmtNum(held) + ' N' : ''].filter(Boolean), down = Math.abs(g.uy) > 0.5;
          rows.forEach((r, i) => (down ? D.text(r, x + 30, y + (i - (rows.length - 1) / 2) * 13, labelCol(D, e), 'left') : D.text(r, x, y + 36 + i * 13, labelCol(D, e))));
        },
      },

      // ---- Gauges and sensors -----------------------------------------------------------
      gauge: {
        meter: true, rank: 1, scope: 'gas', noFlow: true, rare: ['target', 'tdir'], title: e => (e.kind === 'mano' ? TYPES.gauge.name : 'Vacuum gauge'),
        used: (e, k) => (k === 'fs' ? e.kind === 'cdg' : isLiq() && (k === 'target' || k === 'tdir') ? false : undefined),
        trace: e => { const r = TYPES.gauge.read(e, pOf(e, 0), sim.ctx); return [isLiq() ? 'bar' : 'mbar', r.under ? NaN : r.v]; }, // what the instrument shows
        more(e, p) {
          const txt = TYPES.gauge.read(e, p, sim.ctx).txt, tm = isLiq() ? '' : TYPES.gauge.timer(e, sim.ctx);
          return [...(txt !== (isLiq() ? fmtBarG : fmtP)(p) ? [['Reading', txt]] : []), ...(tm ? [['Cycle timer', tm.slice(2)]] : [])];
        },
        draw(D, e, g, s) {
          const kind = GAUGES[e.kind] || GAUGES.pirani, r = TYPES.gauge.read(e, s.pa, sim.ctx);
          D.circle(e.x2, e.y2, 11, D.BG, D.C.ink, 1.8);
          D.text(kind.sym, e.x2, e.y2 + 0.5, D.C.ink, 'center', SYMBOL);
          D.meter(e, g, e.x2, e.y2, r.txt, r.under || r.over, e.name || (e.kind === 'mano' ? '' : kind.name), isLiq() ? '' : TYPES.gauge.timer(e, sim.ctx));
        },
      },
      ltemp: {
        meter: true, rank: 1, scope: 'liquid', byTemp: true,
        draw(D, e, g) {
          D.circle(e.x2, e.y2, 11, D.BG, D.C.ink, 1.8);
          D.text('T', e.x2, e.y2 + 0.5, D.C.ink, 'center', SYMBOL);
          D.meter(e, g, e.x2, e.y2, fmtT(tOf(e)), false, e.name || '', TYPES.ltemp.timer ? TYPES.ltemp.timer(e, sim.ctx) : '');
        },
      },
      lflow: {
        half: 11, rank: 1, noDp: true,
        draw(D, e, g) {
          const at = along(g, g.mx, g.my);
          D.circle(g.mx, g.my, 11, D.BG, D.C.ink, 1.8);
          D.text('F', g.mx, g.my + 0.5, D.C.ink, 'center', SYMBOL);
          D.lcd(flowText(e), ...at(0, 16), g.nx, g.ny);
          if (D.labels && e.name) D.text(e.name, ...at(0, -18), D.C.label, Math.abs(g.nx) > 0.5 ? (g.nx > 0 ? 'right' : 'left') : 'center');
        },
      },
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);

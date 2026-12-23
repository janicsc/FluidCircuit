/* Panels around the drawing: hide and show, drag their borders, remember the arrangement.
 * In narrow windows panels first get smaller, then fold away, so that nothing is cut off; the saved arrangement stays
 * as it was and returns with the space. Sizes go to the CSS variables --wt (parts), --ws (properties), --hs (scope).
 */
(function (G) {
  'use strict';
  const STORE = 'vacsim.panels';
  const GAP = 8;
  const STAGE = { w: 400, h: 160 }; // smallest drawing beside open panels
  const STAGE_OK = { w: 480, h: 260 }; // drawing kept free as long as nobody chose other sizes
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const P = {
    tools: { name: 'parts', key: '1', v: '--wt', min: 170, max: 360, def: () => (innerWidth <= 1200 ? 200 : 212) },
    scope: { name: 'scope', key: '2', v: '--hs', min: 120, max: 2000, def: () => clamp(Math.round(innerHeight * 0.29), 220, 330) },
    side: { name: 'properties', key: '3', v: '--ws', min: 240, max: 560, def: () => (innerWidth <= 1200 ? 290 : 316) },
  };
  const KEYS = Object.keys(P);
  const all = v => ({ tools: v, scope: v, side: v });

  function initPanels(onChange) {
    const $ = s => document.querySelector(s), work = $('#work'), cycle = $('#cycle');
    let want = all(true), size = {}, before = null; // chosen arrangement; before: arrangement before "drawing only"
    let last = null; // opened last by the user: folds last
    let peek = null; // shown for the tour only
    let now = { shown: all(true), size: {}, max: {} }; // what is on the screen

    try {
      const s = JSON.parse(localStorage.getItem(STORE)) || {};
      for (const k of KEYS) {
        if (s.shown && s.shown[k] === false) want[k] = false;
        if (s.size && Number.isFinite(s.size[k])) size[k] = clamp(s.size[k], P[k].min, P[k].max);
      }
      if (s.cycle === false) cycle.open = false;
    } catch (_) { /* storage unavailable or damaged */ }
    const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ shown: want, size, cycle: cycle.open })); } catch (_) { /* storage unavailable */ } };

    function layout() {
      const W = work.clientWidth - 2 * GAP, H = work.clientHeight - 2 * GAP;
      if (W <= 0 || H <= 0) return;
      const shown = { ...want }, px = {}, max = {}, first = peek || last;
      if (peek) shown[peek] = true;
      for (const k of KEYS) px[k] = size[k] || P[k].def();
      // widths: fold the parts first (their keys and the Draw menu remain), then the properties
      const cols = () => ['tools', 'side'].filter(k => shown[k]);
      const room = stage => W - stage - cols().length * GAP;
      const least = () => cols().reduce((s, k) => s + P[k].min, 0);
      for (const k of first === 'tools' ? ['side'] : first === 'side' ? ['tools'] : ['tools', 'side']) if (least() > room(STAGE.w)) shown[k] = false;
      let over = cols().reduce((s, k) => s + px[k], 0) - room(size.tools || size.side ? STAGE.w : STAGE_OK.w);
      for (const k of ['side', 'tools']) if (shown[k] && over > 0) { const d = Math.min(over, px[k] - P[k].min); px[k] -= d; over -= d; }
      // height of the scope
      if (shown.scope && first !== 'scope' && H - GAP - P.scope.min < STAGE.h) shown.scope = false;
      px.scope = clamp(px.scope, P.scope.min, Math.max(P.scope.min, H - GAP - (size.scope ? STAGE.h : STAGE_OK.h)));

      max.tools = clamp(room(STAGE.w) - (shown.side ? px.side : 0), P.tools.min, P.tools.max);
      max.side = clamp(room(STAGE.w) - (shown.tools ? px.tools : 0), P.side.min, P.side.max);
      max.scope = Math.max(P.scope.min, H - GAP - STAGE.h);
      now = { shown, size: px, max };
      for (const k of KEYS) {
        document.body.classList.toggle('no-' + k, !shown[k]);
        document.body.style.setProperty(P[k].v, (shown[k] ? Math.round(px[k]) : 0) + 'px');
        const s = $('#sp-' + k), b = $('#v-' + k), t = `${shown[k] ? 'Hide' : 'Show'} ${P[k].name}`;
        s.setAttribute('aria-valuenow', Math.round(px[k])); s.setAttribute('aria-valuemin', P[k].min); s.setAttribute('aria-valuemax', Math.round(max[k]));
        b.setAttribute('aria-pressed', shown[k]); b.title = `${t} (${P[k].key})`;
      }
      const only = isOnly(), b = $('#v-only');
      b.setAttribute('aria-pressed', only); b.title = (only ? 'Show the panels again' : 'Drawing only') + ' (0)';
      if (document.activeElement && work.contains(document.activeElement) && !document.activeElement.offsetParent) $('#cv').focus({ preventScroll: true }); // its panel is gone
      onChange();
    }
    const isOnly = () => KEYS.every(k => !now.shown[k]);
    function show(k, on) {
      want[k] = on;
      last = on ? k : last === k ? null : last;
      layout(); save();
    }
    const toggle = k => show(k, !now.shown[k]);
    function only() {
      if (isOnly()) { want = before && KEYS.some(k => before[k]) ? before : all(true); before = null; layout(); if (isOnly()) show('side', true); } // no room for the former arrangement: one panel
      else { before = want; want = all(false); layout(); }
      save();
    }
    function reset() { want = all(true); size = {}; before = last = null; cycle.open = true; layout(); save(); }

    // ---- Borders: WAI-ARIA window splitter -----------------------------------------------------
    for (const k of KEYS) {
      const s = $('#sp-' + k), dir = k === 'tools' ? 1 : -1, across = k === 'scope' ? 'clientY' : 'clientX';
      const set = v => {
        for (const o of ['tools', 'side']) if (k !== 'scope' && o !== k && now.shown[o] && now.size[o] < (size[o] || P[o].def())) size[o] = now.size[o]; // stays as it is on the screen
        size[k] = clamp(v, P[k].min, now.max[k]);
        layout();
      };
      let from = null;
      s.addEventListener('pointerdown', ev => { if (ev.button) return; from = { at: ev[across], size: now.size[k] }; s.setPointerCapture(ev.pointerId); });
      s.addEventListener('pointermove', ev => { if (from && ev[across] !== from.at) set(from.size + dir * (ev[across] - from.at)); });
      s.addEventListener('lostpointercapture', () => { if (from) save(); from = null; });
      s.addEventListener('dblclick', () => { delete size[k]; layout(); save(); });
      s.addEventListener('keydown', ev => {
        const step = (ev.shiftKey ? 80 : 16) * dir, [less, more] = k === 'scope' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
        if (ev.key === less) set(now.size[k] - step);
        else if (ev.key === more) set(now.size[k] + step);
        else if (ev.key === 'Home') set(P[k].min);
        else if (ev.key === 'End') set(now.max[k]);
        else if (ev.key === 'Enter') { show(k, false); $('#v-' + k).focus(); }
        else return;
        ev.preventDefault(); ev.stopPropagation(); save();
      });
    }
    for (const k of KEYS) $('#v-' + k).addEventListener('click', () => toggle(k));
    $('#v-only').addEventListener('click', only);
    cycle.addEventListener('toggle', () => { if (!peek) save(); });
    new ResizeObserver(layout).observe(work);
    layout();

    return {
      toggle, only, reset, shown: k => now.shown[k], isOnly,
      open: k => { if (!now.shown[k]) show(k, true); },
      peek: k => { if (peek !== k) { peek = k; layout(); } },
      key: c => { const k = KEYS.find(x => P[x].key === c); if (k) toggle(k); else if (c === '0') only(); else return false; return true; },
    };
  }
  G.initPanels = initPanels;
})(window);

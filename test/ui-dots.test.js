// Moving dots on every line that carries flow, in every picture. All examples in the dark colours, the light ones have another colour of the dots.
// Run: node test/ui-dots.test.js   (options: see page.js)
const { ok } = require('./check.js');
const { test, run, menuItem, importCircuit, toScreen, mid, KV } = require('./page.js');

for (const colorScheme of ['dark', 'light']) test(`flow dots, ${colorScheme}`, async p => {
  // lines with flow but without a dot on the screen, collected over some pictures
  const missing = () => p.evaluate(async () => {
    const { sim, view } = vacsim, cv = document.querySelector('#cv'), out = new Set(); let lines = 0;
    const rgb = matchMedia('(prefers-color-scheme: light)').matches ? [28, 37, 40] : [255, 210, 63];
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r)));
    for (let k = 0; k < 8; k++) {
      await frame();
      const flows = VAC.lineFlows(sim), im = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height), f = cv.width / cv.clientWidth * view.s;
      for (const e of sim.elements) {
        const q = Math.abs((flows.has(e) ? flows.get(e) : e._Q) || 0), L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
        if (e.t === 'gauge' || L < (VAC.TYPES[e.t].n === 2 && e.t !== 'wire' ? 64 : 48) || q < 1e-5) continue; // shorter lines: the dot may be in the ends, which are not searched
        lines++;
        let seen = false;
        for (let s = 5; s <= L - 5 && !seen; s += 0.5) { // without the ends: connection points look like dots
          const x = Math.round((e.x1 + (e.x2 - e.x1) * s / L) * f + view.ox * cv.width / cv.clientWidth), y = Math.round((e.y1 + (e.y2 - e.y1) * s / L) * f + view.oy * cv.height / cv.clientHeight), i = 4 * (y * im.width + x);
          seen = rgb.every((c, j) => Math.abs(im.data[i + j] - c) < 3);
        }
        if (!seen) out.add(e.t + ' ' + (e.name || e.id));
      }
    }
    return { lines, out: [...out] };
  });
  const light = colorScheme === 'light', examples = await p.evaluate(() => VAC_EXAMPLES.map(e => [e.id, e.name]));
  let lines = 0; const bad = [];
  for (const [id, name] of light ? examples.slice(0, 3) : examples) {
    await menuItem(p, 'Examples', name);
    await p.evaluate(() => { for (const e of vacsim.sim.elements) if (e.open === false) e.open = true; });
    await p.waitForTimeout(250);
    const m = await missing(); lines += m.lines; bad.push(...m.out.map(x => id + ': ' + x));
  }
  ok(lines > (light ? 50 : 500) && !bad.length, `${colorScheme}: dots on every line with flow in ${light ? 3 : 'all'} examples${bad.length ? ' – missing: ' + bad.join(', ') : ''}`);
  // the same while a part is dragged and after it is dropped
  await importCircuit(p, KV); await p.waitForTimeout(200);
  const [x, y] = await toScreen(p, ...await mid(p, 'Valve'));
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x, y + 30); await p.mouse.move(x, y + 70);
  const d1 = await missing(); await p.mouse.up(); const d2 = await missing();
  ok(d1.lines > 0 && d2.lines > 0 && !d1.out.length && !d2.out.length && await p.evaluate(() => vacsim.sim.elements.some(e => e.t === 'wire')), `${colorScheme}: dots on the new connections while a part is moved and afterwards ${[...d1.out, ...d2.out].join(', ')}`);
  // 3/2 valve: a dot on the leads of the two connected ports, none on the closed one
  await importCircuit(p, { v: 3, sub: 'air', elements: [
    { id: 1, t: 'source', x1: 0, y1: 160, x2: 0, y2: 96, p: 7000 }, { id: 2, t: 'wire', x1: 0, y1: 160, x2: 96, y2: 160 },
    { id: 3, t: 'valve3', x1: 96, y1: 160, x2: 224, y2: 160, on: true, tsw: 0, name: '3/2' }, { id: 4, t: 'wire', x1: 224, y1: 160, x2: 320, y2: 160 },
    { id: 5, t: 'source', x1: 320, y1: 160, x2: 320, y2: 96, p: 1013 }, { id: 6, t: 'source', x1: 160, y1: 192, x2: 160, y2: 256, p: 500 }] });
  if (await p.textContent('#b-run') !== 'Pause') await p.click('#b-run');
  const leads = () => p.evaluate(async () => {
    const { sim, view } = vacsim, cv = document.querySelector('#cv'), e = sim.elements.find(x => x.t === 'valve3'), m = VAC.middle(e), n = [0, 0, 0];
    const rgb = matchMedia('(prefers-color-scheme: light)').matches ? [28, 37, 40] : [255, 210, 63], k = cv.width / cv.clientWidth;
    for (let t = 0; t < 8; t++) {
      await new Promise(r => requestAnimationFrame(() => setTimeout(r)));
      const im = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
      VAC.postsOf(e).forEach((q, i) => {
        const L = Math.hypot(m.x - q.x, m.y - q.y);
        for (let s = 0; s < L - 14; s += 0.5) { // the whole visible lead: it is little longer than the distance of the dots
          const x = Math.round((q.x + (m.x - q.x) * s / L) * view.s * k + view.ox * k), y = Math.round((q.y + (m.y - q.y) * s / L) * view.s * k + view.oy * k), j = 4 * (y * im.width + x);
          if (rgb.every((c, u) => Math.abs(im.data[j + u] - c) < 3)) { n[i]++; break; }
        }
      });
    }
    return n;
  });
  await p.waitForTimeout(300);
  const l1 = await leads(), m1 = await missing();
  await p.evaluate(() => { vacsim.sim.elements.find(x => x.t === 'valve3').on = false; vacsim.sim.rebuild(true); }); await p.waitForTimeout(300);
  const l2 = await leads(), m2 = await missing();
  ok(l1[0] === 8 && l1[1] === 8 && l1[2] === 0 && l2[0] === 0 && l2[1] === 8 && l2[2] === 8 && m1.lines > 0 && ![...m1.out, ...m2.out].some(x => !/^valve3/.test(x)), `${colorScheme}: 3/2 valve, dots on the two connected leads only (${l1} / ${l2}) ${[...m1.out, ...m2.out].join(', ')}`);
}, { colorScheme });

run();

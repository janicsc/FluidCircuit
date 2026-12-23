/* Editing the drawing without losing connections: lines follow a moved part, and a part dropped on a tube is inserted.
 * Only positions and ideal connections change, and the total length of a tube stays the same.
 */
(function (G) {
  'use strict';
  const { TYPES, postsOf, leadsOf } = G.VAC;
  const MIN_PIPE = 32; // shortest drawn tube that still shows its symbol
  const key = (x, y) => x + ',' + y;
  const two = e => TYPES[e.t].n === 2;
  const endsOf = e => postsOf(e).map((_, i) => i + 1); // a one-terminal part is connected at (x1, y1)
  const at = (e, k) => (k > 2 ? postsOf(e)[k - 1] : { x: e['x' + k], y: e['y' + k] }); // 3, 4: further ports of a 3/2 or 4/2 valve
  const put = (e, k, p) => { e['x' + k] = p.x; e['y' + k] = p.y; };
  const same = (a, b) => a.x === b.x && a.y === b.y;
  const length = e => Math.hypot(e.x2 - e.x1, e.y2 - e.y1);

  // parts whose two ends are the same node through ideal connections
  function shorted(els) {
    const up = new Map(), find = k => { while (up.has(k)) k = up.get(k); return k; };
    for (const e of els) if (e.t === 'wire') { const a = find(key(e.x1, e.y1)), b = find(key(e.x2, e.y2)); if (a !== b) up.set(a, b); }
    return els.filter(e => two(e) && e.t !== 'wire' && new Set(postsOf(e).map(p => find(key(p.x, p.y)))).size < postsOf(e).length);
  }

  /* Moves the parts of `group`; everything connected to them stays connected.
   * detach: move them without their lines. newId: () => id for an added connection.
   * After every to(dx, dy), measured from the start, `elements` is the complete list. */
  class PartMove {
    constructor(elements, group, newId, detach) {
      this.base = elements; this.elements = elements; this.newId = newId; this.last = [0, 0];
      this.orig = new Map(elements.map(e => [e, [e.x1, e.y1, e.x2, e.y2]]));
      const moving = new Set(group), pts = new Map();
      for (const e of group) for (const k of endsOf(e)) {
        const p = at(e, k), o = k > 2 ? leadsOf(e)[k - 1] : at(e, 3 - k);
        if (!pts.has(key(p.x, p.y))) pts.set(key(p.x, p.y), { p, out: { x: p.x - o.x, y: p.y - o.y } });
      }
      if (!detach) for (const e of elements) if (e.t === 'wire' && pts.has(key(e.x1, e.y1)) && pts.has(key(e.x2, e.y2))) moving.add(e);
      this.moving = moving; this.pts = [...pts.values()];
      this.outer = new Map(); // grid point → ends of the parts that stay
      for (const e of elements) if (!moving.has(e)) for (const k of endsOf(e)) {
        const { x, y } = at(e, k), p = key(x, y);
        if (!this.outer.has(p)) this.outer.set(p, []);
        this.outer.get(p).push({ e, k });
      }
      this.joints = detach ? [] : this.pts.filter(t => this.outer.has(key(t.p.x, t.p.y)));
      this.shorted0 = new Set(shorted(elements));
    }
    get attached() { return this.joints.length > 0; }

    // false: the position would connect the two ends of a part with each other; the last good one is kept
    // net: network of the last position; its pressures move along with the connection points
    to(dx, dy, net) {
      this.lay(dx, dy);
      if (shorted(this.elements).every(e => this.shorted0.has(e))) { if (net) this.carry(net, dx, dy); this.last = [dx, dy]; return true; }
      this.lay(...this.last);
      return false;
    }

    carry(net, dx, dy) {
      const [lx, ly] = this.last;
      const l = this.pts.map(({ p }) => ({ from: key(p.x + lx, p.y + ly), to: key(p.x + dx, p.y + dy) }));
      for (const t of l) t.node = net.nodes[net.idx.get(t.from)];
      const left = new Set(l.map(t => t.from).filter(k => !this.outer.has(k)));
      for (const n of net.nodes) n.keys = n.keys.filter(k => !left.has(k));
      for (const t of l) if (t.node && !this.outer.has(t.to)) t.node.keys.push(t.to);
    }

    // at the end of the move: connections that shrank to a point are not needed any more
    done() {
      this.elements = this.elements.filter(e => e.t !== 'wire' || length(e) > 0);
      return this.elements;
    }

    lay(dx, dy) {
      for (const [e, [a, b, c, d]] of this.orig) { e.x1 = a; e.y1 = b; e.x2 = c; e.y2 = d; }
      this.added = []; this.used = new Set();
      if (dx || dy) {
        for (const e of this.moving) for (const k of [1, 2]) { const p = at(e, k); put(e, k, { x: p.x + dx, y: p.y + dy }); }
        // a corner must not touch another connection point
        this.taken = new Set([...this.outer.keys(), ...this.pts.map(t => key(t.p.x + dx, t.p.y + dy))]);
        for (const t of this.joints) {
          const n = { x: t.p.x + dx, y: t.p.y + dy }, on = this.outer.get(key(t.p.x, t.p.y));
          if (on.length !== 1 || !this.stretch(on[0], t.p, n)) this.link(t, n);
        }
      }
      this.elements = this.added.length ? this.base.concat(this.added) : this.base;
    }

    wire(a, b) { this.added.push({ id: this.newId(), t: 'wire', x1: a.x, y1: a.y, x2: b.x, y2: b.y }); }
    free(p, except) { return !this.taken.has(key(p.x, p.y)) || (except && same(p, except)); }

    // may this end move to p along the line? A tube keeps its direction and a visible length, a connection may also shrink or turn round
    slides(e, k, p) {
      if (this.used.has(e)) return false;
      if (e.t === 'wire') return length(e) > 0;
      if (e.t !== 'pipe') return false;
      const o = at(e, 3 - k), q = at(e, k);
      return (p.x - o.x) * (q.x - o.x) + (p.y - o.y) * (q.y - o.y) > 0 && Math.hypot(p.x - o.x, p.y - o.y) >= MIN_PIPE;
    }

    // the only line at the moved point p follows to n; right angles stay right angles
    stretch({ e, k }, p, n) {
      if (e.t === 'source') { put(e, 2, { x: e.x2 + n.x - p.x, y: e.y2 + n.y - p.y }); put(e, 1, n); return true; } // e.g. the exhaust of a pump
      if (!two(e) || k > 2) return false;
      const o = at(e, 3 - k), hor = o.y === p.y, ver = o.x === p.x;
      if (hor === ver) { // slanted (or a point)
        if (e.t !== 'wire' || this.used.has(e) || hor) return false;
        put(e, k, n); this.used.add(e); return true;
      }
      const c = hor ? { x: n.x, y: p.y } : { x: p.x, y: n.y }; // the part of the move along the line
      if (same(c, n)) {
        if (!this.slides(e, k, n)) return false;
        put(e, k, n); this.used.add(e); return true;
      }
      // sideways: the line moves along if it ends in a corner …
      const next = (this.outer.get(key(o.x, o.y)) || []).filter(x => x.e !== e);
      if (e.t === 'wire' && next.length === 1 && this.slides(e, k, c)) {
        const f = next[0], far = two(f.e) ? at(f.e, 3 - f.k) : o, o2 = hor ? { x: o.x, y: n.y } : { x: n.x, y: o.y };
        const square = hor ? far.x === o.x && far.y !== o.y : far.y === o.y && far.x !== o.x;
        if (square && (same(o2, n) || this.free(o2, f.e.t === 'wire' ? far : null)) && this.slides(f.e, f.k, o2)) {
          put(e, k, n); put(e, 3 - k, o2); put(f.e, f.k, o2);
          this.used.add(e).add(f.e); this.taken.add(key(o2.x, o2.y));
          return true;
        }
      }
      // … otherwise it gets a new corner
      if (!this.slides(e, k, c) || !this.free(c, e.t === 'wire' ? o : null)) return false;
      put(e, k, c); this.used.add(e); this.taken.add(key(c.x, c.y));
      this.wire(c, n);
      return true;
    }

    // connection from the old to the new position of a moved point
    link(t, n) {
      const { p, out } = t;
      if (p.x === n.x || p.y === n.y) { this.wire(p, n); return; }
      const viaX = { x: n.x, y: p.y }, viaY = { x: p.x, y: n.y }; // last piece vertical / horizontal
      const flat = Math.abs(out.x) >= Math.abs(out.y);
      const behind = flat ? (p.x - n.x) * out.x > 0 : (p.y - n.y) * out.y > 0; // reach the part from outside, not across its symbol
      const order = flat === behind ? [viaY, viaX] : [viaX, viaY];
      const c = order.find(q => this.free(q));
      if (!c) { this.wire(p, n); return; }
      this.taken.add(key(c.x, c.y));
      this.wire(p, c); this.wire(c, n);
    }
  }

  /* A two-terminal part that lies on a tube or connection is inserted into it.
   * Returns the new list of parts, or null if there is nothing to insert into. */
  function insertPart(elements, e, newId) {
    if (!two(e) || e.t === 'wire' || !length(e)) return null;
    const pos = (h, p) => { // 0…1 along the line h, NaN beside it
      const dx = h.x2 - h.x1, dy = h.y2 - h.y1, ax = p.x - h.x1, ay = p.y - h.y1;
      if (Math.abs(dx * ay - dy * ax) > 1e-6 * (dx * dx + dy * dy)) return NaN;
      const s = (ax * dx + ay * dy) / (dx * dx + dy * dy);
      return s >= 0 && s <= 1 ? s : NaN;
    };
    const fits = h => {
      if (h === e || (h.t !== 'pipe' && h.t !== 'wire') || !length(h)) return false;
      const a = pos(h, at(e, 1)), b = pos(h, at(e, 2));
      return a >= 0 && b >= 0 && Math.abs(a - b) < 1; // exactly the same ends: a bypass, stays as drawn
    };
    const h = elements.find(x => x.t === 'pipe' && fits(x)) || elements.find(fits);
    if (!h) return null;
    const [near, far] = pos(h, at(e, 1)) < pos(h, at(e, 2)) ? [1, 2] : [2, 1];
    const a = pos(h, at(e, near)), b = 1 - pos(h, at(e, far)); // drawn shares of the line before and behind the part
    if (!a) { put(h, 1, at(e, far)); return elements; }
    if (!b) { put(h, 2, at(e, near)); return elements; }
    const rest = { id: newId(), t: h.t };
    for (const p of TYPES[h.t].params) rest[p.k] = h[p.k];
    for (const k of ['name', 'part']) if (h[k]) rest[k] = h[k];
    put(rest, 1, at(e, far)); put(rest, 2, at(h, 2));
    put(h, 2, at(e, near));
    if (h.t === 'pipe') { // together as long as before; bends and end losses stay in the first piece
      const l = h.lm;
      h.lm = +(l * a / (a + b)).toPrecision(4); rest.lm = +(l - h.lm).toPrecision(6);
      rise(h, rest, a / (a + b));
      Object.assign(rest, { K: 0, bend: 0, bends: undefined, ends: false });
    }
    const i = elements.indexOf(h) + 1;
    return [...elements.slice(0, i), rest, ...elements.slice(i)];
  }

  // the height a pipe rises by is divided like its length
  function rise(h, rest, a) { if (h.dz) { const z = h.dz; h.dz = +(z * a).toPrecision(4); rest.dz = +(z - h.dz).toPrecision(6); } }
  // does p lie on the line h, but not at one of its ends?
  function inside(h, p) {
    const dx = h.x2 - h.x1, dy = h.y2 - h.y1, ax = p.x - h.x1, ay = p.y - h.y1, l2 = dx * dx + dy * dy, s = l2 ? (ax * dx + ay * dy) / l2 : 0;
    return s > 1e-9 && s < 1 - 1e-9 && Math.abs(dx * ay - dy * ax) <= 1e-6 * l2;
  }
  // divides a connection or tube at p; returns the second piece. Tubes stay together as long as before
  function split(h, p, newId) {
    const rest = { id: newId(), t: h.t }, a = Math.hypot(p.x - h.x1, p.y - h.y1) / length(h);
    for (const q of TYPES[h.t].params) if (h[q.k] !== undefined) rest[q.k] = h[q.k];
    for (const k of ['name', 'part']) if (h[k]) rest[k] = h[k];
    put(rest, 1, p); put(rest, 2, at(h, 2)); put(h, 2, p);
    if (h.t === 'pipe') {
      const l = h.lm; h.lm = +(l * a).toPrecision(4); rest.lm = +(l - h.lm).toPrecision(6);
      rise(h, rest, a);
      Object.assign(rest, { K: 0, bend: 0, bends: undefined, ends: false });
    }
    return rest;
  }

  /* An end that is put on a connection or tube is joined to it there (a tee), as in circuit diagrams; two lines that only cross
   * stay separate. parts: those just drawn or moved. over: a new connection also joins the ends it passes over; the piece
   * between the two ends of a part is left out, so that the part lies in the line.
   * Returns the new list, or null if nothing is joined. */
  function joinTees(elements, parts, over, newId) {
    const lines = e => e.t === 'wire' || e.t === 'pipe', mine = new Set(parts), before = new Set(shorted(elements)), keep = new Map(elements.map(e => [e, [e.x1, e.y1, e.x2, e.y2, e.lm]]));
    let els = elements;
    const cut = (h, p) => { const r = split(h, p, newId), i = els.indexOf(h) + 1; els = [...els.slice(0, i), r, ...els.slice(i)]; return r; };
    for (const e of parts) for (const p of postsOf(e)) for (const h of els.filter(x => lines(x) && !mine.has(x) && inside(x, p))) cut(h, p);
    if (over) for (const w of parts.filter(e => e.t === 'wire')) {
      const pieces = [w], pts = elements.filter(e => !mine.has(e)).flatMap(e => postsOf(e));
      for (const p of pts) { const h = pieces.find(x => inside(x, p)); if (h) pieces.push(cut(h, p)); }
      const pair = (a, b) => [key(a.x, a.y), key(b.x, b.y)].sort().join();
      const taken = new Set(elements.filter(e => !mine.has(e) && two(e)).map(e => pair(at(e, 1), at(e, 2))));
      if (pieces.length > 1) els = els.filter(x => !pieces.includes(x) || !taken.has(pair(at(x, 1), at(x, 2))));
    }
    if (els === elements) return null;
    if (shorted(els).every(e => before.has(e))) return els;
    for (const [e, [a, b, c, d, l]] of keep) { e.x1 = a; e.y1 = b; e.x2 = c; e.y2 = d; if (l !== undefined) e.lm = l; } // it would bypass a part
    return null;
  }

  Object.assign(G.VAC, { PartMove, insertPart, joinTees });
})(typeof window !== 'undefined' ? window : globalThis);

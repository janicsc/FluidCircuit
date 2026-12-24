/* Generated from src/core by "npm run build" – do not edit. */
"use strict";
(() => {
  // src/core/warnings.ts
  function setWarn(e, ...list) {
    e._warns = list.flatMap((w) => !w ? [] : typeof w === "string" ? [{ text: w }] : [w]);
    e.warn = e._warns.map((w) => w.text).join("; ");
  }
  var NOT_SOLVED = { text: "the calculation did not converge in this step" };

  // src/core/format.ts
  var PATM = 1013;
  var clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function fmtNum(x) {
    if (!isFinite(x)) return "∞";
    const a = Math.abs(x);
    if (a === 0) return "0";
    if (a >= 1e5 || a < 0.01) {
      const s = x.toExponential(1).replace("e+", "e");
      const [m, ex] = s.split("e");
      return m + "·10" + supNum(ex);
    }
    return a >= 100 ? x.toFixed(0) : a >= 10 ? x.toFixed(1).replace(/\.0$/, "") : x.toPrecision(2).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  }
  var SUP = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
  var supNum = (s) => String(+s).split("").map((c) => SUP[c] || c).join("");
  var PRESS_UNITS = { mbar: { f: 1, ref: 0 }, "bar(g)": { f: 1e3, ref: PATM }, "Pa(g)": { f: 0.01, ref: PATM }, Pa: { f: 0.01, ref: 0 }, Torr: { f: 1.333224, ref: 0 }, "psi(g)": { f: 68.94757, ref: PATM } };
  var unit = "mbar";
  var pressUnit = () => unit;
  function setPressUnit(u2) {
    if (PRESS_UNITS[u2]) unit = u2;
  }
  var toPress = (p) => unit === "mbar" ? p : (p - PRESS_UNITS[unit].ref) / PRESS_UNITS[unit].f;
  var fromPress = (x) => unit === "mbar" ? x : x * PRESS_UNITS[unit].f + PRESS_UNITS[unit].ref;
  function fmtP(p) {
    if (unit === "bar(g)") return fmtBarG((p - PATM) / 1e3);
    const x = toPress(p);
    if (unit === "Pa(g)") return fix(x, Math.abs(x) >= 10 || Math.abs(x) < 0.05 ? 0 : 1) + " Pa(g)";
    if (unit === "psi(g)") return fix(x, Math.abs(x) >= 100 ? 0 : 1) + " psi(g)";
    if (!(x > 0)) return "0 " + unit;
    if (x >= 0.1 && x < (unit === "Pa" ? 1e6 : 1e4)) return (x >= 10 ? x.toFixed(0) : x.toPrecision(2)) + " " + unit;
    const [m, ex] = x.toExponential(1).split("e");
    return m + "·10" + supNum(ex) + " " + unit;
  }
  var fmtGasDp = (d) => unit === "bar(g)" || unit === "mbar" ? fmtBar(d / 1e3) : fmtNum(d / PRESS_UNITS[unit].f) + " " + unit.replace("(g)", "");
  var fmtC = (c) => fmtNum(c) + " l/s";
  var fmtQ = (q) => fmtNum(q) + " mbar·l/s";
  var fmtSlm = (v, T = 293.15) => {
    const a = Math.abs(v);
    if (a > 0 && a < 0.01) return fmtQ(v * 1013 / 60 * T / 293.15);
    return (a === 0 || a >= 1e3 ? fmtNum(v) : v.toFixed(a >= 10 ? 1 : a >= 0.1 ? 2 : 3)) + " sl/min";
  };
  function fmtTime(t) {
    if (t < 60) return t.toFixed(t < 10 ? 1 : 0) + " s";
    if (t < 3600) return Math.floor(t / 60) + " min " + Math.floor(t % 60) + " s";
    if (t < 86400 * 2) return Math.floor(t / 3600) + " h " + Math.floor(t % 3600 / 60) + " min";
    return (t / 86400).toFixed(1) + " d";
  }
  var fmtBar = (p) => Math.abs(p) < 5e-5 ? "0 bar" : Math.abs(p) >= 0.1 ? p.toFixed(Math.abs(p) >= 10 ? 1 : 2) + " bar" : (p * 1e3).toFixed(Math.abs(p) >= 0.01 ? 0 : 1) + " mbar";
  var fmtBarG = (p) => fmtBar(p).replace(/bar$/, "bar(g)");
  var fmtLmin = (q) => {
    const v = q * 60;
    const a = Math.abs(v);
    return (a >= 10 ? v.toFixed(1) : a >= 0.1 ? v.toFixed(2) : a >= 1e-3 ? v.toFixed(3) : "0") + " l/min";
  };
  var fix = (x, d) => {
    const r = x.toFixed(d);
    return /^-0(\.0*)?$/.test(r) ? r.slice(1) : r;
  };
  var fmtT = (t) => t == null ? "—" : fix(t, 1) + " °C";
  var fmtW = (w) => fmtNum(w) + " W";
  var fmtG = (m) => {
    const g = m * 1e3, a = Math.abs(g);
    return (a >= 100 ? g.toFixed(0) : a >= 10 ? g.toFixed(1) : a >= 5e-4 ? g.toFixed(a >= 1 ? 2 : 3) : "0") + " g/s";
  };
  function timerText(e, ctx, fmt) {
    if (!(e.target > 0) || e.pStart == null) return "";
    return "→ " + fmt(e.target) + ": " + (e.tHit != null ? fmtTime(e.tHit) : "… " + fmtTime(ctx.t - ctx.tEvent));
  }

  // src/core/gas-flow.ts
  var GASES = {
    air: { name: "Air", M: 29, mol: 1, lam: 1, ion: 1, g: 1.4 },
    N2: { name: "Nitrogen N₂", M: 28, mol: 1.018, lam: 1.03, ion: 1, g: 1.4 },
    O2: { name: "Oxygen O₂", M: 32, mol: 0.947, lam: 0.91, ion: 1, g: 1.4 },
    Ar: { name: "Argon Ar", M: 40, mol: 0.85, lam: 0.82, ion: 0.83, g: 1.67 },
    He: { name: "Helium He", M: 4, mol: 2.64, lam: 0.92, ion: 6.9, g: 1.67 },
    H2: { name: "Hydrogen H₂", M: 2, mol: 3.77, lam: 2.07, ion: 2.4, g: 1.41 },
    H2O: { name: "Water vapor H₂O", M: 18, mol: 1.263, lam: 1.73, ion: 1, g: 1.33 },
    CO2: { name: "Carbon dioxide CO₂", M: 44, mol: 0.808, lam: 1.26, ion: 0.69, g: 1.3 }
  };
  function knudsenC(d, l, pm, gas) {
    const dp = d * pm;
    const lam = 135 * d ** 4 / l * pm * gas.lam;
    const mol = 12.1 * d ** 3 / l * (1 + 192 * dp) / (1 + 237 * dp) * gas.mol;
    return lam + mol;
  }
  var gFU = (dl) => 1 + (0.4733 + 0.6005 / Math.sqrt(dl)) / (1 + 4.559 / dl + 3.094 / (dl * dl));
  function rarefaction(d, p, gas) {
    const mu = gas.mu || 182e-7 / (gas.lam || 1), v0 = Math.sqrt(2 * 8.314 * (gas.T || 293.15) / (gas.M / 1e3));
    return d / 200 * (p * 100) / (mu * v0);
  }
  function orificeC(A, d, p1, p2, gas, opt) {
    const hi = Math.max(p1, p2), lo = Math.min(p1, p2);
    const pm = (p1 + p2) / 2;
    const cMol = 11.6 * A * gas.mol;
    const del = hi > 0 ? Math.min(lo / hi, 0.999) : 0.999;
    let cVis;
    if (del <= 0.528) cVis = 20 * A / (1 - del);
    else {
      cVis = 76.6 * del ** 0.712 * Math.sqrt(1 - del ** 0.288) * A / (1 - del);
    }
    cVis = Math.min(cVis, 200 * A) * (gas.lamO || gas.lam) * (opt && opt.cd > 0 ? opt.cd : 1);
    let w;
    if (opt && opt.fu) {
      const dl = Math.max(rarefaction(d, hi, gas), 1e-6);
      w = dl > 11 ? 1 : clamp((gFU(dl) - 1) / 0.4733, 0, 1);
    } else w = d * pm / (d * pm + 0.08);
    return (1 - w) * cMol + w * cVis;
  }
  function tubeC(d, l, p1, p2, gas, bend) {
    const leff = Math.max(l + 1.33 * (bend || 0) / 180 * d, 1e-3);
    const pm = (p1 + p2) / 2;
    const ck = knudsenC(d, leff, pm, gas);
    const co = orificeC(Math.PI * d * d / 4, d, p1, p2, gas);
    return 1 / (1 / ck + 1 / co);
  }
  function flowRegime(d, pm) {
    const dp = d * pm;
    if (dp < 0.01) return "molecular";
    if (dp > 0.6) return "viscous (laminar)";
    return "Knudsen (transition)";
  }
  function colebrook(Re, eD) {
    const X1 = eD * Re * 0.12396818633541755, X2 = Math.log(Re) - 0.7793974884556819;
    let F = X2 - 0.2, X1F = X1 + F, X1F1 = 1 + X1F;
    let E = (Math.log(X1F) - 0.2) / X1F1;
    F -= (X1F1 + 0.5 * E) * E * X1F / (X1F1 + E * (1 + E / 3));
    X1F = X1 + F;
    X1F1 = 1 + X1F;
    E = (Math.log(X1F) + F - X2) / X1F1;
    F -= (X1F1 + 0.5 * E) * E * X1F / (X1F1 + E * (1 + E / 3));
    return 1.3254745276195996 / (F * F);
  }
  var RE_LAM = 2e3;
  var RE_TURB = 2300;
  function fricF(Re, eD) {
    if (!(Re > 0)) return 0;
    if (Re <= RE_LAM) return 64 / Re;
    if (Re >= RE_TURB) return colebrook(Re, eD || 0);
    const w = (Re - RE_LAM) / (RE_TURB - RE_LAM);
    return (1 - w) * 64 / RE_LAM + w * colebrook(RE_TURB, eD || 0);
  }
  var regimeOf = (Re) => Re < RE_TURB ? "laminar" : Re < 4e3 ? "transitional" : "turbulent";
  var T0 = 293.15;
  var MU_AIR = 182e-7;
  var gasProps = (gas) => ({ mu: gas.mu || MU_AIR / gas.lam, RT: 8314.46 / gas.M * (gas.T || T0), g: gas.g || 1.4 });
  function massFlux(X, D, L2, K, mu, RT, eps) {
    if (!(X > 0)) return 0;
    const LD = L2 / D, eD = (eps || 0) / D;
    const h = (G2) => RT * G2 * G2 * (fricF(G2 * D / mu, eD) * LD + K) - X;
    let hi = Infinity;
    if (LD > 0) hi = X * D / (64 * mu * RT * LD);
    if (K > 0) hi = Math.min(hi, Math.sqrt(X / (RT * K)));
    if (!isFinite(hi)) return 0;
    let lo = 0, G = hi;
    for (let i = 0; i < 60; i++) {
      const hG = h(G);
      if (hG > 0) hi = G;
      else lo = G;
      const dG = G * 1e-7, d = (h(G + dG) - hG) / dG;
      let Gn = G - hG / d;
      if (!(Gn > lo && Gn < hi)) Gn = (lo + hi) / 2;
      if (Math.abs(Gn - G) <= 1e-10 * G) return Gn;
      G = Gn;
    }
    return G;
  }
  function chokedExit(P1, P2, D, L2, K, mu, sq, eps) {
    const LD = L2 / D, eD = eps / D, X = P1 * P1;
    const h = (p2) => p2 * p2 * (1 + fricF(p2 * sq * D / mu, eD) * LD + K + 2 * Math.log(P1 / p2)) - X;
    if (P2 >= P1 || P2 > 0 && h(P2) >= 0) return P2;
    let lo = Math.max(P2, 0), hi = P1, p = P1 / Math.sqrt(1 + K + 0.02 * LD);
    if (!(p > lo)) p = (lo + hi) / 2;
    for (let i = 0; i < 60; i++) {
      const hp = h(p);
      if (hp > 0) hi = p;
      else lo = p;
      const dp = p * 1e-7, d = (h(p + dp) - hp) / dp;
      let n = p - hp / d;
      if (!(n > lo && n < hi)) n = (lo + hi) / 2;
      if (Math.abs(n - p) <= 1e-11 * p) return n;
      p = n;
    }
    return p;
  }
  function gasTubeFwd(dcm, lcm, K, p1, p2, gas, bend, epsMm) {
    const { mu, RT, g } = gasProps(gas);
    const D = dcm / 100, L2 = lcm / 100, A = Math.PI * D * D / 4, eps = (epsMm || 0) / 1e3;
    const P1 = p1 * 100, P2 = p2 * 100;
    const sq = 1 / Math.sqrt(RT), Pc = chokedExit(P1, P2, D, L2, K, mu, sq, eps);
    let choked = Pc > P2, G = choked ? Pc * sq : massFlux(P1 * P1 - P2 * P2, D, L2, K + 2 * Math.log(P1 / P2), mu, RT, eps);
    const Gin = P1 * Math.sqrt(g / RT) * (2 / (g + 1)) ** ((g + 1) / (2 * (g - 1)));
    if (G > Gin) {
      G = Gin;
      choked = true;
    }
    const Qv = G * A * RT * 10;
    const leff = Math.max(lcm + 1.33 * (bend || 0) / 180 * dcm, 1e-4);
    const dp = dcm * (p1 + p2) / 2, r = dcm / 2;
    const tp = 1 / (1 + 3 * leff / (8 * r) * (1 + 1 / (3 * (1 + leff / (7 * r)))));
    const cM = 11.6 * Math.PI * dcm * dcm / 4 * tp * gas.mol * (1 + 192 * dp) / (1 + 237 * dp);
    const Qm = (p1 - p2) * cM / (1 + (dp / 2) ** 2);
    const Re = G * D / mu;
    const regime = dp < 0.01 ? "molecular" : dp < 0.6 ? "Knudsen (transition)" : choked ? "choked" : regimeOf(Re);
    return { Q: Qv + Qm, G, Re, choked, regime, v: G / ((p1 + p2) / 2 * 100 / RT), vExit: G * RT / (choked ? G / sq : P2) };
  }
  function gasTube(dcm, lcm, K, pa, pb, gas, bend, eps) {
    if (pa >= pb) return gasTubeFwd(dcm, lcm, K, pa, pb, gas, bend, eps);
    const r = gasTubeFwd(dcm, lcm, K, pb, pa, gas, bend, eps);
    r.Q = -r.Q;
    return r;
  }
  function isoQ(C, b, p1, p2, gas) {
    const r = p2 / p1, r0 = 0.999;
    let phi;
    if (r <= b) phi = 1;
    else {
      const x = (Math.min(r, r0) - b) / (1 - b);
      phi = Math.sqrt(Math.max(0, 1 - x * x));
      if (r > r0) phi *= (1 - r) / (1 - r0);
    }
    return C * p1 * phi * gas.mol;
  }
  function kvQ(Kv, p1, p2, gas) {
    const b1 = p1 / 1e3, b2 = p2 / 1e3, rhoN = 1.293 * gas.M / 29, T = gas.T || T0;
    let QN;
    if (b2 <= b1 / 2) QN = 257 * Kv * b1 / Math.sqrt(rhoN * T);
    else {
      const dp = b1 - b2, d0 = 1e-4 * b1;
      QN = 514 * Kv * Math.sqrt(Math.max(dp, d0) * b2 / (rhoN * T));
      if (dp < d0) QN *= dp / d0;
    }
    return QN * 1013 * (T / 273.15) / 3.6;
  }
  var slm = (Q, ctx) => Math.abs(slmOf(Q, ctx));
  var slmOf = (Q, ctx) => Q * 60 / 1013 * T0 / (ctx && ctx.gas && ctx.gas.T || T0);
  var METER_C = 1e7;

  // src/core/curves.ts
  var u = (f, name = "") => ({ f, name });
  var CURVES = {
    speed: {
      xName: "Inlet pressure",
      yName: "Pumping speed",
      pair: "p:S",
      def: ["mbar", "l/s"],
      x: { mbar: u(1), hPa: u(1), Pa: u(0.01), Torr: u(1.333224) },
      y: { "l/s": u(1), "m³/h": u(1 / 3.6), "l/min": u(1 / 60), cfm: u(0.4719474) }
    },
    // m: head of water with 1000 kg/m³, see lpump
    flow: {
      xName: "Pressure",
      yName: "Flow",
      pair: "p:Q",
      def: ["bar", "l/min"],
      x: { bar: u(1), kPa: u(0.01), MPa: u(10), psi: u(0.06894757), m: u(0.0981, "m (head)") },
      y: { "l/min": u(1), "l/s": u(60), "m³/h": u(1e3 / 60), gpm: u(3.785412, "gpm (US)") }
    }
  };
  function readCurve(str, kind) {
    const K = CURVES[kind], s = String(str || "").trim();
    if (!s) return null;
    const items = s.split(/[;\n]/.test(s) ? /[;\n]/ : /,/).map((x) => x.trim()).filter(Boolean);
    let [xu, yu] = K.def;
    const head = /^([^\d.:\s][^:]*):(.+)$/.exec(items[0]);
    if (head && Object.hasOwn(K.x, head[1].trim()) && Object.hasOwn(K.y, head[2].trim())) {
      xu = head[1].trim();
      yu = head[2].trim();
      items.shift();
    }
    const liq = kind === "flow";
    const pts = items.map((x) => {
      const m = /^([\d.]+(?:e[-+]?\d+)?)\s*:\s*([\d.]+(?:e[-+]?\d+)?)$/i.exec(x.replace(/,/g, "."));
      if (!m) throw new Error(`“${x}” is not a pair ${K.pair}`);
      const p = +m[1], q = +m[2];
      if (!(liq ? p >= 0 : p > 0) || !(q >= 0)) throw new Error(liq ? `“${x}”: pressure and flow must not be negative` : `“${x}”: p must be > 0 and S ≥ 0`);
      return [p, q];
    }).sort((a, b) => a[0] - b[0]);
    if (pts.length < 2) throw new Error(`Enter at least two points ${K.pair}`);
    if (liq) {
      const i = pts.findIndex((p, k) => k > 0 && p[0] === pts[k - 1][0]);
      if (i > 0) throw new Error(`Two points at the pressure ${pts[i][0]}`);
      if (!pts.some((p) => p[1] > 0)) throw new Error("The flow must be above 0 at one point");
    }
    return { xu, yu, pts };
  }
  function parseCurve(str, kind = "speed") {
    const c = readCurve(str, kind);
    if (!c) return null;
    const fx = CURVES[kind].x[c.xu].f, fy = CURVES[kind].y[c.yu].f;
    return c.pts.map(([p, q]) => [p * fx, q * fy]);
  }
  function curveText(xu, yu, pts) {
    return [`${xu}:${yu}`, ...pts.map(([p, q]) => `${p}:${q}`)].join("; ");
  }
  var cached = (e, kind) => {
    if (e._cvKey !== e.curve) {
      e._cvKey = e.curve;
      e._fc = null;
      try {
        e._cv = parseCurve(e.curve, kind);
      } catch (_) {
        e._cv = null;
      }
    }
    return e._cv;
  };
  function curveS(e, p) {
    const c = cached(e, "speed");
    if (!c) return e.S;
    if (p <= c[0][0]) return c[0][1];
    if (p >= c[c.length - 1][0]) return c[c.length - 1][1];
    let i = 1;
    while (c[i][0] < p) i++;
    const [p0, s0] = c[i - 1], [p1, s1] = c[i], f = Math.log(p / p0) / Math.log(p1 / p0);
    return s0 + f * (s1 - s0);
  }
  function flowCurve(e) {
    const c = cached(e, "flow");
    if (!c) return null;
    if (e._fc) return e._fc;
    const n = c.length, h = [], d = [], m = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) {
      h.push(c[i + 1][0] - c[i][0]);
      d.push((c[i + 1][1] - c[i][1]) / h[i]);
    }
    for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) {
      const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1];
      m[i] = (a + b) / (a / d[i - 1] + b / d[i]);
    }
    const edge = (h0, h1, d0, d1) => {
      const s = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
      return s * d0 <= 0 ? 0 : d0 * d1 <= 0 && Math.abs(s) > 3 * Math.abs(d0) ? 3 * d0 : s;
    };
    m[0] = n > 2 ? edge(h[0], h[1], d[0], d[1]) : d[0];
    m[n - 1] = n > 2 ? edge(h[n - 2], h[n - 3], d[n - 2], d[n - 3]) : d[0];
    const [x0, q0] = c[0], last = c[n - 1], [xn, qn] = last;
    const end = qn > 0 ? xn + Math.min(m[n - 1] < 0 ? -qn / m[n - 1] : Infinity, xn) : xn;
    const q = (x) => {
      if (x <= x0) return q0;
      if (x >= end) return 0;
      if (x >= xn) return qn * (end - x) / (end - xn);
      let i = 0;
      while (c[i + 1][0] < x) i++;
      const t = (x - c[i][0]) / h[i], s = 1 - t;
      return s * s * ((1 + 2 * t) * c[i][1] + t * h[i] * m[i]) + t * t * ((1 + 2 * s) * c[i + 1][1] - s * h[i] * m[i + 1]);
    };
    return e._fc = { q, end, max: Math.max(...c.map((p) => p[1])), last };
  }

  // src/core/elements.ts
  var MATERIALS = {
    ss: { name: "Stainless steel", q1h: 9e-8, a: 0.9 },
    al: { name: "Aluminium", q1h: 6e-9, a: 1 },
    cu: { name: "Copper", q1h: 2e-8, a: 0.9 },
    ag: { name: "Silver", q1h: 11e-9, a: 1 },
    fkm: { name: "FKM (Viton)", q1h: 4e-7, a: 0.5 },
    nbr: { name: "NBR (Perbunan)", q1h: 3e-6, a: 0.5 },
    acryl: { name: "Acrylic glass", q1h: 12e-7, a: 0.5 },
    baked: { name: "Stainless, baked", q1h: 1e-12, a: 0 },
    none: { name: "None (ideal)", q1h: 0, a: 0 }
  };
  var P = (k, label, unit2, def2, extra) => Object.assign({ k, label, unit: unit2, def: def2 }, extra || {});
  var gasF = (ctx, map) => map[ctx.gasKey] != null ? map[ctx.gasKey] : 1;
  var TYPES = {};
  TYPES.wire = {
    name: "Ideal connection",
    n: 2,
    key: "w",
    params: [],
    desc: "Zero-resistance connection; both ends are the same node."
  };
  function parseBends(str) {
    const s = String(str || "").trim();
    if (!s) return [];
    const out = [];
    for (const x of s.split(";")) {
      const m = /^(\d{1,3})x(\d+(?:\.\d+)?)R(\d+(?:\.\d+)?(?:e[-+]?\d+)?)$/.exec(x.trim());
      const b = m && { n: +m[1], a: +m[2], r: +m[3] };
      if (!b || b.n < 1 || !(b.a > 0 && b.a <= 180) || !(b.r > 0 && b.r <= 1e6)) return null;
      out.push(b);
    }
    return out;
  }
  function bendK(a, rd, f) {
    const al = a * Math.PI / 180, s = Math.sin(al / 2);
    return (0.1 + 2.4 * f) * s + 6.6 * f * (Math.sqrt(s) + s) / Math.max(rd, 0.5) ** (4 * al / Math.PI);
  }
  function bendsOf(e) {
    const key = [e.bends, e.dmm, e.rough].join("|");
    if (e._b && e._bKey === key) return e._b;
    const sum2 = { a: 0, K: 0, l: 0 }, list = parseBends(e.bends) || [];
    const f = list.length ? colebrook(1e5, (e.rough == null ? 15e-4 : e.rough) / e.dmm) : 0;
    for (const b of list) {
      sum2.a += b.n * b.a;
      sum2.K += b.n * bendK(b.a, b.r / e.dmm, f);
      sum2.l += b.n * b.a * Math.PI / 180 * b.r / 1e3;
    }
    e._bKey = key;
    return e._b = sum2;
  }
  var pipe = {
    name: "Pipe / hose",
    n: 2,
    key: "p",
    params: [
      P("dmm", "Inner diameter", "mm", 40),
      P("lm", "Length (centre line, with bends)", "m", 1),
      P("dz", "Height of the end above the start", "m", void 0, { type: "optnum", hint: "The start (p₁) is where the line was drawn from. Negative if the pipe leads down. Empty: level." }),
      P("bends", "Bends", "", void 0, { type: "bends" }),
      P("K", "Extra loss coefficient K", "", 0),
      P("ends", "Include entry + exit loss (0.5 + 1)", "", true, { type: "bool" }),
      P("bend", "Additional bend angle, high vacuum only", "°", 0, { hint: "From before pipes had a list of bends. Set it to 0 once the bends are in the list; a K entered for them as well." }),
      P("rough", "Wall roughness", "mm", 15e-4)
    ],
    desc: "Round tube from 10⁻⁶ mbar to several bar. Molecular/transition: Clausing transmission probability with the Knudsen factor of eq. 1.26. Viscous: compressible isothermal flow p₁² − p₂² = G²RT(f·L/D + K + 2 ln p₁/p₂) with Colebrook friction (roughness) and choking. Roughness: PE/PA/PTFE/PU hose ≈ 0.0015 mm, drawn stainless tube ≈ 0.0015–0.015 mm, corrugated bellows hose: add K ≈ 0.5–1 per metre (or more). Bends: loss coefficient from radius, bore and angle (Rennels & Hudson 2012) in viscous flow and for liquids, 1.33·d per 180° of additional length in molecular flow (1.32).",
    Kt(e) {
      return (e.K || 0) + (e.ends ? 1.5 : 0) + bendsOf(e).K;
    },
    migrate(e) {
      if (e.d != null && e.dmm == null) {
        e.dmm = e.d * 10;
        if (e.l != null) e.lm = e.l / 100;
        delete e.d;
        delete e.l;
      }
    },
    calc(e, pa, pb, ctx) {
      return gasTube(e.dmm / 10, e.lm * 100, this.Kt(e), pa, pb, ctx.gas, (e.bend || 0) + bendsOf(e).a, e.rough == null ? 15e-4 : e.rough);
    },
    flow(e, pa, pb, ctx) {
      return this.calc(e, pa, pb, ctx).Q;
    },
    volume(e) {
      const v = Math.PI * e.dmm * e.dmm / 4 * e.lm / 1e3;
      return [v / 2, v / 2];
    },
    label(e, liq) {
      return `⌀${fmtNum(e.dmm)} mm × ${fmtNum(e.lm)} m` + (liq && e.dz ? `, ${e.dz > 0 ? "↑" : "↓"} ${fmtNum(Math.abs(e.dz))} m` : "");
    },
    info(e, pa, pb, Q, ctx) {
      return tubeInfo(this.calc(e, pa, pb, ctx), pa, pb, ctx);
    }
  };
  TYPES.pipe = pipe;
  function tubeInfo(r, pa, pb, ctx) {
    const dp = Math.abs(pa - pb);
    return [
      ["Regime", r.regime],
      ["Conductance Q/Δp", fmtC(dp > 0 ? Math.abs(r.Q) / dp : 0)],
      ["Gas velocity", fmtNum(Math.abs(r.v) < 1e-6 ? 0 : r.v) + " m/s"],
      ["Reynolds", fmtNum(r.Re)],
      ["Flow", fmtNum(slm(r.Q, ctx)) + " sl/min"]
    ];
  }
  var valve = {
    name: "Valve",
    n: 2,
    key: "v",
    toggle: "open",
    params: [
      P("dmm", "Nominal bore", "mm", 40),
      P("lmm", "Body length", "mm", 80),
      P("K", "Loss coefficient K (open)", "", 0.5),
      P("angle", "Angle valve (+90° elbow, K + 1.5)", "", false, { type: "bool" }),
      P("open", "Open", "", true, { type: "bool" })
    ],
    desc: "Gate/angle valve. Open: a short tube of its bore with loss coefficient K, valid in all flow regimes. Click to open/close. For a valve with a datasheet value choose C and b, Kv or Cv under “Flow data”.",
    migrate(e) {
      if (e.d != null && e.dmm == null) {
        e.dmm = e.d * 10;
        if (e.l != null) e.lmm = e.l * 10;
        delete e.d;
        delete e.l;
      }
    },
    calc(e, pa, pb, ctx) {
      return gasTube(e.dmm / 10, e.lmm / 10, e.K + (e.angle ? 1.5 : 0), pa, pb, ctx.gas, e.angle ? 90 : 0);
    },
    flow(e, pa, pb, ctx) {
      return e.open ? this.calc(e, pa, pb, ctx).Q : 0;
    },
    volume(e) {
      const v = Math.PI * e.dmm * e.dmm / 4 * e.lmm / 1e6;
      return [v / 2, v / 2];
    },
    label(e) {
      return (e.open ? "open" : "closed") + ` DN${Math.round(e.dmm)}`;
    },
    info(e, pa, pb, Q, ctx) {
      return [["State", e.open ? "open" : "closed"]].concat(e.open ? tubeInfo(this.calc(e, pa, pb, ctx), pa, pb, ctx) : []);
    }
  };
  TYPES.valve = valve;
  var SPECS = {
    iso: { name: "ISO 6358: C, b", desc: "Sonic conductance C and critical pressure ratio b from the datasheet (most accurate for gases)." },
    kv: { name: "Kv (m³/h)", desc: "Flow coefficient Kv from the datasheet (VDI/VDE 2173 gas formulas)." },
    cv: { name: "Cv (US gal/min)", desc: "Flow coefficient Cv from the datasheet (converted to Kv = 0.865·Cv)." },
    dp: { name: "Pressure drop at a flow", desc: "One point from the datasheet, as usual for filters, coolers, dryers and silencers: this pressure drop at this flow (air, standard litres). Other flows follow with the square root of the pressure drop." },
    K: { name: "Loss coefficient K", desc: "Pressure loss K·ρv²/2 at the bore d, from a handbook. Typical K: 90° elbow 0.9, tee branch 1.8, sharp entry 0.5, exit 1." },
    dia: { name: "Smallest diameter (no datasheet)", desc: "No flow data available: enter the narrowest diameter of the flow path (from a drawing, the CAD model or measured). The flow is estimated from that area, the inlet edge and the shape below. Expect about ±10–15 % (worse below 1 mm, where bore tolerances matter); prefer C, b from a datasheet when one exists." }
  };
  var INLETS = {
    round: { name: "Rounded / smooth (Cd 1.0)", cd: 1, desc: "The flow reaches the narrowest point without a sharp edge, e.g. push-in fittings and couplings where the tube bore is the narrowest point, nozzles, chamfered bores. Flow = ideal nozzle of that diameter." },
    sharp: { name: "Sharp-edged bore (Cd 0.85)", cd: 0.85, desc: "The narrowest point is a drilled hole or orifice with a sharp inlet edge, e.g. a restrictor, the seat bore of a valve, a jet. The jet contracts behind the edge, so about 15 % less flow than an ideal nozzle (measured 0.84–0.86)." }
  };
  var SHAPES = {
    straight: { name: "Straight through", f: 1, desc: "Inlet and outlet in line (straight fitting, coupling, in-line valve)." },
    elbow: { name: "90° elbow (× 0.85)", f: 0.85, desc: "The flow turns 90° inside the part (elbow fitting, angled port). Costs about 15 %: SMC KQ2 catalogue, elbow vs. straight of the same size: −13 % (6 mm), −17 % (8 mm), −15 % (10 mm). Two elbows in series: model them as two parts." }
  };
  var diaCd = (e) => (INLETS[e.inlet] || INLETS.round).cd * (SHAPES[e.shape] || SHAPES.straight).f;
  var opening = (e) => e.sw === false || e.pos == null ? 1 : clamp(e.pos, 0, 100) / 100;
  var dpKv = (e) => {
    const p1 = e.pdp || 7013;
    return (e.qdp || 0) * 1013 / 60 / kvQ(1, p1, Math.max(p1 - (e.dpn || 0), 0), GASES.air);
  };
  var cvalve = {
    name: "Valve / fitting",
    n: 2,
    key: "x",
    toggle: "open",
    params: [
      P("spec", "Flow data", "", "iso", { type: "enum", opts: SPECS }),
      P("C", "Sonic conductance C", "dm³/(s·bar)", 0.5),
      P("b", "Critical pressure ratio b", "", 0.3),
      P("Kv", "Flow coefficient Kv", "m³/h", 0.1),
      P("Cv", "Flow coefficient Cv", "US gpm", 0.12),
      P("K", "Loss coefficient K", "", 0.9),
      P("d", "Bore d (for K)", "mm", 8),
      P("deq", "Smallest diameter", "mm", 2, { hint: "Narrowest diameter anywhere in the flow path, in mm." }),
      P("dpn", "Pressure drop from the datasheet", "mbar", void 0, { type: "optnum", need: true, hint: "Other units can be typed, e.g. “0.2 bar” or “50 Pa”." }),
      P("qdp", "at this flow", "l/min", void 0, { type: "optnum", need: true }),
      P("pdp", "and this inlet pressure", "mbar", void 0, { type: "optnum", need: true, press: true }),
      P("inlet", "Edge at the smallest diameter", "", "round", { type: "enum", opts: INLETS }),
      P("shape", "Flow path", "", "straight", { type: "enum", opts: SHAPES }),
      P("pos", "Opening (linear characteristic)", "%", 100),
      P("open", "Open", "", true, { type: "bool" }),
      P("sw", "Can be switched (valve)", "", true, { type: "bool" })
    ],
    desc: "Valve, push-in fitting, quick coupling, filter… entered with its datasheet flow value, for gases and liquids. Liquid: Δp = ρ/1000·(Q/Kv)² (Q in m³/h, Δp in bar); if only C, b is known, the Kv for liquid is estimated from it. Gas: ISO 6358: q = C·p₁·√(1−((p₂/p₁−b)/(1−b))²), choked below b. Kv/Cv: VDI/VDE 2173 gas formulas. Without a datasheet: the smallest diameter of the flow path, estimated as a nozzle of that area × Cd (rounded 1.0, sharp-edged 0.85) × shape (straight 1.0, 90° elbow 0.85), choked below p₂/p₁ ≈ 0.53 (C ≈ 0.2·Cd·shape·A[mm²] dm³/(s·bar), b ≈ 0.5). At low pressure it acts as an aperture of the equivalent area (11.6·A l/s).",
    viscous(e, p1, p2, gas) {
      switch (e.spec) {
        case "dp":
          return kvQ(dpKv(e), p1, p2, gas);
        case "kv":
          return kvQ(e.Kv, p1, p2, gas);
        case "cv":
          return kvQ(0.865 * e.Cv, p1, p2, gas);
        case "K":
          return gasTubeFwd(e.d / 10, e.d / 10, e.K, p1, p2, gas, 0, 0).Q;
        case "dia": {
          const d = e.deq / 10;
          return orificeC(Math.PI * d * d / 4, d, p1, p2, gas, { fu: true, cd: diaCd(e) }) * (p1 - p2);
        }
        default:
          return isoQ(e.C, clamp(e.b, 0, 0.95), p1, p2, gas);
      }
    },
    Aeq(e) {
      return this.viscous(e, 1e3, 0, GASES.air) / (20 * 1e3);
    },
    // cm², from choked flow
    fwd(e, p1, p2, gas) {
      if (e.spec === "K") return this.viscous(e, p1, p2, gas);
      const A = this.Aeq(e), d = Math.sqrt(4 * A / Math.PI), pm = (p1 + p2) / 2;
      const w = d * pm / (d * pm + 0.08);
      return (1 - w) * 11.6 * A * gas.mol * (p1 - p2) + w * this.viscous(e, p1, p2, gas);
    },
    flow(e, pa, pb, ctx) {
      if (!e.open) return 0;
      const f = opening(e);
      return pa >= pb ? f * this.fwd(e, pa, pb, ctx.gas) : -f * this.fwd(e, pb, pa, ctx.gas);
    },
    label(e, liq) {
      const v = e.spec === "dp" ? `${liq ? fmtBar((e.dpn || 0) / 1e3) : fmtGasDp(e.dpn || 0)} at ${!liq && pressUnit() === "Pa(g)" ? fmtNum((e.qdp || 0) * 0.06) + " m³/h" : fmtNum(e.qdp || 0) + " l/min"}` : e.spec === "kv" ? `Kv ${fmtNum(e.Kv)}` : e.spec === "K" ? `K ${fmtNum(e.K)} ⌀${fmtNum(e.d)}` : e.spec === "cv" ? `Cv ${fmtNum(e.Cv)}` : e.spec === "dia" ? `⌀${fmtNum(e.deq)} mm${e.inlet === "sharp" ? " sharp" : ""}${e.shape === "elbow" ? " 90°" : ""}` : `C ${fmtNum(e.C)} b ${fmtNum(e.b)}`;
      return (!e.open ? "closed · " : opening(e) < 1 ? fmtNum(e.pos) + " % · " : "") + v;
    },
    info(e, pa, pb, Q, ctx) {
      const hi = Math.max(pa, pb), lo = Math.min(pa, pb), A = this.Aeq(e);
      const est = e.spec === "dia" ? [["Estimated C", `${fmtNum(0.1992 * Math.PI * e.deq * e.deq / 4 * diaCd(e))} dm³/(s·bar)`], ["Cd × shape", `${fmtNum((INLETS[e.inlet] || INLETS.round).cd)} × ${fmtNum((SHAPES[e.shape] || SHAPES.straight).f)}`]] : [];
      return [["State", e.open ? "open" : "closed"], ["Equivalent ⌀", fmtNum(Math.sqrt(4 * A / Math.PI) * 10) + " mm"]].concat(est, [
        ["p₂/p₁", fmtNum(hi > 0 ? lo / hi : 1) + (e.spec === "iso" && hi > 0 && lo / hi <= e.b ? " (choked)" : "")],
        ["Flow", fmtNum(slm(Q, ctx)) + " sl/min"]
      ]);
    }
  };
  TYPES.cvalve = cvalve;
  var share = (e, pa, pb) => e.back && pb > pa ? 1 : clamp(e.open, 0, 100) / 100;
  var needle = {
    name: "Needle valve",
    n: 2,
    key: "n",
    params: [
      P("amax", "Max. orifice area", "mm²", 1),
      P("open", "Opening", "%", 10),
      P("back", "Free flow backwards (speed controller)", "", false, { type: "bool", hint: "With a check valve beside the needle: throttles in drawing direction only, fully open the other way." })
    ],
    desc: "Dosing or variable leak valve: an orifice of adjustable area. Viscous flow chokes at p₂/p₁ < 0.528 (1.29).",
    C(e, pa, pb, ctx) {
      const A = Math.max(e.amax, 0) * share(e, pa, pb) / 100;
      return A > 0 ? orificeC(A, Math.sqrt(4 * A / Math.PI), pa, pb, ctx.gas, { fu: true }) : 0;
    },
    flow(e, pa, pb, ctx) {
      return this.C(e, pa, pb, ctx) * (pa - pb);
    },
    label(e) {
      return `${fmtNum(e.open)} %`;
    },
    info(e, pa, pb, Q, ctx) {
      return [["Conductance", fmtC(this.C(e, pa, pb, ctx))]];
    }
  };
  TYPES.needle = needle;
  var orifice = {
    name: "Orifice / aperture",
    n: 2,
    key: "o",
    params: [P("dia", "Aperture diameter", "mm", 2), P("cd", "Discharge coefficient (viscous flow)", "", 0.86)],
    desc: "Thin aperture. Molecular: C = 11.6·A l/s (1.30). Viscous: Prandtl formulas (1.29), choked below p₂/p₁ = 0.528, times the discharge coefficient (sharp-edged thin plate ≈ 0.86, rounded inlet / nozzle ≈ 0.97). The transition between them follows the measured orifice flow of Fujimoto & Usami.",
    C(e, pa, pb, ctx) {
      const d = e.dia / 10;
      return orificeC(Math.PI * d * d / 4, d, pa, pb, ctx.gas, { cd: e.cd > 0 ? e.cd : 0.86, fu: true });
    },
    flow(e, pa, pb, ctx) {
      return this.C(e, pa, pb, ctx) * (pa - pb);
    },
    label(e) {
      return `⌀${fmtNum(e.dia)} mm`;
    },
    info(e, pa, pb, Q, ctx) {
      const hi = Math.max(pa, pb), lo = Math.min(pa, pb);
      return [
        ["Conductance", fmtC(this.C(e, pa, pb, ctx))],
        ["p₂/p₁", fmtNum(hi > 0 ? lo / hi : 1)],
        ["Regime", flowRegime(e.dia / 10, (pa + pb) / 2).replace(" (laminar)", "") + (hi > 0 && lo / hi < 0.528 && e.dia / 10 * hi > 0.6 ? ", choked" : "")]
      ];
    }
  };
  TYPES.orifice = orifice;
  function pumpQ(S2, K, Coff, pin, pout) {
    return S2 * (pin - pout / K) + Coff * (pin - pout);
  }
  TYPES.rotary = {
    only: "gas",
    name: "Backing pump",
    n: 2,
    key: "r",
    toggle: "on",
    pump: true,
    params: [
      P("S", "Pumping speed", "l/s", 10),
      P("curve", "Speed curve from datasheet (optional)", "", "", { type: "curve", curve: "speed" }),
      P("pult", "Ultimate pressure", "mbar", 2e-3),
      P("on", "Running", "", true, { type: "bool" })
    ],
    desc: "Backing pump (rotary vane, scroll, screw, diaphragm). Q = S·(p_in − p_out/K₀) with K₀ = 1013 mbar/p_ult, so the speed falls off near the ultimate pressure. With a speed curve (points from the datasheet) S follows the curve instead of the constant value – dry pumps reach their nominal speed only between about 1 and 10 mbar. Inlet → outlet in drawing direction.",
    flow(e, pin, pout) {
      const push = clamp((2.5 * PATM - pout) / PATM, 0, 1);
      return e.on ? push * pumpQ(e.curve ? curveS(e, pin) : e.S, PATM / e.pult, 1e-10, pin, pout) + (push < 1 ? 1e-9 * (pin - pout) : 0) : 1e-9 * (pin - pout);
    },
    label(e) {
      curveS(e, 1);
      return e._cv ? `S(p) ≤ ${fmtNum(Math.max(...e._cv.map((x) => x[1])))} l/s` : `${fmtNum(e.S)} l/s`;
    },
    info(e, pin, pout, Q) {
      return [
        ["State", e.on ? "running" : "off"],
        [e.curve ? "S from curve at p inlet" : "S nominal", e.curve ? `${fmtNum(curveS(e, pin))} l/s (${fmtNum(curveS(e, pin) * 3.6)} m³/h)` : `${fmtNum(e.S)} l/s (${fmtNum(e.S * 3.6)} m³/h)`],
        ["S effective", fmtC(e.on && pin > 0 ? Q / pin : 0)],
        ["Compression", fmtNum(pin > 0 ? pout / pin : 0)]
      ];
    }
  };
  var roots = {
    only: "gas",
    name: "Roots pump",
    n: 2,
    key: "b",
    toggle: "on",
    pump: true,
    state: { f: 0 },
    params: [
      P("S", "Pumping speed", "l/s", 70),
      P("K0", "Max. compression K₀", "", 40),
      P("pon", "Switch-on pressure", "mbar", 15),
      P("on", "Enabled", "", true, { type: "bool" })
    ],
    desc: "Roots blower. Runs only below its switch-on pressure (pressure switch). Compression K₀ ≈ 40 at low fore-pressure, falling towards 1 at high fore-pressure. Stopped, it leaks through its gaps.",
    K(e, pout) {
      return 1 + (e.K0 - 1) / (1 + (pout / 10) ** 2);
    },
    flow(e, pin, pout) {
      const S2 = e.S * e.f;
      return pumpQ(S2, this.K(e, pout), 0.03 * e.S * (1 - e.f) + 1e-6, pin, pout);
    },
    step(e, dt, pin) {
      const run = e.on && pin < e.pon;
      e.f = clamp(e.f + (run ? dt / 5 : -dt / 10), 0, 1);
    },
    label(e) {
      return `${fmtNum(e.S)} l/s`;
    },
    info(e, pin, pout, Q) {
      return [
        ["State", !e.on ? "disabled" : pin < e.pon ? "running" : `waiting (p_in > ${fmtNum(e.pon)} mbar)`],
        ["Rotor speed", Math.round(e.f * 100) + " %"],
        ["K at p_out", fmtNum(this.K(e, pout))],
        ["Compression", fmtNum(pin > 0 ? pout / pin : 0)]
      ];
    }
  };
  TYPES.roots = roots;
  var turbo = {
    ownWarn: true,
    only: "gas",
    name: "Turbomolecular pump",
    n: 2,
    key: "t",
    toggle: "on",
    pump: true,
    state: { f: 0 },
    params: [
      P("S", "Pumping speed (N₂)", "l/s", 250),
      P("K0", "Compression K₀ (N₂)", "", 1e9),
      P("pcrit", "Max. fore-vacuum pressure", "mbar", 5),
      P("tup", "Run-up time", "s", 120),
      P("dmm", "Inlet flange bore", "mm", 100),
      P("on", "Running", "", true, { type: "bool" })
    ],
    migrate(e) {
      if (e.d != null && e.dmm == null) {
        e.dmm = e.d * 10;
        delete e.d;
      }
    },
    desc: "Molecular pump. Speed falls above ~10⁻² mbar inlet pressure. log K₀ ∝ √M (light gases are compressed far less). Needs a backing pump: above its max. fore-vacuum pressure the rotor decelerates and compression collapses.",
    K(e, pout, ctx) {
      const k0 = 10 ** (Math.log10(e.K0) * Math.sqrt(ctx.gas.M / 28) * e.f);
      return 1 + (k0 - 1) / (1 + (pout / e.pcrit) ** 4);
    },
    Seff(e, pin, ctx) {
      return e.S * e.f * gasF(ctx, { H2: 0.8, He: 0.9 }) / (1 + (pin / 0.02) ** 1.5);
    },
    Coff(e, pin, pout, ctx) {
      return tubeC(e.dmm / 10, 2 * e.dmm / 10, pin, pout, ctx.gas) * 0.3;
    },
    flow(e, pin, pout, ctx) {
      return pumpQ(this.Seff(e, pin, ctx), this.K(e, pout, ctx), this.Coff(e, pin, pout, ctx) * (1 - e.f) ** 2, pin, pout);
    },
    step(e, dt, pin, pout) {
      const max = !e.on || pin > 1 ? 0 : clamp(2 - pout / e.pcrit, 0, 1);
      e.f = e.f <= max ? Math.min(max, e.f + dt / e.tup) : Math.max(max, e.f - dt / (e.on ? 30 : 300));
      e.wait = e.on && max < 1 ? pout > e.pcrit ? "fore-vacuum too high" : "inlet pressure too high" : "";
      setWarn(e, e.wait && e.f > 0.05 && { text: e.wait + " – rotor braking", fix: pout > e.pcrit ? FORELINE : "Rough the chamber further before opening the high-vacuum pump (crossover pressure)." });
    },
    label(e) {
      return `${fmtNum(e.S)} l/s`;
    },
    info(e, pin, pout, Q, ctx) {
      return [
        ["State", e.on ? e.warn ? "⚠ " + e.warn : e.wait ? "waiting: " + e.wait : e.f < 1 ? "accelerating" : "normal operation" : "off"],
        ["Rotor speed", Math.round(e.f * 100) + " %"],
        ["S effective", fmtC(this.Seff(e, pin, ctx))],
        ["K₀ for gas", fmtNum(this.K(e, 0, ctx))],
        ["Compression", fmtNum(pin > 0 ? pout / pin : 0)]
      ];
    }
  };
  TYPES.turbo = turbo;
  var FORELINE = "Use a larger backing pump or a wider / shorter foreline, or wait until the backing pump has pumped down.";
  var diffusion = {
    ownWarn: true,
    only: "gas",
    name: "Diffusion pump",
    n: 2,
    key: "f",
    toggle: "on",
    pump: true,
    state: { f: 0 },
    params: [
      P("S", "Pumping speed", "l/s", 500),
      P("K0", "Compression K₀", "", 1e8),
      P("pcrit", "Critical backing pressure", "mbar", 0.4),
      P("tup", "Heat-up time", "s", 900),
      P("dmm", "Inlet flange bore", "mm", 100),
      P("on", "Heater on", "", true, { type: "bool" })
    ],
    migrate(e) {
      if (e.d != null && e.dmm == null) {
        e.dmm = e.d * 10;
        delete e.d;
      }
    },
    desc: "Vapor-jet pump. Works below ~10⁻³ mbar; the jet breaks down when the backing pressure exceeds the critical fore-pressure. Needs heat-up time.",
    act(e) {
      return clamp((e.f - 0.7) / 0.3, 0, 1);
    },
    K(e, pout) {
      const k = 1 + (e.K0 - 1) * this.act(e);
      return 1 + (k - 1) / (1 + (pout / e.pcrit) ** 8);
    },
    Seff(e, pin) {
      return e.S * this.act(e) / (1 + (pin / 2e-3) ** 2);
    },
    flow(e, pin, pout, ctx) {
      return pumpQ(this.Seff(e, pin), this.K(e, pout), tubeC(e.dmm / 10, 3 * e.dmm / 10, pin, pout, ctx.gas) * 0.2 * (1 - this.act(e)), pin, pout);
    },
    step(e, dt, pin, pout) {
      e.f = clamp(e.f + (e.on ? dt / e.tup : -dt / 900), 0, 1);
      setWarn(e, this.act(e) > 0 && pout > e.pcrit && { text: "backing pressure above critical", fix: FORELINE });
    },
    label(e) {
      return `${fmtNum(e.S)} l/s`;
    },
    info(e, pin, pout) {
      return [
        ["State", e.on ? e.f < 1 ? "heating " + Math.round(e.f * 100) + " %" : e.warn ? "⚠ " + e.warn : "operating" : "cold/off"],
        ["S effective", fmtC(this.Seff(e, pin))],
        ["Compression", fmtNum(pin > 0 ? pout / pin : 0)]
      ];
    }
  };
  TYPES.diffusion = diffusion;
  var cryo = {
    ownWarn: true,
    only: "gas",
    name: "Cryopump",
    n: 1,
    key: "c",
    toggle: "on",
    pump: true,
    state: { f: 0, load: 0 },
    params: [
      P("S", "Pumping speed (N₂)", "l/s", 1500),
      P("cap", "Capacity", "mbar·l", 2e5),
      P("pult", "Ultimate pressure", "mbar", 1e-10),
      P("tup", "Cool-down time", "s", 3600),
      P("on", "Cold head on", "", true, { type: "bool" })
    ],
    desc: "Capture pump: condenses gas, nothing to exhaust. Start below ~10⁻³ mbar (crossover); saturates at its capacity. Helium is hardly pumped.",
    Seff(e, p, ctx) {
      const cold = clamp((e.f - 0.8) / 0.2, 0, 1);
      return e.S * cold * gasF(ctx, { He: 0.02, H2: 1.5 }) * Math.max(0, 1 - e.load / e.cap) / (1 + (p / 0.01) ** 2);
    },
    flow(e, p, ctx) {
      return this.Seff(e, p, ctx) * (p - e.pult);
    },
    step(e, dt, p, _, ctx, Q) {
      e.f = clamp(e.f + (e.on ? dt / e.tup : -dt / 600), 0, 1);
      e.load = Math.max(0, e.load + Q * dt);
      setWarn(e, e.load >= e.cap * 0.99 && { text: "saturated – regenerate", fix: "Regenerate the cryo pump (warm up and pump out the condensed gas)." });
    },
    reset(e) {
      e.load = 0;
    },
    label(e) {
      return `${fmtNum(e.S)} l/s`;
    },
    info(e, p, _, Q, ctx) {
      return [
        ["State", e.on ? e.f < 1 ? "cooling " + Math.round(e.f * 100) + " %" : "cold" : "warm"],
        ["S effective", fmtC(this.Seff(e, p, ctx))],
        ["Load", `${fmtNum(e.load)} / ${fmtNum(e.cap)} mbar·l`]
      ];
    }
  };
  TYPES.cryo = cryo;
  var ion = {
    only: "gas",
    name: "Sputter-ion pump",
    n: 1,
    key: "i",
    toggle: "on",
    pump: true,
    params: [
      P("S", "Pumping speed", "l/s", 100),
      P("pult", "Ultimate pressure", "mbar", 1e-11),
      P("on", "High voltage on", "", true, { type: "bool" })
    ],
    desc: "Getter/ion pump for UHV. Effective only below ~10⁻⁵ mbar; noble gases are pumped poorly, hydrogen well.",
    Seff(e, p, ctx) {
      return e.on ? e.S * gasF(ctx, { He: 0.1, Ar: 0.03, H2: 2 }) / (1 + (p / 1e-5) ** 2) : 0;
    },
    flow(e, p, ctx) {
      return this.Seff(e, p, ctx) * (p - e.pult);
    },
    label(e) {
      return `${fmtNum(e.S)} l/s`;
    },
    info(e, p, _, Q, ctx) {
      return [["State", e.on ? p > 1e-4 ? "start pressure too high" : "pumping" : "off"], ["S effective", fmtC(this.Seff(e, p, ctx))]];
    }
  };
  TYPES.ion = ion;
  var chamber = {
    only: "gas",
    name: "Chamber",
    n: 1,
    key: "k",
    params: [
      P("V", "Volume", "l", 50),
      P("A", "Inner surface", "cm²", 8e3),
      P("mat", "Wall outgassing", "", "none", { type: "enum", opts: MATERIALS }),
      P("p0", "Initial pressure", "mbar", PATM, { press: true })
    ],
    state: { tc: 0 },
    desc: "Recipient volume with wall outgassing q(t) = q₁ₕ·(1 h/t)^α (Table X). The outgassing clock restarts whenever the chamber is above 100 mbar (vented).",
    q(e) {
      const m = MATERIALS[e.mat] || MATERIALS.ss;
      return m.q1h * (3600 / Math.max(e._tcFix || e.tc, 60)) ** m.a;
    },
    // _tcFix: steady state at a chosen pumping time
    flow(e) {
      return -this.q(e) * e.A;
    },
    volume(e) {
      return [e.V];
    },
    step(e, dt, p) {
      e.tc = p > 100 ? 0 : e.tc + dt;
    },
    reset(e) {
      e.tc = 0;
    },
    label(e) {
      return `${fmtNum(e.V)} l`;
    },
    info(e, p) {
      const r = [["Volume", fmtNum(e.V) + " l"]];
      if (this.q(e) > 0) r.push(["Outgassing", fmtQ(this.q(e) * e.A)]);
      if (p < 100) r.push(["Pumped for", fmtTime(e.tc)], ["Mean free path", fmtNum(665e-5 / p) + " cm"]);
      return r;
    }
  };
  TYPES.chamber = chamber;
  TYPES.source = {
    name: "Supply / atmosphere (fixed pressure)",
    n: 1,
    key: "a",
    params: [
      P("p", "Pressure", "mbar", PATM, { press: true }),
      P("T", "Supply temperature", "°C", null, { type: "optnum", hint: "Empty: the temperature of the circuit. Pressure and temperature decide whether the substance is liquid or gaseous here. A gas is calculated at the temperature of the circuit." }),
      P("Vt", "Liquid in the tank", "l", null, { type: "optnum", hint: "Only matters in a closed circuit: the more liquid the tank holds, the slower everything warms up. Empty: only the liquid in the lines counts." })
    ],
    desc: "Fixed pressure (like a voltage source): ambient air, a regulated gas bottle, a chiller or cooling water supply, an open tank or a return. Fluid flowing out of it has the supply temperature.",
    fixed(e, liq) {
      return liq ? (e.p - PATM) / 1e3 : e.p;
    },
    // liquid network: bar gauge
    fixedT(e, Tamb) {
      return e.T == null ? Tamb : e.T;
    },
    label(e, liq) {
      return liq ? fmtBarG((e.p - PATM) / 1e3) : Math.abs(e.p - PATM) < 1 ? "atm" : fmtP(e.p);
    }
  };
  TYPES.leak = {
    only: "gas",
    name: "Leak",
    n: 1,
    key: "l",
    params: [P("QL", "Leak rate (to atmosphere)", "mbar·l/s", 1e-6, { hint: "At 1 bar pressure difference. From a pressure test: volume × pressure change ÷ time, e.g. 2 l × 10 mbar ÷ 60 s = 0.33 mbar·l/s = 20 ml/min. Both units can be typed. For a hole of known size use an orifice." })],
    desc: "Leak to or from the atmosphere, proportional to the pressure difference: Q = Q_L·(1 − p/1013 mbar).",
    flow(e, p) {
      return -e.QL * (1 - p / PATM);
    },
    label(e) {
      return fmtQ(e.QL);
    }
  };
  TYPES.mfc = {
    only: "gas",
    name: "Gas inlet (MFC)",
    n: 1,
    key: "m",
    toggle: "on",
    params: [P("sccm", "Flow", "sccm", 1), P("on", "Flowing", "", true, { type: "bool" })],
    desc: "Mass-flow controller: constant gas inflow (1 sccm = 1.69·10⁻² mbar·l/s), regardless of pressure.",
    flow(e, p, ctx) {
      return e.on ? -e.sccm * 0.0169 * (ctx && ctx.gas && ctx.gas.T || T0) / T0 * clamp((1500 - p) / 100, 0, 1) : 0;
    },
    label(e) {
      return `${fmtNum(e.sccm)} sccm`;
    }
  };
  var GAUGES = {
    mano: { name: "Pressure gauge", lo: 0, hi: Infinity, sym: "P" },
    pirani: { name: "Pirani", lo: 5e-4, hi: 1100, sym: "P" },
    cdg: { name: "Capacitance diaphragm", lo: 0, hi: 0, sym: "C" },
    ion: { name: "Hot-cathode ionization (Bayard-Alpert)", lo: 1e-10, hi: 0.01, sym: "I", ionCorr: true },
    combi: { name: "Combination (Pirani + cold cathode)", lo: 1e-9, hi: 1100, sym: "PI", ionCorr: true }
  };
  var gauge = {
    only: (e) => ["pirani", "ion", "combi"].includes(e.kind) ? "gas" : null,
    name: "Pressure gauge",
    n: 1,
    key: "g",
    params: [
      P("kind", "Gauge type", "", "pirani", { type: "enum", opts: GAUGES }),
      P("fs", "Full scale (diaphragm)", "mbar abs.", 1e3),
      P("target", "Cycle timer target (0 = off)", "mbar abs.", 0),
      P("tdir", "Cycle timer counts", "", "any", { type: "enum", opts: { down: { name: "pump-down (falling)" }, up: { name: "venting (rising)" }, any: { name: "either direction" } } })
    ],
    state: { tHit: null, pStart: null },
    desc: "Pressure gauge. “Pressure gauge” shows the exact pressure of gases and liquids. The vacuum gauge types have their range and, except the diaphragm gauge, work only with gases; ionization gauges show N₂-equivalent pressure (true = indicated × correction factor, Table 3.2).",
    flow() {
      return 0;
    },
    volume() {
      return [0.05];
    },
    timerVal(e, sim) {
      return sim.nodeP(e);
    },
    timerLog: true,
    timer(e, ctx) {
      return timerText(e, ctx, fmtP);
    },
    read(e, p, ctx) {
      if (ctx.fluid) return e.kind === "cdg" && p * 1e3 + PATM > e.fs * 1.1 ? { txt: "OR", v: NaN, over: true } : { txt: fmtBarG(p), v: p };
      const g = GAUGES[e.kind] || GAUGES.pirani;
      let lo = g.lo, hi = g.hi;
      if (e.kind === "cdg") {
        lo = e.fs * 1e-4;
        hi = e.fs * 1.1;
      }
      let r = p;
      if (g.ionCorr && p < 1e-3) r = p / ctx.gas.ion;
      if (r < lo) return { txt: "UR", v: lo, under: true };
      if (r > hi) return { txt: e.kind === "ion" ? "OFF" : "OR", v: hi, over: true };
      return { txt: fmtP(r), v: r };
    },
    label(e) {
      return (GAUGES[e.kind] || GAUGES.pirani).name;
    }
  };
  TYPES.gauge = gauge;

  // src/core/ends.ts
  function openEnds(sim) {
    const nodes = sim.net.nodes, used = nodes.map(() => 0), root2 = nodes.map((_, i) => i);
    const find = (i) => {
      while (root2[i] !== i) i = root2[i];
      return i;
    };
    for (const e of sim.parts) {
      const T = TYPES[e.t];
      if (e.t === "wire" || !e._n || !(T.flow || T.fixed || T.store) || e.t === "gauge") continue;
      for (const i of new Set(e._n)) used[i]++;
      if (T.n === 2 && !T.store) root2[find(e._n[0])] = find(e._n[1]);
    }
    const held = nodes.map(() => 0);
    nodes.forEach((x, i) => {
      if (x.fixed != null) held[find(i)]++;
    });
    return { free: (e) => !held[find(e._n[0])], loop: (e) => held[find(e._n[0])] === 1, alone: (i, own = 1) => used[i] <= own };
  }
  var CYLINDER = "A double-acting cylinder needs both ends connected, e.g. to the ports A and B of a 4/2 valve. If a spring brings it back, set Type to “Single-acting”.";
  var DRAW_ON = "Draw the circuit on from here. It also needs a supply or a tank, which sets the pressure.";
  function pumpEnds(e, sim, x) {
    const T = TYPES[e.t];
    if (e.t === "cyl" && !e._off && x.alone(e._n[0])) return { text: "the piston end is not connected", fix: CYLINDER };
    if (e.t === "cyl" && !e._off && e.act !== "single" && x.alone(e._n[1])) return { text: "the rod end is not connected, so nothing can flow out of it there", fix: CYLINDER };
    if (e.t === "accu" && !e._off && x.alone(e._n[0])) return "not connected";
    if (e.t === "valve4" && !e._off && e._n.length > 3) {
      if (x.alone(e._n[3], 2)) return `port R is not connected: put ${sim.domain === "gas" ? "an atmosphere" : "a return"} there, otherwise the cylinder cannot move`;
      if (x.alone(e._n[0], 2)) return "port P is not connected: the supply belongs there";
    }
    if (e.t === "ejector" && !e._off && x.alone(e._n[1], 2)) return "the exhaust R is not connected: put an atmosphere there";
    if (e.t === "ejector" && !e._off && x.alone(e._n[0])) return "no compressed air at P";
    if (e.t === "lflow" && !e._off && (x.alone(e._n[0]) || x.alone(e._n[1]))) return { text: "one end is not connected – a flow meter belongs in the line, not beside it", fix: "Draw the flow meter between two parts so that the flow passes through it, or drop it on a tube or connection. Pressure and temperature are measured beside the line." };
    if (!T.pump || T.n !== 2 || T.only === "phase" || !e.on || e._off) return null;
    if (x.alone(e._n[1])) return sim.domain === "gas" ? { text: "the outlet is not connected", fix: "Connect the outlet to Atmosphere, or to the next pump." } : { text: "not connected at the outlet", fix: DRAW_ON };
    if (x.alone(e._n[0])) return { text: "not connected at the inlet", fix: DRAW_ON };
    if (e.t === "rotary" && sim.net.nodes[e._n[1]].p > 1500) return "a vacuum pump cannot blow against more than about 1.5 bar abs.; for compressed air use a “Gas supply” with the pressure of the compressor";
    return sim.domain === "liquid" && (!sim.two || sim.boiled) && x.free(e) ? { text: "no tank or supply in this circuit, so its pressure is not defined", fix: "Connect “Return / open tank” to one point, best at the pump inlet: like an expansion tank it sets the pressure of the loop." } : null;
  }

  // src/core/linear.ts
  var solveLinear = (A, b) => solveAll(A, [b])[0];
  function solveAll(A, B) {
    const n = A.length;
    for (let c = 0; c < n; c++) {
      let piv = c, mx = Math.abs(A[c][c]);
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > mx) {
        mx = Math.abs(A[r][c]);
        piv = r;
      }
      if (mx === 0) continue;
      if (piv !== c) {
        [A[c], A[piv]] = [A[piv], A[c]];
        for (const b of B) [b[c], b[piv]] = [b[piv], b[c]];
      }
      const d = A[c][c];
      for (let r = c + 1; r < n; r++) {
        const f = A[r][c] / d;
        if (f === 0) continue;
        const Ar = A[r], Ac = A[c];
        for (let k = c; k < n; k++) Ar[k] -= f * Ac[k];
        for (const b of B) b[r] -= f * b[c];
      }
    }
    return B.map((b) => {
      const x = new Float64Array(n);
      for (let r = n - 1; r >= 0; r--) {
        let s = b[r];
        for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
        x[r] = A[r][r] !== 0 ? s / A[r][r] : 0;
      }
      return x;
    });
  }
  function factor(A) {
    const n = A.length, perm = A.map((_, i) => i);
    for (let c = 0; c < n; c++) {
      let piv = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (piv !== c) {
        [A[c], A[piv]] = [A[piv], A[c]];
        [perm[c], perm[piv]] = [perm[piv], perm[c]];
      }
      const Ac = A[c];
      if (Ac[c] === 0) continue;
      for (let r = c + 1; r < n; r++) {
        const Ar = A[r], f = Ar[c] / Ac[c];
        Ar[c] = f;
        if (f) for (let k = c + 1; k < n; k++) Ar[k] -= f * Ac[k];
      }
    }
    return (b) => {
      const x = new Float64Array(n);
      for (let r = 0; r < n; r++) {
        let s = b[perm[r]];
        const Ar = A[r];
        for (let k = 0; k < r; k++) s -= Ar[k] * x[k];
        x[r] = s;
      }
      for (let r = n - 1; r >= 0; r--) {
        let s = x[r];
        const Ar = A[r];
        for (let k = r + 1; k < n; k++) s -= Ar[k] * x[k];
        x[r] = Ar[r] ? s / Ar[r] : 0;
      }
      return x;
    };
  }

  // src/core/substances.ts
  var DATA = globalThis.VAC_SUBSTANCE_DATA;
  var K0 = 273.15;
  var T20 = 293.15;
  var FLUIDS = {
    water20: { name: "Water 20 °C", rho: 998, mu: 1e-3, cp: 4182, k: 0.598, pv: 0.0234 },
    water40: { name: "Water 40 °C", rho: 992, mu: 653e-6, cp: 4179, k: 0.631, pv: 0.0738 },
    eg30: { name: "Water / ethylene glycol 30 % (20 °C)", rho: 1038, mu: 217e-5, cp: 3718, k: 0.465, pv: 0.021 },
    pg30: { name: "Water / propylene glycol 30 % (20 °C)", rho: 1024, mu: 297e-5, cp: 3857, k: 0.444, pv: 0.021 },
    // ISO 3448: kinematic viscosity 32 and 46 mm²/s at 40 °C; density, heat capacity and conductivity typical of mineral oil
    oil32: { name: "Hydraulic oil ISO VG 32 (40 °C)", rho: 855, mu: 0.0274, cp: 1970, k: 0.13, pv: 0 },
    oil46: { name: "Hydraulic oil ISO VG 46 (40 °C)", rho: 860, mu: 0.0396, cp: 1970, k: 0.13, pv: 0 },
    galden: { name: "Galden HT135 (25 °C)", rho: 1720, mu: 172e-5, cp: 963, k: 0.065, pv: 0.01 }
  };
  var CUSTOM = { rho: 998, mu: 1e-3, cp: 4182, k: 0.6, pv: 0 };
  var muAt = (d, T) => lin(d.gas.T, d.gas.mu, T);
  function gasFrom(name, d) {
    return { name, M: d.M, mol: Math.sqrt(28.96 / d.M), lam: 182e-7 / muAt(d, 20), ion: 1, g: lin(d.gas.T, d.gas.g, 20) };
  }
  function lin(X, Y, x) {
    const n = X.length;
    if (x <= X[0]) return Y[0];
    if (x >= X[n - 1]) return Y[n - 1];
    let i = 1;
    while (X[i] < x) i++;
    return Y[i - 1] + (Y[i] - Y[i - 1]) * (x - X[i - 1]) / (X[i] - X[i - 1]);
  }
  var S = (name, key, gas) => ({ name, d: DATA[key], sat: DATA[key].sat || null, gas: gas || gasFrom(name, DATA[key]) });
  var L = (k) => ({ name: FLUIDS[k].name, fluid: FLUIDS[k] });
  var SUBSTANCES = {
    air: S("Air", "air", GASES.air),
    Ar: S("Argon", "Ar", GASES.Ar),
    CO2: S("Carbon dioxide CO₂ (R744)", "CO2", GASES.CO2),
    galden: L("galden"),
    oil32: L("oil32"),
    oil46: L("oil46"),
    He: S("Helium", "He", GASES.He),
    H2: S("Hydrogen H₂", "H2", GASES.H2),
    N2: S("Nitrogen N₂", "N2", GASES.N2),
    O2: S("Oxygen O₂", "O2", GASES.O2),
    propane: S("Propane (R290)", "propane"),
    R134a: S("R134a", "R134a"),
    water: S("Water", "water", GASES.H2O),
    eg30: L("eg30"),
    pg30: L("pg30"),
    custom: { name: "Other liquid (own values)…", custom: true }
  };
  function satPos(s, T) {
    const X = s.T, n = X.length, a = 1 / (X[0] + K0), b = 1 / (X[n - 1] + K0);
    const f = (1 / (T + K0) - a) / (b - a) * (n - 1), i = Math.min(Math.max(Math.floor(f), 0), n - 2);
    return [i, f - i];
  }
  function psat(key, T) {
    const u2 = SUBSTANCES[key], s = u2 && u2.sat;
    if (!s || T < u2.d.Tt - 1e-6 || T > u2.d.Tc) return NaN;
    const [i, f] = satPos(s, T), l = Math.log, n = s.p.length;
    if (i === n - 2 && f > 1) {
      const w = (1 / (T + K0) - 1 / (s.T[n - 1] + K0)) / (1 / (u2.d.Tc + K0) - 1 / (s.T[n - 1] + K0));
      return Math.exp(l(s.p[n - 1]) + w * l(u2.d.pc / s.p[n - 1]));
    }
    return Math.exp(l(s.p[i]) + f * l(s.p[i + 1] / s.p[i]));
  }
  function tsat(key, p) {
    const u2 = SUBSTANCES[key];
    if (!u2 || !u2.sat || !(p >= u2.d.pt) || p > u2.d.pc) return NaN;
    let lo = u2.d.Tt, hi = u2.d.Tc;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2;
      if (psat(key, m) < p) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  }
  var satProp = (key, name, T) => {
    const s = SUBSTANCES[key].sat, [i, f] = satPos(s, T), g = Math.min(Math.max(f, 0), 1);
    return s[name][i] + g * (s[name][i + 1] - s[name][i]);
  };
  var hvap = (key, T) => satProp(key, "hv", T) - satProp(key, "hl", T);
  function stateAt(key, p, T) {
    const u2 = SUBSTANCES[key];
    if (!u2.gas) return "liquid";
    if (!u2.sat || T >= u2.d.Tc) return "gas";
    if (T < u2.d.Tt) return p > u2.d.pt ? "solid" : "gas";
    return p >= psat(key, T) ? "liquid" : "gas";
  }
  function liquidAt(key, T, custom) {
    const u2 = SUBSTANCES[key];
    if (u2.custom) return Object.assign({ name: u2.name }, CUSTOM, custom);
    if (u2.fluid) return u2.fluid;
    if (!u2.sat) return Object.assign({ name: u2.name }, CUSTOM);
    const t = Math.min(Math.max(T, u2.sat.T[0]), u2.sat.T[u2.sat.T.length - 1]);
    return { name: u2.name, rho: satProp(key, "rl", t), mu: satProp(key, "ml", t), cp: satProp(key, "cl", t), k: satProp(key, "kl", t), pv: psat(key, t) };
  }
  function gasAt(key, T) {
    const u2 = SUBSTANCES[key], g = u2.gas;
    if (!g || T == null || T === 20) return g;
    const r = muAt(u2.d, T) / muAt(u2.d, 20), sq = Math.sqrt((T + K0) / T20);
    return Object.assign({}, g, { T: T + K0, mu: 182e-7 / g.lam * r, mol: g.mol * sq, lam: g.lam / r, lamO: g.lam * sq });
  }
  var cools = (e) => !!TYPES[e.t] && TYPES[e.t].only === "phase";
  var canPhase = (key, sel) => !!(SUBSTANCES[key].d && SUBSTANCES[key].d.ph) && (sel || "auto") === "auto";
  function circuitPhase(key, sel, elements, Tamb) {
    const u2 = SUBSTANCES[key];
    if (!u2.gas) return { phase: "liquid" };
    if (!u2.sat) return { phase: "gas" };
    const st = [];
    for (const e of elements) {
      const p = e.t === "source" ? e.p : e.t === "chamber" ? e.p0 : null;
      if (p == null) continue;
      const T = e.t === "source" && e.T != null ? e.T : Tamb;
      st.push({ phase: stateAt(key, p / 1e3, T) === "gas" ? "gas" : "liquid", el: e, p: p / 1e3, T });
    }
    if (!st.length) st.push({ phase: stateAt(key, PATM / 1e3, Tamb) === "gas" ? "gas" : "liquid", el: null, p: PATM / 1e3, T: Tamb });
    const r = Object.assign({}, st.find((x) => x.phase === "liquid") || st[0]);
    r.mixed = st.some((x) => x.phase !== r.phase);
    if (canPhase(key, sel) && (r.mixed || elements.some(cools))) {
      r.two = true;
      r.phase = "liquid";
    }
    if (sel === "gas" || sel === "liquid") {
      r.forced = r.phase !== sel;
      r.phase = sel;
    }
    return r;
  }
  function offReason(e, phase2, two2) {
    const T = TYPES[e.t], only = typeof T.only === "function" ? T.only(e) : T.only;
    if (only === "phase") return two2 ? "" : "not calculated: needs a substance that can evaporate, e.g. R134a, propane or CO₂, with State set to Automatic";
    return only && only !== phase2 ? `not calculated: works only with a ${only}, and the substance is ${phase2 === "gas" ? "gaseous" : "liquid"} here` : "";
  }
  var def = (v, d) => v == null ? d : v;
  var LEGACY = {
    lpipe(e) {
      const n = { dmm: def(e.d, 8), lm: def(e.L, 2), K: def(e.K, 0), rough: def(e.eps, 15e-4), ends: false };
      delete e.d;
      delete e.L;
      delete e.eps;
      return Object.assign(n, { t: "pipe" });
    },
    lfit(e) {
      return { t: "cvalve", spec: def(e.spec, "kv"), Kv: def(e.Kv, 1), K: def(e.K, 0.9), d: def(e.d, 8), deq: def(e.deq, 6), sw: false, open: true };
    },
    lvalve(e) {
      return { t: "cvalve", spec: "kv", Kv: def(e.Kv, 1.5), pos: def(e.pos, 100), sw: true, open: def(e.open, true) };
    },
    lsrc(e) {
      return { t: "source", p: +(def(e.p, 3) * 1e3 + PATM).toFixed(6), T: def(e.T, 20) };
    },
    // bar(g) → mbar abs
    lgauge() {
      return { t: "gauge", kind: "mano" };
    }
  };
  var migrateEl = (e) => LEGACY[e.t] ? Object.assign(e, LEGACY[e.t](e)) : e;
  function docSubstance(o, elements) {
    if (o && o.sub && SUBSTANCES[o.sub]) return { sub: o.sub, sel: ["gas", "liquid"].includes(o.sel) ? o.sel : "auto", custom: o.custom || null };
    const els = elements || o && o.elements || [];
    if (o && o.domain === "liquid" || !(o && o.domain) && els.some((e) => LEGACY[e.t] || e.t === "lflow" || TYPES[e.t] && TYPES[e.t].only === "liquid")) {
      const f = o && (o.fluid || o.fluidKey), sub = f && SUBSTANCES[f] ? f : "water";
      const c = JSON.parse(JSON.stringify(els)).map(migrateEl);
      return { sub, sel: circuitPhase(sub, "auto", c, def(o && o.Tamb, 20)).phase === "liquid" ? "auto" : "liquid", custom: null };
    }
    const g = o && (o.gas || o.gasKey);
    if (g === "H2O") return { sub: "water", sel: "gas", custom: null };
    return { sub: g && SUBSTANCES[g] ? g : "air", sel: "auto", custom: null };
  }

  // src/core/liquid.ts
  var SOLIDS = {
    al: { name: "Aluminium", c: 900 },
    ss: { name: "Stainless steel", c: 500 },
    steel: { name: "Steel", c: 470 },
    cu: { name: "Copper", c: 385 },
    invar: { name: "Invar", c: 515 },
    cer: { name: "Al₂O₃ ceramic", c: 880 },
    granite: { name: "Granite", c: 790 }
  };
  function tubeDp(Q, D, L2, K, eps, fl) {
    const A = Math.PI * D * D / 4, v = Math.abs(Q) / A, Re = fl.rho * v * D / fl.mu;
    if (!(Re > 0)) return 0;
    return (fricF(Re, eps / D) * L2 / D + K) * fl.rho * v * v / 2;
  }
  function tubeQ(dp, D, L2, K, eps, fl) {
    if (!(dp > 0)) return 0;
    const A = Math.PI * D * D / 4;
    let hi = Infinity;
    if (L2 > 0) hi = dp * Math.PI * D ** 4 / (128 * fl.mu * L2);
    if (K > 0) hi = Math.min(hi, A * Math.sqrt(2 * dp / (fl.rho * K)));
    if (!isFinite(hi)) return 0;
    let lo = 0;
    for (let i = 0; i < 80; i++) {
      const m = (lo + hi) / 2;
      if (tubeDp(m, D, L2, K, eps, fl) > dp) hi = m;
      else lo = m;
      if (hi - lo <= 1e-13 * hi) break;
    }
    return (lo + hi) / 2;
  }
  function tubeFlow(pa, pb, D, L2, K, eps, fl) {
    const q = tubeQ(Math.abs(pa - pb) * 1e5, D, L2, K, eps, fl) * 1e3;
    return pa >= pb ? q : -q;
  }
  function tubeState(Q, D, fl) {
    const v = Math.abs(Q) * 1e-3 / (Math.PI * D * D / 4), Re = fl.rho * v * D / fl.mu;
    return { v, Re, regime: regimeOf(Re) };
  }
  function kvFlow(pa, pb, Kv, fl) {
    if (!(Kv > 0)) return 0;
    const b = fl.rho / 1e3 / (Kv * Kv), a = 2 * Math.sqrt(b * 1e-6), dp = Math.abs(pa - pb);
    const q = (-a + Math.sqrt(a * a + 4 * b * dp)) / (2 * b) / 3.6;
    return pa >= pb ? q : -q;
  }
  function nuLam(Re, Pr, dL) {
    const x = Re * Pr * dL, n2 = 1.615 * Math.cbrt(x), n3 = (2 / (1 + 22 * Pr)) ** (1 / 6) * Math.sqrt(x);
    return Math.cbrt(3.66 ** 3 + 0.7 ** 3 + (n2 - 0.7) ** 3 + n3 ** 3);
  }
  function nuTurb(Re, Pr, dL) {
    const xi = (1.8 * Math.log10(Re) - 1.5) ** -2;
    return xi / 8 * (Re - 1e3) * Pr / (1 + 12.7 * Math.sqrt(xi / 8) * (Pr ** (2 / 3) - 1)) * (1 + dL ** (2 / 3));
  }
  function nuTube(Re, Pr, dL) {
    if (Re <= 2300) return nuLam(Re, Pr, dL);
    if (Re >= 1e4) return nuTurb(Re, Pr, dL);
    const gm = (Re - 2300) / (1e4 - 2300);
    return (1 - gm) * nuLam(2300, Pr, dL) + gm * nuTurb(1e4, Pr, dL);
  }
  function channelHA(D, L2, Q, fl) {
    const { Re } = tubeState(Q, D, fl);
    const Pr = fl.mu * fl.cp / fl.k;
    const Nu = Re > 0 ? nuTube(Re, Pr, D / L2) : 3.66;
    const h = Nu * fl.k / D;
    return { h, hA: h * Math.PI * D * L2, Nu, Re };
  }
  var fluidOf = (ctx) => ctx.fluid;
  var column = (e, fl) => e.dz ? fl.rho * 9.81 * e.dz / 1e5 : 0;
  pipe.liq = {
    flow(e, pa, pb, ctx) {
      return tubeFlow(pa - column(e, fluidOf(ctx)), pb, e.dmm / 1e3, e.lm, pipe.Kt(e), (e.rough == null ? 15e-4 : e.rough) / 1e3, fluidOf(ctx));
    },
    info(e, pa, pb, Q, ctx) {
      const h = column(e, fluidOf(ctx)), rows = tubeInfo2(Q, pa, pb, e.dmm / 1e3, fluidOf(ctx));
      if (h) rows.splice(1, 0, ["Δp from height", fmtBar(Math.abs(h))], ["Δp from friction", fmtBar(Math.abs(pa - pb - h))]);
      return rows;
    }
  };
  valve.liq = {
    flow(e, pa, pb, ctx) {
      return e.open ? tubeFlow(pa, pb, e.dmm / 1e3, e.lmm / 1e3, e.K + (e.angle ? 1.5 : 0), 15e-7, fluidOf(ctx)) : 0;
    },
    info(e, pa, pb, Q, ctx) {
      return [["State", e.open ? "open" : "closed"]].concat(e.open ? tubeInfo2(Q, pa, pb, e.dmm / 1e3, fluidOf(ctx)) : []);
    }
  };
  var K_ORIFICE = 2.7;
  orifice.liq = {
    flow(e, pa, pb, ctx) {
      return tubeFlow(pa, pb, e.dia / 1e3, e.dia / 1e4, K_ORIFICE, 0, fluidOf(ctx));
    },
    info(e, pa, pb, Q, ctx) {
      return tubeInfo2(Q, pa, pb, e.dia / 1e3, fluidOf(ctx)).concat([["Loss coefficient K", K_ORIFICE + " (thin plate, estimate)"]]);
    }
  };
  var needleD = (e, pa, pb) => Math.sqrt(4 * Math.max(e.amax, 0) * share(e, pa, pb) / Math.PI) / 1e3;
  needle.liq = {
    flow(e, pa, pb, ctx) {
      const d = needleD(e, pa, pb);
      return d > 0 ? tubeFlow(pa, pb, d, d / 10, K_ORIFICE, 0, fluidOf(ctx)) : 0;
    },
    info(e, pa, pb, Q, ctx) {
      const d = needleD(e, pa, pb);
      return d > 0 ? tubeInfo2(Q, pa, pb, d, fluidOf(ctx)) : [["State", "closed"]];
    }
  };
  function tubeInfo2(Q, pa, pb, Dm, fl) {
    const s = tubeState(Q, Dm, fl);
    return [["Δp", fmtBar(Math.abs(pa - pb))], ["Velocity", s.v.toFixed(2) + " m/s"], ["Reynolds", fmtNum(s.Re) + " (" + s.regime + (s.regime === "transitional" ? ", Δp ±30 %" : "") + ")"]];
  }
  var FSPEC = {
    iso: { name: "ISO 6358: C, b (gas data)", desc: "Only the gas values are known: the Kv for liquid is estimated from the sonic conductance C with the gas formula of VDI/VDE 2173. Rough estimate – a datasheet Kv is always better." },
    kv: { name: "Kv (m³/h)", desc: "Flow coefficient Kv from the datasheet (most accurate)." },
    cv: SPECS.cv,
    dp: { name: "Pressure drop at a flow", desc: "One point from the datasheet, as usual for filters, cold plates, heat exchangers and couplings: this pressure drop at this flow of water. Other flows follow with the square root of the pressure drop. Oils: a filter or cooler with laminar flow loses more than calculated here." },
    K: { name: "Loss coefficient K at bore d", desc: "Loss coefficient K from a table or datasheet, with the bore it refers to: Δp = K·ρv²/2. Also the right choice for a fitting that is no narrower than the hose (90° elbow K ≈ 0.9)." },
    dia: { name: "Smallest diameter (no datasheet)", desc: "No flow data available: enter the narrowest diameter of the flow path (from a drawing, the CAD model or measured). The pressure drop is estimated with textbook loss coefficients for the choices below. Rough estimate, not checked against measured fittings; prefer Kv from a datasheet when one exists." }
  };
  var FINLETS = {
    round: { name: "Rounded / smooth (K 1.05)", K: 1.05, desc: "The flow is led into the narrowest point without a sharp edge, e.g. a chamfered, tapered or rounded bore. Almost only the exit loss remains: K = 0.05 inlet + 1.0 exit." },
    sharp: { name: "Sharp-edged bore (K 1.5)", K: 1.5, desc: "The narrowest point is a drilled hole with a sharp inlet edge, e.g. a restrictor or a manifold port: K = 0.5 inlet + 1.0 exit. Valid for bores about 2 diameters long or more; a thin orifice plate loses more (K ≈ 2.7)." }
  };
  var FSHAPES = {
    straight: { name: "Straight through", K: 0, desc: "Inlet and outlet in line (straight fitting, coupling). No additional loss." },
    elbow: { name: "90° elbow (K + 0.9)", K: 0.9, desc: "The flow turns 90° inside the part (elbow fitting, angled port): adds K = 0.9, a typical value for a 90° elbow. Two elbows in series: model them as two parts." }
  };
  var diaK = (e) => (FINLETS[e.inlet] || FINLETS.round).K + (FSHAPES[e.shape] || FSHAPES.straight).K;
  var KV_PER_C = 1e3 / kvQ(1, 1e3, 0, GASES.air);
  var kvOf = (e) => e.spec === "dp" ? 0.06 * (e.qdp || 0) / Math.sqrt((e.dpn || 200) / 1e3) : e.spec === "cv" ? 0.865 * e.Cv : e.spec === "kv" ? e.Kv : e.C * KV_PER_C;
  var kvD = (d, K) => 3600 * Math.PI * d * d / 4e6 * Math.sqrt(200 / K);
  var liqKv = (e) => e.spec === "K" ? kvD(e.d, e.K) : e.spec === "dia" ? kvD(e.deq, diaK(e)) : kvOf(e);
  cvalve.liq = {
    flow(e, pa, pb, ctx) {
      if (!e.open) return 0;
      const fl = fluidOf(ctx);
      return opening(e) * (e.spec === "K" ? tubeFlow(pa, pb, e.d / 1e3, e.d / 1e3, e.K, 0, fl) : e.spec === "dia" ? tubeFlow(pa, pb, e.deq / 1e3, e.deq / 1e3, diaK(e), 0, fl) : kvFlow(pa, pb, kvOf(e), fl));
    },
    info(e, pa, pb) {
      const K = diaK(e), kv3 = (x) => +x.toPrecision(3) + " m³/h";
      return [["State", e.open ? "open" : "closed"], ["Δp", fmtBar(Math.abs(pa - pb))]].concat(
        e.spec === "dia" ? [["Loss coefficient K", K.toFixed(2)], ["Estimated Kv", kv3(kvD(e.deq, K))]] : e.spec === "dp" ? [["Kv", kv3(kvOf(e))]] : e.spec === "iso" ? [["Estimated Kv", kv3(kvOf(e)) + " (from C)"]] : []
      );
    }
  };
  for (const p of cvalve.params) {
    if (p.k === "spec") p.optsL = FSPEC;
    if (p.k === "inlet") p.optsL = FINLETS;
    if (p.k === "shape") p.optsL = FSHAPES;
    if (p.k === "deq") p.hintL = "Narrowest diameter anywhere in the flow path, in mm. If it is no narrower than the hose, use “Loss coefficient K” instead: this estimate would count an inlet and exit loss that do not occur.";
  }
  var PUMPS = { centrifugal: { name: "Centrifugal (head curve)" }, positive: { name: "Positive displacement (gear)" } };
  var curveRho = (e, fl) => e.kind === "positive" ? 1 : fl.rho / 1e3;
  function curveWarn(e, rise, rho) {
    const c = e.on ? flowCurve(e) : null;
    return c && c.last[1] > 0 && rise / curveRho(e, { rho }) > c.last[0] * 1.001 ? { text: "pressure above the last point of the pump curve – flow estimated", fix: "Add points at higher pressure from the datasheet, or reduce the resistance of the circuit." } : null;
  }
  TYPES.lpump = {
    only: "liquid",
    name: "Pump (liquid)",
    n: 2,
    key: "u",
    toggle: "on",
    pump: true,
    params: [
      P("kind", "Type", "", "centrifugal", { type: "enum", opts: PUMPS }),
      P("curve", "Pump curve from datasheet (optional)", "", "", { type: "curve", curve: "flow" }),
      P("H0", "Shut-off head", "m", 30),
      P("Qmax", "Max. flow (zero head)", "l/min", 40),
      P("Qset", "Flow (positive displacement)", "l/min", 10),
      P("prelief", "Own relief valve opens at Δp (positive displacement)", "bar", 6),
      P("on", "Running", "", true, { type: "bool" })
    ],
    desc: "Centrifugal pump: Δp = ρ·g·H₀·(1 − (Q/Q_max)²). Positive displacement: constant flow up to the relief pressure. With a pump curve (points of flow over pressure from the datasheet) the flow follows the curve instead. Drawn from inlet to outlet; click to switch.",
    flow(e, pin, pout, ctx) {
      const fl = fluidOf(ctx), rise = pout - pin, c = flowCurve(e);
      if (c && (e.kind === "positive" || e.on && rise < c.end * curveRho(e, fl))) return (e.on ? c.q(rise / curveRho(e, fl)) / 60 : 0) + 1e-7 * (pin - pout);
      if (e.kind === "positive") {
        if (!e.on) return 1e-7 * (pin - pout);
        return e.Qset / 60 * clamp((1.1 * e.prelief - rise) / (0.1 * e.prelief), 0, 1) + 1e-7 * (pin - pout);
      }
      const dp0 = c ? c.end * curveRho(e, fl) : fl.rho * 9.81 * e.H0 / 1e5, eps = 2e-3;
      const r = e.on ? 1 - rise / dp0 : -rise / dp0;
      const q = r >= 0 ? (-eps + Math.sqrt(eps * eps + 4 * r)) / 2 : -(-eps + Math.sqrt(eps * eps - 4 * r)) / 2;
      return q * (c ? c.max : e.Qmax) / 60 + (c ? 1e-7 * (pin - pout) : 0);
    },
    label(e) {
      const c = flowCurve(e);
      return c ? `Q(p) ≤ ${fmtNum(c.max)} l/min` : e.kind === "positive" ? `${fmtNum(e.Qset)} l/min` : `${fmtNum(e.H0)} m · ${fmtNum(e.Qmax)} l/min`;
    },
    info(e, pin, pout, Q, ctx) {
      const fl = fluidOf(ctx), rise = pout - pin;
      return [
        ["State", !e.on ? "off" : e.kind === "positive" && !e.curve && rise > e.prelief ? "running, its own relief valve is open" : "running"],
        ["Pressure rise", fmtBar(rise)],
        ...e.kind === "positive" ? [] : [["Head", fix(rise * 1e5 / (fl.rho * 9.81), 1) + " m"]],
        ["Suction head available (NPSH)", ((pin + 1.01325 - (fl.pv || 0)) * 1e5 / (fl.rho * 9.81)).toFixed(1) + " m (compare with the pump’s NPSHr)"],
        ["Hydraulic power", fmtW(Q > 1e-9 ? Math.max(0, rise * 1e5 * Q * 1e-3) : 0)]
      ];
    }
  };
  TYPES.lflow = {
    name: "Flow meter",
    n: 2,
    key: "q",
    params: [],
    desc: "Measures the flow in both directions with a negligible pressure drop. Gases: standard flow in sl/min (20 °C, 1013 mbar), very small flows in mbar·l/s. Liquids: volume flow in l/min.",
    // gas: conductance far above that of any part; differences within the rounding of the pressures are no flow
    flow(e, pa, pb) {
      const d = pa - pb;
      return Math.abs(d) <= 1e-15 * Math.max(pa, pb) ? 0 : d * METER_C;
    },
    label() {
      return "";
    },
    info(e, pa, pb, Q, ctx) {
      return [["Flow", fmtSlm(slmOf(Q, ctx), ctx.gas.T)]];
    },
    liq: { flow(e, pa, pb) {
      return (pa - pb) * 1e3;
    }, info() {
      return [];
    } }
  };
  TYPES.ltemp = {
    only: "liquid",
    name: "Temperature sensor",
    n: 1,
    key: "h",
    params: [
      P("target", "Timer target (0 = off)", "°C", 0),
      P("tdir", "Timer counts", "", "any", { type: "enum", opts: { down: { name: "cooling (falling)" }, up: { name: "heating (rising)" }, any: { name: "either direction" } } })
    ],
    desc: "Coolant temperature at its connection point (mixed temperature at junctions).",
    timerVal(e, sim) {
      return sim.nodeT(e);
    },
    timer(e, ctx) {
      return timerText(e, ctx, fmtT);
    },
    label() {
      return "";
    }
  };
  var sheet = (e) => e.cool === "sheet";
  var sheetKv = (e) => 0.06 * (e.qdp || 0) / Math.sqrt((e.dpn || 200) / 1e3);
  function sheetUA(e) {
    const mcp = (e.qdp || 0) / 6e4 * 998 * 4182, x = 1 / (e.Rth * mcp);
    return x < 0.98 ? -Math.log(1 - x) * mcp : 1 / e.Rth;
  }
  TYPES.lpart = {
    only: "liquid",
    name: "Cooled part",
    n: 2,
    key: "k",
    params: [
      P("P", "Heat load", "W", 300),
      P("m", "Mass", "kg", 5),
      P("mat", "Material", "", "al", { type: "enum", opts: SOLIDS }),
      P("cool", "Cooling data", "", "channel", { type: "enum", opts: {
        channel: { name: "Channel (diameter and length)", desc: "Pressure drop and heat transfer are calculated from the size of the cooling channel." },
        sheet: { name: "Datasheet (thermal resistance)", desc: "For cold plates and liquid-cooled devices: one point from the datasheet, measured with water. At other flows the pressure drop follows the square of the flow; the heat transfer is kept, so stay near the given flow." }
      } }),
      P("Rth", "Thermal resistance to the coolant inlet", "K/W", void 0, { type: "optnum", need: true, hint: "Temperature of the part above the coolant that enters, divided by the heat load. Example: 10 K at 500 W → 0.02 K/W." }),
      P("qdp", "at this flow", "l/min", void 0, { type: "optnum", need: true }),
      P("dpn", "Pressure drop at this flow", "mbar", void 0, { type: "optnum", need: true, hint: "Other units can be typed, e.g. “0.2 bar”." }),
      P("dch", "Cooling channel diameter", "mm", 6),
      P("Lch", "Cooling channel length", "m", 1),
      P("K", "Channel loss coefficient K (bends)", "", 3),
      P("eps", "Channel roughness", "mm", 0.02),
      P("Rc", "Extra wall/contact resistance", "K/W", 0),
      P("hamb", "Heat loss to ambient h·A", "W/K", 0),
      P("T0", "Initial temperature", "°C", 20),
      P("target", "Timer target (0 = off)", "°C", 0),
      P("tdir", "Timer counts", "", "any", { type: "enum", opts: { down: { name: "cooling (falling)" }, up: { name: "heating (rising)" }, any: { name: "either direction" } } })
    ],
    state: { T: null },
    desc: "Structural part (lumped thermal mass m·c) with a heat load and a drilled/milled cooling channel. Channel hydraulics as a tube; heat transfer h from Nu (VDI Heat Atlas G1: laminar with entrance effects, Gnielinski turbulent, interpolated 2300–10⁴), coolant heating by ε-NTU. Fluid flows from the first to the second terminal (or reverse).",
    reset(e) {
      e.T = e.T0;
    },
    flow(e, pa, pb, ctx) {
      return sheet(e) ? kvFlow(pa, pb, sheetKv(e), fluidOf(ctx)) : tubeFlow(pa, pb, e.dch / 1e3, e.Lch, e.K, e.eps / 1e3, fluidOf(ctx));
    },
    timerVal(e) {
      return e.T;
    },
    timer(e, ctx) {
      return timerText(e, ctx, fmtT);
    },
    label(e) {
      return `${fmtW(e.P)} · ${fmtNum(e.m)} kg`;
    },
    info(e, pa, pb, Q, ctx) {
      const fl = fluidOf(ctx), ht = channelHA(e.dch / 1e3, e.Lch, Q, fl);
      return [
        ["Part temperature", fmtT(e.T)],
        ["Heat to coolant", fmtW(e._Qh || 0)],
        ["Coolant in → out", fmtT(e._Tin) + " → " + fmtT(e._Tout)],
        ...sheet(e) ? [] : [["Heat transfer coefficient h", fmtNum(ht.h) + " W/(m²·K)"]],
        ["Heat transfer U·A", fmtNum(e._UA || 0) + " W/K"],
        sheet(e) ? ["Thermal resistance to the coolant inlet", e._md * e._eps > 0 ? +(1 / (e._md * fl.cp * e._eps)).toPrecision(2) + " K/W" : "—"] : ["Thermal resistance to coolant", e._UA ? +(1 / e._UA).toPrecision(2) + " K/W" : "—"],
        ["Time constant", e._UA ? fmtNum(e.m * (SOLIDS[e.mat] || SOLIDS.al).c / e._UA) + " s" : "—"]
      ].concat(sheet(e) ? [["Δp", fmtBar(Math.abs(pa - pb))]] : tubeInfo2(Q, pa, pb, e.dch / 1e3, fl));
    }
  };
  var lineVol = (e) => (e.t === "pipe" || e.t === "radiator" ? Math.PI / 4 * (e.dmm / 1e3) ** 2 * e.lm : e.t === "lpart" && !sheet(e) ? Math.PI / 4 * (e.dch / 1e3) ** 2 * e.Lch : 0) * 1e3;
  var follows = (e, cp) => e._md > 0 && e._UA > 0 ? 1 - e._eps * e._md * cp / e._UA : 1;
  var GAMMA = 1 - Math.SQRT1_2;
  function temperatures(sim, dt) {
    const nodes = sim.net.nodes, n = nodes.length, cp = sim.fluid.cp, parts = sim.parts.filter((e) => e.t === "lpart" && !e._off && e._n), N = n + parts.length;
    const lines = sim.parts.filter((e) => TYPES[e.t].n === 2 && TYPES[e.t].flow && !e._off && Math.abs(e._Q || 0) >= 1e-12);
    const K = Array.from({ length: N }, () => new Float64Array(N)), rhs = new Float64Array(N), M = new Float64Array(N), x = new Float64Array(N);
    const inflow = new Float64Array(n), supply = new Float64Array(n), w = cp * sim.fluid.rho / 1e3;
    const media = (e) => e.Tm == null ? sim.Tamb : e.Tm, inlet = (e) => e._n[(e._Q || 0) >= 0 ? 0 : 1];
    const holds = !sim.fresh && !sim.noHeat;
    for (const e of lines) {
      const Q = e._Q, q = Math.abs(Q), [from, to] = Q > 0 ? e._n : [e._n[1], e._n[0]], eps = e.t === "lpart" || e.t === "radiator" ? e._eps : 0;
      supply[from] += q;
      supply[to] -= q;
      inflow[to] += q;
      K[to][from] -= q * (1 - eps);
      if (e.t === "radiator") rhs[to] += q * eps * media(e);
      else if (eps) K[to][n + parts.indexOf(e)] -= q * eps;
      if (holds) {
        if (e.t === "lpart") M[from] += lineVol(e) * (1 - follows(e, cp));
        else M[to] += lineVol(e);
      }
    }
    if (holds) {
      for (const e of sim.parts) if (e.t === "source" && !e._off && e._n && e.Vt > 0 && inflow[e._n[0]] > 1e-12) M[e._n[0]] += e.Vt;
    }
    for (let i = 0; i < n; i++) {
      x[i] = nodes[i].T;
      if (nodes[i].fixedT != null && supply[i] > 0) {
        inflow[i] += supply[i];
        rhs[i] += supply[i] * nodes[i].fixedT;
      }
      const old = inflow[i] > 1e-12 ? inflow[i] * 1e-9 : 1;
      if (old === 1) {
        K[i].fill(0);
        rhs[i] = inflow[i] = M[i] = 0;
      }
      K[i][i] += inflow[i] + old;
      rhs[i] += old * nodes[i].T;
    }
    let fastest = 0;
    parts.forEach((e, k) => {
      const i = n + k, C = e.m * (SOLIDS[e.mat] || SOLIDS.al).c + (holds ? lineVol(e) * follows(e, cp) * w : 0), G = e._md * cp * e._eps;
      x[i] = e.T;
      M[i] = C / w;
      K[i][i] = (G + e.hamb) / w;
      K[i][inlet(e)] -= G / w;
      rhs[i] = (e.P + e.hamb * sim.Tamb) / w;
      fastest = Math.max(fastest, (G + e.hamb) / C);
    });
    const steps = dt > 0 ? clamp(Math.ceil(dt * fastest * 5), 1, 40) : 1, h = GAMMA * (dt > 0 ? dt / steps : 1e-6);
    const solve2 = factor(K.map((r, i) => {
      const a = r.map((v) => v * h);
      a[i] += M[i];
      return a;
    }));
    let X = x;
    for (let s = 0; s < steps; s++) {
      const x0 = X, x1 = solve2(x0.map((v, i) => M[i] * v + h * rhs[i])), g = (1 - GAMMA) / GAMMA;
      X = dt > 0 ? solve2(x0.map((v, i) => M[i] * (v + g * (x1[i] - v)) + h * rhs[i])) : x1;
    }
    if (dt > 0) parts.forEach((e, k) => {
      e.T = X[n + k];
    });
    nodes.forEach((o, i) => {
      o.T = X[i];
    });
    for (const e of sim.parts) if ((e.t === "lpart" || e.t === "radiator") && e._n) {
      e._Tin = nodes[inlet(e)].T;
      const d = e._eps * ((e.t === "lpart" ? e.T : media(e)) - e._Tin);
      e._Tout = e._Tin + d;
      e._Qh = (e.t === "lpart" ? 1 : -1) * e._md * cp * d;
    }
  }
  function liquidThermal(sim, dt) {
    const fl = sim.fluid;
    const nodes = sim.net.nodes, n = nodes.length, els = sim.parts;
    for (const e of els) {
      if (e.t !== "lpart" && e.t !== "radiator") continue;
      const md = Math.abs(e._Q || 0) * 1e-3 * fl.rho;
      e._md = md;
      if (e.t === "radiator") {
        e._eps = md > 0 ? 1 - Math.exp(-e.UA / (md * fl.cp)) : 0;
        continue;
      }
      if (e.T == null) e.T = e.T0;
      const UA = sheet(e) ? sheetUA(e) : 1 / (1 / channelHA(e.dch / 1e3, e.Lch, e._Q || 0, fl).hA + Math.max(e.Rc, 0));
      e._UA = UA;
      e._eps = md > 0 ? 1 - Math.exp(-UA / (md * fl.cp)) : 0;
    }
    temperatures(sim, dt);
    const u2 = SUBSTANCES[sim.sub], bara = (i) => nodes[i].p + 1.01325;
    const pvAt = (i) => !u2.sat ? fl.pv || 0 : nodes[i].T >= u2.d.Tc ? Infinity : psat(sim.sub, Math.max(nodes[i].T, u2.d.Tt));
    const ends = openEnds(sim), { free } = ends;
    sim.boils = !!u2.sat && nodes.some((x, i) => x.conn && x.T < u2.d.Tc && bara(i) < pvAt(i) * (1 - 1e-9) && els.some((e) => e._n && !e._off && e.t !== "wire" && !free(e) && !ends.loop(e) && e._n.includes(i)));
    for (const e of els) {
      if (e.t === "wire" || e._off || !e._n) continue;
      const w = [], bi = free(e) ? null : e._n.find((i) => bara(i) < pvAt(i));
      if (bi != null) {
        const pv = pvAt(bi), T = nodes[bi].T, tb = u2.sat ? tsat(sim.sub, bara(bi)) : NaN;
        w.push(!isFinite(pv) ? { text: `above the critical temperature (${fmtNum(u2.d.Tc)} °C) there is no liquid – not calculated`, state: "limit" } : { state: "boils", fix: "Raise the pressure (supply/return), reduce losses upstream of this point, or keep the liquid colder.", text: `would boil here: pressure ${fmtBar(Math.max(bara(bi), 0))} abs is below the vapour pressure ${fmtBar(pv)} abs at ${fmtT(T)}${isFinite(tb) ? ` (boils at ${fmtT(tb)})` : ""}; ${ends.loop(e) ? "evaporation is not calculated in a closed loop" : "no evaporation is calculated for this substance or state setting"}` });
      } else if (e.t === "lpump" && e.on && !free(e) && (bara(e._n[0]) - pvAt(e._n[0])) * 1e5 / (fl.rho * 9.81) < 2) w.push({ text: "NPSH available < 2 m – cavitation risk", fix: "Place the pump lower or closer to the tank, use a wider / shorter suction line, or raise the suction pressure." });
      if (e.t === "lpump" && e.on && e.kind !== "positive" && !free(e) && (e._Q || 0) < -1e-5) w.push({ text: "liquid flows back through the running pump: the pressure behind it is higher than the pump can reach", fix: "Choose a pump with a larger shut-off head (height in metres plus friction), and put a check valve behind it." });
      if (e.t === "pipe" && Math.abs(e.dz || 0) > e.lm * 1.0001) w.push({ text: `the pipe is shorter (${fmtNum(e.lm)} m) than its difference in height (${fmtNum(Math.abs(e.dz))} m)`, fix: "Enter the length along the pipe; it is at least the difference in height." });
      if (e.t === "lpart" && sheet(e)) {
        const q = Math.abs(e._Q || 0) * 60, x = q / e.qdp;
        if (x > 2) w.push(`${fmtNum(q)} l/min is far above the ${fmtNum(e.qdp)} l/min of the datasheet, so the values are only a guess`);
        else if (q > 1e-5 && x < 0.5) w.push(`${fmtNum(q)} l/min is far below the ${fmtNum(e.qdp)} l/min of the datasheet; the part gets hotter in reality`);
      }
      if (e.t === "lpart" && e.P > 0 && !(Math.abs(e._Q || 0) > 1e-7)) w.push({ text: "no flow through this part, so it keeps heating up", fix: "Open the valves and switch the pump on. Both ends must lead on: from a supply or pump, and back to a return, tank or the pump." });
      if (e.t === "cyl" && sim.floor != null && e._n.some((i, k) => (!k || e.act !== "single") && nodes[i].p < sim.floor)) w.push("the load moves the piston faster than liquid flows in, so a cavity forms: throttle the outflow with a speed controller or use a larger pump");
      if (e.t === "accu" && (nodes[e._n[0]].p + 1.01325) * 1e3 > 4 * e.ppre) w.push(`the gas is compressed to less than a quarter: choose a higher precharge (now ${fmtBarG(e.ppre / 1e3 - 1.01325)}), a bladder may be damaged`);
      w.push(e.t === "lpump" && curveWarn(e, nodes[e._n[1]].p - nodes[e._n[0]].p, fl.rho));
      if (e.t === "lpump" && e.on && e.kind !== "positive" && nodes[e._n[0]].p - nodes[e._n[1]].p > 0.02) w.push({ text: "the pressure before the pump alone drives more than its max. flow: the pump slows the flow instead of raising the pressure", fix: "Leave the pump out, feed it from an open tank instead of a supply under pressure, or choose one with a larger max. flow." });
      if (u2.sat && e._n.some((i) => nodes[i].T < u2.d.Tt)) w.push({ text: `below the freezing point (${fmtNum(u2.d.Tt)} °C) – solid state is not calculated`, state: "limit" });
      const D = e.t === "pipe" || e.t === "radiator" ? e.dmm / 1e3 : e.t === "lpart" && !sheet(e) ? e.dch / 1e3 : 0;
      if (D && e._Q) {
        const v = tubeState(e._Q, D, fl).v;
        if (v > 3) w.push({ fix: "Use a larger inner diameter or less flow; aim for 1–3 m/s in hoses.", text: `velocity ${v.toFixed(1)} m/s > 3 m/s (erosion, noise, pressure surges); ⌀${Math.ceil(D * 1e3 * Math.sqrt(v / 3))} mm would bring it below 3 m/s` });
      }
      setWarn(e, ...w);
    }
    const Tm = nodes.reduce((a, x) => a + x.T, 0) / n;
    if (dt > 0 && u2.sat && Math.abs(Tm - sim.propT) > 0.5) sim.propT = Tm;
  }

  // src/core/properties.ts
  var K02 = 273.15;
  var hasPh = (key) => !!(SUBSTANCES[key] && SUBSTANCES[key].d && SUBSTANCES[key].d.ph);
  var tab = (key) => {
    const q = SUBSTANCES[key].d.ph;
    if (!q.dl) {
      for (const [k, v] of Object.entries(q)) if (Array.isArray(v)) q[k] = Float64Array.from(v);
      q.l0 = Math.log(q.p0);
      q.n = q.T.length;
      q.ny = q.gT.length / q.n;
      q.dl = (Math.log(q.p1) - q.l0) / (q.n - 1);
    }
    return q;
  };
  var cub = (a, b, c, d, f) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  function at(A, u2, off, step2, n) {
    const i = Math.min(Math.max(Math.floor(u2), 0), n - 2), f = u2 - i, g = (k) => A[off + k * step2];
    const b = g(i), c = g(i + 1);
    return cub(i > 0 ? g(i - 1) : 3 * b - 3 * c + g(i + 2), b, c, i < n - 2 ? g(i + 2) : 3 * c - 3 * b + g(i - 1), f);
  }
  var idx = (q, p) => Math.min(Math.max((Math.log(p) - q.l0) / q.dl, 0), q.n - 1);
  var sat = (q, name, u2) => at(q[name], u2, 0, 1, q.n);
  function satPh(key, p) {
    const q = tab(key), c = q.c || (q.c = /* @__PURE__ */ new Map());
    let r = c.get(p);
    if (!r) {
      const u2 = idx(q, p);
      r = { u: u2, T: sat(q, "T", u2), hl: sat(q, "hl", u2), hv: sat(q, "hv", u2), rl: sat(q, "rl", u2), rv: sat(q, "rv", u2), sl: sat(q, "sl", u2), sv: sat(q, "sv", u2), hm: sat(q, "hm", u2) };
      if (c.size > 400) c.clear();
      c.set(p, r);
    }
    return r;
  }
  var clampP = (q, p) => Math.min(Math.max(p, q.p0), q.p1);
  function grid(q, name, u2, y) {
    const n = q.n, i = Math.min(Math.max(Math.floor(u2), 0), n - 2), f = u2 - i, r = (k) => at(q[name], y, k * q.ny, 1, q.ny);
    const b = r(i), c = r(i + 1);
    return cub(i > 0 ? r(i - 1) : 3 * b - 3 * c + r(i + 2), b, c, i < n - 2 ? r(i + 2) : 3 * c - 3 * b + r(i - 1), f);
  }
  function liqIndex(q, p, h) {
    const f = (u2) => sat(q, "hl", u2) + sat(q, "dh", u2) * (p - Math.exp(q.l0 + u2 * q.dl)) - h;
    let lo = 0, hi = idx(q, p), fl = f(0), fh = f(hi);
    if (fl >= 0) return 0;
    if (fh <= 0) return hi;
    return root(f, lo, hi, fl, fh, 1e-11);
  }
  function root(f, lo, hi, fl, fh, tol) {
    let side = 0, m = lo;
    for (let k = 0; k < 40 && hi - lo > 1e-13; k++) {
      m = hi - fh * (hi - lo) / (fh - fl);
      const v = f(m);
      if (Math.abs(v) < tol) return m;
      if (v < 0) {
        lo = m;
        fl = v;
        if (side < 0) fh /= 2;
        side = -1;
      } else {
        hi = m;
        fh = v;
        if (side > 0) fl /= 2;
        side = 1;
      }
    }
    return m;
  }
  function liquidH(q, p, T) {
    let a = 0, b = q.n - 1;
    while (b - a > 1) {
      const m = a + b >> 1;
      if (q.T[m] <= T) a = m;
      else b = m;
    }
    const u2 = root((x) => sat(q, "T", x) - T, a, b, q.T[a] - T, q.T[b] - T, 1e-12);
    return sat(q, "hl", u2) + sat(q, "dh", u2) * (p - Math.exp(q.l0 + u2 * q.dl));
  }
  var phCount = { n: 0 };
  function statePh(key, p, h) {
    phCount.n++;
    const q = tab(key), p0 = p;
    p = clampP(q, p);
    const r = stateIn(key, q, p, h);
    if (p0 !== p) r.rho *= p0 / p;
    return r;
  }
  function stateIn(key, q, p, h) {
    const s = satPh(key, p);
    if (h < s.hl) {
      const u2 = liqIndex(q, p, h);
      return { T: sat(q, "T", u2), rho: sat(q, "rl", u2) + sat(q, "dr", u2) * (p - Math.exp(q.l0 + u2 * q.dl)), x: 0, phase: "liquid", s, u: u2 };
    }
    if (h <= s.hv) {
      const x = (h - s.hl) / (s.hv - s.hl);
      return { T: s.T, rho: 1 / ((1 - x) / s.rl + x / s.rv), x, phase: "mix", s };
    }
    const y = Math.min((h - s.hv) / (s.hm - s.hv) * (q.ny - 1), q.ny - 1);
    let T = grid(q, "gT", s.u, y);
    if (h > s.hm) T += (h - s.hm) * (T - grid(q, "gT", s.u, y - 1)) * (q.ny - 1) / (s.hm - s.hv);
    return { T, rho: p * 100 / (grid(q, "gZ", s.u, y) * q.R * (T + K02)), x: 1, phase: "gas", s, y };
  }
  function entropyPh(key, p, h) {
    const q = tab(key);
    p = clampP(q, p);
    const a = statePh(key, p, h);
    if (a.phase === "liquid") return sat(q, "sl", a.u);
    if (a.phase === "mix") return a.s.sl + a.x * (a.s.sv - a.s.sl);
    const sv = grid(q, "gs", a.s.u, a.y) - q.R * Math.log(p);
    return sv + (h > a.s.hm ? (h - a.s.hm) / (a.T + K02) : 0);
  }
  function solveH(lo, hi, h, v, f, slope) {
    for (let k = 0; k < 60; k++) {
      const r = f(h) - v;
      if (r > 0) hi = h;
      else lo = h;
      let n = h - r * slope(h);
      if (!(n > lo && n < hi)) n = (lo + hi) / 2;
      if (Math.abs(n - h) < 1e-10) return n;
      h = n;
    }
    return h;
  }
  function hPs(key, p, v) {
    const s = satPh(key, clampP(tab(key), p));
    return solveH(s.hl - 3 * (s.hv - s.hl), s.hv + 3 * (s.hm - s.hv), v > s.sv ? s.hv + 1 : s.hl, v, (h) => entropyPh(key, p, h), (h) => statePh(key, p, h).T + K02);
  }
  function hPT(key, p, T) {
    const s = satPh(key, clampP(tab(key), p)), t = (h) => statePh(key, p, h).T;
    if (Math.abs(T - s.T) < 1e-9) return s.hl;
    if (T < s.T && T > tab(key).T[0]) return liquidH(tab(key), clampP(tab(key), p), T);
    const gas = T > s.T, sl = (h) => {
      const d = gas ? 0.01 : -0.01;
      return d / (t(h + d) - t(h));
    };
    return gas ? solveH(s.hv, s.hv + 3 * (s.hm - s.hv), s.hv + (T - s.T) * (s.hm - s.hv) / (tab(key).gT[tab(key).ny - 1] - tab(key).T[0]), T, t, sl) : solveH(s.hl - 3 * (s.hv - s.hl), s.hl, s.hl + (T - s.T) * 1.5, T, t, sl);
  }

  // src/core/phase.ts
  var SOFT = 1e-4;
  var SHELL = 60;
  var PA = 1.01325;
  var massFlow = (sim) => sim.two && !sim.boiled;
  var share2 = (s) => s.x <= 0 ? "liquid" : s.x >= 1 ? "vapour" : `boiling, ${fix(s.x * 100, s.x < 0.1 ? 1 : 0)} % vapour`;
  var visc = (key, s) => {
    const l = s.x < 1 ? satProp(key, "ml", s.T) : 0, v = s.x > 0 ? gasAt(key, s.T).mu : 0;
    return s.x <= 0 ? l : s.x >= 1 ? v : 1 / (s.x / v + (1 - s.x) / l);
  };
  function tubeFast(dp, D, L2, K, eps, fl) {
    const A = Math.PI * D * D / 4, a = K * fl.rho / 2, b = 32 * fl.mu * L2 / (D * D), Re = (v2) => fl.rho * v2 * D / fl.mu;
    let v = 2 * dp / (b + Math.sqrt(b * b + 4 * a * dp));
    if (Re(v) < 2e3) return v * A;
    for (let i = 0; i < 40; i++) {
      const n = Math.sqrt(2 * dp / (fl.rho * (fricF(Re(v), eps / D) * L2 / D + K)));
      if (Re(n) < 2400) break;
      if (Math.abs(n - v) < 1e-14 * n) return n * A;
      v = n;
    }
    return tubeQ(dp, D, L2, K, eps, fl);
  }
  function tubeM(key, a, pb, D, L2, K, eps, h) {
    const dp = a.p - pb;
    if (!(dp > 0)) return 0;
    const pe = Math.max(pb, a.p * 0.45 * a.vol);
    const s = statePh(key, (a.p + pe) / 2, h == null ? a.h : h), fl = { rho: s.rho, mu: visc(key, s) };
    const d = a.p - pe, e = d + SOFT;
    return tubeFast(e * 1e5, D, L2, K, eps, fl) * s.rho * d / e;
  }
  function kvM(Kv, a, pb) {
    const dp = a.p - pb;
    if (!(dp > 0) || !(Kv > 0)) return 0;
    const r = Math.min(dp / a.p, 1 - 0.3 * a.vol), Y = 1 - a.vol * Math.min(r, 0.7) / 2.1, d = r * a.p;
    return Kv / 3600 * Y * d * Math.sqrt(1e3 * a.rho / (d + SOFT));
  }
  var kvK = (d, K) => 3600 * Math.PI * d * d / 4 * Math.sqrt(200 / K);
  function march(key, p, h, m, Tm, UA) {
    if (!(m > 0) || !(UA > 0)) return h;
    const s = satPh(key, Math.max(p, 0));
    let a = 1;
    for (let g = 0; g < 6 && a > 1e-12; g++) {
      const st = statePh(key, p, h), heat = Tm > st.T;
      if (Math.abs(Tm - st.T) < 1e-9) break;
      const e = 1e-7;
      if (h >= s.hl - e && h <= s.hv + e && !(heat && h >= s.hv - e) && !(!heat && h <= s.hl + e)) {
        const end = heat ? s.hv : s.hl, need = m * (end - h) / (UA * (Tm - s.T));
        if (need >= a) return h + UA * a * (Tm - s.T) / m;
        a -= need;
        h = end;
        continue;
      }
      const gas = h >= s.hv - e, cross = gas ? Tm < s.T : Tm > s.T;
      const hE = cross ? gas ? s.hv : s.hl : hPT(key, p, Tm), TE = cross ? s.T : Tm;
      if (Math.abs(TE - st.T) < 1e-7) {
        h = hE;
        if (cross) continue;
        break;
      }
      const c = Math.max((hE - h) / (TE - st.T), 1e-6);
      if (cross) {
        const need = m * c / UA * Math.log((st.T - Tm) / (s.T - Tm));
        if (need <= a) {
          h = hE;
          a -= need;
          continue;
        }
      }
      return h + c * (Tm - st.T) * (1 - Math.exp(-UA * a / (m * c)));
    }
    return h;
  }
  function marchPart(key, p, h, m, e, Tm) {
    const D = e.dch / 1e3, N = 12, Rc = Math.max(e.Rc, 0), pr = p / SUBSTANCES[key].d.pc;
    let UA = 0;
    for (let i = 0; i < N; i++) {
      const st = statePh(key, p, h), hc = alpha(key, st, m, D, e.Lch, pr), u2 = 1 / (1 / (hc * Math.PI * D * e.Lch) + Rc) / 1e3;
      UA += u2 / N;
      h = march(key, p, h, m, Tm, u2 / N);
    }
    e._UAk = UA;
    return h;
  }
  function alpha(key, st, m, D, L2, pr) {
    const liq = () => {
      const f = liquidAt(key, st.T);
      return channelHA(D, L2, m / f.rho * 1e3, f).h;
    };
    const gas = () => {
      const g = gasAt(key, st.T), mu = g.mu, cp = g.g / (g.g - 1) * 8314.46 / g.M;
      return channelHA(D, L2, m / st.rho * 1e3, { rho: st.rho, mu, cp, k: mu * cp / 0.75 }).h;
    };
    if (st.x <= 0) return liq();
    if (st.x >= 1) return gas();
    const x = st.x, tp = liq() * ((1 - x) ** 0.8 + 3.8 * x ** 0.76 * (1 - x) ** 0.04 / pr ** 0.38);
    return x > 0.9 ? tp + (gas() - tp) * (x - 0.9) / 0.1 : tp;
  }
  function implicitT(T02, C, dt, Pin, g, Ta, q) {
    const c = dt > 0 ? C / dt : 1e9, f = (T) => c * (T - T02) - Pin - g * (Ta - T) + q(T);
    let a = T02, fa = f(a), b = a - fa / (c + g + 1e-3) || a + 0.01, fb = f(b);
    for (let k = 0; k < 25 && Math.abs(b - a) > 1e-11 && fb !== fa; k++) {
      const n = b - fb * (b - a) / (fb - fa);
      a = b;
      fa = fb;
      b = isFinite(n) ? n : b;
      fb = f(b);
    }
    return b;
  }
  var tube = [P("dmm", "Tube inner diameter", "mm", 6), P("lm", "Tube length", "m", 8)];
  var hxVol = (e) => Math.PI * (e.dmm / 1e3) ** 2 / 4 * e.lm;
  TYPES.compressor = {
    only: "phase",
    name: "Compressor",
    n: 2,
    toggle: "on",
    pump: true,
    params: [
      P("disp", "Displacement", "cm³", 5),
      P("rpm", "Speed", "1/min", 2900),
      P("c", "Dead volume", "% of displacement", 3, { hint: "Lowers the flow at a high pressure ratio. Small hermetic compressors: about 5 %, which also covers leakage and warm suction gas. Adjust it until the cooling power agrees with the datasheet." }),
      P("eta", "Isentropic efficiency", "%", 60, { hint: "Ideal power divided by real power, incl. motor when its heat goes into the refrigerant. Small hermetic compressors: 40–55 %, below 4 cm³ often only 25–35 %. Adjust it until the power agrees with the datasheet." }),
      P("on", "Running", "", true, { type: "bool" })
    ],
    desc: "Piston compressor: volume flow = displacement × speed × volumetric efficiency (gas expanding from the dead volume). The power is the isentropic power divided by the efficiency; all of it heats the vapour. It sucks vapour from its shell, where liquid collects. Drawn from suction to discharge; a stopped compressor is closed.",
    two(e, a, b, c) {
      if (!e.on) return { m: 0, h: a.h };
      const rho = Math.min(a.rho, a.s.rv);
      if (b.p <= a.p) return { m: e.disp * 1e-6 * e.rpm / 60 * rho, h: a.h };
      const pm = 0.95 * SUBSTANCES[c.key].d.ph.p1, off = clamp((pm - b.p) / (0.05 * pm), 0, 1);
      const h2 = hPs(c.key, Math.min(b.p, pm), entropyPh(c.key, a.p, a.h)), r = statePh(c.key, b.p, h2), r2 = Math.min(r.rho, r.s.rv);
      const lam = off * clamp(1 - e.c / 100 * (r2 / rho - 1), 0, 1);
      return { m: e.disp * 1e-6 * e.rpm / 60 * lam * rho, h: a.h + (h2 - a.h) / clamp(e.eta / 100, 0.05, 1), lam };
    },
    check(e, a, sim, b) {
      if (e.on && b.p > 0.9 * SUBSTANCES[sim.sub].d.ph.p1) return "high-pressure limit reached – outlet closed, too little cooling at the condenser or too much filling";
      return e.on && a.x < 0.9 && e._m > 0 ? { text: "liquid reaches the compressor – more superheat needed (larger evaporator, less filling or a smaller valve)", fix: "Use less filling, a larger evaporator or an expansion valve with more superheat." } : "";
    },
    label(e) {
      return `${fmtNum(e.disp)} cm³ · ${fmtNum(e.rpm)}/min`;
    },
    info(e, pa, pb, Q, c) {
      const r = e._r || {};
      return [
        ["State", e.on ? "running" : "off"],
        ["Pressure ratio", fmtNum((pb + PA) / Math.max(pa + PA, 1e-6))],
        ["Power", fmtW((r.w || 0) * 1e3)],
        ["Discharge temperature", r.m > 0 ? fmtT(r.Tout) : "—"],
        ["Volumetric efficiency", r.lam ? Math.round(r.lam * 100) + " %" : "—"]
      ].concat(copRows(c.sim, e));
    }
  };
  function copRows(sim, e) {
    if (!sim || !sim.two || !e._n) return [];
    const g = sim._comp, w = sum(sim, (x) => x.t === "compressor" && g[x._n[0]] === g[e._n[0]] ? x._r.w : 0);
    const q = sum(sim, (x) => ["evaporator", "lpart"].includes(x.t) && g[x._n[0]] === g[e._n[0]] ? Math.max(x._r.q, 0) : 0);
    return w > 0 && q > 0 ? [["Cooling power of the circuit", fmtW(q * 1e3)], ["COP (cooling power / compressor power)", fix(q / w, 2)]] : [];
  }
  var sum = (sim, f) => sim.parts.reduce((s, x) => s + (x._off || !x._r ? 0 : f(x) || 0), 0);
  function hxFlow(e, a, b, c, Tm) {
    const m = tubeM(c.key, a, b.p, e.dmm / 1e3, e.lm, 0, 15e-7, e._hm != null ? (a.h + e._hm) / 2 : a.h);
    return { m, h: march(c.key, (a.p + b.p) / 2, a.h, m, Tm, e.UA / 1e3) };
  }
  var hxStill = (e, a, b, Tm) => {
    const w = e.UA / 2e3 / (1 + ((e._m || 0) * 1e6 / Math.max(e.UA, 1e-9)) ** 2);
    return [w * (Tm - a.T), w * (Tm - b.T)];
  };
  var hxInfo = (e, Tm) => {
    const r = e._r || {};
    return [["Heat to the refrigerant", fmtW((r.q || 0) * 1e3)], ["Medium temperature", fmtT(Tm)], ["Refrigerant in → out", fmtT(r.Tin) + " → " + fmtT(r.Tout)], ["State at the outlet", r.out || "—"]];
  };
  var mediumT = (e, c) => e.Tm == null ? c.Tamb : e.Tm;
  TYPES.condenser = {
    only: "phase",
    name: "Condenser",
    n: 2,
    params: [
      P("UA", "Heat transfer U·A", "W/K", 25, { hint: "Heat per kelvin between the refrigerant and the air or water. Household refrigerator: 10–20 W/K." }),
      P("Tm", "Air / water temperature", "°C", null, { type: "optnum", hint: "Empty: the temperature of the surroundings." })
    ].concat(tube),
    desc: "Heat exchanger that gives heat to air or water of constant temperature: vapour cools down, condenses and is subcooled. One value of U·A for all zones.",
    vol: hxVol,
    UAends: true,
    two(e, a, b, c) {
      const Tm = mediumT(e, c), r = hxFlow(e, a, b, c, Tm);
      r.still = hxStill(e, a, b, Tm);
      return r;
    },
    label(e) {
      return `${fmtNum(e.UA)} W/K`;
    },
    info(e, pa, pb, Q, c) {
      return hxInfo(e, mediumT(e, c));
    }
  };
  var MEDIA = { space: { name: "Cooled compartment (its temperature is calculated)" }, fixed: { name: "Air / water of constant temperature" } };
  var evaporator = {
    only: "phase",
    name: "Evaporator",
    n: 2,
    params: [
      P("UA", "Heat transfer U·A", "W/K", 20, { hint: "Heat per kelvin between the refrigerant and what is cooled. Household refrigerator: 5–15 W/K." }),
      P("med", "It cools", "", "space", { type: "enum", opts: MEDIA }),
      P("Tm", "Air / water temperature", "°C", null, { type: "optnum", hint: "Empty: the temperature of the surroundings." }),
      P("T0", "Compartment: temperature at the start", "°C", null, { type: "optnum", hint: "Empty: the temperature of the surroundings." }),
      P("C", "Compartment: heat capacity", "kJ/K", 20, { hint: "Air, walls and contents: 1 kg of water or food ≈ 4 kJ/K." }),
      P("UAi", "Compartment: heat gain through the insulation", "W/K", 1.5),
      P("load", "Compartment: heat load", "W", 0)
    ].concat(tube),
    state: { T: null },
    desc: "Heat exchanger that takes heat from a cooled compartment or from air / water: the refrigerant evaporates and is superheated. The compartment has a heat capacity, a heat load and gains heat from the surroundings through its insulation.",
    vol: hxVol,
    UAends: true,
    reset(e) {
      e.T = null;
    },
    T: (e, c) => e.med === "fixed" ? mediumT(e, c) : e.T == null ? e.T0 == null ? c.Tamb : e.T0 : e.T,
    two(e, a, b, c) {
      let r, Tm = this.T(e, c);
      const run = (T) => {
        r = hxFlow(e, a, b, c, T);
        r.still = hxStill(e, a, b, T);
        return r.m * (r.h - a.h) + r.still[0] + r.still[1];
      };
      if (e.med === "fixed") run(Tm);
      else {
        Tm = implicitT(Tm, e.C, c.dt, e.load / 1e3, e.UAi / 1e3, c.Tamb, run);
        run(Tm);
      }
      r.T = Tm;
      return r;
    },
    accept(e, r) {
      if (e.med !== "fixed") e.T = r.T;
    },
    label(e) {
      return `${fmtNum(e.UA)} W/K`;
    },
    info(e, pa, pb, Q, c) {
      const i = hxInfo(e, this.T(e, c));
      if (e.med !== "fixed") i[1][0] = "Compartment temperature";
      return i;
    }
  };
  TYPES.evaporator = evaporator;
  var txv = {
    only: "phase",
    name: "Expansion valve (thermostatic)",
    n: 2,
    params: [P("dia", "Bore when fully open", "mm", 0.5), P("sh", "Opens above a superheat of", "K", 4), P("band", "Fully open after further", "K", 6), P("tau", "Response time of the bulb", "s", 20)],
    state: { f: 0.3 },
    desc: "Expansion valve that keeps the superheat at the compressor inlet: it opens when the suction vapour is warmer above its boiling point and closes when liquid comes near. The bulb sits at the inlet of the compressor in the same circuit. For a fixed throttle or capillary use a datasheet valve, an orifice or a thin pipe.",
    two(e, a, b, c) {
      return { m: kvM(kvK(e.dia / 1e3 * Math.sqrt(clamp(e.f, 1e-3, 1)), 2.04), a, b.p), h: a.h };
    },
    superheat(e, sim, st) {
      const g = sim._comp, k = sim.parts.find((x) => x.t === "compressor" && !x._off && g[x._n[0]] === g[e._n[0]]);
      return k ? st[k._n[0]].T - st[k._n[0]].s.T : null;
    },
    next(e, f0, sh, dt) {
      return sh == null ? f0 : f0 + (clamp((sh - e.sh) / Math.max(e.band, 0.1), 0.02, 1) - f0) * (1 - Math.exp(-dt / Math.max(e.tau, 0.1)));
    },
    check(e) {
      return e._sh == null ? "no compressor in this circuit: the opening stays as it is" : "";
    },
    label(e) {
      return `${fmtNum(e.dia)} mm · ${fmtNum(e.sh)} K`;
    },
    info(e) {
      return [["Opening", Math.round(e.f * 100) + " %"], ["Superheat at the compressor", e._sh == null ? "—" : fix(e._sh, 1) + " K"]].concat(hInfo(e));
    }
  };
  TYPES.txv = txv;
  var SEP = { liquid: { name: "Liquid leaves first (receiver)" }, gas: { name: "Vapour leaves first (suction accumulator)" }, mix: { name: "Mixture (no separation)" } };
  var receiver = {
    only: "phase",
    name: "Receiver / filling",
    n: 1,
    params: [
      P("V", "Volume", "l", 0.3),
      P("fill", "Filling of the circuit", "g", 150, { hint: "Mass of the substance in the closed circuit, used at Reset. Set it to 0 if another receiver holds the filling." }),
      P("sep", "What leaves", "", "liquid", { type: "enum", opts: SEP })
    ],
    desc: "Vessel with the filling of a closed circuit. At Reset the circuit is at the temperature of the surroundings: the lines hold vapour, the rest is liquid in the vessel. As a receiver behind the condenser it lets only liquid pass while there is some.",
    vol: (e) => e.V / 1e3,
    label(e) {
      return `${fmtNum(e.V)} l · ${fmtNum(e.fill)} g`;
    },
    info1(e, s) {
      return [["Liquid level", Math.round((1 - s.vol) * 100) + " %"], ["State", share2(s)], ["Mass in the vessel", fmtNum(s.rho * e.V) + " g"]];
    }
  };
  TYPES.receiver = receiver;
  var hInfo = (e) => {
    const r = e._r;
    return r ? [["In", r.inn || "—"], ["Out", r.out || "—"]] : [];
  };
  var pipeTwo = (D, L2, K, eps) => (e, a, b, c) => ({ m: tubeM(c.key, a, b.p, D(e), L2(e), K(e), eps(e)), h: a.h });
  var kvTwo = (kv3) => (e, a, b) => ({ m: kvM(kv3(e), a, b.p), h: a.h });
  pipe.vol = (e) => Math.PI * (e.dmm / 1e3) ** 2 / 4 * e.lm;
  pipe.two = pipeTwo((e) => e.dmm / 1e3, (e) => e.lm, (e) => pipe.Kt(e), (e) => (e.rough == null ? 15e-4 : e.rough) / 1e3);
  valve.two = (e, a, b, c) => e.open ? pipeTwo((x) => x.dmm / 1e3, (x) => x.lmm / 1e3, (x) => x.K + (x.angle ? 1.5 : 0), () => 15e-7)(e, a, b, c) : { m: 0, h: a.h };
  orifice.two = kvTwo((e) => kvK(e.dia / 1e3, 2.7));
  needle.two = kvTwo((e) => kvK(Math.sqrt(4 * Math.max(e.amax, 0) * clamp(e.open, 0, 100) / 100 / Math.PI) / 1e3, 2.7));
  cvalve.two = kvTwo((e) => e.open ? opening(e) * liqKv(e) : 0);
  TYPES.lflow.two = (e, a, b) => ({ m: (a.p - b.p) * a.rho, h: a.h });
  var lpumpFlow = TYPES.lpump.flow;
  TYPES.lpump.two = (e, a, b, c) => {
    const fl = { rho: c.fwd ? a.rho : b.rho }, q = lpumpFlow(e, c.fwd ? a.p : b.p, c.fwd ? b.p : a.p, { fluid: fl }) * (1 - (c.fwd ? a : b).vol) ** 2;
    const m = q * 1e-3 * a.rho * (c.fwd ? 1 : -1);
    return { m: Math.max(m, 0), h: a.h + Math.max(b.p - a.p, 0) * 100 / a.rho };
  };
  TYPES.lpump.check = (e, a, _, b) => e.on && a.vol > 0.01 ? { text: "vapour in the pump inlet – cavitation, delivery reduced", fix: "Raise the suction pressure or keep the liquid colder." } : curveWarn(e, b.p - a.p, a.rho);
  TYPES.lpart.vol = (e) => Math.PI * (e.dch / 1e3) ** 2 / 4 * e.Lch;
  TYPES.lpart.two = (e, a, b, c) => {
    const m = tubeM(c.key, a, b.p, e.dch / 1e3, e.Lch, e.K, e.eps / 1e3, e._hm != null ? (a.h + e._hm) / 2 : a.h), p = (a.p + b.p) / 2;
    let h = a.h;
    const q = (T2) => {
      h = marchPart(c.key, p, a.h, m, e, T2);
      return m * (h - a.h);
    };
    const T = implicitT(e.T == null ? e.T0 : e.T, e.m * (SOLIDS[e.mat] || SOLIDS.al).c / 1e3, c.dt, e.P / 1e3, e.hamb / 1e3, c.Tamb, q);
    q(T);
    return { m, h, T };
  };
  TYPES.lpart.accept = (e, r) => {
    e.T = r.T;
    e._UA = e._UAk * 1e3;
    e._Tin = r.Tin;
    e._Tout = r.Tout;
    e._Qh = r.q * 1e3;
  };
  for (const t of ["compressor", "lpump"]) TYPES[t].oneWay = true;
  function infoTwo(e, pa, pb, sim) {
    const r = e._r || {}, T = TYPES[e.t], own = T.only === "phase" ? T.info(e, pa, pb, e._Q, sim.ctx) : [];
    const D = e.t === "pipe" ? e.dmm : e.t === "lpart" ? e.dch : 0;
    const rows = e.t === "lpart" ? [["Part temperature", fmtT(e.T)], ["Heat to the fluid", fmtW((r.q || 0) * 1e3)], ["UA", fmtNum(e._UA || 0) + " W/K"]] : e.t === "lpump" ? [["State", e.on ? "running" : "off"]] : T.toggle === "open" && e.sw !== false ? [["State", e.open ? "open" : "closed"]] : [];
    if (!own.length || e.t === "txv") rows.push(["Δp", fmtBar(Math.abs(pa - pb))]);
    if (!own.length) rows.push(...hInfo(e));
    if (D && r.rho) rows.push(["Velocity", fix(r.m / r.rho / (Math.PI * (D / 1e3) ** 2 / 4), 2) + " m/s (inlet)"]);
    return rows.concat(own);
  }
  function results(e, sim) {
    const r = e._r;
    if (!r) return [];
    if (e.t === "compressor") return [["power", r.w * 1e3, "W"], ...copRows(sim, e).filter((x) => /COP/.test(x[0])).map((x) => ["COP of the circuit", x[1], ""])];
    if (e.t === "condenser") return [["heat given off", -r.q * 1e3, "W"]];
    if (e.t === "evaporator") return [["cooling power", r.q * 1e3, "W"]];
    return [];
  }
  function mk(key, p, h) {
    const s = statePh(key, p, h);
    s.p = p;
    s.h = h;
    s.vol = s.phase === "mix" ? s.x * s.rho / s.s.rv : s.x;
    return s;
  }
  function outState(key, s, sep) {
    if (!sep || sep === "mix" || s.phase !== "mix") return s;
    const w = clamp((sep === "liquid" ? 1 - s.vol : s.vol) / 0.02, 0, 1);
    return mk(key, s.p, s.h + w * ((sep === "liquid" ? s.s.hl : s.s.hv) - s.h));
  }
  function evalEl(e, sa, sb, oa, ob, c) {
    const T = TYPES[e.t], fwd = T.oneWay || sa.p >= sb.p;
    c.fwd = fwd;
    const r = fwd ? T.two(e, oa, sb, c) : T.two(e, ob, sa, c), up = fwd ? oa : ob;
    return { m: fwd ? r.m : -r.m, ha: fwd ? up.h : r.h, hb: fwd ? r.h : up.h, qa: r.still ? r.still[fwd ? 0 : 1] : 0, qb: r.still ? r.still[fwd ? 1 : 0] : 0, r, up };
  }
  var calc = (e) => !e._off && TYPES[e.t].two && e._n && e._n.length === 2 && e._n[0] !== e._n[1];
  function init(sim, mode) {
    const { nodes } = sim.net, n = nodes.length, key = sim.sub, d = SUBSTANCES[key].d, ph = d.ph;
    sim._comp = nodes.map((_, i) => i);
    const find = (i) => {
      while (sim._comp[i] !== i) i = sim._comp[i];
      return i;
    };
    for (const e of sim.parts) if (calc(e)) sim._comp[find(e._n[0])] = find(e._n[1]);
    sim._comp = nodes.map((_, i) => find(i));
    for (const x of nodes) {
      x.Vm = 2e-6;
      x.sep = null;
    }
    for (const e of sim.parts) if (!e._off && TYPES[e.t].vol && e._n) for (const i of e._n) nodes[i].Vm += TYPES[e.t].vol(e) / e._n.length;
    for (const e of sim.parts) if (e.t === "receiver" && !e._off) nodes[e._n[0]].sep = e.sep;
    for (const e of sim.parts) if (e.t === "compressor" && !e._off) {
      const x = nodes[e._n[0]];
      x.Vm += SHELL * e.disp * 1e-6;
      if (!x.sep) x.sep = "gas";
    }
    for (const x of nodes) if (x.fixed != null) x.h = hPT(key, Math.max(x.fixed + PA, ph.p0), Math.max(x.fixedT, d.Tt));
    const sigs = /* @__PURE__ */ new Set();
    for (let g = 0; g < n; g++) {
      const ids = nodes.map((_, i) => i).filter((i) => sim._comp[i] === g), src = ids.filter((i) => nodes[i].fixed != null), open = ids.filter((i) => nodes[i].fixed == null);
      const rec2 = sim.parts.filter((e) => e.t === "receiver" && !e._off && sim._comp[e._n[0]] === g), Vt = open.reduce((a, i) => a + nodes[i].Vm, 0);
      const sig = src.length || !open.length ? "" : [ids.length, Vt.toExponential(6), rec2.map((e) => e.fill).join()].join("|");
      sigs.add(sig);
      if (mode === "keep" || mode === "edit" && (!sig || sim._sigs && sim._sigs.has(sig))) {
        for (const i of open) if (nodes[i].h == null) nodes[i].h = hPT(key, nodes[i].p + PA, nodes[i].T);
        continue;
      }
      if (src.length) {
        const p2 = src.reduce((a, i) => a + nodes[i].fixed, 0) / src.length, s2 = nodes[src.reduce((a, i) => nodes[i].fixed > nodes[a].fixed ? i : a)];
        for (const i of open) {
          nodes[i].p = p2;
          nodes[i].h = s2.h;
        }
        continue;
      }
      const T = clamp(sim.Tamb, d.Tt + 0.01, ph.T[ph.T.length - 1]), p = psat(key, T), s = satPh(key, p), hOf = (r) => s.hl + (s.hv - s.hl) * clamp((1 / clamp(r, s.rv, s.rl) - 1 / s.rl) / (1 / s.rv - 1 / s.rl), 0, 1);
      const M = rec2.length ? rec2.reduce((a, e) => a + Math.max(e.fill, 0), 0) / 1e3 : 0.25 * Vt * s.rl;
      const rn = [...new Set(rec2.map((e) => e._n[0]))], Vr = rn.reduce((a, i) => a + nodes[i].Vm, 0), rr = Vr ? (M - s.rv * (Vt - Vr)) / Vr : 0;
      if (M < s.rv * Vt || sim.Tamb > T) {
        let lo = ph.p0, hi = Math.min(p, ph.p1);
        for (let k = 0; k < 40; k++) {
          const m = (lo + hi) / 2;
          if (statePh(key, m, hPT(key, m, sim.Tamb)).rho * Vt < M) lo = m;
          else hi = m;
        }
        for (const i of open) {
          nodes[i].p = lo - PA;
          nodes[i].h = hPT(key, lo, sim.Tamb);
        }
        continue;
      }
      for (const i of open) {
        nodes[i].p = p - PA;
        nodes[i].h = hOf(rr > 0 && rr < 0.95 * s.rl ? rn.includes(i) ? rr : s.rv : M / Vt);
      }
    }
    store(sim, nodes.map((x) => mk(key, x.p + PA, x.h)));
    sim._sigs = sigs;
    sim._groups = null;
    evaluate(sim, 0);
  }
  function store(sim, st) {
    sim._st = st;
    sim.net.nodes.forEach((x, i) => {
      x.p = st[i].p - PA;
      x.h = st[i].h;
      x.T = st[i].T;
      x.x = st[i].x;
    });
  }
  var ctxOf = (sim, dt) => ({ key: sim.sub, Tamb: sim.Tamb, dt, fwd: true });
  function evaluate(sim, dt, only) {
    const key = sim.sub, st = sim._st, nodes = sim.net.nodes, out = st.map((s, i) => outState(key, s, nodes[i].sep)), c = ctxOf(sim, dt);
    for (const e of only || sim.parts) {
      if (!calc(e)) {
        e._Q = 0;
        e._m = 0;
        e._r = null;
        continue;
      }
      const [a, b] = e._n, r = evalEl(e, st[a], st[b], out[a], out[b], c), x = r.r, m = x.m;
      const o = mk(key, r.m >= 0 ? st[b].p : st[a].p, x.h);
      e._m = r.m;
      e._Q = r.m / r.up.rho * 1e3;
      e._r = Object.assign(x, { q: m * (x.h - r.up.h) + r.qa + r.qb, w: m * (x.h - r.up.h), Tin: r.up.T, hin: r.up.h, Tout: o.T, rho: r.up.rho, inn: `${fmtT(r.up.T)}, ${share2(r.up)}`, out: `${fmtT(o.T)}, ${share2(o)}` });
    }
  }
  function solve(sim, G, s0, dt, guess) {
    const nodes = sim.net.nodes, key = sim.sub, c = ctxOf(sim, dt), { els, ix } = G;
    const pos = new Map(ix.map((i, k) => [i, 2 * k])), N = 2 * ix.length;
    if (!N) return s0;
    const vary = (s, i, dp, dh) => {
      const x = mk(key, s.p + dp, s.h + dh);
      return [x, outState(key, x, nodes[i].sep)];
    };
    const hr = s0.map((s) => s.h);
    const sto = (i, s) => {
      const V = nodes[i].Vm / dt;
      return [V * (s.rho - s0[i].rho), V * (s.rho * (s.h - hr[i]) - s.p * 100 + s0[i].p * 100)];
    };
    const residual = (st2, out2, J) => {
      const R = new Float64Array(N);
      for (const i of ix) {
        const k = pos.get(i), r = sto(i, st2[i]);
        R[k] = r[0];
        R[k + 1] = r[1];
        if (J) {
          const dp = st2[i].p * 1e-8, dh = 1e-4, a = sto(i, vary(st2[i], i, dp, 0)[0]), b = sto(i, vary(st2[i], i, 0, dh)[0]);
          for (const j of [0, 1]) {
            J[k + j][k] += (a[j] - r[j]) / dp;
            J[k + j][k + 1] += (b[j] - r[j]) / dh;
          }
        }
      }
      for (const e of els) {
        const [a, b] = e._n, ka = pos.get(a), kb = pos.get(b);
        const f = (sa, oa, sb, ob) => {
          const r = evalEl(e, sa, sb, oa, ob, c);
          return [r.m, r.m * (r.ha - hr[a]) - r.qa, -r.m, -r.m * (r.hb - hr[b]) - r.qb];
        };
        const add = (g) => {
          if (ka != null) {
            R[ka] += g[0];
            R[ka + 1] += g[1];
          }
          if (kb != null) {
            R[kb] += g[2];
            R[kb + 1] += g[3];
          }
        };
        const addJ = (J2, g, w, col) => {
          if (ka != null) {
            J2[ka][col] += g[0] / w;
            J2[ka + 1][col] += g[1] / w;
          }
          if (kb != null) {
            J2[kb][col] += g[2] / w;
            J2[kb + 1][col] += g[3] / w;
          }
        };
        const r0 = f(st2[a], out2[a], st2[b], out2[b]);
        add(r0);
        if (!J) continue;
        const down = r0[0] > 0 ? b : r0[0] < 0 ? a : -1;
        for (const [i, k, first] of [[a, ka, true], [b, kb, false]]) if (k != null) for (const j of [0, 1]) {
          if (j && i === down && !TYPES[e.t].UAends) continue;
          const w = j ? 1e-4 : st2[i].p * 1e-8, [s, o] = vary(st2[i], i, j ? 0 : w, j ? w : 0);
          const r = first ? f(s, o, st2[b], out2[b]) : f(st2[a], out2[a], s, o);
          addJ(J, r.map((x, q2) => x - r0[q2]), w, k + j);
        }
      }
      return R;
    };
    const norm = (R) => {
      let s = 0;
      for (let k = 0; k < N; k += 2) s += R[k] * R[k] * 4e4 + R[k + 1] * R[k + 1];
      return Math.sqrt(s);
    };
    const q = SUBSTANCES[key].d.ph;
    let st = guess || s0, out = st.map((s, i) => outState(key, s, nodes[i].sep));
    for (let it = 0; it < 16; it++) {
      if (phCount.n > sim._limit) return null;
      const J = Array.from({ length: N }, () => new Float64Array(N)), R = residual(st, out, J), r0 = norm(R);
      if (!isFinite(r0)) return null;
      for (let k = 0; k < N; k++) {
        for (let l = 0; l < N; l += 2) J[k][l] *= st[ix[l / 2]].p;
      }
      const d = solveLinear(J, Float64Array.from(R, (x) => -x));
      let big = 1;
      for (let k = 0; k < N; k += 2) big = Math.max(big, Math.abs(d[k]) / 0.5, Math.abs(d[k + 1]) / 100);
      if (!isFinite(big)) return null;
      const small = d.reduce((m, x, k) => Math.max(m, k % 2 ? Math.abs(x) / 100 : Math.abs(x)), 0) < 1e-6;
      let lam = 1 / big, best = null, bn = Infinity;
      for (let t = 0; t < 7; t++, lam /= 2) {
        const s1 = st.slice();
        for (const i of ix) {
          const k = pos.get(i);
          s1[i] = mk(key, clamp(st[i].p * (1 + lam * d[k]), q.p0 * 0.01, q.p1 * 5), st[i].h + lam * d[k + 1]);
        }
        const o1 = s1.map((s, i) => outState(key, s, nodes[i].sep)), r1 = norm(residual(s1, o1, null));
        if (r1 < bn) {
          bn = r1;
          best = [s1, o1];
        }
        if (small || r1 < r0 * (1 - 0.1 * lam)) break;
      }
      if (!best) return null;
      [st, out] = best;
      if (small || bn < 1e-9) return st;
    }
    return null;
  }
  function solveValves(sim, G, dt) {
    const X = G.els.filter((e) => e.t === "txv"), f0 = X.map((e) => e.f), T = txv;
    let s = solve(sim, G, sim._st, dt);
    if (!s) return null;
    const B = X.map((e) => ({ lo: 0.02, hi: 1, sl: e._sl || -2 }));
    for (let k = 0; k < 14 && X.length; k++) {
      let done = true;
      X.forEach((e, i) => {
        const b = B[i], g = T.next(e, f0[i], T.superheat(e, sim, s), dt) - e.f;
        if (Math.abs(g) < 3e-4) return;
        if (b.g != null && Math.abs(e.f - b.f) > 1e-9) {
          const sl = (g - b.g) / (e.f - b.f);
          if (sl < -0.5) e._sl = b.sl = sl;
        }
        b.f = e.f;
        b.g = g;
        if (g > 0) b.lo = Math.max(b.lo, e.f);
        else b.hi = Math.min(b.hi, e.f);
        if (b.hi - b.lo < 1e-4) return;
        let f = e.f - g / b.sl;
        if (!(f > b.lo && f < b.hi)) f = k < 2 && (f <= 0.02 || f >= 1) ? clamp(f, 0.02, 1) : (b.lo + b.hi) / 2;
        e.f = f;
        done = false;
      });
      if (done) break;
      s = solve(sim, G, sim._st, dt, s);
      if (!s) {
        X.forEach((e, i) => {
          e.f = f0[i];
        });
        return null;
      }
    }
    X.forEach((e) => {
      e._sh = T.superheat(e, sim, s);
    });
    return s;
  }
  function advance(sim, G, dt) {
    const s = solveValves(sim, G, dt);
    if (!s) return false;
    store(sim, s);
    evaluate(sim, dt, G.els);
    for (const e of G.els) {
      const T = TYPES[e.t];
      e._hm = e._r.h;
      if (T.accept) T.accept(e, e._r, dt, sim);
    }
    return true;
  }
  var WORK = 4e5;
  function step(sim, dt) {
    if (!sim._groups) sim._groups = groups(sim);
    for (const G of sim._groups) {
      sim._limit = phCount.n + WORK / G.hard;
      G.stuck = false;
      let left = dt, h = Math.min(dt, G.h || dt);
      while (left > dt * 1e-9) {
        h = Math.min(h, left);
        if (advance(sim, G, h)) {
          left -= h;
          G.h = h *= 2;
          continue;
        }
        G.h = h = Math.max(h / 4, 1e-7);
        if (phCount.n > sim._limit || h <= 1e-7) {
          G.stuck = true;
          break;
        }
      }
      G.hard = G.stuck ? Math.min(G.hard * 2, 8) : 1;
    }
  }
  function groups(sim) {
    const m = /* @__PURE__ */ new Map(), g = sim._comp, nodes = sim.net.nodes;
    for (const e of sim.parts) if (calc(e)) {
      const k = g[e._n[0]];
      if (!m.has(k)) m.set(k, { els: [], ix: nodes.map((_, i) => i).filter((i) => g[i] === k && nodes[i].fixed == null), h: 0, hard: 1 });
      m.get(k).els.push(e);
    }
    return [...m.values()];
  }
  function check(sim) {
    const d = SUBSTANCES[sim.sub].d, ph = d.ph, stuck = new Set((sim._groups || []).flatMap((g) => g.stuck ? g.els : []));
    for (const e of sim.parts) {
      if (e._off || !e._n || e.t === "wire") continue;
      const T = TYPES[e.t], w = [], st = e._n.map((i) => sim._st[i]);
      if (T.check) w.push(T.check(e, st[0], sim, st[1]));
      if (st.some((s) => s.p > ph.p1)) w.push({ text: `close to the critical pressure (${fmtNum(d.pc)} bar) – not calculated above`, state: "limit", fix: "Reduce the filling, improve the condenser (U·A, cooler air) or use a smaller compressor." });
      if (st.some((s) => s.p < ph.p0)) w.push({ text: `at the triple point (${fmtNum(d.Tt)} °C) – ice is not calculated`, state: "limit", fix: "Raise the pressure or the temperature at this point." });
      if (e.t === "lpart" && e.cool === "sheet") w.push("the datasheet values hold for a liquid only; evaporation is calculated with the size of the channel");
      if (e.t === "pipe" && e.dz) w.push("the height difference is not counted while evaporation is calculated");
      if (e.t === "receiver" && 1 - st[0].vol > 0.95) w.push("vessel full – less filling or a larger volume");
      if (stuck.has(e)) w.push(NOT_SOLVED);
      setWarn(e, ...w);
    }
  }
  var charge = (sim) => sim.net.nodes.reduce((a, x, i) => a + (x.fixed == null ? x.Vm * sim._st[i].rho : 0), 0);

  // src/core/control.ts
  var { iso, kv, cv, dia } = SPECS;
  var flowData = (Kv, C) => [
    P("spec", "Flow data (fully open)", "", "kv", { type: "enum", opts: { iso, kv, cv, dia } }),
    P("C", "Sonic conductance C", "dm³/(s·bar)", C),
    P("b", "Critical pressure ratio b", "", 0.3),
    P("Kv", "Flow coefficient Kv", "m³/h", Kv),
    P("Cv", "Flow coefficient Cv", "US gpm", +(Kv / 0.865).toPrecision(2)),
    P("deq", "Smallest diameter", "mm", 6)
  ];
  var value = (e) => e.spec === "iso" ? `C ${fmtNum(e.C)}` : e.spec === "cv" ? `Cv ${fmtNum(e.Cv)}` : e.spec === "dia" ? `⌀${fmtNum(e.deq)} mm` : `Kv ${fmtNum(e.Kv)}`;
  var gauge2 = (p) => Math.max(p - PATM, 0);
  function selfActing(name, params, desc, x, own, open = () => "") {
    const state = (e, p1, p2) => {
      const f = p1 > p2 ? x(e, p1, p2) : 0;
      return [["State", f <= 0 ? "closed" : f >= 1 ? "fully open" + open(e, p1) : `${Math.max(1, Math.round(f * 100))} % open`]];
    };
    const bar = (p) => p * 1e3 + PATM;
    return {
      name,
      n: 2,
      params,
      desc,
      oneWay: true,
      ...own,
      opens: (e, p1, p2) => p1 > p2 ? x(e, p1, p2) : 0,
      flow(e, pa, pb, ctx) {
        const f = pa > pb ? x(e, pa, pb) : 0;
        return f > 0 ? f * cvalve.fwd(e, pa, pb, ctx.gas) : 0;
      },
      info: (e, pa, pb) => state(e, pa, pb),
      liq: {
        flow(e, pa, pb, ctx) {
          return pa > pb ? kvFlow(pa, pb, x(e, bar(pa), bar(pb)) * liqKv(e), ctx.fluid) : 0;
        },
        info: (e, pa, pb) => [...state(e, bar(pa), bar(pb)), ["Δp", fmtBar(Math.abs(pa - pb))]]
      },
      two: (e, a, b) => ({ m: kvM((a.p > b.p ? x(e, a.p * 1e3, b.p * 1e3) : 0) * liqKv(e), a, b.p), h: a.h })
    };
  }
  TYPES.check = selfActing(
    "Check valve",
    [P("pcr", "Opens at Δp", "mbar", 50, { hint: "Opening (cracking) pressure from the datasheet; the valve is fully open at three times this value." }), ...flowData(1.5, 5)],
    "Check valve (non-return valve): lets the fluid pass in drawing direction only, and only while the inlet pressure is higher than the outlet pressure by the opening pressure of its spring.",
    (e, p1, p2) => clamp((p1 - p2 - e.pcr) / Math.max(2 * e.pcr, 0.1), 0, 1),
    { label: value }
  );
  TYPES.regulator = selfActing(
    "Pressure regulator",
    [
      P("pset", "Outlet pressure", "mbar", 4013, { press: true }),
      P("droop", "Pressure drop until fully open", "mbar", 200, { hint: "The outlet pressure falls below the set value as the flow rises. This much below it the regulator is fully open (droop in the flow diagram of the datasheet)." }),
      ...flowData(1, 4)
    ],
    "Pressure regulator (reducing valve): throttles so that the pressure at its outlet stays at the set value, as long as the inlet pressure is higher. Does not relieve: a pressure above the set value stays until the fluid is used.",
    (e, _, p2) => clamp((e.pset - p2) / Math.max(e.droop, 1), 0, 1),
    { label: (e, liq) => "→ " + (liq ? fmtBarG((e.pset - PATM) / 1e3) : fmtP(e.pset)) },
    (e, p1) => p1 < e.pset ? ", the inlet pressure is below the set value" : ""
  );
  TYPES.relief = selfActing(
    "Relief valve",
    [P("pset", "Opens at an inlet pressure of", "mbar", 7013, { press: true }), ...flowData(2, 8)],
    "Relief or safety valve: closed below the set pressure at its inlet, fully open 10 % (gauge) above it. Connect its outlet to the atmosphere, the tank or the suction side.",
    (e, p1) => clamp((p1 - e.pset) / Math.max(0.1 * gauge2(e.pset), 10), 0, 1),
    { label: (e, liq) => "opens at " + (liq ? fmtBarG((e.pset - PATM) / 1e3) : fmtP(e.pset)) }
  );
  var airT = (e, c) => e.Tm == null ? c.Tamb : e.Tm;
  TYPES.radiator = {
    only: "liquid",
    name: "Radiator / heat exchanger",
    n: 2,
    params: [
      P("UA", "Heat transfer U·A", "W/K", 50, { hint: "From the datasheet: cooling power divided by the temperature difference between liquid and air. Example: 1500 W at 30 K → 50 W/K. A thermal resistance can be typed too, e.g. “0.02 K/W”." }),
      P("Tm", "Air / water temperature", "°C", null, { type: "optnum", hint: "Empty: the temperature of the surroundings." }),
      P("dmm", "Tube inner diameter", "mm", 10),
      P("lm", "Tube length", "m", 4),
      P("K", "Extra loss coefficient K", "", 5)
    ],
    desc: "Gives heat to air or to the water of another circuit at constant temperature: radiator with or without a fan, plate heat exchanger, chiller. The liquid leaves with T = T_air + (T_in − T_air)·exp(−U·A/(ṁ·c_p)). A warmer medium heats the liquid. Pressure drop as a tube.",
    flow(e, pa, pb, ctx) {
      return tubeFlow(pa, pb, e.dmm / 1e3, e.lm, e.K, 15e-7, ctx.fluid);
    },
    label: (e) => `${fmtNum(e.UA)} W/K`,
    info(e, pa, pb, Q, ctx) {
      return [["Heat given off", fmtW(e._Qh || 0)], ["Liquid in → out", fmtT(e._Tin) + " → " + fmtT(e._Tout)], ["Air / water", fmtT(airT(e, ctx))]].concat(tubeInfo2(Q, pa, pb, e.dmm / 1e3, ctx.fluid));
    },
    vol: (e) => TYPES.condenser.vol(e),
    UAends: true,
    two: (e, a, b, c) => TYPES.condenser.two(e, a, b, c),
    accept(e, r) {
      e._Tin = r.Tin;
      e._Tout = r.Tout;
      e._Qh = -r.q * 1e3;
    }
  };

  // src/core/fan.ts
  var EPS = 2e-3;
  var volume = (e, pin, pout) => {
    const rise = (pout - pin) * 100 / Math.max(e.pmax, 1e-6), r = e.on ? 1 - rise : -rise, q = (Math.sqrt(EPS * EPS + 4 * Math.abs(r)) - EPS) / 2;
    return Math.sign(r) * q * e.Vmax / 3.6;
  };
  var fan = {
    only: "gas",
    name: "Fan / blower",
    n: 2,
    toggle: "on",
    pump: true,
    params: [P("Vmax", "Free flow (without back pressure)", "m³/h", 200), P("pmax", "Highest pressure (no flow)", "Pa", 300, { hint: "Both ends of the fan curve in the datasheet. In between the pressure falls with the square of the flow." }), P("on", "Running", "", true, { type: "bool" })],
    desc: "Fan, ventilator or blower. Pressure rise Δp = p_max·(1 − (V/V_max)²). Switched off, the air can pass through it against the same resistance. Drawn from inlet to outlet.",
    flow(e, pin, pout) {
      const v = volume(e, pin, pout);
      return v * (v > 0 ? pin : pout);
    },
    label: (e) => `${fmtNum(e.Vmax)} m³/h · ${fmtNum(e.pmax)} Pa`,
    info(e, pin, pout, _, c) {
      const v = volume(e, pin, pout), T = c.gas.T || 293.15, cp = c.gas.g / (c.gas.g - 1) * 8.314 / c.gas.M;
      const heat = v * pin / 10 / (8.314 * T) * c.gas.M * cp * 10;
      return [
        ["State", e.on ? v < -1e-3 * e.Vmax / 3.6 ? "running, but air is pushed back through it" : "running" : v < -1e-3 * e.Vmax / 3.6 ? "off, air flows back through it: a flap or check valve prevents this" : "off"],
        ["Flow", `${fmtNum(v * 3.6)} m³/h`],
        ["Pressure rise", `${fix((pout - pin) * 100, 0)} Pa`],
        ["Air power", fmtW(Math.max(0, (pout - pin) * v / 10))],
        ...v > 0 ? [["Heat carried off at +10 K", fmtW(heat)]] : []
      ];
    }
  };
  TYPES.fan = fan;

  // src/core/three-way.ts
  var GRID = 16;
  function postsOf(e) {
    const a = { x: e.x1, y: e.y1 }, b = { x: e.x2, y: e.y2 };
    if (TYPES[e.t].n !== 2) return [a];
    if (!TYPES[e.t].split) return [a, b];
    if (e.t === "valve4") {
      const h = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y), k = 3 * GRID * (e.mirror ? -1 : 1), v = h ? { x: 0, y: k } : { x: k, y: 0 };
      return [a, b, { x: b.x + v.x, y: b.y + v.y }, { x: a.x + v.x, y: a.y + v.y }];
    }
    const m = middle(e), s = e.mirror ? -1 : 1, dx = e.x2 - e.x1, dy = e.y2 - e.y1;
    return [a, b, Math.abs(dx) >= Math.abs(dy) ? { x: m.x, y: m.y + 2 * GRID * s * (dx < 0 ? -1 : 1) } : { x: m.x - 2 * GRID * s * (dy < 0 ? -1 : 1), y: m.y }];
  }
  function middle(e) {
    const g = (u2, v) => {
      const m = (u2 + v) / 2;
      return u2 === v ? m : Math.floor(m / GRID) * GRID;
    };
    return { x: g(e.x1, e.x2), y: g(e.y1, e.y2) };
  }
  var PATHS = { valve3: [[0, 1], [1, 2]], ejector: [[0, 1], [2, 1]], valve4: [[0, 1], [0, 2], [1, 3], [2, 3]] };
  var HALF = 20;
  function leadsOf(e) {
    const l = postsOf(e), m = middle(e);
    if (e.t !== "valve4") return l.map(() => m);
    const cx = (e.x1 + e.x2) / 2, cy = (e.y1 + e.y2) / 2, L2 = Math.hypot(e.x2 - e.x1, e.y2 - e.y1) || 1, k = Math.min(HALF, L2 / 2), ux = (e.x2 - e.x1) / L2 * k, uy = (e.y2 - e.y1) / L2 * k;
    return l.map((p, i) => {
      const s = i === 1 || i === 2 ? 1 : -1, o = i > 1 ? { x: l[2].x - l[1].x, y: l[2].y - l[1].y } : { x: 0, y: 0 };
      return { x: cx + o.x + s * ux, y: cy + o.y + s * uy };
    });
  }
  function portFlows(e, q) {
    const f = postsOf(e).map(() => 0);
    PATHS[e.t].forEach(([i, j], k) => {
      f[i] += q(e._parts[k]);
      f[j] -= q(e._parts[k]);
    });
    return f;
  }
  var NORMAL = {
    nc: { name: "Normally closed (NC)", desc: "At rest the supply (1) is closed and 2 is connected with 3. Switched on: 1 with 2." },
    no: { name: "Normally open (NO)", desc: "At rest 1 is connected with 2. Switched on: the supply (1) is closed and 2 is connected with 3." }
  };
  var CROSS = {
    open: { name: "Both paths open", desc: "Usual for directly operated poppet valves: for a moment all three ports are connected and some supply is lost through port 3." },
    closed: { name: "Both paths closed", desc: "Usual for spool valves with overlap: one path closes before the other opens." }
  };
  function shares(e) {
    if (e.t === "valve4") {
      const [a, b] = two(e);
      return [a, b, b, a];
    }
    return two(e);
  }
  function two(e) {
    const f = e._f ?? (e.on ? 1 : 0), x = e.no === "no" ? 1 - f : f;
    return e.cross === "closed" ? [clamp(2 * x - 1, 0, 1), clamp(1 - 2 * x, 0, 1)] : [clamp(2 * x, 0, 1), clamp(2 - 2 * x, 0, 1)];
  }
  function set(e) {
    e._parts.forEach((q, i) => {
      const s = shares(e)[i];
      q.open = s > 0;
      q.pos = s * 100;
    });
  }
  var value2 = (e, two2) => e.spec === "kv" ? "Kv " + fmtNum(two2 ? e.Kv2 : e.Kv) : e.spec === "cv" ? "Cv " + fmtNum(two2 ? e.Cv2 : e.Cv) : e.spec === "dia" ? "⌀" + fmtNum(two2 ? e.deq2 : e.deq) : "C " + fmtNum(two2 ? e.C2 : e.C);
  var data = (k, name, unit2, def2) => [P(k, name + ", 1 → 2", unit2, def2), P(`${k}2`, name + ", 2 → 3", unit2, def2)];
  var { iso: iso2, kv: kv2, cv: cv2, dia: dia2 } = SPECS;
  var valve3 = {
    name: "3/2 valve",
    n: 2,
    toggle: "on",
    params: [
      P("no", "At rest", "", "nc", { type: "enum", opts: NORMAL }),
      P("on", "Switched on", "", false, { type: "bool" }),
      P("spec", "Flow data", "", "iso", { type: "enum", opts: { iso: iso2, kv: kv2, cv: cv2, dia: dia2 } }),
      ...data("C", "Sonic conductance C", "dm³/(s·bar)", 0.4),
      ...data("b", "Critical pressure ratio b", "", 0.3),
      ...data("Kv", "Flow coefficient Kv", "m³/h", 0.1),
      ...data("Cv", "Flow coefficient Cv", "US gpm", 0.12),
      ...data("deq", "Smallest diameter", "mm", 2),
      P("tsw", "Switching time (0 = at once)", "s", 0.02),
      P("cross", "While switching", "", "open", { type: "enum", opts: CROSS }),
      P("mirror", "Port 3 on the other side", "", false, { type: "bool" })
    ],
    desc: "3/2-way valve: connects port 2 either with the supply (1) or with the exhaust (3). Each path has its own flow value from the datasheet and is calculated like a valve with that value, for gases and liquids. Port 1 is the start of the drawn line, 2 its end, 3 lies beside it. Click to switch.",
    split(e) {
      if (e._f == null || !(e.tsw > 0)) e._f = e.on ? 1 : 0;
      const [a, b, c] = postsOf(e), at2 = (p, q, two2) => ({
        t: "cvalve",
        id: e.id,
        x1: p.x,
        y1: p.y,
        x2: q.x,
        y2: q.y,
        spec: e.spec,
        C: two2 ? e.C2 : e.C,
        b: two2 ? e.b2 : e.b,
        Kv: two2 ? e.Kv2 : e.Kv,
        Cv: two2 ? e.Cv2 : e.Cv,
        deq: two2 ? e.deq2 : e.deq,
        inlet: "round",
        shape: "straight",
        sw: true,
        warn: ""
      });
      e._parts = [at2(a, b, false), at2(b, c, true)];
      set(e);
      return e._parts;
    },
    maxStep(e) {
      return e._f === (e.on ? 1 : 0) ? Infinity : e.tsw / 10;
    },
    move(e, dt) {
      const f = e._f + (e.on ? dt : -dt) / e.tsw;
      e._f = f > 1 - 1e-6 ? 1 : f < 1e-6 ? 0 : f;
      set(e);
    },
    reset(e) {
      delete e._f;
    },
    label(e) {
      return `${value2(e, false)} / ${value2(e, true).replace(/^\D+ ?/, "")}`;
    }
  };
  TYPES.valve3 = valve3;
  var REST = {
    nc: { name: "P → B, A → R", desc: "At rest the pressure is at B, A is vented. Switched on: P → A, B → R." },
    no: { name: "P → A, B → R", desc: "At rest the pressure is at A, B is vented. Switched on: P → B, A → R." }
  };
  var valve4 = {
    name: "4/2 or 5/2 valve",
    n: 2,
    toggle: "on",
    params: [
      P("on", "Switched on", "", false, { type: "bool" }),
      P("spec", "Flow data", "", "kv", { type: "enum", opts: { iso: iso2, kv: kv2, cv: cv2, dia: dia2 } }),
      P("C", "Sonic conductance C", "dm³/(s·bar)", 3),
      P("b", "Critical pressure ratio b", "", 0.3),
      P("Kv", "Flow coefficient Kv", "m³/h", 0.7),
      P("Cv", "Flow coefficient Cv", "US gpm", 0.8),
      P("deq", "Smallest diameter", "mm", 5),
      P("no", "At rest", "", "nc", { type: "enum", opts: REST }),
      P("tsw", "Switching time (0 = at once)", "s", 0.02),
      P("cross", "While switching", "", "closed", { type: "enum", opts: CROSS }),
      P("mirror", "Ports B and R on the other side", "", false, { type: "bool" })
    ],
    desc: "Switches a double-acting cylinder: connects the supply P with one of the outlets A and B, and the other outlet with the exhaust or tank R. Port P is the start of the drawn line, A its end; R lies beside P and B beside A. The two exhausts 3 and 5 of a 5/2 valve are one port here. Every path has the same flow value. Click to switch.",
    split(e) {
      if (e._f == null || !(e.tsw > 0)) e._f = e.on ? 1 : 0;
      const l = postsOf(e);
      e._parts = PATHS.valve4.map(([i, j]) => ({ t: "cvalve", id: e.id, x1: l[i].x, y1: l[i].y, x2: l[j].x, y2: l[j].y, spec: e.spec, C: e.C, b: e.b, Kv: e.Kv, Cv: e.Cv, deq: e.deq, inlet: "round", shape: "straight", sw: true, warn: "" }));
      set(e);
      return e._parts;
    },
    maxStep: valve3.maxStep,
    move: valve3.move,
    reset: valve3.reset,
    label: (e) => value2(e, false)
  };
  TYPES.valve4 = valve4;

  // src/core/vacuum-handling.ts
  var NOZZLE_B = 0.5;
  var perSlm = (c) => 1 / slmOf(1, c);
  var drive = (e, pp, pr) => clamp((pp - pr) / Math.max(e.pnom - PATM, 1), 0, 1);
  var ultimate = (e, pp, pr) => Math.max(pr - drive(e, pp, pr) * e.vac / 100 * PATM, 1);
  var ejector = {
    only: "gas",
    name: "Vacuum ejector",
    n: 2,
    params: [
      P("pnom", "Supply pressure of the data below", "mbar", 6013, { press: true, hint: "The datasheet gives consumption, suction flow and vacuum at this pressure. At a lower supply pressure all three fall." }),
      P("cons", "Air consumption", "sl/min", 60),
      P("qs", "Suction flow (without vacuum)", "sl/min", 35),
      P("vac", "Highest vacuum", "%", 85, { hint: "85 % means 0.86 bar below the atmosphere. Then nothing more is drawn in." }),
      P("mirror", "Vacuum port on the other side", "", false, { type: "bool" })
    ],
    desc: "Vacuum generator without moving parts: compressed air flows from P through a nozzle to the exhaust R and draws in air at V, for example from suction cups. The suction flow falls evenly from its full value to zero at the highest vacuum. Without compressed air, V is open to the exhaust and the vacuum is lost; a check valve at V holds it. Connect an atmosphere to R. Compared with datasheets, times to 0.3 … 0.6 bar vacuum are mostly within 20 %; the last part towards the highest vacuum takes up to twice as long as calculated.",
    split(e) {
      const l = postsOf(e);
      e._parts = PATHS.ejector.map(([i, j], k) => ({ t: "ejector", id: e.id, x1: l[i].x, y1: l[i].y, x2: l[j].x, y2: l[j].y, pnom: e.pnom, cons: e.cons, qs: e.qs, vac: e.vac, suck: k === 1, _off: e._off, warn: "" }));
      e._parts[1]._nozzle = e._parts[0];
      return e._parts;
    },
    maxStep: () => Infinity,
    flow(e, pa, pb, c) {
      if (!e.suck) {
        const f = e.cons * perSlm(c) / Math.max(e.pnom, 1);
        return pa >= pb ? isoQ(f, NOZZLE_B, pa, pb, c.gas) : -isoQ(f, NOZZLE_B, pb, pa, c.gas);
      }
      const n = e._nozzle._n;
      if (c.p0 && n) e._pp = c.p0[n[0]];
      return e.qs * perSlm(c) * (pa - ultimate(e, e._pp ?? pb, pb)) / Math.max(e.vac / 100 * PATM, 1);
    },
    label: (e) => `${fmtNum(e.qs)} sl/min · ${fmtNum(e.vac)} %`
  };
  TYPES.ejector = ejector;
  var area = (e) => Math.PI / 4 * (e.dcup / 1e3) ** 2 * e.cups;
  var holdingForce = (e, p) => e.on ? Math.max(0, PATM - p) * 100 * area(e) : 0;
  var weight = (e) => e.mwork * 9.81;
  var cup = {
    only: "gas",
    name: "Suction cup",
    n: 1,
    toggle: "on",
    ownWarn: true,
    params: [
      P("dcup", "Cup diameter", "mm", 40, { hint: "Diameter of the sealed area. Under vacuum it is often 5 to 10 % smaller than the diameter in the catalogue." }),
      P("cups", "Number of cups", "", 1),
      P("mwork", "Mass of the workpiece", "kg", 2),
      P("on", "Workpiece on the cup", "", true, { type: "bool" }),
      P("qleak", "Leakage at the lip (all cups)", "sl/min", 0.5, { hint: "At full vacuum. Smooth and dense: almost 0. Rough or porous, e.g. cardboard: many sl/min; measure it with a flow meter." }),
      P("vcup", "Inner volume per cup", "cm³", 10),
      P("dopen", "Bore of the cup fitting", "mm", 4, { hint: "Air flows in through it while no workpiece covers the cup." })
    ],
    desc: "Suction cup with a workpiece. Holding force = pressure below the atmosphere × area. Real cups tear off earlier: in a published test at 36 to 75 % of this force. For lifting straight up, plan at least three times the weight; for fast or sideways movement four times or more. Click to put the workpiece on or take it away.",
    flow(e, p, c) {
      if (e.on) return -e.qleak * perSlm(c) * (1 - p / PATM);
      const d = e.dopen / 10, a = Math.PI / 4 * d * d * e.cups;
      return -orificeC(a, d, PATM, p, c.gas) * (PATM - p);
    },
    volume: (e) => [Math.max(e.vcup * e.cups / 1e3, 1e-4)],
    step(e, _dt, p) {
      const f = holdingForce(e, p);
      setWarn(e, e.on && p < PATM - 20 && f < weight(e) && `holding force ${fmtNum(f)} N is below the weight of ${fmtNum(weight(e))} N`);
    },
    reset(e) {
      setWarn(e);
    },
    label: (e) => `${e.cups > 1 ? fmtNum(e.cups) + " × " : ""}⌀${fmtNum(e.dcup)} mm`,
    info(e, p) {
      if (!e.on) return [["State", "no workpiece"]];
      const f = holdingForce(e, p), w = weight(e), s = w > 0 ? f / w : Infinity;
      return [
        ["State", s < 1 ? "workpiece not held" : s < 3 ? "little reserve, less than three times the weight" : "workpiece held"],
        ["Vacuum", `${fix(Math.max(0, 1 - p / PATM) * 100, 0)} %`],
        ["Holding force", `${fmtNum(f)} N`],
        ["Weight of the workpiece", `${fmtNum(w)} N`],
        ...w > 0 ? [["Force ÷ weight", fix(s, 1)]] : []
      ];
    }
  };
  TYPES.cup = cup;

  // src/core/motor.ts
  var SOFT2 = 2;
  var part = (e) => Math.sqrt(clamp(e.eta, 1, 100) / 100);
  var perRev = (e) => e.disp / 1e3;
  var loadDp = (e) => Math.max(e.torq, 0) * 2 * Math.PI / (e.disp * 1e-6) / part(e) / 1e5;
  var speed = (e) => (e._Q || 0) * part(e) / perRev(e) * 60;
  var motor = {
    only: "liquid",
    name: "Hydraulic motor",
    n: 2,
    params: [
      P("disp", "Displacement per revolution", "cm³", 16),
      P("torq", "Load torque", "Nm", 10, { hint: "Torque that the driven machine needs, in either direction of rotation. The motor only turns once the pressure drop is high enough for it." }),
      P("eta", "Overall efficiency", "%", 85, { hint: "Usual: gear motor 75–85 %, piston motor 85–92 %, slow orbital motor about 70 %." })
    ],
    desc: "Gear, vane or piston motor. The torque of the load sets the pressure drop (Δp = 2π·T ÷ displacement), the flow sets the speed (flow ÷ displacement), each with its losses. It turns in both directions. Starting and the inertia of the machine are not calculated.",
    flow(e, pa, pb) {
      const d = pa - pb, x = Math.abs(d) - loadDp(e), slope = perRev(e) * 25 / part(e) / SOFT2;
      return Math.sign(d) * Math.max(x, 0) * slope + d * slope * 1e-6;
    },
    label: (e) => `${fmtNum(e.disp)} cm³ · ${fmtNum(e.torq)} Nm`,
    info(e, pa, pb) {
      const n = speed(e), dp = Math.abs(pa - pb), on = Math.abs(n) > 0.5, w = 2 * Math.PI * Math.abs(n) / 60 * e.torq;
      return [
        ["State", on ? n > 0 ? "turning" : "turning backwards" : `stopped, needs ${fmtBar(loadDp(e))}`],
        ["Speed", `${fix(on ? Math.abs(n) : 0, 0)} rpm`],
        ["Power at the shaft", fmtW(on ? w : 0)],
        ["Δp", fmtBar(dp)],
        ...on ? [["Hydraulic power taken", fmtW(dp * 100 * Math.abs(e._Q || 0))]] : []
      ];
    }
  };
  TYPES.hmotor = motor;

  // src/core/accumulator.ts
  var GAS = {
    slow: { name: "Slow (minutes)", desc: "The gas keeps the temperature of the surroundings (isothermal, n = 1). Usual for expansion vessels, pressure holding and leakage." },
    fast: { name: "Fast (seconds)", desc: "No time to exchange heat (adiabatic, n = 1.4): less volume between the same pressures. Usual when it feeds a cylinder or damps a pump." }
  };
  var fillShare = (e, p) => {
    const r = Math.max(e.ppre, 1) / Math.max(p * 1e3 + PATM, 1);
    return r < 1 ? 1 - r ** (e.gasn === "fast" ? 1 / 1.4 : 1) : 0;
  };
  var content = (e, p) => e.V * fillShare(e, p);
  var now = (e) => clamp(e._vl || 0, 0, e.V);
  var accumulator = {
    only: "liquid",
    name: "Accumulator",
    n: 1,
    params: [
      P("V", "Volume", "l", 1, { hint: "Nominal volume, i.e. that of the gas before liquid comes in." }),
      P("ppre", "Gas precharge pressure", "mbar", 2513, { press: true, hint: "Pressure of the gas while no liquid is in it. Usual: 90 % of the lowest working pressure of a hydraulic system; for an expansion vessel a little below the filling pressure." }),
      P("gasn", "Filling and emptying", "", "slow", { type: "enum", opts: GAS })
    ],
    desc: "Stores liquid under pressure like a capacitor stores charge: hydraulic accumulator, expansion vessel, pressure tank or pulsation damper. Gas behind a bladder or diaphragm is compressed by the liquid. It covers short peaks of flow, holds the pressure while the pump is off and damps pressure peaks. Below the precharge pressure it is empty.",
    reset(e) {
      e._vl = 0;
      e._Q = 0;
    },
    store(e, p, _, c) {
      return [(content(e, p) - now(e)) / c.dt, 0];
    },
    coarse(e, p, _, c) {
      return Math.abs(content(e, p) - now(e)) > 0.05 * e.V || Math.abs(p - c.p0[e._n[0]]) > 0.1 * (Math.abs(p) + 1) && now(e) > 0;
    },
    commit(e, p, _, c) {
      e._Q = this.store(e, p, 0, c)[0];
      e._vl = content(e, p);
    },
    label: (e) => `${fmtNum(e.V)} l · gas ${fmtBarG((e.ppre - PATM) / 1e3)}`,
    info(e) {
      const v = now(e), q = e._Q || 0;
      return [
        ["State", v < 1e-6 * e.V ? "empty: pressure below the precharge" : Math.abs(q) * 60 < 1e-3 ? "holding" : q > 0 ? "filling" : "emptying"],
        ["Liquid in it", `${fmtNum(v)} l (${fix(v / e.V * 100, 0)} %)`],
        ["Flow", fmtLmin(Math.abs(q))]
      ];
    }
  };
  TYPES.accu = accumulator;

  // src/core/cylinder.ts
  var ACT = {
    double: { name: "Double-acting", desc: "Pressure moves the piston both ways. Connect both ends, e.g. to a 4/2 valve." },
    single: { name: "Single-acting, spring return", desc: "Pressure extends the rod, a spring brings it back. The rod end is open to the atmosphere and needs no connection." }
  };
  var area2 = (d) => Math.PI * d * d / 4e6;
  var areas = (e) => [area2(e.dbore), Math.max(area2(e.dbore) - area2(e.drod), 0)];
  var DEAD = 0.05;
  var DAMP = 3e4;
  var STOP = 1e-9;
  var position = (e) => clamp(e._x ?? e.start / 100 * e.stroke / 1e3, 0, e.stroke / 1e3);
  function volumes(e, x) {
    const [a, b] = areas(e), s = e.stroke / 1e3;
    return [(a * x + DEAD * a * s) * 1e3, (b * (s - x) + DEAD * b * s) * 1e3];
  }
  function pistonForce(e, pa, pb, liq) {
    const g = (p) => liq ? p * 1e5 : (p - PATM) * 100, [a, b] = areas(e);
    return e.act === "single" ? g(pa) * a - e.spring : g(pa) * a - g(pb) * b;
  }
  function next(e, pa, pb, c) {
    const dt = c.dt, m = Math.max(e.mass, 0) / dt, f = pistonForce(e, pa, pb, !!c.fluid) - e.load + m * (e._v || 0);
    return clamp(position(e) + dt * Math.sign(f) * Math.max(Math.abs(f) - e.fric, 0) / (DAMP * areas(e)[0] + m), 0, e.stroke / 1e3);
  }
  var cylinder = {
    name: "Cylinder",
    n: 2,
    params: [
      P("act", "Type", "", "double", { type: "enum", opts: ACT }),
      P("dbore", "Bore", "mm", 32),
      P("drod", "Rod diameter", "mm", 12),
      P("stroke", "Stroke", "mm", 100),
      P("load", "Load against extending", "N", 0, { hint: "Constant force that pushes the rod in, e.g. a weight to be lifted: 10 kg ≈ 98 N. Negative: the load pulls the rod out." }),
      P("mass", "Moving mass", "kg", 1, { hint: "Piston, rod and everything they move." }),
      P("spring", "Spring force", "N", 50),
      P("fric", "Friction", "N", 20, { hint: "Force needed to move the piston without a load. Usual: 3 to 10 % of the force at the working pressure." }),
      P("start", "Start position (0 = retracted)", "%", 0)
    ],
    desc: "Pneumatic or hydraulic cylinder. The drawn start is the end at the piston (pressure there extends the rod), the end of the line is the rod end. The speed follows from the flow through tubes and valves, the load and the moving mass. Without end cushioning; gas keeps its temperature, so real strokes with compressed air differ a little.",
    reset(e) {
      delete e._x;
      e._v = 0;
      e._Q = e._Q2 = 0;
      e._out = e._in = null;
      e._ts = null;
    },
    store(e, pa, pb, c) {
      const x0 = position(e), x = next(e, pa, pb, c), dt = c.dt, [a, b] = areas(e), one = e.act === "single";
      if (c.fluid) return [a * (x - x0) * 1e3 / dt, one ? 0 : b * (x - x0) * 1e3 / dt];
      const V0 = volumes(e, x0), V = volumes(e, x);
      return [(pa * V[0] - c.p0[e._n[0]] * V0[0]) / dt, one ? 0 : -(pb * V[1] - c.p0[e._n[1]] * V0[1]) / dt];
    },
    coarse(e, pa, pb, c) {
      const d = Math.abs(next(e, pa, pb, c) - position(e)) / (e.stroke / 1e3), jump = (p, i) => Math.abs(p - c.p0[e._n[i]]) > 0.1 * p;
      return d > 0.02 || !c.fluid && (jump(pa, 0) || e.act !== "single" && jump(pb, 1));
    },
    commit(e, pa, pb, c) {
      [e._Q, e._Q2] = this.store(e, pa, pb, c);
      const s = e.stroke / 1e3, x0 = position(e), x = next(e, pa, pb, c), v = (x - x0) / c.dt, at2 = (y) => y < STOP ? 0 : y > s - STOP ? 1 : null;
      if (at2(x0) != null && at2(x) !== at2(x0)) e._ts = { from: at2(x0), t: 0 };
      if (e._ts) {
        const end = at2(x), v0 = Math.abs(e._v || v);
        e._ts.t += end != null && v0 > 0 ? Math.min(c.dt, Math.abs(x - x0) / v0) : c.dt;
        if (end != null) {
          if (end !== e._ts.from) {
            if (end) e._out = e._ts.t;
            else e._in = e._ts.t;
          }
          e._ts = null;
        }
      }
      e._x = x;
      e._v = at2(x) == null ? v : 0;
    },
    label(e) {
      return `⌀${fmtNum(e.dbore)} × ${fmtNum(e.stroke)} mm`;
    },
    info(e, pa, pb, _, c) {
      const s = e.stroke / 1e3, x = position(e), v = e._v || 0, liq = !!c.fluid, q = (y) => liq ? fmtLmin(y) : fmtSlm(slmOf(y, c), c.gas.T);
      const rows = [
        ["State", Math.abs(v) > 1e-6 ? v > 0 ? "extending" : "retracting" : x < STOP ? "retracted" : x > s - STOP ? "extended" : "stopped between the ends"],
        ["Position", `${fix(x * 1e3, 1)} mm`],
        ["Speed", `${fix(Math.abs(v) * 1e3, 0)} mm/s`],
        ["Force on the rod", `${fmtNum(pistonForce(e, pa, pb, liq))} N`],
        ["Flow", q(e._Q || 0)]
      ];
      if (e._out) rows.push(["Last stroke out", `${fmtNum(e._out)} s`]);
      if (e._in) rows.push(["Last stroke back", `${fmtNum(e._in)} s`]);
      return rows;
    }
  };
  TYPES.cyl = cylinder;

  // src/core/line-flow.ts
  var NOISE = 1e-6;
  function netFlow(sim, e) {
    let net = 0;
    const ni = e._n[0];
    for (const x of sim.parts) if (x._n) {
      const T = TYPES[x.t], q = (sim.two ? x._m : x._Q) || 0;
      if (T.n === 1) {
        if ((T.flow || T.store) && x._n[0] === ni) net += q;
        continue;
      }
      if (!T.flow && !T.store) continue;
      if (x._n[0] === ni) net += q;
      if (x._n[1] === ni) net -= T.store ? x._Q2 || 0 : q;
    }
    return net;
  }
  function lineFlows(sim) {
    const out = /* @__PURE__ */ new Map(), up = /* @__PURE__ */ new Map(), posts = /* @__PURE__ */ new Map(), rho = /* @__PURE__ */ new Map();
    const find = (k) => {
      while (up.has(k)) k = up.get(k);
      return k;
    };
    const post = (k) => {
      let p = posts.get(k);
      if (!p) posts.set(k, p = { q: 0, sink: 0, V: 0, src: [], vessels: [] });
      return p;
    };
    const ends = (e) => TYPES[e.t].n === 2 ? [e.x1 + "," + e.y1, e.x2 + "," + e.y2] : [e.x1 + "," + e.y1];
    const parts = sim.elements.flatMap((e) => {
      const p = postsOf(e);
      return e._parts ? e._parts.map((x, k) => {
        const [i, j] = PATHS[e.t][k];
        return { ...x, x1: p[i].x, y1: p[i].y, x2: p[j].x, y2: p[j].y };
      }) : [e];
    });
    const wires = parts.filter((e) => e.t === "wire");
    for (const e of wires) {
      const [a, b] = ends(e);
      post(a);
      post(b);
      const ra = find(a), rb = find(b);
      if (ra !== rb) up.set(ra, rb);
    }
    for (const e of parts) {
      if (e.t === "wire" || e._off) continue;
      const T = TYPES[e.t], k = ends(e), vessel = e.t === "chamber" || e.t === "receiver";
      if (sim.two && e._n) k.forEach((x, i) => {
        const s = sim._st[e._n[i]];
        if (s) rho.set(find(x), s.rho);
      });
      if (e.t === "source") {
        post(k[0]).src.push(e);
        continue;
      }
      const V = sim.two ? k.map(() => T.vol ? T.vol(e) / k.length : 0) : sim.domain === "gas" && T.volume ? T.volume(e) : [];
      k.forEach((x, i) => {
        if (V[i]) post(x).V += V[i];
      });
      if (vessel) {
        post(k[0]).vessels.push({ e, V: V[0] || 0 });
        continue;
      }
      const q = (sim.two ? e._m : e._Q) || 0;
      post(k[0]).q -= q;
      if (k[1] != null) post(k[1]).q += T.n === 2 && T.store ? e._Q2 || 0 : q;
    }
    const nodes = /* @__PURE__ */ new Map();
    const node = (k) => {
      const r = find(k);
      let n = nodes.get(r);
      if (!n) nodes.set(r, n = { posts: [], ix: /* @__PURE__ */ new Map(), wires: [] });
      return n;
    };
    for (const [k, p] of posts) {
      const n = node(k);
      n.ix.set(k, n.posts.length);
      n.posts.push(p);
    }
    for (const e of wires) node(ends(e)[0]).wires.push(e);
    for (const [root2, { posts: ps, ix, wires: ws }] of nodes) {
      const scale = ps.reduce((m, p) => Math.max(m, Math.abs(p.q)), 0);
      const rest = ps.reduce((s, p) => s + p.q, 0);
      const share3 = (f) => {
        const s = ps.reduce((a, p) => a + f(p), 0);
        if (s > 0) for (const p of ps) p.sink = rest * f(p) / s;
        return s > 0;
      };
      share3((p) => p.src.length) || share3((p) => p.V) || share3((p) => Math.abs(p.q));
      const val = (q) => Math.abs(q) <= NOISE * scale ? 0 : sim.two ? q / (rho.get(root2) || 1e3) * 1e3 : q;
      for (const p of ps) {
        for (const e of p.src) out.set(e, val(p.sink / p.src.length));
        for (const { e, V } of p.vessels) out.set(e, val(p.src.length || !p.V ? 0 : p.sink * V / p.V));
      }
      if (!ws.length) continue;
      const n = ps.length - 1, A = Array.from({ length: n }, () => new Float64Array(n)), b = Float64Array.from({ length: n }, (_, i) => ps[i].q - ps[i].sink);
      const lines = ws.map((e) => {
        const [i, j] = ends(e).map((k) => ix.get(k));
        return { e, i, j, g: i === j ? 0 : 1 / Math.hypot(e.x2 - e.x1, e.y2 - e.y1) };
      });
      for (const { i, j, g } of lines) {
        if (i < n) A[i][i] += g;
        if (j < n) A[j][j] += g;
        if (i < n && j < n) {
          A[i][j] -= g;
          A[j][i] -= g;
        }
      }
      const u2 = scale ? solveLinear(A, b) : b;
      for (const { e, i, j, g } of lines) out.set(e, val(scale ? g * ((i < n ? u2[i] : 0) - (j < n ? u2[j] : 0)) : 0));
    }
    return out;
  }

  // src/core/network.ts
  function postKeys(e) {
    const a = e.x1 + "," + e.y1;
    return TYPES[e.t].n === 2 ? [a, e.x2 + "," + e.y2] : [a];
  }
  function buildNet(elements, prev, dom) {
    dom = dom || DOMAINS.gas;
    const parent = /* @__PURE__ */ new Map();
    const find = (k) => {
      while (parent.get(k) !== k) {
        parent.set(k, parent.get(parent.get(k)));
        k = parent.get(k);
      }
      return k;
    };
    const add = (k) => {
      if (!parent.has(k)) parent.set(k, k);
    };
    for (const e of elements) for (const k of postKeys(e)) add(k);
    for (const e of elements) if (e.t === "wire") {
      const [a, b] = postKeys(e);
      parent.set(find(a), find(b));
    }
    const idx2 = /* @__PURE__ */ new Map();
    const nodes = [];
    for (const k of parent.keys()) {
      const r = find(k);
      if (!idx2.has(r)) {
        idx2.set(r, nodes.length);
        nodes.push({ keys: [], V: dom.V, fixed: null, p: null, T: null, conn: 0 });
      }
      const n = nodes[idx2.get(r)];
      n.keys.push(k);
      idx2.set(k, idx2.get(r));
    }
    for (const e of elements) {
      const T = TYPES[e.t];
      e._n = postKeys(e).map((k) => idx2.get(k));
      for (const ni of e._n) nodes[ni].conn++;
      if (e._off) continue;
      if (T.volume && !dom.liq) T.volume(e).forEach((v, i) => {
        nodes[e._n[i]].V += v;
      });
      if (T.fixed && nodes[e._n[0]].fixed == null) {
        nodes[e._n[0]].fixed = T.fixed(e, dom.liq);
        nodes[e._n[0]].fixedT = T.fixedT(e, dom.T0 != null ? dom.T0 : 20);
      }
    }
    for (const n of nodes) {
      if (prev) {
        for (const k of n.keys) if (prev.has(k)) {
          const v = prev.get(k);
          n.p = v[0];
          n.T = v[1];
          n.h = v[2];
          break;
        }
      }
    }
    for (const e of elements) if (e.t === "chamber" && !e._off) {
      const n = nodes[e._n[0]];
      if (n.p == null) n.p = e.p0;
    }
    const passive = (e) => e.t === "pipe" || e.t === "orifice" || e.t === "lflow" || e.t === "valve" && e.open || e.t === "needle" && e.open > 0;
    for (let changed = !dom.liq, guard = 0; changed && guard < nodes.length; guard++) {
      changed = false;
      for (const e of elements) {
        if (!passive(e)) continue;
        const [a, b] = e._n, na = nodes[a], nb = nodes[b];
        if (na.p == null && nb.p != null && nb.fixed == null) {
          na.p = nb.p;
          changed = true;
        } else if (nb.p == null && na.p != null && na.fixed == null) {
          nb.p = na.p;
          changed = true;
        }
      }
    }
    for (const n of nodes) {
      if (n.p == null) n.p = dom.p0;
      if (n.T == null) n.T = dom.T0 != null ? dom.T0 : 20;
      if (n.fixed != null) n.p = n.fixed;
    }
    return { nodes, idx: idx2 };
  }
  function pressureMap(net) {
    const m = /* @__PURE__ */ new Map();
    for (const n of net.nodes) for (const k of n.keys) m.set(k, [n.p, n.T, n.h]);
    return m;
  }
  var modelOf = (T, ctx) => ctx.fluid && T.n === 2 && T.liq || T;
  var fdStep = (p, ctx) => ctx.fluid ? Math.abs(p) * 1e-10 + 1e-7 : Math.abs(p) * 1e-7 + ctx.hAbs;
  function evalFlows(elements, p, ctx, F, J) {
    const n = p.length;
    F.fill(0);
    if (J) for (let i = 0; i < n; i++) J[i].fill(0);
    for (const e of elements) {
      const type = TYPES[e.t];
      if (type.n === 2 && type.store) {
        const [a, b] = e._n;
        if (e._off || a === b) {
          e._Q = e._Q2 = 0;
          continue;
        }
        if (!ctx.dt) {
          F[a] -= e._Q || 0;
          F[b] += e._Q2 || 0;
          continue;
        }
        const pa = p[a], pb = p[b], Q = type.store(e, pa, pb, ctx);
        F[a] -= Q[0];
        F[b] += Q[1];
        if (J) {
          const ha = fdStep(pa, ctx), hb = fdStep(pb, ctx), A = type.store(e, pa + ha, pb, ctx), B = type.store(e, pa, pb + hb, ctx);
          J[a][a] -= (A[0] - Q[0]) / ha;
          J[a][b] -= (B[0] - Q[0]) / hb;
          J[b][a] += (A[1] - Q[1]) / ha;
          J[b][b] += (B[1] - Q[1]) / hb;
        }
      } else if (type.n === 2) {
        const T = ctx.fluid && type.liq ? type.liq : type;
        if (!T.flow) continue;
        if (e._off) {
          e._Q = 0;
          continue;
        }
        const a = e._n[0], b = e._n[1];
        if (a === b) {
          e._Q = 0;
          continue;
        }
        const pa = p[a], pb = p[b];
        const Q = T.flow(e, pa, pb, ctx);
        e._Q = Q;
        F[a] -= Q;
        F[b] += Q;
        if (J) {
          const ha = fdStep(pa, ctx), hb = fdStep(pb, ctx);
          const dA = (T.flow(e, pa + ha, pb, ctx) - Q) / ha;
          const dB = (T.flow(e, pa, pb + hb, ctx) - Q) / hb;
          J[a][a] -= dA;
          J[a][b] -= dB;
          J[b][a] += dA;
          J[b][b] += dB;
        }
      } else if (type.store) {
        if (e._off) {
          e._Q = 0;
          continue;
        }
        const a = e._n[0], pa = p[a], Q = ctx.dt ? type.store(e, pa, 0, ctx)[0] : e._Q || 0;
        F[a] -= Q;
        if (J && ctx.dt) {
          const h = fdStep(pa, ctx);
          J[a][a] -= (type.store(e, pa + h, 0, ctx)[0] - Q) / h;
        }
      } else {
        if (!type.flow) continue;
        if (e._off) {
          e._Q = 0;
          continue;
        }
        const a = e._n[0], pa = p[a];
        const Q = type.flow(e, pa, ctx);
        e._Q = Q;
        F[a] -= Q;
        if (J) {
          const h = fdStep(pa, ctx);
          J[a][a] -= (type.flow(e, pa + h, ctx) - Q) / h;
        }
      }
    }
  }
  var DOMAINS = {
    gas: { V: 1e-3, p0: PATM, hAbs: 1e-22, positive: true },
    liquid: { V: 1e-4, p0: 0, hAbs: 1e-7, positive: false, T0: 20, liq: true }
    // V = compliance l/bar
  };

  // src/core/sim.ts
  function gasStateCheck(sim) {
    const u2 = SUBSTANCES[sim.sub], T = sim.Tamb;
    if (!u2.sat || T >= u2.d.Tc) return;
    const solid = T < u2.d.Tt, pc = solid ? u2.d.pt : psat(sim.sub, T);
    for (const e of sim.parts) {
      if (e.t === "wire" || e._off || TYPES[e.t].ownWarn) continue;
      const p = Math.max(...e._n.map((i) => sim.net.nodes[i].p)) / 1e3;
      setWarn(e, p >= pc && (solid ? { text: "below the triple point temperature – the substance would freeze here; this is not calculated", state: "limit" } : {
        text: `would condense here: ${fmtP(p * 1e3)} is above the vapour pressure ${fmtP(pc * 1e3)} at ${fmtNum(T)} °C; phase change is not calculated`,
        state: "condenses",
        fix: "Lower the pressure or raise the temperature of the circuit; if the substance is meant to be liquid, set State to Automatic."
      }));
    }
  }
  var CAVITY = 200;
  var cavityFloor = (sim) => sim.domain === "liquid" && sim.parts.some((e) => e.t === "cyl" && !e._off) ? (sim.fluid.pv || 0) + 0.01 - PATM / 1e3 : -Infinity;
  var noStore = (e, two2) => two2 && TYPES[e.t].store ? "not calculated while the substance can evaporate or condense" : "";
  var rec = (x) => x;
  var Sim = class {
    sub;
    sel;
    custom = null;
    Tamb = 20;
    domain = "gas";
    dom = DOMAINS.gas;
    phase = { phase: "gas" };
    /** change of state is calculated (phase.ts) */
    two = false;
    /** … because a liquid reached its boiling point */
    boiled = false;
    /** see SimState */
    fresh = false;
    noHeat = false;
    /** a liquid is at its boiling point, set by liquidThermal */
    boils = false;
    elements = [];
    parts = [];
    net;
    t = 0;
    /** start of the cycle timer */
    tEvent = 0;
    floor = -Infinity;
    /** step that was accurate last, s */
    h = 1e-3;
    /** steps without a solution, recently */
    fails = 0;
    /** node whose flows do not balance, or -1 */
    bad = -1;
    taken;
    /** temperature of the liquid properties: mean of the circuit */
    propT = 20;
    /** net flow into the nodes and its derivatives by the pressures */
    F;
    J;
    _sub;
    _fl;
    _st;
    _comp;
    _groups;
    _sigs;
    _limit;
    // sub: key of SUBSTANCES; sel: 'auto' (state from pressure and temperature), 'gas' or 'liquid'
    constructor(sub, sel) {
      this.sub = sub || "air";
      this.sel = sel || "auto";
    }
    get ctx() {
      const c = { sim: this, t: this.t, tEvent: this.tEvent || 0, hAbs: this.dom.hAbs, Tamb: this.Tamb };
      if (this.domain === "gas") {
        c.gas = gasAt(this.sub, this.Tamb);
        c.gasKey = this.sub;
      } else c.fluid = this.fluid;
      return c;
    }
    get fluid() {
      const k = this._fl;
      if (k && k.sub === this.sub && k.T === this.propT && k.c === this.custom) return k.f;
      this._fl = { sub: this.sub, T: this.propT, c: this.custom, f: liquidAt(this.sub, this.propT, this.custom) };
      return this._fl.f;
    }
    // gas or liquid, from the pressures and temperatures of supplies and chambers; true if it changed
    updatePhase() {
      const two2 = this.two;
      this.phase = circuitPhase(this.sub, this.sel, this.elements, this.Tamb);
      this.two = !!this.phase.two || this.boiled && this.phase.phase === "liquid" && canPhase(this.sub, this.sel);
      for (const e of this.elements) e._off = offReason(e, this.phase.phase, this.two) || noStore(e, this.two);
      if (this.phase.phase === this.domain) return this.two !== two2;
      this.domain = this.phase.phase;
      this.dom = DOMAINS[this.domain];
      return true;
    }
    // Cycle timer: time from the timer start until a target value is crossed.
    startTimer() {
      this.tEvent = this.t;
      for (const e of this.elements) {
        const T = TYPES[e.t];
        if (!T.timerVal) continue;
        const v = T.timerVal(e, this);
        const armed = this.hasTimer(e) && e.target > 0 && !(e.tdir === "down" && v <= e.target) && !(e.tdir === "up" && v >= e.target);
        e.tHit = null;
        e.pStart = armed ? v : null;
        e._vPrev = v;
      }
    }
    // gauge timers have an absolute target in mbar and run only in gases
    hasTimer(e) {
      return !!TYPES[e.t].timerVal && !e._off && !(e.t === "gauge" && this.domain === "liquid");
    }
    timerRunning() {
      return this.elements.some((e) => TYPES[e.t].timerVal && e.target > 0 && e.pStart != null && e.tHit == null);
    }
    checkTimers(dt) {
      for (const e of this.elements) {
        const T = TYPES[e.t];
        if (!T.timerVal) continue;
        const v = T.timerVal(e, this);
        if (e.target > 0 && e.tHit == null && e.pStart != null && e._vPrev != null) {
          const s0 = Math.sign(e.pStart - e.target), s1 = Math.sign(v - e.target);
          if (s0 !== 0 && s1 !== s0) {
            const f = T.timerLog ? Math.log : (x) => x;
            const l0 = f(Math.max(e._vPrev, 1e-300)), l1 = f(Math.max(v, 1e-300)), lt = f(e.target);
            const fr = l1 !== l0 ? clamp((lt - l0) / (l1 - l0), 0, 1) : 1;
            e.tHit = this.t - dt + fr * dt - this.tEvent;
          }
        }
        e._vPrev = v;
      }
    }
    rebuild(keep = true) {
      let prev = keep && this.net ? pressureMap(this.net) : null;
      this.elements.forEach(migrateEl);
      for (const e of this.elements) {
        const T = TYPES[e.t];
        if (T.migrate) T.migrate(e);
        for (const p of T.params) if (e[p.k] === void 0) rec(e)[p.k] = p.def;
        if (T.state) {
          for (const k in T.state) if (rec(e)[k] === void 0) rec(e)[k] = rec(T.state)[k];
        }
      }
      for (const e of this.elements) if (!TYPES[e.t].ownWarn) setWarn(e);
      if (this._sub !== this.sub) {
        this._sub = this.sub;
        this.boiled = false;
        if (this.two) prev = null;
      }
      if (this.updatePhase()) prev = null;
      this.parts = this.elements.flatMap((e) => {
        const T = TYPES[e.t];
        return T.split ? e._parts = T.split(e) : [e];
      });
      this.h = 1e-3;
      this.bad = -1;
      this.fails = 0;
      this.net = buildNet(this.parts, prev, Object.assign({}, this.dom, { T0: this.Tamb }));
      for (const e of this.elements) if (e._parts) {
        e._n = [];
        PATHS[e.t].forEach(([i, j], k) => {
          [e._n[i], e._n[j]] = e._parts[k]._n;
        });
      }
      const n = this.net.nodes.length;
      this.F = new Float64Array(n);
      this.J = Array.from({ length: n }, () => new Float64Array(n));
      if (!prev) {
        const src = this.net.nodes.filter((x) => x.fixedT != null);
        this.propT = src.length ? src.reduce((a, x) => a + x.fixedT, 0) / src.length : this.Tamb;
      }
      if (this.two) init(this, prev ? "edit" : "fresh");
      else if (!prev && this.domain === "liquid") {
        const p = this.solve(this.pressures(), 0.1).p;
        this.net.nodes.forEach((x, i) => {
          x.p = Math.max(p[i], this.floor);
        });
      }
      this.evaluate();
      this.fresh = !prev;
      this.checkState(0);
      this.fresh = false;
    }
    // liquid: coolant temperatures and design checks; gas: parts where it would condense
    checkState(dt) {
      if (this.two) check(this);
      else if (this.domain === "liquid") {
        liquidThermal(this, dt);
        if (dt > 0) this.startBoiling();
      } else gasStateCheck(this);
      for (const e of this.elements) if (e._parts) {
        const [a, b] = e._parts;
        e._Q = a._Q;
        e._Q2 = b._Q;
        setWarn(e, ...(a.warn ? a : b)._warns || []);
      }
      for (const e of this.elements) {
        const on = !this.two && this.bad >= 0 && !e._off && e.t !== "wire" && e._n.includes(this.bad);
        if (on && !e.warn) setWarn(e, NOT_SOLVED);
        else if (!on && e.warn === NOT_SOLVED.text) setWarn(e);
      }
      const x = openEnds(this);
      for (const e of this.elements) if (TYPES[e.t].pump || e.t === "lflow" || e.t === "cyl" || e.t === "ejector" || e.t === "accu" || e.t === "valve4") {
        if (e._ends && e.warn === e._ends) setWarn(e);
        const ends = pumpEnds(e, this, x);
        if (ends) setWarn(e, ends);
        e._ends = ends ? e.warn : "";
      }
    }
    // a liquid reached its boiling point: go on with the calculation of the change of state from the present pressures and temperatures
    startBoiling() {
      if (!this.boils || !canPhase(this.sub, this.sel)) return;
      this.boiled = true;
      const T = this.elements.map((e) => e.T);
      this.phase.two = this.two = true;
      for (const e of this.elements) {
        setWarn(e);
        e._off = offReason(e, "liquid", true) || noStore(e, true);
      }
      init(this, "keep");
      this.elements.forEach((e, i) => {
        if (T[i] !== void 0) e.T = T[i];
      });
      check(this);
    }
    reset() {
      this.boiled = false;
      this.elements.forEach(migrateEl);
      this.t = 0;
      this.tEvent = 0;
      for (const e of this.elements) {
        const T = TYPES[e.t];
        if (T.state) Object.assign(e, T.state);
        if (T.reset) T.reset(e, this);
        setWarn(e);
      }
      this.rebuild(false);
    }
    pressures() {
      return this.net.nodes.map((n) => n.p);
    }
    evaluate() {
      if (this.two) evaluate(this, 0);
      else evalFlows(this.parts, this.pressures(), this.ctx, this.F, null);
    }
    // One implicit (backward Euler) step from p0 by Newton; returns {p, conv, bad}
    solve(p0, dt) {
      const nodes = this.net.nodes, n = nodes.length, ctx = Object.assign(this.ctx, { dt, p0 }), pos = this.dom.positive;
      const p = p0.slice(), Ft = new Float64Array(n);
      const lo = this.floor = cavityFloor(this), held = (i, q) => nodes[i].V * q + (q < lo ? CAVITY * (q - lo) : 0);
      const resid = (q, F) => {
        let r = 0;
        for (let i = 0; i < n; i++) if (nodes[i].fixed == null) {
          const x = F[i] - (held(i, q[i]) - held(i, p0[i])) / dt;
          r += x * x;
        }
        return r;
      };
      let conv = false, worst = Infinity;
      for (let it = 0; it < 12 && !conv; it++) {
        evalFlows(this.parts, p, ctx, this.F, this.J);
        const r0 = resid(p, this.F);
        const A = this.J.map((r) => {
          const a = new Float64Array(n);
          for (let j = 0; j < n; j++) a[j] = -r[j];
          return a;
        });
        const b = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          if (nodes[i].fixed != null) {
            A[i].fill(0);
            A[i][i] = 1;
            b[i] = 0;
            continue;
          }
          const c = (nodes[i].V + (p[i] < lo ? CAVITY : 0)) / dt;
          A[i][i] += c;
          b[i] = this.F[i] - (held(i, p[i]) - held(i, p0[i])) / dt;
        }
        conv = !pos || nodes.every((x, i) => x.fixed != null || Math.abs(b[i]) * dt < 1e-5 * x.V * p[i]);
        worst = 0;
        const d = solveLinear(A, b);
        const full = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          if (nodes[i].fixed != null) {
            full[i] = p[i];
            continue;
          }
          let np = p[i] + d[i];
          if (!isFinite(np)) {
            np = p[i];
            conv = false;
            worst = Infinity;
          }
          if (pos) {
            if (!(np > p[i] * 0.01)) np = p[i] * 0.01;
            if (np < 1e-16) np = 1e-16;
            const r = Math.abs(np - p[i]) / np;
            if (r > 1e-7) conv = false;
            worst = Math.max(worst, r);
          } else {
            const r = Math.abs(np - p[i]) / (1e-3 + Math.abs(np));
            if (Math.abs(np - p[i]) > 1e-9 + 1e-8 * Math.abs(np)) conv = false;
            worst = Math.max(worst, r);
          }
          full[i] = np;
        }
        let lam = 1, best = full;
        if (!conv && it > 0 && isFinite(r0)) {
          let bestR = Infinity;
          for (let k = 0; k < 8; k++) {
            const q = new Float64Array(n);
            for (let i = 0; i < n; i++) q[i] = pos ? p[i] * (full[i] / p[i]) ** lam : p[i] + lam * (full[i] - p[i]);
            evalFlows(this.parts, q, ctx, Ft, null);
            const rq = resid(q, Ft);
            if (rq < bestR) {
              bestR = rq;
              best = q;
            } else if (bestR < r0) break;
            if (rq <= 0.1 * r0) break;
            lam /= 2;
          }
        }
        for (let i = 0; i < n; i++) p[i] = best[i];
      }
      if (conv || worst < 1e-3) return { p, conv: true, bad: -1 };
      evalFlows(this.parts, p, ctx, this.F, null);
      const through = new Float64Array(n);
      for (const e of this.parts) if (e._n) for (const i of e._n) through[i] += Math.abs(e._Q || 0) / 2;
      let bad = -1, most = 1e-4;
      for (let i = 0; i < n; i++) if (nodes[i].fixed == null) {
        const r = Math.abs(this.F[i] - (held(i, p[i]) - held(i, p0[i])) / dt) / (through[i] || 1e-300);
        if (!(r <= most)) {
          most = r;
          bad = i;
        }
      }
      return { p, conv: bad < 0, bad };
    }
    /** Change of the pressures during a step relative to what is accurate enough (1): 2 % in a chamber; parts that store judge it themselves */
    change(p0, p, dt) {
      const ctx = Object.assign(this.ctx, { dt, p0 });
      let c = 0;
      for (const e of this.parts) {
        const T = TYPES[e.t], [a, b] = e._n;
        if (e._off || a === b) continue;
        if (e.t === "chamber") c = Math.max(c, Math.abs(p[a] - p0[a]) / Math.max(p[a], p0[a]) / 0.02);
        else if (T.store && T.coarse(e, p[a], p[b], ctx)) c = Math.max(c, 4);
      }
      return c;
    }
    /** Pressures after a step of at most max; returns its length. The step gets shorter until it is accurate and can be solved. */
    flow(max) {
      const nodes = this.net.nodes, p0 = this.pressures();
      let dt = Math.min(max, this.h), tries = 0, r, c;
      for (; ; tries++, dt /= 2) {
        r = this.solve(p0, dt);
        c = this.change(p0, r.p, dt);
        if (r.conv ? c <= 1.5 || tries >= 20 : tries >= (this.fails > 100 ? 0 : 10)) break;
      }
      this.fails = Math.max(0, this.fails + (r.conv ? -1 : 1));
      this.bad = r.bad;
      const grow = r.conv ? clamp(1 / c, 0.2, 2) : 32;
      if (dt === this.h || tries || grow < 2) this.h = dt * grow;
      const ctx = Object.assign(this.ctx, { dt, p0 }), p = r.p;
      if (this.taken != null) {
        evalFlows(this.parts, p, ctx, this.F, null);
        nodes.forEach((x, i) => {
          if (x.fixed != null && x.fixed > PATM * 1.01) this.taken += Math.max(-this.F[i], 0) * dt;
        });
      }
      for (const e of this.parts) if (TYPES[e.t].store && !e._off && e._n[0] !== e._n[1]) TYPES[e.t].commit(e, p[e._n[0]], p[e._n[1]], ctx);
      nodes.forEach((x, i) => {
        x.p = p[i];
      });
      const end = this.ctx;
      evalFlows(this.parts, p, end, this.F, null);
      end.t = this.t + dt;
      for (const e of this.elements) {
        const T = TYPES[e.t];
        if (T.step && !e._off) T.step(e, dt, p[e._n[0]], p[e._n[1]], end, e._Q || 0);
      }
      return dt;
    }
    /** One step, at most max seconds and as long as accuracy allows; returns its length. The only way time goes on. */
    next(max) {
      if (!(max > 0)) return 0;
      const moving = this.elements.filter((e) => e._parts && TYPES[e.t].maxStep(e) < Infinity);
      let dt = Math.min(max, ...moving.map((e) => TYPES[e.t].maxStep(e)));
      if (this.net.nodes.length) {
        const f = this.elements.map((e) => e.f || 0), T = this.elements.map((e) => e.T);
        if (this.two) step(this, dt);
        else dt = this.flow(dt);
        this.checkState(dt);
        this.elements.forEach((e, i) => {
          const c = Math.max(Math.abs((e.f || 0) - f[i]) / 0.02, T[i] == null || e.T == null ? 0 : Math.abs(e.T - T[i]));
          if (c > 0) this.h = Math.min(this.h, dt / c);
        });
      }
      for (const e of moving) TYPES[e.t].move(e, dt);
      this.t += dt;
      this.checkTimers(dt);
      return dt;
    }
    step(dt) {
      const end = this.t + dt;
      for (let left = dt; left > 1e-9 * dt; ) left -= this.next(left);
      this.t = end;
    }
    nodeP(e, i = 0) {
      return this.net.nodes[e._n[i]].p;
    }
    nodeT(e, i = 0) {
      return this.net.nodes[e._n[i]].T;
    }
  };

  // src/core/sequence.ts
  function sensorOf(e, sim) {
    if (e._off) return null;
    switch (e.t) {
      case "gauge":
      case "chamber":
      case "cup":
      case "source":
        return sim.domain === "liquid" ? { unit: "bar", get: (sim2) => sim2.nodeP(e) } : { unit: "mbar", log: true, get: (sim2) => sim2.nodeP(e) };
      case "ltemp":
        return { unit: "°C", get: (sim2) => sim2.nodeT(e) };
      case "cyl":
        return { unit: "mm", get: () => position(e) * 1e3 };
      case "hmotor":
        return { unit: "rpm", get: () => speed(e) };
      case "lpart":
        return { unit: "°C", get: () => e.T };
      case "evaporator":
        return e.med === "fixed" ? null : { unit: "°C", get: (sim2) => evaporator.T(e, sim2) };
      case "lflow":
      case "lpump":
        if (sim.domain === "gas") return { unit: "sl/min", get: (sim2) => slmOf(e._Q || 0, sim2.ctx), noise: (sim2) => slmOf(1e-15 * METER_C * sim2.nodeP(e), sim2.ctx) };
        if (massFlow(sim)) return { unit: "g/s", get: () => (e._m || 0) * 1e3 };
        return { unit: "l/min", get: () => (e._Q || 0) * 60 };
      default:
        return null;
    }
  }
  function targetOf(u2, unit2) {
    if (u2.unit === "mbar" && unit2 === "bar") return (u2.v - PATM) / 1e3;
    if (u2.unit === "bar" && unit2 === "mbar") return u2.v * 1e3 + PATM;
    return u2.v;
  }
  function simOf(doc) {
    const m = docSubstance(doc), sim = new Sim(m.sub, m.sel);
    sim.custom = m.custom;
    sim.elements = JSON.parse(JSON.stringify(doc.elements));
    if (doc.Tamb != null) sim.Tamb = doc.Tamb;
    sim.reset();
    return sim;
  }
  var switchable = (e) => {
    const T = TYPES[e.t];
    return !!(T && T.toggle && e.sw !== false);
  };
  var CycleRun = class {
    sim;
    cycle;
    steps;
    /** measured steps */
    res;
    /** present step, -1 before the start */
    i;
    done;
    failed;
    /** gas taken from supplies above the atmosphere (compressed air), standard litres */
    used = 0;
    t0 = 0;
    tUse = 0;
    tStart = 0;
    prevT = 0;
    prevV = null;
    constructor(sim, cycle) {
      this.sim = sim;
      this.cycle = cycle;
      this.steps = cycle && cycle.steps || [];
      this.res = [];
      this.i = -1;
      this.done = !this.steps.length;
    }
    byId(id) {
      return this.sim.elements.find((e) => e.id === id);
    }
    /** Back to the start of the circuit, with the valves and pumps of the cycle as they stand before its first step, whatever was
     * clicked or run before. Otherwise the starting pressures would belong to another position of the valves. */
    reset() {
      const sets = this.steps.flatMap((s) => s.set || []);
      for (const id of new Set(sets.map((a) => a.id))) {
        const e = this.byId(id), on = sets.filter((a) => a.id === id).map((a) => !!a.on);
        if (e && switchable(e)) e[TYPES[e.t].toggle] = !on[0] && (on.at(-1) || !on.includes(true));
      }
      this.sim.reset();
    }
    start() {
      this.res = [];
      this.i = -1;
      this.done = false;
      this.t0 = this.tUse = this.sim.t;
      this.used = 0;
      this.sim.taken = 0;
      this.sim.startTimer();
      this.next();
    }
    next() {
      this.i++;
      if (this.i >= this.steps.length) {
        this.done = true;
        return;
      }
      const st = this.steps[this.i];
      for (const a of st.set || []) {
        const e = this.byId(a.id);
        if (e && switchable(e)) e[TYPES[e.t].toggle] = !!a.on;
      }
      this.sim.rebuild(true);
      this.tStart = this.sim.t;
      this.prevT = this.sim.t;
      this.prevV = this.value(st);
    }
    value(st) {
      const u2 = st.until || {};
      if (u2.kind !== "value") return null;
      const e = this.byId(u2.id), s = e && sensorOf(e, this.sim);
      return s ? s.get(this.sim) : null;
    }
    // call after every sim.step
    tick() {
      if (this.done || this.i < 0) return;
      const tUse = this.tUse, q = this.sim.domain === "gas" && this.sim.t > tUse ? slmOf((this.sim.taken || 0) / (this.sim.t - tUse), this.sim.ctx) : 0;
      this.sim.taken = 0;
      this.tUse = this.sim.t;
      const st = this.steps[this.i], u2 = st.until || { kind: "time", s: 0 }, t = this.sim.t;
      let tHit = null;
      if (u2.kind === "time") {
        if (t - this.tStart >= (u2.s || 0) - 1e-9) tHit = this.tStart + (u2.s || 0);
      } else {
        const v = this.value(st);
        if (v == null) {
          this.fail("sensor missing");
          return;
        }
        const s = sensorOf(this.byId(u2.id), this.sim), tv = targetOf(u2, s.unit), hit = u2.op === ">" ? v >= tv : v <= tv;
        if (hit) {
          const v0 = this.prevV, lg = s.log && v > 0 && v0 > 0 && tv > 0;
          const f = lg ? Math.log(tv / v0) / Math.log(v / v0) : (tv - v0) / (v - v0);
          tHit = this.prevT + (t - this.prevT) * (isFinite(f) ? Math.min(Math.max(f, 0), 1) : 1);
        }
        this.prevT = t;
        this.prevV = v;
      }
      this.used += q * (Math.max(tHit ?? t, tUse) - tUse) / 60;
      if (tHit != null) {
        this.res.push({ name: st.name, start: this.tStart, dur: tHit - this.tStart });
        this.next();
        return;
      }
      if (u2.kind === "value" && t - this.tStart > (st.max || 3600)) {
        this.fail("target not reached");
        const v = this.value(st), r = this.res.at(-1);
        if (v != null) r.at = { v, unit: sensorOf(this.byId(u2.id), this.sim).unit };
      }
    }
    fail(why) {
      this.res.push({ name: this.steps[this.i].name, start: this.tStart, dur: this.sim.t - this.tStart, fail: why });
      this.done = true;
      this.failed = why;
    }
    get total() {
      return this.res.reduce((a, r) => a + r.dur, 0);
    }
  };
  function runCycle(doc, opts = {}) {
    const r = runOnce(doc, opts);
    if (opts.dt || r.failed) return r;
    const waits = r.res.filter((x, i) => x.dur > 0 && doc.cycle.steps[i].until?.kind === "value").map((x) => x.dur);
    const dt = Math.max(Math.min(...waits) / 200, r.total / 2e4);
    return waits.length && dt < r.dt / 1.5 ? runOnce(doc, { ...opts, dt }) : r;
  }
  function runOnce(doc, opts) {
    const sim = simOf(doc);
    const dt = opts.dt || (sim.domain === "liquid" ? 0.1 : 0.02);
    const run = new CycleRun(sim, doc.cycle);
    run.reset();
    if (opts.settle) for (let t = 0; t < opts.settle; t += dt * 5) sim.step(dt * 5);
    run.start();
    const tEnd = sim.t + (doc.cycle.steps || []).reduce((a, s) => a + (s.until && s.until.kind === "time" ? s.until.s || 0 : s.max || 3600), 0) + 1;
    let n = 0;
    while (!run.done && sim.t < tEnd && n++ < (opts.maxSteps || 2e6)) {
      sim.step(dt);
      run.tick();
      if (opts.onStep) opts.onStep(sim, run);
    }
    return { res: run.res, total: run.total, used: run.used, failed: run.failed || (run.done ? null : "not finished"), sim, dt };
  }
  function steadyState(doc, opts) {
    opts = opts || {};
    const sim = simOf(doc);
    sim.noHeat = true;
    const tFix = opts.outgasT || 3600;
    for (const e of sim.elements) if (e.t === "chamber") e._tcFix = tFix;
    const sens = sim.elements.map((e) => ({ e, s: sensorOf(e, sim) })).filter((x) => x.s);
    const read = () => sens.map((x) => x.s.get(sim));
    let dt = opts.dt || 0.05, prev = read(), calm = 0, settled = false;
    const tMax = opts.tMax || (sim.two ? 3e5 : 7200);
    while (sim.t < tMax) {
      sim.step(dt);
      const v = read();
      const ch = Math.max(0, ...v.map((x, i) => Math.max(0, Math.abs(x - prev[i]) - (sens[i].s.noise ? sens[i].s.noise(sim) : 0)) / (Math.abs(x) + Math.abs(prev[i]) + 1e-12) / dt));
      prev = v;
      if (ch < 1e-6) {
        if (++calm > 30) {
          settled = true;
          break;
        }
      } else calm = 0;
      dt = Math.min(dt * (sim.two ? 1.15 : 1.05), opts.dtMax || (sim.two ? 300 : 5));
    }
    return { vals: sens.map((x, i) => ({ e: x.e, unit: x.s.unit, v: prev[i] })), t: sim.t, settled, sim };
  }
  function cycleFromNames(c, els) {
    const id = (n) => {
      const e = els.find((x) => x.name === n);
      return e && e.id != null ? e.id : null;
    };
    return { steps: c.map((s) => ({
      name: s.name,
      max: s.max || 600,
      set: (s.set || []).map(([n, on]) => ({ id: id(n), on })).filter((a) => a.id != null),
      until: s.until.kind === "value" ? { kind: "value", id: id(s.until.el), op: s.until.op, v: s.until.v } : { kind: "time", s: s.until.s }
    })) };
  }

  // src/core/index.ts
  var phase = { massFlow, init, step, evaluate, check, charge, infoTwo, results, march, share: share2, fmtG, kvM, tubeM };
  var VAC = {
    // parts and parameters
    TYPES,
    P,
    GAUGES,
    MATERIALS,
    SOLIDS,
    SPECS,
    opening,
    CURVES,
    readCurve,
    parseCurve,
    curveText,
    curveS,
    flowCurve,
    parseBends,
    bendK,
    bendsOf,
    liqKv,
    // connection points, 3/2 valve
    postsOf,
    leadsOf,
    middle,
    shares,
    PATHS,
    portFlows,
    position,
    pistonForce,
    holdingForce,
    fillShare,
    speed,
    // simulation
    Sim,
    DOMAINS,
    modelOf,
    lineFlows,
    netFlow,
    solveLinear,
    factor,
    liquidThermal,
    phase,
    phCount,
    simOf,
    runCycle,
    steadyState,
    CycleRun,
    cycleFromNames,
    sensorOf,
    switchable,
    targetOf,
    // flow and heat transfer
    gasTube,
    isoQ,
    kvQ,
    massFlux,
    tubeC,
    orificeC,
    knudsenC,
    flowRegime,
    gFU,
    rarefaction,
    slm,
    slmOf,
    fricF,
    colebrook,
    regimeOf,
    tubeDp,
    tubeQ,
    kvFlow,
    channelHA,
    nuTube,
    // substances
    SUBSTANCES,
    GASES,
    FLUIDS,
    CUSTOM,
    psat,
    tsat,
    hvap,
    satProp,
    stateAt,
    liquidAt,
    gasAt,
    circuitPhase,
    canPhase,
    offReason,
    migrateEl,
    docSubstance,
    hasPh,
    satPh,
    statePh,
    entropyPh,
    hPs,
    hPT,
    // formatting
    PATM,
    PRESS_UNITS,
    pressUnit,
    setPressUnit,
    toPress,
    fromPress,
    clamp,
    timerText,
    fmtNum,
    fmtP,
    fmtC,
    fmtQ,
    fmtTime,
    fmtBar,
    fmtBarG,
    fmtLmin,
    fmtSlm,
    fmtT,
    fmtW,
    fmtG,
    fmtGasDp
  };
  globalThis.VAC = VAC;
})();

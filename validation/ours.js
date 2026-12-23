// Evaluates expressions (JSON array on stdin) against the simulator's physics; prints JSON results.
for (const f of ['substance-data', 'core']) require('../js/' + f + '.js');
const V = globalThis.VAC;
const air = V.GASES.air;
const FL = V.FLUIDS;
// helpers used by the comparison script
const H = {
  // liquid Δp [Pa] for Q [m³/s] with explicit properties
  dpLiq: (Q, D, L, K, eps, rho, mu) => V.tubeDp(Q, D, L, K, eps, { rho, mu }),
  fd: (Re, eD) => V.fricF(Re, eD),
  nu: (Re, Pr, dL) => V.nuTube(Re, Pr, dL),
  // gas: mass flow [kg/s] through tube; p in Pa abs, D, L, eps in m, T in K
  mGas: (p1, p2, D, L, K, eps, T, mu, M, g) => {
    const gas = Object.assign({}, air, { T, mu, M: M || 28.96, g: g || 1.4 });
    const r = V.gasTube(D * 100, L * 100, K, p1 / 100, p2 / 100, gas, 0, eps * 1000);
    return { m: r.G * Math.PI * D * D / 4, choked: r.choked, Re: r.Re };
  },
  // molecular conductance [l/s] of a tube for air 20 °C (d, l in cm)
  cMol: (d, l) => V.gasTube(d, l, 0, 2e-6, 1e-6, air).Q / 1e-6,
  cTube: (d, l, p1, p2) => V.gasTube(d, l, 0, p1, p2, air).Q / (p1 - p2),
  kvGas: (Kv, p1, p2) => V.kvQ(Kv, p1, p2, air), // mbar·l/s at 20 °C
  isoGas: (C, b, p1, p2) => V.isoQ(C, b, p1, p2, air),
  kvLiq: (pa, pb, Kv, rho) => V.kvFlow(pa, pb, Kv, { rho }), // l/s
};
let inp = '';
process.stdin.on('data', d => { inp += d; });
process.stdin.on('end', () => {
  const out = JSON.parse(inp).map(x => { with (H) return eval(x); }); // eslint-disable-line
  process.stdout.write(JSON.stringify(out));
});

// What every test file uses: ok() for one check, load() for the program files, done() at the end.
let failed = 0, count = 0;
process.exitCode = 1; // a file that ends before done() has failed
const ok = (cond, text) => { count++; if (!cond) failed++; console.log((cond ? 'ok   ' : 'FAIL ') + text); };
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b); // false for NaN, too
// comparison with a published value, tolerance in percent
const within = (name, value, ref, tol) => { const dev = (value / ref - 1) * 100; ok(Math.abs(dev) <= tol, `${name}: ${value.toPrecision(5)} vs ${ref} (${dev >= 0 ? '+' : ''}${dev.toFixed(2)} %, tol ${tol} %)`); };
const load = (...files) => { for (const f of ['substance-data', 'core', ...files]) require('../js/' + f + '.js'); return globalThis.VAC; };
const done = () => { console.log(`\n${count - failed} of ${count} checks passed`); process.exit(failed || !count ? 1 : 0); };
module.exports = { ok, near, within, load, done };

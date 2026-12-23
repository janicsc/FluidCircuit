/* Dense linear solver. */

export const solveLinear = (A: Float64Array[], b: Float64Array) => solveAll(A, [b])[0];
/** The same matrix with several right-hand sides; A and the sides are overwritten */
export function solveAll(A: Float64Array[], B: Float64Array[]) {
  const n = A.length;
  for (let c = 0; c < n; c++) {
    let piv = c, mx = Math.abs(A[c][c]);
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > mx) { mx = Math.abs(A[r][c]); piv = r; }
    if (mx === 0) continue;
    if (piv !== c) { [A[c], A[piv]] = [A[piv], A[c]]; for (const b of B) [b[c], b[piv]] = [b[piv], b[c]]; }
    const d = A[c][c];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / d;
      if (f === 0) continue;
      const Ar = A[r], Ac = A[c];
      for (let k = c; k < n; k++) Ar[k] -= f * Ac[k];
      for (const b of B) b[r] -= f * b[c];
    }
  }
  return B.map(b => {
    const x = new Float64Array(n);
    for (let r = n - 1; r >= 0; r--) {
      let s = b[r];
      for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
      x[r] = A[r][r] !== 0 ? s / A[r][r] : 0;
    }
    return x;
  });
}
/** Matrix exponential by scaling and squaring of the Taylor series, for small matrices */
export function expm(A: Float64Array[]): Float64Array[] {
  const n = A.length, norm = Math.max(...A.map(r => r.reduce((a, x) => a + Math.abs(x), 0)));
  const k = Math.max(0, Math.ceil(Math.log2(norm || 1)) + 1), f = 2 ** -k;
  const mul = (X: Float64Array[], Y: Float64Array[], g: number) => X.map(r => { const o = new Float64Array(n); for (let i = 0; i < n; i++) if (r[i]) for (let j = 0; j < n; j++) o[j] += r[i] * Y[i][j] * g; return o; });
  let term = A.map((_, i) => { const r = new Float64Array(n); r[i] = 1; return r; }), S = term.map(r => r.slice());
  for (let i = 1; i <= 14; i++) { term = mul(term, A, f / i); S.forEach((r, a) => term[a].forEach((x, b) => { r[b] += x; })); }
  for (let i = 0; i < k; i++) S = mul(S, S, 1);
  return S;
}

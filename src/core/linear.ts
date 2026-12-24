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
/** LU decomposition for repeated use of one matrix: returns the solver for a right-hand side; A is overwritten */
export function factor(A: Float64Array[]) {
  const n = A.length, perm = A.map((_, i) => i);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (piv !== c) { [A[c], A[piv]] = [A[piv], A[c]]; [perm[c], perm[piv]] = [perm[piv], perm[c]]; }
    const Ac = A[c];
    if (Ac[c] === 0) continue;
    for (let r = c + 1; r < n; r++) {
      const Ar = A[r], f = Ar[c] / Ac[c];
      Ar[c] = f;
      if (f) for (let k = c + 1; k < n; k++) Ar[k] -= f * Ac[k];
    }
  }
  return (b: ArrayLike<number>) => {
    const x = new Float64Array(n);
    for (let r = 0; r < n; r++) { let s = b[perm[r]]; const Ar = A[r]; for (let k = 0; k < r; k++) s -= Ar[k] * x[k]; x[r] = s; }
    for (let r = n - 1; r >= 0; r--) { let s = x[r]; const Ar = A[r]; for (let k = r + 1; k < n; k++) s -= Ar[k] * x[k]; x[r] = Ar[r] ? s / Ar[r] : 0; }
    return x;
  };
}

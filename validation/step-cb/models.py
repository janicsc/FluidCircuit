"""Estimating ISO 6358 C and b from 1D geometry (d, L, D) of a short-tube orifice.

All models produce a mass-flow curve q(p2/p1) at p1 = 500 kPa abs, T = 293.15 K (as in the test), and C and b are
then evaluated exactly like the test standard does with measured points:
  C = q_max / (p1 * rho0)          rho0 = 1.185 kg/m3 (ANR)
  b = least-squares fit of q/q_max = sqrt(1 - ((x - b)/(1 - b))^2) over the curve points.

Models
  A  'aperture'  : what the simulator's aperture/equivalent-orifice element does today: C = Cd * 0.1992 * A[mm2]
                   (Cd = 0.86 sharp edge), choked below 0.528 -> b = 0.528. Ignores L and D.
  B  '1D'        : new compressible 1D loss model built only from the STEP geometry:
                   isentropic inlet contraction to the vena contracta (Cc(beta) for a sharp edge),
                   Borda-Carnot re-expansion to the bore, Fanno friction along the bore, exit expansion into the port.
                   Chokes at the vena contracta or at the bore exit, whichever comes first.
  Y  'Yang eq.20': empirical formula fitted by the paper to these same 14 parts (not independent, reference only).
"""
import math

K, R, CP = 1.4, 287.05, 1004.5
T0, RHO0, MU = 293.15, 1.185, 1.81e-5
P1 = 500e3
QSTAR = math.sqrt(K / (R * T0)) * (2 / (K + 1)) ** ((K + 1) / (2 * (K - 1)))  # choked mass flux / p0


def iso_curve(x, b):
    if x <= b:
        return 1.0
    return math.sqrt(max(0.0, 1 - ((x - b) / (1 - b)) ** 2))


def fit_cb(points):
    """points: [(p2/p1, q)] -> C [dm3/(s bar)], b"""
    qmax = max(q for _, q in points)
    C = qmax / (P1 * RHO0) * 1e8
    best = None
    for i in range(1, 900):
        b = i / 1000
        e = sum((q / qmax - iso_curve(x, b)) ** 2 for x, q in points)
        if best is None or e < best[0]:
            best = (e, b)
    return C, best[1]


# ---------------- model A: aperture (simulator today) ----------------
def model_aperture(d, L, D, cd=0.86):
    A = math.pi * d * d / 4
    return cd * 0.1992 * A, 0.528


# ---------------- model Y: Yang et al. eq. (20) ----------------
def model_yang(d, L, D):
    beta = d / D
    return d * d / math.sqrt(54 - 48 * beta ** 2 + L / d), None


# ---------------- model B: compressible 1D loss model ----------------
def _mflux_isen(M):
    return math.sqrt(K / (R * T0)) * M * (1 + (K - 1) / 2 * M * M) ** (-(K + 1) / (2 * (K - 1)))  # * p0


def _mach_from_flux(g):  # subsonic root of g = flux/p0
    if g > _mflux_isen(1.0):
        return None
    lo, hi = 0.0, 1.0
    for _ in range(80):
        m = (lo + hi) / 2
        if _mflux_isen(m) < g:
            lo = m
        else:
            hi = m
    return (lo + hi) / 2


def _fanno(M):  # f L*/D (Darcy f)
    M2 = M * M
    return (1 - M2) / (K * M2) + (K + 1) / (2 * K) * math.log((K + 1) * M2 / (2 + (K - 1) * M2))


def _fanno_inv(v):  # subsonic M with fanno(M) = v
    lo, hi = 1e-4, 1.0
    for _ in range(100):
        m = (lo + hi) / 2
        if _fanno(m) > v:
            lo = m
        else:
            hi = m
    return (lo + hi) / 2


def _expand(m, p_a, u_a, A_to):
    """Sudden expansion of a stream (mass flow m, pressure p_a acting on the whole new area, velocity u_a)
    into area A_to. Momentum: p_a*A + m*u_a = p*A + m*u ; energy T = T0 - u^2/(2cp); mass m = rho u A."""
    mom = p_a * A_to + m * u_a
    # solve for u (subsonic root): p(u) = m R T(u) / (u A) ; f(u) = p(u)*A + m u - mom = 0
    def f(u):
        T = T0 - u * u / (2 * CP)
        return m * R * T / u + m * u - mom
    lo, hi = 1e-6, math.sqrt(K * R * T0 * 2 / (K + 1))  # up to sonic
    if f(hi) > 0:
        return None
    for _ in range(100):
        mid = (lo + hi) / 2
        if f(mid) > 0:
            lo = mid
        else:
            hi = mid
    u = (lo + hi) / 2
    T = T0 - u * u / (2 * CP)
    return m * R * T / (u * A_to), u, T


def cc_sharp(beta, r=1.0):
    """Contraction coefficient of a sharp-edged inlet. Incompressible: Weisbach 0.63 + 0.37 beta^3.
    Compressible: the jet contracts less as the pressure ratio r = p_vc/p0 falls; for a sharp edge Cc reaches
    about 0.84 when the vena contracta chokes (Bragg 1960, Perry 1949). Linear in (1 - r) up to r = 0.528."""
    ci = 0.63 + 0.37 * beta ** 3
    ch = ci + (1 - ci) * 0.57
    return ci + (ch - ci) * min(1.0, (1 - r) / (1 - 0.528))


def model_1d(d, L, D, f_override=None, n=40):
    A = math.pi * d * d / 4
    # areas in m2 for the flow functions
    def p2(m):
        A_m, AD_m = A * 1e-6, math.pi * D * D / 4 * 1e-6
        beta = d / D
        rho1 = P1 / (R * T0)
        p01 = P1 + 0.5 * rho1 * (m / (rho1 * AD_m)) ** 2
        # vena contracta: find pressure ratio r = p_vc/p0 (>= critical) that passes m with Cc(beta, r)
        rc = (2 / (K + 1)) ** (K / (K - 1))
        Mof = lambda rr: math.sqrt(max(0.0, 2 / (K - 1) * (rr ** (-(K - 1) / K) - 1)))
        cap = lambda rr: cc_sharp(beta, rr) * A_m * p01 * _mflux_isen(Mof(rr))
        if m > cap(rc):
            return None
        lo_r, hi_r = rc, 1.0
        for _ in range(80):
            mid = (lo_r + hi_r) / 2
            if cap(mid) > m:
                lo_r = mid
            else:
                hi_r = mid
        r = (lo_r + hi_r) / 2
        Mc = Mof(r)
        Ac = cc_sharp(beta, r) * A_m
        Tc = T0 / (1 + (K - 1) / 2 * Mc * Mc)
        pc = p01 * (Tc / T0) ** (K / (K - 1))
        uc = Mc * math.sqrt(K * R * Tc)
        st = _expand(m, pc, uc, A_m)
        if st is None:
            return None
        p, u, T = st
        M = u / math.sqrt(K * R * T)
        Lf = max(L - d, 0.0) / 1000
        Re = m / A_m * (d / 1000) / MU
        fd = f_override if f_override else (64 / Re if Re < 2300 else 0.3164 * Re ** -0.25)
        v = _fanno(M) - fd * Lf / (d / 1000)
        if v < 0:
            return None
        Me = _fanno_inv(v) if Lf > 0 else M
        ratio = lambda MM: (1 / MM) * math.sqrt((K + 1) / (2 + (K - 1) * MM * MM))
        pe = p / ratio(M) * ratio(Me)
        Te = T0 / (1 + (K - 1) / 2 * Me * Me)
        ue = Me * math.sqrt(K * R * Te)
        st = _expand(m, pe, ue, AD_m)
        return None if st is None else st[0]
    # choking limit: largest m with a valid solution
    lo, hi = 0.0, P1 * QSTAR * A * 1e-6 * 1.2
    for _ in range(80):
        mid = (lo + hi) / 2
        if p2(mid) is not None:
            lo = mid
        else:
            hi = mid
    mmax = lo
    pts = []
    for i in range(1, n + 1):
        m = mmax * (1 - (1 - i / n) ** 2) if i < n else mmax * 0.999999
        pp = p2(m)
        if pp is not None:
            pts.append((pp / P1, m))
    # choked branch: flat below the last point
    xs = min(x for x, _ in pts)
    for j in range(10):
        pts.append((xs * j / 10, mmax))
    return fit_cb(pts) + (pts,)


if __name__ == '__main__':
    for d, L in ((0.5, 2), (1, 5), (2, 20), (5, 2), (5, 50)):
        C, b, _ = model_1d(d, L, 10)
        print(d, L, 'aperture', model_aperture(d, L, 10), '1D C=%.4f b=%.3f' % (C, b), 'Yang', model_yang(d, L, 10)[0])

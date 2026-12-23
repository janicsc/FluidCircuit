"""Compare the simulator's physics with reference tools, textbook and standard cases.

References:
  fluids / ht (Caleb Bell, open-source engineering libraries; reproduce the solved
  problems of Crane TP-410), CoolProp (fluid properties), Crane TP-410 published
  answers, VDI Heat Atlas, IEC 60534-2-1, VDI/VDE 2173, Clausing/Santeler.

Run:  pip install fluids ht CoolProp && python validation/compare.py > validation/results.md
"""
import json, math, subprocess, os
import fluids
from fluids import friction_factor, isothermal_gas, P_isothermal_critical_flow, nearest_pipe
import ht
from CoolProp.CoolProp import PropsSI

HERE = os.path.dirname(os.path.abspath(__file__))
rows = []


def ours(exprs):
    out = subprocess.run(['node', os.path.join(HERE, 'ours.js')], input=json.dumps(exprs),
                         capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def add(group, case, qty, ref, src, val, tol):
    dev = (val - ref) / ref * 100
    rows.append((group, case, qty, ref, src, val, dev, abs(dev) <= tol, tol))


def water(T):
    return PropsSI('D', 'T', T + 273.15, 'P', 3e5, 'Water'), PropsSI('V', 'T', T + 273.15, 'P', 3e5, 'Water')


# ---------------------------------------------------------------- liquids
# 1. Friction factor grid vs exact Colebrook (fluids.Colebrook)
grid = [(Re, eD) for Re in (3e3, 1e4, 1e5, 1e6, 1e7) for eD in (0, 1e-5, 1e-4, 1e-3, 1e-2, 5e-2)]
res = ours([f'fd({Re},{eD})' for Re, eD in grid])
worst = max(abs(r / fluids.Colebrook(Re, eD) - 1) for r, (Re, eD) in zip(res, grid)) * 100
rows.append(('Liquid', 'Moody chart: 30 points Re 3e3–1e7, ε/D 0–0.05', 'max |dev| f vs Colebrook', 0, 'fluids.Colebrook (exact)', worst, worst, worst < 1e-3, 1e-3))

# 2. Crane TP-410 example 7.1: water 30 °C, 50 mm smooth plastic pipe, 200 l/min
rho, mu = water(30)
_, Di, _, _ = nearest_pipe(Di=0.05)
Q = 0.2 / 60
v = Q / (math.pi / 4 * Di ** 2)
Re = rho * v * Di / mu
f = ours([f'fd({Re},{1.5e-6 / Di})'])[0]
add('Liquid', 'Crane TP-410 ex. 7.1 (water 30 °C, 50 mm plastic, 200 l/min)', 'Darcy f', 0.0179, 'Crane (published)', f, 2.5)
add('Liquid', 'Crane TP-410 ex. 7.1', 'Darcy f', friction_factor(Re, 1.5e-6 / Di), 'fluids', f, 0.5)

# 3. Pumps & Systems (Hardee 2015): 100 ft of 4" sch 40 steel, 400 gpm water → 8.46 ft head
rho, mu = water(15.6)
_, Di, _, _ = nearest_pipe(NPS=4, schedule='40')
Q = 400 * 3.785411784e-3 / 60
dp = ours([f'dpLiq({Q},{Di},{100 * 0.3048},0,{0.0018 * 0.0254},{rho},{mu})'])[0]
add('Liquid', '100 ft 4" sch40 steel, 400 gpm water 60 °F', 'head loss ft', 8.46, 'Pumps & Systems, Apr 2015', dp / (rho * 9.80665) / 0.3048, 3)

# 4. Typical cooling hoses vs fluids (Darcy–Weisbach + K = 2), water 20 °C, 2 m
rho, mu = water(20)
cases = [(d, q) for d in (4, 6, 8, 10, 13) for q in (0.5, 2, 5, 10, 20)]
ex = [f'dpLiq({q / 6e4},{d / 1e3},2,2,1.5e-6,{rho},{mu})' for d, q in cases]
for (d, q), dp in zip(cases, ours(ex)):
    D = d / 1e3; v = q / 6e4 / (math.pi / 4 * D * D); Re = rho * v * D / mu
    if 2000 < Re < 4000:
        continue  # transition band: models differ on purpose (see notes)
    ref = (friction_factor(Re, 1.5e-6 / D) * 2 / D + 2) * rho * v * v / 2
    add('Liquid', f'Hose ⌀{d} mm × 2 m + K 2, {q} l/min (Re {Re:.0f})', 'Δp', ref, 'fluids (Colebrook + K)', dp, 0.5)

# 5. Kv definition (IEC 60534 / VDI/VDE 2173): Kv 1, Δp 1 bar water → 1 m³/h
q = ours(['kvLiq(1,0,1,1000)'])[0] * 3.6
add('Liquid', 'Valve Kv 1, Δp 1 bar, water', 'flow m³/h', 1.0, 'IEC 60534 definition', q, 0.25)
q = ours(['kvLiq(0.5,0,2.5,1045)'])[0] * 3.6
add('Liquid', 'Valve Kv 2.5, Δp 0.5 bar, ρ 1045', 'flow m³/h', 2.5 * math.sqrt(0.5 * 1000 / 1045), 'IEC 60534', q, 0.25)

# 6. Heat transfer: VDI Heat Atlas G1 vs ht library
for Re in (1e4, 3e4, 1e5):
    Pr = 7.0
    nu = ours([f'nu({Re},{Pr},0)'])[0]
    fd = friction_factor(Re, 0)
    add('Heat', f'Turbulent Re {Re:.0e}, Pr 7, fully developed', 'Nu', ht.conv_internal.turbulent_Gnielinski(Re, Pr, fd), 'ht Gnielinski (Re−1000 form)', nu, 12)
    add('Heat', f'Turbulent Re {Re:.0e}, Pr 7', 'Nu', ht.conv_internal.turbulent_Dittus_Boelter(Re, Pr, heating=True), 'Dittus–Boelter', nu, 20)
nu = ours(['nu(500,7,1e-6)'])[0]
add('Heat', 'Laminar, fully developed (L/D → ∞)', 'Nu', 3.66, 'textbook (const. wall T)', nu, 0.5)
for Re, LD in ((1000, 50), (1500, 200)):
    nu = ours([f'nu({Re},7,{1 / LD})'])[0]
    add('Heat', f'Laminar developing, Re {Re}, Pr 7, L/D {LD}', 'Nu', ht.conv_internal.laminar_entry_Baehr_Stephan(Re, 7, LD, 1), 'ht Baehr–Stephan', nu, 10)

# ---------------------------------------------------------------- gases
MU, T20 = 1.82e-5, 293.15
R = 8314.46 / 28.96


def iso_ref(P1, P2, D, L, K, eps, T, mu):
    """Isothermal compressible flow incl. choking, fluids library, f iterated."""
    rho = P1 / (R * T); fd = 0.02
    for _ in range(30):
        fdt = fd + K * D / L
        Pc = P_isothermal_critical_flow(P1, fdt, D, L)
        m = isothermal_gas(rho, fdt, P1=P1, P2=max(P2, Pc), L=L, D=D)
        Re = 4 * m / (math.pi * D * mu)
        fd = friction_factor(Re, eps / D)
    return m


def fanno_ref(P0, P2, D, L, eps, T0, mu, g=1.4):
    """Adiabatic flow with friction (Fanno) from a reservoir through an isentropic inlet."""
    A = math.pi * D * D / 4
    fan = lambda M: (1 - M * M) / (g * M * M) + (g + 1) / (2 * g) * math.log((g + 1) * M * M / (2 + (g - 1) * M * M))
    pr = lambda M: 1 / M * math.sqrt((g + 1) / (2 + (g - 1) * M * M))  # p/p*
    def mdot(M1):
        p1 = P0 * (1 + (g - 1) / 2 * M1 * M1) ** (-g / (g - 1)); T1 = T0 / (1 + (g - 1) / 2 * M1 * M1)
        return p1 / (R * T1) * M1 * math.sqrt(g * R * T1) * A, p1
    fd = 0.02
    for _ in range(20):
        fl = fd * L / D
        lo, hi = 1e-6, 1.0  # inlet Mach giving choked exit
        for _ in range(100):
            m_ = (lo + hi) / 2
            lo, hi = (m_, hi) if fan(m_) > fl else (lo, m_)
        M1c = lo; mc, p1c = mdot(M1c)
        pstar = p1c / pr(M1c)
        if pstar >= P2:
            m = mc
        else:
            lo, hi = 1e-7, M1c
            for _ in range(100):
                M1 = (lo + hi) / 2
                x = fan(M1) - fl
                l2, h2 = M1, 1.0
                for _ in range(100):
                    M2 = (l2 + h2) / 2
                    l2, h2 = (M2, h2) if fan(M2) > x else (l2, M2)
                p1 = mdot(M1)[1]
                pe = p1 / pr(M1) * pr(M2)
                lo, hi = (M1, hi) if pe > P2 else (lo, M1)
            m = mdot(M1)[0]
        fd = friction_factor(4 * m / (math.pi * D * mu), eps / D)
    return m


# 7. Crane TP-410 ex. 7.22: air 19.3 psig, 100 °F, 10 ft of 1/2" sch 80 to atmosphere, exit K = 1
T = (100 - 32) / 1.8 + 273.15; P1 = 19.3 * 6894.757 + 101325
_, Di, _, _ = nearest_pipe(NPS=0.5, schedule=80)
r = ours([f'mGas({P1},101325,{Di},{10 * 0.3048},1,{0.0018 * 0.0254},{T},1.9e-5)'])[0]
rho_std = 101325 / (R * 288.706)  # 60 °F, 1 atm
add('Gas', 'Crane TP-410 ex. 7.22: air 19.3 psig → atm, 10 ft ½" sch80', 'scfh', 3762, 'Crane (published)', r['m'] / rho_std * 3600 / 0.3048 ** 3, 5)
add('Gas', 'Crane TP-410 ex. 7.22', 'scfh', 3773.6, 'fluids (isothermal)', r['m'] / rho_std * 3600 / 0.3048 ** 3, 3)

# 8. Crane TP-410 ex. 7.16: air 65 psig, 115 °F, 75 ft of 1" sch 40, 100 scfm → Δp
T = (115 - 32) / 1.8 + 273.15; P1 = 65 * 6894.757 + 101325
_, Di, _, _ = nearest_pipe(NPS=1, schedule=40)
mt = 100 * 0.3048 ** 3 / 60 * rho_std
lo, hi = P1 * 0.5, P1
for _ in range(50):
    P2 = (lo + hi) / 2
    m = ours([f'mGas({P1},{P2},{Di},{75 * 0.3048},0,{0.0018 * 0.0254},{T},1.93e-5)'])[0]['m']
    lo, hi = (lo, P2) if m < mt else (P2, hi)
add('Gas', 'Crane TP-410 ex. 7.16: air 65 psig, 75 ft 1" sch40, 100 scfm', 'Δp psi', 2.61, 'Crane (published, tabular)', (P1 - P2) / 6894.757, 6)
add('Gas', 'Crane TP-410 ex. 7.16', 'Δp psi', 2.715, 'fluids (isothermal)', (P1 - P2) / 6894.757, 3)

# 9. Typical pneumatic / vent lines: isothermal (fluids) and adiabatic Fanno
for P1b, P2b, d, L in ((7, 1.013, 4, 3), (7, 1.013, 6, 10), (2.5, 0.05, 4, 3), (1.5, 0.01, 4, 0.5), (1.5, 1.0, 4, 3), (7, 6, 8, 5), (2, 1.0, 2.5, 1)):
    P1, P2 = P1b * 1e5, P2b * 1e5; D = d / 1e3
    r = ours([f'mGas({P1},{P2},{D},{L},0,1.5e-6,{T20},{MU})'])[0]
    tag = f'{P1b}→{P2b} bar(a), ⌀{d} mm × {L} m' + (' (choked)' if r['choked'] else '')
    add('Gas', tag, 'mass flow', iso_ref(P1, P2, D, L, 0, 1.5e-6, T20, MU), 'fluids isothermal', r['m'], 1.5)
    add('Gas', tag, 'mass flow', fanno_ref(P1, P2, D, L, 1.5e-6, T20, MU), 'adiabatic Fanno', r['m'], 12)

# 10. Valve flow coefficient for gases: VDI/VDE 2173 (model) vs IEC 60534-2-1 and Swagelok Cv formula
for p1, p2 in ((7000, 6000), (7000, 4000), (2000, 1013), (7000, 1013)):
    q = ours([f'kvGas(1,{p1},{p2})'])[0]  # mbar·l/s at 20 °C
    m_ours = q * 100 * 1e-3 / (R * T20)
    x = min((p1 - p2) / p1, 1.0 / 1.4 * 1.4 * 0.72)  # Fγ·xT with xT = 0.72
    Y = 1 - x / (3 * 0.72)
    rho1 = p1 * 100 / (R * T20)
    m_iec = 31.6 * 1 * Y * math.sqrt(x * p1 / 1000 * rho1) / 3600
    dp = min(p1 - p2, p1 / 2) / 1000
    q_sw = 6950 * (1 / 0.865) * p1 / 1000 * (1 - 2 * dp / (3 * p1 / 1000)) * math.sqrt(dp / (p1 / 1000 * 1.0 * T20))  # std l/min
    m_sw = q_sw / 60 * 1e-3 * 101325 / (R * 273.15)
    tag = f'Kv 1 (Cv 1.156), {p1 / 1000:g} → {p2 / 1000:g} bar(a)'
    add('Gas', tag, 'mass flow', m_iec, 'IEC 60534-2-1 (xT 0.72)', m_ours, 15)
    add('Gas', tag, 'mass flow', m_sw, 'Swagelok Cv formula', m_ours, 10)

# ---------------------------------------------------------------- vacuum
clausing = {0.1: 0.9524, 1: 0.6720, 2: 0.5136, 10: 0.1909, 100: 0.02529}  # L/R → transmission probability
for LR, a in clausing.items():
    c = ours([f'cMol(1,{LR * 0.5})'])[0]
    add('Vacuum', f'Molecular tube L/R = {LR}', 'conductance l/s', 11.6 * math.pi / 4 * a, 'Clausing factor (table)', c, 1)
c = ours(['cTube(4,400,1.001,0.999)'])[0]
add('Vacuum', 'DN40 × 4 m at 1 mbar', 'conductance l/s', 135 * 4 ** 4 / 400 * 1 + 12.1 * 4 ** 3 / 400 * (1 + 192 * 4) / (1 + 237 * 4), 'Knudsen eq. (Leybold 1.26)', c, 3)
c = ours(['cTube(4,400,1.001e-5,0.999e-5)'])[0]
add('Vacuum', 'DN40 × 4 m molecular', 'conductance l/s', 12.1 * 4 ** 3 / 400, 'Leybold 1.26 (long tube)', c, 4)
c = ours(['cTube(1,1000,10.001,9.999)'])[0]
add('Vacuum', '⌀10 mm × 10 m at 10 mbar (laminar)', 'conductance l/s', 135 * 1 / 1000 * 10 + 12.1 / 1000 * (1 + 1920) / (1 + 2370), 'Knudsen eq. (Leybold 1.26)', c, 3)

# ---------------------------------------------------------------- fluid properties
props = [('water20', 'Water', 20), ('water40', 'Water', 40), ('eg30', 'INCOMP::MEG-30%', 20), ('pg30', 'INCOMP::MPG-30%', 20)]
fl = ours([f'[FL.{k}.rho, FL.{k}.mu, FL.{k}.cp, FL.{k}.k]' for k, _, _ in props])
for (k, cp_name, T), (rho, mu, cp, kk) in zip(props, fl):
    for name, val, key, tol in (('density', rho, 'D', 1.5), ('viscosity', mu, 'V', 12), ('heat capacity', cp, 'C', 3), ('conductivity', kk, 'L', 6)):
        ref = PropsSI(key, 'T', T + 273.15, 'P', 3e5, cp_name)
        add('Props', f'{k}', name, ref, 'CoolProp', val, tol)

# ---------------------------------------------------------------- output
fmt = lambda x: f'{x:.4g}'
print('| Group | Case | Quantity | Reference | Source | Simulator | Dev. % | Tol. % | |')
print('|---|---|---|---|---|---|---|---|---|')
for g, c, q, ref, src, val, dev, okk, tol in rows:
    print(f'| {g} | {c} | {q} | {fmt(ref)} | {src} | {fmt(val)} | {dev:+.2f} | {tol:g} | {"✓" if okk else "✗"} |')
n_bad = sum(1 for r in rows if not r[7])
print(f'\n{len(rows)} comparisons, {n_bad} outside tolerance.')

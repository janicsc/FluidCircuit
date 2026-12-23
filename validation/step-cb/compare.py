"""Run: STEP file -> geometry extraction -> C, b estimates -> comparison with measurements.
Writes steps/*.step, results.json and prints a markdown table.  Needs: pip install gmsh (plus libGLU)."""
import json
import math
import os
import sys

import data
import models
import step_geom

HERE = os.path.dirname(os.path.abspath(__file__))
os.makedirs(os.path.join(HERE, 'steps'), exist_ok=True)

cfd = {}
p = os.path.join(HERE, 'cfd_results.json')
if os.path.exists(p):
    cfd = json.load(open(p))

rows = []
for c in data.yang_cases():
    name = f"orifice_d{c['d']:g}_L{c['L']:g}"
    f = os.path.join(HERE, 'steps', name + '.step')
    step_geom.make_step(f, c['d'], c['L'], c['D'])
    g = step_geom.extract(f, 400)
    d, L, D = g['d_min'], g['L'], g['D']
    Ca, ba = models.model_aperture(d, L, D)
    C1, b1, _ = models.model_1d(d, L, D)
    Cy, _ = models.model_yang(d, L, D)
    r = dict(name=name, src=c['src'], d_nom=c['d'], L_nom=c['L'], d=d, L=L, D=D,
             C_meas=c['C'], b_meas=c['b'], C_ap=Ca, b_ap=ba, C_1d=C1, b_1d=b1, C_yang=Cy)
    if name in cfd:
        r.update(C_cfd=cfd[name]['C'], b_cfd=cfd[name].get('b'))
    rows.append(r)
    print(name, 'extracted d=%.3f L=%.2f D=%.2f' % (d, L, D), file=sys.stderr)

extra = []
for c in data.extra_cases():
    Ca, _ = models.model_aperture(c['d'], c['L'], c['D'])
    C1, b1, _ = models.model_1d(c['d'], c['L'], c['D'])
    extra.append(dict(c, C_ap=Ca, C_1d=C1, b_1d=b1))

json.dump(dict(yang=rows, extra=extra), open(os.path.join(HERE, 'results.json'), 'w'), indent=1)


def e(x, ref):
    return f'{(x - ref) / ref * 100:+.0f} %'


print('| Part (nominal) | d, L from STEP [mm] | C meas | C aperture | C 1D | C CFD | b meas | b aperture | b 1D | b CFD |')
print('|---|---|---|---|---|---|---|---|---|---|')
for r in rows:
    cc = f"{r['C_cfd']:.3g} ({e(r['C_cfd'], r['C_meas'])})" if 'C_cfd' in r else '–'
    bc = f"{r['b_cfd']:.2f}" if r.get('b_cfd') else '–'
    print(f"| d {r['d_nom']:g} × L {r['L_nom']:g} | {r['d']:.2f}, {r['L']:.1f} | {r['C_meas']:.3g} | "
          f"{r['C_ap']:.3g} ({e(r['C_ap'], r['C_meas'])}) | {r['C_1d']:.3g} ({e(r['C_1d'], r['C_meas'])}) | {cc} | "
          f"{r['b_meas']:.2f} | {r['b_ap']:.2f} | {r['b_1d']:.2f} | {bc} |")


def stats(key, ref, rs):
    errs = [abs(r[key] - r[ref]) / r[ref] * 100 for r in rs if r.get(key) is not None]
    return f'mean |err| {sum(errs) / len(errs):.1f} %, max {max(errs):.1f} % (n={len(errs)})' if errs else '–'


def bstats(key, rs):
    errs = [abs(r[key] - r['b_meas']) for r in rs if r.get(key) is not None]
    return f'mean |Δb| {sum(errs) / len(errs):.3f}, max {max(errs):.3f}' if errs else '–'


print()
for k in ('C_ap', 'C_1d', 'C_cfd', 'C_yang'):
    print(f'- {k}: {stats(k, "C_meas", rows)}')
for k in ('b_ap', 'b_1d', 'b_cfd'):
    print(f'- {k}: {bstats(k, rows)}')
print()
print('| Extra source | d [mm] | L/d | β | C meas | C aperture | C 1D |')
print('|---|---|---|---|---|---|---|')
for r in extra:
    print(f"| {r['src']} | {r['d']:.2f} | {r['L'] / r['d']:.2g} | {r['d'] / r['D']:.3f} | {r['C']:.3g} | "
          f"{r['C_ap']:.3g} ({e(r['C_ap'], r['C'])}) | {r['C_1d']:.3g} ({e(r['C_1d'], r['C'])}) |")
print(f"\n- extra C_ap: {stats('C_ap', 'C', extra)}\n- extra C_1d: {stats('C_1d', 'C', extra)}")

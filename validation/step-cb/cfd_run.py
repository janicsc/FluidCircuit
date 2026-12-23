"""Runs the OpenFOAM orifice cases and evaluates them like an ISO 6358 test.

For each part: a sweep of outlet pressures; per run the mass flow (outlet patch phi) and the area-averaged static
pressures at the two taps. C from the largest (choked) mass flow, b from the least-squares ISO fit of q/q_max over
p2/p1 (same procedure as models.fit_cb, with the measured p1 of each run).
Function objects are avoided (the Ubuntu OpenFOAM 1912 package fails on them); fields are read from disk.

Usage: python3 cfd_run.py <workdir> name d L D [name d L D ...]   -> appends to cfd_results.json
"""
import json
import math
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import cfd_case
import models

HERE = os.path.dirname(os.path.abspath(__file__))
RATIOS = [0.2, 0.5, 0.65, 0.8, 0.92]
P0 = 500e3
FOAM = 'source /usr/share/openfoam/etc/bashrc >/dev/null 2>&1; '
WEDGE = 360 / 5.0


def sh(cmd, cwd):
    return subprocess.run(['bash', '-c', FOAM + cmd], cwd=cwd, capture_output=True, text=True)


def read_list(txt, key_patch=None):
    m = re.search(r'nonuniform List<scalar>\s*(\d+)\s*\(([^)]*)\)', txt)
    if m:
        return [float(x) for x in m.group(2).split()]
    m = re.search(r'uniform\s+([-\d.eE+]+)', txt)
    return [float(m.group(1))] if m else []


def patch_sum(case, t, field, patch):
    s = open(os.path.join(case, t, field)).read()
    b = s[s.index('boundaryField'):]
    i = b.index(patch)
    blk = b[i:b.index('}', b.index('{', i))]
    return sum(read_list(blk))


def read_vtk(case, t):
    sh('foamToVTK -ascii -legacy -latestTime -no-boundary -no-point-data -fields "(p)" -overwrite >/dev/null 2>&1', case)
    d = os.path.join(case, 'VTK')
    f = sorted((x for x in os.listdir(d) if x.endswith('.vtk')), key=lambda x: int(re.findall(r'_(\d+)\.vtk', x)[0]))[-1]
    tok = open(os.path.join(d, f)).read().split()
    i = tok.index('POINTS')
    n = int(tok[i + 1])
    v = list(map(float, tok[i + 3:i + 3 + 3 * n]))
    pts = [v[k:k + 3] for k in range(0, 3 * n, 3)]
    i = tok.index('CELLS')
    nc, i = int(tok[i + 1]), i + 3
    cells = []
    for _ in range(nc):
        m = int(tok[i])
        cells.append(list(map(int, tok[i + 1:i + 1 + m])))
        i += m + 1
    j = tok.index('CELL_DATA')
    k = j + 1
    while tok[k] != 'p':
        k += 1
    # "p 1 <n> float"
    p = list(map(float, tok[k + 4:k + 4 + nc]))
    return pts, cells, p


def tap_pressure(pts, cells, p, xt):
    # cells cut by the plane x = xt, weighted by annulus area (r dr)
    num = den = 0.0
    for c, pv in zip(cells, p):
        xs = [pts[k][0] for k in c]
        if min(xs) <= xt < max(xs):
            rs = [math.hypot(pts[k][1], pts[k][2]) for k in c]
            w = (max(rs) ** 2 - min(rs) ** 2)
            num += w * pv
            den += w
    return num / den


def run_one(case, d, L, D, pout, chunk=3000, max_chunks=5):
    cfd_case.write(case, d, L, D, pout, P0, chunk)
    s = open(os.path.join(case, 'system/controlDict')).read()
    s = s[:s.index('functions')].replace('writeFormat binary', 'writeFormat ascii').replace('purgeWrite 1', 'purgeWrite 2')
    open(os.path.join(case, 'system/controlDict'), 'w').write(s)
    sh('blockMesh > log.blockMesh 2>&1', case)
    hist = []
    for k in range(1, max_chunks + 1):
        if k > 1:
            s = open(os.path.join(case, 'system/controlDict')).read()
            s = re.sub(r'endTime \d+', 'endTime %d' % (chunk * k), s).replace('startFrom startTime', 'startFrom latestTime')
            open(os.path.join(case, 'system/controlDict'), 'w').write(s)
        sh('rhoPimpleFoam > log.run%d 2>&1' % k, case)
        t = str(chunk * k)
        if not os.path.isdir(os.path.join(case, t)):
            return dict(error='solver stopped', chunk=k)
        mo = patch_sum(case, t, 'phi', 'outlet') * WEDGE
        mi = -patch_sum(case, t, 'phi', 'inlet') * WEDGE
        hist.append((mi, mo))
        if k >= 2 and abs(mi - mo) / mo < 0.01 and abs(hist[-2][1] - mo) / mo < 0.005:
            break
    pts, cells, p = read_vtk(case, t)
    p1 = tap_pressure(pts, cells, p, -15e-3)
    p2 = tap_pressure(pts, cells, p, (L + 3 * D) * 1e-3)
    return dict(p_out=pout, m=mo, m_in=mi, p1=p1, p2=p2, iters=int(t), converged=len(hist) < max_chunks)


def evaluate(res):
    ok = [r for r in res if 'm' in r]
    # inlet mass flow: steady to +-0.3 %; the outlet value fluctuates with the free jet
    qmax = max(r['m_in'] / r['p1'] for r in ok)  # choked flow scales with p1
    C = qmax / models.RHO0 * 1e8
    pts = [(r['p2'] / r['p1'], r['m_in'] / r['p1'] * P0) for r in ok]
    _, b = models.fit_cb(pts)
    return dict(C=C, b=b, runs=res)


if __name__ == '__main__' and sys.argv[1] == '--reevaluate':
    out_p = os.path.join(HERE, 'cfd_results.json')
    out = json.load(open(out_p))
    for k in out:
        out[k] = evaluate(out[k]['runs'])
        print(k, 'C=%.4g b=%.3f' % (out[k]['C'], out[k]['b']))
    json.dump(out, open(out_p, 'w'), indent=1)
elif __name__ == '__main__':
    work = sys.argv[1]
    args = sys.argv[2:]
    parts = [(args[i], *map(float, args[i + 1:i + 4])) for i in range(0, len(args), 4)]
    jobs = [(name, (os.path.join(work, '%s_r%02d' % (name, int(r * 100))), d, L, D, r * P0))
            for name, d, L, D in parts for r in RATIOS]
    with ThreadPoolExecutor(4) as ex:
        res = list(ex.map(lambda j: (j[0], run_one(*j[1])), jobs))
    out_p = os.path.join(HERE, 'cfd_results.json')
    out = json.load(open(out_p)) if os.path.exists(out_p) else {}
    for name, *_ in parts:
        out[name] = evaluate([r for n, r in res if n == name])
        print(name, 'C=%.4g b=%.3f' % (out[name]['C'], out[name]['b']), flush=True)
    json.dump(out, open(out_p, 'w'), indent=1)

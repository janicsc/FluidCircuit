"""STEP side of the pipeline.

make_step(): builds a test body as a vendor would ship it: a solid hex block with a port bore D on both sides
             and the short-tube orifice d x L between them (sharp edges), written as STEP AP214.
extract():   reads any STEP file, takes the fluid space inside the part (bounding box minus solid, the piece
             that connects the two end faces of the longest axis), slices it along that axis and returns the
             area profile A(x) plus the derived 1D geometry: narrowest bore d_min, its length L, the port
             diameter D upstream. Only geometry from the STEP file is used.
"""
import math
import gmsh

PORT_LEN = 15.0  # mm, port bore depth on each side
BODY = 24.0      # mm, block width


def make_step(path, d, L, D, port_len=PORT_LEN):
    gmsh.initialize()
    gmsh.option.setNumber('General.Terminal', 0)
    gmsh.model.add('part')
    occ = gmsh.model.occ
    tot = 2 * port_len + L
    w = max(BODY, D + 8)
    block = occ.addBox(-w / 2, -w / 2, 0, w, w, tot)
    p1 = occ.addCylinder(0, 0, -1, 0, 0, port_len + 1, D / 2)
    o = occ.addCylinder(0, 0, port_len - 0.01, 0, 0, L + 0.02, d / 2)
    p2 = occ.addCylinder(0, 0, port_len + L, 0, 0, port_len + 1, D / 2)
    occ.cut([(3, block)], [(3, p1), (3, o), (3, p2)])
    occ.synchronize()
    gmsh.write(path)
    gmsh.finalize()


def _area(occ, tags):
    return sum(occ.getMass(2, t) for t in tags)


def extract(path, n_slices=400):
    gmsh.initialize()
    gmsh.option.setNumber('General.Terminal', 0)
    gmsh.model.add('read')
    occ = gmsh.model.occ
    ents = occ.importShapes(path)
    occ.synchronize()
    vols = [e for e in ents if e[0] == 3]
    xmin, ymin, zmin, xmax, ymax, zmax = gmsh.model.getBoundingBox(-1, -1)
    ext = [xmax - xmin, ymax - ymin, zmax - zmin]
    ax = ext.index(max(ext))  # flow axis = longest extent; ports are its two end faces
    lo, hi = [xmin, ymin, zmin][ax], [xmax, ymax, zmax][ax]
    # fluid = slightly smaller box minus solid  -> internal channels (open to the end faces)
    e = 1e-3
    box = occ.addBox(xmin + e, ymin + e, zmin + e, ext[0] - 2 * e, ext[1] - 2 * e, ext[2] - 2 * e)
    fluid, _ = occ.cut([(3, box)], vols, removeObject=True, removeTool=True)
    occ.synchronize()
    # keep fluid pieces that span the whole length (the through channel)
    keep = []
    for dim, t in fluid:
        b = gmsh.model.getBoundingBox(dim, t)
        if b[ax] - lo < 0.01 and hi - b[ax + 3] < 0.01:
            keep.append(t)
    prof = []
    for i in range(n_slices + 1):
        x = lo + 2 * e + (hi - lo - 4 * e) * i / n_slices
        a = 0.0
        for t in keep:
            # plane through x, normal to the axis: a large rectangle intersected with the fluid volume
            big = 1e3
            if ax == 2:
                r = occ.addRectangle(-big, -big, x, 2 * big, 2 * big)
            else:
                r = occ.addRectangle(-big, -big, 0, 2 * big, 2 * big)
                occ.rotate([(2, r)], 0, 0, 0, *( (0, 1, 0) if ax == 0 else (1, 0, 0) ), math.pi / 2 * (1 if ax == 0 else -1))
                occ.translate([(2, r)], *(x if k == ax else 0 for k in range(3)))
            vcopy = occ.copy([(3, t)])
            sec, _ = occ.intersect([(2, r)], vcopy, removeObject=True, removeTool=True)
            a += sum(occ.getMass(2, s[1]) for s in sec if s[0] == 2)
            occ.remove(sec, recursive=True)
        prof.append((x - lo, a))
    gmsh.finalize()
    amin = min(a for _, a in prof if a > 0)
    narrow = [x for x, a in prof if 0 < a < 1.05 * amin]
    dx = (hi - lo) / n_slices
    up = prof[1][1]
    return dict(axis='xyz'[ax], length=hi - lo, A_min=amin, d_min=math.sqrt(4 * amin / math.pi),
                L=max(narrow) - min(narrow) + dx, D=math.sqrt(4 * up / math.pi), profile=prof)


if __name__ == '__main__':
    import sys
    make_step('/tmp/t.step', 2.0, 10, 10)
    g = extract('/tmp/t.step', 200)
    print({k: v for k, v in g.items() if k != 'profile'})

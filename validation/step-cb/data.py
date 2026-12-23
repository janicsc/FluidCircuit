"""Reference data: machined short-tube orifices measured to ISO 6358 (upstream constant pressure, p1 = 500 kPa abs).

Source: Yang F, Li G, Hu D, Kagawa T. A new method for calculating the sonic conductance of airflow through a
short-tube orifice. Adv. Mech. Eng. 2017, 9(2):1-13, doi:10.1177/1687814016687264 (CC BY 4.0).
Geometry: Table 1 (nominal d, L; inlet port G1/4). D = 10 mm follows from the stated diameter ratio d/D = 0.05...0.5.
C: read from the choked plateaus of Fig. 5 (curves fitted to the data), b: read from Fig. 6.
Reading accuracy about +-2 % on C and +-0.005 on b. The authors measured the real bores (CMM, tool microscope)
but only publish nominal sizes; that difference is part of the comparison.

Additional data (C only, via discharge coefficient Cd, Yang Tables 5/6):
  Kayser & Shambaugh 1991 (Chem Eng Sci 46:1697), Deckker & Chang 1965 (Proc IMechE 180:312).
C [dm3/(s bar)] = Cd * A[mm2] / 5.022 (paper's conversion).
"""
D_PORT = 10.0  # mm

# (d mm, L mm, C_meas [1e-? m3/(s Pa)] -> stored as dm3/(s bar), b_meas)
# 1 m3/(s Pa) = 1e8 dm3/(s bar)
YANG = [
    # d,   L,   C [m3/(s Pa)], b
    (0.5,  2,  4.77e-10, 0.534),
    (0.5,  5,  4.57e-10, 0.509),
    (0.5, 10,  4.57e-10, 0.491),
    (1.0,  2,  1.233e-9, 0.497),
    (1.0,  5,  1.207e-9, 0.535),
    (1.0, 10,  1.164e-9, 0.537),
    (2.0,  2,  6.00e-9,  0.505),
    (2.0, 10,  5.84e-9,  0.509),
    (2.0, 20,  5.81e-9,  0.451),
    (2.0, 50,  5.32e-9,  0.422),
    (5.0,  2,  3.82e-8,  0.502),
    (5.0, 10,  3.63e-8,  0.485),
    (5.0, 20,  3.60e-8,  0.473),
    (5.0, 50,  3.47e-8,  0.475),
]

def yang_cases():
    return [dict(src='Yang 2017', d=d, L=L, D=D_PORT, C=C * 1e8, b=b) for d, L, C, b in YANG]

# Kayser & Shambaugh: d mm, L/d, beta, Cd
KAYSER = [(1.125, 2.82, 0.071, 0.81), (1.411, 2.25, 0.089, 0.84), (1.655, 1.92, 0.104, 0.86)]

def extra_cases():
    import math
    out = []
    for d, ld, beta, cd in KAYSER:
        A = math.pi * d * d / 4
        out.append(dict(src='Kayser 1991', d=d, L=ld * d, D=d / beta, C=cd * A / 5.022, b=None))
    # Deckker & Chang: 4 in inlet, mean Cd per L/d over 14 diameters; use 1/8 in and 1/2 in as samples
    for ld, cd in ((2, 0.853), (1, 0.856), (0.5, 0.891)):
        for d_in in (0.1283, 0.5015):
            d = d_in * 25.4
            out.append(dict(src='Deckker 1965', d=d, L=ld * d, D=4 * 25.4, C=cd * math.pi * d * d / 4 / 5.022, b=None))
    return out

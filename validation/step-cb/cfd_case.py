"""OpenFOAM (v1912, rhoPimpleFoam with local time stepping, k-omega SST) case for a short-tube orifice in an
ISO 6358 style measuring line, axisymmetric 5 deg wedge.

   inlet (p0 = 500 kPa, 293.15 K) | port D, 40 mm | orifice d x L | port D, 120 mm | outlet (p_out)
   p1 tap: 15 mm upstream of the orifice   p2 tap: 3 D downstream of the orifice   (area-averaged static p)

Usage: python3 cfd_case.py <dir> d L D p_out
"""
import math
import os
import sys

TH = math.radians(2.5)
LU, LD = 25.0, 120.0  # mm


def header(cls, obj, loc=None):
    return ('FoamFile\n{\n    version 2.0;\n    format ascii;\n    class %s;\n%s    object %s;\n}\n'
            % (cls, ('    location "%s";\n' % loc) if loc else '', obj))


def block_mesh(d, L, D):
    r, R = d / 2, D / 2
    xs = [-LU, 0.0, L, L + LD]
    nr1 = 16 if d < 4 else 24
    nr2 = 24
    nu = 40
    nl = int(min(240, max(24, round(L / d * 16))))
    nd = 160
    verts, idx = [], {}

    def v(x, rr, side):
        key = (x, rr, side if rr > 0 else 0)
        if key not in idx:
            idx[key] = len(verts)
            y = rr * math.cos(TH)
            z = rr * math.sin(TH) * (1 if side > 0 else -1)
            verts.append((x, y, 0.0 if rr == 0 else z))
        return idx[key]

    blocks = []

    def blk(x0, x1, r0, r1, nx, ny, gx, gy):
        a = [v(x0, r0, -1), v(x1, r0, -1), v(x1, r1, -1), v(x0, r1, -1),
             v(x0, r0, 1), v(x1, r0, 1), v(x1, r1, 1), v(x0, r1, 1)]
        blocks.append('    hex (%s) (%d %d 1) simpleGrading (%g %g 1)' % (' '.join(map(str, a)), nx, ny, gx, gy))
        return a

    b1 = blk(xs[0], xs[1], 0, r, nu, nr1, 0.1, 1)
    b2 = blk(xs[0], xs[1], r, R, nu, nr2, 0.1, 8)
    b3 = blk(xs[1], xs[2], 0, r, nl, nr1, 1, 1)
    b4 = blk(xs[2], xs[3], 0, r, nd, nr1, 12, 1)
    b5 = blk(xs[2], xs[3], r, R, nd, nr2, 12, 8)

    def face(a, which):
        f = {'xmin': (0, 4, 7, 3), 'xmax': (1, 2, 6, 5), 'rmax': (3, 7, 6, 2), 'front': (4, 5, 6, 7), 'back': (0, 3, 2, 1)}[which]
        return '(%s)' % ' '.join(str(a[i]) for i in f)

    inlet = [face(b1, 'xmin'), face(b2, 'xmin')]
    outlet = [face(b4, 'xmax'), face(b5, 'xmax')]
    walls = [face(b2, 'rmax'), face(b5, 'rmax'), face(b2, 'xmax'), face(b5, 'xmin'), face(b3, 'rmax')]
    front = [face(b, 'front') for b in (b1, b2, b3, b4, b5)]
    back = [face(b, 'back') for b in (b1, b2, b3, b4, b5)]
    pts = '\n'.join('    (%.9g %.9g %.9g)' % p for p in verts)

    def patch(n, t, fs):
        return '    %s\n    {\n        type %s;\n        faces\n        (\n%s\n        );\n    }\n' % (
            n, t, '\n'.join('            ' + f for f in fs))

    return (header('dictionary', 'blockMeshDict', 'system') + 'convertToMeters 0.001;\nvertices\n(\n%s\n);\n'
            'blocks\n(\n%s\n);\nedges ();\nboundary\n(\n%s%s%s%s%s);\nmergePatchPairs ();\n' % (
                pts, '\n'.join(blocks), patch('inlet', 'patch', inlet), patch('outlet', 'patch', outlet),
                patch('walls', 'wall', walls), patch('front', 'wedge', front), patch('back', 'wedge', back)))


def write(case, d, L, D, p_out, p0=500e3, iters=6000):
    for s in ('0', 'constant', 'system'):
        os.makedirs(os.path.join(case, s), exist_ok=True)
    W = lambda p, txt: open(os.path.join(case, p), 'w').write(txt)
    W('system/blockMeshDict', block_mesh(d, L, D))
    x1, x2 = -15e-3, (L + 3 * D) * 1e-3
    fo = ''
    for n, x in (('p1tap', x1), ('p2tap', x2)):
        fo += '''    %s
    {
        type surfaceFieldValue; libs ("libfieldFunctionObjects.so");
        writeControl timeStep; writeInterval 50; log false; writeFields false;
        regionType sampledSurface; name %s;
        sampledSurfaceDict { type cuttingPlane; planeType pointAndNormal; pointAndNormalDict { point (%g 0 0); normal (1 0 0); } interpolate false; }
        operation areaAverage; fields (p);
    }
''' % (n, n, x)
    fo += '''    mdot
    {
        type surfaceFieldValue; libs ("libfieldFunctionObjects.so");
        writeControl timeStep; writeInterval 50; log false; writeFields false;
        regionType patch; name outlet; operation sum; fields (phi);
    }
    mdotIn
    {
        type surfaceFieldValue; libs ("libfieldFunctionObjects.so");
        writeControl timeStep; writeInterval 50; log false; writeFields false;
        regionType patch; name inlet; operation sum; fields (phi);
    }
'''
    W('system/controlDict', header('dictionary', 'controlDict', 'system') + '''application rhoPimpleFoam;
startFrom startTime; startTime 0; stopAt endTime; endTime %d; deltaT 1;
writeControl timeStep; writeInterval %d; purgeWrite 1; writeFormat binary; writePrecision 8;
writeCompression off; timeFormat general; timePrecision 6; runTimeModifiable true;
functions
{
%s}
''' % (iters, iters, fo))
    W('system/fvSchemes', header('dictionary', 'fvSchemes', 'system') + '''ddtSchemes { default localEuler; }
gradSchemes { default Gauss linear; grad(U) cellLimited Gauss linear 1; }
divSchemes
{
    default none;
    div(phi,U) Gauss linearUpwind grad(U);
    div(phid,p) Gauss upwind;
    div(phi,K) Gauss upwind;
    div(phi,h) Gauss upwind;
    div(phi,k) Gauss upwind;
    div(phi,omega) Gauss upwind;
    div(((rho*nuEff)*dev2(T(grad(U))))) Gauss linear;
}
laplacianSchemes { default Gauss linear limited 0.5; }
interpolationSchemes { default linear; }
snGradSchemes { default limited 0.5; }
wallDist { method meshWave; }
''')
    W('system/fvSolution', header('dictionary', 'fvSolution', 'system') + '''solvers
{
    p { solver GAMG; smoother GaussSeidel; tolerance 1e-8; relTol 0.05; }
    pFinal { $p; relTol 0.05; }
    "(rho|U|h|k|omega)" { solver smoothSolver; smoother symGaussSeidel; tolerance 1e-8; relTol 0.1; }
    "(rho|U|h|k|omega)Final" { $U; relTol 0.1; }
}
PIMPLE
{
    momentumPredictor yes; transonic yes; nOuterCorrectors 1; nCorrectors 2; nNonOrthogonalCorrectors 0;
    maxCo 0.5; rDeltaTSmoothingCoeff 0.05; rDeltaTDampingCoeff 0.5; maxDeltaT 1e-5;
    pMaxFactor 1.2; pMinFactor 0.05;
}
relaxationFactors { equations { ".*" 1; } }
''')
    W('constant/thermophysicalProperties', header('dictionary', 'thermophysicalProperties', 'constant') + '''thermoType
{ type hePsiThermo; mixture pureMixture; transport sutherland; thermo hConst; equationOfState perfectGas; specie specie; energy sensibleEnthalpy; }
mixture
{
    specie { molWeight 28.96; }
    thermodynamics { Cp 1004.5; Hf 0; }
    transport { As 1.458e-06; Ts 110.4; }
}
''')
    W('constant/turbulenceProperties', header('dictionary', 'turbulenceProperties', 'constant') +
      'simulationType RAS;\nRAS { RASModel kOmegaSST; turbulence on; printCoeffs off; }\n')
    wedge = '    front { type wedge; }\n    back { type wedge; }\n'

    def fld(name, cls, dim, internal, inlet, outlet, walls):
        W('0/' + name, header(cls, name) + 'dimensions %s;\ninternalField uniform %s;\nboundaryField\n{\n'
          '    inlet { %s }\n    outlet { %s }\n    walls { %s }\n%s}\n' % (dim, internal, inlet, outlet, walls, wedge))

    pin = 0.5 * (p0 + p_out)
    W('system/setFieldsDict', header('dictionary', 'setFieldsDict', 'system') +
      'defaultFieldValues ( volScalarFieldValue p %g );\nregions\n(\n    boxToCell { box (-1 -1 -1) (%g 1 1); '
      'fieldValues ( volScalarFieldValue p %g ); }\n);\n' % (p_out, L * 1e-3 / 2, p0))
    fld('p', 'volScalarField', '[1 -1 -2 0 0 0 0]', '%g' % pin,
        'type totalPressure; rho none; psi thermo:psi; gamma 1.4; p0 uniform %g; value uniform %g;' % (p0, p0),
        'type fixedValue; value uniform %g;' % p_out, 'type zeroGradient;')
    fld('T', 'volScalarField', '[0 0 0 1 0 0 0]', '293.15',
        'type totalTemperature; gamma 1.4; T0 uniform 293.15; value uniform 293.15;',
        'type inletOutlet; inletValue uniform 293.15; value uniform 293.15;', 'type zeroGradient;')
    fld('U', 'volVectorField', '[0 1 -1 0 0 0 0]', '(0 0 0)',
        'type pressureInletOutletVelocity; value uniform (0 0 0);',
        'type inletOutlet; inletValue uniform (0 0 0); value uniform (0 0 0);', 'type noSlip;')
    fld('k', 'volScalarField', '[0 2 -2 0 0 0 0]', '1',
        'type turbulentIntensityKineticEnergyInlet; intensity 0.05; value uniform 1;',
        'type inletOutlet; inletValue uniform 1; value uniform 1;', 'type kqRWallFunction; value uniform 1;')
    fld('omega', 'volScalarField', '[0 0 -1 0 0 0 0]', '1e4',
        'type turbulentMixingLengthFrequencyInlet; mixingLength 0.0007; value uniform 1e4;',
        'type inletOutlet; inletValue uniform 1e4; value uniform 1e4;', 'type omegaWallFunction; value uniform 1e4;')
    fld('nut', 'volScalarField', '[0 2 -1 0 0 0 0]', '0', 'type calculated; value uniform 0;',
        'type calculated; value uniform 0;', 'type nutkWallFunction; value uniform 0;')
    fld('alphat', 'volScalarField', '[1 -1 -1 0 0 0 0]', '0', 'type calculated; value uniform 0;',
        'type calculated; value uniform 0;', 'type compressible::alphatWallFunction; Prt 0.85; value uniform 0;')


if __name__ == '__main__':
    case, d, L, D, pout = sys.argv[1], *map(float, sys.argv[2:6])
    write(case, d, L, D, pout)

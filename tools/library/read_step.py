"""read_step.py: reads a maker's STEP file with its colours, and writes plain triangles.

Only used once, by us, to prepare the library. The app itself never runs Python.
Needs: pip install cadquery-ocp numpy

  python read_step.py <folder with step files> <folder for the result> [id ...]

For each part it writes <id>.raw (triangles) and prints what it found: outside sizes, and all
round holes and shafts, so a person can fill in the card in src/library/.
"""
import json, math, struct, sys, pathlib
import numpy as np
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ShapeTool, XCAFDoc_ColorType
from OCP.TDF import TDF_LabelSequence, TDF_Label
from OCP.Quantity import Quantity_Color, Quantity_TOC_sRGB
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE, TopAbs_SOLID, TopAbs_REVERSED
from OCP.TopoDS import TopoDS, TopoDS_Shape
from OCP.TopLoc import TopLoc_Location
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cylinder
from OCP.gp import gp_Trsf, gp_Ax1, gp_Pnt, gp_Dir

HERE = pathlib.Path(__file__).parent
SOURCES = json.loads((HERE / 'sources.json').read_text())
POSES = json.loads((HERE / 'poses.json').read_text())
GREY = (0.62, 0.65, 0.69)


def color_of(tool, thing):
    c = Quantity_Color()
    for kind in (XCAFDoc_ColorType.XCAFDoc_ColorSurf, XCAFDoc_ColorType.XCAFDoc_ColorGen):
        try:
            found = tool.GetColor(thing, kind, c) if isinstance(thing, TopoDS_Shape) else tool.GetColor_s(thing, kind, c)
        except TypeError:
            found = tool.GetColor(thing, kind, c)
        if found:
            v = c.Values(Quantity_TOC_sRGB)
            return tuple(v)
    return None


def walk(shapes, colors, label, place, inherited, out):
    """Goes down through assemblies. Collects (solid or face group, colour)."""
    own = color_of(colors, label) or inherited
    if XCAFDoc_ShapeTool.IsReference_s(label):
        target = TDF_Label()
        XCAFDoc_ShapeTool.GetReferredShape_s(label, target)
        here = place.Multiplied(XCAFDoc_ShapeTool.GetLocation_s(label))
        return walk(shapes, colors, target, here, own, out)
    if XCAFDoc_ShapeTool.IsAssembly_s(label):
        parts = TDF_LabelSequence()
        XCAFDoc_ShapeTool.GetComponents_s(label, parts)
        for i in range(1, parts.Length() + 1):
            walk(shapes, colors, parts.Value(i), place, own, out)
        return
    shape = XCAFDoc_ShapeTool.GetShape_s(label)
    faces = {}
    subs = TDF_LabelSequence()
    XCAFDoc_ShapeTool.GetSubShapes_s(label, subs)
    for i in range(1, subs.Length() + 1):
        c = color_of(colors, subs.Value(i))
        if not c:
            continue
        ex = TopExp_Explorer(XCAFDoc_ShapeTool.GetShape_s(subs.Value(i)), TopAbs_FACE)
        while ex.More():
            faces[hash_of(ex.Current())] = c
            ex.Next()
    out.append((shape.Moved(place), own, faces, shape))


def hash_of(shape):
    return hash(shape.TShape())


def read(path):
    doc = TDocStd_Document(TCollection_ExtendedString('x'))
    reader = STEPCAFControl_Reader()
    reader.SetColorMode(True)
    reader.ReadFile(str(path))
    reader.Transfer(doc)
    shapes = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    colors = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
    free = TDF_LabelSequence()
    shapes.GetFreeShapes(free)
    out = []
    for i in range(1, free.Length() + 1):
        walk(shapes, colors, free.Value(i), TopLoc_Location(), None, out)
    return out, doc


def turned(pose):
    total = gp_Trsf()
    for axis, degrees in zip(((1, 0, 0), (0, 1, 0), (0, 0, 1)), pose.get('turn', [0, 0, 0])):
        t = gp_Trsf()
        t.SetRotation(gp_Ax1(gp_Pnt(0, 0, 0), gp_Dir(*axis)), math.radians(degrees))
        total = t.Multiplied(total)
    return total


def triangles(pieces, turn, fine):
    """One entry for each solid: (solid number, colour, points, triangles, holes)."""
    place = TopLoc_Location(turn)
    made, rounds, number = [], [], 0
    for shape, own, faces, _ in pieces:
        shape = shape.Moved(place)
        solids = []
        ex = TopExp_Explorer(shape, TopAbs_SOLID)
        while ex.More():
            solids.append(ex.Current())
            ex.Next()
        for solid in solids or [shape]:
            BRepMesh_IncrementalMesh(solid, fine, False, 0.4, True)
            groups = {}
            ex = TopExp_Explorer(solid, TopAbs_FACE)
            while ex.More():
                face = TopoDS.Face(ex.Current()) if hasattr(TopoDS, 'Face') else TopoDS.Face_s(ex.Current())
                ex.Next()
                loc = TopLoc_Location()
                mesh = BRep_Tool.Triangulation_s(face, loc)
                if mesh is None:
                    continue
                c = faces.get(hash_of(face)) or own or GREY
                t = loc.Transformation()
                points = [mesh.Node(i).Transformed(t) for i in range(1, mesh.NbNodes() + 1)]
                P = np.array([[p.X(), p.Y(), p.Z()] for p in points])
                T = np.array([mesh.Triangle(i).Get() for i in range(1, mesh.NbTriangles() + 1)]) - 1
                if face.Orientation() == TopAbs_REVERSED:
                    T = T[:, ::-1]
                groups.setdefault(tuple(round(v, 3) for v in c), []).append((P, T))
                s = BRepAdaptor_Surface(face)
                if s.GetType() == GeomAbs_Cylinder:
                    c0 = s.Cylinder()
                    d, a = c0.Axis().Direction(), c0.Axis().Location()
                    D, A = np.array([d.X(), d.Y(), d.Z()]), np.array([a.X(), a.Y(), a.Z()])
                    along = (P - A) @ D
                    rounds.append(dict(d=round(2 * c0.Radius(), 2), axis=D, at=A + D * along.min(), long=round(float(along.max() - along.min()), 2),
                                       hole=(face.Orientation() == TopAbs_REVERSED) == bool(c0.Position().Direct()), part=round(float(s.LastUParameter() - s.FirstUParameter()) / (2 * math.pi), 2), solid=number))
            for c, list_ in groups.items():
                base, Ps, Ts = 0, [], []
                for P, T in list_:
                    Ps.append(P)
                    Ts.append(T + base)
                    base += len(P)
                made.append((number, c, np.vstack(Ps), np.vstack(Ts)))
            number += 1
    return made, rounds, number


def main():
    folder, target, *ids = sys.argv[1:]
    for id_ in ids or SOURCES:
        path = pathlib.Path(folder) / f'{id_}.step'
        pose = POSES.get(id_, {})
        try:
            pieces, _doc = read(path)
            made, rounds, solids = triangles(pieces, turned(pose), pose.get('fine', 0.1))
        except Exception as error:
            print(id_, 'FAILED', repr(error)[:200])
            continue
        drop = set(pose.get('drop', []))
        made = [m for m in made if m[0] not in drop]
        P = np.vstack([m[2] for m in made])
        low, high = P.min(0), P.max(0)
        # Middle of the outside box at x = y = 0, bottom at z = 0
        shift = np.array([-(low[0] + high[0]) / 2, -(low[1] + high[1]) / 2, -low[2]]) if 'shift' not in pose else np.array(pose['shift'], float)
        groups, base, points, tris = [], 0, [], []
        for solid, c, p, t in made:
            groups.append(dict(solid=solid, color=c, start=sum(len(x) for x in tris) * 3, count=len(t) * 3))
            points.append(p + shift)
            tris.append(t + base)
            base += len(p)
        head = json.dumps(dict(groups=groups, points=base, triangles=sum(len(x) for x in tris))).encode()
        with open(pathlib.Path(target) / f'{id_}.raw', 'wb') as f:
            f.write(struct.pack('<I', len(head)) + head)
            f.write(np.vstack(points).astype('<f4').tobytes() + np.vstack(tris).astype('<u4').tobytes())
        facts = dict(size=[round(float(v), 2) for v in high - low], solids=solids, triangles=int(sum(len(x) for x in tris)), rounds=[])
        seen = {}
        for r in rounds:
            if r['solid'] in drop or r['long'] < 0.3:
                continue
            axis = 'xyz'[int(np.argmax(np.abs(r['axis'])))] if np.max(np.abs(r['axis'])) > 0.999 else '?'
            at = r['at'] + shift
            i = 'xyz'.find(axis)
            across = [round(float(at[k]), 2) for k in range(3) if k != i]
            key = (r['d'], axis, tuple(across), bool(r['hole']))
            lo = float(min(at[i], at[i] + r['axis'][i] * r['long'])) if i >= 0 else 0
            old = seen.setdefault(key, dict(part=0, lo=lo, hi=lo + r['long'], solid=r['solid']))
            old.update(part=old['part'] + r['part'], lo=min(old['lo'], lo), hi=max(old['hi'], lo + r['long']))
        for (d, axis, across, hole), v in sorted(seen.items(), key=lambda kv: -kv[0][0]):
            if v['part'] > 0.9:
                facts['rounds'].append([('hole' if hole else 'post'), d, axis, across, [round(v['lo'], 2), round(v['hi'], 2)], v['solid']])
        (pathlib.Path(target) / f'{id_}.json').write_text(json.dumps(facts))
        print(id_, facts['size'], 'solids', solids, 'tri', facts['triangles'], flush=True)


main()

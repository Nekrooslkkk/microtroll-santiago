"""Red peatonal de Santiago desde OpenStreetMap (extracto BBBike).

Uso (desde la raíz): python3 -I scripts/armar_calles.py datos-crudos/osm/Santiago.osm.pbf docs/data

Qué cuenta como caminable:
  - calles, pasajes, veredas, escaleras, senderos, plazas peatonales, puentes.
  - NO: autopistas (motorway), vías exclusivas de buses (busway), obras, calles con foot=no
    (en Santiago se marca así la calzada cuando la vereda está dibujada aparte).
  - Privados (access=private/no, foot=private: condominios, recintos): quedan marcados como
    "privados". El motor deja salir caminando de TU condominio (o llegar al de destino), pero no
    cortar camino por uno ajeno.

Salida (en salida_dir):
  calles/g_<gx>_<gy>.json  bloques de 3x3 celdas de ~2 km; cada celda trae las aristas cuyo primer vértice cae ahí
  calles/indice.json       bloques existentes, tamaño de celda y totales
"""
import sys, os, json, math, collections
import osmium

EXCLUIR = {"motorway", "motorway_link", "busway", "construction", "proposed", "planned",
           "raceway", "services", "escape", "elevator", "ladder", "rest_area", "bus_guideway"}
CAMINABLE = {"footway", "path", "pedestrian", "steps", "living_street", "residential", "service",
             "unclassified", "tertiary", "tertiary_link", "secondary", "secondary_link", "primary",
             "primary_link", "trunk", "trunk_link", "track", "corridor", "cycleway", "bridleway",
             "road", "platform"}
SI_PIE = {"yes", "designated", "permissive"}
PRIV_ACC = {"private", "no", "permit", "agricultural", "forestry", "delivery", "military"}

CELDA = 0.02  # grados (~2,2 km N-S, ~1,9 km E-O en Santiago)
GRUPO = 3     # archivos de 3x3 celdas (~6 km): el navegador baja solo los bloques que usa


def clase(t):
    h = t.get("highway")
    if h not in CAMINABLE:
        return None
    foot, acc = t.get("foot", ""), t.get("access", "")
    if foot in ("no", "use_sidepath"):
        return None
    if foot in SI_PIE:
        return 0
    if foot == "private" or acc in PRIV_ACC:
        return 1
    return 0


class Lector(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.vias = []          # (refs, coords, priv, escalera)
        self.uso = collections.Counter()
        self.excl = collections.Counter()

    def way(self, w):
        t = w.tags
        h = t.get("highway")
        if not h:
            return
        c = clase(t)
        if c is None:
            self.excl[h] += 1
            return
        try:
            refs = [n.ref for n in w.nodes]
            co = [(round(n.location.lat * 1e5), round(n.location.lon * 1e5)) for n in w.nodes]
        except osmium.InvalidLocationError:
            return
        if len(refs) < 2:
            return
        esc = 1 if h == "steps" else 0
        self.vias.append((refs, co, c, esc))
        for i, r in enumerate(refs):
            self.uso[r] += 1 if 0 < i < len(refs) - 1 else 2


def dist(a, b):
    la1, lo1, la2, lo2 = a[0] / 1e5, a[1] / 1e5, b[0] / 1e5, b[1] / 1e5
    x = (lo2 - lo1) * 111320 * math.cos(math.radians((la1 + la2) / 2))
    y = (la2 - la1) * 110540
    return math.hypot(x, y)


def dp(pts, tol=2.5):
    """Douglas–Peucker en metros (pts en enteros 1e5)."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    pila = [(0, len(pts) - 1)]
    kx = 111320 * math.cos(math.radians(-33.45)) / 1e5
    ky = 110540 / 1e5
    while pila:
        i, j = pila.pop()
        ax, ay = pts[i][1] * kx, pts[i][0] * ky
        bx, by = pts[j][1] * kx, pts[j][0] * ky
        dx, dy = bx - ax, by - ay
        L = dx * dx + dy * dy
        mx, mk = -1, -1
        for k in range(i + 1, j):
            px, py = pts[k][1] * kx, pts[k][0] * ky
            if L == 0:
                d = math.hypot(px - ax, py - ay)
            else:
                u = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
                d = math.hypot(px - ax - u * dx, py - ay - u * dy)
            if d > mx:
                mx, mk = d, k
        if mx > tol:
            keep[mk] = True
            pila.append((i, mk))
            pila.append((mk, j))
    return [p for p, k in zip(pts, keep) if k]


def enc(v):
    v = ~(v << 1) if v < 0 else (v << 1)
    s = []
    while v >= 0x20:
        s.append(chr((0x20 | (v & 0x1f)) + 63))
        v >>= 5
    s.append(chr(v + 63))
    return "".join(s)


def polilinea(pts):
    out, pla, plo = [], 0, 0
    for la, lo in pts:
        out.append(enc(la - pla) + enc(lo - plo))
        pla, plo = la, lo
    return "".join(out)


def main(pbf, salida):
    L = Lector()
    L.apply_file(pbf, locations=True, idx="flex_mem")
    print("vías caminables", len(L.vias), "excluidas", dict(L.excl.most_common(12)))
    # vértices = cruces y extremos
    es_v = lambda r: L.uso[r] >= 2
    coord = {}
    aristas = []   # (u, v, pts, priv, esc)
    for refs, co, priv, esc in L.vias:
        ini = 0
        for i in range(1, len(refs)):
            if es_v(refs[i]) or i == len(refs) - 1:
                u, v = refs[ini], refs[i]
                pts = co[ini:i + 1]
                coord[u], coord[v] = co[ini], co[i]
                if u != v or len(pts) > 2:
                    aristas.append([u, v, pts, priv, esc])
                ini = i
    print("aristas", len(aristas), "vértices", len(coord))

    # fusionar vértices de grado 2 que solo unen dos vías iguales (menos aristas, misma forma)
    inc = collections.defaultdict(list)
    for k, a in enumerate(aristas):
        inc[a[0]].append(k)
        inc[a[1]].append(k)
    vivo = [True] * len(aristas)
    for v in list(inc.keys()):
        ks = [k for k in inc[v] if vivo[k]]
        if len(ks) != 2 or ks[0] == ks[1]:
            continue
        a, b = aristas[ks[0]], aristas[ks[1]]
        if a[3] != b[3] or a[4] != b[4] or a[0] == a[1] or b[0] == b[1]:
            continue
        pa = a[2] if a[1] == v else a[2][::-1]
        ua = a[0] if a[1] == v else a[1]
        pb = b[2] if b[0] == v else b[2][::-1]
        wb = b[1] if b[0] == v else b[0]
        if ua == wb:
            continue
        nueva = [ua, wb, pa + pb[1:], a[3], a[4]]
        vivo[ks[1]] = False
        aristas[ks[0]] = nueva
        inc[wb] = [ks[0] if k == ks[1] else k for k in inc[wb]]
        inc[v] = []
    aristas = [a for k, a in enumerate(aristas) if vivo[k]]
    usados = set()
    for a in aristas:
        usados.add(a[0]); usados.add(a[1])
    print("tras fusionar: aristas", len(aristas), "vértices", len(usados))

    # componentes conexas (union-find)
    padre = {}
    def raiz(x):
        while padre.get(x, x) != x:
            padre[x] = padre.get(padre[x], padre[x])
            x = padre[x]
        return x
    for a in aristas:
        ra, rb = raiz(a[0]), raiz(a[1])
        if ra != rb:
            padre[ra] = rb
    tam = collections.Counter(raiz(v) for v in usados)
    grande = tam.most_common(1)[0]
    print("componentes", len(tam), "mayor", grande[1], "top", [t for _, t in tam.most_common(8)])
    MIN = 80
    ok = {r for r, t in tam.items() if t >= MIN}
    aristas = [a for a in aristas if raiz(a[0]) in ok]
    usados = set()
    for a in aristas:
        usados.add(a[0]); usados.add(a[1])
    print("componentes >= %d:" % MIN, len(ok), "aristas", len(aristas), "vértices", len(usados))

    # renumerar vértices por celda (cada celda = rango contiguo de ids)
    def celda(c):
        return (math.floor(c[1] / 1e5 / CELDA), math.floor(c[0] / 1e5 / CELDA))
    porC = collections.defaultdict(list)
    for v in usados:
        porC[celda(coord[v])].append(v)
    nid, sig = {}, 0
    rangos = {}
    for c in sorted(porC):
        vs = sorted(porC[c], key=lambda v: (coord[v][0], coord[v][1]))
        rangos[c] = (sig, sig + len(vs))
        for v in vs:
            nid[v] = sig
            sig += 1
    viejo = {n: v for v, n in nid.items()}
    # aristas por celda del vértice u
    celdas = collections.defaultdict(list)
    total_m = 0
    for u, v, pts, priv, esc in aristas:
        if nid[u] > nid[v]:
            u, v, pts = v, u, pts[::-1]
        d = sum(dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
        total_m += d
        celdas[celda(coord[u])].append((nid[u], nid[v], max(1, round(d)), priv | (esc << 1), dp(pts)))
    os.makedirs(os.path.join(salida, "calles"), exist_ok=True)
    tot_bytes = 0
    indice = []
    grupos = collections.defaultdict(list)
    for c, lista in sorted(celdas.items()):
        lista.sort()
        r0, r1 = rangos.get(c, (0, 0))
        # vértices propios: coordenadas en orden de id (polilínea), aristas: u,v delta, metros, bandera, forma
        vs = sorted(porC.get(c, []), key=lambda x: nid[x])
        obj = {
            "c": list(c), "v0": r0,
            "vc": polilinea([coord[x] for x in vs]),
            "u": [], "w": [], "m": [], "f": [], "g": [],
        }
        pu = 0
        for u, v, m, f, pts in lista:
            obj["u"].append(u - pu); pu = u
            obj["w"].append(v - u)
            obj["m"].append(m)
            obj["f"].append(f)
            obj["g"].append(polilinea(pts[1:-1]) if len(pts) > 2 else "")
        # vértices de otras celdas que tocan estas aristas: coordenadas incluidas (bordes)
        ajenos = sorted({v for _, v, _, _, _ in lista if not (r0 <= v < r1)})
        obj["xi"], px = [], 0
        for v in ajenos:
            obj["xi"].append(v - px); px = v
        obj["xc"] = polilinea([coord[viejo[v]] for v in ajenos])
        # compactar: f como string de dígitos, g unido por espacios
        obj["f"] = "".join(str(x) for x in obj["f"])
        obj["g"] = " ".join(obj["g"])
        grupos[(c[0] // GRUPO, c[1] // GRUPO)].append(obj)
    # vértices de celdas sin aristas propias igual necesitan coordenadas: se guardan en su celda
    for c in porC:
        if c not in celdas:
            vs = sorted(porC[c], key=lambda x: nid[x])
            obj = {"c": list(c), "v0": rangos[c][0], "vc": polilinea([coord[x] for x in vs]),
                   "u": [], "w": [], "m": [], "f": "", "g": ""}
            grupos[(c[0] // GRUPO, c[1] // GRUPO)].append(obj)
    for g, objs in sorted(grupos.items()):
        txt = json.dumps({"g": list(g), "celdas": objs}, separators=(",", ":"))
        with open(os.path.join(salida, "calles", "g_%d_%d.json" % g), "w") as fh:
            fh.write(txt)
        tot_bytes += len(txt)
        indice.append([g[0], g[1], len(txt)])
    indice.sort()
    meta = {"celda": CELDA, "vertices": sig, "aristas": len(aristas), "km": round(total_m / 1000),
            "fuente": "OpenStreetMap (ODbL), extracto BBBike Santiago",
            "grupo": GRUPO, "bbox": [-70.95, -33.70, -70.45, -33.17], "grupos": indice}
    with open(os.path.join(salida, "calles", "indice.json"), "w") as fh:
        json.dump(meta, fh, separators=(",", ":"))
    print("bloques", len(indice), "bytes", tot_bytes, "km", round(total_m / 1000))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

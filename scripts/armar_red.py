"""Convierte el GTFS de la Red (DTPM) en un JSON compacto para el ruteador del navegador.

Día tipo: laboral (servicios L + LJ). Cada "patrón" = recorrido + sentido + secuencia de paraderos.
Uso: python3 armar_red.py <carpeta_gtfs> <carpeta_comunas> <salida.json>
"""
import csv, sys, json, math, collections
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

GT, COM, SALIDA = sys.argv[1], sys.argv[2], sys.argv[3]
DIA = {"L", "LJ"}
LAT0 = -33.45
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110540


def leer(n):
    return list(csv.DictReader(open(f"{GT}/{n}", encoding="utf-8-sig")))


def seg(hms):
    h, m, s = (int(x) for x in hms.strip().split(":"))
    return h * 3600 + m * 60 + s


def xy(lat, lon):
    return (lon * KX, lat * KY)


# ---------- rutas ----------
rutas_raw = leer("routes.txt")
rid_idx = {}
rutas = []
for r in rutas_raw:
    tipo = {"3": 0, "1": 1, "0": 2, "2": 2}[r["route_type"]]
    rid_idx[r["route_id"]] = len(rutas)
    rutas.append([r["route_short_name"], r["route_long_name"], r["route_color"] or "666666",
                  r["route_text_color"] or "FFFFFF", tipo, r["agency_id"]])

# ---------- viajes del día ----------
trips = {t["trip_id"]: t for t in leer("trips.txt") if t["service_id"] in DIA}
freqs = collections.defaultdict(list)
for f in leer("frequencies.txt"):
    if f["trip_id"] in trips:
        freqs[f["trip_id"]].append((seg(f["start_time"]), seg(f["end_time"]), int(f["headway_secs"])))

st = collections.defaultdict(list)
for r in csv.DictReader(open(f"{GT}/stop_times.txt", encoding="utf-8-sig")):
    if r["trip_id"] in trips:
        st[r["trip_id"]].append((int(r["stop_sequence"]), r["stop_id"], seg(r["arrival_time"]), seg(r["departure_time"])))

# ---------- agrupar en patrones ----------
pat = {}
for tid, filas in st.items():
    filas.sort()
    # quitar paraderos repetidos consecutivos (datos sucios)
    lim = []
    for f in filas:
        if lim and lim[-1][1] == f[1]:
            continue
        lim.append(f)
    if len(lim) < 2:
        continue
    t = trips[tid]
    clave = (t["route_id"], t["direction_id"], tuple(x[1] for x in lim))
    p = pat.setdefault(clave, {"viajes": [], "headsign": collections.Counter(), "shape": collections.Counter(),
                               "expreso": False})
    t0 = lim[0][3]
    cum = [x[2] - t0 for x in lim]
    cum[0] = 0
    # salidas por hora
    salidas = [0.0] * 24
    if freqs.get(tid):
        for (a, b, hw) in freqs[tid]:
            for h in range(a // 3600, (b - 1) // 3600 + 1):
                lo, hi = max(a, h * 3600), min(b, (h + 1) * 3600)
                if hi > lo:
                    salidas[h % 24] += (hi - lo) / hw
    else:
        salidas[(t0 // 3600) % 24] += 1
    n = sum(salidas)
    if n <= 0:
        continue
    p["viajes"].append((cum, salidas))
    p["headsign"][t["trip_headsign"]] += n
    p["shape"][t["shape_id"]] += n
    if "Ruta_Roja" in tid or "Ruta_Verde" in tid:
        p["expreso"] = "Roja" if "Roja" in tid else "Verde"

print("patrones:", len(pat), file=sys.stderr)

# ---------- shapes ----------
shapes = collections.defaultdict(list)
for r in csv.DictReader(open(f"{GT}/shapes.txt", encoding="utf-8-sig")):
    shapes[r["shape_id"]].append((int(r["shape_pt_sequence"]), float(r["shape_pt_lat"]), float(r["shape_pt_lon"])))
for k in shapes:
    shapes[k].sort()
    shapes[k] = [(a, b) for _, a, b in shapes[k]]

# ---------- paraderos ----------
stops = {s["stop_id"]: s for s in leer("stops.txt")}
usados = sorted({sid for k in pat for sid in k[2]})
sidx = {s: i for i, s in enumerate(usados)}


def proyectar(pts, paradas):
    """Proyecta paraderos sobre la polilínea avanzando de forma monótona.
    Devuelve lista de (segmento, fracción, punto)."""
    P = [xy(a, b) for a, b in pts]
    acum = [0.0]
    for i in range(1, len(P)):
        acum.append(acum[-1] + math.dist(P[i - 1], P[i]))
    res = []
    si, sf = 0, 0.0
    for (la, lo) in paradas:
        q = xy(la, lo)
        best = None
        pos_ini = acum[si] + sf * (acum[si + 1] - acum[si] if si + 1 < len(P) else 0)
        for j in range(si, len(P) - 1):
            a, b = P[j], P[j + 1]
            dx, dy = b[0] - a[0], b[1] - a[1]
            L2 = dx * dx + dy * dy
            u = 0.0 if L2 == 0 else max(0.0, min(1.0, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2))
            if j == si:
                u = max(u, sf)
            px, py = a[0] + u * dx, a[1] + u * dy
            d = math.hypot(q[0] - px, q[1] - py)
            pos = acum[j] + u * math.sqrt(L2)
            if best is None or d < best[0] - 0.5:
                best = (d, j, u, pos)
            if best[0] < 35 and pos - best[3] > 1500:
                break
            if pos - pos_ini > 60000:
                break
        d, j, u, pos = best
        si, sf = j, u
        res.append((j, u, pos))
    return res, acum


def dp(puntos, tol):
    """Douglas-Peucker iterativo sobre puntos en metros. Devuelve índices a conservar."""
    n = len(puntos)
    if n < 3:
        return list(range(n))
    keep = [False] * n
    keep[0] = keep[-1] = True
    pila = [(0, n - 1)]
    while pila:
        a, b = pila.pop()
        ax, ay = puntos[a]
        bx, by = puntos[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy)
        mx, mi = -1, -1
        for i in range(a + 1, b):
            px, py = puntos[i]
            d = abs(dy * (px - ax) - dx * (py - ay)) / L if L > 0 else math.hypot(px - ax, py - ay)
            if d > mx:
                mx, mi = d, i
        if mx > tol:
            keep[mi] = True
            pila += [(a, mi), (mi, b)]
    return [i for i in range(n) if keep[i]]


def enc_num(v, out):
    v = ~(v << 1) if v < 0 else (v << 1)
    while v >= 0x20:
        out.append(chr((0x20 | (v & 0x1F)) + 63))
        v >>= 5
    out.append(chr(v + 63))


def polyline(coords):
    out, pla, plo = [], 0, 0
    for la, lo in coords:
        a, b = round(la * 1e5), round(lo * 1e5)
        enc_num(a - pla, out)
        enc_num(b - plo, out)
        pla, plo = a, b
    return "".join(out)


patrones = []
for (rid, d, seq), p in sorted(pat.items(), key=lambda kv: (kv[0][0], kv[0][1], -len(kv[0][2]))):
    salidas = [0.0] * 24
    for _, s in p["viajes"]:
        for h in range(24):
            salidas[h] += s[h]
    # perfil base = viaje de duración mediana; factor por hora
    durs = sorted(p["viajes"], key=lambda v: v[0][-1])
    base = durs[len(durs) // 2][0]
    if base[-1] <= 0:
        continue
    fac = [0.0] * 24
    for h in range(24):
        w = sum(v[1][h] for v in p["viajes"])
        if w > 0:
            fac[h] = sum(v[0][-1] * v[1][h] for v in p["viajes"]) / w / base[-1]
    for h in range(24):
        if fac[h] == 0:
            cerc = [(min(abs(h - g), 24 - abs(h - g)), fac[g]) for g in range(24) if fac[g] > 0]
            fac[h] = min(cerc)[1] if cerc else 1.0
    hw = [int(round(3600 / s)) if s >= 0.45 else 0 for s in salidas]
    # shape
    sh_id = p["shape"].most_common(1)[0][0]
    pts = shapes.get(sh_id)
    paradas = [(float(stops[s]["stop_lat"]), float(stops[s]["stop_lon"])) for s in seq]
    if not pts or len(pts) < 2:
        pts = paradas
    proy, acum = proyectar(pts, paradas)
    # construir polilínea con los puntos de los paraderos insertados
    P = [xy(a, b) for a, b in pts]
    nuevos, marcas = [], []
    k = 0
    for j in range(len(pts)):
        nuevos.append((pts[j], False))
        while k < len(proy) and proy[k][0] == j:
            _, u, _ = proy[k]
            a, b = pts[j], pts[j + 1] if j + 1 < len(pts) else pts[j]
            nuevos.append(((a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])), k))
            k += 1
    while k < len(proy):  # por si acaso
        nuevos.append((pts[-1], k))
        k += 1
    coords = [c for c, _ in nuevos]
    XY = [xy(a, b) for a, b in coords]
    obligados = [i for i, (_, m) in enumerate(nuevos) if m is not False]
    tramos = [0] + obligados + [len(coords) - 1]
    conservar = set()
    for a, b in zip(tramos, tramos[1:]):
        if b <= a:
            conservar.add(a)
            continue
        for i in dp(XY[a:b + 1], 4.0):
            conservar.add(a + i)
    orden = sorted(conservar)
    nuevo_idx = {o: i for i, o in enumerate(orden)}
    simpl = [coords[o] for o in orden]
    idx_par = [nuevo_idx[o] for o in obligados]
    dist = [int(round(x[2])) for x in proy]
    dist = [max(0, v - dist[0]) for v in dist]
    for i in range(1, len(dist)):
        if dist[i] < dist[i - 1]:
            dist[i] = dist[i - 1]
    r = rutas[rid_idx[rid]]
    patrones.append({
        "r": rid_idx[rid],
        "d": int(d or 0),
        "h": p["headsign"].most_common(1)[0][0],
        "x": p["expreso"] or 0,
        "p": [sidx[s] for s in seq],
        "t": [int(v) for v in base],
        "m": dist,
        "f": hw,
        "v": [int(round(f * 100)) for f in fac],
        "s": polyline(simpl),
        "i": idx_par,
    })

print("patrones finales:", len(patrones), file=sys.stderr)

# ---------- comunas ----------
polis, nombres = [], []
for f in ("rm.geojson", "r6.geojson"):
    for ft in json.load(open(f"{COM}/{f}"))["features"]:
        polis.append(shape(ft["geometry"]))
        nombres.append(ft["properties"]["Comuna"])
arbol = STRtree(polis)
com_lista, com_idx = [], {}


def comuna(lat, lon):
    pt = Point(lon, lat)
    for i in arbol.query(pt):
        if polis[i].contains(pt):
            n = nombres[i]
            break
    else:
        cand = arbol.nearest(pt)
        n = nombres[cand]
    if n not in com_idx:
        com_idx[n] = len(com_lista)
        com_lista.append(n)
    return com_idx[n]


# ---------- tabla de paraderos ----------
P = {"id": [], "cod": [], "nom": [], "lat": [], "lon": [], "com": [], "tipo": [], "est": []}
tipo_stop = {}
for pt in patrones:
    t = rutas[pt["r"]][4]
    for s in pt["p"]:
        tipo_stop[s] = max(tipo_stop.get(s, 0), t)
for i, sid in enumerate(usados):
    s = stops[sid]
    la, lo = float(s["stop_lat"]), float(s["stop_lon"])
    nom = s["stop_name"]
    cod = ""
    est = ""
    if s.get("parent_station"):
        est = s["parent_station"]
        padre = stops.get(est)
        if padre:
            nom = padre["stop_name"]
    elif "-" in nom and nom.split("-", 1)[0] == sid:
        cod, nom = nom.split("-", 1)
    if nom.startswith("Estación ") and "(Anden" in nom:
        nom = nom.split(" (Anden")[0]
    if tipo_stop.get(i) == 2:
        est = "EFE-" + nom
    P["id"].append(sid)
    P["cod"].append(cod)
    P["nom"].append(nom.strip())
    P["lat"].append(round(la * 1e5))
    P["lon"].append(round(lo * 1e5))
    P["com"].append(comuna(la, lo))
    P["tipo"].append(tipo_stop.get(i, 0))
    P["est"].append(est)

feed = leer("feed_info.txt")[0]["feed_version"]
salida = {"feed": feed, "dia": "Laboral (lunes a jueves)", "comunas": com_lista, "rutas": rutas,
          "paraderos": P, "patrones": patrones}
txt = json.dumps(salida, ensure_ascii=False, separators=(",", ":"))
open(SALIDA, "w", encoding="utf-8").write(txt)
print("bytes:", len(txt.encode()), "paraderos:", len(usados), file=sys.stderr)

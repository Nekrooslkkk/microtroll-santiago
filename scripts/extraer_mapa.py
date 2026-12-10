"""Extrae un recorte de Santiago del build planetario de Protomaps (HTTP range),
filtra capas pesadas y escribe un PMTiles chico."""
import sys, gzip, math, json, functools, requests, concurrent.futures as cf
from pmtiles.reader import Reader
from pmtiles.writer import Writer
from pmtiles.tile import zxy_to_tileid, Compression, TileType

URL = sys.argv[1]
SALIDA = sys.argv[2]
MAXZ = int(sys.argv[3]) if len(sys.argv) > 3 else 14
DROP = set((sys.argv[4] if len(sys.argv) > 4 else "").split(",")) - {""}
ANCHO = (-71.30, -34.25, -70.20, -33.00)   # z0-10 (incluye Rancagua)
URBANO = (-70.93, -33.73, -70.46, -33.27)  # z11+

SES = requests.Session()

@functools.lru_cache(maxsize=4096)
def get_bytes(offset, length):
    err = None
    for intento in range(5):
        try:
            r = SES.get(URL, headers={"Range": f"bytes={offset}-{offset+length-1}"}, timeout=60)
            if r.status_code == 206: return r.content
            err = RuntimeError(f"HTTP {r.status_code}")
        except Exception as e:
            err = e
    raise err

def tiles_en(b, z):
    def tx(lon): return int((lon + 180) / 360 * 2**z)
    def ty(lat):
        r = math.radians(lat)
        return int((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * 2**z)
    for x in range(tx(b[0]), tx(b[2]) + 1):
        for y in range(ty(b[3]), ty(b[1]) + 1):
            yield z, x, y

def varint(buf, i):
    v = s = 0
    while True:
        b = buf[i]; i += 1
        v |= (b & 0x7F) << s; s += 7
        if b < 0x80: return v, i

def filtrar(mvt):
    """Quita capas (campo 3) cuyo nombre está en DROP, sin decodificar geometría."""
    if not DROP: return mvt, {}
    out = bytearray(); i = 0; tam = {}
    while i < len(mvt):
        ini = i
        key, i = varint(mvt, i)
        campo, tipo = key >> 3, key & 7
        if tipo == 2:
            ln, i = varint(mvt, i); cuerpo = mvt[i:i+ln]; i += ln
        else:
            raise ValueError("tipo inesperado")
        nombre = None
        if campo == 3:
            j = 0
            while j < len(cuerpo):
                k, j = varint(cuerpo, j)
                if k >> 3 == 1 and k & 7 == 2:
                    l2, j = varint(cuerpo, j); nombre = bytes(cuerpo[j:j+l2]).decode(); break
                if k & 7 == 2:
                    l2, j = varint(cuerpo, j); j += l2
                elif k & 7 == 0:
                    _, j = varint(cuerpo, j)
                else:
                    break
        tam[nombre] = tam.get(nombre, 0) + len(cuerpo)
        if nombre in DROP: continue
        out += mvt[ini:i]
    return bytes(out), tam

def main():
    rd = Reader(get_bytes)
    h = rd.header()
    print("planeta: maxzoom", h["max_zoom"], "comp", h["tile_compression"], file=sys.stderr)
    meta = rd.metadata()
    lista = []
    for z in range(0, MAXZ + 1):
        lista += list(tiles_en(ANCHO if z <= 10 else URBANO, z))
    print("tiles:", len(lista), file=sys.stderr)
    def bajar(t):
        return t, rd.get(*t)
    datos = {}
    with cf.ThreadPoolExecutor(12) as ex:
        for n, (t, d) in enumerate(ex.map(bajar, lista)):
            if d: datos[t] = d
            if n % 100 == 0: print(n, file=sys.stderr)
    tot = {}
    escritos = []
    for t, d in datos.items():
        raw = gzip.decompress(d) if h["tile_compression"] == Compression.GZIP else d
        f, tam = filtrar(raw)
        for k, v in tam.items(): tot[k] = tot.get(k, 0) + v
        escritos.append((zxy_to_tileid(*t), gzip.compress(f, 9, mtime=0)))
    escritos.sort()
    print("bytes por capa (sin comprimir):", json.dumps(tot), file=sys.stderr)
    with open(SALIDA, "wb") as fo:
        w = Writer(fo)
        for tid, d in escritos: w.write_tile(tid, d)
        hdr = dict(h)
        hdr.update(tile_compression=Compression.GZIP, tile_type=TileType.MVT,
                   min_zoom=0, max_zoom=MAXZ,
                   min_lon_e7=int(ANCHO[0]*1e7), min_lat_e7=int(ANCHO[1]*1e7),
                   max_lon_e7=int(ANCHO[2]*1e7), max_lat_e7=int(ANCHO[3]*1e7),
                   center_zoom=11, center_lon_e7=int(-70.65*1e7), center_lat_e7=int(-33.46*1e7))
        meta = {k: v for k, v in meta.items() if k in ("name", "attribution", "vector_layers", "version", "type", "description", "planetiler:osm:osmosisreplicationtime")}
        w.finalize(hdr, meta)
    print("ok", SALIDA, file=sys.stderr)

main()

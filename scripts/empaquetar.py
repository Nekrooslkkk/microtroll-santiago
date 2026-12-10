"""Convierte los binarios (PMTiles y glifos) a base64 en archivos de texto servibles."""
import base64, json, os, glob
W = os.path.join(os.path.dirname(__file__), '..', 'docs')
raw = open(f'{W}/data/santiago.pmtiles', 'rb').read()
PARTE = 3 * 1024 * 1024
partes = [raw[i:i + PARTE] for i in range(0, len(raw), PARTE)]
for f in glob.glob(f'{W}/data/mapa-*.txt'): os.remove(f)
tot = 0
for i, p in enumerate(partes):
    t = base64.b64encode(p).decode()
    open(f'{W}/data/mapa-{i}.txt', 'w').write(t)
    tot += len(t)
json.dump({'partes': len(partes), 'bytes': len(raw), 'b64': tot}, open(f'{W}/data/mapa.json', 'w'))
gl = {}
for f in sorted(glob.glob(f'{W}/fonts/*/*.pbf')):
    k = os.path.relpath(f, f'{W}/fonts')[:-4]
    gl[k] = base64.b64encode(open(f, 'rb').read()).decode()
open(f'{W}/data/glifos.json', 'w').write(json.dumps(gl))
print(len(partes), 'partes', tot, 'b64; glifos', os.path.getsize(f'{W}/data/glifos.json'))

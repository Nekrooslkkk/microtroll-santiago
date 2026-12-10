import sys, collections, osmium
c = collections.Counter(); acc = collections.Counter(); trunk = collections.Counter(); area = 0
class H(osmium.SimpleHandler):
    def way(self, w):
        global area
        h = w.tags.get("highway")
        if not h: return
        c[h] += 1
        a = (w.tags.get("access", ""), w.tags.get("foot", ""))
        if a != ("", ""): acc[(h,) + a] += 1
        if h in ("trunk", "trunk_link"): trunk[(w.tags.get("sidewalk", "-"), w.tags.get("foot", "-"), w.tags.get("name", "")[:30])] += 1
        if w.tags.get("area") == "yes": area += 1
H().apply_file(sys.argv[1])
print(c.most_common(40)); print("area", area)
print(sorted(acc.items(), key=lambda x: -x[1])[:40])
print(sorted(trunk.items(), key=lambda x: -x[1])[:40])

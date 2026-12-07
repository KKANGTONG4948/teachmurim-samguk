# -*- coding: utf-8 -*-
"""mapsrc.py의 원자료로 data/map.json을 만든다.

    python tools/build_map.py

- 군·국 영역: 치소 기준점에 대한 보로노이 분할. 같은 군의 칸은 하나로 합친다.
- 경계선: 이웃한 두 칸 안쪽에서만 흔들리게 잘게 나눠 자연스러운 선으로 만든다.
- 영역은 바다까지 뻗은 채로 저장하고, 그릴 때 육지 윤곽으로 잘라낸다.
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mapsrc as S  # noqa: E402

LON0, LON1, LAT0, LAT1 = 93.0, 127.5, 15.3, 43.0
K = 30.0
KX = K * math.cos(math.radians(32))
W = round((LON1 - LON0) * KX)
H = round((LAT1 - LAT0) * K)
PAD = 90.0
EPS = 1e-9


def P(lon, lat):
    return ((lon - LON0) * KX, (LAT1 - lat) * K)


def r1(v):
    return round(v, 1)


def flat(pts):
    out = []
    for x, y in pts:
        out.append(r1(x))
        out.append(r1(y))
    return out


# ---------------------------------------------------------------- 기준점
prov_index = {p[0]: i for i, p in enumerate(S.PROVINCES)}
regions = []
sites = []  # (x, y, region index)
site_ll = []
for prov, rid, name, seat, pts in S.COMMANDERIES:
    ri = len(regions)
    proj = [P(*p) for p in pts]
    regions.append({'id': rid, 'name': name, 'prov': prov_index[prov], 'seat': seat, 'sites': proj})
    for (x, y), ll in zip(proj, pts):
        sites.append((x, y, ri))
        site_ll.append(tuple(ll))

assert len({r['id'] for r in regions}) == len(regions), '군 id 중복'
for a in range(len(sites)):
    for b in range(a + 1, len(sites)):
        if math.hypot(sites[a][0] - sites[b][0], sites[a][1] - sites[b][1]) < 2.0:
            print('경고: 기준점이 너무 가깝다', regions[sites[a][2]]['name'], regions[sites[b][2]]['name'])


# ---------------------------------------------------------------- 보로노이
def clip(poly, labels, a, b, c, newlabel):
    """a*x + b*y <= c 쪽만 남긴다. labels[k]는 poly[k] → poly[k+1] 변의 이웃."""
    out_p, out_l = [], []
    n = len(poly)
    for k in range(n):
        p = poly[k]
        q = poly[(k + 1) % n]
        dp = a * p[0] + b * p[1] - c
        dq = a * q[0] + b * q[1] - c
        inp = dp <= EPS
        inq = dq <= EPS
        if inp and inq:
            out_p.append(p)
            out_l.append(labels[k])
        elif inp and not inq:
            t = dp / (dp - dq)
            out_p.append(p)
            out_l.append(labels[k])
            out_p.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
            out_l.append(newlabel)
        elif (not inp) and inq:
            t = dp / (dp - dq)
            out_p.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
            out_l.append(labels[k])
    return out_p, out_l


cells = []
for i, (sx, sy, _) in enumerate(sites):
    poly = [(-PAD, -PAD), (W + PAD, -PAD), (W + PAD, H + PAD), (-PAD, H + PAD)]
    labels = [-1, -2, -3, -4]
    order = sorted(range(len(sites)), key=lambda j: (sites[j][0] - sx) ** 2 + (sites[j][1] - sy) ** 2)
    for j in order:
        if j == i:
            continue
        tx, ty, _ = sites[j]
        a = 2 * (tx - sx)
        b = 2 * (ty - sy)
        c = tx * tx + ty * ty - sx * sx - sy * sy
        poly, labels = clip(poly, labels, a, b, c, j)
    cells.append((poly, labels))

# 꼭짓점을 (칸, 이웃1, 이웃2) 조합으로 식별해 좌표를 하나로 맞춘다.
vert_xy = {}


def vkey(i, l1, l2):
    return frozenset((i, l1, l2))


cell_vkeys = []
for i, (poly, labels) in enumerate(cells):
    keys = []
    n = len(poly)
    for k in range(n):
        key = vkey(i, labels[(k - 1) % n], labels[k])
        if key not in vert_xy:
            vert_xy[key] = poly[k]
        keys.append(key)
    cell_vkeys.append(keys)


# ---------------------------------------------------------------- 경계선 흔들기
def kite_ctrl(a, b, s):
    mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    ex, ey = b[0] - a[0], b[1] - a[1]
    length = math.hypot(ex, ey)
    if length < 1e-6:
        return (mx, my)
    ux, uy = ex / length, ey / length
    nx, ny = -uy, ux
    d = (s[0] - mx) * nx + (s[1] - my) * ny
    if d < 0:
        nx, ny, d = -nx, -ny, -d
    t = ((s[0] - a[0]) * ux + (s[1] - a[1]) * uy) / length
    hmax = d * 0.5 / max(t, 1 - t, 1e-6)
    h = min(0.85 * hmax, 0.34 * length)
    return (mx + nx * h, my + ny * h)


def noisy_edge(a, b, si, sj, rng, minlen=2.6, amp=0.5):
    p = kite_ctrl(a, b, si)
    q = kite_ctrl(a, b, sj)
    out = [a]

    def recur(a, b, p, q, depth):
        if depth > 9 or (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 < minlen * minlen:
            out.append(b)
            return
        ap = ((a[0] + p[0]) / 2, (a[1] + p[1]) / 2)
        bp = ((b[0] + p[0]) / 2, (b[1] + p[1]) / 2)
        aq = ((a[0] + q[0]) / 2, (a[1] + q[1]) / 2)
        bq = ((b[0] + q[0]) / 2, (b[1] + q[1]) / 2)
        div = 0.5 * (1 - amp) + rng.random() * amp
        c = (p[0] + (q[0] - p[0]) * div, p[1] + (q[1] - p[1]) * div)
        recur(a, c, ap, aq, depth + 1)
        recur(c, b, bp, bq, depth + 1)

    recur(a, b, p, q, 0)
    return out


def inside_view(p, m=30):
    return -m <= p[0] <= W + m and -m <= p[1] <= H + m


edges = []  # {'a','b','pts','va','vb'}
edge_id = {}
region_edges = [[] for _ in regions]  # (startkey, endkey, signed edge id)

for i, (poly, labels) in enumerate(cells):
    ri = sites[i][2]
    keys = cell_vkeys[i]
    n = len(poly)
    for k in range(n):
        lab = labels[k]
        ka, kb = keys[k], keys[(k + 1) % n]
        if lab < 0:
            eid = len(edges)
            edges.append({'a': ri, 'b': -1, 'pts': [vert_xy[ka], vert_xy[kb]]})
            region_edges[ri].append((ka, kb, eid + 1))
            continue
        rj = sites[lab][2]
        if rj == ri:
            continue
        key = (min(i, lab), max(i, lab))
        if key not in edge_id:
            lo, hi = key
            # 기준 방향은 번호가 작은 칸의 진행 방향
            if i == lo:
                a, b = vert_xy[ka], vert_xy[kb]
            else:
                a, b = vert_xy[kb], vert_xy[ka]
            if inside_view(a) or inside_view(b):
                rng = random.Random(lo * 100003 + hi)
                pts = noisy_edge(a, b, sites[lo][:2], sites[hi][:2], rng)
            else:
                pts = [a, b]
            edge_id[key] = len(edges)
            edges.append({'a': sites[lo][2], 'b': sites[hi][2], 'pts': pts})
        eid = edge_id[key]
        sign = 1 if i == key[0] else -1
        region_edges[ri].append((ka, kb, sign * (eid + 1)))

# 군별 고리 잇기
for ri, lst in enumerate(region_edges):
    by_start = {}
    for ka, kb, sid in lst:
        by_start.setdefault(ka, []).append((kb, sid))
    rings = []
    used = set()
    for ka, kb, sid in lst:
        if sid in used:
            continue
        ring = []
        start = ka
        cur_end = kb
        ring.append(sid)
        used.add(sid)
        guard = 0
        while cur_end != start:
            guard += 1
            nxt = [c for c in by_start.get(cur_end, []) if c[1] not in used]
            if not nxt or guard > 5000:
                raise SystemExit('고리를 잇지 못함: ' + regions[ri]['name'])
            kb2, sid2 = nxt[0]
            ring.append(sid2)
            used.add(sid2)
            cur_end = kb2
        rings.append(ring)
    regions[ri]['rings'] = rings


# ---------------------------------------------------------------- 해안·강역 윤곽
def rough_segment(a, b, rng, amp, minlen, out, depth=0):
    length = math.hypot(b[0] - a[0], b[1] - a[1])
    if length < minlen or depth > 7:
        out.append(b)
        return
    g = max(-1.8, min(1.8, rng.gauss(0, 1)))
    nx, ny = -(b[1] - a[1]) / length, (b[0] - a[0]) / length
    m = ((a[0] + b[0]) / 2 + nx * g * amp * length, (a[1] + b[1]) / 2 + ny * g * amp * length)
    rough_segment(a, m, rng, amp, minlen, out, depth + 1)
    rough_segment(m, b, rng, amp, minlen, out, depth + 1)


def rough_line(pts, seed, amp, minlen, closed=False):
    """구간별 결과 목록을 돌려준다. segs[k] = pts[k] 다음부터 pts[k+1]까지."""
    segs = []
    n = len(pts)
    count = n if closed else n - 1
    for k in range(count):
        rng = random.Random(seed * 7919 + k)
        out = []
        rough_segment(pts[k], pts[(k + 1) % n], rng, amp, minlen, out)
        segs.append(out)
    return segs


coast_ll = S.COAST
h1 = coast_ll.index(S.COAST_H1)
h2 = coast_ll.index(S.COAST_H2)
coast_xy = [P(*p) for p in coast_ll]
coast_segs = rough_line(coast_xy, 11, 0.085, 3.2)
coast_full = [coast_xy[0]] + [p for seg in coast_segs for p in seg]
han_coast = [coast_xy[h1]] + [p for seg in coast_segs[h1:h2] for p in seg]

frontier_xy = [coast_xy[h2]] + [P(*p) for p in S.FRONTIER] + [coast_xy[h1]]
frontier_segs = rough_line(frontier_xy, 23, 0.11, 4.0)
frontier = [frontier_xy[0]] + [p for seg in frontier_segs for p in seg]

han_ring = han_coast + frontier[1:-1]
outer_ring = coast_full + [P(LON0 - 3, 14.6), P(LON0 - 3, LAT1 + 3), P(LON1 + 4, LAT1 + 3)]

land_rings = [han_ring]
outer_rings = [outer_ring]
island_rings = []
for idx, (name, is_han, pts) in enumerate(S.ISLANDS):
    xy = [P(*p) for p in pts]
    segs = rough_line(xy, 31 + idx, 0.07, 3.0, closed=True)
    ring = [p for seg in segs for p in seg]
    island_rings.append(ring)
    (land_rings if is_han else outer_rings).append(ring)
    if is_han:
        outer_rings.append(ring)

sea_patches = []
for idx, pts in enumerate(S.SEA_PATCHES):
    xy = [P(*p) for p in pts]
    segs = rough_line(xy, 41 + idx, 0.06, 4.0, closed=True)
    sea_patches.append([p for seg in segs for p in seg])


# ---------------------------------------------------------------- 강·호수
def catmull_path(pts, closed=False):
    n = len(pts)
    if n < 2:
        return ''

    def at(i):
        if closed:
            return pts[i % n]
        return pts[max(0, min(n - 1, i))]

    d = 'M%s %s' % (r1(pts[0][0]), r1(pts[0][1]))
    count = n if closed else n - 1
    for i in range(count):
        p0, p1, p2, p3 = at(i - 1), at(i), at(i + 1), at(i + 2)
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d += 'C%s %s %s %s %s %s' % (r1(c1[0]), r1(c1[1]), r1(c2[0]), r1(c2[1]), r1(p2[0]), r1(p2[1]))
    if closed:
        d += 'Z'
    return d


rivers = []
for idx, (name, width, pts) in enumerate(S.RIVERS):
    xy = [P(*p) for p in pts]
    segs = rough_line(xy, 53 + idx, 0.07, 9.0)
    line = [xy[0]] + [p for seg in segs for p in seg]
    mid = line[len(line) // 2]
    rivers.append({'name': name, 'w': width, 'd': catmull_path(line), 'lx': r1(mid[0]), 'ly': r1(mid[1])})

lakes = []
for idx, (name, lon, lat, rx, ry) in enumerate(S.LAKES):
    rng = random.Random(77 + idx)
    cx, cy = P(lon, lat)
    pts = []
    for k in range(11):
        ang = 2 * math.pi * k / 11
        f = 0.8 + rng.random() * 0.4
        pts.append((cx + math.cos(ang) * rx * KX * f, cy + math.sin(ang) * ry * K * f))
    lakes.append({'name': name, 'd': catmull_path(pts, closed=True), 'x': r1(cx), 'y': r1(cy)})


# ---------------------------------------------------------------- 성·이름표
def nearest_region(x, y):
    best = min(range(len(sites)), key=lambda j: (sites[j][0] - x) ** 2 + (sites[j][1] - y) ** 2)
    return sites[best][2]


cities = []
for name, hanja, lon, lat, rank, aliases in S.CITIES:
    x, y = P(lon, lat)
    cities.append({'name': name, 'hanja': hanja, 'x': r1(x), 'y': r1(y), 'rank': rank,
                   'region': nearest_region(x, y), 'aliases': aliases})

out_regions = []
for r in regions:
    xs = [p[0] for p in r['sites']]
    ys = [p[1] for p in r['sites']]
    out_regions.append({
        'id': r['id'], 'name': r['name'], 'prov': r['prov'], 'seat': r['seat'],
        'sx': r1(r['sites'][0][0]), 'sy': r1(r['sites'][0][1]),
        'lx': r1(sum(xs) / len(xs)), 'ly': r1(sum(ys) / len(ys)),
        'rings': r['rings'],
    })

region_idx = {r['id']: i for i, r in enumerate(regions)}
out_provs = []
for i, (pid, name, hanja) in enumerate(S.PROVINCES):
    if pid in S.PROVINCE_LABEL:
        lx, ly = P(*S.PROVINCE_LABEL[pid])
    else:
        members = [r for r in out_regions if r['prov'] == i]
        lx = sum(r['lx'] for r in members) / len(members)
        ly = sum(r['ly'] for r in members) / len(members)
    out_provs.append({'id': pid, 'name': name, 'hanja': hanja, 'lx': r1(lx), 'ly': r1(ly)})

# ---------------------------------------------------------------- 큰 지도(개략도)
# 권역 경계만 남겨 각지게 단순화하고, 좁은 중원이 휴대폰에서도 읽히도록 가운데를 넓혀 그린다.
OV_W, OV_H = 1000.0, 1070.0
OV_LON = (98.3, 126.9)
OV_LAT = (42.75, 17.0)
OV_X0, OV_Y0 = P(OV_LON[0], OV_LAT[0])
OV_X1, OV_Y1 = P(OV_LON[1], OV_LAT[1])
OV_TOL = 8.5        # 권역 경계 단순화 허용 오차
OV_TOL_LAND = 5.5   # 해안·강역 윤곽


def lens(c, s, a):
    """0..1 → 0..1. c 부근을 (1+a)배쯤 넓히는 단조 함수."""
    kk = a * s * math.sqrt(math.pi) / 2
    base = math.erf((0 - c) / s)
    total = 1 + kk * (math.erf((1 - c) / s) - base)
    return lambda u: (u + kk * (math.erf((u - c) / s) - base)) / total


_fx = lens((116.2 - OV_LON[0]) / (OV_LON[1] - OV_LON[0]), 0.20, 1.25)
_fy = lens((OV_LAT[0] - 34.3) / (OV_LAT[0] - OV_LAT[1]), 0.19, 1.15)


def OT(p):
    return (_fx((p[0] - OV_X0) / (OV_X1 - OV_X0)) * OV_W, _fy((p[1] - OV_Y0) / (OV_Y1 - OV_Y0)) * OV_H)


def densify(pts, step):
    out = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(math.ceil(math.hypot(b[0] - a[0], b[1] - a[1]) / step)))
        for t in range(1, n + 1):
            out.append((a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n))
    return out


def dp(pts, tol):
    """Douglas–Peucker. 양 끝점은 그대로 둔다."""
    if len(pts) < 3:
        return list(pts)
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        ax, ay = pts[i]
        dx, dy = pts[j][0] - ax, pts[j][1] - ay
        ll = dx * dx + dy * dy
        best, bi = -1.0, -1
        for m in range(i + 1, j):
            qx, qy = pts[m]
            if ll < 1e-12:
                d = math.hypot(qx - ax, qy - ay)
            else:
                t = max(0.0, min(1.0, ((qx - ax) * dx + (qy - ay) * dy) / ll))
                d = math.hypot(qx - (ax + dx * t), qy - (ay + dy * t))
            if d > best:
                best, bi = d, m
        if best > tol:
            keep[bi] = True
            stack.append((i, bi))
            stack.append((bi, j))
    return [p for p, kp in zip(pts, keep) if kp]


def ov_line(src, tol):
    return dp([OT(p) for p in densify(src, 16.0)], tol)


def pip(p, ring):
    x, y = p
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


macro_of_region = [None] * len(regions)
for mi, (mid, mhanja, ids) in enumerate(S.MACROS):
    for rid in ids:
        assert macro_of_region[region_idx[rid]] is None, '권역 중복: ' + rid
        macro_of_region[region_idx[rid]] = mi
assert None not in macro_of_region, '권역에 빠진 군이 있다'

macro_index = {m[0]: k for k, m in enumerate(S.MACROS)}
shape_macro = [macro_index[S.MACRO_SHAPE[site_ll[i]]] if site_ll[i] in S.MACRO_SHAPE else macro_of_region[sites[i][2]]
               for i in range(len(sites))]
assert sum(1 for ll in site_ll if ll in S.MACRO_SHAPE) == len(S.MACRO_SHAPE), 'MACRO_SHAPE 기준점을 찾지 못함'

vid = {}
vxy = {}
mseg = [[] for _ in S.MACROS]   # 권역별 방향 있는 경계 조각 (va, vb)
vdeg = {}                       # 꼭짓점 → 닿는 경계 조각
seg_side = {}                   # 경계 조각 → 양쪽 권역
for i, (poly, labels) in enumerate(cells):
    mi = shape_macro[i]
    keys = cell_vkeys[i]
    n = len(poly)
    for k in range(n):
        lab = labels[k]
        mj = -1 if lab < 0 else shape_macro[lab]
        if mj == mi:
            continue
        ka, kb = keys[k], keys[(k + 1) % n]
        if ka == kb:
            continue
        for kk in (ka, kb):
            if kk not in vid:
                vid[kk] = len(vid)
                vxy[vid[kk]] = vert_xy[kk]
        a, b = vid[ka], vid[kb]
        mseg[mi].append((a, b))
        u = (min(a, b), max(a, b))
        vdeg.setdefault(a, set()).add(u)
        vdeg.setdefault(b, set()).add(u)
        seg_side.setdefault(u, set()).update((mi, mj))


def build_rings(seglist):
    nxt = {}
    for a, b in seglist:
        nxt.setdefault(a, []).append(b)
    used = set()
    rings = []
    for a, b in seglist:
        if (a, b) in used:
            continue
        ring = [a]
        used.add((a, b))
        cur = b
        guard = 0
        while cur != a:
            guard += 1
            ring.append(cur)
            cands = [c for c in nxt.get(cur, []) if (cur, c) not in used]
            if not cands or guard > 20000:
                raise SystemExit('권역 고리를 잇지 못함')
            used.add((cur, cands[0]))
            cur = cands[0]
        rings.append(ring)
    return rings


ov_chains = []       # 단순화한 선(기준 방향)
ov_chain_inner = []  # 양쪽이 모두 권역인가
chain_cache = {}


def chain_ref(vs):
    """꼭짓점 번호 열(갈림점 → 갈림점) → 부호 있는 선 번호."""
    fwd = tuple(vs)
    rev = fwd[::-1]
    canon = fwd if fwd <= rev else rev
    if canon not in chain_cache:
        pts = ov_line([vxy[v] for v in canon], OV_TOL)
        if canon[0] == canon[-1] and len(pts) < 4:      # 갈림점 없는 닫힌 고리가 납작해지지 않게
            pts = ov_line([vxy[v] for v in canon], OV_TOL / 3)
        chain_cache[canon] = len(ov_chains)
        ov_chains.append(pts)
        ov_chain_inner.append(-1 not in seg_side[(min(canon[0], canon[1]), max(canon[0], canon[1]))])
    idx = chain_cache[canon] + 1
    return idx if canon == fwd else -idx


ov_areas = []
for mi, (mid, mhanja, ids) in enumerate(S.MACROS):
    rings = []
    for ring in build_rings(mseg[mi]):
        cuts = [k for k, v in enumerate(ring) if len(vdeg[v]) != 2]
        if not cuts:
            rings.append([chain_ref(ring + [ring[0]])])
            continue
        ring = ring[cuts[0]:] + ring[:cuts[0]]
        cuts = [k - cuts[0] for k in cuts] + [len(ring)]
        ring = ring + [ring[0]]
        rings.append([chain_ref(ring[cuts[c]:cuts[c + 1] + 1]) for c in range(len(cuts) - 1)])
    ov_areas.append({'id': mid, 'name': mid.split('(')[0], 'hanja': mhanja, 'rings': rings,
                     'regions': [region_idx[r] for r in ids]})


def chain_pts(sid):
    pts = ov_chains[abs(sid) - 1]
    return pts if sid > 0 else pts[::-1]


def area_rings_xy(area):
    out = []
    for ring in area['rings']:
        pts = []
        for sid in ring:
            cp = chain_pts(sid)
            pts += cp if not pts else cp[1:]
        out.append(pts[:-1] if pts[0] == pts[-1] else pts)
    return out


# 육지 윤곽(해안은 세 토막으로 나눠 단순화해 한 강역과 바깥 육지가 같은 선을 쓰게 한다)
ov_c1 = ov_line(coast_xy[:h1 + 1], OV_TOL_LAND)
ov_c2 = ov_line(coast_xy[h1:h2 + 1], OV_TOL_LAND)
ov_c3 = ov_line(coast_xy[h2:], OV_TOL_LAND)
ov_fr = ov_line(frontier_xy, OV_TOL_LAND)
ov_land = ov_c2 + ov_fr[1:-1]
ov_outer = ov_c1 + ov_c2[1:] + ov_c3[1:] + [OT(P(LON0 - 3, 14.6)), OT(P(LON0 - 3, LAT1 + 3)), OT(P(LON1 + 4, LAT1 + 3))]
ov_islands = []
for idx, (name, is_han, pts) in enumerate(S.ISLANDS):
    xy = [P(*p) for p in pts]
    ring = ov_line(xy + [xy[0]], 3.0)[:-1]
    cx = sum(p[0] for p in xy) / len(xy)
    cy = sum(p[1] for p in xy) / len(xy)
    ov_islands.append({'area': macro_of_region[nearest_region(cx, cy)] if is_han else -1, 'p': flat(ring)})

# 이름표 자리: 권역(∩ 육지) 안에서 가로로 긴 상자가 가장 크게 들어가는 곳
LAB_AX, LAB_AY = 1.0, 0.7
land_dense = densify(ov_land + [ov_land[0]], 7.0)
for area in ov_areas:
    rings = area_rings_xy(area)
    bpts = []
    for r in rings:
        bpts += densify(r + [r[0]], 7.0)
    x0 = max(10.0, min(p[0] for r in rings for p in r))
    x1 = min(OV_W - 10.0, max(p[0] for r in rings for p in r))
    y0 = max(10.0, min(p[1] for r in rings for p in r))
    y1 = min(OV_H - 10.0, max(p[1] for r in rings for p in r))
    bpts = [p for p in bpts if x0 - 80 <= p[0] <= x1 + 80 and y0 - 80 <= p[1] <= y1 + 80]
    bpts += [p for p in land_dense if x0 - 80 <= p[0] <= x1 + 80 and y0 - 80 <= p[1] <= y1 + 80]
    best = (0.0, (x0 + x1) / 2, (y0 + y1) / 2)
    step = 8.0
    y = y0
    while y <= y1:
        x = x0
        while x <= x1:
            s = min(x / LAB_AX, (OV_W - x) / LAB_AX, y / LAB_AY, (OV_H - y) / LAB_AY)
            if s > best[0] and any(pip((x, y), r) for r in rings) and pip((x, y), ov_land):
                for qx, qy in bpts:
                    d = max(abs(qx - x) / LAB_AX, abs(qy - y) / LAB_AY)
                    if d < s:
                        s = d
                        if s <= best[0]:
                            break
                if s > best[0]:
                    best = (s, x, y)
            x += step
        y += step
    area['lr'] = r1(best[0])
    area['lx'] = r1(best[1])
    area['ly'] = r1(best[2])

# 상세 지도 범위: 권역에 든 군의 기준점·꼭짓점(육지 안)·해안 점
han_src = coast_xy[h1:h2 + 1] + frontier_xy[1:-1]
area_box = [[1e9, 1e9, -1e9, -1e9] for _ in ov_areas]


def grow(mi, p):
    b = area_box[mi]
    b[0] = min(b[0], p[0])
    b[1] = min(b[1], p[1])
    b[2] = max(b[2], p[0])
    b[3] = max(b[3], p[1])


for i, (poly, labels) in enumerate(cells):
    mi = macro_of_region[sites[i][2]]
    grow(mi, sites[i][:2])
    for p in poly:
        if pip(p, han_src):
            grow(mi, p)
for p in han_src:
    grow(macro_of_region[nearest_region(p[0], p[1])], p)
for area, b in zip(ov_areas, area_box):
    area['view'] = [r1(v) for v in b]

ov_rivers = []
for idx, (name, width, pts) in enumerate(S.RIVERS):
    line = [OT(P(*p)) for p in pts]
    ov_rivers.append({'name': name, 'w': width, 'd': catmull_path(line)})

for r, mi in zip(out_regions, macro_of_region):
    r['macro'] = mi
for ct in cities:
    ox, oy = OT((ct['x'], ct['y']))
    ct['ox'] = r1(ox)
    ct['oy'] = r1(oy)
    ct['macro'] = macro_of_region[ct['region']]

overview = {
    'w': int(OV_W), 'h': int(OV_H),
    'land': [flat(ov_land)],
    'outer': [flat(ov_outer)],
    'islands': ov_islands,
    'chains': [flat(c) for c in ov_chains],
    'inner': [i for i, v in enumerate(ov_chain_inner) if v],
    'areas': ov_areas,
    'rivers': ov_rivers,
}

data = {
    'meta': {
        'version': 1,
        'note': '삼국지 독해·형세도 확장을 위해 새로 만든 도식 지도. 군·국의 치소 어림 좌표로 계산한 영역이며 실제 군현 경계의 복원이 아니다.',
        'w': W, 'h': H,
        'proj': {'lon0': LON0, 'lat1': LAT1, 'kx': round(KX, 4), 'ky': K},
    },
    'land': [flat(r) for r in land_rings],
    'outer': [flat(r) for r in outer_rings],
    'sea': [flat(r) for r in sea_patches],
    'coast': flat(coast_full),
    'islands': [flat(r) for r in island_rings],
    'frontier': flat(frontier),
    'provinces': out_provs,
    'regions': out_regions,
    'edges': [{'a': e['a'], 'b': e['b'], 'p': flat(e['pts'])} for e in edges],
    'rivers': rivers,
    'lakes': lakes,
    'cities': cities,
    'neighbors': [{'name': n, 'x': r1(P(lon, lat)[0]), 'y': r1(P(lon, lat)[1])} for n, lon, lat in S.NEIGHBORS],
    'areas': {k: [region_idx[i] for i in v] for k, v in S.AREAS.items()},
    'overview': overview,
}

dest = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'map.json')
with open(dest, 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
print('ok', W, H, 'regions', len(regions), 'sites', len(sites), 'edges', len(edges),
      'bytes', os.path.getsize(dest))

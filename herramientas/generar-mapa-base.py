# Genera datos/mapa-base.json para la pestaña Mapa de Mesa Punto 0.
# Uso: python3 herramientas/generar-mapa-base.py datos/mapa-base.json  (necesita numpy, scipy, shapely y matplotlib).
# El mapa es fijo: la semilla no se cambia. Solo hace falta volver a ejecutarlo si se retoca el generador.
# Dos islas fijas: la mayor con tres ciudades y la menor con dos.
import math, random, json, sys
import numpy as np
from scipy.ndimage import gaussian_filter, zoom as ndzoom
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from shapely.geometry import Polygon, LineString, Point, MultiPoint, MultiLineString, box
from shapely.ops import unary_union, split, voronoi_diagram
from shapely.affinity import rotate, translate
from shapely.validation import make_valid

SEED = 1987
random.seed(SEED); np.random.seed(SEED)
WW, WH = 16000, 10000

# ---------- helpers ----------
def catmull(pts, n=10, closed=False):
    pts = list(pts)
    P = ([pts[-1]] + pts + pts[:2]) if closed else ([pts[0]] + pts + [pts[-1]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = map(np.array, (P[i-1], P[i], P[i+1], P[i+2]))
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t*t, t*t*t
            out.append(0.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t2+(-p0+3*p1-3*p2+p3)*t3))
    if not closed: out.append(np.array(pts[-1]))
    return [tuple(p) for p in out]

def polys(g):
    if g is None or g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    if hasattr(g, 'geoms'):
        r = []
        for x in g.geoms: r += polys(x)
        return r
    return []

def lines(g):
    if g is None or g.is_empty: return []
    if g.geom_type == 'LineString': return [g]
    if g.geom_type == 'LinearRing': return [LineString(g.coords)]
    if hasattr(g, 'geoms'):
        r = []
        for x in g.geoms: r += lines(x)
        return r
    return []

def biggest(g):
    ps = polys(g)
    return max(ps, key=lambda p: p.area) if ps else Polygon()

def fractal_ring(pts, iters, rough, rnd):
    ring = list(pts)
    for it in range(iters):
        new = []
        for i in range(len(ring)):
            a = np.array(ring[i]); b = np.array(ring[(i+1) % len(ring)])
            m = (a+b)/2
            d = b-a; L = np.linalg.norm(d)
            n = np.array([-d[1], d[0]])/(L+1e-9)
            new.append(tuple(a))
            new.append(tuple(m + n*L*rough*rnd.uniform(-1, 1)))
        ring = new
    return ring

def coast_poly(ctrl, rnd, rough=0.22, iters=6):
    smooth = catmull(ctrl, 4, closed=True)
    ring = fractal_ring(smooth, iters, rough, rnd)
    p = make_valid(Polygon(ring)).buffer(0)
    p = biggest(p).buffer(40).buffer(-40).simplify(6)
    return biggest(p)

def blob(cx, cy, R, rnd, amp=0.13, n=72, harm=(2, 3, 5, 7)):
    ph = [rnd.uniform(0, 6.28) for _ in harm]
    am = [amp*rnd.uniform(0.4, 1.0)/(k**0.35) for k in harm]
    pts = []
    for i in range(n):
        t = 2*math.pi*i/n
        r = R*(1+sum(a*math.sin(k*t+p) for k, a, p in zip(harm, am, ph)))
        pts.append((cx+r*math.cos(t), cy+r*math.sin(t)))
    return Polygon(pts).buffer(0)

def subdivide(p, minarea, rnd, depth=0):
    if p.area < minarea or depth > 6: return [p]
    mrr = p.minimum_rotated_rectangle
    if mrr.geom_type != 'Polygon': return [p]
    cs = list(mrr.exterior.coords)
    e1 = np.array(cs[1])-np.array(cs[0]); e2 = np.array(cs[2])-np.array(cs[1])
    lng = e1 if np.linalg.norm(e1) > np.linalg.norm(e2) else e2
    ln = np.linalg.norm(lng)
    if ln < 1: return [p]
    n = np.array([-lng[1], lng[0]])/ln
    c = p.centroid
    cc = np.array([c.x, c.y]) + lng/ln*rnd.uniform(-0.15, 0.15)*ln
    cutter = LineString([tuple(cc-n*3000), tuple(cc+n*3000)])
    try:
        parts = polys(split(p, cutter))
    except Exception:
        return [p]
    if len(parts) < 2: return [p]
    out = []
    for q in parts: out += subdivide(q, minarea, rnd, depth+1)
    return out

# ---------- noise ----------
GX, GY = 320, 200  # celdas de 50 m
CELL = WW/GX
def fbm(seed, octaves=((6, 1.0), (14, 0.5), (32, 0.25), (70, 0.12))):
    r = np.random.default_rng(seed)
    acc = np.zeros((GY, GX))
    for div, a in octaves:
        g = r.normal(size=(GY//div+3, GX//div+3))
        z = ndzoom(g, (GY/(GY//div+1), GX/(GX//div+1)), order=3)[:GY, :GX]
        acc += a*z
    return acc

def field_polys(field, level, clip=None):
    pad = np.pad(field, 1, constant_values=-1e9)
    xs = (np.arange(GX+2)-1+0.5)*CELL
    ys = (np.arange(GY+2)-1+0.5)*CELL
    fig = plt.figure()
    cs = plt.contour(xs, ys, pad, levels=[level])
    rings = []
    for path in cs.get_paths():
        for r in path.to_polygons(closed_only=True):
            if len(r) >= 4:
                pg = make_valid(Polygon(r)).buffer(0)
                if pg.area > CELL*CELL*2: rings.append(pg)
    plt.close(fig)
    g = Polygon()
    for r in sorted(rings, key=lambda p: -p.area):
        g = g.symmetric_difference(r)
    g = g.buffer(0).simplify(12)
    if clip is not None: g = g.intersection(clip)
    return g

# ---------- islands ----------
rnd = random.Random(SEED)
isla_a_ctrl = [(1300, 4600), (1700, 3300), (2300, 2500), (3300, 2150), (3900, 1450), (4500, 2000), (5400, 1800), (6400, 2250),
               (7200, 1700), (8200, 1500), (9100, 2000), (9700, 2900), (9500, 3700), (10050, 4600), (9500, 5400), (9800, 6300),
               (9300, 7200), (8300, 7700), (7300, 7900), (6700, 8500), (6000, 8700), (5300, 8300), (4700, 8500), (3900, 9050),
               (3300, 8700), (2900, 7900), (2200, 7300), (1500, 6400), (900, 5600)]
isla_b_ctrl = [(11300, 4700), (11500, 3600), (12100, 2600), (13000, 2000), (14200, 1650), (15200, 2100), (15500, 3000),
               (15000, 3900), (14750, 5000), (14200, 6100), (13300, 6900), (12300, 7000), (11700, 6300)]
isla_a = coast_poly(isla_a_ctrl, rnd)
isla_b = coast_poly(isla_b_ctrl, rnd, rough=0.2)
islotes = [coast_poly([(x+dx, y+dy) for dx, dy in [(-r, 0), (0, -r*0.8), (r, 0), (0, r*0.9)]], rnd, 0.25, 4)
           for x, y, r in [(10500, 1650, 260), (10500, 8400, 200), (15650, 6600, 230), (600, 2700, 180), (2400, 9300, 150)]]
tierra = unary_union([isla_a, isla_b] + islotes)

# elevation
grid_x = (np.arange(GX)+0.5)*CELL
grid_y = (np.arange(GY)+0.5)*CELL
GXX, GYY = np.meshgrid(grid_x, grid_y)
elev = np.zeros((GY, GX))
def ridge(pts, h, sigma):
    global elev
    line = catmull(pts, 20)
    for i, (x, y) in enumerate(line):
        f = math.sin(math.pi*i/(len(line)-1))**0.6
        elev += h*f*np.exp(-((GXX-x)**2+(GYY-y)**2)/(2*sigma**2))/ (len(line)/18)
ridge([(2700, 2900), (4400, 2600), (6200, 3100), (7600, 4200), (8250, 5600)], 1200, 650)
ridge([(5200, 5400), (4700, 6300)], 380, 500)
ridge([(12900, 2700), (14300, 3500), (14600, 4300)], 430, 560)
noise = fbm(SEED+1)
elev = elev + 140*noise
elev = elev/elev.max()*1250
# distance to coast mask
from shapely import contains_xy
mask = contains_xy(tierra, GXX, GYY)
from scipy.ndimage import distance_transform_edt
dist = distance_transform_edt(mask)*CELL
elev = np.where(mask, elev*np.clip(dist/700, 0, 1) + 25*np.clip(dist/200, 0, 1), -50)
elev = gaussian_filter(elev, 1.0)

# ---------- water features ----------
def river_poly(pts, w0, w1):
    ln = LineString(catmull(pts, 14))
    coords = np.array(ln.coords); L = ln.length
    left, right = [], []; acc = 0
    for i in range(len(coords)):
        if i: acc += np.linalg.norm(coords[i]-coords[i-1])
        a = coords[max(i-1, 0)]; b = coords[min(i+1, len(coords)-1)]
        d = (b-a)/(np.linalg.norm(b-a)+1e-9); n = np.array([-d[1], d[0]])
        w = (w0+(w1-w0)*(acc/L)**1.3)/2
        left.append(tuple(coords[i]+n*w)); right.append(tuple(coords[i]-n*w))
    return Polygon(left+right[::-1]).buffer(0), ln

lago = coast_poly([(3150, 4100), (3700, 3950), (4000, 4300), (3800, 4650), (3300, 4700), (3050, 4420)], rnd, 0.18, 4)
rios = []
for pts, w0, w1 in [
    ([(4700, 3250), (4400, 3650), (4050, 3950), (3700, 4300)], 14, 30),             # al lago
    ([(3200, 4600), (2800, 4900), (2300, 5000), (1700, 5150), (900, 5250)], 34, 60),  # del lago al oeste
    ([(6450, 3700), (6300, 4600), (6550, 5500), (6200, 6400), (6050, 7200), (6250, 7900), (6200, 8600), (6200, 9200)], 16, 70),  # capital
    ([(7500, 4700), (7800, 5600), (8600, 6200), (9300, 6400), (10300, 6500)], 12, 36),
    ([(14000, 3900), (13400, 4800), (13250, 5700), (13550, 6300), (13650, 7400)], 10, 34),
]:
    p, ln = river_poly(pts, w0, w1)
    rios.append(p)
agua_int = unary_union(rios + [lago]).intersection(tierra.buffer(200))
tierra_seca = tierra.difference(agua_int)

# ---------- cities ----------
HW_PTS = [
    [(6150, 7650), (5300, 6900), (4500, 6300), (3900, 5700), (3500, 5250)],
    [(6150, 7650), (7000, 6900), (7800, 6200), (8350, 5300), (8650, 4400), (9050, 3400)],
    [(11950, 4250), (12500, 4900), (13100, 5600), (13650, 6250)],
]
CITIES = [
    # id, isla, cx, cy, R, radiales, dos_anillos, costa_puerto
    ('c1', 'a', 6150, 7650, 1650, 7, True),
    ('c2', 'a', 9050, 3400, 1050, 5, False),
    ('c3', 'a', 3500, 5250, 950, 5, False),
    ('c4', 'b', 11950, 4250, 1050, 5, False),
    ('c5', 'b', 13650, 6250, 820, 4, False),
]
DIRS = ['Este', 'Sureste', 'Sur', 'Suroeste', 'Oeste', 'Noroeste', 'Norte', 'Noreste']
def dir_name(dx, dy):
    a = math.degrees(math.atan2(dy, dx)) % 360  # y hacia abajo: 90 = sur
    return DIRS[int(((a+22.5) % 360)//45)]

def grid_lines(region, ang, sx, sy, warp=0, wl=300, every=0, offs=(0, 0), rnd=None):
    c = region.centroid
    minx, miny, maxx, maxy = region.bounds
    R = max(maxx-minx, maxy-miny)*0.8+200
    out = []
    a = math.radians(ang)
    ph = rnd.uniform(0, 6) if rnd else 0
    for axis in (0, 1):
        sp = sx if axis == 0 else sy
        for k in range(-int(R/sp)-1, int(R/sp)+2):
            pts = []
            for t in np.linspace(-R, R, max(int(2*R/40), 8)):
                u, v = (k*sp+offs[0], t) if axis == 0 else (t, k*sp+offs[1])
                if warp:
                    u2 = u+warp*math.sin(v/wl+ph)+0.5*warp*math.sin(v/(wl*0.43)+ph*2)
                    v2 = v+warp*math.sin(u/(wl*1.2)+ph*0.5)
                    u, v = u2, v2
                pts.append((c.x+u*math.cos(a)-v*math.sin(a), c.y+u*math.sin(a)+v*math.cos(a)))
            g = LineString(pts).intersection(region)
            cl = 'sec' if (every and k % every == 0) else 'res'
            for l in lines(g):
                if l.length > 25: out.append((l, cl))
    return out

def voronoi_streets(region, mind, rnd):
    minx, miny, maxx, maxy = region.bounds
    pts = []
    for _ in range(int(region.area/(mind*mind)*6)+50):
        p = (rnd.uniform(minx, maxx), rnd.uniform(miny, maxy))
        if region.contains(Point(p)) and all((p[0]-q[0])**2+(p[1]-q[1])**2 > mind*mind for q in pts):
            pts.append(p)
    if len(pts) < 3: return []
    ed = voronoi_diagram(MultiPoint(pts), envelope=region.buffer(300), edges=True)
    out = []
    for e in lines(ed):
        if rnd.random() < 0.16: continue
        out += [(l, 'alley') for l in lines(e.intersection(region)) if l.length > 10]
    return out

W_CLS = {'alley': 7, 'res': 10, 'sec': 14, 'pri': 18, 'hwy': 22}
ciudades, distritos, roads, edificios, parques, plazas, etiquetas, limites = [], [], [], [], [], [], [], []
islas_poly = {'a': isla_a, 'b': isla_b}

for cid, isl, cx, cy, R, nrad, dos in CITIES:
    r = random.Random(int(cid[1:]) * 7919 + SEED)
    base = blob(cx, cy, R, r, 0.2)
    corr = [LineString(catmull(h, 8)).buffer(R*0.16) for h in HW_PTS if Point(h[0]).distance(Point(cx, cy)) < 50 or Point(h[-1]).distance(Point(cx, cy)) < 50]
    if corr:
        base = unary_union([base, unary_union(corr).intersection(Point(cx, cy).buffer(R*1.35))]).buffer(60).buffer(-60)
    shape = biggest(base.intersection(islas_poly[isl].buffer(-25)))
    land_c = shape.difference(agua_int)
    old = biggest(blob(cx, cy, R*0.26, r, 0.12).intersection(shape))
    # radiales
    a0 = r.uniform(0, 360)
    angs = [a0 + i*360/nrad + r.uniform(-14, 14) for i in range(nrad)]
    rad_lines = []
    for ag in angs:
        d = (math.cos(math.radians(ag)), math.sin(math.radians(ag)))
        pts = [(cx+d[0]*t + 40*math.sin(t/300+ag), cy+d[1]*t + 40*math.cos(t/260+ag)) for t in np.linspace(0, R*1.6, 30)]
        rad_lines.append(LineString(pts))
    rest = shape.difference(old)
    sect = polys(split(rest, unary_union(rad_lines))) if rest.area > 0 else []
    ring2 = None
    if dos:
        ring2 = blob(cx, cy, R*0.58, r, 0.1)
        s2 = []
        for s in sect:
            s2 += [(q, 'interior') for q in polys(s.intersection(ring2))]
            s2 += [(q, 'exterior') for q in polys(s.difference(ring2))]
        sect = s2
    else:
        sect = [(s, 'exterior') for s in sect]
    # fusionar trozos pequeños
    sect = [(s, t) for s, t in sect if s.area > 1500]
    changed = True
    while changed:
        changed = False
        sect.sort(key=lambda x: x[0].area)
        for i, (s, t) in enumerate(sect):
            if s.area < 0.11*R*R*0.6 and len(sect) > 3:
                best, bl = None, 0
                for j, (q, tq) in enumerate(sect):
                    if j == i: continue
                    bl2 = s.buffer(2).intersection(q).area
                    if bl2 > bl: best, bl = j, bl2
                if best is not None:
                    q, tq = sect[best]
                    sect[best] = (unary_union([q, s]).buffer(1).buffer(-1), tq)
                    sect.pop(i); changed = True
                    break
    # nombres y tipos de distrito
    coast_line = islas_poly[isl].exterior
    dlist = [{'poly': old, 'tipo': 'centro', 'nombre': 'Casco Antiguo'}]
    used = set(['Casco Antiguo'])
    port_done = False
    for s, t in sorted(sect, key=lambda x: -x[0].area):
        cen = s.centroid
        nm = dir_name(cen.x-cx, cen.y-cy)
        coastal = s.buffer(60).intersects(coast_line)
        tipo = 'ensanche' if t == 'interior' else 'barrio'
        if coastal and not port_done and s.intersection(coast_line.buffer(80)).area > 0.08*s.area:
            nombre, tipo, port_done = 'Puerto', 'puerto', True
        else:
            nombre = ('Ensanche ' + nm) if t == 'interior' else nm
        k = 2
        base_n = nombre
        while nombre in used:
            nombre = f'{base_n} {"II" if k == 2 else "III" if k == 3 else k}'; k += 1
        used.add(nombre)
        dlist.append({'poly': s, 'tipo': tipo, 'nombre': nombre})
    # calles por distrito
    croads = []
    for d in dlist:
        p = d['poly'].intersection(land_c)
        if p.is_empty: continue
        cen = d['poly'].centroid
        bis = math.degrees(math.atan2(cen.y-cy, cen.x-cx))
        if d['tipo'] == 'centro':
            croads += voronoi_streets(p, 42, r)
        elif d['tipo'] == 'ensanche':
            croads += grid_lines(p, bis + r.uniform(-8, 8), 112, 112, every=4, offs=(r.uniform(0, 100), r.uniform(0, 100)), rnd=r)
        elif d['tipo'] == 'puerto':
            croads += grid_lines(p, bis + r.uniform(-5, 5), 210, 170, offs=(r.uniform(0, 100), 0), rnd=r)
        else:
            croads += grid_lines(p, bis + r.uniform(-20, 20), 118 + r.uniform(0, 30), 105 + r.uniform(0, 30),
                                 warp=r.choice([0, 18, 30]), wl=r.uniform(200, 320), every=3, offs=(r.uniform(0, 100), r.uniform(0, 100)), rnd=r)
    # avenidas
    clip_av = shape.buffer(-5)
    avs = []
    for i, l in enumerate(rad_lines):
        g = l.intersection(clip_av).difference(old.buffer(-3))
        for q in lines(g):
            if q.length > 60: avs.append((q, 'pri'))
    avs.append((LineString(old.exterior.coords).intersection(clip_av), 'sec'))
    if ring2 is not None:
        avs.append((LineString(ring2.exterior.coords).intersection(clip_av), 'pri'))
    # paseo marítimo
    pm = LineString(coast_line.coords).parallel_offset(70, 'left' if islas_poly[isl].exterior.is_ccw else 'right')
    for q in lines(pm.intersection(shape.buffer(-10))):
        if q.length > 200: avs.append((q, 'sec'))
    for g, cl in avs:
        for q in lines(g): croads.append((q, cl))
    # manzanas y edificios
    road_u = unary_union([l.buffer(W_CLS[c]/2+2, cap_style='round') for l, c in croads])
    blocks = land_c.difference(road_u)
    blist = [b for b in polys(blocks) if b.area > 150]
    # parques: algunos bloques grandes
    by_d = {}
    for b in blist:
        for i, d in enumerate(dlist):
            if d['poly'].contains(b.representative_point()):
                by_d.setdefault(i, []).append(b); break
    park_set = set()
    for i, bl in by_d.items():
        bl = sorted(bl, key=lambda b: -b.area)
        npk = 2 if dlist[i]['tipo'] in ('barrio', 'ensanche') else (1 if dlist[i]['tipo'] == 'centro' else 0)
        cand = [b for b in bl[:12] if b.area > 9000]
        r.shuffle(cand)
        for b in cand[:npk]:
            park_set.add(id(b))
    # parque grande en la capital
    if cid == 'c1':
        big = Polygon(catmull([(5350, 6800), (5700, 6650), (5900, 6900), (5800, 7200), (5450, 7250), (5250, 7050)], 6, True))
        parques.append(big.intersection(land_c))
        blist = [b for b in blist if not big.contains(b.representative_point())]
    for b in blist:
        if id(b) in park_set:
            parques.append(b.buffer(-2)); continue
        d_tipo = next((d['tipo'] for d in dlist if d['poly'].contains(b.representative_point())), 'barrio')
        if d_tipo == 'puerto':
            inner = b.buffer(-10, join_style='mitre')
            for q in subdivide(inner, 9000, r):
                s = q.buffer(-7, join_style='mitre')
                if s.area > 400: edificios.append((cid, s))
            continue
        inner = b.buffer(-2, join_style='mitre')
        ma = 650 if d_tipo == 'centro' else (1300 if d_tipo == 'ensanche' else 1800)
        for q in subdivide(inner, ma, r):
            s = q.buffer(-1)
            if s.area > 60: edificios.append((cid, s))
    for l, c in croads:
        roads.append((l, c, cid))
    # etiquetas de calles
    for l, c in croads:
        if c in ('res', 'sec', 'pri') and l.length > 260:
            etiquetas.append((l, c, cid))
    ciudades.append({'id': cid, 'isla': isl, 'centro': [cx, cy], 'radio': R, 'shape': shape, 'old': old})
    borde = LineString(shape.exterior.coords).buffer(4)
    av_u = unary_union([l.buffer(14) for l, c in croads if c in ('pri', 'sec')])
    lim = unary_union([LineString(d['poly'].exterior.coords) for d in dlist if not d['poly'].is_empty]).difference(borde).difference(av_u)
    limites.extend([q for q in lines(lim) if q.length > 30])
    for k, d in enumerate(dlist):
        distritos.append({'id': f'{cid}-d{k}', 'ciudad': cid, 'tipo': d['tipo'], 'nombre': d['nombre'], 'poly': d['poly']})

# ---------- carreteras interurbanas ----------
def road(pts, cls):
    ln = LineString(catmull(pts, 12))
    for q in lines(ln.intersection(tierra.buffer(15))):
        roads.append((q, cls, None))
    return ln
for h in HW_PTS: road(h, 'hwy')
road([(3500, 5250), (3000, 3900), (3300, 2700), (4300, 2350), (5400, 2250), (6400, 2550), (7400, 2150), (8500, 2250), (9050, 3400)], 'sec')
road([(3500, 5250), (2500, 6300), (2900, 7400), (3800, 8100), (4800, 8050), (5400, 8050), (6150, 7650)], 'sec')
road([(6150, 7650), (7400, 7450), (8600, 7100), (9250, 6200), (9150, 4800), (9050, 3400)], 'sec')
road([(11950, 4250), (12300, 3000), (13200, 2300), (14400, 2150), (15000, 3000), (14600, 4600), (14000, 5600), (13650, 6250)], 'sec')
road([(13650, 6250), (12700, 6650), (12000, 5800), (11950, 4250)], 'sec')
cities_u = unary_union([c['shape'] for c in ciudades])
olds_u = unary_union([c['old'] for c in ciudades])
tmp = []
for l, c, cid in roads:
    if c != 'hwy' or not l.intersects(cities_u):
        tmp.append((l, c, cid)); continue
    for q in lines(l.difference(cities_u)): tmp.append((q, 'hwy', cid))
    for q in lines(l.intersection(cities_u).difference(olds_u)): tmp.append((q, 'pri', cid))
    for q in lines(l.intersection(olds_u)): tmp.append((q, 'sec', cid))
roads = tmp
# túneles: tramos de autovía por encima de 550 m
from scipy.ndimage import map_coordinates
def elev_at(x, y):
    return float(map_coordinates(elev, [[y/CELL-0.5], [x/CELL-0.5]], order=1)[0])
new_roads = []
for l, c, cid in roads:
    if c != 'hwy':
        new_roads.append((l, c, cid)); continue
    pts = list(l.coords)
    cur, cur_t = [pts[0]], elev_at(*pts[0]) > 430
    for p in pts[1:]:
        t = elev_at(*p) > 430
        cur.append(p)
        if t != cur_t:
            if len(cur) > 1: new_roads.append((LineString(cur), 'tunel' if cur_t else 'hwy', cid))
            cur, cur_t = [p], t
    if len(cur) > 1: new_roads.append((LineString(cur), 'tunel' if cur_t else 'hwy', cid))
roads = new_roads

# ---------- relieve, bosques ----------
urban = unary_union([c['shape'].buffer(150) for c in ciudades])
niveles = [150, 350, 600, 850, 1100]
relieve = []
for lv in niveles:
    g = field_polys(elev, lv, tierra).difference(agua_int)
    relieve.append((lv, g))
fn = fbm(SEED+7, ((8, 1.0), (20, 0.5), (45, 0.25)))
fz = fn + (np.clip(elev, 0, 900)/900)*0.9
bosque = field_polys(fz, 0.55, tierra).difference(urban).difference(agua_int)
bosque = unary_union([p for p in polys(bosque) if p.area > 60000]).buffer(-20).buffer(20)
# picos
picos = []
from scipy.ndimage import maximum_filter
mx = maximum_filter(elev, size=25)
ys, xs = np.where((elev == mx) & (elev > 700))
for y, x in zip(ys, xs):
    picos.append([int((x+0.5)*CELL), int((y+0.5)*CELL), int(round(elev[y, x]*1.12/10)*10)])
# playas: tramos de costa lejos de ciudades y de pendiente suave
playas = []
for isl in (isla_a, isla_b):
    ring = LineString(isl.exterior.coords)
    L = ring.length
    s = 0
    rr = random.Random(5)
    while s < L:
        seg_len = rr.uniform(300, 900)
        seg = LineString([ring.interpolate(t).coords[0] for t in np.linspace(s, min(s+seg_len, L), 12)])
        m = seg.interpolate(0.5, normalized=True)
        if rr.random() < 0.28 and elev_at(m.x, m.y) < 120 and not urban.buffer(300).intersects(seg):
            playas.append(seg.buffer(45).intersection(isl))
        s += seg_len + rr.uniform(400, 1500)

# ---------- nombres de calles ----------
NOM_CALLES = ['Calle del Hierro', 'Calle de los Tejedores', 'Calle del Alba', 'Calle de la Fragua', 'Calle Cobre', 'Calle del Reloj',
    'Calle de las Farolas', 'Calle del Vidrio', 'Calle Lumbre', 'Calle de la Niebla', 'Calle del Telar', 'Calle Mercaderes',
    'Calle de la Escarcha', 'Calle del Ancla', 'Calle de las Hiedras', 'Calle de los Faroleros', 'Calle Cantera', 'Calle del Muelle',
    'Calle de la Lluvia', 'Calle del Olmo', 'Calle Bóveda', 'Calle de los Relojeros', 'Calle Esparto', 'Calle del Carbón',
    'Calle de las Antenas', 'Calle Platería', 'Calle del Azufre', 'Calle de la Brújula', 'Calle Engranaje', 'Calle de los Cables',
    'Calle del Pozo', 'Calle Ventisca', 'Calle Salitre', 'Calle de la Ceniza', 'Calle Mirlo', 'Calle del Cedro', 'Calle de la Sal',
    'Calle del Faro', 'Calle Estaño', 'Calle de los Gremios', 'Calle del Molino', 'Calle de la Acequia', 'Calle Romero', 'Calle del Tranvía',
    'Calle Linterna', 'Calle de las Redes', 'Calle de la Marea', 'Calle Alambre', 'Calle de los Toneleros', 'Calle del Andén',
    'Calle Granate', 'Calle de la Polea', 'Calle Bruma', 'Calle del Puente', 'Calle de los Herreros', 'Calle Ámbar', 'Calle del Eco',
    'Calle de la Ladera', 'Calle Hortelanos', 'Calle del Tinte', 'Calle de las Velas', 'Calle Lonja', 'Calle del Barro', 'Calle Mimbre',
    'Calle de la Esquila', 'Calle del Aljibe', 'Calle Plomo', 'Calle de los Arcos', 'Calle de la Caldera', 'Calle del Torno']
NOM_AV = ['Avenida de la Concordia', 'Gran Vía', 'Avenida del Puerto', 'Avenida de los Clanes', 'Avenida del Norte', 'Avenida del Faro',
    'Avenida de la Estación', 'Avenida de las Torres', 'Avenida Galapa', 'Avenida de la Bahía', 'Avenida del Progreso', 'Avenida de Poniente',
    'Avenida de Levante', 'Avenida de los Astilleros', 'Avenida de la Industria', 'Avenida del Mirador', 'Avenida Real', 'Avenida del Parque']
NOM_SEC = ['Ronda del Centro', 'Paseo Marítimo', 'Paseo del Río', 'Ronda de las Murallas', 'Calle Mayor', 'Paseo de las Acacias',
    'Ronda Exterior', 'Paseo de los Tilos', 'Calle Ancha', 'Paseo de la Ribera', 'Ronda Nueva', 'Calle Real', 'Paseo del Muelle',
    'Calle de la Iglesia', 'Paseo de la Alameda', 'Calle del Comercio', 'Ronda Vieja', 'Paseo de los Pescadores']
rr = random.Random(9)
extra = [n.replace('Calle', 'Pasaje', 1) for n in NOM_CALLES[::3]] + [n.replace('Calle', 'Travesía', 1) for n in NOM_CALLES[1::4]]
pools = {'res': NOM_CALLES[:] + extra, 'sec': NOM_SEC[:], 'pri': NOM_AV[:]}
for p in pools.values(): rr.shuffle(p)
idx = {k: 0 for k in pools}
etq = []
for cid in [c['id'] for c in ciudades]:
    usados = set()
    cand = sorted([e for e in etiquetas if e[2] == cid], key=lambda e: (-{'pri': 3, 'sec': 2, 'res': 1}[e[1]], -e[0].length))
    for l, c, _ in cand:
        pool = pools[c] + (pools['res'] if c == 'sec' else [])
        nm = None
        for _ in range(len(pool)):
            q = pool[idx[c] % len(pool)]; idx[c] += 1
            if q not in usados: nm = q; break
        if nm is None: continue
        usados.add(nm)
        simp = l.simplify(15)
        etq.append({'n': nm, 'c': c, 'p': [round(v) for xy in simp.coords for v in xy]})

# ---------- export ----------
def ring_flat(coords):
    c = list(coords)[:-1]
    return [round(v) for xy in c for v in xy]
def enc_poly(p, tol=0):
    if tol: p = p.simplify(tol)
    if p.is_empty: return None
    return [ring_flat(p.exterior.coords)] + [ring_flat(i.coords) for i in p.interiors]
def enc_geom(g, tol=0, min_area=0):
    return [e for p in polys(g) if p.area >= min_area for e in [enc_poly(p, tol)] if e and len(e[0]) >= 6]
def enc_line(l, tol=1.5):
    l = l.simplify(tol)
    return [round(v) for xy in l.coords for v in xy]

out = {
    'version': 1, 'ancho': WW, 'alto': WH,
    'islas': [
        {'id': 'isla-a', 'nombre': 'Isla mayor', 'poly': enc_geom(isla_a), 'centro': [5600, 5000]},
        {'id': 'isla-b', 'nombre': 'Isla menor', 'poly': enc_geom(isla_b), 'centro': [13250, 4100]},
    ],
    'islotes': [e for i in islotes for e in enc_geom(i)],
    'relieve': [{'nivel': lv, 'polys': enc_geom(g, 10, 20000)} for lv, g in relieve],
    'bosques': enc_geom(bosque, 10, 30000),
    'agua': enc_geom(agua_int, 3),
    'playas': [e for p in playas for e in enc_geom(p, 3)],
    'picos': picos,
    'ciudades': [{'id': c['id'], 'isla': 'isla-' + c['isla'], 'nombre': f'Ciudad {i+1}', 'centro': c['centro'], 'radio': c['radio'],
                  'contorno': enc_geom(c['shape'].difference(agua_int), 4)} for i, c in enumerate(ciudades)],
    'distritos': [{'id': d['id'], 'ciudad': d['ciudad'], 'tipo': d['tipo'], 'nombre': d['nombre'],
                   'poly': enc_geom(d['poly'], 4, 2000),
                   'centro': [round(d['poly'].representative_point().x), round(d['poly'].representative_point().y)]} for d in distritos],
    'calles': {},
    'edificios': {},
    'parques': enc_geom(unary_union(parques), 2, 500),
    'limites': [enc_line(l, 3) for l in limites],
    'etiquetas': etq,
}
for l, c, cid in roads:
    out['calles'].setdefault(c, []).append(enc_line(l))
for cid, g in edificios:
    for p in polys(g):
        e = enc_poly(p, 0.8)
        if e and len(e[0]) >= 6:
            out['edificios'].setdefault(cid, []).append(e[0])
json.dump(out, open(sys.argv[1] if len(sys.argv) > 1 else 'datos/mapa-base.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print('calles', {k: len(v) for k, v in out['calles'].items()}, 'edificios', {k: len(v) for k, v in out['edificios'].items()},
      'distritos', len(out['distritos']), 'picos', len(picos), 'etiquetas', len(etq))
for d in out['distritos']: print(d['id'], d['tipo'], d['nombre'])

# ---------- relieve para la vista topográfica ----------
# datos/mapa-relieve.json: curvas de nivel cada 50 m y rejilla de altura (para la contaminación)
# datos/mapa-topo.png: tintas hipsométricas con sombreado, del tamaño del mundo a 12,5 m por píxel
import os, base64
from PIL import Image
destino = os.path.dirname(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'datos/mapa-base.json'))
ALT = elev * 1.12   # misma escala que las cotas de los picos
zmar = np.where(mask, np.clip(ALT, 0, None), -40.0)
curvas = []
fig = plt.figure()
niveles = list(range(50, 1450, 50))
cs = plt.contour(grid_x, grid_y, zmar, levels=niveles)
for lv, segs in zip(cs.levels, cs.allsegs):
    for seg in segs:
        if len(seg) < 4: continue
        ln = LineString(seg).simplify(6)
        if ln.length < 150: continue
        curvas.append({'z': int(lv), 'i': int(lv) % 250 == 0, 'p': [round(v) for xy in ln.coords for v in xy]})
plt.close(fig)
rejilla = np.clip(np.round(np.where(mask, ALT, 0) / 6), 0, 255).astype(np.uint8)
json.dump({'celda': CELL, 'gx': GX, 'gy': GY, 'escala': 6,
           'altura': base64.b64encode(rejilla.tobytes()).decode(), 'curvas': curvas},
          open(os.path.join(destino, 'mapa-relieve.json'), 'w'), separators=(',', ':'))
# imagen
F = 4
ez = ndzoom(np.where(mask, ALT, 0), F, order=3)
H_, W_ = ez.shape
px = CELL / F
gy_, gx_ = np.gradient(ez, px)
az, alt = math.radians(315), math.radians(45)
slope = np.arctan(np.hypot(gx_, gy_) * 1.6)
aspect = np.arctan2(-gx_, gy_)
shade = np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect)
shade = np.clip(shade, 0, 1)
stops = [(0, (183, 214, 165)), (170, (214, 226, 172)), (390, (232, 228, 176)), (670, (231, 206, 154)),
         (950, (210, 171, 128)), (1180, (186, 148, 116)), (1400, (226, 222, 218))]
zs = np.array([s[0] for s in stops], float)
cols = np.array([s[1] for s in stops], float)
rgb = np.stack([np.interp(np.clip(ez, 0, 1400), zs, cols[:, k]) for k in range(3)], -1)
luz = 0.62 + 0.55 * shade
rgb = np.clip(rgb * luz[..., None], 0, 255)
yy = (np.arange(H_) + 0.5) * px
xx = (np.arange(W_) + 0.5) * px
XX, YY = np.meshgrid(xx, yy)
tierra_m = contains_xy(tierra.buffer(2), XX, YY)
alpha = np.where(tierra_m, 255, 0)
img = np.dstack([rgb, alpha]).astype(np.uint8)
Image.fromarray(img, 'RGBA').save(os.path.join(destino, 'mapa-topo.png'), optimize=True)
print('relieve:', len(curvas), 'curvas;', 'imagen', W_, 'x', H_)

// Rutas por las calles del mapa base y viajes del grupo.
// - construirRed(base): grafo de calles de cada isla. Las calles no siempre comparten vértice en los
//   cruces, así que los extremos sueltos se enganchan a la calle más cercana (a menos de TOLERANCIA).
// - rutaPorCalles(red, a, b): camino más corto (A*) entre dos puntos del mundo, o null si no hay.
// - Un viaje guarda la ruta ya calculada (lista plana x,y,x,y…), cuándo empezó y cuánto dura;
//   cada pantalla calcula sola dónde va el grupo en cada momento: posicionViaje(viaje).

const TOLERANCIA = 22;
const CELDA = 200;
// Pequeña preferencia por las calles grandes, para que la ruta no vaya por todos los callejones.
const PESO = { alley: 1.35, res: 1.12, sec: 1, pri: 0.92, hwy: 0.85, tunel: 0.9 };

export function construirRed(base) {
  const xs = [], ys = [], ady = [];
  const indice = new Map();
  const nodo = (x, y) => {
    const k = `${Math.round(x * 2)},${Math.round(y * 2)}`;
    let i = indice.get(k);
    if (i === undefined) { i = xs.length; indice.set(k, i); xs.push(x); ys.push(y); ady.push([]); }
    return i;
  };
  const unir = (a, b, peso) => {
    if (a === b) return;
    const d = Math.hypot(xs[a] - xs[b], ys[a] - ys[b]) * peso;
    ady[a].push(b, d); ady[b].push(a, d);
  };
  const quitar = (a, b) => {
    for (const [p, q] of [[a, b], [b, a]]) {
      const l = ady[p];
      for (let i = 0; i < l.length; i += 2) if (l[i] === q) { l.splice(i, 2); break; }
    }
  };

  const segmentos = []; // { a, b, peso, vivo }
  for (const [clase, lista] of Object.entries(base.calles || {})) {
    const peso = PESO[clase] || 1;
    for (const linea of lista) {
      let previo = null;
      for (let i = 0; i + 1 < linea.length; i += 2) {
        const n = nodo(linea[i], linea[i + 1]);
        if (previo !== null && previo !== n) { unir(previo, n, peso); segmentos.push({ a: previo, b: n, peso, vivo: true }); }
        previo = n;
      }
    }
  }

  // Rejilla de segmentos para encontrar la calle más cercana a cada extremo suelto.
  const rejilla = new Map();
  const meter = (s) => {
    const x0 = Math.floor(Math.min(xs[s.a], xs[s.b]) / CELDA), x1 = Math.floor(Math.max(xs[s.a], xs[s.b]) / CELDA);
    const y0 = Math.floor(Math.min(ys[s.a], ys[s.b]) / CELDA), y1 = Math.floor(Math.max(ys[s.a], ys[s.b]) / CELDA);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const k = `${cx},${cy}`;
      if (!rejilla.has(k)) rejilla.set(k, []);
      rejilla.get(k).push(s);
    }
  };
  segmentos.forEach(meter);

  const sueltos = [];
  for (let i = 0; i < xs.length; i++) if (ady[i].length === 2) sueltos.push(i);
  for (const p of sueltos) {
    const px = xs[p], py = ys[p];
    const cand = rejilla.get(`${Math.floor(px / CELDA)},${Math.floor(py / CELDA)}`) || [];
    let mejor = null;
    for (const s of cand) {
      if (!s.vivo || s.a === p || s.b === p) continue;
      const ax = xs[s.a], ay = ys[s.a], dx = xs[s.b] - ax, dy = ys[s.b] - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      const qx = ax + t * dx, qy = ay + t * dy;
      const d = Math.hypot(px - qx, py - qy);
      if (d <= TOLERANCIA && (!mejor || d < mejor.d)) mejor = { s, t, qx, qy, d };
    }
    if (!mejor) continue;
    const { s } = mejor;
    if (mejor.t < 0.02) { unir(p, s.a, s.peso); continue; }
    if (mejor.t > 0.98) { unir(p, s.b, s.peso); continue; }
    // Parte la calle en el punto más cercano y engancha el extremo suelto.
    const q = nodo(mejor.qx, mejor.qy);
    s.vivo = false;
    quitar(s.a, s.b);
    unir(s.a, q, s.peso); unir(q, s.b, s.peso); unir(p, q, s.peso);
    const s1 = { a: s.a, b: q, peso: s.peso, vivo: true }, s2 = { a: q, b: s.b, peso: s.peso, vivo: true };
    meter(s1); meter(s2);
  }

  // Trozos sueltos (calles que no llegan a ninguna parte): no sirven para empezar ni acabar.
  const grupo = new Int32Array(xs.length).fill(-1);
  const tam = [];
  for (let i = 0; i < xs.length; i++) {
    if (grupo[i] >= 0 || !ady[i].length) continue;
    const g = tam.length, pila = [i];
    grupo[i] = g; tam.push(0);
    while (pila.length) {
      const u = pila.pop(); tam[g]++;
      for (let k = 0; k < ady[u].length; k += 2) { const v = ady[u][k]; if (grupo[v] < 0) { grupo[v] = g; pila.push(v); } }
    }
  }

  // Rejilla de nodos para empezar y acabar en la calle más cercana a un clic.
  const nodos = new Map();
  for (let i = 0; i < xs.length; i++) {
    if (!ady[i].length || tam[grupo[i]] < 40) continue;
    const k = `${Math.floor(xs[i] / CELDA)},${Math.floor(ys[i] / CELDA)}`;
    if (!nodos.has(k)) nodos.set(k, []);
    nodos.get(k).push(i);
  }
  return { xs, ys, ady, nodos };
}

function nodoCercano(red, x, y) {
  const cx = Math.floor(x / CELDA), cy = Math.floor(y / CELDA);
  let mejor = -1, dMejor = Infinity;
  for (let r = 0; r < 12; r++) {
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      for (const n of red.nodos.get(`${cx + i},${cy + j}`) || []) {
        const d = Math.hypot(red.xs[n] - x, red.ys[n] - y);
        if (d < dMejor) { dMejor = d; mejor = n; }
      }
    }
    // Lo encontrado ya no puede mejorar con anillos más lejanos.
    if (mejor >= 0 && dMejor < r * CELDA) break;
  }
  return mejor;
}

// Montículo binario mínimo para A*.
class Monticulo {
  constructor() { this.v = []; this.p = []; }
  get size() { return this.v.length; }
  push(v, p) {
    const { v: V, p: P } = this;
    V.push(v); P.push(p);
    let i = V.length - 1;
    while (i > 0) {
      const m = (i - 1) >> 1;
      if (P[m] <= P[i]) break;
      [V[m], V[i]] = [V[i], V[m]]; [P[m], P[i]] = [P[i], P[m]];
      i = m;
    }
  }
  pop() {
    const { v: V, p: P } = this;
    const top = V[0];
    const lv = V.pop(), lp = P.pop();
    if (V.length) {
      V[0] = lv; P[0] = lp;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < V.length && P[l] < P[m]) m = l;
        if (r < V.length && P[r] < P[m]) m = r;
        if (m === i) break;
        [V[m], V[i]] = [V[i], V[m]]; [P[m], P[i]] = [P[i], P[m]];
        i = m;
      }
    }
    return top;
  }
}

// Devuelve [[x,y]…] desde a hasta b por las calles, o null si están en islas distintas.
export function rutaPorCalles(red, a, b) {
  const ini = nodoCercano(red, a[0], a[1]);
  const fin = nodoCercano(red, b[0], b[1]);
  if (ini < 0 || fin < 0) return null;
  const { xs, ys, ady } = red;
  const n = xs.length;
  const g = new Float64Array(n).fill(Infinity);
  const de = new Int32Array(n).fill(-1);
  const cerrado = new Uint8Array(n);
  const h = (i) => Math.hypot(xs[i] - xs[fin], ys[i] - ys[fin]) * 0.85;
  const abiertos = new Monticulo();
  g[ini] = 0;
  abiertos.push(ini, h(ini));
  while (abiertos.size) {
    const u = abiertos.pop();
    if (cerrado[u]) continue;
    if (u === fin) break;
    cerrado[u] = 1;
    const l = ady[u];
    for (let k = 0; k < l.length; k += 2) {
      const v = l[k], ng = g[u] + l[k + 1];
      if (ng < g[v]) { g[v] = ng; de[v] = u; abiertos.push(v, ng + h(v)); }
    }
  }
  if (ini !== fin && de[fin] < 0) return null;
  const camino = [];
  for (let i = fin; i >= 0; i = i === ini ? -1 : de[i]) camino.push([xs[i], ys[i]]);
  camino.reverse();
  return [[a[0], a[1]], ...camino, [b[0], b[1]]];
}

// Tramo siguiendo una línea dibujada (metro, ferri…): de su vértice más cercano a «a» al más cercano a «b».
export function rutaPorLinea(linea, a, b) {
  const vs = (linea?.vertices || []).map((v) => [v.x, v.y]);
  if (vs.length < 2) return null;
  const cerca = ([x, y]) => vs.reduce((m, v, i) => (Math.hypot(v[0] - x, v[1] - y) < Math.hypot(vs[m][0] - x, vs[m][1] - y) ? i : m), 0);
  const i = cerca(a), j = cerca(b);
  const tramo = i <= j ? vs.slice(i, j + 1) : vs.slice(j, i + 1).reverse();
  return [[a[0], a[1]], ...tramo, [b[0], b[1]]];
}

export function largo(pts) {
  let t = 0;
  for (let i = 1; i < pts.length; i++) t += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return t;
}

// Une tramos en una lista plana sin repetir los puntos de unión.
export function aplanar(tramos) {
  const plano = [];
  for (const t of tramos) {
    t.forEach(([x, y], i) => {
      if (i === 0 && plano.length && plano[plano.length - 2] === Math.round(x) && plano[plano.length - 1] === Math.round(y)) return;
      plano.push(Math.round(x), Math.round(y));
    });
  }
  return plano;
}

// Momento del viaje: { f: 0…1, x, y, pausado, terminado, restanteMs }.
export function posicionViaje(viaje, ahora = Date.now()) {
  if (!viaje?.ruta?.length) return null;
  const ms = viaje.inicio?.toMillis?.() ?? Number(viaje.inicio);
  const inicio = Number.isFinite(ms) ? ms : ahora;
  const duracion = Math.max(1, Number(viaje.duracion) || 1);
  const transcurrido = viaje.pausa != null ? Number(viaje.pausa) : (ahora - inicio) + (Number(viaje.desplazamiento) || 0);
  const f = Math.max(0, Math.min(1, transcurrido / duracion));
  const r = viaje.ruta;
  let total = 0;
  for (let i = 2; i < r.length; i += 2) total += Math.hypot(r[i] - r[i - 2], r[i + 1] - r[i - 1]);
  let objetivo = total * f, x = r[0], y = r[1];
  for (let i = 2; i < r.length; i += 2) {
    const d = Math.hypot(r[i] - r[i - 2], r[i + 1] - r[i - 1]);
    if (objetivo <= d) {
      const t = d ? objetivo / d : 0;
      x = r[i - 2] + (r[i] - r[i - 2]) * t; y = r[i - 1] + (r[i + 1] - r[i - 1]) * t;
      break;
    }
    objetivo -= d;
    x = r[i]; y = r[i + 1];
  }
  return { f, x, y, pausado: viaje.pausa != null, terminado: f >= 1, restanteMs: Math.max(0, duracion - transcurrido) };
}

// Pone el viaje en un VisorMapa: la ruta (si se ve) y el punto del grupo donde va ahora.
// Devuelve la posición, o null si no hay viaje en curso.
export function aplicarViaje(visor, puntos, viaje, { verRuta = true } = {}) {
  const pos = posicionViaje(viaje);
  if (!pos || pos.terminado) { visor.recorrido = null; visor.puntos = puntos; return null; }
  visor.recorrido = { ruta: viaje.ruta, f: pos.f, ver: verRuta, pos: [pos.x, pos.y] };
  const hay = puntos.some((p) => p.cat === "grupo");
  visor.puntos = hay
    ? puntos.map((p) => (p.cat === "grupo" ? { ...p, x: pos.x, y: pos.y } : p))
    : [...puntos, { id: "_grupo", cat: "grupo", nombre: "El grupo", x: pos.x, y: pos.y }];
  return pos;
}

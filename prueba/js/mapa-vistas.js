// Vistas del mapa: topográfica (curvas de nivel y relieve sombreado) y contaminación del aire.
// La contaminación se calcula en el navegador a partir del mapa base y de los puntos del DJ,
// así que cambia si añades industria o mueves el puerto, y según el viento que elijas.

export const VIENTOS = {
  calma: { nombre: "Sin viento", dir: null },
  tramontana: { nombre: "Tramontana (del norte)", dir: [0, 1] },
  gregal: { nombre: "Gregal (del noreste)", dir: [-0.707, 0.707] },
  levante: { nombre: "Levante (del este)", dir: [-1, 0] },
  siroco: { nombre: "Siroco (del sureste)", dir: [-0.707, -0.707] },
  mediodia: { nombre: "Mediodía (del sur)", dir: [0, -1] },
  lebeche: { nombre: "Lebeche (del suroeste)", dir: [0.707, -0.707] },
  poniente: { nombre: "Poniente (del oeste)", dir: [1, 0] },
  mistral: { nombre: "Mistral (del noroeste)", dir: [0.707, 0.707] }
};

export const NIVELES_AIRE = [
  { nombre: "Buena", color: [76, 175, 80] },
  { nombre: "Moderada", color: [253, 216, 53] },
  { nombre: "Mala", color: [251, 140, 0] },
  { nombre: "Muy mala", color: [229, 57, 53] },
  { nombre: "Peligrosa", color: [142, 36, 170] }
];

// ---------- topográfica ----------
export async function cargarTopo(version) {
  const [datos, img] = await Promise.all([
    fetch(`datos/mapa-relieve.json?v=${version}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = `datos/mapa-topo.png?v=${version}`; })
  ]);
  const normal = new Path2D(), maestra = new Path2D();
  const curvas = datos.curvas.map((c) => {
    const p = c.i ? maestra : normal;
    p.moveTo(c.p[0], c.p[1]);
    for (let k = 2; k < c.p.length; k += 2) p.lineTo(c.p[k], c.p[k + 1]);
    let largo = 0, caja = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < c.p.length; k += 2) {
      if (k) largo += Math.hypot(c.p[k] - c.p[k - 2], c.p[k + 1] - c.p[k - 1]);
      caja = [Math.min(caja[0], c.p[k]), Math.min(caja[1], c.p[k + 1]), Math.max(caja[2], c.p[k]), Math.max(caja[3], c.p[k + 1])];
    }
    return { ...c, largo, caja };
  });
  const bytes = Uint8Array.from(atob(datos.altura), (ch) => ch.charCodeAt(0));
  const altura = { celda: datos.celda, gx: datos.gx, gy: datos.gy, escala: datos.escala, v: bytes };
  return { img, normal, maestra, curvas, altura };
}

export function alturaEn(alt, x, y) {
  if (!alt) return 0;
  const i = Math.floor(x / alt.celda), j = Math.floor(y / alt.celda);
  if (i < 0 || j < 0 || i >= alt.gx || j >= alt.gy) return 0;
  return alt.v[j * alt.gx + i] * alt.escala;
}

// ---------- contaminación ----------
const CELDA = 100;
const EMISION_CALLE = { hwy: 3, pri: 1.3, sec: 0.55, res: 0.16, alley: 0.06, tunel: 0 };
const EMISION_PUNTO = { industria: 40, puerto: 8, estacion: 2.5, mercado: 0.6, hospital: 0.8, taller: 0.8 };

let fuentesBase = null;
function prepararFuentesBase(base, GX, GY) {
  const f = new Float32Array(GX * GY);
  const sumar = (x, y, v) => {
    const i = Math.floor(x / CELDA), j = Math.floor(y / CELDA);
    if (i >= 0 && j >= 0 && i < GX && j < GY) f[j * GX + i] += v;
  };
  for (const [cl, lista] of Object.entries(base.calles || {})) {
    const e = EMISION_CALLE[cl] ?? 0.1;
    if (!e) continue;
    for (const l of lista) {
      for (let k = 2; k < l.length; k += 2) {
        const x0 = l[k - 2], y0 = l[k - 1], x1 = l[k], y1 = l[k + 1];
        const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(d / 40));
        for (let t = 0; t < n; t++) sumar(x0 + (x1 - x0) * (t + 0.5) / n, y0 + (y1 - y0) * (t + 0.5) / n, e * (d / n) / 100);
      }
    }
  }
  // calefacción y vida diaria: proporcional a la superficie construida
  for (const lista of Object.values(base.edificios || {})) {
    for (const r of lista) {
      let a = 0, sx = 0, sy = 0;
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { a += r[j] * r[i + 1] - r[i] * r[j + 1]; sx += r[i]; sy += r[i + 1]; }
      sumar(sx / (r.length / 2), sy / (r.length / 2), Math.abs(a) / 2 * 0.00035);
    }
  }
  // barcos en los distritos de puerto
  for (const d of base.distritos || []) {
    if (d.tipo !== "puerto") continue;
    const [x, y] = d.centro;
    for (let dx = -300; dx <= 300; dx += 100) for (let dy = -300; dy <= 300; dy += 100) sumar(x + dx, y + dy, 0.5);
  }
  return f;
}

function nucleo(dir) {
  const R = 9, out = [];
  let suma = 0;
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
    let w;
    if (!dir) w = Math.exp(-(i * i + j * j) / (2 * 2.4 * 2.4));
    else {
      const a = i * dir[0] + j * dir[1];       // a favor del viento
      const c = -i * dir[1] + j * dir[0];      // de lado
      const sc = 1.1 + 0.32 * Math.max(0, a);
      w = Math.exp(-(c * c) / (2 * sc * sc)) * (a >= 0 ? Math.exp(-a / 4.5) : Math.exp(-(a * a) / (2 * 0.9 * 0.9)));
    }
    if (w > 0.002) { out.push([i, j, w]); suma += w; }
  }
  return out.map(([i, j, w]) => [i, j, w / suma]);
}

function desenfocar(src, GX, GY, sigma) {
  const R = Math.ceil(sigma * 2.5), k = [];
  let t = 0;
  for (let d = -R; d <= R; d++) { const w = Math.exp(-(d * d) / (2 * sigma * sigma)); k.push(w); t += w; }
  for (let d = 0; d < k.length; d++) k[d] /= t;
  const tmp = new Float32Array(GX * GY), out = new Float32Array(GX * GY);
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    let v = 0;
    for (let d = -R; d <= R; d++) { const x = i + d; if (x >= 0 && x < GX) v += src[j * GX + x] * k[d + R]; }
    tmp[j * GX + i] = v;
  }
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    let v = 0;
    for (let d = -R; d <= R; d++) { const y = j + d; if (y >= 0 && y < GY) v += tmp[y * GX + i] * k[d + R]; }
    out[j * GX + i] = v;
  }
  return out;
}

// Calibrado para que el centro de la capital salga «muy mala», los pueblos «moderada» y el campo «buena».
const FONDO = 0.2, REF = 3.37;

// Devuelve { canvas, valores, gx, gy, celda } con la capa ya coloreada.
export function calcularAire(base, puntos, viento, altura) {
  const GX = Math.ceil(base.ancho / CELDA), GY = Math.ceil(base.alto / CELDA);
  if (!fuentesBase) fuentesBase = prepararFuentesBase(base, GX, GY);
  const f = fuentesBase.slice();
  for (const p of puntos || []) {
    const e = EMISION_PUNTO[p.cat];
    if (!e) continue;
    const i = Math.floor(p.x / CELDA), j = Math.floor(p.y / CELDA);
    if (i >= 0 && j >= 0 && i < GX && j < GY) f[j * GX + i] += e;
  }
  const K = nucleo(VIENTOS[viento]?.dir || null);
  const c = new Float32Array(GX * GY);
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const v = f[j * GX + i];
    if (v <= 0) continue;
    for (const [di, dj, w] of K) {
      const x = i + di, y = j + dj;
      if (x >= 0 && y >= 0 && x < GX && y < GY) c[y * GX + x] += v * w;
    }
  }
  // fondo regional: las ciudades grandes acumulan más
  const ancho = desenfocar(f, GX, GY, 14);
  const dir = VIENTOS[viento]?.dir;
  const sx = dir ? Math.round(dir[0] * 8) : 0, sy = dir ? Math.round(dir[1] * 8) : 0;
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const x = i - sx, y = j - sy;
    const w = x >= 0 && y >= 0 && x < GX && y < GY ? ancho[y * GX + x] : 0;
    c[j * GX + i] = c[j * GX + i] * (FONDO + w);
  }
  // en altura el aire se renueva más
  if (altura) for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const z = alturaEn(altura, (i + 0.5) * CELDA, (j + 0.5) * CELDA);
    c[j * GX + i] *= Math.max(0.25, 1 - z / 1300);
  }
  // escala fija: así un mismo valor significa lo mismo con cualquier viento
  const cv = document.createElement("canvas");
  cv.width = GX; cv.height = GY;
  const ctx = cv.getContext("2d");
  const im = ctx.createImageData(GX, GY);
  const valores = new Float32Array(GX * GY);
  for (let k = 0; k < GX * GY; k++) {
    const n = Math.min(4.6, (c[k] / REF) * 4);   // 0..~4.6
    valores[k] = n;
    if (n < 0.3) continue;
    const a = Math.floor(Math.min(n, 4)), t = Math.min(1, n - a);
    const c0 = NIVELES_AIRE[Math.min(a, 4)].color, c1 = NIVELES_AIRE[Math.min(a + 1, 4)].color;
    im.data[k * 4] = c0[0] + (c1[0] - c0[0]) * t;
    im.data[k * 4 + 1] = c0[1] + (c1[1] - c0[1]) * t;
    im.data[k * 4 + 2] = c0[2] + (c1[2] - c0[2]) * t;
    im.data[k * 4 + 3] = Math.min(165, 25 + n * 33);
  }
  ctx.putImageData(im, 0, 0);
  return { canvas: cv, valores, crudo: c, gx: GX, gy: GY, celda: CELDA };
}

export function nivelAireEn(aire, x, y) {
  if (!aire) return null;
  const i = Math.floor(x / aire.celda), j = Math.floor(y / aire.celda);
  if (i < 0 || j < 0 || i >= aire.gx || j >= aire.gy) return null;
  const n = aire.valores[j * aire.gx + i];
  return NIVELES_AIRE[Math.min(4, Math.floor(n))];
}

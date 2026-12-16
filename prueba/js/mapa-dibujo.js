// Dibujo del mapa (estilo Google Maps) sobre un <canvas>, con arrastre y zoom.
// No sabe nada de Firebase: recibe el mapa base (datos/mapa-base.json) y las capas del DJ.
// Coordenadas del mundo en metros; vista = { x, y, s } con s = píxeles por metro.

export const COLORES = {
  mar: "#a3d5f7", tierra: "#eef1e7", islote: "#eef1e7", bosque: "#cde5c1", agua: "#a3d5f7",
  playa: "#f5ebc7", ciudad: "#e9eaee", edificio: "#dfe1e6", edificioBorde: "#cfd2d8", parque: "#c3e5c2",
  relieve: ["#e7ecdd", "#dfe6d3", "#d6dec9", "#ccd4be", "#c2cab4"],
  distrito: "#8a8f98", texto: "#5f6368", textoFuerte: "#202124"
};

const ANCHO_M = { alley: 7, res: 10, sec: 14, pri: 18, hwy: 24, tunel: 24 };
const MIN_PX = { alley: 0.6, res: 0.8, sec: 1, pri: 1.4, hwy: 2.6, tunel: 2.2 };
const DESDE = { alley: 0.4, res: 0.17, sec: 0.09, pri: 0.05, hwy: 0, tunel: 0 };
const BORDE = { alley: "#d8dbe0", res: "#d3d6db", sec: "#cdd1d6", pri: "#efc75e", hwy: "#e0a33a", tunel: "#e9c98b" };
const RELLENO = { alley: "#ffffff", res: "#ffffff", sec: "#ffffff", pri: "#fde59a", hwy: "#f8c45a", tunel: "#fbe7b8" };

// Paletas de dibujo: la normal (estilo Google Maps) y la nocturna (oscura, la de la Mesa).
const DIA = {
  ...COLORES, borde: BORDE, relleno: RELLENO,
  costa: "#c9e3f5", halo: "#fff", limites: "rgba(120,124,134,0.55)", resalte: "#1a73e8",
  isla: "#7a7f78", distritoTexto: "#757a82", picoTexto: "#6b5d4a",
  etiquetaCalle: "#6b6f75", etiquetaCallePri: "#4d5156",
  casing: "rgba(255,255,255,0.9)", paradaBorde: "#3c4043", textoParada: "#202124",
  escalaFondo: "rgba(255,255,255,0.85)", escalaTinta: "#3c4043"
};
const NOCHE = {
  mar: "#06080c", tierra: "#10141c", islote: "#10141c", bosque: "#121b19", agua: "#0a121d",
  playa: "#191b1f", ciudad: "#131823", edificio: "#1a202b", edificioBorde: "#232b38", parque: "#13201d",
  relieve: ["#11151d", "#12161f", "#141821", "#161a23", "#181c26"],
  distrito: "#5f6a7c", texto: "#8a94a6", textoFuerte: "#dfe4ec",
  borde: { alley: "#0c0f15", res: "#0c0f15", sec: "#0b0e14", pri: "#0a0d12", hwy: "#090b10", tunel: "#0b0e14" },
  relleno: { alley: "#1a202a", res: "#1e2531", sec: "#242c3a", pri: "#2b3546", hwy: "#36425a", tunel: "#2a3140" },
  costa: "#1d2633", halo: "#0b0e14", limites: "rgba(120,140,170,0.35)", resalte: "#3cc9b0",
  isla: "#55606f", distritoTexto: "#6f7a8c", picoTexto: "#7d8696",
  etiquetaCalle: "#8792a5", etiquetaCallePri: "#aab4c4",
  casing: "rgba(8,10,14,0.9)", paradaBorde: "#0b0e14", textoParada: "#dfe4ec",
  escalaFondo: "rgba(16,20,28,0.85)", escalaTinta: "#aab4c4"
};

// Iconos de 24×24 (se dibujan en blanco dentro de un círculo de color).
export const ICONOS = {
  hospital: "M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z",
  iglesia: "M11 3h2v3h3v2h-3v3l5 3v7h-5v-4h-2v4H6v-7l5-3V8H8V6h3z",
  policia: "M12 2l8 3v6c0 5-3.5 9.5-8 11-4.5-1.5-8-6-8-11V5z",
  oficial: "M12 3l9 4v2H3V7zM5 10h2v7H5zm4 0h2v7H9zm4 0h2v7h-2zm4 0h2v7h-2zM3 18h18v3H3z",
  escuela: "M12 4l11 5-11 5L1 9zm-6 7.5l6 2.7 6-2.7V16c0 1.5-3 3-6 3s-6-1.5-6-3z",
  museo: "M12 3l9 4v2H3V7zM5 10h2v7H5zm6 0h2v7h-2zm6 0h2v7h-2zM3 18h18v3H3z",
  tren: "M7 3h10a2 2 0 012 2v10a2 2 0 01-2 2l2 3h-2l-2-3h-6l-2 3H5l2-3a2 2 0 01-2-2V5a2 2 0 012-2zm0 3v5h10V6zm1 7a1.3 1.3 0 100 2.6A1.3 1.3 0 008 13zm8 0a1.3 1.3 0 100 2.6A1.3 1.3 0 0016 13z",
  ancla: "M12 2a2.6 2.6 0 011 5v2h3v2h-3v8.8c2.5-.4 4.4-2.2 4.9-4.8H16l3-4 3 4h-2.1c-.6 4-4 7-7.9 7s-7.3-3-7.9-7H2l3-4 3 4H6.1c.5 2.6 2.4 4.4 4.9 4.8V11H8V9h3V7a2.6 2.6 0 011-5z",
  fabrica: "M2 21V10l6 3V10l6 3V4h3l1 9h4v8z",
  estrella: "M12 2l3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8 5.7 21.4l1.5-7.1L1.8 9.4 9 8.6z",
  bandera: "M5 3h2v18H5zm3 1h11l-3 4 3 4H8z",
  entrada: "M13 3h8v18h-8v-2h6V5h-6zM3 11h8v2H3zM10 7l5 5-5 5z",
  comida: "M7 2h1.5v6H10V2h1.5v6a2.5 2.5 0 01-2 2.4V22h-2V10.4A2.5 2.5 0 015.5 8V2H7zM16 2c2 0 3 2 3 5v6h-2v9h-2V2z",
  taza: "M4 6h13v5a6 6 0 01-6 6H10a6 6 0 01-6-6zm13 1h1.5a2.5 2.5 0 010 5H17v-2h1.5a.5.5 0 000-1H17zM4 19h14v2H4z",
  bolsa: "M6 8h12l1 13H5zM9 8a3 3 0 016 0h-2a1 1 0 00-2 0z",
  rayo: "M13 2L4 14h7l-1 8 9-12h-7z",
  cama: "M3 6h2v7h6V8h7a3 3 0 013 3v8h-2v-3H5v3H3zm5 1.5a2 2 0 110 4 2 2 0 010-4z",
  musica: "M9 4l11-2v13.5a3 3 0 11-2-2.8V6.3L11 7.6v9.9a3 3 0 11-2-2.8z",
  herramienta: "M21 6.5l-3.5 3.5-3-3L18 3.5a5 5 0 00-6.5 6.1L3 18.1 5.9 21l8.5-8.5A5 5 0 0021 6.5z",
  punto: "M12 6a6 6 0 110 12 6 6 0 010-12z"
};
const ICONO_PATH = {};
function iconoPath(nombre) {
  if (!ICONO_PATH[nombre]) ICONO_PATH[nombre] = new Path2D(ICONOS[nombre] || ICONOS.punto);
  return ICONO_PATH[nombre];
}

// ---------- utilidades geométricas ----------
function pathAnillos(path, anillos) {
  for (const r of anillos) {
    if (!r || r.length < 6) continue;
    path.moveTo(r[0], r[1]);
    for (let i = 2; i < r.length; i += 2) path.lineTo(r[i], r[i + 1]);
    path.closePath();
  }
}
function pathPolys(lista) {
  const p = new Path2D();
  for (const poly of lista || []) pathAnillos(p, poly);
  return p;
}
function pathLineas(lista) {
  const p = new Path2D();
  for (const l of lista || []) {
    p.moveTo(l[0], l[1]);
    for (let i = 2; i < l.length; i += 2) p.lineTo(l[i], l[i + 1]);
  }
  return p;
}
function cajaDe(flat, caja = [Infinity, Infinity, -Infinity, -Infinity]) {
  for (let i = 0; i < flat.length; i += 2) {
    if (flat[i] < caja[0]) caja[0] = flat[i];
    if (flat[i + 1] < caja[1]) caja[1] = flat[i + 1];
    if (flat[i] > caja[2]) caja[2] = flat[i];
    if (flat[i + 1] > caja[3]) caja[3] = flat[i + 1];
  }
  return caja;
}
export function dentroAnillo(x, y, r) {
  let dentro = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}
export function dentroPoly(x, y, poly) {
  let n = 0;
  for (const r of poly) if (dentroAnillo(x, y, r)) n++;
  return n % 2 === 1;
}
// Curva suave (Catmull-Rom) que pasa por los vértices.
export function curva(pts, n = 8) {
  if (pts.length < 3) return pts.slice();
  const P = [pts[0], ...pts, pts[pts.length - 1]];
  const out = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
      ]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

export class VisorMapa {
  constructor(canvas, base) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.base = base;
    this.vista = { x: 0, y: 0, s: 0.08 };
    this.capas = { relieve: true, distritos: true, calles: true, importantes: true, negocios: true, transporte: true, ocultos: true };
    this.nombres = { islas: {}, ciudades: {}, distritos: {} };
    this.puntos = [];
    this.lineas = [];
    this.categorias = {};
    this.seleccion = null;          // { tipo: 'punto'|'linea'|'distrito'|'ciudad', id }
    this.resaltado = null;          // id de distrito resaltado
    this.trazo = null;              // línea que se está dibujando: { color, vertices }
    this.recorrido = null;          // viaje del grupo: { ruta: [x,y,…], f: 0…1, ver: bool, marcas: [[x,y]…], pos: [x,y] }
    this.cursor = null;             // posición del ratón en el mundo
    this.modo = "normal";           // 'normal' | 'topo' | 'aire' | 'noche'
    this.topo = null;               // datos de mapa-vistas.js: cargarTopo()
    this.aire = null;               // datos de mapa-vistas.js: calcularAire()
    this.pendiente = false;
    this.preparar();
    this.redimensionar();
    new ResizeObserver(() => this.redimensionar()).observe(canvas.parentElement);
  }

  preparar() {
    const b = this.base;
    this.p = {
      islas: pathPolys(b.islas.flatMap((i) => i.poly).concat(b.islotes || [])),
      relieve: (b.relieve || []).map((r) => pathPolys(r.polys)),
      bosques: pathPolys(b.bosques),
      agua: pathPolys(b.agua),
      playas: pathPolys(b.playas),
      parques: pathPolys(b.parques),
      ciudades: pathPolys(b.ciudades.flatMap((c) => c.contorno)),
      calles: {}
    };
    for (const [cl, lista] of Object.entries(b.calles || {})) this.p.calles[cl] = pathLineas(lista);
    this.edificios = Object.entries(b.edificios || {}).map(([ciudad, lista]) => {
      const caja = [Infinity, Infinity, -Infinity, -Infinity];
      for (const r of lista) cajaDe(r, caja);
      return { ciudad, caja, path: pathPolys(lista.map((r) => [r])), lista };
    });
    this.distritos = b.distritos.map((d) => {
      const caja = [Infinity, Infinity, -Infinity, -Infinity];
      for (const poly of d.poly) cajaDe(poly[0], caja);
      return { ...d, caja, path: pathPolys(d.poly) };
    });
    this.etiquetas = (b.etiquetas || []).map((e) => {
      const caja = cajaDe(e.p);
      let largo = 0;
      for (let i = 2; i < e.p.length; i += 2) largo += Math.hypot(e.p[i] - e.p[i - 2], e.p[i + 1] - e.p[i - 1]);
      return { ...e, caja, largo };
    });
    this.p.limites = pathLineas(b.limites || []);
  }

  redimensionar() {
    const caja = this.canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.w = Math.max(1, caja.width); this.h = Math.max(1, caja.height);
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    this.canvas.style.width = `${this.w}px`; this.canvas.style.height = `${this.h}px`;
    this.dpr = dpr;
    if (!this.ajustado && this.w > 50) { this.ajustado = true; this.verTodo(); }
    this.dibujar(true);
  }

  // ---------- vista ----------
  aPantalla(x, y) { return [(x - this.vista.x) * this.vista.s, (y - this.vista.y) * this.vista.s]; }
  aMundo(px, py) { return [px / this.vista.s + this.vista.x, py / this.vista.s + this.vista.y]; }
  limitar() {
    const v = this.vista;
    v.s = Math.max(Math.min(this.w / this.base.ancho, this.h / this.base.alto) * 0.6, Math.min(6, v.s));
    const mx = this.base.ancho, my = this.base.alto;
    v.x = Math.max(-this.w / v.s * 0.6, Math.min(mx - this.w / v.s * 0.4, v.x));
    v.y = Math.max(-this.h / v.s * 0.6, Math.min(my - this.h / v.s * 0.4, v.y));
  }
  zoomEn(px, py, factor) {
    const [wx, wy] = this.aMundo(px, py);
    this.vista.s *= factor;
    this.limitar();
    this.vista.x = wx - px / this.vista.s;
    this.vista.y = wy - py / this.vista.s;
    this.limitar();
    this.dibujar();
  }
  encuadrar(x0, y0, x1, y1, margen = 40) {
    const s = Math.min((this.w - margen * 2) / Math.max(1, x1 - x0), (this.h - margen * 2) / Math.max(1, y1 - y0));
    this.vista.s = s;
    this.vista.x = (x0 + x1) / 2 - this.w / 2 / s;
    this.vista.y = (y0 + y1) / 2 - this.h / 2 / s;
    this.limitar();
    this.dibujar();
  }
  verTodo() { this.encuadrar(300, 1200, this.base.ancho - 300, this.base.alto - 800, 20); }
  irA(x, y, s) {
    if (s) this.vista.s = s;
    this.vista.x = x - this.w / 2 / this.vista.s;
    this.vista.y = y - this.h / 2 / this.vista.s;
    this.limitar();
    this.dibujar();
  }

  dibujar(inmediato) {
    if (inmediato) { this.pendiente = false; this._dibujar(); return; }
    if (this.pendiente) return;
    this.pendiente = true;
    requestAnimationFrame(() => { this.pendiente = false; this._dibujar(); });
  }

  // ---------- dibujo ----------
  get pal() { return this.modo === "noche" ? NOCHE : DIA; }
  _dibujar() {
    const { ctx, vista: v, dpr } = this;
    const P = this.pal;
    const s = v.s;
    const px = (n) => n / s;               // n píxeles en unidades del mundo
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = P.mar;
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.setTransform(dpr * s, 0, 0, dpr * s, -v.x * s * dpr, -v.y * s * dpr);
    const vis = [v.x, v.y, v.x + this.w / s, v.y + this.h / s];
    const corta = (c) => c[2] < vis[0] || c[0] > vis[2] || c[3] < vis[1] || c[1] > vis[3];

    ctx.fillStyle = P.tierra; ctx.fill(this.p.islas);
    ctx.strokeStyle = P.costa; ctx.lineWidth = px(1.2); ctx.stroke(this.p.islas);
    const topo = this.modo === "topo" && this.topo;
    if (topo) {
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.drawImage(this.topo.img, 0, 0, this.base.ancho, this.base.alto);
    } else if (this.capas.relieve) {
      this.p.relieve.forEach((r, i) => { ctx.fillStyle = P.relieve[i] || P.relieve.at(-1); ctx.fill(r, "evenodd"); });
    }
    ctx.globalAlpha = topo ? 0.3 : 1;
    ctx.fillStyle = P.bosque; ctx.fill(this.p.bosques, "evenodd");
    ctx.globalAlpha = 1;
    ctx.fillStyle = P.playa; ctx.fill(this.p.playas);
    ctx.globalAlpha = topo ? 0.6 : 1;
    ctx.fillStyle = P.ciudad; ctx.fill(this.p.ciudades, "evenodd");
    ctx.fillStyle = P.parque; ctx.fill(this.p.parques, "evenodd");
    ctx.globalAlpha = 1;
    if (topo) {
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(128,88,52,0.5)"; ctx.lineWidth = px(0.8); ctx.stroke(this.topo.normal);
      ctx.strokeStyle = "rgba(112,74,40,0.85)"; ctx.lineWidth = px(1.5); ctx.stroke(this.topo.maestra);
    }
    ctx.fillStyle = P.agua; ctx.fill(this.p.agua, "evenodd");

    // distrito resaltado
    const resaltado = this.distritos.find((d) => d.id === this.resaltado);
    if (resaltado && this.capas.distritos) {
      ctx.fillStyle = "rgba(26,115,232,0.10)"; ctx.fill(resaltado.path, "evenodd");
    }
    // edificios
    if (s >= 0.13) {
      ctx.globalAlpha = topo ? 0.55 : 1;
      ctx.fillStyle = P.edificio;
      ctx.strokeStyle = P.edificioBorde; ctx.lineWidth = px(0.8);
      for (const e of this.edificios) {
        if (corta(e.caja)) continue;
        ctx.fill(e.path);
        if (s >= 1.1) ctx.stroke(e.path);
      }
      ctx.globalAlpha = 1;
    }
    // calles: primero bordes, luego rellenos
    const orden = ["alley", "res", "sec", "pri", "tunel", "hwy"];
    const ancho = (cl) => Math.max(MIN_PX[cl], ANCHO_M[cl] * s * (cl === "hwy" || cl === "tunel" ? 1 : 0.95));
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const cl of orden) {
      if (!this.p.calles[cl] || s < DESDE[cl]) continue;
      if (cl === "tunel") ctx.setLineDash([px(6), px(4)]);
      ctx.strokeStyle = P.borde[cl]; ctx.lineWidth = px(ancho(cl) + (s > 0.2 ? 2 : 1));
      ctx.stroke(this.p.calles[cl]);
      ctx.setLineDash([]);
    }
    for (const cl of orden) {
      if (!this.p.calles[cl] || s < DESDE[cl]) continue;
      ctx.strokeStyle = P.relleno[cl]; ctx.lineWidth = px(ancho(cl));
      ctx.stroke(this.p.calles[cl]);
    }
    // límites de distrito
    if (this.capas.distritos && s >= 0.06) {
      ctx.strokeStyle = P.limites; ctx.lineWidth = px(1.3);
      ctx.setLineDash([px(5), px(4)]);
      ctx.stroke(this.p.limites);
      ctx.setLineDash([]);
      if (resaltado) { ctx.strokeStyle = P.resalte; ctx.lineWidth = px(2.5); ctx.stroke(resaltado.path); }
    }

    // contaminación por encima del mapa y por debajo de lo que pone el DJ
    if (this.modo === "aire" && this.aire) {
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      ctx.fillRect(vis[0], vis[1], vis[2] - vis[0], vis[3] - vis[1]);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.drawImage(this.aire.canvas, 0, 0, this.aire.gx * this.aire.celda, this.aire.gy * this.aire.celda);
    }

    // ---- capas del DJ y etiquetas en coordenadas de pantalla ----
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ocupado = [];
    const ciudades = this.reservarCiudades(s);
    if (this.capas.transporte) this.dibujarLineas();
    if (this.trazo) this.dibujarTrazo();
    if (this.recorrido) this.dibujarRecorrido();
    this.etiquetasFijas(s, corta);
    if (topo) this.etiquetasCurvas(s, corta);
    this.dibujarPuntos(s);
    this.etiquetasCalles(s, corta);
    for (const c of ciudades) this.texto(c.t, c.x, c.y, { ...c.op, forzar: true, reservado: true });
    this.dibujarEscala();
  }

  libre(x0, y0, x1, y1) {
    if (x1 < 0 || y1 < 0 || x0 > this.w || y0 > this.h) return false;
    for (const o of this.ocupado) if (x0 < o[2] && x1 > o[0] && y0 < o[3] && y1 > o[1]) return false;
    return true;
  }
  reservarCiudades(s) {
    if (s >= 0.4) return [];
    const { ctx } = this;
    return this.base.ciudades.map((c) => {
      const [x, y] = this.aPantalla(c.centro[0], c.centro[1]);
      const op = { tam: s < 0.1 ? 15 : 17, peso: 700, color: this.pal.textoFuerte };
      const t = this.nombreCiudad(c);
      ctx.font = `700 ${op.tam}px Roboto, Inter, Arial, sans-serif`;
      const w = ctx.measureText(t).width;
      this.ocupado.push([x - w / 2 - 3, y + 5 - op.tam * 0.85, x + w / 2 + 3, y + 5 + op.tam * 0.3]);
      return { t, x, y: y + 5, op };
    });
  }
  texto(t, x, y, { tam = 12, peso = 400, color = this.pal.texto, alin = "center", espacio = 0, halo = this.pal.halo, forzar = false, cursiva = false, reservado = false } = {}) {
    const { ctx } = this;
    ctx.font = `${cursiva ? "italic " : ""}${peso} ${tam}px Roboto, Inter, Arial, sans-serif`;
    if ("letterSpacing" in ctx) ctx.letterSpacing = `${espacio}px`;
    const w = ctx.measureText(t).width;
    const x0 = alin === "center" ? x - w / 2 : alin === "left" ? x : x - w;
    const caja = [x0 - 2, y - tam * 0.85, x0 + w + 2, y + tam * 0.3];
    if (!forzar && !this.libre(...caja)) return false;
    if (!reservado) this.ocupado.push(caja);
    ctx.textAlign = alin; ctx.textBaseline = "alphabetic";
    if (halo) { ctx.strokeStyle = halo; ctx.lineWidth = 3.5; ctx.lineJoin = "round"; ctx.strokeText(t, x, y); }
    ctx.fillStyle = color; ctx.fillText(t, x, y);
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    return true;
  }

  nombreCiudad(c) { return this.nombres.ciudades?.[c.id] || c.nombre; }
  nombreDistrito(d) { return this.nombres.distritos?.[d.id] || d.nombre; }
  nombreIsla(i) { return this.nombres.islas?.[i.id] || i.nombre; }

  etiquetasFijas(s, corta) {
    const b = this.base;
    // islas
    if (s < 0.09) {
      for (const i of b.islas) {
        const [x, y] = this.aPantalla(i.centro[0], i.centro[1]);
        this.texto(this.nombreIsla(i).toUpperCase(), x, y, { tam: 14, peso: 500, color: this.pal.isla, espacio: 4 });
      }
    }
    // distritos
    if (this.capas.distritos && s >= 0.09 && s < 1.6) {
      for (const d of this.distritos) {
        if (corta(d.caja)) continue;
        const [x, y] = this.aPantalla(d.centro[0], d.centro[1]);
        const sel = d.id === this.resaltado;
        this.texto(this.nombreDistrito(d).toUpperCase(), x, y, { tam: s < 0.2 ? 10.5 : 12, peso: 500, color: sel ? this.pal.resalte : this.pal.distritoTexto, espacio: 1.6, forzar: sel });
      }
    }
    // picos
    if (this.capas.relieve || this.modo === "topo") {
      for (const [x0, y0, alt] of b.picos || []) {
        const [x, y] = this.aPantalla(x0, y0);
        if (x < -20 || y < -20 || x > this.w + 20 || y > this.h + 20) continue;
        const { ctx } = this;
        ctx.fillStyle = "#7d6e5a";
        ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 5.5, y + 3); ctx.lineTo(x - 5.5, y + 3); ctx.closePath(); ctx.fill();
        this.ocupado.push([x - 6, y - 7, x + 6, y + 4]);
        this.texto(`${alt.toLocaleString("es-ES")} m`, x, y + 16, { tam: 11, color: this.pal.picoTexto });
      }
    }
  }

  etiquetasCalles(s, corta) {
    if (!this.capas.calles || s < 0.45) return;
    const { ctx } = this;
    for (const e of this.etiquetas) {
      if (e.c === "res" && s < 0.8) continue;
      if (e.c === "sec" && s < 0.6) continue;
      if (corta(e.caja)) continue;
      if (e.largo * s < 120) continue;
      const tam = e.c === "pri" ? 12.5 : 11.5;
      ctx.font = `${e.c === "pri" ? 500 : 400} ${tam}px Roboto, Inter, Arial, sans-serif`;
      const tw = ctx.measureText(e.n).width;
      if (e.largo * s < tw + 30) continue;
      // punto medio y orientación del tramo central
      const mitad = e.largo / 2, medio = tw / 2 / s + 6 / s;
      const p0 = this.puntoEn(e.p, mitad - medio), p1 = this.puntoEn(e.p, mitad + medio), pm = this.puntoEn(e.p, mitad);
      const recta = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / (2 * medio);
      if (recta < 0.96) continue;
      let ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
      if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
      const [x, y] = this.aPantalla(pm[0], pm[1]);
      const ca = Math.abs(Math.cos(ang)), sa = Math.abs(Math.sin(ang));
      const hw = (tw / 2) * ca + 6 * sa + 2, hh = (tw / 2) * sa + 6 * ca + 2;
      if (!this.libre(x - hw, y - hh, x + hw, y + hh)) continue;
      this.ocupado.push([x - hw, y - hh, x + hw, y + hh]);
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.strokeStyle = this.pal.halo; ctx.lineWidth = 3; ctx.strokeText(e.n, 0, 0);
      ctx.fillStyle = e.c === "pri" ? this.pal.etiquetaCallePri : this.pal.etiquetaCalle; ctx.fillText(e.n, 0, 0);
      ctx.restore();
    }
  }
  etiquetasCurvas(s, corta) {
    const { ctx } = this;
    ctx.font = "500 11px Roboto, Inter, Arial, sans-serif";
    for (const c of this.topo.curvas) {
      if (!c.i && s < 0.25) continue;
      if (corta(c.caja) || c.largo * s < 220) continue;
      const t = `${c.z}`;
      const tw = ctx.measureText(t).width;
      const veces = Math.min(4, Math.floor((c.largo * s) / 700) + 1);
      for (let k = 0; k < veces; k++) {
        const mitad = c.largo * (k + 0.5) / veces, medio = (tw / 2 + 4) / s;
        const p0 = this.puntoEn(c.p, mitad - medio), p1 = this.puntoEn(c.p, mitad + medio), pm = this.puntoEn(c.p, mitad);
        if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / (2 * medio) < 0.9) continue;
        let ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
        if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
        const [x, y] = this.aPantalla(pm[0], pm[1]);
        const hw = tw / 2 + 4, hh = 8;
        if (!this.libre(x - hw, y - hh, x + hw, y + hh)) continue;
        this.ocupado.push([x - hw, y - hh, x + hw, y + hh]);
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.strokeStyle = "rgba(245,238,220,0.95)"; ctx.lineWidth = 3.5; ctx.strokeText(t, 0, 0);
        ctx.fillStyle = "#6e4a2a"; ctx.fillText(t, 0, 0);
        ctx.restore();
      }
    }
  }
  puntoEn(flat, d) {
    let acc = 0;
    for (let i = 2; i < flat.length; i += 2) {
      const l = Math.hypot(flat[i] - flat[i - 2], flat[i + 1] - flat[i - 1]);
      if (acc + l >= d) {
        const t = (d - acc) / (l || 1);
        return [flat[i - 2] + (flat[i] - flat[i - 2]) * t, flat[i - 1] + (flat[i + 1] - flat[i - 1]) * t];
      }
      acc += l;
    }
    return [flat[flat.length - 2], flat[flat.length - 1]];
  }

  // ---------- transporte ----------
  estiloLinea(l, sel) {
    const t = l.tipo || "metro";
    const ruta = t === "carretera" || t === "camino";
    return {
      ancho: (t === "autobus" || t === "tranvia" ? 3.2 : t === "camino" ? 2.6 : t === "carretera" ? 4 : 4.5) + (sel ? 1.5 : 0),
      guiones: t === "ferry" ? [9, 6] : t === "camino" ? [7, 5] : null,
      tren: t === "tren",
      ruta
    };
  }
  pantallaCurva(vertices) {
    return curva(vertices.map((p) => [p.x, p.y]), 10).map(([x, y]) => this.aPantalla(x, y));
  }
  dibujarLineas() {
    const { ctx } = this;
    const s = this.vista.s;
    for (const l of this.lineas) {
      if ((l.vertices || []).length < 1) continue;
      if (l.oculto && !this.capas.ocultos) continue;
      const sel = this.seleccion?.tipo === "linea" && this.seleccion.id === l.id;
      const st = this.estiloLinea(l, sel);
      ctx.globalAlpha = l.oculto && !sel ? 0.75 : 1;
      const pts = this.pantallaCurva(l.vertices);
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      const trazar = () => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
      ctx.setLineDash([]);
      ctx.strokeStyle = sel ? "rgba(26,115,232,0.35)" : this.pal.casing;
      ctx.lineWidth = st.ancho + (sel ? 7 : 3.5); trazar();
      ctx.strokeStyle = l.color || "#e53935"; ctx.lineWidth = st.ancho;
      if (st.guiones) ctx.setLineDash(st.guiones);
      trazar();
      ctx.setLineDash([]);
      if (st.tren) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.6; ctx.setLineDash([6, 6]); trazar(); ctx.setLineDash([]); }
      ctx.globalAlpha = 1;
      // Los caminos ocultos llevan un halo morado punteado, como los puntos ocultos.
      if (l.oculto) { ctx.strokeStyle = "rgba(161,66,244,0.55)"; ctx.lineWidth = st.ancho + 8; ctx.setLineDash([2, 7]); trazar(); ctx.setLineDash([]); }
      // paradas
      l.vertices.forEach((p, i) => {
        const [x, y] = this.aPantalla(p.x, p.y);
        if (p.parada === false) {
          if (sel) { ctx.fillStyle = "#1a73e8"; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill(); }
          return;
        }
        if (s < 0.035 && !sel) return;
        ctx.fillStyle = "#fff"; ctx.strokeStyle = sel ? "#1a73e8" : this.pal.paradaBorde; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 7); ctx.fill(); ctx.stroke();
        this.ocupado.push([x - 6, y - 6, x + 6, y + 6]);
      });
    }
    // nombres de paradas (una sola vez si varias líneas comparten parada)
    const hechos = [];
    for (const l of this.lineas) {
      const sel = this.seleccion?.tipo === "linea" && this.seleccion.id === l.id;
      if (s < 0.22 && !sel) continue;
      if (l.oculto && !this.capas.ocultos) continue;
      for (const p of l.vertices || []) {
        if (p.parada === false || !p.nombre) continue;
        const [x, y] = this.aPantalla(p.x, p.y);
        if (hechos.some((h) => h.n === p.nombre && Math.hypot(h.x - x, h.y - y) < 40)) continue;
        hechos.push({ n: p.nombre, x, y });
        for (const [dx, dy, al] of [[10, 4, "left"], [-10, 4, "right"], [0, -11, "center"], [0, 19, "center"]]) {
          if (this.texto(p.nombre, x + dx, y + dy, { tam: 12, peso: 500, color: this.pal.textoParada, alin: al })) break;
        }
      }
    }
  }
  dibujarTrazo() {
    const { ctx } = this;
    const t = this.trazo;
    const vs = t.vertices.slice();
    if (this.cursor && t.activo) vs.push({ x: this.cursor[0], y: this.cursor[1] });
    if (!vs.length) return;
    const pts = this.pantallaCurva(vs);
    ctx.strokeStyle = t.color || "#1a73e8"; ctx.lineWidth = 4; ctx.globalAlpha = 0.75;
    ctx.setLineDash([2, 6]); ctx.lineCap = "round";
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }

  // Ruta del viaje: lo recorrido en tenue, lo que falta en guiones, y un halo donde va el grupo.
  dibujarRecorrido() {
    const { ctx } = this;
    const r = this.recorrido;
    const ruta = r.ruta || [];
    const color = "#3cc9b0";
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (r.ver && ruta.length >= 4) {
      const pts = [];
      for (let i = 0; i < ruta.length; i += 2) pts.push(this.aPantalla(ruta[i], ruta[i + 1]));
      // Punto de corte entre lo hecho y lo que falta.
      let total = 0;
      const tramos = [];
      for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); tramos.push(d); total += d; }
      let falta = total * (r.f || 0);
      const hecho = [pts[0]], resto = [];
      let i = 1;
      for (; i < pts.length; i++) {
        if (falta <= tramos[i - 1]) {
          const t = tramos[i - 1] ? falta / tramos[i - 1] : 0;
          const corte = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
          hecho.push(corte); resto.push(corte);
          break;
        }
        falta -= tramos[i - 1];
        hecho.push(pts[i]);
      }
      for (; i < pts.length; i++) resto.push(pts[i]);
      const trazar = (lista) => { ctx.beginPath(); lista.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
      ctx.strokeStyle = "rgba(6,17,15,0.55)"; ctx.lineWidth = 7; trazar(pts);
      ctx.strokeStyle = color; ctx.globalAlpha = 0.35; ctx.lineWidth = 4; trazar(hecho);
      ctx.globalAlpha = 0.95; ctx.setLineDash([8, 7]); trazar(resto); ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    (r.marcas || []).forEach(([x, y], k) => {
      const [px, py] = this.aPantalla(x, y);
      ctx.fillStyle = "#0b0e14"; ctx.strokeStyle = color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px, py, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = color; ctx.font = "700 11px Roboto, Inter, Arial, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(String(k + 1), px, py + 0.5);
    });
    if (r.pos) {
      const [px, py] = this.aPantalla(r.pos[0], r.pos[1]);
      const pulso = 0.5 + 0.5 * Math.sin(Date.now() / 260);
      ctx.fillStyle = `rgba(60,201,176,${0.14 + 0.16 * pulso})`;
      ctx.beginPath(); ctx.arc(px, py, 18 + 6 * pulso, 0, Math.PI * 2); ctx.fill();
    }
  }

  // ---------- puntos ----------
  puntoVisible(p) {
    const cat = this.categorias[p.cat] || {};
    if (p.oculto && !this.capas.ocultos) return false;
    if (cat.grupo === "negocio" ? !this.capas.negocios : !this.capas.importantes) return false;
    const s = this.vista.s;
    return cat.grupo === "negocio" ? s >= 0.14 : s >= 0.045;
  }
  dibujarPuntos(s) {
    const { ctx } = this;
    const selId = this.seleccion?.tipo === "punto" ? this.seleccion.id : null;
    const vis = this.puntos.filter((p) => this.puntoVisible(p) || p.id === selId);
    // importantes encima
    vis.sort((a, b) => ((this.categorias[a.cat]?.grupo === "negocio") - (this.categorias[b.cat]?.grupo === "negocio")) || (a.id === selId) - (b.id === selId));
    const conEtiqueta = [];
    for (const p of vis) {
      const cat = this.categorias[p.cat] || { color: "#5f6368", icono: "punto" };
      const [x, y] = this.aPantalla(p.x, p.y);
      if (x < -20 || y < -20 || x > this.w + 20 || y > this.h + 20) continue;
      const r = p.id === selId ? 12.5 : 10.5;
      if (p.id === selId) { ctx.fillStyle = "rgba(26,115,232,0.25)"; ctx.beginPath(); ctx.arc(x, y, r + 7, 0, 7); ctx.fill(); }
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, r + 1.6, 0, 7); ctx.fill();
      ctx.fillStyle = cat.color; ctx.globalAlpha = p.oculto ? 0.55 : 1;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.save(); ctx.translate(x - r * 0.68, y - r * 0.68); ctx.scale(r * 0.0567, r * 0.0567);
      ctx.fillStyle = "#fff"; ctx.fill(iconoPath(cat.icono)); ctx.restore();
      ctx.globalAlpha = 1;
      if (p.oculto) { ctx.strokeStyle = "#a142f4"; ctx.lineWidth = 1.5; ctx.setLineDash([3, 2]); ctx.beginPath(); ctx.arc(x, y, r + 3.5, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
      this.ocupado.push([x - r - 2, y - r - 2, x + r + 2, y + r + 2]);
      conEtiqueta.push([p, x, y, cat, r]);
    }
    for (const [p, x, y, cat, r] of conEtiqueta) {
      const umbral = cat.grupo === "negocio" ? 0.4 : 0.16;
      if (s < umbral && p.id !== selId) continue;
      const op = { tam: 12.5, peso: 600, color: cat.texto || cat.color, forzar: p.id === selId };
      for (const [dx, dy, al] of [[r + 5, 4.5, "left"], [-r - 5, 4.5, "right"], [0, r + 15, "center"], [0, -r - 6, "center"]]) {
        if (this.texto(p.nombre || cat.nombre, x + dx, y + dy, { ...op, alin: al })) break;
        op.forzar = false;
      }
    }
  }

  dibujarEscala() {
    const { ctx } = this;
    const s = this.vista.s;
    const objetivo = 110 / s;
    const pasos = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
    const m = pasos.find((p) => p >= objetivo * 0.6) || 10000;
    const w = m * s;
    const x = this.w - w - 20, y = this.h - 18;
    ctx.fillStyle = this.pal.escalaFondo; ctx.fillRect(x - 52, y - 16, w + 62, 24);
    ctx.strokeStyle = this.pal.escalaTinta; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y - 6); ctx.stroke();
    ctx.font = "12px Roboto, Inter, Arial, sans-serif"; ctx.fillStyle = this.pal.escalaTinta; ctx.textAlign = "right";
    ctx.fillText(m >= 1000 ? `${m / 1000} km` : `${m} m`, x - 6, y);
  }

  // ---------- búsqueda bajo el ratón ----------
  puntoBajo(px, py) {
    for (let i = this.puntos.length - 1; i >= 0; i--) {
      const p = this.puntos[i];
      const selId = this.seleccion?.tipo === "punto" ? this.seleccion.id : null;
      if (!this.puntoVisible(p) && p.id !== selId) continue;
      const [x, y] = this.aPantalla(p.x, p.y);
      if (Math.hypot(px - x, py - y) < 14) return p;
    }
    return null;
  }
  verticeBajo(linea, px, py) {
    if (!linea) return -1;
    for (let i = linea.vertices.length - 1; i >= 0; i--) {
      const [x, y] = this.aPantalla(linea.vertices[i].x, linea.vertices[i].y);
      if (Math.hypot(px - x, py - y) < 10) return i;
    }
    return -1;
  }
  lineaBajo(px, py) {
    if (!this.capas.transporte) return null;
    for (const l of this.lineas) {
      if (l.oculto && !this.capas.ocultos) continue;
      const pts = this.pantallaCurva(l.vertices || []);
      for (let i = 1; i < pts.length; i++) {
        if (distSeg(px, py, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) < 7) return l;
      }
      if (pts.length === 1 && Math.hypot(px - pts[0][0], py - pts[0][1]) < 8) return l;
    }
    return null;
  }
  distritoEn(x, y) {
    for (const d of this.distritos) {
      if (x < d.caja[0] || x > d.caja[2] || y < d.caja[1] || y > d.caja[3]) continue;
      if (d.poly.some((poly) => dentroPoly(x, y, poly))) return d;
    }
    return null;
  }
  ciudadEn(x, y) {
    for (const c of this.base.ciudades) if (c.contorno.some((poly) => dentroPoly(x, y, poly))) return c;
    return null;
  }

  // Imagen PNG de la vista actual.
  imagen() {
    return new Promise((res) => this.canvas.toBlob(res, "image/png"));
  }
}

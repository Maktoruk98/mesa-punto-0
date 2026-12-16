// Tablero de dados en 3D para las tiradas de la mesa (d4, d6, d8, d10, d12 y d20).
// El resultado se decide antes de animar: la animación solo lo enseña, igual en todas las pantallas.
// Mismo estilo que el ejemplo de Desplazamiento: vista cenital, caída con vueltas y botes.
const URL_THREE = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
const sinMovimiento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

let promesaThree = null;
function cargarThree() {
  promesaThree ||= import(URL_THREE);
  return promesaThree;
}

/* ---------- Sonido de dados (sintetizado, sin archivos) ---------- */
let contextoAudio = null;
export function sonidoActivo() {
  try { return localStorage.getItem("punto0-sonido") !== "no"; } catch (e) { return true; }
}
export function activarSonido(si) {
  try { localStorage.setItem("punto0-sonido", si ? "si" : "no"); } catch (e) { /* nada */ }
}
function golpeDado(fuerza = 1) {
  if (!sonidoActivo()) return;
  try {
    contextoAudio ||= new (window.AudioContext || window.webkitAudioContext)();
    const ctx = contextoAudio;
    const dur = 0.07;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const datos = buffer.getChannelData(0);
    for (let i = 0; i < datos.length; i++) datos[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / datos.length, 4);
    const fuente = ctx.createBufferSource();
    fuente.buffer = buffer;
    const filtro = ctx.createBiquadFilter();
    filtro.type = "bandpass";
    filtro.frequency.value = 1800 + Math.random() * 1400;
    filtro.Q.value = 1.4;
    const ganancia = ctx.createGain();
    ganancia.gain.value = 0.22 * fuerza;
    fuente.connect(filtro).connect(ganancia).connect(ctx.destination);
    fuente.start();
  } catch (e) { /* sin audio */ }
}

/* ---------- Geometría ---------- */

// Trapezoedro pentagonal (d10), con sus caras de cometa planas.
function geometriaD10(THREE) {
  const e = 0.105;
  const anillo = Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5;
    return new THREE.Vector3(Math.cos(a), i % 2 ? -e : e, Math.sin(a));
  });
  // Altura de los vértices para que cada cometa sea plana.
  const [v0, v1, v2] = anillo;
  const n = new THREE.Vector3().subVectors(v1, v0).cross(new THREE.Vector3().subVectors(v2, v0));
  const h = v0.y + (n.x * v0.x + n.z * v0.z) / n.y;
  const arriba = new THREE.Vector3(0, Math.abs(h), 0);
  const abajo = new THREE.Vector3(0, -Math.abs(h), 0);
  const tris = [];
  const v = (i) => anillo[(i + 10) % 10];
  for (let k = 0; k < 5; k++) {
    const a = 2 * k;
    tris.push([arriba, v(a), v(a + 1)], [arriba, v(a + 1), v(a + 2)]);
    tris.push([abajo, v(a + 1), v(a + 2)], [abajo, v(a + 2), v(a + 3)]);
  }
  const puntos = [];
  for (let [p, q, r] of tris) {
    const centro = new THREE.Vector3().add(p).add(q).add(r);
    const normal = new THREE.Vector3().subVectors(q, p).cross(new THREE.Vector3().subVectors(r, p));
    if (normal.dot(centro) < 0) [q, r] = [r, q];
    puntos.push(p, q, r);
  }
  return new THREE.BufferGeometry().setFromPoints(puntos);
}

function geometria(THREE, caras) {
  switch (caras) {
    case 4: return new THREE.TetrahedronGeometry(1.15);
    case 6: return new THREE.BoxGeometry(1.35, 1.35, 1.35);
    case 8: return new THREE.OctahedronGeometry(1);
    case 10: return geometriaD10(THREE);
    case 12: return new THREE.DodecahedronGeometry(1.05);
    default: return new THREE.IcosahedronGeometry(1.1);
  }
}

// Agrupa los triángulos por normal para obtener las caras reales del dado.
function carasDe(THREE, geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.getAttribute("position");
  const grupos = [];
  for (let i = 0; i < pos.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(pos, i);
    const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1);
    const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2);
    const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    // Triángulos de la misma cara: misma normal (con margen para los redondeos).
    let grupo = grupos.find((x) => x.normal.dot(normal) > 0.999);
    if (!grupo) { grupo = { normal, vertices: [] }; grupos.push(grupo); }
    for (const v of [a, b, c]) if (!grupo.vertices.some((w) => w.distanceTo(v) < 1e-4)) grupo.vertices.push(v);
  }
  return { geo: g, caras: grupos };
}

function texturaNumero(THREE, n, colorTexto) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = colorTexto;
  const texto = String(n);
  g.font = `700 ${texto.length > 1 ? 64 : 78}px 'JetBrains Mono', ui-monospace, monospace`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(texto, 64, 68);
  if (n === 6 || n === 9) g.fillRect(44, 108, 40, 7); // para no confundir 6 con 9
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

const CACHE_TEXTURAS = new Map();

function crearDado(THREE, caras, color, colorTexto) {
  const grupo = new THREE.Group();
  const { geo, caras: lista } = carasDe(THREE, geometria(THREE, caras));
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.08, flatShading: true });
  grupo.add(new THREE.Mesh(geo, material));
  grupo.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 10), new THREE.LineBasicMaterial({ color: 0x0D1015, transparent: true, opacity: 0.55 })));
  const ref = new THREE.Vector3(0, 1, 0);
  const caraDe = {};
  lista.forEach((cara, i) => {
    const n = i + 1;
    const centro = cara.vertices.reduce((s, v) => s.add(v), new THREE.Vector3()).divideScalar(cara.vertices.length);
    let arriba;
    if (caras === 10) {
      // En el d10 el número mira hacia la punta de la cometa.
      const lejano = cara.vertices.reduce((m, v) => (v.distanceTo(centro) > m.distanceTo(centro) ? v : m));
      arriba = new THREE.Vector3().subVectors(lejano, centro).projectOnPlane(cara.normal).normalize();
    } else {
      const eje = Math.abs(cara.normal.dot(ref)) > 0.95 ? new THREE.Vector3(0, 0, -1) : ref;
      arriba = eje.clone().projectOnPlane(cara.normal).normalize();
    }
    const derecha = new THREE.Vector3().crossVectors(arriba, cara.normal);
    const radio = Math.min(...cara.vertices.map((v) => v.distanceTo(centro)));
    const tam = Math.max(0.32, Math.min(0.62, radio * (caras === 10 ? 1.0 : caras === 4 ? 1.1 : 1.05)));
    const claveTex = `${n}|${colorTexto}`;
    if (!CACHE_TEXTURAS.has(claveTex)) CACHE_TEXTURAS.set(claveTex, texturaNumero(THREE, n, colorTexto));
    const etiqueta = new THREE.Mesh(
      new THREE.PlaneGeometry(tam, tam),
      new THREE.MeshBasicMaterial({ map: CACHE_TEXTURAS.get(claveTex), transparent: true, depthWrite: false })
    );
    etiqueta.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(derecha, arriba, cara.normal));
    etiqueta.position.copy(centro).addScaledVector(cara.normal, 0.012);
    grupo.add(etiqueta);
    caraDe[n] = { normal: cara.normal, arriba };
  });
  const dado = { grupo, caras, material };
  // Orientación en la que la cara n queda mirando a la cámara con el número derecho.
  dado.orientacion = (n) => {
    const c = caraDe[n] || caraDe[1];
    const origen = new THREE.Matrix4().makeBasis(c.normal, c.arriba, new THREE.Vector3().crossVectors(c.normal, c.arriba));
    const destino = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0));
    return new THREE.Quaternion().setFromRotationMatrix(destino.multiply(origen.transpose()));
  };
  return dado;
}

/* ---------- Tablero ---------- */

export async function crearTablero(contenedor, { ancho = 560, alto = 320 } = {}) {
  const THREE = await cargarThree();
  const prueba = document.createElement("canvas");
  if (!(prueba.getContext("webgl2") || prueba.getContext("webgl"))) throw new Error("sin WebGL");

  contenedor.classList.add("tablero-dados");
  contenedor.style.width = `${ancho}px`;
  contenedor.style.height = `${alto}px`;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(ancho, alto);
  contenedor.prepend(renderer.domElement);
  const escena = new THREE.Scene();
  // Cámara lejana y estrecha: casi cenital, para que los dados de los lados no se vean torcidos.
  const camara = new THREE.PerspectiveCamera(22, ancho / alto, 0.1, 80);
  camara.position.set(0, 14, 1.4);
  camara.up.set(0, 0, -1);
  camara.lookAt(0, 0, 0.15);
  escena.add(new THREE.AmbientLight(0xffffff, 0.9));
  const luz = new THREE.DirectionalLight(0xffffff, 1.2);
  luz.position.set(1.5, 7, 3);
  escena.add(luz);
  const dibujar = () => renderer.render(escena, camara);

  let dados = [];
  let rapido = false;

  function animar(duracion, paso) {
    if (sinMovimiento() || rapido) { paso(1); dibujar(); return Promise.resolve(); }
    return new Promise((resolver) => {
      const inicio = performance.now();
      const marco = (ahora) => {
        const t = rapido ? 1 : Math.min(1, (ahora - inicio) / duracion);
        paso(t);
        dibujar();
        if (t < 1) requestAnimationFrame(marco); else resolver();
      };
      requestAnimationFrame(marco);
    });
  }

  function limpiar() {
    for (const d of dados) escena.remove(d.grupo);
    dados = [];
    contenedor.querySelectorAll(".dado-marca").forEach((m) => m.remove());
    dibujar();
  }

  // Coloca los dados en una o dos filas según cuántos haya.
  function posiciones(n) {
    const escala = n <= 2 ? 1.2 : n <= 4 ? 1 : n <= 6 ? 0.82 : 0.68;
    const porFila = n <= 6 ? n : Math.ceil(n / 2);
    const sep = 2.35 * escala;
    return Array.from({ length: n }, (_, i) => {
      const fila = Math.floor(i / porFila);
      const enFila = Math.min(porFila, n - fila * porFila);
      const col = i - fila * porFila;
      const filas = Math.ceil(n / porFila);
      return { pos: [(col - (enFila - 1) / 2) * sep, 0, (fila - (filas - 1) / 2) * sep * 0.95], escala };
    });
  }

  function marca(dado, html, color) {
    // marcaEn: [x, z] opcional, para poner la etiqueta en otro sitio (por ejemplo, entre dos dados).
    const [mx, mz] = dado.datos.marcaEn || [dado.grupo.position.x, dado.grupo.position.z];
    const p = new THREE.Vector3(mx, 0, mz + 1.05 * dado.grupo.scale.x).project(camara);
    const el = document.createElement("span");
    el.className = "dado-marca";
    el.innerHTML = html;
    if (color) el.style.color = color;
    el.style.left = `${(p.x + 1) / 2 * ancho}px`;
    el.style.top = `${(1 - p.y) / 2 * alto}px`;
    contenedor.append(el);
  }

  // lista: [{ caras, valor, color, texto (color del número), marca, colorMarca, pos, escala, marcaEn }]
  // pos y escala son opcionales: si no van, los dados se colocan solos en filas.
  async function tirar(lista) {
    rapido = false;
    limpiar();
    const sitios = posiciones(lista.length);
    dados = lista.map((d, i) => {
      const dado = crearDado(THREE, d.caras, d.color, d.texto || "#0D1015");
      dado.datos = d;
      dado.grupo.visible = false;
      escena.add(dado.grupo);
      return dado;
    });
    await Promise.all(dados.map((dado, i) => {
      const { pos, escala } = dado.datos.pos ? { pos: dado.datos.pos, escala: dado.datos.escala || 1 } : sitios[i];
      const destino = dado.orientacion(dado.datos.valor);
      const eje = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.4, Math.random() - 0.5).normalize();
      const vueltas = Math.PI * 2 * (2 + Math.random() * 1.5);
      const desde = new THREE.Vector3(pos[0] + (Math.random() - 0.5) * 2, 0, pos[2] - 2.4 - Math.random());
      const retraso = i * 70;
      let botes = 0;
      return new Promise((r) => setTimeout(r, rapido || sinMovimiento() ? 0 : retraso)).then(() => {
        dado.grupo.visible = true;
        dado.grupo.scale.setScalar(escala);
        return animar(1300, (t) => {
          const k = 1 - Math.pow(1 - t, 3);
          dado.grupo.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(eje, (1 - k) * vueltas).multiply(destino));
          const fase = t * Math.PI * 2.5;
          const bote = Math.abs(Math.cos(fase)) * (1 - t) * 1.8;
          const toque = Math.floor((fase + Math.PI / 2) / Math.PI);
          if (toque > botes && t < 0.95) { botes = toque; golpeDado(1 - t); }
          dado.grupo.position.set(desde.x + (pos[0] - desde.x) * k, bote, desde.z + (pos[2] - desde.z) * k);
        });
      });
    }));
    dibujar();
    for (const d of dados) if (d.datos.marca) marca(d, d.datos.marca, d.datos.colorMarca);
  }

  // Hace latir los dados indicados (por ejemplo, el que gana entre Esperanza y Miedo).
  async function resaltar(indices) {
    const elegidos = indices.map((i) => dados[i]).filter(Boolean);
    const base = elegidos.map((d) => d.grupo.scale.x);
    await animar(700, (t) => {
      const k = 1 + Math.sin(t * Math.PI) * 0.18;
      elegidos.forEach((d, i) => d.grupo.scale.setScalar(base[i] * k));
    });
  }

  return {
    tirar,
    resaltar,
    limpiar,
    saltar: () => { rapido = true; },
    destruir: () => { limpiar(); renderer.dispose(); renderer.domElement.remove(); }
  };
}

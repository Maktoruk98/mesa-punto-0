// El sonido de las voces hechas con palabras grabadas (Voz Simón), sin pantalla ni base de datos.
// - Cada palabra se guarda limpia: mono, a 24 kHz y en ley mu (un byte por muestra, unos 20 KB por palabra).
// - El efecto de «otra dimensión» se pone al reproducir, así que se puede cambiar sin volver a grabar.
// Lo usan la Cabina (grabar, cortar, montar la frase y oírla) y La Mesa (hacerla sonar).

export const HZ = 24000;
const MU = 255;

export function aMu(x) {
  const r = new Uint8Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const v = Math.max(-1, Math.min(1, x[i]));
    const c = Math.sign(v) * Math.log1p(MU * Math.abs(v)) / Math.log1p(MU);
    r[i] = Math.round((c + 1) * 127.5);
  }
  return r;
}
export function deMu(b) {
  const r = new Float32Array(b.length);
  for (let i = 0; i < b.length; i++) {
    const c = b[i] / 127.5 - 1;
    // Los dos valores centrales son silencio: así no queda un zumbido de fondo entre palabras.
    r[i] = b[i] === 127 || b[i] === 128 ? 0 : Math.sign(c) * (Math.pow(1 + MU, Math.abs(c)) - 1) / MU;
  }
  return r;
}

/* ---------- cortar una grabación por los silencios ---------- */

const MARCO = Math.round(HZ * 0.01); // 10 ms

// Tramos con voz, en marcos de 10 ms, separando donde haya al menos `silencio` marcos callados.
function tramos(energia, umbral, silencio) {
  const l = [];
  let ini = -1, ultimo = -1;
  energia.forEach((v, i) => {
    if (v < umbral) return;
    if (ini >= 0 && i - ultimo > silencio) { l.push([ini, ultimo]); ini = i; }
    if (ini < 0) ini = i;
    ultimo = i;
  });
  if (ini >= 0) l.push([ini, ultimo]);
  return l.filter(([a, b]) => b - a >= 7); // menos de 80 ms es un chasquido, no una palabra
}

// Devuelve los trozos de audio. Si se sabe cuántas palabras hay, busca la separación que da justo ese número.
export function cortar(x, esperadas = 0) {
  const energia = [];
  for (let i = 0; i + MARCO <= x.length; i += MARCO) {
    let s = 0;
    for (let j = i; j < i + MARCO; j++) s += x[j] * x[j];
    energia.push(Math.sqrt(s / MARCO));
  }
  if (!energia.length) return [];
  const orden = [...energia].sort((a, b) => a - b);
  const en = (p) => orden[Math.min(orden.length - 1, Math.floor(orden.length * p))];
  const pico = en(0.98);
  if (pico < 0.002) return [];
  const umbral = Math.min(pico * 0.3, Math.max(en(0.1) * 3, pico * 0.05));
  let mejor = tramos(energia, umbral, 45);
  if (esperadas && mejor.length !== esperadas) {
    for (const g of [40, 50, 35, 55, 30, 60, 25, 70, 80, 95, 110]) {
      const t = tramos(energia, umbral, g);
      if (Math.abs(t.length - esperadas) < Math.abs(mejor.length - esperadas)) mejor = t;
      if (mejor.length === esperadas) break;
    }
  }
  // Un poco de aire a cada lado, sin invadir la palabra vecina.
  return mejor.map(([a, b], i) => {
    const antes = i ? (mejor[i - 1][1] + a) / 2 : 0, despues = i < mejor.length - 1 ? (b + mejor[i + 1][0]) / 2 : energia.length;
    return pulir(x.slice(Math.floor(Math.max(a - 8, antes)) * MARCO, Math.ceil(Math.min(b + 14, despues)) * MARCO));
  });
}

// Mismo volumen para todas las palabras y bordes suaves.
export function pulir(x) {
  const r = Float32Array.from(x);
  let pico = 0, suma = 0, n = 0;
  for (const v of r) pico = Math.max(pico, Math.abs(v));
  if (!pico) return r;
  for (const v of r) if (Math.abs(v) > pico * 0.05) { suma += v * v; n++; }
  const g = Math.min(0.9 / pico, 0.16 / Math.sqrt(suma / Math.max(1, n)));
  const entra = Math.min(r.length, HZ * 0.006), sale = Math.min(r.length, HZ * 0.03);
  for (let i = 0; i < r.length; i++) r[i] *= g * Math.min(1, i / entra, (r.length - 1 - i) / sale);
  return r;
}

export function unir(a, b) {
  const r = new Float32Array(a.length + b.length);
  r.set(a); r.set(b, a.length);
  return r;
}

// Monta la frase: [{ audio, pausa }] → todo seguido, con la pausa (en segundos) detrás de cada palabra.
export function montar(trozos) {
  const partes = trozos.map((t, i) => [t.audio, i < trozos.length - 1 ? Math.round(Math.max(0, t.pausa) * HZ) : 0]);
  const r = new Float32Array(partes.reduce((s, [a, p]) => s + a.length + p, 0));
  let i = 0;
  for (const [a, p] of partes) { r.set(a, i); i += a.length + p; }
  return r;
}

// Un archivo (o lo que graba el micrófono) → muestras mono a 24 kHz.
export async function leerAudio(datos) {
  const c = new OfflineAudioContext(1, 1, HZ);
  const b = await c.decodeAudioData(datos);
  const r = new Float32Array(b.length);
  for (let k = 0; k < b.numberOfChannels; k++) {
    const canal = b.getChannelData(k);
    for (let i = 0; i < r.length; i++) r[i] += canal[i] / b.numberOfChannels;
  }
  return r;
}

/* ---------- el efecto: una voz que llega de otro sitio ---------- */

// La cola de una sala enorme y oscura. Siempre la misma, para que todos oigan lo mismo.
function sala(c, segundos) {
  const b = c.createBuffer(2, Math.round(segundos * c.sampleRate), c.sampleRate);
  let semilla = 7;
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 1073741823.5 - 1; };
  for (let k = 0; k < 2; k++) {
    const d = b.getChannelData(k);
    let bajo = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / d.length;
      const f = 0.55 - 0.45 * t; // la cola se va apagando de agudos
      bajo += f * (azar() - bajo);
      d[i] = bajo * Math.pow(1 - t, 2) * Math.exp(-3.2 * t);
    }
  }
  return b;
}
const delReves = (b, c) => {
  const r = c.createBuffer(b.numberOfChannels, b.length, b.sampleRate);
  for (let k = 0; k < b.numberOfChannels; k++) r.copyToChannel(Float32Array.from(b.getChannelData(k)).reverse(), k);
  return r;
};

const ASPIRA = 0.9; // segundos de eco al revés antes de la primera palabra

// lejos: 0 (casi al oído) a 1 (perdido al otro lado). Devuelve un AudioBuffer estéreo listo para sonar.
export async function ponerEfecto(x, lejos = 0.5) {
  const L = Math.max(0, Math.min(1, lejos)), cola = 1.4 + L * 2;
  // 1) El eco al revés: la voz «aspira» antes de cada palabra.
  const o1 = new OfflineAudioContext(2, x.length + Math.round(ASPIRA * HZ), HZ);
  const seco1 = o1.createBuffer(1, x.length, HZ);
  seco1.copyToChannel(Float32Array.from(x).reverse(), 0);
  const f1 = o1.createBufferSource(), s1 = o1.createConvolver();
  f1.buffer = seco1; s1.buffer = sala(o1, ASPIRA);
  f1.connect(s1).connect(o1.destination); f1.start();
  const reves = delReves(await o1.startRendering(), o1);

  // 2) La voz, con su sombra desafinada, el eco al revés delante y la sala detrás.
  const o = new OfflineAudioContext(2, x.length + Math.round((ASPIRA + cola) * HZ), HZ);
  const nodo = (tipo, valores) => { const n = o[`create${tipo}`](); for (const [k, v] of Object.entries(valores)) { if (n[k] instanceof AudioParam) n[k].value = v; else n[k] = v; } return n; };
  const salida = nodo("DynamicsCompressor", { threshold: -14, ratio: 4, attack: 0.005, release: 0.2 });
  salida.connect(o.destination);
  const voz = o.createBuffer(1, x.length, HZ);
  voz.copyToChannel(x, 0);
  const fuente = nodo("BufferSource", { buffer: voz });
  const graves = nodo("BiquadFilter", { type: "highpass", frequency: 140 + 220 * L });
  const agudos = nodo("BiquadFilter", { type: "lowpass", frequency: 9000 - 5200 * L });
  fuente.connect(graves).connect(agudos);
  const seca = nodo("Gain", { gain: 1 - 0.55 * L });
  agudos.connect(seca).connect(salida);
  // La sombra: la misma voz con un retardo que se mueve, a cada lado.
  [[-0.8, 0.021, 0.31], [0.8, 0.029, 0.23]].forEach(([lado, retardo, vel]) => {
    const d = o.createDelay(0.1); d.delayTime.value = retardo;
    const osc = nodo("Oscillator", { frequency: vel }), hondo = nodo("Gain", { gain: 0.004 + 0.004 * L });
    osc.connect(hondo).connect(d.delayTime); osc.start();
    const p = nodo("StereoPanner", { pan: lado }), g = nodo("Gain", { gain: 0.22 + 0.2 * L });
    agudos.connect(d).connect(p).connect(g).connect(salida);
  });
  const s = nodo("Convolver", { buffer: sala(o, cola) }), humedo = nodo("Gain", { gain: 0.35 + 1.1 * L });
  agudos.connect(s).connect(humedo).connect(salida);
  const f2 = nodo("BufferSource", { buffer: reves }), g2 = nodo("Gain", { gain: 0.25 + 0.9 * L });
  f2.connect(g2).connect(salida);
  f2.start(0); fuente.start(ASPIRA);
  return o.startRendering();
}

/* ---------- reproducir, una frase detrás de otra ---------- */

let contexto = null;
function ctx() {
  contexto ||= new AudioContext();
  if (contexto.state !== "running") contexto.resume().catch(() => {});
  return contexto;
}

// Una cola: si llega otra palabra mientras suena la anterior, entra justo detrás.
export function crearVoz() {
  let libre = 0, turno = Promise.resolve(), tanda = 0;
  const sonando = new Set();
  return {
    // x: muestras limpias. lejos null = sin efecto. volumen de 0 a 1.
    decir(x, { lejos = null, volumen = 1 } = {}) {
      const c = ctx(), mia = tanda;
      const listo = lejos === null ? Promise.resolve(null) : ponerEfecto(x, lejos);
      turno = Promise.all([turno, listo]).then(([, b]) => {
        if (mia !== tanda) return;
        if (!b) { b = c.createBuffer(1, x.length, HZ); b.copyToChannel(x, 0); }
        const f = c.createBufferSource(), g = c.createGain();
        f.buffer = b; g.gain.value = volumen;
        f.connect(g).connect(c.destination);
        // El eco al revés de esta puede pisar la cola de la anterior: las palabras no se solapan.
        const aire = lejos === null ? 0 : ASPIRA;
        const inicio = Math.max(c.currentTime + 0.03, libre - aire);
        libre = inicio + aire + x.length / HZ + 0.12;
        f.start(inicio);
        sonando.add(f);
        f.onended = () => sonando.delete(f);
      }).catch(() => {});
      return turno;
    },
    callar() {
      tanda++; libre = 0;
      sonando.forEach((f) => { try { f.stop(); } catch { /* ya había acabado */ } });
      sonando.clear();
    }
  };
}

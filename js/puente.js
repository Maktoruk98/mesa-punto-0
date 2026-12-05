// El puente: lo que Claude deja desde el chat para que el DJ lo revise en la plataforma.
// puente/{id}:
//   tipo:     "cambio" (modificación concreta, se aplica con un clic) | "sugerencia" | "recordatorio"
//   titulo, texto (con formato), fuente (de qué conversación sale), autor ("Claude")
//   destino:  { coleccion: "personajes" | "biblioteca" | "mundo", id, nombre, ancla } o null
//             ancla dice dónde va el bocadillo: "bloque:<sección>", "rasgo:<clave>", "carta:<id>",
//             "arma:<índice>", "articulo"…
//   cambios:  [{ etiqueta, ruta: ["campo", "subcampo", 0, …], antes, despues, coleccion?, id? }]
//             ruta vacía = crear o sustituir el documento entero con `despues`.
//             coleccion/id (opcionales) mandan el cambio a otro documento (p. ej. crear una carta
//             en la biblioteca y añadirla a la ficha con el mismo clic).
//             op: "anadir" añade `despues` (valor o lista) a la lista de `ruta` sin pisar lo que ya haya.
//   alternativas: [{ etiqueta, texto?, cambios }]  (opcional) varias formas de aplicarlo; un botón cada una.
//   Cualquier tipo puede llevar cambios o alternativas: si los lleva, tiene botón «Aplicar».
//   Si no lleva nada aplicable, el botón es «Hecho» (se archiva como aplicado).
//   estado:   "pendiente" | "aplicado" | "descartado", creado, resuelto
// Solo el DJ lo lee y lo escribe (regla general de la base de datos).
import { db, escapar, formatearTexto } from "./firebase.js";
import { registrar, formatearFecha } from "./comun.js";
import {
  collection, doc, onSnapshot, getDoc, setDoc, updateDoc, addDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const TIPOS = {
  cambio: { nombre: "Cambio", icono: "✎" },
  sugerencia: { nombre: "Sugerencia", icono: "💡" },
  recordatorio: { nombre: "Recuerda", icono: "📌" }
};

let entradas = {};
let filtro = "pendiente";
let confirmarForzado = null; // id de la entrada con conflicto que espera confirmación
let confirmarAlt = null;     // y qué alternativa era
const oyentes = [];
let globo = null;

/* ---------- Utilidades ---------- */

const estable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x)
  ? Object.keys(x).sort().reduce((o, c) => { o[c] = x[c]; return o; }, {}) : x));
const iguales = (a, b) => estable(a ?? null) === estable(b ?? null);

function leerRuta(obj, ruta) {
  return ruta.reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function ponerRuta(obj, ruta, valor) {
  const raiz = structuredClone(obj ?? (typeof ruta[0] === "number" ? [] : {}));
  let o = raiz;
  ruta.slice(0, -1).forEach((k, i) => {
    if (o[k] == null || typeof o[k] !== "object") o[k] = typeof ruta[i + 1] === "number" ? [] : {};
    o = o[k];
  });
  const ultimo = ruta[ruta.length - 1];
  if (valor === undefined) { if (Array.isArray(o)) o.splice(ultimo, 1); else delete o[ultimo]; } else o[ultimo] = valor;
  return raiz;
}

function fecha(t) {
  return t && typeof t.toDate === "function" ? formatearFecha(t) : "";
}

export function pendientes() {
  return Object.entries(entradas).filter(([, e]) => e.estado === "pendiente").map(([id, e]) => ({ id, ...e }));
}

// Entradas pendientes sobre un documento (y, si se indica, sobre un punto concreto).
export function pendientesDe(coleccion, id, ancla) {
  return pendientes().filter((e) => e.destino?.coleccion === coleccion && e.destino?.id === id
    && (ancla === undefined || (e.destino.ancla || "") === ancla));
}

export function alCambiarPuente(fn) { oyentes.push(fn); }

/* ---------- Aplicar y descartar ---------- */

// Documento al que va cada cambio (el suyo propio o el destino de la entrada).
const objetivo = (e, c) => ({ coleccion: c.coleccion || e.destino?.coleccion, id: c.id || e.destino?.id });
const claveObj = (o) => `${o.coleccion}/${o.id}`;

function cambiosDe(e, alt) {
  if (alt !== undefined && alt !== null && alt !== "") return e.alternativas?.[Number(alt)]?.cambios || [];
  return e.cambios || [];
}

export function esAplicable(e) {
  return !!(e.cambios?.length || e.alternativas?.some((a) => a.cambios?.length));
}

// Comprueba si lo que hay ahora coincide con el «antes» de cada cambio.
async function conflictos(e, cambios) {
  const fotos = {};
  const malos = [];
  for (const c of cambios) {
    const o = objetivo(e, c);
    if (!o.coleccion || !o.id) continue;
    const k = claveObj(o);
    if (!(k in fotos)) fotos[k] = await getDoc(doc(db, o.coleccion, o.id));
    const snap = fotos[k];
    const actual = snap.exists() ? snap.data() : null;
    if (c.antes === undefined || c.op === "anadir") continue; // sin «antes» o añadido: no se comprueba
    const mal = !c.ruta?.length ? (c.antes === null ? snap.exists() : !iguales(actual, c.antes)) : !iguales(leerRuta(actual, c.ruta), c.antes);
    if (mal) malos.push(c.etiqueta || (c.ruta || []).join(" › ") || "documento");
  }
  return malos;
}

export async function aplicar(id, forzar = false, alt = null) {
  const e = entradas[id];
  if (!e) return { ok: false };
  const cambios = cambiosDe(e, alt);
  if (cambios.length) {
    if (!forzar) {
      const malos = await conflictos(e, cambios);
      if (malos.length) { confirmarForzado = id; confirmarAlt = alt; return { ok: false, conflictos: malos }; }
    }
    // Se agrupa por documento y, dentro, por campo de primer nivel (se reescribe ese campo entero:
    // así sirven rutas con índices de listas y claves con símbolos).
    const grupos = new Map();
    for (const c of cambios) {
      const o = objetivo(e, c);
      if (!o.coleccion || !o.id) continue;
      const k = claveObj(o);
      if (!grupos.has(k)) grupos.set(k, { ...o, lista: [] });
      grupos.get(k).lista.push(c);
    }
    for (const g of grupos.values()) {
      const ref = doc(db, g.coleccion, g.id);
      const snap = await getDoc(ref);
      const actual = snap.exists() ? snap.data() : {};
      const entero = g.lista.find((c) => !c.ruta?.length);
      if (entero) { await setDoc(ref, entero.despues); continue; }
      const porCampo = {};
      for (const c of g.lista) {
        const [cabeza, ...resto] = c.ruta;
        const base = cabeza in porCampo ? porCampo[cabeza] : actual[cabeza];
        let valor = c.despues;
        if (c.op === "anadir") {
          const previa = resto.length ? leerRuta(base, resto) : base;
          const lista = Array.isArray(previa) ? [...previa] : [];
          for (const x of [].concat(c.despues)) if (!lista.some((y) => iguales(x, y))) lista.push(x);
          valor = lista;
        }
        porCampo[cabeza] = resto.length ? ponerRuta(base, resto, valor) : valor;
      }
      for (const k of Object.keys(porCampo)) if (porCampo[k] === undefined) porCampo[k] = null;
      if (snap.exists()) await updateDoc(ref, porCampo);
      else await setDoc(ref, porCampo);
      if (g.coleccion === "personajes") {
        const nombre = g.id === e.destino?.id ? (e.destino?.nombre || "") : (actual.nombre || "");
        registrar({ personajeId: g.id, personajeNombre: nombre, autor: "Puente (Claude)",
          texto: `Aplica: ${e.titulo}${alt !== null && alt !== "" ? ` (${e.alternativas?.[Number(alt)]?.etiqueta || ""})` : ""}` });
      }
    }
  }
  const extra = alt !== null && alt !== "" ? { alternativa: Number(alt) } : {};
  await updateDoc(doc(db, "puente", id), { estado: "aplicado", resuelto: serverTimestamp(), ...extra });
  confirmarForzado = null; confirmarAlt = null;
  return { ok: true };
}

export async function descartar(id) {
  await updateDoc(doc(db, "puente", id), { estado: "descartado", resuelto: serverTimestamp() });
}

export async function recuperar(id) {
  await updateDoc(doc(db, "puente", id), { estado: "pendiente", resuelto: null });
}

// Para dejar entradas (lo usa Claude desde el navegador del DJ).
export async function dejarEnPuente(entrada) {
  const ref = await addDoc(collection(db, "puente"), {
    tipo: "sugerencia", titulo: "", texto: "", destino: null, cambios: [], fuente: "", autor: "Claude",
    ...entrada, estado: "pendiente", creado: serverTimestamp(), resuelto: null
  });
  return ref.id;
}

/* ---------- Pintado ---------- */

function valorLegible(v) {
  if (v === undefined || v === null || v === "") return '<span class="suave">(vacío)</span>';
  if (typeof v === "string") return formatearTexto(v);
  return `<pre>${escapar(JSON.stringify(v, null, 2))}</pre>`;
}

function htmlCambios(cambios) {
  if (!cambios?.length) return "";
  return cambios.map((c) => `
    <div class="puente-cambio">
      <div class="puente-cambio-etq">${escapar(c.etiqueta || (c.ruta || []).join(" › ") || "Documento nuevo")}</div>
      <div class="puente-diff">
        ${c.op !== "anadir" && c.antes !== undefined && c.ruta?.length ? `<div class="antes"><span class="marca-diff">Antes</span>${valorLegible(c.antes)}</div>` : ""}
        <div class="despues"><span class="marca-diff">${c.op === "anadir" ? "Se añade" : c.ruta?.length ? "Después" : "Contenido"}</span>${valorLegible(c.despues)}</div>
      </div>
    </div>`).join("");
}

function htmlAlternativas(id, e, pendiente) {
  if (!e.alternativas?.length) return "";
  return `<div class="puente-alternativas">${e.alternativas.map((a, i) => `
    <details class="puente-alternativa${e.alternativa === i ? " elegida" : ""}">
      <summary><span>${escapar(a.etiqueta || `Opción ${i + 1}`)}</span>
        ${pendiente ? `<button type="button" class="pequeno principal" data-aplicar-puente="${escapar(id)}" data-alt-puente="${i}">Aplicar</button>` : e.alternativa === i ? '<span class="suave">✓ elegida</span>' : ""}
      </summary>
      ${a.texto ? `<div class="texto-mini">${formatearTexto(a.texto)}</div>` : ""}
      ${htmlCambios(a.cambios)}
    </details>`).join("")}</div>`;
}

function htmlDestino(e) {
  if (!e.destino) return "";
  const donde = { personajes: "Ficha", biblioteca: "Biblioteca", mundo: "Mundo" }[e.destino.coleccion] || e.destino.coleccion;
  return `<button type="button" class="enlace-destino" data-ir-coleccion="${escapar(e.destino.coleccion)}" data-ir-id="${escapar(e.destino.id)}">${escapar(donde)}: ${escapar(e.destino.nombre || e.destino.id)} →</button>`;
}

export function htmlEntrada(id, e, { compacto = false } = {}) {
  const t = TIPOS[e.tipo] || TIPOS.sugerencia;
  const pendiente = e.estado === "pendiente";
  return `
    <article class="puente-entrada tipo-${escapar(e.tipo)} estado-${escapar(e.estado)}" data-entrada="${escapar(id)}">
      <header>
        <span class="puente-tipo">${t.icono} ${t.nombre}</span>
        <strong>${escapar(e.titulo)}</strong>
        ${compacto ? "" : htmlDestino(e)}
      </header>
      ${e.texto ? `<div class="texto-mini">${formatearTexto(e.texto)}</div>` : ""}
      ${htmlCambios(e.cambios)}
      ${htmlAlternativas(id, e, pendiente)}
      <footer>
        <span class="suave">${escapar([e.fuente, fecha(e.creado)].filter(Boolean).join(" · "))}${!pendiente ? ` · ${e.estado === "aplicado" ? "Aplicado" : "Descartado"} ${escapar(fecha(e.resuelto))}` : ""}</span>
        <span class="puente-botones">
          ${pendiente && e.cambios?.length ? `<button type="button" class="pequeno principal" data-aplicar-puente="${escapar(id)}">${e.tipo === "cambio" ? "Aplicar modificaciones" : "Aplicar"}</button>` : ""}
          ${pendiente && !esAplicable(e) ? `<button type="button" class="pequeno" data-aplicar-puente="${escapar(id)}" title="No cambia nada: lo archiva como hecho">Hecho ✓</button>` : ""}
          ${pendiente ? `<button type="button" class="pequeno fantasma" data-descartar-puente="${escapar(id)}">Descartar</button>` : `<button type="button" class="pequeno fantasma" data-recuperar-puente="${escapar(id)}">Volver a pendiente</button>`}
        </span>
      </footer>
      ${confirmarForzado === id ? `<p class="aviso puente-conflicto" role="alert">Lo que hay ahora no coincide con el «antes» (lo habrás cambiado tú).
        <button type="button" class="pequeno" data-forzar-puente="${escapar(id)}" data-alt-puente="${escapar(confirmarAlt ?? "")}">Aplicar igualmente</button></p>` : ""}
    </article>`;
}

function pintarBandeja() {
  const zona = $("puente-lista");
  if (!zona) return;
  const todas = Object.entries(entradas)
    .filter(([, e]) => (filtro === "pendiente" ? e.estado === "pendiente" : e.estado !== "pendiente"))
    .sort(([, a], [, b]) => (b.creado?.toMillis?.() || 0) - (a.creado?.toMillis?.() || 0));
  zona.innerHTML = todas.length ? todas.map(([id, e]) => htmlEntrada(id, e)).join("")
    : `<p class="suave mesa-vacia">${filtro === "pendiente" ? "No hay nada pendiente. Lo que te deje desde el chat aparecerá aquí." : "Todavía no hay nada archivado."}</p>`;
  const n = pendientes().length;
  const punto = $("puente-contador");
  if (punto) { punto.textContent = n; punto.classList.toggle("oculto", !n); }
  document.querySelectorAll("[data-filtro-puente]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filtroPuente === filtro)));
}

/* ---------- Bocadillos junto a cada cosa ---------- */

// Hueco para un bocadillo: se rellena con refrescarBocadillos().
export function huecoBocadillo(coleccion, id, ancla = "") {
  return `<span class="bocadillo-hueco" data-b-col="${escapar(coleccion)}" data-b-id="${escapar(id || "")}" data-b-ancla="${escapar(ancla)}"></span>`;
}

export function refrescarBocadillos(raiz = document) {
  raiz.querySelectorAll(".bocadillo-hueco").forEach((h) => {
    const lista = pendientesDe(h.dataset.bCol, h.dataset.bId, h.dataset.bAncla);
    const hay = lista.some((e) => e.tipo === "cambio") ? "cambio" : lista[0]?.tipo || "";
    h.innerHTML = lista.length ? `<button type="button" class="bocadillo tipo-${hay}" data-abrir-bocadillo title="${lista.length} del puente">${hay === "cambio" ? "✎" : hay === "recordatorio" ? "📌" : "💡"} ${lista.length}</button>` : "";
  });
}

function abrirGlobo(boton) {
  const h = boton.closest(".bocadillo-hueco");
  const lista = pendientesDe(h.dataset.bCol, h.dataset.bId, h.dataset.bAncla);
  if (!globo) {
    globo = document.createElement("div");
    globo.className = "globo-puente oculto";
    globo.setAttribute("role", "dialog");
    globo.setAttribute("aria-label", "Notas del puente");
    document.body.append(globo);
  }
  globo.dataset.col = h.dataset.bCol; globo.dataset.id = h.dataset.bId; globo.dataset.ancla = h.dataset.bAncla;
  pintarGlobo();
  const r = boton.getBoundingClientRect();
  globo.classList.remove("oculto");
  const ancho = Math.min(520, window.innerWidth - 24);
  globo.style.width = `${ancho}px`;
  globo.style.left = `${Math.max(12, Math.min(window.innerWidth - ancho - 12, r.left - 20))}px`;
  globo.style.top = `${window.scrollY + r.bottom + 8}px`;
  if (!lista.length) cerrarGlobo();
}

function pintarGlobo() {
  if (!globo || globo.classList.contains("oculto") && !globo.dataset.col) return;
  const lista = pendientesDe(globo.dataset.col, globo.dataset.id, globo.dataset.ancla);
  if (!lista.length) { cerrarGlobo(); return; }
  globo.innerHTML = `<div class="globo-cabeza"><strong>Del puente</strong><button type="button" class="pequeno fantasma" data-cerrar-globo aria-label="Cerrar">✕</button></div>
    ${lista.map((e) => htmlEntrada(e.id, e, { compacto: true })).join("")}`;
}

function cerrarGlobo() {
  if (globo) { globo.classList.add("oculto"); globo.dataset.col = ""; }
}

/* ---------- Arranque ---------- */

async function manejarClic(e) {
  const b = e.target.closest("button");
  if (!b) { if (globo && !globo.contains(e.target)) cerrarGlobo(); return; }
  if (b.hasAttribute("data-abrir-bocadillo")) { e.preventDefault(); abrirGlobo(b); return; }
  if (b.hasAttribute("data-cerrar-globo")) { cerrarGlobo(); return; }
  const aplicarId = b.dataset.aplicarPuente || b.dataset.forzarPuente;
  if (aplicarId) {
    e.preventDefault();
    b.disabled = true;
    try {
      const r = await aplicar(aplicarId, !!b.dataset.forzarPuente, b.dataset.altPuente ?? null);
      if (!r.ok && r.conflictos) { pintarBandeja(); pintarGlobo(); }
    } catch (err) {
      console.warn(err);
      b.disabled = false;
      b.textContent = "No se ha podido aplicar";
    }
    return;
  }
  if (b.dataset.descartarPuente) { e.preventDefault(); await descartar(b.dataset.descartarPuente).catch(() => {}); return; }
  if (b.dataset.recuperarPuente) { e.preventDefault(); await recuperar(b.dataset.recuperarPuente).catch(() => {}); return; }
  if (b.dataset.filtroPuente) { filtro = b.dataset.filtroPuente; pintarBandeja(); return; }
  if (b.dataset.irColeccion) {
    const col = b.dataset.irColeccion;
    const seccion = { personajes: "fichas", biblioteca: "biblioteca", mundo: "mundo" }[col];
    document.querySelector(`[data-seccion="${seccion}"]`)?.click();
    window.dispatchEvent(new CustomEvent("puente:ir", { detail: { coleccion: col, id: b.dataset.irId } }));
  }
}

export function iniciarPuente() {
  document.addEventListener("click", manejarClic);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarGlobo(); });
  onSnapshot(collection(db, "puente"), (s) => {
    entradas = {};
    s.forEach((d) => { entradas[d.id] = d.data({ serverTimestamps: "estimate" }); });
    pintarBandeja();
    refrescarBocadillos();
    pintarGlobo();
    oyentes.forEach((f) => f());
  }, () => {});
  pintarBandeja();
}

// Buscador general del panel del DJ: una sola caja que busca a la vez en Mundo, Fichas,
// Mapa, Biblioteca (cartas y adversarios) y en lo pendiente del Puente.
// No distingue mayúsculas ni tildes, y con varias palabras busca lo que las contenga todas.
// También lleva a cualquier sección («mapa», «chats»…) y lanza acciones («cabina», «botonera»).
// Con la caja vacía enseña lo último que se ha abierto.
// Atajos: «/» o Ctrl+K para buscar, flechas para moverse, Intro para abrir, Esc para cerrar.
import { db, escapar } from "./firebase.js";
import { VERSION } from "./version.js";
import { TIPOS as TIPOS_BIB } from "./biblioteca.js";
import { CATEGORIAS } from "./mapa.js";
import { pendientes, alCambiarPuente } from "./puente.js";
import { irA, listaSecciones, recientes, anotarReciente } from "./navegacion.js";
import { collection, doc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const datos = { mundo: {}, personajes: {}, biblioteca: {}, adversarios: {}, mapa: null };
let base = null, cargandoBase = null;
let resultados = [];
let ordenGrupos = [];
let activo = -1;

// Grupos en el orden en que se muestran.
const GRUPOS = [
  ["ir", "Ir a"],
  ["mundo", "Mundo"], ["personajes", "Fichas"], ["mapa", "Mapa"],
  ["biblioteca", "Cartas"], ["adversarios", "Adversarios"], ["puente", "Puente (pendiente)"]
];
const POR_GRUPO = 8;

const ACCIONES = [
  { id: "accion:cabina", titulo: "Cabina de partida", meta: "Dirigir la partida en grande", hacer: () => document.querySelector(".app-enlace-mesa").click() },
  { id: "accion:botonera", titulo: "Botonera", meta: "Sonidos en miniatura, sin salir de aquí", hacer: () => $("amb-mini-rapida").click() },
  { id: "accion:mesa", titulo: "Ver la Mesa", meta: "En otra ventana, como los jugadores", hacer: () => document.querySelector('[target="punto0-mesa"]').click() }
];

/* ---------- texto ---------- */

const normCar = (c) => c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const norm = (t) => normCar(String(t ?? ""));

// Quita el formato (negrita, cursiva, imágenes, títulos) para enseñar un trozo limpio.
function limpio(t) {
  return String(t ?? "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|[\s(])_(.+?)_(?=[\s.,;:)]|$)/g, "$1$2")
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/^\s*-\s+/gm, "· ")
    .replace(/\s+/g, " ")
    .trim();
}

// Texto normalizado + a qué posición del original corresponde cada carácter.
function mapaNorm(t) {
  let n = "";
  const pos = [];
  for (let i = 0; i < t.length; i++) {
    const c = normCar(t[i]);
    for (let k = 0; k < c.length; k++) { n += c[k]; pos.push(i); }
  }
  pos.push(t.length);
  return { n, pos };
}

// Resalta los términos dentro de un texto (sin tildes ni mayúsculas) y lo devuelve en HTML seguro.
function resaltar(t, terminos) {
  const { n, pos } = mapaNorm(t);
  const marcas = [];
  for (const q of terminos) {
    let i = n.indexOf(q);
    while (i !== -1) { marcas.push([pos[i], pos[i + q.length]]); i = n.indexOf(q, i + q.length); }
  }
  if (!marcas.length) return escapar(t);
  marcas.sort((a, b) => a[0] - b[0]);
  let html = "", ult = 0;
  for (const [a, b] of marcas) {
    if (a < ult) continue;
    html += escapar(t.slice(ult, a)) + `<mark>${escapar(t.slice(a, b))}</mark>`;
    ult = b;
  }
  return html + escapar(t.slice(ult));
}

// Recorta un trozo alrededor del primer término encontrado.
function fragmento(t, terminos, ancho = 70) {
  const { n, pos } = mapaNorm(t);
  let i = -1;
  for (const q of terminos) { const j = n.indexOf(q); if (j !== -1 && (i === -1 || j < i)) i = j; }
  if (i === -1) return t.length > ancho * 2 ? `${t.slice(0, ancho * 2)}…` : t;
  const centro = pos[i];
  let a = Math.max(0, centro - ancho), b = Math.min(t.length, centro + ancho);
  if (a > 0) { const e = t.indexOf(" ", a); if (e !== -1 && e < centro) a = e + 1; }
  if (b < t.length) { const e = t.lastIndexOf(" ", b); if (e > centro) b = e; }
  return `${a > 0 ? "…" : ""}${t.slice(a, b)}${b < t.length ? "…" : ""}`;
}

// Todas las cadenas de un objeto, con la ruta del campo, saltándose ids, enlaces y fechas.
const CLAVES_FUERA = /(^id$|Id$|Uid$|^uid$|^retrato$|^imagen$|^url$|^color$|^icono$|^ruta$|^x$|^y$|^creado$|^actualizado$|^resuelto$|^cuando$|^estado$|^origen$|^ancla$|^auto$)/;
function cadenas(obj, ruta = "", salida = []) {
  if (obj == null) return salida;
  if (typeof obj === "string") { if (obj.trim() && !/^https?:\/\//.test(obj)) salida.push([ruta, obj]); return salida; }
  if (typeof obj === "number" || typeof obj === "boolean") return salida;
  if (Array.isArray(obj)) { obj.forEach((v, i) => cadenas(v, ruta, salida)); return salida; }
  if (typeof obj === "object") {
    if (typeof obj.toDate === "function") return salida; // fecha de Firestore
    for (const [k, v] of Object.entries(obj)) if (!CLAVES_FUERA.test(k)) cadenas(v, ruta ? `${ruta}.${k}` : k, salida);
  }
  return salida;
}

/* ---------- qué se puede encontrar ---------- */

const NOMBRES_CAMPO = {
  publico: "Lo que sabe todo el mundo", secreto: "Solo el DJ", resumen: "Resumen", fuentes: "De dónde sale",
  trasfondo: "Trasfondo", inventario: "Inventario", experiencias: "Experiencias", armas: "Armas", armadura: "Armadura",
  texto: "Texto", rasgos: "Rasgos", nota: "Nota", descripcion: "Descripción", tacticas: "Tácticas", motivos: "Motivos"
};
const etiquetaCampo = (ruta) => NOMBRES_CAMPO[ruta.split(".")[0]] || "";

function ciudadMasCercana(x, y) {
  if (!base) return "";
  let mejor = null, d2 = Infinity;
  for (const c of base.ciudades) {
    const dx = c.centro[0] - x, dy = c.centro[1] - y, d = dx * dx + dy * dy;
    if (d < d2 && d < (c.radio * 1.5) ** 2) { d2 = d; mejor = c; }
  }
  return mejor ? (datos.mapa?.nombres?.ciudades?.[mejor.id] || mejor.nombre) : "";
}

function elementos() {
  const lista = [
    ...listaSecciones().map((s) => ({ grupo: "ir", id: s.id, titulo: s.titulo, meta: s.espacio, campos: [] })),
    ...ACCIONES.map(({ id, titulo, meta }) => ({ grupo: "ir", id, titulo, meta, campos: [] }))
  ];
  for (const [id, a] of Object.entries(datos.mundo)) {
    lista.push({ grupo: "mundo", id, titulo: a.titulo || "Sin título", meta: a.resumen || "", campos: cadenas({ resumen: a.resumen, publico: a.publico, secreto: a.secreto, fuentes: a.fuentes }) });
  }
  for (const [id, p] of Object.entries(datos.personajes)) {
    const nb = (i) => datos.biblioteca[i]?.nombre;
    const clase = nb(p.claseId);
    // Las cartas, la ascendencia y demás se guardan como ids: se buscan por su nombre.
    const enlazados = [...(p.cartas || []), ...(p.ascendencias || []), p.subclaseId, p.comunidadId].map(nb).filter(Boolean);
    const { nombre, cartas, ascendencias, sustituciones, ...resto } = p;
    lista.push({ grupo: "personajes", id, titulo: nombre || "Sin nombre", meta: [clase, `nivel ${p.nivel || 1}`].filter(Boolean).join(" · "), campos: [...cadenas(resto), ...enlazados.map((c) => ["", c]), ...(clase ? [["", clase]] : [])] });
  }
  for (const [id, e] of Object.entries(datos.biblioteca)) {
    const { nombre, tipo, ...resto } = e;
    lista.push({ grupo: "biblioteca", id, titulo: nombre || "Sin nombre", meta: [TIPOS_BIB[tipo] || tipo, e.dominio, e.nivel ? `nivel ${e.nivel}` : ""].filter(Boolean).join(" · "), campos: cadenas(resto) });
  }
  for (const [id, a] of Object.entries(datos.adversarios)) {
    const { nombre, ...resto } = a;
    lista.push({ grupo: "adversarios", id, titulo: nombre || "Sin nombre", meta: [a.clase, a.tier ? `tier ${a.tier}` : ""].filter(Boolean).join(" · "), campos: cadenas(resto) });
  }
  const m = datos.mapa;
  if (m) {
    for (const p of m.puntos || []) {
      const cat = CATEGORIAS[p.cat]?.nombre || "Lugar";
      const donde = ciudadMasCercana(p.x, p.y);
      lista.push({ grupo: "mapa", id: `p:${p.id}`, titulo: p.nombre || cat, meta: [cat, donde, p.oculto ? "oculto" : ""].filter(Boolean).join(" · "), campos: [...cadenas({ nota: p.nota }), ["", cat]] });
    }
    for (const l of m.lineas || []) {
      lista.push({ grupo: "mapa", id: `l:${l.id}`, titulo: l.nombre || "Línea sin nombre", meta: [l.tipo === "camino" ? "Camino" : l.tipo === "carretera" ? "Carretera" : `Línea de ${l.tipo || "transporte"}`, l.oculto ? "oculto" : ""].filter(Boolean).join(" · "), campos: (l.vertices || []).filter((v) => v.parada && v.nombre).map((v) => ["paradas", v.nombre]) });
    }
  }
  if (base) {
    const n = m?.nombres || {};
    for (const i of base.islas) lista.push({ grupo: "mapa", id: `i:${i.id}`, titulo: n.islas?.[i.id] || i.nombre, meta: "Isla", campos: [] });
    for (const c of base.ciudades) lista.push({ grupo: "mapa", id: `c:${c.id}`, titulo: n.ciudades?.[c.id] || c.nombre, meta: "Ciudad", campos: [] });
    for (const d of base.distritos) {
      const c = base.ciudades.find((x) => x.id === d.ciudad);
      lista.push({ grupo: "mapa", id: `d:${d.id}`, titulo: n.distritos?.[d.id] || d.nombre, meta: `Distrito de ${n.ciudades?.[c?.id] || c?.nombre || "?"}`, campos: [] });
    }
  }
  for (const e of pendientes()) {
    const aMundo = e.destino?.coleccion === "mundo" && (e.cambios || []).some((c) => !c.ruta?.length);
    lista.push({ grupo: "puente", id: e.id, aMundo, titulo: e.titulo || "Sin título", meta: [e.tipo === "cambio" ? "Cambio" : e.tipo === "sugerencia" ? "Sugerencia" : "Recordatorio", e.destino?.nombre].filter(Boolean).join(" · "), campos: cadenas({ texto: e.texto, cambios: e.cambios, alternativas: e.alternativas }) });
  }
  return lista;
}

/* ---------- buscar ---------- */

function buscar(q) {
  const terminos = norm(q).split(/\s+/).filter(Boolean);
  if (!terminos.length) return [];
  const encontrados = [];
  for (const el of elementos()) {
    const nt = norm(el.titulo);
    const campos = el.campos.map(([ruta, t]) => [ruta, limpio(t)]);
    const todo = `${nt} ${norm(el.meta)} ${campos.map(([, t]) => norm(t)).join(" ")}`;
    if (!terminos.every((q) => todo.includes(q))) continue;
    let puntos = 0;
    for (const q of terminos) {
      if (nt === q) puntos += 100;
      else if (nt.startsWith(q)) puntos += 60;
      else if (new RegExp(`(^|[^a-z0-9])${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(nt)) puntos += 40;
      else if (nt.includes(q)) puntos += 25;
    }
    // El trozo que se enseña: el primer campo que contiene algún término.
    let trozo = "", campo = "", enSecreto = false;
    if (!terminos.every((q) => nt.includes(q))) {
      const hit = campos.find(([, t]) => terminos.some((q) => norm(t).includes(q)));
      if (hit) { trozo = fragmento(hit[1], terminos); campo = etiquetaCampo(hit[0]); enSecreto = hit[0].startsWith("secreto"); }
      const veces = campos.reduce((s, [, t]) => s + terminos.reduce((k, q) => k + (norm(t).split(q).length - 1), 0), 0);
      puntos += Math.min(veces, 10);
    }
    encontrados.push({ ...el, puntos, trozo, campo, enSecreto });
  }
  // Primero el grupo con el mejor resultado (p. ej. una carta que se llama justo así).
  const porGrupo = GRUPOS.map(([g], orden) => {
    const lista = encontrados.filter((e) => e.grupo === g)
      .sort((a, b) => b.puntos - a.puntos || a.titulo.localeCompare(b.titulo, "es"));
    return { g, orden, mejor: lista[0]?.puntos ?? -1, lista };
  }).filter((x) => x.lista.length).sort((a, b) => b.mejor - a.mejor || a.orden - b.orden);
  ordenGrupos = porGrupo.map((x) => x.g);
  return porGrupo.flatMap((x) => x.lista.map((e, i, arr) => ({ ...e, total: arr.length, posicion: i })));
}

/* ---------- pintar ---------- */

function pintar() {
  const caja = $("buscador-resultados");
  const q = $("buscador").value.trim();
  if (!q) { pintarVacio(); return; }
  const terminos = norm(q).split(/\s+/).filter(Boolean);
  const todos = buscar(q);
  resultados = todos.filter((r) => r.posicion < POR_GRUPO);
  if (activo >= resultados.length) activo = resultados.length - 1;
  if (!resultados.length) {
    caja.innerHTML = `<p class="suave buscador-vacio">Nada con «${escapar(q)}». Busca otra palabra o revisa la ortografía.</p>`;
  } else {
    let html = "", i = 0;
    for (const g of ordenGrupos) {
      const nombre = GRUPOS.find(([x]) => x === g)[1];
      const grupo = resultados.filter((r) => r.grupo === g);
      if (!grupo.length) continue;
      const total = grupo[0].total;
      html += `<div class="buscador-grupo"><div class="buscador-grupo-cab">${escapar(nombre)} <span class="suave">${total > POR_GRUPO ? `${POR_GRUPO} de ${total}` : total}</span></div><ul role="listbox">`;
      for (const r of grupo) {
        html += `<li><button type="button" role="option" data-indice="${i}" aria-selected="${i === activo}" class="buscador-item">
          <span class="buscador-titulo">${resaltar(r.titulo, terminos)}${r.enSecreto ? ' <span class="marca-propuesta buscador-secreto">Solo el DJ</span>' : ""}</span>
          ${r.meta ? `<span class="buscador-meta">${resaltar(r.meta, terminos)}</span>` : ""}
          ${r.trozo ? `<span class="buscador-trozo">${r.campo ? `<em>${escapar(r.campo)}:</em> ` : ""}${resaltar(r.trozo, terminos)}</span>` : ""}
        </button></li>`;
        i++;
      }
      html += "</ul></div>";
    }
    caja.innerHTML = html;
  }
  caja.classList.remove("oculto");
  $("buscador").setAttribute("aria-expanded", "true");
  caja.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
}

// Caja vacía: lo último abierto y las acciones.
function pintarVacio() {
  const caja = $("buscador-resultados");
  const ultimos = recientes();
  resultados = [...ultimos, ...ACCIONES.map(({ id, titulo, meta }) => ({ grupo: "ir", id, titulo, meta }))];
  if (activo >= resultados.length) activo = -1;
  const fila = (r, i) => `<li><button type="button" role="option" data-indice="${i}" aria-selected="${i === activo}" class="buscador-item">
    <span class="buscador-titulo">${escapar(r.titulo)}</span>${r.meta ? `<span class="buscador-meta">${escapar(r.meta)}</span>` : ""}</button></li>`;
  const bloque = (nombre, lista, desde) => (lista.length
    ? `<div class="buscador-grupo"><div class="buscador-grupo-cab">${nombre}</div><ul role="listbox">${lista.map((r, i) => fila(r, desde + i)).join("")}</ul></div>` : "");
  caja.innerHTML = bloque("Abierto hace poco", ultimos, 0) + bloque("Acciones", resultados.slice(ultimos.length), ultimos.length);
  caja.classList.remove("oculto");
  $("buscador").setAttribute("aria-expanded", "true");
}

function cerrar() {
  $("buscador-resultados").classList.add("oculto");
  $("buscador").setAttribute("aria-expanded", "false");
  activo = -1;
}

/* ---------- abrir un resultado ---------- */

function ir(seccion, coleccion, id, extra = {}) {
  document.querySelector(`.pestanas [data-seccion="${seccion}"]`)?.click();
  window.dispatchEvent(new CustomEvent("puente:ir", { detail: { coleccion, id, ...extra } }));
  resaltarEnPagina(seccion);
}

/* ---------- resaltar la palabra en lo que se abre ---------- */

let terminosAbiertos = [];

function quitarResaltado() {
  document.querySelectorAll("mark.resaltado-busqueda").forEach((m) => m.replaceWith(document.createTextNode(m.textContent)));
  document.querySelectorAll(".campo-encontrado").forEach((c) => c.classList.remove("campo-encontrado"));
  document.querySelectorAll("[data-resaltado-padre]").forEach((p) => { p.normalize(); p.removeAttribute("data-resaltado-padre"); });
}

// Marca la palabra buscada en el texto de la sección abierta (y los campos que la contienen)
// y lleva la vista hasta la primera. Se reintenta un poco porque algunas secciones se pintan con retraso.
function resaltarEnPagina(seccion, intento = 0) {
  const zona = $(`seccion-${seccion}`);
  const terminos = terminosAbiertos;
  if (!zona || !terminos.length) return;
  if (intento === 0) quitarResaltado();
  const marcas = [];
  const recorrido = document.createTreeWalker(zona, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const p = n.parentElement;
      if (!p || p.closest("script, style, textarea, select, option, mark, .buscador, canvas, .oculto")) return NodeFilter.FILTER_REJECT;
      return terminos.some((q) => norm(n.nodeValue).includes(q)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    }
  });
  const nodos = [];
  while (recorrido.nextNode()) nodos.push(recorrido.currentNode);
  for (const nodo of nodos) {
    const t = nodo.nodeValue;
    const { n, pos } = mapaNorm(t);
    const tramos = [];
    for (const q of terminos) { let i = n.indexOf(q); while (i !== -1) { tramos.push([pos[i], pos[i + q.length]]); i = n.indexOf(q, i + q.length); } }
    tramos.sort((a, b) => a[0] - b[0]);
    const frag = document.createDocumentFragment();
    let ult = 0;
    for (const [a, b] of tramos) {
      if (a < ult) continue;
      if (a > ult) frag.append(t.slice(ult, a));
      const m = document.createElement("mark");
      m.className = "resaltado-busqueda";
      m.textContent = t.slice(a, b);
      frag.append(m); marcas.push(m);
      ult = b;
    }
    if (ult < t.length) frag.append(t.slice(ult));
    nodo.parentElement.setAttribute("data-resaltado-padre", "");
    nodo.replaceWith(frag);
  }
  // Campos de texto (fichas, cartas, notas del mapa): se enmarcan en vez de marcar dentro.
  const campos = [...zona.querySelectorAll("input:not([type=checkbox]):not([type=file]), textarea")]
    .filter((c) => !c.closest(".oculto") && terminos.some((q) => norm(c.value).includes(q)));
  campos.forEach((c) => c.classList.add("campo-encontrado"));
  // Si lo encontrado está en una parte plegada de la ficha, que se abra antes de mirar qué se ve.
  zona.dispatchEvent(new CustomEvent("buscador:encontrado", { detail: { elementos: [...marcas, ...campos] } }));
  // Mejor el contenido abierto que la lista lateral.
  const visibles = [...marcas, ...campos].filter((x) => x.offsetParent !== null);
  const primero = visibles.find((x) => !x.closest(".lista-biblioteca")) || visibles[0];
  if (primero) {
    primero.scrollIntoView({ block: "center", behavior: "smooth" });
    primero.classList.add("resaltado-actual");
  } else if (intento < 4) {
    setTimeout(() => resaltarEnPagina(seccion, intento + 1), [150, 350, 700, 1200][intento]);
  }
}

function abrir(r) {
  if (!r) return;
  terminosAbiertos = norm($("buscador").value).split(/\s+/).filter(Boolean);
  cerrar();
  $("buscador").blur();
  if (r.grupo === "ir") {
    $("buscador").value = "";
    const accion = ACCIONES.find((a) => a.id === r.id);
    if (accion) accion.hacer(); else irA(r.id);
    return;
  }
  if (r.grupo !== "puente") anotarReciente(r);
  if (r.grupo === "mundo") ir("mundo", "mundo", r.id, { capa: r.enSecreto ? "secreto" : "publico" });
  else if (r.grupo === "personajes") ir("fichas", "personajes", r.id);
  else if (r.grupo === "biblioteca") ir("biblioteca", "biblioteca", r.id);
  else if (r.grupo === "adversarios") ir("biblioteca", "adversarios", r.id);
  else if (r.grupo === "mapa") ir("mapa", "mapa", r.id);
  else if (r.grupo === "puente") {
    if (r.aMundo) ir("mundo", "mundo", `puente:${r.id}`);
    else document.querySelector('.pestanas [data-seccion="puente"]')?.click();
  }
}

/* ---------- arranque ---------- */

async function cargarBase() {
  if (base || cargandoBase) return cargandoBase;
  cargandoBase = fetch(`datos/mapa-base.json?v=${VERSION}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => { if (d) base = { islas: d.islas, ciudades: d.ciudades, distritos: d.distritos }; if ($("buscador").value.trim()) pintar(); })
    .catch(() => {});
  return cargandoBase;
}

function escuchar(nombre) {
  onSnapshot(collection(db, nombre), (s) => {
    const nuevos = {};
    s.forEach((d) => { nuevos[d.id] = d.data(); });
    datos[nombre] = nuevos;
    if (!$("buscador-resultados").classList.contains("oculto")) pintar();
  }, () => {});
}

export function iniciarBuscador() {
  const entrada = $("buscador");
  const caja = $("buscador-resultados");
  ["mundo", "personajes", "biblioteca", "adversarios"].forEach(escuchar);
  onSnapshot(doc(db, "mapa", "capas"), (d) => { datos.mapa = d.exists() ? d.data() : null; }, () => {});
  alCambiarPuente(() => { if (!caja.classList.contains("oculto")) pintar(); });

  entrada.addEventListener("focus", () => { cargarBase(); pintar(); });
  entrada.addEventListener("input", () => { activo = entrada.value.trim() ? 0 : -1; pintar(); });
  entrada.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!resultados.length) return;
      activo = (activo + (e.key === "ArrowDown" ? 1 : -1) + resultados.length) % resultados.length;
      pintar();
    } else if (e.key === "Enter") {
      e.preventDefault();
      abrir(resultados[Math.max(activo, 0)]);
    } else if (e.key === "Escape") {
      if (entrada.value) { entrada.value = ""; activo = -1; pintar(); } else { cerrar(); entrada.blur(); }
    }
  });
  caja.addEventListener("mousedown", (e) => e.preventDefault()); // no perder el foco al pulsar
  caja.addEventListener("click", (e) => {
    const b = e.target.closest("[data-indice]");
    if (b) abrir(resultados[Number(b.dataset.indice)]);
  });
  entrada.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== entrada) cerrar(); }, 100));

  document.addEventListener("keydown", (e) => {
    const escribiendo = e.target.closest?.("input, textarea, select, [contenteditable='true']");
    if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !escribiendo)) {
      e.preventDefault();
      entrada.focus();
      entrada.select();
    }
  });
}

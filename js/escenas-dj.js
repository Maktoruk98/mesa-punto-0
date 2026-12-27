// Vista del DJ › Mis escenas › Escenas: el creador de escenas y las notas de partida.
// Una escena junta lo que necesitas para un momento de la partida: fondo o vídeo, música y efectos, los pasos
// del guion, enemigos y NPCs, botines, artículos del mundo y recursos. Aquí solo se prepara y se consulta:
// se lanza desde la Cabina (herramienta Escenas), cosa a cosa o con «Lanzar todo».
// Datos:
//   escenasDJ/{id}: { nombre, orden, actualizada, cajones: { visual, audio, guion, pjs, obj, mundo, rec } }
//     cada cosa: { id, tipo, nombre, auto, ... } — auto = entra con «Lanzar todo».
//       visual: { tipo: "fondo"|"video", url }           audio: { tipo: "musica"|"efecto", url }
//       guion:  { tipo: "paso", nombre }                  pjs:   { tipo: "enemigo", advId, cantidad } | { tipo: "npc", npcId }
//       obj:    { tipo: "botin", botinId }               mundo: { tipo: "articulo", articuloId }
//       rec:    { tipo: "nota", notaId } | { tipo: "enlace", url }
//   notasPartida/{id}: { texto, escena, en } — las que apuntas en la Cabina mientras juegas.
// Lee (sin cambiarlos): ambiente/biblioteca, adversarios, mundo, botines y notasDJ; los NPCs están en adversarios (js/npcs.js).
import { esPersona, tieneFicha, comoNpc, buscarNpc } from "./npcs.js";
import { auth, db, DJ_UID, escapar } from "./firebase.js";
import { htmlFoto } from "./foto-enemigo.js";
import { formatearFecha } from "./comun.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, onSnapshot, setDoc, deleteDoc, serverTimestamp, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const nuevoId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const sinTildes = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const CAJONES = [
  { k: "visual", t: "Visual", sub: "Fondo de la Mesa o vídeo a pantalla completa", auto: true, lanzable: true },
  { k: "audio", t: "Audio", sub: "Música en bucle o efectos de sonido", auto: true, lanzable: true },
  { k: "guion", t: "Guion y progreso", sub: "Lo que tiene que pasar. Solo lo ves tú", auto: false, lanzable: true },
  { k: "pjs", t: "Personajes", sub: "Los de Personajes › NPCs", auto: true, lanzable: true },
  { k: "obj", t: "Objetos y botín", sub: "Botines preparados en Objetos", auto: false, lanzable: true },
  { k: "mundo", t: "Del mundo", sub: "Artículos de Mundo, para consultarlos jugando", auto: false, lanzable: false },
  { k: "rec", t: "Recursos", sub: "Notas y enlaces, para consultarlos jugando", auto: false, lanzable: false }
];
export const vacia = () => Object.fromEntries(CAJONES.map((c) => [c.k, []]));

let escenas = {}, elegida = null, borrador = null, sucio = false, abierto = "", aviso = "", confirmarBorrar = false;
let bib = { sonidos: [], videos: [] }, adversarios = {}, articulos = {}, botines = {}, notas = {}, notasPartida = [];
let busqueda = "";
let filtroPjs = "todos";   // en el cajón de Personajes: todos | propios | manual

const tipoMedio = (url) => /\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(String(url)) || String(url).startsWith("data:image") ? "imagen" : "video";
const ordenadas = () => Object.entries(escenas).sort(([, a], [, b]) => (a.orden || 0) - (b.orden || 0) || String(a.nombre).localeCompare(String(b.nombre), "es"));

/* ---------- lo que se puede añadir a cada cajón ---------- */

// Los NPCs con nombre propio entran enseñando su foto; el resto, a pelear. Se cambia en cada escena con un botón.
const porNombre = ([, a], [, b]) => String(a.nombre).localeCompare(String(b.nombre), "es");
const opcionNpc = ([id, a]) => (esPersona(a) || !tieneFicha(a)
  ? { tipo: "npc", npcId: a.npcId || id, nombre: a.nombre, etq: "NPC" }
  : { tipo: "enemigo", advId: id, nombre: a.nombre, cantidad: 1, etq: "Enemigo" });
const entradaDe = (x) => Object.entries(adversarios).find(([id, a]) => (x.tipo === "enemigo" ? id === x.advId : id === x.npcId || a.npcId === x.npcId));
// El mismo NPC, cambiado de foto a combate o al revés. null si no tiene las dos cosas.
function alReves(x) {
  const e = entradaDe(x);
  if (!e || !tieneFicha(e[1])) return null;
  const { cantidad, advId, npcId, ...resto } = x;
  return x.tipo === "npc" ? { ...resto, tipo: "enemigo", advId: e[0], cantidad: 1 } : { ...resto, tipo: "npc", npcId: e[1].npcId || e[0] };
}

function opciones(k) {
  if (k === "visual") return bib.videos.map((v) => {
    const img = tipoMedio(v.url) === "imagen";
    return { tipo: img ? "fondo" : "video", nombre: v.nombre, url: v.url, etq: img ? "Fondo" : "Vídeo" };
  });
  if (k === "audio") return bib.sonidos.map((s) => ({ tipo: s.tipo === "musica" ? "musica" : "efecto", nombre: s.nombre, url: s.url, etq: s.tipo === "musica" ? "Música" : "Efecto" }));
  if (k === "pjs") return [
    ...Object.entries(adversarios).filter(([, a]) => a.origen !== "oficial").sort(porNombre).map(opcionNpc),
    ...Object.entries(adversarios).filter(([, a]) => a.origen === "oficial").sort(porNombre).map(opcionNpc)
  ];
  if (k === "obj") return Object.entries(botines).map(([id, b]) => ({ tipo: "botin", botinId: id, nombre: b.nombre || "Botín", etq: "Botín", extra: (b.objetos || []).map((o) => `${o.cantidad || 1} ${o.nombre}`).join(", ") }));
  if (k === "mundo") return Object.entries(articulos).sort(([, a], [, b]) => (a.orden || 0) - (b.orden || 0)).map(([id, a]) => ({ tipo: "articulo", articuloId: id, nombre: a.titulo || "Sin título", etq: "Artículo" }));
  if (k === "rec") return Object.entries(notas).filter(([, n]) => n.tipo === "nota").map(([id, n]) => ({ tipo: "nota", notaId: id, nombre: n.nombre || "Nota", etq: "Nota" }));
  return [];
}

// Foto y subtítulo de un enemigo o NPC, para las casillas.
const ICONO_PJ = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6"/></svg>';
function fichaPj(x) {
  if (x.tipo === "enemigo") { const a = adversarios[x.advId] || {}; return { foto: a.retrato || "", sub: [a.clase, a.tier ? `Tier ${a.tier}` : ""].filter(Boolean).join(" · ") || "Enemigo", datos: a.dificultad != null ? `Dif. ${a.dificultad} · Vida ${a.vida ?? "—"}` : "" }; }
  const n = buscarNpc(adversarios, x.npcId) || {};
  return { foto: n.imagen || "", sub: "NPC", datos: n.descripcion || "" };
}
const fotoPj = (f, cls = "obj-foto") => `<span class="${cls}">${f.foto ? `<img src="${escapar(f.foto)}" alt="" loading="lazy">` : ICONO_PJ}</span>`;

const ETQ = { fondo: "Fondo", video: "Vídeo", musica: "Música", efecto: "Efecto", paso: "Paso", enemigo: "Enemigo", npc: "NPC", botin: "Botín", articulo: "Artículo", nota: "Nota", enlace: "Enlace" };

// Lo que hay que crear en otra sección (con un enlace) o aquí mismo (con un formulario corto).
function htmlNuevo(k) {
  const ir = (s, t) => `<a class="esc-ir" href="#${s}">${t}</a>`;
  if (k === "visual") return `<form class="esc-nuevo" data-nuevo="visual">
      <input name="nombre" placeholder="Nombre del fondo (Callejón de noche)" aria-label="Nombre del fondo nuevo">
      ${htmlFoto('name="url"', "", "Subir imagen de fondo", 1280)}
      <button type="submit" class="pequeno">Añadir fondo</button></form>
    <p class="suave esc-nota">Los vídeos se suben en ${ir("multimedia", "Multimedia")} y luego salen aquí.</p>`;
  if (k === "audio") return `<p class="suave esc-nota">La música y los efectos se suben en ${ir("sonidos", "Multimedia › Sonidos")} y luego salen aquí.</p>`;
  if (k === "guion") return `<form class="esc-nuevo" data-nuevo="guion"><input name="nombre" placeholder="Qué tiene que pasar…" aria-label="Nuevo paso del guion" autocomplete="off"><button type="submit" class="pequeno">Añadir paso</button></form>`;
  if (k === "pjs") return `<form class="esc-nuevo" data-nuevo="npc">
      <input name="nombre" placeholder="Nombre del NPC nuevo" aria-label="Nombre del NPC nuevo">
      <input name="descripcion" placeholder="Quién es, en una línea (opcional)" aria-label="Quién es">
      ${htmlFoto('name="foto"', "", "Foto (opcional)", 640)}
      <button type="submit" class="pequeno">Crear NPC</button></form>
    <p class="suave esc-nota">Los que crees aquí quedan en ${ir("enemigos", "Personajes › NPCs")}, donde puedes ponerles ficha de combate.</p>`;
  if (k === "obj") return `<p class="suave esc-nota">Los botines se preparan en ${ir("objetos", "Objetos")} y luego salen aquí.</p>`;
  if (k === "mundo") return `<p class="suave esc-nota">Los artículos se escriben en ${ir("mundo", "Mundo")} y luego salen aquí.</p>`;
  if (k === "rec") return `<form class="esc-nuevo" data-nuevo="enlace">
      <input name="nombre" placeholder="Nombre del enlace" aria-label="Nombre del enlace">
      <input name="url" type="url" placeholder="https://…" aria-label="Dirección del enlace">
      <button type="submit" class="pequeno">Añadir enlace</button></form>
    <p class="suave esc-nota">Las notas se escriben en ${ir("notas", "Mis escenas › Notas")}.</p>`;
  return "";
}

/* ---------- pintar ---------- */

function resumen(e) {
  const c = e.cajones || {};
  const partes = CAJONES.map((x) => [x.t, (c[x.k] || []).length]).filter(([, n]) => n).map(([t, n]) => `${t}: ${n}`);
  return partes.length ? partes.join(" · ") : "Vacía, todavía sin preparar";
}

function htmlLista() {
  const l = ordenadas();
  return `<div class="esc-lista-cab"><h3>Escenas</h3><button type="button" class="principal pequeno" data-accion="nueva">+ Nueva escena</button></div>
    ${l.length ? `<ul class="lista-biblioteca esc-lista">${l.map(([id, e]) => `<li><button type="button" data-accion="elegir" data-id="${escapar(id)}" aria-current="${id === elegida}">
      <span>${escapar(e.nombre || "Escena sin nombre")}${id === elegida && sucio ? ' <small class="esc-sucio">· sin guardar</small>' : ""}</span>
      <span class="meta">${escapar(resumen(id === elegida && borrador ? borrador : e))}</span></button></li>`).join("")}</ul>`
    : '<p class="suave">Todavía no tienes escenas. Crea la primera y llénala con lo que vayas a necesitar.</p>'}`;
}

function htmlCosa(k, x, i) {
  const caj = CAJONES.find((c) => c.k === k);
  const det = x.tipo === "enemigo" ? ` ×${x.cantidad || 1}` : "";
  const mini = (x.tipo === "enemigo" || x.tipo === "npc") ? fotoPj(fichaPj(x), "esc-mini") : "";
  return `<li class="esc-cosa">
    ${mini}<span class="esc-etq">${escapar(ETQ[x.tipo] || "")}</span>
    <span class="esc-cosa-nombre">${escapar(x.nombre || "")}${det}</span>
    ${x.tipo === "enemigo" ? `<input type="number" min="1" max="12" value="${Number(x.cantidad) || 1}" data-cantidad="${i}" data-cajon="${k}" aria-label="Cuántos ${escapar(x.nombre)}">` : ""}
    ${k === "pjs" && alReves(x) ? `<button type="button" class="esc-chip" data-accion="al-reves" data-i="${i}" title="Pulsa para cambiarlo">${x.tipo === "npc" ? "Sale su foto" : "Entra a pelear"}</button>` : ""}
    ${caj.lanzable ? `<button type="button" class="esc-chip" data-accion="auto" data-cajon="${k}" data-i="${i}" aria-pressed="${!!x.auto}" title="Pulsa para cambiarlo">${x.auto ? "Entra con Lanzar todo" : "Lo saco a mano"}</button>` : ""}
    <button type="button" class="pequeno fantasma" data-accion="quitar" data-cajon="${k}" data-i="${i}" aria-label="Quitar ${escapar(x.nombre)}">×</button></li>`;
}

// Personajes: casillas con foto, como en Objetos y Enemigos. Se queda abierto para añadir varios.
function htmlSelectorPjs() {
  const f = sinTildes(busqueda);
  const todas = opciones("pjs");
  const enEscena = {};
  for (const x of borrador.cajones.pjs || []) { const c = entradaDe(x)?.[0]; enEscena[c] = (enEscena[c] || 0) + (x.tipo === "enemigo" ? Number(x.cantidad) || 1 : 1); }
  const ops = todas.map((o, j) => ({ ...o, j, f: fichaPj(o) }))
    .filter((o) => filtroPjs === "todos" || (filtroPjs === "propios") === (entradaDe(o)?.[1].origen !== "oficial"))
    .filter((o) => sinTildes(`${o.nombre} ${o.f.sub}`).includes(f));
  const nMios = todas.filter((o) => entradaDe(o)?.[1].origen !== "oficial").length;
  const filtros = [["todos", `Todos (${todas.length})`], ["propios", `Mis NPCs (${nMios})`], ["manual", `Del manual (${todas.length - nMios})`]];
  return `<div class="esc-selector">
    <div class="esc-pjs-barra">
      <input type="search" data-buscar-opcion placeholder="Buscar por nombre o tipo…" value="${escapar(busqueda)}" aria-label="Buscar NPCs">
      <div class="obj-filtros">${filtros.map(([id, t]) => `<button type="button" class="pequeno" data-accion="filtro-pjs" data-filtro="${id}" aria-pressed="${filtroPjs === id}">${t}</button>`).join("")}</div>
    </div>
    <p class="esc-sel-tit">Pulsa para añadir a la escena</p>
    ${ops.length ? `<div class="obj-casillas esc-pjs-casillas">${ops.slice(0, 60).map((o) => {
      const c = entradaDe(o)?.[0];
      return `<button type="button" class="obj-casilla" data-accion="poner" data-cajon="pjs" data-j="${o.j}" title="Añadir ${escapar(o.nombre)}">
        ${fotoPj(o.f)}<span>${escapar(o.nombre)}</span><small>${escapar(o.f.sub)}</small>
        ${o.f.datos ? `<small class="esc-pjs-datos">${escapar(o.f.datos)}</small>` : ""}
        ${enEscena[c] ? `<span class="marca en-mesa">En la escena ×${enEscena[c]}</span>` : ""}</button>`; }).join("")}</div>
      ${ops.length > 60 ? `<p class="suave esc-nota">Salen 60 de ${ops.length}. Usa el buscador para encontrar el resto.</p>` : ""}`
      : `<p class="suave">${todas.length ? "Nada coincide con la búsqueda." : "No hay nada todavía."}</p>`}
    <p class="esc-sel-tit">Nuevo</p>
    ${htmlNuevo("pjs")}
  </div>`;
}

function htmlSelector(k) {
  if (k === "pjs") return htmlSelectorPjs();
  const f = sinTildes(busqueda);
  const todas = opciones(k);
  const ops = todas.map((o, j) => ({ ...o, j })).filter((o) => sinTildes(o.nombre).includes(f));
  return `<div class="esc-selector">
    ${todas.length > 6 ? `<input type="search" data-buscar-opcion placeholder="Buscar…" value="${escapar(busqueda)}" aria-label="Buscar en lo que ya tienes">` : ""}
    ${k === "guion" ? "" : `<p class="esc-sel-tit">Lo que ya tienes</p>
    ${ops.length ? `<ul class="esc-opciones">${ops.slice(0, 40).map((o) => `<li><button type="button" data-accion="poner" data-cajon="${k}" data-j="${o.j}">
      <span class="esc-etq">${escapar(o.etq)}</span><span>${escapar(o.nombre)}${o.extra ? `<small class="suave"> ${escapar(o.extra)}</small>` : ""}</span></button></li>`).join("")}</ul>`
      : '<p class="suave">No hay nada todavía.</p>'}`}
    <p class="esc-sel-tit">${k === "guion" ? "Paso nuevo" : "Nuevo"}</p>
    ${htmlNuevo(k)}
  </div>`;
}

function htmlEditor() {
  if (!borrador) return `<div class="esc-vacio"><p>Elige una escena de la lista o crea una nueva.</p><p class="suave">Cada escena junta lo que vas a necesitar: fondo, música, guion, enemigos, botín y lo que quieras consultar. Luego la lanzas desde la Cabina.</p></div>`;
  const c = borrador.cajones;
  return `<div class="esc-editor-cab">
      <label class="esc-nombre"><span class="lbl-mini">Nombre de la escena</span><input id="esc-nombre" value="${escapar(borrador.nombre || "")}" placeholder="El callejón" autocomplete="off"></label>
    </div>
    <div class="esc-cajones">${CAJONES.map((caj) => `
      <section class="esc-cajon${abierto === caj.k && caj.k === "pjs" ? " esc-cajon-ancho" : ""}" aria-labelledby="esc-caj-${caj.k}">
        <header><h4 id="esc-caj-${caj.k}">${caj.t}</h4><p class="suave">${caj.sub}</p></header>
        ${(c[caj.k] || []).length ? `<ul class="esc-cosas">${c[caj.k].map((x, i) => htmlCosa(caj.k, x, i)).join("")}</ul>` : ""}
        <button type="button" class="pequeno esc-anadir" data-accion="abrir" data-cajon="${caj.k}" aria-expanded="${abierto === caj.k}">${abierto === caj.k ? "Cerrar" : caj.k === "guion" ? "Añadir paso" : "Añadir"}</button>
        ${abierto === caj.k ? htmlSelector(caj.k) : ""}
      </section>`).join("")}
    </div>
    <div class="esc-pie">
      <div>${confirmarBorrar ? `<span class="suave">Se borra la escena entera. </span><button type="button" class="peligro pequeno" data-accion="borrar">Sí, borrarla</button> <button type="button" class="pequeno fantasma" data-accion="no-borrar">No</button>` : '<button type="button" class="pequeno fantasma" data-accion="borrar">Borrar escena</button>'}</div>
      <div class="esc-guardar"><span class="suave" role="status">${escapar(aviso)}</span><button type="button" class="principal" data-accion="guardar" ${sucio ? "" : "disabled"}>Guardar escena</button></div>
    </div>`;
}

function htmlNotasPartida() {
  return `<h3>Notas de partida</h3>
    ${notasPartida.length ? `<ul class="esc-notas">${notasPartida.map((n) => `<li><div class="esc-notas-cab"><span class="suave">${escapar(n.escena || "Sin escena")} · ${n.en ? escapar(formatearFecha(n.en)) : "ahora"}</span>
      <button type="button" class="pequeno fantasma" data-accion="borrar-nota" data-id="${escapar(n.id)}" aria-label="Borrar nota">×</button></div><p>${escapar(n.texto)}</p></li>`).join("")}</ul>`
    : '<p class="suave">Aquí salen las notas que apuntes en la Cabina mientras juegas (herramienta Notas).</p>'}`;
}

function pintar() {
  const z = $("escenas-panel");
  if (!z) return;
  const act = document.activeElement;
  if (z.contains(act) && act.matches("#esc-nombre, .esc-nuevo input, [data-cantidad]")) { pintarLista(); return; }
  const scroll = z.querySelector(".esc-editor")?.scrollTop;
  z.innerHTML = `<div class="esc-rejilla">
      <aside class="panel esc-lista-caja" id="esc-lista">${htmlLista()}</aside>
      <div class="panel esc-editor">${htmlEditor()}</div>
    </div>
    <div class="panel esc-notas-caja">${htmlNotasPartida()}</div>`;
  if (scroll) z.querySelector(".esc-editor").scrollTop = scroll;
  if (act?.matches?.("[data-buscar-opcion]")) { const b = z.querySelector("[data-buscar-opcion]"); b?.focus(); b?.setSelectionRange(b.value.length, b.value.length); }
}
function pintarLista() { const l = $("esc-lista"); if (l) l.innerHTML = htmlLista(); const g = document.querySelector('#escenas-panel [data-accion="guardar"]'); if (g) g.disabled = !sucio; }

/* ---------- acciones ---------- */

function marcar() { sucio = true; aviso = ""; confirmarBorrar = false; }

async function guardar() {
  if (!elegida || !borrador) return;
  const datos = { nombre: (borrador.nombre || "").trim() || "Escena sin nombre", orden: borrador.orden ?? Date.now(), cajones: borrador.cajones, actualizada: serverTimestamp() };
  try { await setDoc(doc(db, "escenasDJ", elegida), datos); sucio = false; aviso = "Escena guardada"; }
  catch { aviso = "No se ha podido guardar. Inténtalo otra vez."; }
  pintar();
}

async function elegir(id) {
  if (sucio) await guardar();
  elegida = id; abierto = ""; busqueda = ""; confirmarBorrar = false; aviso = "";
  const e = escenas[id];
  borrador = e ? { nombre: e.nombre || "", orden: e.orden, cajones: { ...vacia(), ...structuredClone(e.cajones || {}) } } : null;
  sucio = false;
  pintar();
}

async function nueva() {
  if (sucio) await guardar();
  const id = nuevoId("esc");
  elegida = id; abierto = ""; aviso = "";
  borrador = { nombre: "Escena nueva", orden: Date.now(), cajones: vacia() };
  sucio = true;
  pintar();
  const n = $("esc-nombre"); n?.focus(); n?.select();
}

function poner(k, x) {
  const caj = CAJONES.find((c) => c.k === k);
  const cosa = { id: nuevoId("c"), ...x, auto: caj.auto };
  delete cosa.etq; delete cosa.extra; delete cosa.j;
  borrador.cajones[k] = [...borrador.cajones[k], cosa];
  marcar();
}

async function crearNpc(nombre, descripcion, foto) {
  const id = nuevoId("npc");
  const a = { nombre, quien: descripcion, retrato: foto || "", clase: "", tier: 1, rasgos: [], tipo: "adversario", origen: "propio", editado: false };
  try {
    await setDoc(doc(db, "adversarios", id), { ...a, actualizado: serverTimestamp() });
    adversarios[id] = a;
    return comoNpc(id, a);
  } catch { aviso = "No se ha podido crear el NPC."; return null; }
}

function enlazar() {
  const z = $("escenas-panel");
  z.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button[data-accion]");
    if (!b) return;
    const d = b.dataset, k = d.cajon;
    if (d.accion === "nueva") return nueva();
    if (d.accion === "elegir") return elegir(d.id);
    if (!borrador) return;
    if (d.accion === "abrir") { abierto = abierto === k ? "" : k; busqueda = ""; }
    else if (d.accion === "poner") {
      const o = opciones(k)[Number(d.j)];
      const ya = o.tipo === "enemigo" && borrador.cajones[k].find((x) => x.tipo === "enemigo" && x.advId === o.advId);
      if (ya) { ya.cantidad = Math.min(12, (Number(ya.cantidad) || 1) + 1); marcar(); } else poner(k, o);
      if (k !== "pjs") abierto = "";
    }
    else if (d.accion === "filtro-pjs") filtroPjs = d.filtro;
    else if (d.accion === "quitar") { borrador.cajones[k].splice(Number(d.i), 1); marcar(); }
    else if (d.accion === "auto") { const x = borrador.cajones[k][Number(d.i)]; x.auto = !x.auto; marcar(); }
    else if (d.accion === "guardar") return guardar();
    else if (d.accion === "borrar") {
      if (!confirmarBorrar) confirmarBorrar = true;
      else {
        const id = elegida;
        elegida = null; borrador = null; sucio = false; confirmarBorrar = false;
        if (escenas[id]) await deleteDoc(doc(db, "escenasDJ", id)).catch(() => { aviso = "No se ha podido borrar."; });
      }
    } else if (d.accion === "al-reves") {
      const nuevo = alReves(borrador.cajones.pjs[Number(d.i)]);
      if (nuevo) { borrador.cajones.pjs = borrador.cajones.pjs.map((x, i) => (i === Number(d.i) ? nuevo : x)); marcar(); }
    } else if (d.accion === "no-borrar") confirmarBorrar = false;
    else if (d.accion === "borrar-nota") { await deleteDoc(doc(db, "notasPartida", d.id)).catch(() => {}); return; }
    pintar();
  });
  z.addEventListener("input", (ev) => {
    const t = ev.target;
    if (t.id === "esc-nombre" && borrador) { borrador.nombre = t.value; marcar(); pintarLista(); }
    else if (t.matches("[data-cantidad]") && borrador) {
      const x = borrador.cajones[t.dataset.cajon][Number(t.dataset.cantidad)];
      x.cantidad = Math.max(1, Math.min(12, Number(t.value) || 1)); marcar(); pintarLista();
    } else if (t.matches("[data-buscar-opcion]")) { busqueda = t.value; pintar(); }
  });
  z.addEventListener("submit", async (ev) => {
    const f = ev.target.closest("form[data-nuevo]");
    if (!f || !borrador) return;
    ev.preventDefault();
    const datos = Object.fromEntries(new FormData(f));
    const tipo = f.dataset.nuevo;
    const nombre = String(datos.nombre || "").trim();
    if (tipo === "guion") { if (!nombre) return; poner("guion", { tipo: "paso", nombre }); pintar(); document.querySelector('#escenas-panel form[data-nuevo="guion"] input')?.focus(); return; }
    if (tipo === "visual") { if (!datos.url) { aviso = "Elige una imagen para el fondo."; return pintar(); } poner("visual", { tipo: "fondo", nombre: nombre || "Fondo", url: datos.url }); }
    else if (tipo === "enlace") { const url = String(datos.url || "").trim(); if (!/^https?:\/\//.test(url)) { aviso = "Pon una dirección que empiece por https://"; return pintar(); } poner("rec", { tipo: "enlace", nombre: nombre || url, url }); }
    else if (tipo === "npc") { if (!nombre) return; const n = await crearNpc(nombre, String(datos.descripcion || "").trim(), datos.foto); if (n) poner("pjs", { tipo: "npc", npcId: n.id, nombre: n.nombre }); }
    abierto = ""; pintar();
  });
  // Las secciones a las que mandan los enlaces «Nuevo».
  z.addEventListener("click", (ev) => {
    const a = ev.target.closest("a.esc-ir");
    if (!a) return;
    ev.preventDefault();
    document.querySelector(`#secciones [data-seccion="${a.getAttribute("href").slice(1)}"]`)?.click();
  });
  window.addEventListener("beforeunload", (ev) => { if (sucio) { ev.preventDefault(); ev.returnValue = ""; } });
}

/* ---------- datos ---------- */

function iniciar() {
  if (!$("escenas-panel")) return;
  enlazar();
  pintar();
  const repintar = () => { if (!sucio || !document.querySelector("#escenas-panel :focus")) pintar(); };
  onSnapshot(collection(db, "escenasDJ"), (s) => {
    escenas = {}; s.forEach((d) => { escenas[d.id] = d.data(); });
    if (elegida && !escenas[elegida] && !sucio) { elegida = null; borrador = null; }
    pintar();
  }, () => { aviso = "No se han podido cargar las escenas."; pintar(); });
  onSnapshot(doc(db, "ambiente", "biblioteca"), (s) => { const d = s.exists() ? s.data() : {}; bib = { sonidos: d.sonidos || [], videos: d.videos || [] }; repintar(); }, () => {});
  onSnapshot(collection(db, "adversarios"), (s) => { adversarios = {}; s.forEach((d) => { adversarios[d.id] = d.data(); }); repintar(); }, () => {});
  onSnapshot(collection(db, "mundo"), (s) => { articulos = {}; s.forEach((d) => { articulos[d.id] = d.data(); }); repintar(); }, () => {});
  onSnapshot(collection(db, "botines"), (s) => { botines = {}; s.forEach((d) => { botines[d.id] = d.data(); }); repintar(); }, () => {});
  onSnapshot(collection(db, "notasDJ"), (s) => { notas = {}; s.forEach((d) => { notas[d.id] = d.data(); }); repintar(); }, () => {});
  onSnapshot(query(collection(db, "notasPartida"), orderBy("en", "desc"), limit(60)), (s) => { notasPartida = s.docs.map((d) => ({ id: d.id, ...d.data() })); repintar(); }, () => {});
}

let iniciado = false;
onAuthStateChanged(auth, (u) => {
  if (!u || u.uid !== DJ_UID || iniciado) return;
  iniciado = true;
  iniciar();
});

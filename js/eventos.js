// Eventos: carpetas de adversarios preparados para un encuentro concreto
// (p. ej. «Encuentro de los furgones, fase 1»).
// eventos/{id}: { nombre, color, descripcion, orden, adversarios: [{ uid, advId, datos }], actualizado }
//   datos = copia del adversario de la Biblioteca: se puede editar sin tocar el original.
// Se preparan en Biblioteca › Eventos y se usan en La mesa con el botón «Adversarios».
import { db, escapar, formatearTexto } from "./firebase.js";
import { htmlFoto } from "./foto-enemigo.js";
import { introducirEnMesa } from "./escena-dj.js";
import {
  collection, doc, onSnapshot, setDoc, deleteDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const COLORES = ["#e53935", "#fb8c00", "#fdd835", "#43a047", "#00897b", "#1e88e5", "#8e24aa", "#d81b60", "#6d4c41", "#546e7a"];
const ALCANCES = ["Cuerpo a cuerpo", "Muy cercana", "Cercana", "Lejana", "Muy lejana"];
const TIPOS_RASGO = ["Pasivo", "Acción", "Reacción"];

let eventos = {};
let adversarios = {};
let actual = null;          // id del evento abierto ("" = nuevo)
let vista = "lista";        // lista | evento | editar-evento | elegir | editar-adv
let editandoUid = null;     // adversario del evento que se está editando
let busqueda = "";
let confirmar = null;       // acción pendiente de confirmar
let mesaAbierto = {};       // eventos desplegados en el panel de La mesa

const nuevoId = () => `ev-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const nuevoUid = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ordenados = () => Object.entries(eventos).sort(([, a], [, b]) => (a.orden || 0) - (b.orden || 0) || (a.nombre || "").localeCompare(b.nombre || "", "es"));

async function guardarEvento(id, datos) {
  await setDoc(doc(db, "eventos", id), { ...datos, actualizado: serverTimestamp() });
}

function resumenAtaque(at = {}) {
  return [at.modificador, at.nombre, at.alcance, at.dano].filter(Boolean).join(" · ") || "—";
}

/* ---------- Biblioteca › Eventos ---------- */

function pintar() {
  const zona = $("ev-zona");
  if (!zona) return;
  if (vista === "lista") zona.innerHTML = htmlLista();
  else if (vista === "editar-evento") zona.innerHTML = htmlFormEvento();
  else if (vista === "evento") zona.innerHTML = htmlEvento();
  else if (vista === "elegir") zona.innerHTML = htmlElegir();
  else if (vista === "editar-adv") zona.innerHTML = htmlFormAdv();
  if (vista === "elegir") $("ev-buscar")?.focus();
}

function htmlLista() {
  const lista = ordenados();
  return `
    <div class="ev-cab">
      <div><h2 style="margin:0;font-size:18px">Cajones</h2>
      <p class="suave" style="margin:2px 0 0;font-size:13px">Cada cajón es un combate preparado. En La mesa los tienes en el botón «Adversarios».</p></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${yaCargado() || cargando ? "" : `<button type="button" class="pequeno" data-ev="cargar-oneshot">${sinFoto() ? "Poner fotos a los enemigos del one-shot" : "Cargar combates del one-shot"}</button>`}
      <button type="button" class="principal pequeno" data-ev="nuevo">Nuevo cajón</button></div>
    </div>
    <div class="ev-rejilla">${lista.length ? lista.map(([id, e]) => `
      <button type="button" class="ev-carpeta" data-ev="abrir" data-id="${escapar(id)}" style="--c:${escapar(e.color || COLORES[5])}">
        <span class="ev-carpeta-nombre">${escapar(e.nombre || "Sin nombre")}</span>
        ${e.descripcion ? `<span class="ev-carpeta-desc">${escapar(e.descripcion)}</span>` : ""}
        <span class="ev-carpeta-meta">${(e.adversarios || []).length} adversario${(e.adversarios || []).length === 1 ? "" : "s"}</span>
      </button>`).join("") : '<p class="suave" style="margin:0">Todavía no hay cajones. Crea el primero con «Nuevo cajón».</p>'}
    </div>`;
}

function htmlFormEvento() {
  const e = actual ? eventos[actual] || {} : {};
  const color = e.color || COLORES[5];
  return `
    <form class="formulario ev-form" data-form="evento" novalidate>
      <div class="adv-nav"><button type="button" data-ev="volver">← ${actual ? "Volver al cajón" : "Volver a los cajones"}</button></div>
      <h3 style="margin:0">${actual ? "Editar cajón" : "Nuevo cajón"}</h3>
      <label>Nombre<input name="nombre" value="${escapar(e.nombre || "")}" placeholder="Encuentro de los furgones, fase 1" autocomplete="off" required></label>
      <div class="mapa-campo"><span class="suave" style="font-size:12px">Color</span>
        <div class="mapa-colores">${COLORES.map((c) => `<label class="ev-color" style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === color ? "checked" : ""}><span aria-label="Color ${c}"></span></label>`).join("")}</div>
      </div>
      <label>Descripción (opcional)<textarea name="descripcion" rows="3">${escapar(e.descripcion || "")}</textarea></label>
      <p class="error" id="ev-error" role="alert"></p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="submit" class="principal">Guardar</button>
        <button type="button" data-ev="volver">Cancelar</button>
      </div>
    </form>`;
}

const ICONO_ADV = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6"/></svg>';
const fotoAdv = (d) => `<span class="ev-foto">${d.retrato ? `<img src="${escapar(d.retrato)}" alt="" loading="lazy">` : ICONO_ADV}</span>`;

// En La mesa, solo los números y los nombres de los rasgos.
function htmlResumen(d) {
  return `
      <div class="ev-adv-datos"><span>Dif. ${escapar(d.dificultad ?? "—")}</span><span>Umbrales ${escapar(d.umbralMayor ?? "—")}/${escapar(d.umbralSevero ?? "—")}</span><span>Vida ${escapar(d.vida ?? "—")}</span><span>Estrés ${escapar(d.estres ?? "—")}</span></div>
      <p class="ev-adv-ataque">${escapar(resumenAtaque(d.ataque))}</p>
      ${(d.rasgos || []).length ? `<p class="suave ev-adv-rasgos">${(d.rasgos || []).map((r) => escapar(r.nombre)).join(" · ")}</p>` : ""}`;
}

// En el cajón, la ficha entera y seguida, con el mismo orden que los adversarios del Manual.
function htmlBloque(d) {
  const at = d.ataque || {};
  const umbrales = d.umbralMayor == null && d.umbralSevero == null ? "ninguno" : `${d.umbralMayor ?? "—"}/${d.umbralSevero ?? "—"}`;
  const ataque = [at.modificador, [at.nombre, at.alcance].filter(Boolean).join(": "), at.dano].filter(Boolean).join(" | ");
  return `<div class="ev-bloque">
        ${d.descripcion ? formatearTexto(d.descripcion) : ""}
        ${d.motivos ? `<p><strong>Motivos y tácticas.</strong> ${escapar(d.motivos)}</p>` : ""}
        <p>Dificultad: ${escapar(d.dificultad ?? "—")} | Umbrales: ${escapar(umbrales)} | PV: ${escapar(d.vida ?? "—")} | Estrés: ${escapar(d.estres ?? "—")}</p>
        <p>ATK: ${escapar(ataque || "—")}</p>
        ${d.experiencias ? `<p>Experiencia: ${escapar(d.experiencias)}</p>` : ""}
        ${(d.rasgos || []).map((r) => formatearTexto(`**${r.nombre}${r.tipo ? ` (${r.tipo === "Pasivo" ? "Pasiva" : r.tipo})` : ""}.** ${r.texto || ""}`)).join("")}
      </div>`;
}

function htmlAdvEvento(a, enMesa = false) {
  const d = a.datos || {};
  return `
    <article class="ev-adv">
      <header class="ev-adv-cab">${fotoAdv(d)}<span><strong>${escapar(d.nombre || "Sin nombre")}</strong><span class="suave">${escapar([d.clase, `Tier ${d.tier ?? 1}`].filter(Boolean).join(" · "))}</span></span></header>
      ${enMesa ? htmlResumen(d) : htmlBloque(d)}
      <div class="ev-adv-botones">
        <button type="button" class="pequeno principal" data-ev="${enMesa ? "mesa-uno" : "a-mesa"}" data-uid="${escapar(a.uid)}">A la mesa</button>
        ${enMesa ? "" : `<button type="button" class="pequeno" data-ev="editar-adv" data-uid="${escapar(a.uid)}">Editar</button>
        <button type="button" class="pequeno" data-ev="duplicar-adv" data-uid="${escapar(a.uid)}">Duplicar</button>
        <button type="button" class="pequeno fantasma" data-ev="quitar-adv" data-uid="${escapar(a.uid)}">${confirmar === `quitar:${a.uid}` ? "Pulsa otra vez" : "Quitar"}</button>`}
      </div>
    </article>`;
}

function htmlEvento() {
  const e = eventos[actual];
  if (!e) { vista = "lista"; return htmlLista(); }
  const lista = e.adversarios || [];
  return `
    <div class="adv-nav"><button type="button" data-ev="lista">← Volver a los cajones</button></div>
    <div class="ev-cab ev-cab-evento" style="--c:${escapar(e.color || COLORES[5])}">
      <div><h2 style="margin:0;font-size:20px">${escapar(e.nombre || "Sin nombre")}</h2>
      ${e.descripcion ? `<div class="suave ev-desc">${formatearTexto(e.descripcion)}</div>` : ""}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" class="pequeno" data-ev="editar-evento">Editar cajón</button>
        <button type="button" class="pequeno fantasma" data-ev="borrar-evento">${confirmar === "borrar-evento" ? "Pulsa otra vez para borrar" : "Borrar cajón"}</button>
      </div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <button type="button" class="principal pequeno" data-ev="elegir">Añadir adversario</button>
      ${lista.length ? '<button type="button" class="pequeno" data-ev="todo-a-mesa">Meter todo el cajón en la mesa</button>' : ""}
      <span id="ev-estado" class="suave" role="status" style="font-size:13px"></span>
    </div>
    <div class="ev-advs">${lista.length ? lista.map((a) => htmlAdvEvento(a)).join("") : '<p class="suave" style="margin:0">Este cajón aún no tiene adversarios. Pulsa «Añadir adversario» y elígelos de la Biblioteca.</p>'}</div>
    <p class="suave" style="font-size:12px;margin:0">Cada adversario del cajón es una copia: si lo editas aquí, el original de la Biblioteca no cambia.</p>`;
}

function htmlElegir() {
  const q = busqueda.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const lista = Object.entries(adversarios)
    .filter(([, a]) => a.vida != null)
    .filter(([, a]) => !q || `${a.nombre} ${a.nombreOriginal || ""} ${a.clase || ""}`.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").includes(q))
    .sort(([, a], [, b]) => (b.sugerenciaUrbana ? 1 : 0) - (a.sugerenciaUrbana ? 1 : 0) || a.nombre.localeCompare(b.nombre, "es"));
  return `
    <div class="adv-nav"><button type="button" data-ev="volver-evento">← Volver al cajón</button></div>
    <h3 style="margin:0">Añadir a «${escapar(eventos[actual]?.nombre || "")}»</h3>
    <label>Buscar<input id="ev-buscar" value="${escapar(busqueda)}" placeholder="Nombre o tipo…" autocomplete="off"></label>
    <p class="suave" style="font-size:12px;margin:0">Pulsa un adversario para añadir una copia al cajón. Puedes añadir el mismo varias veces.</p>
    <div class="adv-rejilla">${lista.map(([id, a]) => `
      <button type="button" class="adv-celda${a.sugerenciaUrbana ? " urbano" : ""}" data-ev="anadir" data-id="${escapar(id)}">
        ${fotoAdv(a)}
        <span class="adv-celda-nombre">${escapar(a.nombre)}</span>
        <span class="adv-celda-meta">${escapar(a.clase || "")} · Tier ${escapar(a.tier ?? 1)}</span>
        <span class="adv-celda-datos"><span>Dif. ${escapar(a.dificultad ?? "—")}</span><span>Vida ${escapar(a.vida ?? "—")}</span></span>
        <span class="adv-celda-marcas">${a.sugerenciaUrbana ? '<span class="marca urbana">Urbano</span>' : ""}</span>
      </button>`).join("") || '<p class="suave">Ningún adversario coincide.</p>'}</div>
    <p id="ev-estado" class="aviso" role="status"></p>`;
}

const campo = (etq, nombre, valor, tipo = "text", extra = "") =>
  `<label>${etq}<input name="${nombre}" type="${tipo}" value="${escapar(valor ?? "")}" autocomplete="off" ${extra}></label>`;

function htmlFormAdv() {
  const a = (eventos[actual]?.adversarios || []).find((x) => x.uid === editandoUid);
  if (!a) { vista = "evento"; return htmlEvento(); }
  const d = a.datos || {};
  const at = d.ataque || {};
  return `
    <form class="formulario" data-form="adv" novalidate>
      <div class="adv-nav"><button type="button" data-ev="volver-evento">← Volver al cajón</button></div>
      <h3 style="margin:0">Editar en este cajón</h3>
      <p class="suave" style="margin:0;font-size:13px">Solo cambia la copia de «${escapar(eventos[actual]?.nombre || "")}». El original de la Biblioteca se queda igual.</p>
      <div class="rejilla-2">${campo("Nombre", "nombre", d.nombre)}${campo("Tipo", "clase", d.clase)}</div>
      <label>Descripción<textarea name="descripcion" rows="2">${escapar(d.descripcion || "")}</textarea></label>
      ${htmlFoto('name="retrato"', d.retrato)}
      ${campo("Motivos y tácticas", "motivos", d.motivos)}
      <div class="rejilla-3">
        ${campo("Dificultad", "dificultad", d.dificultad, "number", 'min="1" max="30"')}
        ${campo("Umbral Mayor", "umbralMayor", d.umbralMayor, "number", 'min="0" max="60"')}
        ${campo("Umbral Severo", "umbralSevero", d.umbralSevero, "number", 'min="0" max="80"')}
        ${campo("Vida", "vida", d.vida, "number", 'min="1" max="30"')}
        ${campo("Estrés", "estres", d.estres, "number", 'min="0" max="20"')}
      </div>
      <fieldset><legend>Ataque</legend><div class="rejilla-3">
        ${campo("Modificador", "atMod", at.modificador, "text", 'placeholder="+2"')}
        ${campo("Arma", "atNombre", at.nombre, "text", 'placeholder="Pistola de pelotas de goma"')}
        <label>Alcance<select name="atAlcance">${ALCANCES.map((x) => `<option ${x === (at.alcance || "Cuerpo a cuerpo") ? "selected" : ""}>${x}</option>`).join("")}</select></label>
        ${campo("Daño", "atDano", at.dano, "text", 'placeholder="1d6+1 físico"')}
      </div></fieldset>
      ${campo("Experiencias", "experiencias", d.experiencias)}
      <fieldset><legend>Rasgos</legend>
        <div class="formulario" id="ev-rasgos">${(d.rasgos || []).map((r, i) => htmlRasgo(r, i)).join("")}</div>
        <button type="button" class="pequeno" data-ev="anadir-rasgo">Añadir rasgo</button>
      </fieldset>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="submit" class="principal">Guardar</button>
        <button type="button" data-ev="volver-evento">Cancelar</button>
      </div>
    </form>`;
}

function htmlRasgo(r, i) {
  return `<div class="adv-rasgo-edit" data-rasgo="${i}">
    <div class="rejilla-2">
      <label>Nombre<input data-r="nombre" value="${escapar(r.nombre || "")}" autocomplete="off"></label>
      <label>Tipo<select data-r="tipo">${TIPOS_RASGO.map((t) => `<option ${t === r.tipo ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    </div>
    <label>Texto<textarea data-r="texto" rows="3">${escapar(r.texto || "")}</textarea></label>
    <button type="button" class="fantasma pequeno" data-ev="quitar-rasgo">Quitar rasgo</button>
  </div>`;
}

function leerFormAdv(form, base) {
  const f = new FormData(form);
  const num = (k) => { const v = String(f.get(k) ?? "").trim(); return v === "" ? null : Number(v); };
  const txt = (k) => String(f.get(k) ?? "").trim();
  const rasgos = [...form.querySelectorAll(".adv-rasgo-edit")].map((b) => ({
    nombre: b.querySelector('[data-r="nombre"]').value.trim(),
    tipo: b.querySelector('[data-r="tipo"]').value,
    texto: b.querySelector('[data-r="texto"]').value.trim()
  })).filter((r) => r.nombre || r.texto);
  return {
    ...base,
    nombre: txt("nombre") || base.nombre, retrato: txt("retrato"), clase: txt("clase"), descripcion: txt("descripcion"), motivos: txt("motivos"),
    dificultad: num("dificultad"), umbralMayor: num("umbralMayor"), umbralSevero: num("umbralSevero"),
    vida: num("vida"), estres: num("estres"),
    ataque: { modificador: txt("atMod"), nombre: txt("atNombre"), alcance: txt("atAlcance"), dano: txt("atDano") },
    experiencias: txt("experiencias") || null, rasgos
  };
}

async function aMesa(eventoId, uid, estadoId) {
  const e = eventos[eventoId];
  const a = (e?.adversarios || []).find((x) => x.uid === uid);
  if (!a) return;
  const nombres = await introducirEnMesa(`ev:${eventoId}:${uid}`, a.datos || {}, 1);
  const estado = $(estadoId);
  if (estado) estado.textContent = `A la mesa: ${nombres.join(", ")}.`;
}

async function todoAMesa(eventoId, estadoId) {
  const e = eventos[eventoId];
  const nombres = [];
  for (const a of e?.adversarios || []) nombres.push(...await introducirEnMesa(`ev:${eventoId}:${a.uid}`, a.datos || {}, 1));
  const estado = $(estadoId);
  if (estado) estado.textContent = nombres.length ? `A la mesa: ${nombres.join(", ")}.` : "";
}

// Mete los adversarios del one-shot (datos/combates-oneshot.json) en la Biblioteca y en el cajón
// «OneShot - Encuentro de los furgones» (si ya existe, se añaden a lo que tenga). No pisa nada.
const simple = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
const FOTOS = { "adv-p0-agente-patrulla": "agente-patrulla", "adv-p0-antidisturbios": "antidisturbios", "adv-p0-tirador": "tirador", "adv-p0-sargento": "sargento" };
const sinFoto = () => Object.keys(FOTOS).some((id) => adversarios[id] && !adversarios[id].retrato)
  || Object.values(eventos).some((e) => (e.adversarios || []).some((a) => FOTOS[a.advId] && !a.datos?.retrato));
const yaCargado = () => Object.values(eventos).some((e) => (e.adversarios || []).some((a) => a.uid === "p0f1a")) && !sinFoto();
let cargando = false;
async function cargarOneshot() {
  if (cargando) return;
  cargando = true;
  try {
    const p = await (await fetch("datos/combates-oneshot.json", { cache: "no-store" })).json();
    const porId = {};
    for (const { id, ...d } of p.adversarios) {
      porId[id] = adversarios[id] ? { ...adversarios[id], retrato: adversarios[id].retrato || d.retrato } : d;
      if (!adversarios[id]) await setDoc(doc(db, "adversarios", id), { ...d, origen: "propio", editado: false, actualizado: serverTimestamp() });
      else if (!adversarios[id].retrato && d.retrato) await setDoc(doc(db, "adversarios", id), { retrato: d.retrato }, { merge: true });
    }
    // Les pone la foto a las copias que ya estaban en cualquier cajón.
    for (const [eid, e] of Object.entries(eventos)) {
      if (!(e.adversarios || []).some((a) => FOTOS[a.advId] && !a.datos?.retrato)) continue;
      const lista = e.adversarios.map((a) => FOTOS[a.advId] && !a.datos?.retrato ? { ...a, datos: { ...a.datos, retrato: `img/enemigos/${FOTOS[a.advId]}.webp` } } : a);
      eventos[eid] = { ...e, adversarios: lista };
      await guardarEvento(eid, eventos[eid]);
    }
    for (const c of p.cajones) {
      const [id, previo] = Object.entries(eventos).find(([, e]) => simple(e.nombre) === simple(c.nombre)) || [nuevoId(), null];
      const tiene = new Set((previo?.adversarios || []).map((a) => a.uid));
      const nuevos = c.adversarios.filter((a) => !tiene.has(a.uid)).map(({ uid, advId }) => { const { actualizado, ...datos } = porId[advId]; return { uid, advId, datos }; });
      const base = previo ? { ...previo, descripcion: previo.descripcion || c.descripcion } : { ...c, adversarios: [] };
      await guardarEvento(id, { ...base, adversarios: [...(base.adversarios || []), ...nuevos] });
    }
  } catch { alert("No se han podido cargar los combates. Revisa la conexión."); }
  cargando = false;
}

async function alPulsar(e) {
  const b = e.target.closest("[data-ev]");
  if (!b) return;
  const accion = b.dataset.ev;
  const ev = eventos[actual];
  if (accion !== "quitar-adv" && accion !== "borrar-evento") confirmar = null;
  if (accion === "cargar-oneshot") { b.disabled = true; await cargarOneshot(); return; }
  if (accion === "nuevo") { actual = ""; vista = "editar-evento"; }
  else if (accion === "abrir") { actual = b.dataset.id; vista = "evento"; }
  else if (accion === "lista") { actual = null; vista = "lista"; }
  else if (accion === "volver") vista = actual ? "evento" : "lista";
  else if (accion === "volver-evento") vista = "evento";
  else if (accion === "editar-evento") vista = "editar-evento";
  else if (accion === "elegir") { busqueda = ""; vista = "elegir"; }
  else if (accion === "borrar-evento") {
    if (confirmar !== "borrar-evento") { confirmar = "borrar-evento"; pintar(); return; }
    confirmar = null;
    await deleteDoc(doc(db, "eventos", actual)).catch(() => {});
    delete eventos[actual]; actual = null; vista = "lista";
  } else if (accion === "anadir") {
    const base = adversarios[b.dataset.id];
    if (!base || !ev) return;
    const { actualizado, ...datos } = base;
    const lista = [...(ev.adversarios || []), { uid: nuevoUid(), advId: b.dataset.id, datos }];
    ev.adversarios = lista;
    await guardarEvento(actual, ev).catch(() => {});
    const estado = $("ev-estado");
    if (estado) estado.textContent = `Añadido: ${base.nombre}. Ya hay ${lista.length} en el cajón.`;
    return;
  } else if (accion === "editar-adv") { editandoUid = b.dataset.uid; vista = "editar-adv"; }
  else if (accion === "duplicar-adv") {
    const i = (ev.adversarios || []).findIndex((x) => x.uid === b.dataset.uid);
    if (i < 0) return;
    const copia = JSON.parse(JSON.stringify(ev.adversarios[i]));
    copia.uid = nuevoUid();
    ev.adversarios.splice(i + 1, 0, copia);
    await guardarEvento(actual, ev).catch(() => {});
  } else if (accion === "quitar-adv") {
    if (confirmar !== `quitar:${b.dataset.uid}`) { confirmar = `quitar:${b.dataset.uid}`; pintar(); return; }
    confirmar = null;
    ev.adversarios = (ev.adversarios || []).filter((x) => x.uid !== b.dataset.uid);
    await guardarEvento(actual, ev).catch(() => {});
  } else if (accion === "a-mesa") { b.disabled = true; await aMesa(actual, b.dataset.uid, "ev-estado"); b.disabled = false; return; }
  else if (accion === "todo-a-mesa") { b.disabled = true; await todoAMesa(actual, "ev-estado"); b.disabled = false; return; }
  else if (accion === "anadir-rasgo") {
    const zona = $("ev-rasgos");
    zona.insertAdjacentHTML("beforeend", htmlRasgo({ nombre: "", tipo: "Acción", texto: "" }, zona.children.length));
    return;
  } else if (accion === "quitar-rasgo") { b.closest(".adv-rasgo-edit")?.remove(); return; }
  pintar();
}

async function alEnviar(e) {
  e.preventDefault();
  const form = e.target;
  if (form.dataset.form === "evento") {
    const f = new FormData(form);
    const nombre = String(f.get("nombre") || "").trim();
    if (!nombre) { $("ev-error").textContent = "Ponle un nombre al cajón."; return; }
    const id = actual || nuevoId();
    const previo = eventos[id] || { adversarios: [], orden: Date.now() };
    const datos = { ...previo, nombre, color: String(f.get("color") || COLORES[5]), descripcion: String(f.get("descripcion") || "").trim() };
    try { await guardarEvento(id, datos); } catch { $("ev-error").textContent = "No se ha podido guardar. Revisa la conexión."; return; }
    eventos[id] = datos; actual = id; vista = "evento";
  } else if (form.dataset.form === "adv") {
    const ev = eventos[actual];
    const i = (ev?.adversarios || []).findIndex((x) => x.uid === editandoUid);
    if (i < 0) return;
    ev.adversarios[i] = { ...ev.adversarios[i], datos: leerFormAdv(form, ev.adversarios[i].datos || {}) };
    await guardarEvento(actual, ev).catch(() => {});
    vista = "evento";
  }
  pintar();
}

/* ---------- La mesa › Adversarios ---------- */

function pintarMesa() {
  const zona = $("escena-adversarios");
  if (!zona || zona.classList.contains("oculto")) return;
  const lista = ordenados();
  zona.innerHTML = `
    <div class="ev-mesa-cab">
      <button type="button" class="pequeno" data-mesa="biblioteca">Biblioteca de adversarios (${Object.keys(adversarios).length})</button>
      <button type="button" class="pequeno fantasma" data-mesa="preparar">Preparar combates</button>
      <span id="ev-mesa-estado" class="suave" role="status" style="font-size:13px"></span>
    </div>
    <h3 class="ev-mesa-titulo">Combates</h3>
    ${lista.length ? lista.map(([id, e]) => `
      <div class="ev-mesa-evento" style="--c:${escapar(e.color || COLORES[5])}">
        <div class="ev-mesa-fila">
          <button type="button" class="ev-mesa-nombre" data-mesa="desplegar" data-id="${escapar(id)}" aria-expanded="${!!mesaAbierto[id]}">${mesaAbierto[id] ? "▾" : "▸"} ${escapar(e.nombre || "Sin nombre")} <span class="suave">(${(e.adversarios || []).length})</span></button>
          ${(e.adversarios || []).length ? `<button type="button" class="pequeno principal" data-mesa="todo" data-id="${escapar(id)}">Todo a la mesa</button>` : ""}
        </div>
        ${mesaAbierto[id] ? `<div class="ev-advs ev-advs-mesa">${(e.adversarios || []).map((a) => htmlAdvEvento(a, true).replace('data-ev="mesa-uno"', `data-mesa="uno" data-id="${escapar(id)}"`)).join("") || '<p class="suave" style="margin:0">Sin adversarios.</p>'}</div>` : ""}
      </div>`).join("") : '<p class="suave" style="margin:0;font-size:13px">Aún no has preparado combates. Créalos en Cuaderno › Combates.</p>'}`;
}

function irABiblioteca(sub) {
  document.querySelector(`.pestanas [data-seccion="${sub === "adversarios" ? "enemigos" : "biblioteca"}"]`)?.click();
}

async function alPulsarMesa(e) {
  const b = e.target.closest("[data-mesa]");
  if (!b) return;
  const accion = b.dataset.mesa;
  if (accion === "biblioteca") irABiblioteca("adversarios");
  else if (accion === "preparar") document.querySelector('.pestanas [data-seccion="combates"]')?.click();
  else if (accion === "desplegar") { mesaAbierto[b.dataset.id] = !mesaAbierto[b.dataset.id]; pintarMesa(); }
  else if (accion === "todo") { b.disabled = true; await todoAMesa(b.dataset.id, "ev-mesa-estado"); b.disabled = false; }
  else if (accion === "uno") { b.disabled = true; await aMesa(b.dataset.id, b.dataset.uid, "ev-mesa-estado"); b.disabled = false; }
}

/* ---------- arranque ---------- */

export function iniciarEventos() {
  const zona = $("ev-zona");
  zona.addEventListener("click", alPulsar);
  zona.addEventListener("submit", alEnviar);
  zona.addEventListener("input", (e) => {
    if (e.target.id === "ev-buscar") {
      busqueda = e.target.value;
      const pos = e.target.selectionStart;
      pintar();
      const nuevo = $("ev-buscar");
      if (nuevo) { nuevo.focus(); nuevo.setSelectionRange(pos, pos); }
    }
  });

  // La mesa: el botón «Adversarios» abre el panel con la Biblioteca y los eventos.
  const boton = $("escena-biblioteca");
  const panel = $("escena-adversarios");
  boton?.addEventListener("click", (e) => {
    e.stopPropagation();
    panel.classList.toggle("oculto");
    boton.setAttribute("aria-expanded", String(!panel.classList.contains("oculto")));
    pintarMesa();
  }, true);
  panel?.addEventListener("click", alPulsarMesa);

  onSnapshot(collection(db, "eventos"), (s) => {
    const nuevos = {};
    s.forEach((d) => { nuevos[d.id] = d.data(); });
    eventos = nuevos;
    if (vista !== "editar-evento" && vista !== "editar-adv") pintar();
    pintarMesa();
  }, () => {});
  onSnapshot(collection(db, "adversarios"), (s) => {
    adversarios = {};
    s.forEach((d) => { adversarios[d.id] = d.data(); });
    if (vista === "elegir") pintar();
    pintarMesa();
  }, () => {});
  pintar();
}

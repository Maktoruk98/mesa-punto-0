// Vista del DJ: Chats (mensajes privados con cada jugador, o para todos) y Objetos (catálogo de objetos
// que el DJ reparte: se apuntan en el inventario de la ficha y el jugador recibe un aviso; si se quiere,
// toda la mesa ve «Fulano ha obtenido…»).
// Datos: mensajes/{id}: { de: 'dj'|uid, para: uid|'todos'|'dj', texto, autor, tipo: 'mensaje'|'objeto', en, leido, leidoDJ }
//        dj/objetos: { lista: [{ id, nombre, descripcion, imagen, clase?: 'npc' }] } (solo DJ). Los NPCs viven aquí también.
import { htmlFoto } from "./foto-enemigo.js";
import { auth, db, DJ_UID, escapar } from "./firebase.js";
import { registrar } from "./comun.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, onSnapshot, addDoc, setDoc, updateDoc, writeBatch, query, orderBy, limit, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const nuevoId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

let usuarios = {}, personajes = {}, mensajes = [], objetos = [];
let hilo = "todos";
let avisoChats = "", avisoObjetos = "";

const jugadores = () => Object.entries(usuarios)
  .filter(([uid]) => uid !== DJ_UID)
  .map(([uid, u]) => ({ uid, usuario: u.usuario || "?", personajeId: u.personajeActivo || null, personaje: personajes[u.personajeActivo]?.nombre || u.personajeActivoNombre || "" }))
  .sort((a, b) => a.usuario.localeCompare(b.usuario, "es"));

const delHilo = (id) => mensajes
  .filter((m) => (id === "todos" ? m.para === "todos" : m.para === id || m.de === id))
  .sort((a, b) => (a.en?.toMillis?.() || 0) - (b.en?.toMillis?.() || 0));
const sinLeer = (uid) => mensajes.filter((m) => m.de === uid && m.para === "dj" && !m.leidoDJ).length;

function hora(m) {
  const t = m.en?.toDate?.();
  return t ? t.toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
}

/* ---------- Chats ---------- */

function pintarChats() {
  const caja = $("chats-panel");
  if (!caja) return;
  const total = jugadores().reduce((n, j) => n + sinLeer(j.uid), 0);
  const cont = $("chats-contador");
  if (cont) { cont.textContent = String(total); cont.classList.toggle("oculto", !total); }
  if (caja.querySelector(":focus")?.matches("textarea")) { pintarHilo(); return; }
  const lista = [{ uid: "todos", usuario: "Para todos", personaje: "Mensaje a toda la mesa" }, ...jugadores()];
  caja.innerHTML = `
    <div class="chats">
      <nav class="chats-lista" aria-label="Conversaciones">${lista.map((j) => {
        const n = j.uid === "todos" ? 0 : sinLeer(j.uid);
        return `<button type="button" data-hilo="${j.uid}" aria-pressed="${hilo === j.uid}">
          <strong>${escapar(j.usuario)}</strong><small>${escapar(j.personaje || "Sin personaje")}</small>
          ${n ? `<span class="contador-puente">${n}</span>` : ""}</button>`;
      }).join("")}</nav>
      <div class="chats-hilo">
        <div class="chats-mensajes" id="chats-mensajes" aria-live="polite"></div>
        ${avisoChats ? `<p class="amb-aviso" role="alert">${escapar(avisoChats)}</p>` : ""}
        <form class="chats-escribir" data-form="mensaje">
          <label class="sr-solo" for="chats-texto">Mensaje</label>
          <textarea id="chats-texto" name="texto" rows="2" placeholder="${hilo === "todos" ? "Escribe a toda la mesa…" : "Escribe en privado…"}" required></textarea>
          <button type="submit" class="principal">Enviar</button>
        </form>
      </div>
    </div>`;
  pintarHilo();
}

function pintarHilo() {
  const caja = $("chats-mensajes");
  if (!caja) return;
  const lista = delHilo(hilo);
  caja.innerHTML = lista.length ? lista.map((m) => `
    <div class="chat-msj ${m.de === "dj" ? "mio" : ""} ${m.tipo === "objeto" ? "objeto" : ""}">
      <span class="chat-quien">${m.de === "dj" ? "Tú" : escapar(m.autor || "Jugador")} · ${escapar(hora(m))}${m.de === "dj" && m.para !== "todos" ? (m.leido ? " · leído" : "") : ""}</span>
      <p>${escapar(m.texto)}</p>
    </div>`).join("") : '<p class="suave">Todavía no hay mensajes.</p>';
  caja.scrollTop = caja.scrollHeight;
  // Lo que te ha escrito este jugador queda leído.
  const nuevos = lista.filter((m) => m.para === "dj" && !m.leidoDJ);
  if (nuevos.length) {
    const lote = writeBatch(db);
    nuevos.forEach((m) => lote.update(doc(db, "mensajes", m.id), { leidoDJ: true }));
    lote.commit().catch(() => {});
  }
}

async function enviar(texto) {
  try {
    await addDoc(collection(db, "mensajes"), { de: "dj", para: hilo, texto, autor: "DJ", tipo: "mensaje", en: serverTimestamp(), leido: false });
    avisoChats = "";
  } catch (e) {
    avisoChats = e.code === "permission-denied" ? "Firebase no deja enviar: actualiza las reglas." : "No se ha podido enviar.";
    pintarChats();
  }
}

function enlazarChats() {
  const caja = $("chats-panel");
  if (!caja) return;
  caja.addEventListener("click", (e) => {
    const b = e.target.closest("[data-hilo]");
    if (b) { hilo = b.dataset.hilo; pintarChats(); $("chats-texto")?.focus(); }
  });
  caja.addEventListener("submit", (e) => {
    if (!e.target.matches('[data-form="mensaje"]')) return;
    e.preventDefault();
    const t = e.target.querySelector("textarea");
    const texto = t.value.trim();
    if (!texto) return;
    t.value = "";
    enviar(texto);
  });
  caja.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && e.target.matches("#chats-texto")) { e.preventDefault(); e.target.form.requestSubmit(); }
  });
}

/* ---------- Objetos: todo en cuadrícula ---------- */
// El catálogo propio (dj/objetos: objetos y NPCs) y el arsenal (datos/arsenal.json, solo lectura) en casillas con
// su foto. Al pinchar una se abre su ficha a la derecha: ahí se cambia la foto, se da a un jugador o se añade a
// un botín.

const FILTROS = [["todo", "Todo"], ["arma", "Armas"], ["armadura", "Armaduras"], ["objeto", "Objetos"], ["npc", "NPCs"]];
const NOMBRE_CLASE = { arma: "Arma", armadura: "Armadura", objeto: "Objeto", npc: "NPC" };
let arsenal = [], botines = {};
let filtro = "todo", busquedaObj = "", elegido = null, modo = "ver";
const sinTildesObj = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function todos() {
  const propios = objetos.map((o) => ({ ...o, clase: o.clase === "npc" ? "npc" : "objeto", origen: "catalogo" }));
  const ars = arsenal.map((o) => ({ ...o, clase: o.clase || "objeto", origen: "arsenal", descripcion: "" }));
  return [...propios, ...ars];
}
function visibles() {
  const f = sinTildesObj(busquedaObj);
  return todos().filter((o) => (filtro === "todo" || o.clase === filtro) && sinTildesObj(o.nombre).includes(f));
}

const htmlFotoCasilla = (o) => `<span class="obj-foto">${o.imagen ? `<img src="${escapar(o.imagen)}" alt="" loading="lazy">` : `<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">${o.clase === "npc" ? '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6"/>' : '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>'}</svg>`}</span>`;

function htmlCasillas() {
  const l = visibles();
  return `${l.map((o) => `<button type="button" class="obj-casilla" data-elegir-obj="${escapar(o.id)}" aria-pressed="${o.id === elegido && modo === "ver"}">
      ${htmlFotoCasilla(o)}<span>${escapar(o.nombre)}</span><small>${NOMBRE_CLASE[o.clase] || "Objeto"}${o.origen === "arsenal" ? " · Arsenal" : ""}</small></button>`).join("")}
    ${filtro !== "npc" ? '<button type="button" class="obj-casilla nueva" data-nuevo-obj="objeto">+ Nuevo objeto</button>' : ""}
    ${filtro === "todo" || filtro === "npc" ? '<button type="button" class="obj-casilla nueva" data-nuevo-obj="npc">+ Nuevo NPC</button>' : ""}
    ${!l.length && busquedaObj ? '<p class="suave">No hay nada con ese nombre.</p>' : ""}`;
}

function htmlDatosArsenal(o) {
  const filas = o.clase === "arma" ? [["Rasgo", o.rasgo], ["Alcance", o.alcance], ["Daño", o.dano], ["Carga", o.carga]]
    : o.clase === "armadura" ? [["Umbrales", o.umbralMayor != null ? `${o.umbralMayor} / ${o.umbralGrave}` : ""], ["Armadura", o.puntuacion]] : [];
  const dl = filas.filter(([, v]) => v !== undefined && v !== null && v !== "");
  return `${dl.length ? `<dl class="obj-datos">${dl.map(([k, v]) => `<dt>${k}</dt><dd>${escapar(String(v))}</dd>`).join("")}</dl>` : ""}
    ${o.especial ? `<div class="suave">${formatearTextoObj(o.especial)}</div>` : ""}`;
}
// Negrita y cursiva sencillas, como en las fichas.
function formatearTextoObj(t) {
  return escapar(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/_(.+?)_/g, "<em>$1</em>").replace(/\n/g, "<br>");
}

function htmlDetalle() {
  if (modo === "objeto" || modo === "npc") {
    const npc = modo === "npc";
    return `<h3>${npc ? "Nuevo NPC" : "Nuevo objeto"}</h3>
      <form data-form="objeto" data-clase="${modo}">
        <input name="nombre" placeholder="${npc ? "Nombre (Paolo)" : "Nombre (Botiquín)"}" required aria-label="Nombre">
        <input name="descripcion" placeholder="${npc ? "Quién es, en una línea" : "Descripción corta (opcional)"}" aria-label="Descripción">
        ${htmlFoto('name="imagen"', "", npc ? "Foto del NPC" : "Foto (opcional)", npc ? 640 : 240)}
        <div style="display:flex;gap:8px"><button type="submit" class="principal">Añadir</button><button type="button" class="fantasma" data-cancelar-obj>Cancelar</button></div>
      </form>`;
  }
  const o = todos().find((x) => x.id === elegido);
  if (!o) return `<p class="suave">Pincha en una casilla para ver el objeto, cambiarle la foto, dárselo a un jugador o meterlo en un botín.</p>`;
  const js = jugadores().filter((j) => j.personajeId);
  const opciones = js.map((j) => `<option value="${j.uid}">${escapar(j.personaje || j.usuario)} (${escapar(j.usuario)})</option>`).join("");
  const listaBotines = Object.entries(botines);
  return `<span class="obj-foto">${o.imagen ? `<img src="${escapar(o.imagen)}" alt="">` : htmlFotoCasilla(o).replace('<span class="obj-foto">', "").replace(/<\/span>$/, "")}</span>
    <div><h3>${escapar(o.nombre)}</h3><p class="suave" style="margin:2px 0 0">${NOMBRE_CLASE[o.clase] || "Objeto"}${o.origen === "arsenal" ? " del arsenal" : ""}</p></div>
    ${o.descripcion ? `<p style="margin:0">${escapar(o.descripcion)}</p>` : ""}
    ${o.origen === "arsenal" ? htmlDatosArsenal(o) : ""}
    ${o.origen === "catalogo" ? `<div data-foto-objeto="${escapar(o.id)}">${htmlFoto("data-imagen-objeto", o.imagen, o.imagen ? "Cambiar foto" : "Poner foto", o.clase === "npc" ? 640 : 240)}</div>` : ""}
    ${o.origen === "catalogo" && o.clase !== "npc" ? `<div class="obj-dar">
        <label>Dárselo a<select data-para="${escapar(o.id)}">${opciones || '<option value="">Nadie tiene personaje</option>'}</select></label>
        <label class="objetos-publico"><input type="checkbox" data-publico="${escapar(o.id)}"> Que lo vea toda la mesa</label>
        <button type="button" class="principal" data-dar="${escapar(o.id)}" ${opciones ? "" : "disabled"}>Dar</button>
      </div>` : ""}
    ${o.clase !== "npc" ? `<div class="obj-dar"><label>Meterlo en un botín<select data-a-botin>${listaBotines.length ? listaBotines.map(([id, b]) => `<option value="${escapar(id)}">${escapar(b.nombre || "Botín")}</option>`).join("") : '<option value="">No tienes botines</option>'}</select></label>
        <button type="button" data-meter-botin="${escapar(o.id)}" ${listaBotines.length ? "" : "disabled"}>Meter en el botín</button></div>` : ""}
    ${o.origen === "catalogo" ? `<button type="button" class="peligro pequeno" data-borrar-objeto="${escapar(o.id)}">Quitar del catálogo</button>` : ""}`;
}

function pintarObjetos() {
  const caja = $("objetos-panel");
  if (!caja) return;
  if (caja.querySelector(":focus")?.matches("input:not([type=checkbox]):not([type=file]), textarea, select")) return;
  caja.innerHTML = `
    ${avisoObjetos ? `<p class="amb-aviso" role="alert">${escapar(avisoObjetos)}</p>` : ""}
    <div class="obj-rejilla">
      <div>
        <div class="obj-filtros">
          <input type="search" data-buscar-obj value="${escapar(busquedaObj)}" placeholder="Buscar objeto…" aria-label="Buscar objeto">
          ${FILTROS.map(([k, t]) => `<button type="button" class="pequeno" data-filtro-obj="${k}" aria-pressed="${filtro === k}">${t}</button>`).join("")}
        </div>
        <div class="obj-casillas" id="obj-casillas">${htmlCasillas()}</div>
      </div>
      <aside class="obj-detalle panel" id="obj-detalle">${htmlDetalle()}</aside>
    </div>`;
}

async function guardarObjetos(lista) {
  try { await setDoc(doc(db, "dj", "objetos"), { lista }); avisoObjetos = ""; }
  catch { avisoObjetos = "No se ha podido guardar el catálogo."; pintarObjetos(); }
}

async function dar(id) {
  const caja = $("objetos-panel");
  const o = objetos.find((x) => x.id === id);
  const uid = caja.querySelector(`[data-para="${id}"]`)?.value;
  const publico = !!caja.querySelector(`[data-publico="${id}"]`)?.checked;
  const j = jugadores().find((x) => x.uid === uid);
  if (!o || !j?.personajeId) return;
  const p = personajes[j.personajeId] || {};
  const linea = o.descripcion ? `${o.nombre} — ${o.descripcion}` : o.nombre;
  const inventario = [String(p.inventario || "").trimEnd(), linea].filter(Boolean).join("\n");
  try {
    await updateDoc(doc(db, "personajes", j.personajeId), { inventario, actualizado: serverTimestamp() });
    await addDoc(collection(db, "mensajes"), { de: "dj", para: uid, texto: `Has obtenido: ${o.nombre}`, autor: "DJ", tipo: "objeto", en: serverTimestamp(), leido: false });
    if (publico) await addDoc(collection(db, "mensajes"), { de: "dj", para: "todos", texto: `${p.nombre || j.usuario} ha obtenido: ${o.nombre}`, autor: "DJ", tipo: "objeto", en: serverTimestamp(), leido: false });
    registrar({ personajeId: j.personajeId, personajeNombre: p.nombre, jugadorUid: uid, autor: "DJ", texto: `Recibe un objeto del DJ: ${o.nombre}` });
    avisoObjetos = `${p.nombre || j.usuario} ya tiene: ${o.nombre}.`;
  } catch (e) {
    avisoObjetos = e.code === "permission-denied" ? "Firebase no deja avisar al jugador: actualiza las reglas. El objeto puede haberse apuntado igualmente." : "No se ha podido dar el objeto.";
  }
  pintarObjetos();
}

// Un objeto del catálogo o del arsenal entra en un botín preparado (como objeto, arma o armadura).
async function meterEnBotin(id) {
  const o = todos().find((x) => x.id === id);
  const bid = $("objetos-panel").querySelector("[data-a-botin]")?.value;
  const b = botines[bid];
  if (!o || !b) return;
  const { origen, descripcion, ...resto } = o;
  const copia = { ...resto, id: nuevoId("bo"), cantidad: 1, clase: o.clase === "npc" ? "objeto" : o.clase };
  if (origen === "catalogo") { copia.especial = descripcion || ""; }
  try { await setDoc(doc(db, "botines", bid), { ...b, objetos: [...(b.objetos || []), copia] }); avisoObjetos = `${o.nombre} ya está en «${b.nombre || "Botín"}».`; }
  catch { avisoObjetos = "No se ha podido meter en el botín."; }
  pintarObjetos();
}

function enlazarObjetos() {
  const caja = $("objetos-panel");
  if (!caja) return;
  caja.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.elegirObj) { elegido = d.elegirObj; modo = "ver"; avisoObjetos = ""; }
    else if (d.nuevoObj) { modo = d.nuevoObj; elegido = null; avisoObjetos = ""; }
    else if ("cancelarObj" in d) modo = "ver";
    else if (d.filtroObj) filtro = d.filtroObj;
    else if (d.dar) return dar(d.dar);
    else if (d.meterBotin) return meterEnBotin(d.meterBotin);
    else if (d.borrarObjeto) { if (b.dataset.seguro) { elegido = null; return guardarObjetos(objetos.filter((o) => o.id !== d.borrarObjeto)); } b.dataset.seguro = "1"; b.textContent = "¿Seguro? Pulsa otra vez"; return; }
    else return;
    pintarObjetos();
    // En el móvil el detalle queda debajo de las casillas.
    if ((d.elegirObj || d.nuevoObj) && matchMedia("(max-width: 900px)").matches) caja.querySelector("#obj-detalle")?.scrollIntoView({ block: "start" });
    if (d.nuevoObj) caja.querySelector('#obj-detalle input[name="nombre"]')?.focus();
  });
  // Buscar: solo se repintan las casillas, para no perder lo que escribes.
  caja.addEventListener("input", (e) => {
    if (e.target.matches("[data-buscar-obj]")) { busquedaObj = e.target.value; $("obj-casillas").innerHTML = htmlCasillas(); return; }
    // Foto de un objeto del catálogo: se guarda en cuanto se elige o se quita.
    const z = e.target.closest("[data-foto-objeto]");
    if (!z || !e.target.matches("[data-imagen-objeto]")) return;
    guardarObjetos(objetos.map((o) => o.id === z.dataset.fotoObjeto ? { ...o, imagen: e.target.value } : o));
  });
  caja.addEventListener("submit", (e) => {
    if (!e.target.matches('[data-form="objeto"]')) return;
    e.preventDefault();
    const f = new FormData(e.target);
    const o = { id: nuevoId(e.target.dataset.clase === "npc" ? "npc" : "o"), nombre: String(f.get("nombre")).trim(), descripcion: String(f.get("descripcion")).trim(), imagen: String(f.get("imagen") || "") };
    if (e.target.dataset.clase === "npc") o.clase = "npc";
    if (!o.nombre) return;
    elegido = o.id; modo = "ver";
    guardarObjetos([...objetos, o]);
  });
}

/* ---------- arranque ---------- */

function iniciar() {
  enlazarChats();
  enlazarObjetos();
  onSnapshot(collection(db, "usuarios"), (s) => { usuarios = {}; s.forEach((d) => { usuarios[d.id] = d.data(); }); pintarChats(); pintarObjetos(); }, () => {});
  onSnapshot(collection(db, "personajes"), (s) => { personajes = {}; s.forEach((d) => { personajes[d.id] = d.data(); }); pintarObjetos(); }, () => {});
  onSnapshot(query(collection(db, "mensajes"), orderBy("en", "desc"), limit(400)), (s) => {
    mensajes = [];
    s.forEach((d) => mensajes.push({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
    pintarChats();
  }, () => { avisoChats = "No se pueden leer los mensajes."; pintarChats(); });
  onSnapshot(doc(db, "dj", "objetos"), (s) => { objetos = (s.exists() && s.data().lista) || []; pintarObjetos(); }, () => {});
  onSnapshot(collection(db, "botines"), (s) => { botines = {}; s.forEach((d) => { botines[d.id] = d.data(); }); pintarObjetos(); }, () => {});
  fetch("datos/arsenal.json").then((r) => r.json()).then((a) => { arsenal = a.objetos || []; pintarObjetos(); }).catch(() => {});
}

let iniciado = false;
onAuthStateChanged(auth, (u) => {
  if (!u || u.uid !== DJ_UID || iniciado) return;
  iniciado = true;
  iniciar();
});

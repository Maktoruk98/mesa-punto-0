// Vista del DJ: Chats (mensajes privados con cada jugador, o para todos) y Objetos (catálogo de objetos
// que el DJ reparte: se apuntan en el inventario de la ficha y el jugador recibe un aviso; si se quiere,
// toda la mesa ve «Fulano ha obtenido…»).
// Datos: mensajes/{id}: { de: 'dj'|uid, para: uid|'todos'|'dj', texto, autor, tipo: 'mensaje'|'objeto', en, leido, leidoDJ }
//        dj/objetos: { lista: [{ id, nombre, descripcion, imagen }] } (solo DJ)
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

/* ---------- Objetos ---------- */

function pintarObjetos() {
  const caja = $("objetos-panel");
  if (!caja) return;
  if (caja.querySelector(":focus")?.matches("input, textarea, select")) return;
  const js = jugadores().filter((j) => j.personajeId);
  const opciones = js.map((j) => `<option value="${j.uid}">${escapar(j.personaje || j.usuario)} (${escapar(j.usuario)})</option>`).join("");
  caja.innerHTML = `
    ${avisoObjetos ? `<p class="amb-aviso" role="alert">${escapar(avisoObjetos)}</p>` : ""}
    <div class="amb-bloque">
      <h3>Catálogo</h3>
      ${objetos.length ? `<ul class="amb-lista objetos-lista">${objetos.map((o) => `
        <li>
          <span class="foto-objeto-cat" data-foto-objeto="${o.id}">${htmlFoto('data-imagen-objeto', o.imagen, o.imagen ? "Cambiar foto" : "Poner foto", 240)}</span>
          <span><strong>${escapar(o.nombre)}</strong>${o.descripcion ? `<small class="suave"> ${escapar(o.descripcion)}</small>` : ""}</span>
          <span class="amb-acciones">
            <select data-para="${o.id}" aria-label="A quién se lo das">${opciones || '<option value="">Nadie tiene personaje</option>'}</select>
            <label class="objetos-publico"><input type="checkbox" data-publico="${o.id}"> Que lo vea toda la mesa</label>
            <button type="button" data-dar="${o.id}" ${opciones ? "" : "disabled"}>Dar</button>
            <button type="button" class="pequeno fantasma" data-borrar-objeto="${o.id}" aria-label="Quitar ${escapar(o.nombre)} del catálogo">×</button>
          </span>
        </li>`).join("")}</ul>` : '<p class="suave">Todavía no hay objetos. Añade los que vayas a repartir: llave, periódico, botiquín…</p>'}
    </div>
    <div class="amb-bloque">
      <h3>Añadir al catálogo</h3>
      <form class="amb-form" data-form="objeto">
        <input name="nombre" placeholder="Nombre (Botiquín)" required>
        <input name="descripcion" placeholder="Descripción corta (opcional)">
        ${htmlFoto('name="imagen"', "", "Foto (opcional)", 240)}
        <button type="submit">Añadir</button>
      </form>
      <p class="suave">Al darlo, se apunta en los objetos de su ficha y le llega un aviso en la Mesa.</p>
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

function enlazarObjetos() {
  const caja = $("objetos-panel");
  if (!caja) return;
  caja.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.dar) dar(b.dataset.dar);
    else if (b.dataset.borrarObjeto) guardarObjetos(objetos.filter((o) => o.id !== b.dataset.borrarObjeto));
  });
  // Foto de un objeto del catálogo: se guarda en cuanto se elige o se quita.
  caja.addEventListener("input", (e) => {
    const z = e.target.closest("[data-foto-objeto]");
    if (!z || !e.target.matches("[data-imagen-objeto]")) return;
    guardarObjetos(objetos.map((o) => o.id === z.dataset.fotoObjeto ? { ...o, imagen: e.target.value } : o));
  });
  caja.addEventListener("submit", (e) => {
    if (!e.target.matches('[data-form="objeto"]')) return;
    e.preventDefault();
    const f = new FormData(e.target);
    const o = { id: nuevoId("o"), nombre: String(f.get("nombre")).trim(), descripcion: String(f.get("descripcion")).trim(), imagen: String(f.get("imagen") || "") };
    if (o.nombre) guardarObjetos([...objetos, o]);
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
}

let iniciado = false;
onAuthStateChanged(auth, (u) => {
  if (!u || u.uid !== DJ_UID || iniciado) return;
  iniciado = true;
  iniciar();
});

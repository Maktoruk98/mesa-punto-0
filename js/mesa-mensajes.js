// La Mesa del jugador: mensajes del DJ (privados o para todos), avisos de objetos y respuesta al DJ.
// Cuando llega algo nuevo sale un aviso arriba; el botón «Mensajes» de la cabecera abre la conversación.
import { db, escapar } from "./firebase.js";
import {
  collection, doc, onSnapshot, addDoc, writeBatch, query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
let yo = { uid: null, nombre: () => "", alVoz: () => {} };
let recibidos = [], enviados = [];
let abierta = false;
const vistos = new Set();
let listo = { recibidos: false };

const todos = () => [...recibidos, ...enviados].sort((a, b) => (a.en?.toMillis?.() || 0) - (b.en?.toMillis?.() || 0));
const sinLeer = () => recibidos.filter((m) => m.para === yo.uid && !m.leido).length;

function hora(m) {
  const t = m.en?.toDate?.();
  return t ? t.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "";
}

function pintarBoton() {
  const b = $("m-mensajes");
  if (!b) return;
  const n = sinLeer();
  b.innerHTML = `Mensajes${n ? ` <span class="mj-contador">${n}</span>` : ""}`;
}

function avisar(m) {
  const caja = $("m-toasts");
  if (!caja) return;
  const t = document.createElement("div");
  t.className = `mj-toast ${m.tipo === "objeto" ? "objeto" : ""}`;
  t.setAttribute("role", "status");
  t.innerHTML = `<strong>${m.tipo === "objeto" ? "Objeto" : m.para === "todos" ? "El DJ a la mesa" : "Mensaje del DJ"}</strong><span>${escapar(m.texto)}</span>`;
  t.addEventListener("click", () => { t.remove(); if (m.tipo !== "objeto") abrir(); });
  caja.append(t);
  setTimeout(() => t.classList.add("sale"), 7000);
  setTimeout(() => t.remove(), 7600);
}

function pintarCapa() {
  const capa = $("m-mensajes-capa");
  if (!capa || !abierta) return;
  const lista = todos();
  const foco = document.activeElement?.id === "m-msj-texto";
  const borrador = $("m-msj-texto")?.value || "";
  capa.innerHTML = `
    <div class="mj-capa-cabeza"><span class="mj-etq">Mensajes</span><button type="button" class="mj-boton-fino" data-cerrar-mensajes>Cerrar</button></div>
    <div class="mj-chat">
      <div class="mj-chat-lista" id="m-msj-lista">${lista.length ? lista.map((m) => `
        <div class="mj-msj ${m.de === yo.uid ? "mio" : ""} ${m.tipo === "objeto" ? "objeto" : ""}">
          <span class="quien">${m.de === yo.uid ? "Tú" : m.para === "todos" ? "DJ · a toda la mesa" : "DJ"} · ${escapar(hora(m))}</span>
          <p>${escapar(m.texto)}</p>
        </div>`).join("") : '<p class="mj-vacio">Todavía no hay mensajes.</p>'}</div>
      <form class="mj-chat-escribir" data-form="respuesta">
        <label class="mj-etq" for="m-msj-texto">Escribe al DJ (en privado)</label>
        <textarea id="m-msj-texto" rows="2" placeholder="Solo lo verá el DJ"></textarea>
        <button type="submit" class="mj-principal">Enviar</button>
        <p class="mj-error-mini" id="m-msj-error"></p>
      </form>
    </div>`;
  const t = $("m-msj-texto");
  t.value = borrador;
  if (foco) t.focus();
  const l = $("m-msj-lista");
  l.scrollTop = l.scrollHeight;
  marcarLeidos();
}

function marcarLeidos() {
  const nuevos = recibidos.filter((m) => m.para === yo.uid && !m.leido);
  if (!nuevos.length) return;
  const lote = writeBatch(db);
  nuevos.forEach((m) => lote.update(doc(db, "mensajes", m.id), { leido: true }));
  lote.commit().catch(() => {});
}

function abrir() {
  abierta = true;
  $("m-mensajes-capa").classList.remove("oculto");
  pintarCapa();
  $("m-msj-texto")?.focus();
}
function cerrar() {
  abierta = false;
  const capa = $("m-mensajes-capa");
  capa.classList.add("oculto");
  capa.innerHTML = "";
}

async function responder(texto) {
  try {
    await addDoc(collection(db, "mensajes"), { de: yo.uid, para: "dj", texto, autor: yo.nombre(), tipo: "mensaje", en: serverTimestamp(), leido: false });
    $("m-msj-texto").value = "";
  } catch (e) {
    const err = $("m-msj-error");
    if (err) err.textContent = e.code === "permission-denied" ? "Los mensajes aún no funcionan: tu DJ tiene que actualizar las reglas de Firebase." : "No se ha podido enviar.";
  }
}

export function iniciarMensajes({ uid, nombre, alVoz = () => {} }) {
  yo = { uid, nombre, alVoz };
  const boton = $("m-mensajes");
  boton?.classList.remove("oculto");
  boton?.addEventListener("click", () => (abierta ? cerrar() : abrir()));
  const capa = $("m-mensajes-capa");
  capa.addEventListener("click", (e) => { if (e.target.closest("[data-cerrar-mensajes]")) cerrar(); });
  capa.addEventListener("submit", (e) => {
    e.preventDefault();
    const texto = $("m-msj-texto")?.value.trim();
    if (texto) responder(texto);
  });
  capa.addEventListener("keydown", (e) => {
    if (e.key === "Escape") cerrar();
    if (e.key === "Enter" && !e.shiftKey && e.target.id === "m-msj-texto") { e.preventDefault(); e.target.form.requestSubmit(); }
  });

  const leer = (s) => { const l = []; s.forEach((d) => l.push({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) })); return l; };
  onSnapshot(query(collection(db, "mensajes"), where("para", "in", [uid, "todos"])), (s) => {
    const llegan = leer(s);
    // Una voz (la de Simón) no es un mensaje: suena una vez y no deja rastro en la conversación.
    llegan.filter((m) => m.tipo === "voz" && !vistos.has(m.id)).sort((a, b) => (a.en?.toMillis?.() || 0) - (b.en?.toMillis?.() || 0)).forEach((m) => {
      vistos.add(m.id);
      if (listo.recibidos) yo.alVoz(m);
    });
    recibidos = llegan.filter((m) => m.tipo !== "voz");
    for (const m of recibidos) {
      if (vistos.has(m.id)) continue;
      vistos.add(m.id);
      if (listo.recibidos) avisar(m);
    }
    listo.recibidos = true;
    pintarBoton();
    pintarCapa();
  }, () => {});
  onSnapshot(query(collection(db, "mensajes"), where("de", "==", uid)), (s) => { enviados = leer(s); pintarCapa(); }, () => {});
}

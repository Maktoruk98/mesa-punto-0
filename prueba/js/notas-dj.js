// Vista del DJ: Notas (carpetas anidadas con notas de texto, con imágenes y enlaces) y Progreso
// (el mapa de objetivos de la campaña, por partes, para no perder el hilo). Solo los ve el DJ.
// Datos: notasDJ/{id}: { nombre, tipo: 'carpeta'|'nota', padre: id|null, texto, orden, actualizado }
//        dj/progreso: { partes: [{ id, nombre, objetivos: [{ id, texto, estado, nota }] }] }
import { auth, db, DJ_UID, escapar } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const nuevoId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* ================= Notas ================= */

let notas = {};
let elegida = null;
const abiertas = new Set();
let temporizador = null;
let avisoNotas = "";

const hijos = (padre) => Object.entries(notas)
  .filter(([, n]) => (n.padre || null) === padre)
  .sort(([, a], [, b]) => (a.tipo === b.tipo ? (a.orden || 0) - (b.orden || 0) || String(a.nombre).localeCompare(String(b.nombre), "es") : a.tipo === "carpeta" ? -1 : 1));

function ramas(padre, nivel = 0) {
  return hijos(padre).map(([id, n]) => {
    const carpeta = n.tipo === "carpeta";
    const abierta = abiertas.has(id);
    return `<li>
      <button type="button" class="notas-item ${elegida === id ? "elegida" : ""}" data-nota="${id}" style="padding-left:${10 + nivel * 16}px" ${carpeta ? `aria-expanded="${abierta}"` : ""}>
        <span aria-hidden="true">${carpeta ? (abierta ? "▾" : "▸") : "·"}</span> ${escapar(n.nombre || "Sin nombre")}
      </button>
      ${carpeta && abierta ? `<ul>${ramas(id, nivel + 1)}</ul>` : ""}
    </li>`;
  }).join("");
}

// Todas las carpetas, para el selector «Mover a».
function carpetas(padre = null, nivel = 0, excluir = null) {
  return hijos(padre).filter(([id, n]) => n.tipo === "carpeta" && id !== excluir)
    .flatMap(([id, n]) => [{ id, nombre: `${"— ".repeat(nivel)}${n.nombre}` }, ...carpetas(id, nivel + 1, excluir)]);
}

function pintarNotas() {
  const caja = $("notas-panel");
  if (!caja) return;
  const enfocado = caja.querySelector(":focus");
  if (enfocado?.matches("input, textarea")) { pintarArbol(); return; }
  const n = elegida ? notas[elegida] : null;
  let editor = '<p class="suave">Elige una nota o crea una nueva.</p>';
  if (n) {
    const destino = carpetas(null, 0, n.tipo === "carpeta" ? elegida : null)
      .map((c) => `<option value="${c.id}" ${n.padre === c.id ? "selected" : ""}>${escapar(c.nombre)}</option>`).join("");
    editor = `
      <label class="mapa-campo"><span>${n.tipo === "carpeta" ? "Carpeta" : "Título"}</span><input data-campo-nota="nombre" value="${escapar(n.nombre || "")}"></label>
      ${n.tipo === "nota" ? `<div class="editor-nota"><label class="sr-solo" for="nota-texto">Texto</label><textarea id="nota-texto" data-formato data-campo-nota="texto" rows="14" placeholder="Escribe aquí. Las imágenes van con el botón Imagen; los vídeos, pegando su enlace.">${escapar(n.texto || "")}</textarea></div>` : `<p class="suave">${hijos(elegida).length} elementos dentro.</p>`}
      <div class="notas-pie">
        <label class="mapa-campo"><span>Dentro de</span><select data-mover-nota><option value="">(arriba del todo)</option>${destino}</select></label>
        <span class="suave" id="notas-estado"></span>
        <button type="button" class="peligro pequeno" data-borrar-nota>Borrar</button>
      </div>`;
  }
  caja.innerHTML = `
    ${avisoNotas ? `<p class="amb-aviso" role="alert">${escapar(avisoNotas)}</p>` : ""}
    <div class="notas">
      <div class="notas-lado">
        <div class="notas-botones"><button type="button" data-nueva="carpeta">+ Carpeta</button><button type="button" data-nueva="nota">+ Nota</button></div>
        <ul class="notas-arbol" id="notas-arbol"></ul>
      </div>
      <div class="notas-editor">${editor}</div>
    </div>`;
  pintarArbol();
}
function pintarArbol() {
  const ul = $("notas-arbol");
  if (ul) ul.innerHTML = ramas(null) || '<li class="suave">Todavía no hay notas.</li>';
}

async function crear(tipo) {
  // Se crea dentro de la carpeta elegida, o junto a la nota elegida.
  const sel = elegida ? notas[elegida] : null;
  const padre = sel ? (sel.tipo === "carpeta" ? elegida : sel.padre || null) : null;
  const id = nuevoId("n");
  const datos = { nombre: tipo === "carpeta" ? "Carpeta nueva" : "Nota nueva", tipo, padre, texto: "", orden: Date.now(), actualizado: serverTimestamp() };
  if (padre) abiertas.add(padre);
  elegida = id;
  notas[id] = datos;
  pintarNotas();
  try { await setDoc(doc(db, "notasDJ", id), datos); } catch { avisoNotas = "No se ha podido crear."; pintarNotas(); }
  $("notas-panel")?.querySelector('[data-campo-nota="nombre"]')?.select();
}

function guardarCampo(campo, valor) {
  if (!elegida) return;
  notas[elegida] = { ...notas[elegida], [campo]: valor };
  const id = elegida;
  const estado = $("notas-estado");
  if (estado) estado.textContent = "Guardando…";
  clearTimeout(temporizador);
  temporizador = setTimeout(async () => {
    try {
      await updateDoc(doc(db, "notasDJ", id), { [campo]: valor, actualizado: serverTimestamp() });
      if ($("notas-estado")) $("notas-estado").textContent = "Guardado";
      pintarArbol();
    } catch { if ($("notas-estado")) $("notas-estado").textContent = "No se ha podido guardar."; }
  }, 600);
}

async function borrar(boton) {
  const n = notas[elegida];
  if (!n) return;
  if (n.tipo === "carpeta" && hijos(elegida).length) { avisoNotas = "Vacía la carpeta antes de borrarla (mueve o borra lo que tiene dentro)."; pintarNotas(); return; }
  if (boton.dataset.confirmar !== "si") { boton.dataset.confirmar = "si"; boton.textContent = "Pulsa otra vez para borrar"; return; }
  const id = elegida;
  elegida = n.padre || null;
  try { await deleteDoc(doc(db, "notasDJ", id)); avisoNotas = ""; } catch { avisoNotas = "No se ha podido borrar."; }
  pintarNotas();
}

function enlazarNotas() {
  const caja = $("notas-panel");
  if (!caja) return;
  caja.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.nota) {
      const id = b.dataset.nota;
      if (notas[id]?.tipo === "carpeta") { if (abiertas.has(id) && elegida === id) abiertas.delete(id); else abiertas.add(id); }
      elegida = id; avisoNotas = "";
      pintarNotas();
    } else if (b.dataset.nueva) crear(b.dataset.nueva);
    else if (b.hasAttribute("data-borrar-nota")) borrar(b);
  });
  caja.addEventListener("input", (e) => {
    const campo = e.target.dataset.campoNota;
    if (campo) guardarCampo(campo, e.target.value);
  });
  caja.addEventListener("change", (e) => {
    if (!e.target.matches("[data-mover-nota]") || !elegida) return;
    const padre = e.target.value || null;
    notas[elegida].padre = padre;
    if (padre) abiertas.add(padre);
    updateDoc(doc(db, "notasDJ", elegida), { padre, actualizado: serverTimestamp() }).catch(() => {});
    pintarNotas();
  });
}

/* ================= Progreso ================= */

const ESTADOS = { pendiente: "Pendiente", "en-curso": "En curso", hecho: "Hecho", descartado: "Descartado" };
const SIGUIENTE = { pendiente: "en-curso", "en-curso": "hecho", hecho: "descartado", descartado: "pendiente" };
let progreso = { partes: [] };
let tempProgreso = null;
let avisoProgreso = "";

function guardarProgreso(inmediato = false) {
  clearTimeout(tempProgreso);
  const hacer = () => setDoc(doc(db, "dj", "progreso"), progreso).catch(() => { avisoProgreso = "No se ha podido guardar."; pintarProgreso(); });
  if (inmediato) hacer(); else tempProgreso = setTimeout(hacer, 600);
}

function pintarProgreso() {
  const caja = $("progreso-panel");
  if (!caja) return;
  if (caja.querySelector(":focus")?.matches("input, textarea")) return;
  const partes = progreso.partes || [];
  caja.innerHTML = `
    ${avisoProgreso ? `<p class="amb-aviso" role="alert">${escapar(avisoProgreso)}</p>` : ""}
    <div class="progreso">
      ${partes.map((p, ip) => {
        const total = p.objetivos.filter((o) => o.estado !== "descartado").length;
        const hechos = p.objetivos.filter((o) => o.estado === "hecho").length;
        return `<div class="progreso-parte">
          <div class="progreso-cabeza">
            <input class="progreso-nombre" data-parte="${ip}" data-campo="nombre" value="${escapar(p.nombre)}" aria-label="Nombre de la parte">
            <button type="button" class="pequeno fantasma" data-borrar-parte="${ip}" aria-label="Borrar la parte ${escapar(p.nombre)}">×</button>
          </div>
          <div class="progreso-barra" title="${hechos} de ${total} hechos"><span style="width:${total ? Math.round((hechos / total) * 100) : 0}%"></span></div>
          <ol class="progreso-objetivos">${p.objetivos.map((o, io) => `
            <li class="progreso-obj estado-${o.estado}">
              <button type="button" class="progreso-estado" data-estado="${ip}:${io}" title="Cambiar estado">${ESTADOS[o.estado] || "Pendiente"}</button>
              <input data-parte="${ip}" data-obj="${io}" data-campo="texto" value="${escapar(o.texto)}" aria-label="Objetivo">
              <textarea data-parte="${ip}" data-obj="${io}" data-campo="nota" rows="1" placeholder="Nota (opcional)">${escapar(o.nota || "")}</textarea>
              <button type="button" class="pequeno fantasma" data-borrar-obj="${ip}:${io}" aria-label="Borrar el objetivo">×</button>
            </li>`).join("")}</ol>
          <button type="button" class="pequeno" data-nuevo-obj="${ip}">+ Objetivo</button>
        </div>`;
      }).join("")}
      <button type="button" class="progreso-nueva" data-nueva-parte>+ Parte</button>
    </div>`;
}

function enlazarProgreso() {
  const caja = $("progreso-panel");
  if (!caja) return;
  caja.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (b.hasAttribute("data-nueva-parte")) {
      progreso.partes.push({ id: nuevoId("pt"), nombre: `Parte ${progreso.partes.length + 1}`, objetivos: [] });
    } else if (d.nuevoObj !== undefined) {
      progreso.partes[Number(d.nuevoObj)].objetivos.push({ id: nuevoId("ob"), texto: "", estado: "pendiente", nota: "" });
    } else if (d.estado) {
      const [ip, io] = d.estado.split(":").map(Number);
      const o = progreso.partes[ip].objetivos[io];
      o.estado = SIGUIENTE[o.estado] || "pendiente";
    } else if (d.borrarObj) {
      const [ip, io] = d.borrarObj.split(":").map(Number);
      progreso.partes[ip].objetivos.splice(io, 1);
    } else if (d.borrarParte !== undefined) {
      const ip = Number(d.borrarParte);
      if (progreso.partes[ip].objetivos.length && b.dataset.confirmar !== "si") { b.dataset.confirmar = "si"; b.textContent = "¿Seguro?"; return; }
      progreso.partes.splice(ip, 1);
    } else return;
    guardarProgreso(true);
    pintarProgreso();
    if (d.nuevoObj !== undefined) {
      const ip = Number(d.nuevoObj);
      caja.querySelector(`[data-parte="${ip}"][data-obj="${progreso.partes[ip].objetivos.length - 1}"][data-campo="texto"]`)?.focus();
    }
  });
  caja.addEventListener("input", (e) => {
    const t = e.target, d = t.dataset;
    if (d.parte === undefined || !d.campo) return;
    const p = progreso.partes[Number(d.parte)];
    if (d.obj !== undefined) p.objetivos[Number(d.obj)][d.campo] = t.value; else p[d.campo] = t.value;
    guardarProgreso();
  });
  caja.addEventListener("focusout", () => setTimeout(() => { if (!caja.querySelector(":focus")) pintarProgreso(); }, 0));
}

/* ================= arranque ================= */

function iniciar() {
  enlazarNotas();
  enlazarProgreso();
  pintarNotas();
  pintarProgreso();
  onSnapshot(collection(db, "notasDJ"), (s) => {
    notas = {};
    s.forEach((d) => { notas[d.id] = d.data(); });
    if (elegida && !notas[elegida]) elegida = null;
    pintarNotas();
  }, () => { avisoNotas = "No se pueden leer las notas."; pintarNotas(); });
  onSnapshot(doc(db, "dj", "progreso"), (s) => {
    if (s.metadata.hasPendingWrites || tempProgreso && $("progreso-panel")?.querySelector(":focus")) return;
    const d = s.exists() ? s.data() : {};
    progreso = { partes: (d.partes || []).map((p) => ({ ...p, objetivos: p.objetivos || [] })) };
    pintarProgreso();
  }, () => { avisoProgreso = "No se puede leer el progreso."; pintarProgreso(); });
}

let iniciado = false;
onAuthStateChanged(auth, (u) => {
  if (!u || u.uid !== DJ_UID || iniciado) return;
  iniciado = true;
  iniciar();
});

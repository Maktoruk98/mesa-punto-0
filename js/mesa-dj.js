// Pestañas del DJ: La mesa (recursos en vivo), Solicitudes e Historial.
import { db, escapar } from "./firebase.js";
import { calcular } from "./fichas.js";
import {
  RECURSOS, valorRecurso, textoRecurso, registrar, htmlCambios, ESTADOS,
  formatearFecha, ordenarPorFecha
} from "./comun.js";
import {
  collection, doc, onSnapshot, updateDoc, writeBatch, serverTimestamp, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const AUTOR_DJ = "Larry (DJ)";

let personajes = {};
let usuarios = {};
let bib = {};
let solicitudes = {};
let historial = [];
let filtroSolicitudes = "pendiente";
let filtroHistorial = "Todos";
const borradores = {}; // comentarios del DJ que se están escribiendo

/* ---------- La mesa ---------- */

function casillas(total, marcadas) {
  let html = "";
  for (let i = 0; i < (Number(total) || 0); i++) html += `<span class="${i < marcadas ? "llena" : ""}"></span>`;
  return html;
}

function pintarMesa() {
  const lista = Object.entries(personajes)
    .sort(([, a], [, b]) => (!!b.jugadorUid - !!a.jugadorUid) || (a.nombre || "").localeCompare(b.nombre || ""));
  $("mesa-lista").innerHTML = lista.length ? lista.map(([id, p]) => `
    <article class="panel tarjeta-pj">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline;flex-wrap:wrap">
        <div><div class="marca" style="font-size:17px;font-weight:700">${escapar(p.nombre)}</div>
        <div class="suave" style="font-size:12px">${escapar([bib[p.claseId]?.nombre, `nivel ${p.nivel || 1}`, usuarios[p.jugadorUid]?.usuario || "sin asignar"].filter(Boolean).join(" · "))}</div></div>
        <div class="suave mono" style="font-size:12px">Evasión ${escapar(p.valores?.evasion ?? "—")} · ${escapar(p.valores?.umbralMayor ?? "—")}/${escapar(p.valores?.umbralGrave ?? "—")}</div>
      </div>
      ${Object.entries(RECURSOS).map(([clave, r]) => {
        const v = valorRecurso(p, clave);
        const max = Number(r.max(p)) || 0;
        return `<div class="fila-recurso">
          <span style="color:${r.color};width:76px;font-size:13px">${r.nombre}</span>
          <div class="casillas pequenas" style="color:${r.color}">${casillas(max, v)}</div>
          <span class="mono suave" style="margin-left:auto;font-size:12px">${v}/${max}</span>
          <button class="pequeno" data-pj="${escapar(id)}" data-recurso="${clave}" data-delta="-1" aria-label="Restar ${r.nombre}">−</button>
          <button class="pequeno" data-pj="${escapar(id)}" data-recurso="${clave}" data-delta="1" aria-label="Sumar ${r.nombre}">+</button>
        </div>`;
      }).join("")}
    </article>`).join("") : '<p class="suave">Todavía no hay fichas. Créalas en la pestaña Fichas.</p>';
}

async function cambiarRecurso(id, clave, delta) {
  const p = personajes[id];
  if (!p) return;
  const max = Number(RECURSOS[clave].max(p)) || 0;
  const antes = valorRecurso(p, clave);
  const despues = Math.max(0, Math.min(max, antes + delta));
  if (despues === antes) return;
  try {
    await updateDoc(doc(db, "personajes", id), { [`recursos.${clave}`]: despues, actualizado: serverTimestamp() });
    registrar({ personajeId: id, personajeNombre: p.nombre, jugadorUid: p.jugadorUid, autor: AUTOR_DJ, texto: textoRecurso(clave, antes, despues) });
  } catch (e) {
    $("estado").textContent = "No se ha podido cambiar el recurso.";
  }
}

/* ---------- Solicitudes ---------- */

function pintarSolicitudes() {
  const pendientes = Object.values(solicitudes).filter((s) => s.estado === "pendiente").length;
  const pestana = document.querySelector('[data-seccion="solicitudes"]');
  if (pestana) pestana.textContent = pendientes ? `Solicitudes (${pendientes})` : "Solicitudes";
  document.querySelectorAll("#sol-filtros button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filtro === filtroSolicitudes)));

  const lista = ordenarPorFecha(Object.entries(solicitudes).map(([id, s]) => ({ id, ...s })), "creada")
    .filter((s) => filtroSolicitudes === "todas" || s.estado === filtroSolicitudes);
  $("sol-lista").innerHTML = lista.length ? lista.map((s) => {
    const est = ESTADOS[s.estado] || ESTADOS.pendiente;
    const p = personajes[s.personajeId];
    return `<article class="panel" style="display:flex;flex-direction:column;gap:8px;border-color:${s.estado === "pendiente" ? "#F2B544" : "var(--borde)"}">
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <strong>${escapar(s.personajeNombre)} <span class="suave" style="font-weight:400">· ${escapar(s.usuario || "")}</span></strong>
        <span style="font-size:12px;font-weight:600;color:${est.color}">${est.texto} · ${escapar(formatearFecha(s.actualizada || s.creada))}</span>
      </div>
      ${s.nota ? `<p style="margin:0">«${escapar(s.nota)}»</p>` : ""}
      ${htmlCambios(s.cambios, s.estado === "pendiente" ? p : s.antes || p, bib)}
      ${s.estado === "pendiente" ? `
        <label>Comentario para el jugador (opcional)<input data-comentario="${escapar(s.id)}" value="${escapar(borradores[s.id] || "")}" placeholder="Ej.: esa carta es de nivel 3" autocomplete="off"></label>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="principal" data-aprobar="${escapar(s.id)}" ${p ? "" : "disabled"}>Aprobar y aplicar</button>
          <button class="fantasma" data-rechazar="${escapar(s.id)}">Rechazar</button>
        </div>` : (s.comentario ? `<p class="suave" style="margin:0;font-size:13px">Tu comentario: ${escapar(s.comentario)}</p>` : "")}
    </article>`;
  }).join("") : `<p class="suave">No hay solicitudes ${filtroSolicitudes === "pendiente" ? "pendientes" : ""}.</p>`;
}

async function resolver(id, aprobar) {
  const s = solicitudes[id];
  const p = personajes[s.personajeId];
  const comentario = (borradores[id] || "").trim();
  const lote = writeBatch(db);
  if (aprobar) {
    if (!p) return;
    const nuevo = { ...p, ...s.cambios };
    const auto = calcular(nuevo);
    const valores = { ...(p.valores || {}) };
    for (const [k, v] of Object.entries(auto)) if (!(p.manual || []).includes(k)) valores[k] = v;
    const antes = Object.fromEntries(Object.keys(s.cambios || {}).map((k) => [k, p[k] ?? null]));
    lote.update(doc(db, "personajes", s.personajeId), { ...s.cambios, valores, actualizado: serverTimestamp() });
    lote.update(doc(db, "solicitudes", id), { estado: "aprobada", comentario, antes, actualizada: serverTimestamp() });
  } else {
    lote.update(doc(db, "solicitudes", id), { estado: "rechazada", comentario, actualizada: serverTimestamp() });
  }
  try {
    await lote.commit();
    delete borradores[id];
    registrar({
      personajeId: s.personajeId, personajeNombre: s.personajeNombre, jugadorUid: s.jugadorUid, autor: AUTOR_DJ,
      texto: `${aprobar ? "Aprueba" : "Rechaza"} una solicitud de cambio${comentario ? ` («${comentario}»)` : ""}`
    });
  } catch (e) {
    $("estado").textContent = "No se ha podido resolver la solicitud.";
  }
}

/* ---------- Historial ---------- */

function pintarHistorial() {
  const nombres = ["Todos", ...new Set(historial.map((h) => h.personajeNombre).filter(Boolean))];
  $("hist-filtros").innerHTML = nombres.map((n) =>
    `<button type="button" data-filtro="${escapar(n)}" aria-pressed="${n === filtroHistorial}">${escapar(n)}</button>`).join("");
  const lista = historial.filter((h) => filtroHistorial === "Todos" || h.personajeNombre === filtroHistorial);
  $("hist-lista").innerHTML = lista.length ? lista.map((h) => `
    <li class="fila-historial"><span class="mono suave">${escapar(formatearFecha(h.cuando))}</span>
    <strong>${escapar(h.personajeNombre)}</strong><span>${escapar(h.texto)}</span>
    <span class="suave" style="margin-left:auto;font-size:12px">${escapar(h.autor)}</span></li>`).join("")
    : '<li class="suave">Todavía no hay cambios registrados.</li>';
}

export function iniciarMesa() {
  $("mesa-lista").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-recurso]");
    if (b) cambiarRecurso(b.dataset.pj, b.dataset.recurso, Number(b.dataset.delta));
  });
  $("sol-filtros").addEventListener("click", (e) => {
    const f = e.target.closest("button")?.dataset.filtro;
    if (f) { filtroSolicitudes = f; pintarSolicitudes(); }
  });
  $("sol-lista").addEventListener("input", (e) => {
    if (e.target.dataset.comentario) borradores[e.target.dataset.comentario] = e.target.value;
  });
  $("sol-lista").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.aprobar) resolver(b.dataset.aprobar, true);
    if (b.dataset.rechazar) resolver(b.dataset.rechazar, false);
  });
  $("hist-filtros").addEventListener("click", (e) => {
    const f = e.target.closest("button")?.dataset.filtro;
    if (f) { filtroHistorial = f; pintarHistorial(); }
  });

  onSnapshot(collection(db, "personajes"), (s) => {
    personajes = {};
    s.forEach((d) => { personajes[d.id] = d.data(); });
    pintarMesa(); pintarSolicitudes();
  });
  onSnapshot(collection(db, "usuarios"), (s) => {
    usuarios = {};
    s.forEach((d) => { usuarios[d.id] = d.data(); });
    pintarMesa();
  });
  onSnapshot(collection(db, "biblioteca"), (s) => {
    bib = {};
    s.forEach((d) => { bib[d.id] = d.data(); });
    pintarMesa(); pintarSolicitudes();
  });
  onSnapshot(collection(db, "solicitudes"), (s) => {
    solicitudes = {};
    s.forEach((d) => { solicitudes[d.id] = d.data(); });
    // No repintar mientras el DJ escribe un comentario, para no perder el foco.
    if (!document.activeElement?.dataset?.comentario) pintarSolicitudes();
  });
  onSnapshot(query(collection(db, "historial"), orderBy("cuando", "desc"), limit(300)), (s) => {
    historial = [];
    s.forEach((d) => historial.push(d.data()));
    pintarHistorial();
  });
}

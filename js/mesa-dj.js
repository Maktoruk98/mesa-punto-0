// Pestañas del DJ: La mesa (recursos en vivo), Solicitudes e Historial.
import { db, escapar } from "./firebase.js";
import { calcular } from "./fichas.js";
import {
  RECURSOS, valorRecurso, textoRecurso, registrar, htmlCambios, ESTADOS,
  formatearFecha, ordenarPorFecha
} from "./comun.js";
import {
  LATIDO_MS, cartaDesdePersonaje, pintarRejillaCartas, crearRastreador, fechaMs
} from "./mesa-comun.js";
import {
  collection, doc, onSnapshot, updateDoc, setDoc, writeBatch, serverTimestamp, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const AUTOR_DJ = "Larry (DJ)";

let personajes = {};
let usuarios = {};
let bib = {};
let solicitudes = {};
let historial = [];
let mesa = { abierta: false };
let presencias = {};
const rastreador = crearRastreador();
let latidoDJ = null;
let confirmarCierre = false;
let filtroSolicitudes = "pendiente";
let filtroHistorial = "Todos";
const borradores = {}; // comentarios del DJ que se están escribiendo

/* ---------- La mesa ---------- */

function casillas(total, marcadas) {
  let html = "";
  for (let i = 0; i < (Number(total) || 0); i++) html += `<span class="${i < marcadas ? "llena" : ""}"></span>`;
  return html;
}

// Botones para lo que gastan las habilidades: usos por descanso y cartas en la reserva.
function htmlUsos(id, p) {
  if (!p) return "";
  const usos = Object.values(p.usos || {}).filter((n) => n > 0).length;
  const reserva = (p.reserva || []).length;
  if (!usos && !reserva) return "";
  return `<div class="carta-mesa-pie">
    ${usos ? `<button class="pequeno fantasma" data-reiniciar-usos="${escapar(id)}" title="Vuelve a dejar disponibles las habilidades de 1 vez por descanso o por sesión">↺ Usos (${usos})</button>` : ""}
    ${reserva ? `<button class="pequeno fantasma" data-recuperar-reserva="${escapar(id)}" title="Devuelve a la mano las cartas que pasaron a la reserva">↺ Reserva (${reserva})</button>` : ""}
  </div>`;
}

function controlesDJ(id) {
  // "+" añade un icono lleno: en Vida y Armadura eso es recuperar; en Estrés y Esperanza, marcar.
  return (clave) => {
    const restante = clave === "vida" || clave === "armadura";
    const nombre = RECURSOS[clave].nombre;
    return `<span class="carta-mesa-botones">
      <button class="pequeno" data-pj="${escapar(id)}" data-recurso="${clave}" data-delta="${restante ? 1 : -1}" title="${restante ? `Marcar 1 de ${nombre}` : `Quitar 1 de ${nombre}`}" aria-label="Quitar un icono de ${nombre}">−</button>
      <button class="pequeno" data-pj="${escapar(id)}" data-recurso="${clave}" data-delta="${restante ? -1 : 1}" title="${restante ? `Recuperar 1 de ${nombre}` : `Marcar 1 de ${nombre}`}" aria-label="Añadir un icono de ${nombre}">+</button>
    </span>`;
  };
}

// Jugadores que están ahora mismo en la mesa, por orden de llegada.
function presentes() {
  if (!mesa.abierta) return [];
  return Object.entries(presencias)
    .filter(([uid, pr]) => pr.enMesa && rastreador.presente(uid))
    .sort(([, a], [, b]) => fechaMs(a.entrada) - fechaMs(b.entrada));
}

function pintarMesa() {
  const abierta = !!mesa.abierta;
  const dentro = presentes();
  $("mesa-luz").classList.toggle("abierta", abierta);
  $("mesa-titulo").textContent = abierta ? "La mesa está abierta" : "La mesa está cerrada";
  $("mesa-sub").textContent = abierta
    ? (dentro.length ? `${dentro.length} ${dentro.length === 1 ? "jugador conectado" : "jugadores conectados"}` : "Esperando a que entren los jugadores…")
    : "Los jugadores no pueden entrar hasta que la abras.";
  const boton = $("mesa-abrir");
  boton.textContent = abierta ? (confirmarCierre ? "Pulsa otra vez para cerrar" : "Cerrar la mesa") : "Abrir la mesa";
  boton.className = abierta ? (confirmarCierre ? "peligro" : "fantasma") : "principal";

  pintarRejillaCartas($("mesa-lista"), dentro.map(([uid, pr]) => {
    const p = personajes[pr.personajeId];
    const carta = p ? cartaDesdePersonaje(p, bib) : pr.carta || { nombre: pr.usuario || "?", recursos: {}, max: {} };
    return {
      clave: uid,
      carta,
      controles: p ? controlesDJ(pr.personajeId) : null,
      pie: htmlUsos(pr.personajeId, p) + `<div class="carta-mesa-pie"><span class="suave">${escapar(pr.usuario || "")}</span>
        <button class="pequeno fantasma" data-sacar="${escapar(uid)}" title="Sacar a este jugador de la mesa">Sacar</button></div>`
    };
  }));
  $("mesa-vacia").classList.toggle("oculto", dentro.length > 0);
  $("mesa-vacia").textContent = abierta
    ? "Todavía no ha entrado nadie. Los jugadores verán que la mesa está abierta en su pestaña Mesa."
    : "Ábrela cuando vaya a empezar la partida.";

  // Personajes fuera de la mesa, con sus recursos a mano para ajustarlos entre sesiones.
  const idsDentro = new Set(dentro.map(([, pr]) => pr.personajeId));
  const fuera = Object.entries(personajes)
    .filter(([id]) => !idsDentro.has(id))
    .sort(([, a], [, b]) => (!!b.jugadorUid - !!a.jugadorUid) || (a.nombre || "").localeCompare(b.nombre || ""));
  $("mesa-fuera-titulo").textContent = `Personajes fuera de la mesa (${fuera.length})`;
  pintarRejillaCartas($("mesa-fuera-lista"), fuera.map(([id, p]) => ({
    clave: id,
    carta: cartaDesdePersonaje(p, bib),
    controles: controlesDJ(id),
    pie: htmlUsos(id, p) + `<div class="carta-mesa-pie"><span class="suave">${escapar(usuarios[p.jugadorUid]?.usuario || "sin asignar")}</span></div>`
  })));
}

async function abrirOCerrar() {
  if (!mesa.abierta) {
    confirmarCierre = false;
    try {
      // merge: conserva el Miedo (en Daggerheart pasa de una sesión a otra), la escena y la cuenta atrás.
      await setDoc(doc(db, "mesa", "estado"), { abierta: true, abiertaEn: serverTimestamp(), cerradaEn: null, djLatido: serverTimestamp() }, { merge: true });
    } catch (e) {
      $("estado").textContent = "No se ha podido abrir la mesa.";
    }
    return;
  }
  if (!confirmarCierre) {
    confirmarCierre = true;
    pintarMesa();
    setTimeout(() => { confirmarCierre = false; pintarMesa(); }, 4000);
    return;
  }
  confirmarCierre = false;
  const lote = writeBatch(db);
  lote.set(doc(db, "mesa", "estado"), { abierta: false, abiertaEn: mesa.abiertaEn || null, cerradaEn: serverTimestamp(), djLatido: null }, { merge: true });
  for (const [uid, pr] of Object.entries(presencias)) if (pr.enMesa) lote.update(doc(db, "presencia", uid), { enMesa: false });
  try {
    await lote.commit();
  } catch (e) {
    $("estado").textContent = "No se ha podido cerrar la mesa.";
  }
}

async function sacar(uid) {
  try {
    await updateDoc(doc(db, "presencia", uid), { enMesa: false });
  } catch (e) {
    $("estado").textContent = "No se ha podido sacar al jugador.";
  }
}

// Mientras la mesa está abierta y tienes el panel abierto, los jugadores ven que estás conectado.
function latirDJ() {
  if (mesa.abierta) updateDoc(doc(db, "mesa", "estado"), { djLatido: serverTimestamp() }).catch(() => {});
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
  // En la Mesa nueva la pestaña lleva icono: solo se cambia su texto.
  const textoPestana = pestana?.querySelector(".rail-texto") || pestana;
  if (textoPestana) textoPestana.textContent = pendientes ? `Solicitudes (${pendientes})` : "Solicitudes";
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
  $("seccion-mesa").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-recurso]");
    if (b) cambiarRecurso(b.dataset.pj, b.dataset.recurso, Number(b.dataset.delta));
    const s = e.target.closest("button[data-sacar]");
    if (s) sacar(s.dataset.sacar);
    const u = e.target.closest("button[data-reiniciar-usos]");
    if (u) updateDoc(doc(db, "personajes", u.dataset.reiniciarUsos), { usos: {} }).catch(() => {});
    const r = e.target.closest("button[data-recuperar-reserva]");
    if (r) updateDoc(doc(db, "personajes", r.dataset.recuperarReserva), { reserva: [] }).catch(() => {});
  });
  $("mesa-abrir").addEventListener("click", abrirOCerrar);

  onSnapshot(doc(db, "mesa", "estado"), (d) => {
    const antes = mesa.abierta;
    mesa = d.exists() ? d.data({ serverTimestamps: "estimate" }) : { abierta: false };
    if (mesa.abierta && !latidoDJ) latidoDJ = setInterval(latirDJ, LATIDO_MS);
    if (!mesa.abierta && latidoDJ) { clearInterval(latidoDJ); latidoDJ = null; }
    if (mesa.abierta && !antes) latirDJ();
    pintarMesa();
  }, () => {});
  onSnapshot(collection(db, "presencia"), (s) => {
    presencias = {};
    s.forEach((d) => {
      presencias[d.id] = d.data({ serverTimestamps: "estimate" });
      rastreador.anotar(d.id, presencias[d.id].latido);
    });
    pintarMesa();
  }, () => {});
  // Quien deja de latir desaparece de la mesa aunque no haya pulsado "Salir".
  setInterval(pintarMesa, 10000);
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

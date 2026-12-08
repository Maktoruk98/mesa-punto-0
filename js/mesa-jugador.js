// Pestaña "Mesa" del jugador: ver si está abierta, entrar, salir y ver quién está.
import { db, escapar } from "./firebase.js";
import {
  LATIDO_MS, cartaDesdePersonaje, pintarRejillaCartas, crearRastreador, fechaMs, htmlAdversarioPublico, htmlMiedo
} from "./mesa-comun.js";
import { iniciarTiradasJugador, pintarPanelTiradas } from "./tirar-jugador.js";
import { iniciarVisor } from "./visor-tiradas.js";
import { iniciarArmadura } from "./armadura-jugador.js";
import { JUGADORES_A_MANO } from "./config.js";
import {
  doc, collection, onSnapshot, setDoc, updateDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const CLAVE_SESION = "punto0-en-mesa";

let uid = null;
let mesa = null;          // null mientras no se sabe
let presencias = {};
let escena = {};
const rastreador = crearRastreador();
let dentro = false;       // lo que cree este navegador
let entrando = false;
let propiaAntes = false;  // enMesa de mi documento en la instantánea anterior
let latido = null;
let aviso = "";
let sinPermiso = false;
let datos = { personajeId: null, personaje: null, bib: {}, usuario: "" };
let ultimaCarta = "";

function recordar(valor) {
  try {
    if (valor) sessionStorage.setItem(CLAVE_SESION, "1"); else sessionStorage.removeItem(CLAVE_SESION);
  } catch (e) { /* sin almacenamiento: no pasa nada */ }
}

function recordado() {
  try { return sessionStorage.getItem(CLAVE_SESION) === "1"; } catch (e) { return false; }
}

function cartaPropia() {
  return datos.personaje ? cartaDesdePersonaje(datos.personaje, datos.bib) : null;
}

async function entrar() {
  if (!mesa?.abierta || !datos.personaje || entrando) return;
  entrando = true;
  aviso = "";
  pintar();
  try {
    const carta = cartaPropia();
    await setDoc(doc(db, "presencia", uid), {
      enMesa: true, latido: serverTimestamp(), entrada: serverTimestamp(),
      usuario: datos.usuario || "", personajeId: datos.personajeId, carta
    });
    ultimaCarta = JSON.stringify(carta);
    dentro = true;
    recordar(true);
    empezarLatido();
  } catch (e) {
    aviso = "No se ha podido entrar en la mesa. Inténtalo de nuevo.";
  }
  entrando = false;
  pintar();
}

async function salir(motivo = "") {
  const estaba = dentro;
  dentro = false;
  recordar(false);
  pararLatido();
  aviso = motivo;
  pintar();
  if (estaba && !motivo) {
    try { await updateDoc(doc(db, "presencia", uid), { enMesa: false }); } catch (e) { /* ya se dará por ido */ }
  }
}

function latir() {
  if (dentro) updateDoc(doc(db, "presencia", uid), { latido: serverTimestamp() }).catch(() => {});
}

function empezarLatido() {
  if (!latido) latido = setInterval(latir, LATIDO_MS);
}

function pararLatido() {
  if (latido) { clearInterval(latido); latido = null; }
}

function presentes() {
  return Object.entries(presencias)
    .filter(([id, pr]) => pr.enMesa && (id === uid ? dentro : rastreador.presente(id)))
    .sort(([, a], [, b]) => fechaMs(a.entrada) - fechaMs(b.entrada));
}

function pintar() {
  if (!uid) return;
  const abierta = !!mesa?.abierta;
  const punto = $("jm-punto");
  if (punto) punto.classList.toggle("oculto", !abierta || dentro);
  $("jm-luz").classList.toggle("abierta", abierta);
  $("jm-luz").classList.toggle("dentro", dentro);
  const boton = $("jm-boton");

  if (sinPermiso) {
    $("jm-titulo").textContent = "La mesa todavía no está preparada";
    $("jm-sub").textContent = "Tu DJ tiene que actualizar las reglas de Firebase.";
    boton.classList.add("oculto");
    $("jm-rejilla").innerHTML = "";
    return;
  }
  if (mesa === null) {
    $("jm-titulo").textContent = "Comprobando la mesa…";
    $("jm-sub").textContent = "";
    boton.classList.add("oculto");
    return;
  }

  const lista = presentes();
  const otros = lista.filter(([id]) => id !== uid);
  const djConectado = abierta && rastreador.presente("dj");

  if (!abierta) {
    $("jm-titulo").textContent = "La mesa está cerrada";
    $("jm-sub").textContent = aviso || "Tu DJ la abrirá cuando vaya a empezar la partida.";
  } else if (!dentro) {
    $("jm-titulo").textContent = "La mesa está abierta";
    const quien = otros.map(([, pr]) => pr.carta?.nombre || pr.usuario).filter(Boolean);
    $("jm-sub").textContent = aviso || (quien.length ? `Ya están dentro: ${quien.join(", ")}.` : "Todavía no ha entrado nadie.");
  } else {
    $("jm-titulo").textContent = "Estás en la mesa";
    $("jm-sub").textContent = `${djConectado ? "Tu DJ está conectado" : "Tu DJ no está conectado ahora mismo"} · ${lista.length} ${lista.length === 1 ? "jugador" : "jugadores"}`;
  }

  boton.classList.toggle("oculto", !abierta || !datos.personaje);
  boton.disabled = entrando;
  boton.textContent = dentro ? "Salir de la mesa" : entrando ? "Entrando…" : "Entrar en la mesa";
  boton.className = dentro ? "fantasma" : "principal";
  if (!abierta || !datos.personaje) boton.classList.add("oculto");

  const elementos = dentro ? lista.map(([id, pr]) => ({
    clave: id,
    carta: id === uid ? (cartaPropia() || pr.carta) : (pr.carta || { nombre: pr.usuario || "?", recursos: {}, max: {} }),
    propia: id === uid
  })) : [];
  // Si acabas de entrar y tu documento aún no ha llegado, tu carta sale igualmente.
  if (dentro && !elementos.some((e) => e.propia) && cartaPropia()) {
    elementos.unshift({ clave: uid, carta: cartaPropia(), propia: true });
  }
  pintarRejillaCartas($("jm-rejilla"), elementos);
  $("jm-juego").classList.toggle("oculto", !dentro);
  $("jm-miedo").classList.toggle("oculto", !abierta);
  $("jm-miedo").innerHTML = htmlMiedo(mesa?.miedo);

  // Adversarios en escena: solo nombre, barra de vida y estados.
  const advs = dentro ? Object.entries(escena).map(([id, a]) => ({ id, ...a })).sort((a, b) => (a.orden || 0) - (b.orden || 0)) : [];
  $("jm-escena").classList.toggle("oculto", !advs.length);
  pintarRejillaCartas($("jm-adv"), advs.map((a) => ({ clave: a.id, adv: a, nombre: a.etiqueta || a.nombre })), {
    clase: "adv-mesa",
    html: htmlAdversarioPublico,
    medida: (e) => Math.round((1 - Number(e.adv.restante ?? 1)) * 1000),
    estado: (e) => (e.adv.derrotado ? "derrotado" : "activo")
  });
  $("jm-vacia").classList.toggle("oculto", dentro);
  $("jm-vacia").textContent = abierta
    ? "Entra para ver a los demás jugadores y que ellos te vean a ti."
    : "Cuando tu DJ la abra, verás aquí a los demás jugadores.";
}

// Con los jugadores a mano no hay panel de tiradas: no se pinta.
function pintarTiradas() {
  if (!JUGADORES_A_MANO) pintarPanelTiradas();
}

// La pantalla del jugador avisa cada vez que cambia su personaje.
export function actualizarPersonajeMesa(nuevos) {
  datos = { ...datos, ...nuevos };
  if (dentro && datos.personaje) {
    const carta = cartaPropia();
    const texto = JSON.stringify(carta);
    if (texto !== ultimaCarta) {
      ultimaCarta = texto;
      updateDoc(doc(db, "presencia", uid), { carta, personajeId: datos.personajeId }).catch(() => {});
    }
  }
  intentarVolver();
  pintar();
  pintarTiradas();
}

// Si recargas la página estando en la mesa, vuelves a entrar solo.
function intentarVolver() {
  if (!dentro && !entrando && recordado() && mesa?.abierta && datos.personaje) entrar();
}

export function iniciarMesaJugador(miUid) {
  uid = miUid;
  $("jm-boton").addEventListener("click", () => (dentro ? salir() : entrar()));
  if (JUGADORES_A_MANO) {
    $("jm-tirar")?.classList.add("oculto");
  } else {
    iniciarTiradasJugador(() => ({
      personaje: datos.personaje, personajeId: datos.personajeId, uid, bib: datos.bib, mesa,
      escena: Object.entries(escena).map(([id, a]) => ({ id, ...a })).sort((a, b) => (a.orden || 0) - (b.orden || 0))
    }));
    iniciarArmadura(() => ({ personaje: datos.personaje, personajeId: datos.personajeId, dentro, mesa, bib: datos.bib }));
  }
  iniciarVisor({ activo: () => dentro, registro: "jm-registro" });

  onSnapshot(doc(db, "mesa", "estado"), (d) => {
    sinPermiso = false;
    mesa = d.exists() ? d.data({ serverTimestamps: "estimate" }) : { abierta: false };
    rastreador.anotar("dj", mesa.djLatido);
    if (!mesa.abierta && dentro) salir("Tu DJ ha cerrado la mesa.");
    pintarTiradas();
    intentarVolver();
    pintar();
  }, () => { sinPermiso = true; pintar(); });

  onSnapshot(collection(db, "presencia"), (s) => {
    presencias = {};
    s.forEach((d) => {
      presencias[d.id] = d.data({ serverTimestamps: "estimate" });
      rastreador.anotar(d.id, presencias[d.id].latido);
    });
    const propia = !!presencias[uid]?.enMesa;
    // Mi documento ha pasado de dentro a fuera sin que yo saliera: me ha sacado el DJ.
    if (dentro && !entrando && propiaAntes && !propia) salir(mesa?.abierta ? "Tu DJ te ha sacado de la mesa." : "Tu DJ ha cerrado la mesa.");
    propiaAntes = propia;
    pintar();
  }, () => { sinPermiso = true; pintar(); });

  onSnapshot(collection(db, "escena"), (s) => {
    escena = {};
    s.forEach((d) => { escena[d.id] = d.data(); });
    pintar();
    pintarTiradas();
  }, () => {});

  // Al cerrar la pestaña se sale de la mesa; si solo se recarga, se vuelve a entrar.
  window.addEventListener("pagehide", () => {
    if (!dentro) return;
    dentro = false;
    pararLatido();
    updateDoc(doc(db, "presencia", uid), { enMesa: false }).catch(() => {});
  });
  window.addEventListener("pageshow", (e) => { if (e.persisted) intentarVolver(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") latir();
  });
  setInterval(pintar, 10000);
  pintar();
}

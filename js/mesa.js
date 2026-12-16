// La Mesa (mesa.html): sala de espera y pantalla de juego.
// - La escena ocupa toda la pantalla. Encima: compañeros a la izquierda y adversarios a la derecha, en
//   medallones con un aro de Vida, y abajo tu personaje con sus casillas y sus herramientas.
// - Jugador: espera en la sala, entra en la mesa y juega (casillas a mano, Acciones, Ficha, Equipo,
//   Mapa, Notas y foco). Los dados los tira cada uno con los suyos.
// - DJ: ve lo mismo que los jugadores, sin nada secreto, y añade abrir la mesa, el Miedo,
//   la escena (título, narración, imagen, ambiente), el mapa para todos, la cuenta atrás, el botín,
//   el cambio de cartas, los bloqueos de equipo y el modo grabación.
// Datos: mesa/estado (lo escribe el DJ), presencia/{uid} (cada jugador el suyo),
// escena (adversarios públicos), personajes/{id} (la ficha del jugador), tiradas (registro).
import { auth, db, DJ_UID, escapar } from "./firebase.js";
import {
  LATIDO_MS, MIEDO_MAX, cartaDesdePersonaje, pintarRejillaCartas, crearRastreador, fechaMs, htmlMiedo
} from "./mesa-comun.js";
import { RECURSOS, valorRecurso, textoRecurso, registrar } from "./comun.js";
import { valoresDe } from "./equipo.js";
import { iniciarVisor } from "./visor-tiradas.js";
import { vigilarVersion } from "./version.js";
import { iniciarCapas, abrirCapa, cerrarCapa, capaAbierta, refrescarCapa } from "./mesa-capas.js";
import "./mesa-ficha.js";
import "./mesa-equipo.js";
import "./mesa-jugadores.js";
import { seguirBotin } from "./mesa-botin.js";
import { aroVida, dibujarMarco } from "./mesa-marco.js";
import { crearNarrador } from "./narrador.js";
import { iniciarAmbienteMesa, refrescarAmbienteMesa } from "./mesa-ambiente.js";
import { iniciarMensajes } from "./mesa-mensajes.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc, collection, onSnapshot, setDoc, updateDoc, serverTimestamp, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const CLAVE_SESION = "punto0-en-mesa";
const CLAVE_VOLUMEN = "punto0-volumen";

const e = {
  soyDJ: false, uid: null, usuario: "",
  personajeId: null, personaje: null, bib: {},
  mesa: null, presencias: {}, escena: {}, botin: undefined, reclamos: {},
  dentro: false, entrando: false, propiaAntes: false,
  aviso: "", errorFoco: "", sinPermiso: false
};
const rastreador = crearRastreador();
let latido = null;
let ultimaCarta = "";
let ultimoPropio = "";
const narrador = crearNarrador({ volumen: () => volumen(), activo: () => (e.soyDJ ? !!e.mesa?.abierta : e.dentro) });

// El narrador mira lo que cambia en la mesa (siempre, para no confundir cambios viejos con nuevos)
// y solo habla si estás jugando.
function narrar() {
  const cartas = {};
  for (const [id, pr] of Object.entries(e.presencias)) if (pr.enMesa && pr.carta) cartas[id] = pr.carta;
  if (!e.soyDJ && e.personaje) cartas[e.uid] = cartaPropia();
  narrador.observarCartas(cartas);
  narrador.observarMiedo(e.mesa?.miedo);
  narrador.observarEscena(Object.entries(e.escena).map(([id, a]) => ({ id, ...a })));
}

// «Crítico» cuando sale una tirada crítica en la mesa.
function escucharCriticos() {
  let primera = true;
  const vistas = new Set();
  onSnapshot(query(collection(db, "tiradas"), orderBy("cuando", "desc"), limit(10)), (s) => {
    s.forEach((d) => {
      if (vistas.has(d.id)) return;
      vistas.add(d.id);
      if (!primera && d.data().resultado === "critico") narrador.decir("critico");
    });
    primera = false;
  }, () => {});
}

/* ---------- utilidades ---------- */

function avisar(texto) {
  $("m-aviso").textContent = texto || "";
  $("m-aviso").classList.toggle("oculto", !texto);
}

function recordar(valor) {
  try { if (valor) sessionStorage.setItem(CLAVE_SESION, "1"); else sessionStorage.removeItem(CLAVE_SESION); } catch { /* nada */ }
}
function recordado() {
  try { return sessionStorage.getItem(CLAVE_SESION) === "1"; } catch { return false; }
}

function volumen() {
  try { const v = Number(localStorage.getItem(CLAVE_VOLUMEN)); return Number.isFinite(v) && localStorage.getItem(CLAVE_VOLUMEN) !== null ? v : 70; } catch { return 70; }
}

const inicial = (n) => escapar((n || "?").trim().charAt(0).toUpperCase());
const retratoHtml = (url, nombre) => (url ? `<img src="${escapar(url)}" alt="">` : inicial(nombre));
// En los medallones, quien no tiene retrato sale como una silueta a contraluz.
const caraHtml = (url, quien = "persona") => `<img src="${escapar(url || `img/mesa/${quien}.webp`)}" alt="">`;

function cartaPropia() {
  return e.personaje ? cartaDesdePersonaje(e.personaje, e.bib) : null;
}

// Quién está conectado (en la sala o en la mesa), con el latido reciente.
function conectados() {
  return Object.entries(e.presencias)
    .filter(([id]) => (id === e.uid ? true : rastreador.presente(id)))
    .sort(([, a], [, b]) => fechaMs(a.entrada) - fechaMs(b.entrada));
}
function enMesa() {
  return conectados().filter(([id, pr]) => (id === e.uid ? e.dentro : pr.enMesa));
}

// El foco es de quien lo tomó el último; los demás «tomado» antiguos ya no cuentan.
function duenoFoco() {
  let mejor = null;
  for (const [id, pr] of enMesa()) {
    if (pr.foco !== "tomado") continue;
    if (!mejor || fechaMs(pr.focoEn) >= fechaMs(mejor[1].focoEn)) mejor = [id, pr];
  }
  return mejor ? mejor[0] : null;
}
function focoDe(id) {
  const pr = e.presencias[id];
  if (!pr) return "libre";
  if (pr.foco === "tomado") return duenoFoco() === id ? "tomado" : "libre";
  return pr.foco === "pedido" ? "pedido" : "libre";
}

/* ---------- presencia: sala y mesa ---------- */

async function anunciarseEnSala() {
  if (e.soyDJ || !e.personaje || e.dentro || e.entrando) return;
  if (recordado() && e.mesa?.abierta) return; // va a volver a entrar directamente
  const previo = e.presencias[e.uid];
  if (previo && !previo.enMesa && rastreador.presente(e.uid)) return;
  try {
    await setDoc(doc(db, "presencia", e.uid), {
      enMesa: false, latido: serverTimestamp(), entrada: serverTimestamp(),
      usuario: e.usuario || "", personajeId: e.personajeId, carta: cartaPropia()
    });
    empezarLatido();
  } catch { /* la sala es opcional: si falla, se puede entrar igual */ }
}

async function entrar() {
  if (!e.mesa?.abierta || !e.personaje || e.entrando) return;
  e.entrando = true;
  e.aviso = "";
  pintar();
  try {
    const carta = cartaPropia();
    await setDoc(doc(db, "presencia", e.uid), {
      enMesa: true, latido: serverTimestamp(), entrada: serverTimestamp(),
      usuario: e.usuario || "", personajeId: e.personajeId, carta
    });
    ultimaCarta = JSON.stringify(carta);
    e.dentro = true;
    recordar(true);
    empezarLatido();
    narrador.decir("bienvenida", { forzar: true });
  } catch {
    e.aviso = "No se ha podido entrar en la mesa. Inténtalo de nuevo.";
  }
  e.entrando = false;
  pintar();
}

async function salir(motivo = "") {
  const estaba = e.dentro;
  e.dentro = false;
  recordar(false);
  e.aviso = motivo;
  pintar();
  if (estaba && !motivo) await updateDoc(doc(db, "presencia", e.uid), { enMesa: false }).catch(() => {});
}

function latir() {
  if (e.uid && !e.soyDJ) updateDoc(doc(db, "presencia", e.uid), { latido: serverTimestamp() }).catch(() => {});
}
function empezarLatido() { if (!latido) latido = setInterval(latir, LATIDO_MS); }

function intentarVolver() {
  if (!e.dentro && !e.entrando && recordado() && e.mesa?.abierta && e.personaje) entrar();
}

async function tocarFoco(siguiente) {
  e.errorFoco = "";
  const datos = siguiente === "libre" ? { foco: null } : { foco: siguiente, focoEn: serverTimestamp() };
  try {
    await updateDoc(doc(db, "presencia", e.uid), datos);
  } catch {
    e.errorFoco = "El foco aún no funciona: tu DJ tiene que actualizar las reglas de Firebase.";
  }
  pintar();
}

/* ---------- casillas de la ficha (a mano) ---------- */

async function tocarCasilla(clave, i) {
  const p = e.personaje;
  if (!p) return;
  const antes = valorRecurso(p, clave);
  const tocada = antes === i + 1 ? i : i + 1;
  // En Vida y Armadura la casilla llena es lo que te queda, pero en la ficha se guarda lo marcado.
  const max = Number(RECURSOS[clave].max(p)) || 0;
  const quedan = max - antes;
  const despues = QUEDA[clave] ? max - (quedan === i + 1 ? i : i + 1) : tocada;
  try {
    await updateDoc(doc(db, "personajes", e.personajeId), { [`recursos.${clave}`]: despues, actualizado: serverTimestamp() });
    registrar({ personajeId: e.personajeId, personajeNombre: p.nombre, jugadorUid: e.uid, autor: e.usuario, texto: textoRecurso(clave, antes, despues) });
  } catch {
    avisar("No se ha podido guardar la casilla. Avisa a tu DJ.");
  }
}

/* ---------- pintado ---------- */

let jugandoAntes = null;
function pintar() {
  if (e.mesa === null || (!e.soyDJ && !e.uid)) return;
  narrar();
  const jugandoAhora = e.soyDJ ? !!e.mesa.abierta : (!!e.mesa.abierta && e.dentro);
  if (jugandoAhora !== jugandoAntes) { jugandoAntes = jugandoAhora; refrescarAmbienteMesa(); }
  const abierta = !!e.mesa.abierta;
  const jugando = e.soyDJ ? abierta : (abierta && e.dentro);
  $("m-sala").classList.toggle("oculto", jugando);
  $("m-juego").classList.toggle("oculto", !jugando);
  $("m-escena").classList.toggle("en-juego", jugando);
  $("m-hud").classList.toggle("oculto", !jugando || e.soyDJ || !e.personaje);
  $("m-historial").classList.toggle("oculto", !jugando);
  $("m-miedo").classList.toggle("oculto", !abierta);
  $("m-miedo").innerHTML = htmlMiedo(e.mesa.miedo);
  document.body.classList.toggle("con-hud", jugando && !e.soyDJ && !!e.personaje);
  $("m-volver").classList.toggle("oculto", jugando && !e.soyDJ);
  seguirMapaDelDJ(jugando);
  seguirBotin(contextoMesa(), jugando, capaAbierta());
  pintarControles();
  refrescarCapa();
  pintarCabecera(jugando);
  if (!jugando) { $("m-cuenta").classList.add("oculto"); $("m-ultimo").classList.add("oculto"); }
  if (jugando) pintarJuego(); else pintarSala();
}

function pintarCabecera(jugando) {
  const esc = e.mesa?.escena || {};
  $("m-escena-titulo").textContent = jugando ? (esc.titulo || "La Mesa") : "Sala de espera";
  $("m-escena-sub").textContent = jugando ? (esc.sub || "") : "";
  const ambiente = jugando ? (e.mesa?.ambiente || []) : [];
  $("m-ambiente").textContent = ambiente.join(", ");
}

function pintarSala() {
  const abierta = !!e.mesa?.abierta;
  $("m-sala-luz").classList.toggle("abierta", abierta);
  if (e.sinPermiso) {
    $("m-sala-titulo").textContent = "La mesa todavía no está preparada";
    $("m-sala-sub").textContent = "Tu DJ tiene que actualizar las reglas de Firebase.";
  } else if (e.soyDJ) {
    $("m-sala-titulo").textContent = abierta ? "La mesa está abierta" : "La mesa está cerrada";
    $("m-sala-sub").textContent = abierta ? "" : "Tus jugadores esperan aquí hasta que la abras.";
  } else {
    $("m-sala-titulo").textContent = abierta ? "La mesa está abierta" : "La mesa está cerrada";
    $("m-sala-sub").textContent = e.aviso || (abierta
      ? "Cuando quieras, entra."
      : !e.personaje ? "Tu DJ todavía no te ha asignado personaje." : "Tu DJ la abrirá cuando vaya a empezar la partida.");
  }

  const djConectado = !!e.mesa?.abierta && rastreador.presente("dj");
  const filas = conectados().map(([id, pr]) => {
    const c = id === e.uid ? (cartaPropia() || pr.carta || {}) : (pr.carta || {});
    const dentro = id === e.uid ? e.dentro : pr.enMesa;
    return `<li><span class="ini">${retratoHtml(c.retrato, c.nombre || pr.usuario)}</span>
      <span class="nombre">${escapar(c.nombre || pr.usuario || "?")}${id === e.uid ? " <small>Tú</small>" : `<small>${escapar(pr.usuario || "")}</small>`}</span>
      <span class="estado ${dentro ? "dentro" : ""}">${dentro ? "En la mesa" : "En la sala"}</span></li>`;
  });
  if (!e.soyDJ) filas.unshift(`<li><span class="ini">DJ</span><span class="nombre">Tu DJ</span><span class="estado ${djConectado ? "dentro" : ""}">${djConectado ? "Conectado" : "No conectado"}</span></li>`);
  $("m-sala-lista").innerHTML = filas.length ? filas.join("") : '<li class="mj-suave">Todavía no hay nadie.</li>';

  const bEntrar = $("m-entrar");
  bEntrar.classList.toggle("oculto", e.soyDJ || !abierta || !e.personaje);
  bEntrar.disabled = e.entrando;
  bEntrar.textContent = e.entrando ? "Entrando…" : "Entrar en la mesa";
  $("m-abrir").classList.toggle("oculto", !e.soyDJ || abierta);
}

function pintarJuego() {
  const esc = e.mesa?.escena || {};
  const img = $("m-escena-img");
  if (esc.imagen) { if (img.getAttribute("src") !== esc.imagen) img.src = esc.imagen; img.classList.remove("oculto"); }
  else img.classList.add("oculto");
  $("m-narra").classList.toggle("oculto", !esc.texto);
  $("m-narra-texto").textContent = esc.texto || "";

  // Adversarios en escena: nombre, barra de vida y estados.
  const advs = Object.entries(e.escena).map(([id, a]) => ({ id, ...a })).sort((a, b) => (a.orden || 0) - (b.orden || 0));
  $("m-enemigos-zona").classList.toggle("oculto", !advs.length);
  $("m-enemigos-zona").dataset.cuantos = cuantos(advs.length);
  pintarRejillaCartas($("m-enemigos"), advs.map((a) => ({ clave: a.id, adv: a, nombre: a.etiqueta || a.nombre })), {
    clase: "mj-medallon adversario",
    html: htmlAdversario,
    medida: (x) => Math.round((1 - Number(x.adv.restante ?? 1)) * 1000),
    estado: (x) => (x.adv.derrotado ? "derrotado" : "activo")
  });

  // Cuenta atrás.
  const ca = e.mesa?.cuentaAtras;
  const hayCuenta = !!(ca && Number(ca.max) > 0);
  $("m-cuenta").classList.toggle("oculto", !hayCuenta);
  if (hayCuenta) {
    const valor = Math.max(0, Math.min(Number(ca.max), Number(ca.valor) || 0));
    $("m-cuenta-nombre").textContent = `${ca.nombre || "Cuenta atrás"}: ${valor}`;
    $("m-cuenta-casillas").innerHTML = Array.from({ length: Number(ca.max) }, (_, i) => `<i class="${i < valor ? "llena" : ""}"></i>`).join("");
    $("m-cuenta").classList.toggle("urgente", valor <= 1);
  }
  document.querySelectorAll("#m-cuenta-menos, #m-cuenta-mas").forEach((b) => b.classList.toggle("oculto", !e.soyDJ || !hayCuenta));

  if (!e.soyDJ && e.personaje) pintarPropio();

  // El grupo: los demás que están en la mesa (el DJ los ve a todos).
  const dueno = duenoFoco();
  const otros = enMesa().filter(([id]) => e.soyDJ || id !== e.uid);
  const grupo = $("m-grupo");
  pintarRejillaCartas(grupo, otros.map(([id, pr]) => ({
    clave: id,
    carta: pr.carta || { nombre: pr.usuario || "?", recursos: {}, max: {} },
    foco: dueno === id ? "tomado" : pr.foco === "pedido" ? "pedido" : "libre"
  })), { clase: "mj-medallon", html: htmlCompanero });
  [...grupo.children].forEach((n) => {
    const f = n.dataset.clave === dueno ? "tomado" : e.presencias[n.dataset.clave]?.foco === "pedido" ? "pedido" : "libre";
    n.classList.toggle("foco", f === "tomado");
    n.classList.toggle("pide", f === "pedido");
  });
  grupo.classList.toggle("oculto", !otros.length);
  grupo.dataset.cuantos = cuantos(otros.length);
}

// Cuantos más hay en un lado, más pequeños los medallones; a partir de seis, en dos columnas.
const cuantos = (n) => (n > 5 ? "muchos" : n > 4 ? "varios" : "pocos");

const ICONO = {
  vida: "M12 20.5l-1.2-1.1C5.4 14.5 2 11.4 2 7.6 2 4.5 4.4 2 7.5 2c1.7 0 3.4.8 4.5 2.1C13.1 2.8 14.8 2 16.5 2 19.6 2 22 4.5 22 7.6c0 3.8-3.4 6.9-8.8 11.8L12 20.5z",
  estres: "M13 2L4 14h7l-1 8 9-12h-7l1-8z",
  esperanza: "M12 2l2.6 6.9L22 12l-7.4 3.1L12 22l-2.6-6.9L2 12l7.4-3.1z",
  armadura: "M12 2l8 3v6c0 5-3.4 9.3-8 11-4.6-1.7-8-6-8-11V5l8-3z"
};
const icono = (clave) => `<svg class="mj-icono ${clave}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONO[clave]}"/></svg>`;
// En Vida y Armadura se enseña lo que queda; en Estrés y Esperanza, lo que hay marcado.
const QUEDA = { vida: true, armadura: true };

function htmlCompanero(x) {
  const c = x.carta;
  const max = Number(c.max?.vida) || 0;
  const vida = Math.max(0, max - (Number(c.recursos?.vida) || 0));
  const foco = x.foco === "tomado" ? "Tiene el foco" : x.foco === "pedido" ? "Pide el foco" : "";
  return `
    <div class="mj-medalla">${aroVida(vida, max)}<div class="mj-cara">${caraHtml(c.retrato)}</div></div>
    <div class="mj-placa"><strong>${escapar(c.nombre || "?")}</strong></div>
    <div class="mj-cifras">
      <span title="Vida que le queda">${icono("vida")}${vida}/${max}</span>
      <span title="Estrés marcado">${icono("estres")}${Number(c.recursos?.estres) || 0}</span>
      <span title="Esperanza">${icono("esperanza")}${Number(c.recursos?.esperanza) || 0}</span>
    </div>
    ${foco ? `<div class="mj-aviso-foco">${foco}</div>` : ""}`;
}

// De un adversario los jugadores ven cuánto le queda en el aro, sin números.
function htmlAdversario(x) {
  const a = x.adv;
  const pct = Math.max(0, Math.min(1, Number(a.restante ?? 1)));
  const estado = a.derrotado ? "Derrotado" : pct >= 0.999 ? "Ileso" : pct > 2 / 3 ? "Tocado" : pct > 1 / 3 ? "Herido" : "Malherido";
  return `
    <div class="mj-medalla" role="img" aria-label="${escapar(x.nombre)}: ${estado}">${aroVida(pct, 0)}<div class="mj-cara">${caraHtml(a.retrato, "agente")}</div></div>
    <div class="mj-placa"><strong>${escapar(x.nombre)}</strong></div>
    ${a.derrotado || (a.condiciones || []).length ? `<div class="mj-estados">${(a.derrotado ? ["Derrotado"] : a.condiciones).map((c) => `<span>${escapar(c)}</span>`).join("")}</div>` : ""}`;
}

function pintarPropio() {
  const p = e.personaje;
  const v = valoresDe(p);
  const c = cartaPropia();
  const foco = focoDe(e.uid);
  const vidaMax = Number(v.vidaMax) || 0;
  const recursos = Object.entries(RECURSOS).map(([clave, r]) => {
    const max = Number(r.max(p)) || 0;
    const marcado = valorRecurso(p, clave);
    const valor = QUEDA[clave] ? Math.max(0, max - marcado) : marcado;
    let casillas = "";
    for (let i = 0; i < max; i++) {
      casillas += `<button type="button" class="${i < valor ? "llena" : ""}" data-casilla="${clave}" data-i="${i}" aria-label="${r.nombre}: ${i + 1} de ${max}" aria-pressed="${i < valor}"></button>`;
    }
    return `<div class="mj-recurso ${clave}">${icono(clave)}<span class="nombre">${r.nombre}</span>
      <div class="mj-casillas">${casillas || '<span class="mj-suave">Sin casillas</span>'}</div><b>${valor}/${max}</b></div>`;
  }).join("");
  const html = `
    <div class="mj-yo">
      <div class="mj-medalla">${aroVida(Math.max(0, vidaMax - valorRecurso(p, "vida")), vidaMax)}<div class="mj-cara">${caraHtml(c.retrato)}</div></div>
      <div class="mj-placa"><strong>${escapar(c.nombre)}</strong></div>
    </div>
    <div class="mj-recursos">
      ${recursos}
      <dl class="mj-datos">
        <div><dt>Evasión</dt><dd>${escapar(v.evasion ?? "—")}</dd></div>
        <div><dt>Umbral mayor</dt><dd>${escapar(v.umbralMayor ?? "—")}</dd></div>
        <div><dt>Umbral severo</dt><dd>${escapar(v.umbralGrave ?? "—")}</dd></div>
      </dl>
    </div>`;
  const textoFoco = foco === "pedido" ? "Tomar el foco" : foco === "tomado" ? "Soltar el foco" : "Pedir el foco";
  const htmlFoco = `
    <button type="button" class="mj-boton-foco" data-foco="${foco === "libre" ? "pedido" : foco === "pedido" ? "tomado" : "libre"}">${textoFoco}</button>
    ${foco === "pedido" ? '<button type="button" class="mj-enlace" data-foco="libre">Retirar petición</button>' : ""}
    ${e.errorFoco ? `<p class="mj-error-mini">${escapar(e.errorFoco)}</p>` : ""}`;
  const hud = $("m-hud");
  hud.classList.toggle("foco", foco === "tomado");
  hud.classList.toggle("pide", foco === "pedido");
  if (html !== ultimoPropio) {
    // Al repintar, el cursor del teclado se queda en la casilla que se acababa de tocar.
    const d = document.activeElement?.dataset?.casilla ? { ...document.activeElement.dataset } : null;
    $("m-propio").innerHTML = html; ultimoPropio = html;
    if (d) $("m-propio").querySelector(`[data-casilla="${d.casilla}"][data-i="${d.i}"]`)?.focus({ preventScroll: true });
  }
  if ($("m-foco")._html !== htmlFoco) { $("m-foco").innerHTML = htmlFoco; $("m-foco")._html = htmlFoco; }
  dibujarMarco($("m-hud"));
}

/* ---------- herramientas y mapa del DJ ---------- */

const contextoMesa = () => ({
  uid: e.uid, usuario: e.usuario, soyDJ: e.soyDJ,
  personaje: e.personaje, personajeId: e.personajeId, bib: e.bib, mesa: e.mesa,
  presencias: e.presencias, botin: e.botin, reclamos: e.reclamos,
  escena: Object.entries(e.escena).map(([id, a]) => ({ id, ...a })).sort((a, b) => (a.orden || 0) - (b.orden || 0))
});

// Lo que cambia de los botones según la mesa: el de Botín sale solo si hay uno, y los del DJ dicen qué hacen.
function pintarControles() {
  const hay = !!e.botin?.abierto;
  document.querySelector('.mj-herramienta[data-capa="botin"]').classList.toggle("oculto", !hay);
  $("m-botin").setAttribute("aria-pressed", String(hay));
  $("m-botin").textContent = hay ? "Ver el botín" : "Botín";
  const cartas = !!e.mesa?.cambioCartas;
  $("m-cambio-cartas").setAttribute("aria-pressed", String(cartas));
  $("m-cambio-cartas").textContent = cartas ? "Cerrar cambio de cartas" : "Abrir cambio de cartas";
}

// El botín y sus reclamos los siguen igual el DJ y los jugadores.
function seguirDatosBotin() {
  onSnapshot(doc(db, "mesa", "botin"), (d) => { e.botin = d.exists() ? d.data({ serverTimestamps: "estimate" }) : null; pintar(); }, () => {});
  onSnapshot(collection(db, "reclamos"), (s) => { e.reclamos = {}; s.forEach((d) => { e.reclamos[d.id] = d.data(); }); pintar(); }, () => {});
}

function pintarHerramientas() {
  const abierta = capaAbierta();
  document.querySelectorAll(".mj-herramienta").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.capa === abierta)));
  document.body.dataset.capa = abierta || "";
}

function alternarHerramienta(tipo) {
  if (capaAbierta() === tipo) cerrarCapa(); else abrirCapa(tipo);
  pintarHerramientas();
}

// El DJ puede enseñar el mapa a todos (mesa/estado.vista = "mapa"). Solo se abre o se cierra
// cuando él lo cambia: si un jugador lo cierra para mirar otra cosa, no se le vuelve a abrir.
let mapaDelDJ = false;
function seguirMapaDelDJ(jugando) {
  const quiere = jugando && e.mesa?.vista === "mapa";
  $("m-mapa-todos").setAttribute("aria-pressed", String(e.mesa?.vista === "mapa"));
  $("m-mapa-todos").textContent = e.mesa?.vista === "mapa" ? "Quitar el mapa" : "Mapa a todos";
  if (quiere === mapaDelDJ) return;
  mapaDelDJ = quiere;
  if (quiere && capaAbierta() !== "mapa") abrirCapa("mapa");
  else if (!quiere && capaAbierta() === "mapa") cerrarCapa();
  pintarHerramientas();
}

/* ---------- sonido de prueba ---------- */

let audio = null;
function probarSonido() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const ahora = audio.currentTime;
    const vol = volumen() / 100;
    [[660, 0], [880, 0.18], [1320, 0.36]].forEach(([f, t]) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ahora + t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.35 * vol), ahora + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ahora + t + 0.45);
      o.connect(g).connect(audio.destination);
      o.start(ahora + t); o.stop(ahora + t + 0.5);
    });
  } catch { /* sin audio */ }
}

function prepararSala() {
  const rango = $("m-volumen");
  const pintarVol = () => { $("m-volumen-valor").textContent = `${rango.value} %`; };
  rango.value = String(volumen());
  pintarVol();
  rango.addEventListener("input", () => {
    try { localStorage.setItem(CLAVE_VOLUMEN, rango.value); } catch { /* nada */ }
    pintarVol();
    refrescarAmbienteMesa();
  });
  $("m-probar").addEventListener("click", probarSonido);
  $("m-entrar").addEventListener("click", entrar);
}

/* ---------- eventos comunes ---------- */

function prepararEventos() {
  $("salir").addEventListener("click", async () => {
    if (e.dentro) await salir();
    await signOut(auth);
    window.location.replace("index.html");
  });

  $("m-hud").addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.casilla) tocarCasilla(b.dataset.casilla, Number(b.dataset.i));
    else if (b.dataset.capa) alternarHerramienta(b.dataset.capa);
    else if (b.dataset.foco) tocarFoco(b.dataset.foco);
  });

  new ResizeObserver(() => dibujarMarco($("m-hud"))).observe($("m-hud"));

  const panelHistorial = $("m-historial-panel");
  const alternarHistorial = (abrir) => {
    panelHistorial.classList.toggle("oculto", !abrir);
    $("m-historial").setAttribute("aria-expanded", String(abrir));
  };
  $("m-historial").addEventListener("click", () => alternarHistorial(panelHistorial.classList.contains("oculto")));
  panelHistorial.addEventListener("click", (ev) => { if (ev.target.closest("[data-cerrar-historial]")) alternarHistorial(false); });

  // Lo último que ha pasado se enseña unos segundos y se retira; el resto está en Historial.
  let primero = true, retirar = null;
  new MutationObserver(() => {
    const li = $("m-registro").querySelector("li");
    const ult = $("m-ultimo");
    if (!li || li.classList.contains("suave")) { primero = false; return; }
    if (li.innerHTML === ult.dataset.ultimo) return;
    ult.dataset.ultimo = li.innerHTML;
    if (primero) { primero = false; return; }
    const copia = li.cloneNode(true);
    copia.querySelector(".mono")?.remove();
    ult.innerHTML = copia.innerHTML;
    ult.classList.toggle("oculto", $("m-juego").classList.contains("oculto"));
    clearTimeout(retirar);
    retirar = setTimeout(() => ult.classList.add("oculto"), 8000);
  }).observe($("m-registro"), { childList: true });
}

/* ---------- jugador ---------- */

function iniciarJugador(uid) {
  e.uid = uid;
  document.querySelectorAll(".solo-dj").forEach((el) => el.classList.add("oculto"));
  prepararSala();
  iniciarVisor({ activo: () => e.dentro, registro: "m-registro" });
  escucharCriticos();
  iniciarMensajes({ uid, nombre: () => e.personaje?.nombre || e.usuario || "" });

  seguirDatosBotin();
  let dejarFicha = null;
  onSnapshot(collection(db, "biblioteca"), (s) => {
    e.bib = {};
    s.forEach((d) => { e.bib[d.id] = d.data(); });
    alCambiarPersonaje();
  }, () => {});

  onSnapshot(doc(db, "usuarios", uid), (d) => {
    if (!d.exists()) return avisar("Tu usuario todavía no está preparado. Avisa a tu DJ.");
    const datos = d.data();
    e.usuario = datos.usuario || "";
    if (dejarFicha) { dejarFicha(); dejarFicha = null; }
    if (!datos.personajeActivo) {
      e.personaje = null; e.personajeId = null;
      pintar();
      return avisar("Tu DJ todavía no te ha asignado personaje. Podrás entrar en cuanto lo haga.");
    }
    e.personajeId = datos.personajeActivo;
    dejarFicha = onSnapshot(doc(db, "personajes", e.personajeId), (f) => {
      if (!f.exists()) { e.personaje = null; pintar(); return avisar("No se encuentra tu ficha. Avisa a tu DJ."); }
      e.personaje = f.data();
      avisar("");
      alCambiarPersonaje();
    }, () => avisar("No se ha podido cargar tu ficha. Avisa a tu DJ."));
  }, () => avisar("No se ha podido cargar tu información. Recarga la página."));

  onSnapshot(doc(db, "mesa", "estado"), (d) => {
    e.sinPermiso = false;
    e.mesa = d.exists() ? d.data({ serverTimestamps: "estimate" }) : { abierta: false };
    rastreador.anotar("dj", e.mesa.djLatido);
    if (!e.mesa.abierta && e.dentro) salir("Tu DJ ha cerrado la mesa.");
    intentarVolver();
    pintar();
  }, () => { e.sinPermiso = true; e.mesa = e.mesa || { abierta: false }; pintar(); });

  onSnapshot(collection(db, "presencia"), (s) => {
    e.presencias = {};
    s.forEach((d) => {
      e.presencias[d.id] = d.data({ serverTimestamps: "estimate" });
      rastreador.anotar(d.id, e.presencias[d.id].latido);
    });
    const propia = !!e.presencias[uid]?.enMesa;
    // Mi documento ha pasado de dentro a fuera sin que yo saliera: me ha sacado el DJ.
    if (e.dentro && !e.entrando && e.propiaAntes && !propia) salir(e.mesa?.abierta ? "Tu DJ te ha sacado de la mesa." : "Tu DJ ha cerrado la mesa.");
    e.propiaAntes = propia;
    pintar();
  }, () => { e.sinPermiso = true; pintar(); });

  onSnapshot(collection(db, "escena"), (s) => {
    e.escena = {};
    s.forEach((d) => { e.escena[d.id] = d.data(); });
    pintar();
  }, () => {});

  // Al cerrar la pestaña se sale de la mesa; si solo se recarga, se vuelve a entrar.
  window.addEventListener("pagehide", () => {
    if (!e.dentro) return;
    e.dentro = false;
    updateDoc(doc(db, "presencia", uid), { enMesa: false }).catch(() => {});
  });
  window.addEventListener("pageshow", (ev) => { if (ev.persisted) intentarVolver(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") latir(); });
  setInterval(pintar, 10000);
}

function alCambiarPersonaje() {
  if (e.personaje) {
    const carta = cartaPropia();
    const texto = JSON.stringify(carta);
    if (texto !== ultimaCarta && e.presencias[e.uid]) {
      ultimaCarta = texto;
      updateDoc(doc(db, "presencia", e.uid), { carta, personajeId: e.personajeId }).catch(() => {});
    }
    anunciarseEnSala();
  }
  intentarVolver();
  pintar();
}

/* ---------- DJ ---------- */

function iniciarDJ(uid) {
  e.soyDJ = true;
  e.uid = uid;
  document.body.classList.add("es-dj");
  document.querySelectorAll(".solo-dj").forEach((el) => el.classList.remove("oculto"));
  const volver = $("m-volver");
  volver.href = "dj.html";
  volver.textContent = "Vista del DJ";
  prepararSala();

  let latidoDJ = null;
  const latirDJ = () => { if (e.mesa?.abierta) updateDoc(doc(db, "mesa", "estado"), { djLatido: serverTimestamp() }).catch(() => {}); };

  async function cambiarMiedo(delta) {
    const actual = Number(e.mesa?.miedo) || 0;
    const nuevo = Math.max(0, Math.min(MIEDO_MAX, actual + delta));
    if (nuevo !== actual) await updateDoc(doc(db, "mesa", "estado"), { miedo: nuevo }).catch(() => avisar("No se ha podido cambiar el Miedo."));
  }
  async function cambiarCuenta(delta) {
    const ca = e.mesa?.cuentaAtras;
    if (!ca) return;
    const valor = Math.max(0, Math.min(Number(ca.max) || 0, (Number(ca.valor) || 0) + delta));
    await updateDoc(doc(db, "mesa", "estado"), { "cuentaAtras.valor": valor }).catch(() => avisar("No se ha podido cambiar la cuenta atrás."));
  }
  $("m-miedo-menos").addEventListener("click", () => cambiarMiedo(-1));
  $("m-miedo-mas").addEventListener("click", () => cambiarMiedo(1));
  $("m-cuenta-menos").addEventListener("click", () => cambiarCuenta(-1));
  $("m-cuenta-mas").addEventListener("click", () => cambiarCuenta(1));
  $("m-mapa-todos").addEventListener("click", () => {
    const vista = e.mesa?.vista === "mapa" ? null : "mapa";
    updateDoc(doc(db, "mesa", "estado"), { vista }).catch(() => avisar("No se ha podido cambiar lo que ve la mesa."));
  });
  $("m-botin").addEventListener("click", () => abrirCapa(e.botin?.abierto ? "botin" : "botinDJ"));
  $("m-bloquear").addEventListener("click", () => abrirCapa("jugadoresDJ"));
  $("m-cambio-cartas").addEventListener("click", () => {
    updateDoc(doc(db, "mesa", "estado"), { cambioCartas: !e.mesa?.cambioCartas }).catch(() => avisar("No se ha podido cambiar."));
  });
  seguirDatosBotin();
  $("m-editar-escena").addEventListener("click", () => abrirCapa("escenaDJ"));
  $("m-editar-cuenta").addEventListener("click", () => abrirCapa("cuentaDJ"));
  $("m-grabar").addEventListener("click", (ev) => {
    const activo = document.body.classList.toggle("grabando");
    ev.currentTarget.setAttribute("aria-pressed", String(activo));
    ev.currentTarget.textContent = activo ? "Salir del modo grabación" : "Modo grabación";
  });
  $("m-abrir").addEventListener("click", async () => {
    $("m-abrir").disabled = true;
    try {
      await setDoc(doc(db, "mesa", "estado"), { abierta: true, abiertaEn: serverTimestamp(), cerradaEn: null, djLatido: serverTimestamp() }, { merge: true });
    } catch { avisar("No se ha podido abrir la mesa."); }
    $("m-abrir").disabled = false;
  });

  onSnapshot(doc(db, "mesa", "estado"), (d) => {
    e.mesa = d.exists() ? d.data({ serverTimestamps: "estimate" }) : { abierta: false };
    if (e.mesa.abierta && !latidoDJ) { latidoDJ = setInterval(latirDJ, LATIDO_MS); latirDJ(); }
    if (!e.mesa.abierta && latidoDJ) { clearInterval(latidoDJ); latidoDJ = null; }
    pintar();
  }, () => avisar("Firebase ha bloqueado el acceso a la mesa. Revisa las reglas."));

  onSnapshot(collection(db, "presencia"), (s) => {
    e.presencias = {};
    s.forEach((d) => {
      e.presencias[d.id] = d.data({ serverTimestamps: "estimate" });
      rastreador.anotar(d.id, e.presencias[d.id].latido);
    });
    pintar();
  }, () => {});

  onSnapshot(collection(db, "escena"), (s) => {
    e.escena = {};
    s.forEach((d) => { e.escena[d.id] = d.data(); });
    pintar();
  }, () => {});

  // Solo las tiradas públicas: las ocultas del DJ nunca salen en la Mesa.
  iniciarVisor({ esDJ: false, registro: "m-registro" });
  escucharCriticos();
  setInterval(pintar, 10000);
}

/* ---------- arranque ---------- */

iniciarCapas(contextoMesa, { alCerrar: () => { pintarHerramientas(); pintar(); }, alAbrir: pintarHerramientas });
prepararEventos();

let iniciado = false;
onAuthStateChanged(auth, (u) => {
  if (!u) return window.location.replace("index.html");
  if (iniciado) return;
  iniciado = true;
  if (u.uid === DJ_UID) iniciarDJ(u.uid); else iniciarJugador(u.uid);
  // Sonidos, música, ambiente y multimedia que lanza el DJ (necesitan la sesión iniciada).
  iniciarAmbienteMesa({
    activo: () => (e.soyDJ ? !!e.mesa?.abierta : e.dentro),
    volumen: () => volumen(),
    esDJ: () => e.soyDJ,
    quitarParaTodos: () => setDoc(doc(db, "mesa", "multimedia"), { url: null, en: serverTimestamp() }).catch(() => {})
  });
});

vigilarVersion();

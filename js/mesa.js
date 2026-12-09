// La Mesa (mesa.html): sala de espera y pantalla de juego.
// - Jugador: espera en la sala, entra en la mesa y juega con su panel (casillas a mano, Acciones,
//   Mis cartas, foco, mapa, inventario y notas). Los dados los tira cada uno con los suyos.
// - DJ: ve lo mismo que los jugadores, sin nada secreto, y añade abrir la mesa, el Miedo,
//   la escena (título, narración, imagen, ambiente), la cuenta atrás y el modo grabación.
// Datos: mesa/estado (lo escribe el DJ), presencia/{uid} (cada jugador el suyo),
// escena (adversarios públicos), personajes/{id} (la ficha del jugador), tiradas (registro).
import { auth, db, DJ_UID, escapar } from "./firebase.js";
import {
  LATIDO_MS, MIEDO_MAX, cartaDesdePersonaje, pintarRejillaCartas, crearRastreador, fechaMs, htmlAdversarioPublico, htmlMiedo
} from "./mesa-comun.js";
import { RECURSOS, valorRecurso, textoRecurso, registrar } from "./comun.js";
import { iniciarVisor } from "./visor-tiradas.js";
import { vigilarVersion } from "./version.js";
import { iniciarCapas, abrirCapa } from "./mesa-capas.js";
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
  mesa: null, presencias: {}, escena: {},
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
  const despues = antes === i + 1 ? i : i + 1;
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
  $("m-grupo").classList.toggle("oculto", !jugando);
  $("m-historial").classList.toggle("oculto", !jugando);
  $("m-ultimo").classList.toggle("oculto", !jugando || !$("m-ultimo").textContent);
  $("m-miedo").classList.toggle("oculto", !abierta);
  $("m-miedo").innerHTML = htmlMiedo(e.mesa.miedo);
  pintarCabecera(jugando);
  if (jugando) pintarJuego(); else pintarSala();
}

function pintarCabecera(jugando) {
  const esc = e.mesa?.escena || {};
  $("m-escena-titulo").textContent = jugando ? (esc.titulo || "La Mesa") : "Sala de espera";
  $("m-escena-sub").textContent = jugando ? (esc.sub || "") : "";
  const ambiente = jugando ? (e.mesa?.ambiente || []) : [];
  $("m-ambiente").innerHTML = ambiente.map((a) => `<span>${escapar(a)}</span>`).join("");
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
  pintarRejillaCartas($("m-enemigos"), advs.map((a) => ({ clave: a.id, adv: a, nombre: a.etiqueta || a.nombre })), {
    clase: "adv-mesa",
    html: htmlAdversarioPublico,
    medida: (x) => Math.round((1 - Number(x.adv.restante ?? 1)) * 1000),
    estado: (x) => (x.adv.derrotado ? "derrotado" : "activo")
  });

  // Cuenta atrás.
  const ca = e.mesa?.cuentaAtras;
  const hayCuenta = !!(ca && Number(ca.max) > 0);
  $("m-cuenta").classList.toggle("oculto", !hayCuenta);
  if (hayCuenta) {
    const valor = Math.max(0, Math.min(Number(ca.max), Number(ca.valor) || 0));
    $("m-cuenta-nombre").textContent = `${ca.nombre || "Cuenta atrás"} · ${valor}`;
    $("m-cuenta-relleno").style.height = `${(valor / Number(ca.max)) * 100}%`;
  }
  document.querySelectorAll("#m-cuenta-menos, #m-cuenta-mas").forEach((b) => b.classList.toggle("oculto", !e.soyDJ || !hayCuenta));

  // Tu panel (solo jugadores).
  $("m-propio").classList.toggle("oculto", e.soyDJ || !e.personaje);
  $("m-juego").style.gridTemplateColumns = e.soyDJ || !e.personaje ? "minmax(0, 1fr) auto" : "";
  if (!e.soyDJ && e.personaje) pintarPropio();

  // El grupo: los demás que están en la mesa (el DJ los ve a todos).
  const dueno = duenoFoco();
  const otros = enMesa().filter(([id]) => e.soyDJ || id !== e.uid);
  const grupo = $("m-grupo");
  pintarRejillaCartas(grupo, otros.map(([id, pr]) => ({
    clave: id,
    carta: pr.carta || { nombre: pr.usuario || "?", recursos: {}, max: {} },
    foco: dueno === id ? "tomado" : pr.foco === "pedido" ? "pedido" : "libre"
  })), { clase: "mj-pj", html: htmlCompanero });
  [...grupo.children].forEach((n) => {
    const f = n.dataset.clave === dueno ? "tomado" : e.presencias[n.dataset.clave]?.foco === "pedido" ? "pedido" : "libre";
    n.classList.toggle("foco", f === "tomado");
    n.classList.toggle("pide", f === "pedido");
  });
  grupo.classList.toggle("oculto", !otros.length);
}

function barritas(marcadas, max, color) {
  let h = "";
  for (let i = 0; i < max; i++) h += `<i class="${i < marcadas ? "llena" : ""}"></i>`;
  return `<div class="mj-barritas" style="color:${color}">${h}</div>`;
}

function htmlCompanero(x) {
  const c = x.carta;
  const etiqueta = x.foco === "tomado" ? "<span>FOCO</span>" : x.foco === "pedido" ? '<span class="pide">PIDE FOCO</span>' : "";
  return `
    <div class="mj-pj-retrato">${retratoHtml(c.retrato, c.nombre)}</div>
    <div class="mj-pj-cuerpo">
      <div class="mj-pj-cabeza"><strong>${escapar(c.nombre || "?")}</strong>${etiqueta}</div>
      ${barritas(Number(c.recursos?.vida) || 0, Number(c.max?.vida) || 0, "var(--j-vida)")}
      ${barritas(Number(c.recursos?.estres) || 0, Number(c.max?.estres) || 0, "var(--j-estres)")}
      <div class="mj-pj-esp">Esperanza <b>${Number(c.recursos?.esperanza) || 0}</b></div>
    </div>`;
}

const COLOR_RECURSO = { vida: "var(--j-vida)", estres: "var(--j-estres)", esperanza: "var(--j-esperanza)", armadura: "var(--j-armadura)" };

function pintarPropio() {
  const p = e.personaje;
  const v = p.valores || {};
  const c = cartaPropia();
  const foco = focoDe(e.uid);
  const recursos = Object.entries(RECURSOS).map(([clave, r]) => {
    const valor = valorRecurso(p, clave);
    const max = Number(r.max(p)) || 0;
    let botones = "";
    for (let i = 0; i < max; i++) {
      botones += `<button type="button" class="${i < valor ? "llena" : ""}" data-casilla="${clave}" data-i="${i}" aria-label="${r.nombre}: casilla ${i + 1}"></button>`;
    }
    const texto = clave === "vida" ? `${valor} de ${max} marcadas` : `${valor} de ${max}`;
    return `<div class="mj-recurso"><div class="mj-recurso-cabeza"><b style="color:${COLOR_RECURSO[clave]}">${r.nombre.toUpperCase()}</b><span>${texto}</span></div>
      <div class="mj-casillas ${clave === "esperanza" ? "rombos" : ""}" style="color:${COLOR_RECURSO[clave]}">${botones}</div></div>`;
  }).join("");
  const insignia = foco === "tomado" ? '<span class="mj-insignia foco">FOCO</span>' : foco === "pedido" ? '<span class="mj-insignia pide">PIDE FOCO</span>' : "";
  const textoFoco = foco === "pedido" ? "Tomar foco" : foco === "tomado" ? "Soltar foco" : "Pedir foco";
  const html = `
    <div class="mj-yo">
      <div class="mj-retrato">${retratoHtml(c.retrato, c.nombre)}</div>
      <div class="mj-yo-nombre"><strong>${escapar(c.nombre)}</strong><span>${escapar(c.linea || "")}</span></div>
      ${insignia}
    </div>
    ${recursos}
    <div class="mj-datos">
      <div><small>Evasión</small><strong>${escapar(v.evasion ?? "—")}</strong></div>
      <div><small>Mayor</small><strong>${escapar(v.umbralMayor ?? "—")}</strong></div>
      <div><small>Severo</small><strong>${escapar(v.umbralGrave ?? "—")}</strong></div>
    </div>
    <div style="flex:1"></div>
    <button type="button" class="mj-principal" data-capa="acciones">ACCIONES</button>
    <div class="mj-fila dos">
      <button type="button" class="mj-boton-fino" data-capa="cartas">Mis cartas</button>
      <button type="button" class="mj-boton-fino ${foco === "pedido" ? "pide" : foco === "tomado" ? "foco" : ""}" data-foco="${foco === "libre" ? "pedido" : foco === "pedido" ? "tomado" : "libre"}">${textoFoco}</button>
    </div>
    ${foco === "pedido" ? '<button type="button" class="mj-enlace" data-foco="libre">Retirar petición</button>' : ""}
    ${e.errorFoco ? `<p class="mj-error-mini">${escapar(e.errorFoco)}</p>` : ""}
    <div class="mj-fila tres">
      <button type="button" class="mj-boton-fino" data-capa="mapa">Mapa</button>
      <button type="button" class="mj-boton-fino" data-capa="inventario">Inventario</button>
      <button type="button" class="mj-boton-fino" data-capa="notas">Notas</button>
    </div>`;
  const panel = $("m-propio");
  panel.classList.toggle("foco", foco === "tomado");
  panel.classList.toggle("pide", foco === "pedido");
  if (html !== ultimoPropio) { panel.innerHTML = html; ultimoPropio = html; }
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

  $("m-propio").addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.casilla) tocarCasilla(b.dataset.casilla, Number(b.dataset.i));
    else if (b.dataset.capa) abrirCapa(b.dataset.capa);
    else if (b.dataset.foco) tocarFoco(b.dataset.foco);
  });

  const panelHistorial = $("m-historial-panel");
  const alternarHistorial = (abrir) => {
    panelHistorial.classList.toggle("oculto", !abrir);
    $("m-historial").setAttribute("aria-expanded", String(abrir));
  };
  $("m-historial").addEventListener("click", () => alternarHistorial(panelHistorial.classList.contains("oculto")));
  panelHistorial.addEventListener("click", (ev) => { if (ev.target.closest("[data-cerrar-historial]")) alternarHistorial(false); });

  // «Último:» en la cabecera: la línea más reciente del registro.
  new MutationObserver(() => {
    const li = $("m-registro").querySelector("li");
    const ult = $("m-ultimo");
    if (!li || li.classList.contains("suave")) { ult.textContent = ""; ult.classList.add("oculto"); return; }
    const copia = li.cloneNode(true);
    copia.querySelector(".mono")?.remove();
    ult.innerHTML = `Último: ${copia.innerHTML}`;
    ult.classList.toggle("oculto", $("m-juego").classList.contains("oculto"));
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
  volver.href = "dj-nueva.html";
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

iniciarCapas(() => ({
  uid: e.uid, usuario: e.usuario, soyDJ: e.soyDJ,
  personaje: e.personaje, personajeId: e.personajeId, bib: e.bib, mesa: e.mesa,
  escena: Object.entries(e.escena).map(([id, a]) => ({ id, ...a })).sort((a, b) => (a.orden || 0) - (b.orden || 0))
}), { alCerrar: () => pintar() });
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

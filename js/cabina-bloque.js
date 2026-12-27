// Un bloque suelto de la cabina, en grande, para otra pantalla (cabina-bloque.html?solo=enemigos).
// La cabina completa es cabina.html (js/cabina.js). Sin ?solo, se va allí.
// Jugadores (con lo urgente iluminado), enemigos (daño por nivel o por número), Miedo, cuenta atrás
// y guion de la escena. Al entrar pregunta cuántas pantallas hay y reparte: la Mesa en otra pantalla,
// y con tres, los enemigos en la tercera. Cada bloque se puede sacar a su propia ventana (?solo=bloque).
// Atajos: Q/W Miedo, A/S cuenta atrás, ←/→ elegir enemigo, 1/2/3 daño Menor/Mayor/Severo,
// D escribir daño, G siguiente paso del guion, ? ayuda.
import { auth, db, DJ_UID, escapar } from "./firebase.js";
import { LATIDO_MS, MIEDO_MAX, CONDICIONES, crearRastreador, fechaMs } from "./mesa-comun.js";
import {
  iniciarDatosEscena, instanciasEscena, alCambiarEscena, nombreDeInstancia, danarInstancia, marcarNivel,
  cambiarInstancia, alternarCondicionInstancia, alternarVisible, sacarInstancia, sacarDerrotados, avisoInstancia,
  esbirro, introducirEnMesa
} from "./escena-dj.js";
import { vigilarVersion } from "./version.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, onSnapshot, getDocs, setDoc, updateDoc, writeBatch, query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const parametros = new URLSearchParams(location.search);
const SOLO = parametros.get("solo"); // jugadores | enemigos | miedo | cuenta | guion
const nuevoId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

if (!SOLO) location.replace("cabina.html");

let mesa = { abierta: false };
let presencias = {};
let guion = [];
let noLeidos = [];
let elegido = null;
let biblioteca = null;
const rastreador = crearRastreador();
const fuera = {}; // bloque -> ventana abierta aparte

/* ---------- tamaño ---------- */

function escala() { try { return Number(localStorage.getItem("cabina-escala")) || 1.15; } catch { return 1.15; } }
function ponerEscala(v) {
  const e = Math.max(0.8, Math.min(1.8, Math.round(v * 100) / 100));
  try { localStorage.setItem("cabina-escala", String(e)); } catch { /* nada */ }
  document.documentElement.style.fontSize = `${16 * e}px`;
}

/* ---------- pintado ---------- */

const retrato = (url, nombre) => (url ? `<img src="${escapar(url)}" alt="">` : escapar((nombre || "?").charAt(0).toUpperCase()));
function casillas(n, max) {
  let h = "";
  for (let i = 0; i < max; i++) h += `<i class="${i < n ? "llena" : ""}"></i>`;
  return `<span class="cb-casillas">${h}</span>`;
}

function duenoFoco(lista) {
  let mejor = null;
  for (const [id, pr] of lista) if (pr.foco === "tomado" && (!mejor || fechaMs(pr.focoEn) >= fechaMs(mejor[1].focoEn))) mejor = [id, pr];
  return mejor?.[0] || null;
}

function pintarJugadores() {
  const caja = $("cb-jugadores");
  if (!caja) return;
  const lista = Object.entries(presencias).filter(([id, pr]) => pr.enMesa && rastreador.presente(id))
    .sort(([, a], [, b]) => fechaMs(a.entrada) - fechaMs(b.entrada));
  if (!lista.length) { caja.innerHTML = `<p class="cb-vacio">${mesa.abierta ? "Todavía no ha entrado nadie en la mesa." : "La mesa está cerrada."}</p>`; return; }
  const dueno = duenoFoco(lista);
  caja.innerHTML = lista.map(([id, pr]) => {
    const c = pr.carta || {};
    const r = c.recursos || {}, m = c.max || {};
    const vida = Number(r.vida) || 0, vMax = Number(m.vida) || 0;
    const estres = Number(r.estres) || 0, eMax = Number(m.estres) || 0;
    const esp = Number(r.esperanza) || 0, espMax = Number(m.esperanza) || 6;
    const caido = vMax && vida >= vMax;
    const malherido = !caido && vMax && vMax - vida <= 1;
    const estresado = eMax && estres >= eMax;
    const foco = dueno === id ? "foco" : pr.foco === "pedido" ? "pide" : "";
    const clases = [caido ? "caido" : malherido ? "malherido" : "", estresado ? "estresado" : "", foco].filter(Boolean).join(" ");
    const estado = caido ? "Caído" : malherido ? "Malherido · 1 de Vida" : estresado ? "Estrés al límite" : "";
    let rombos = "";
    for (let i = 0; i < espMax; i++) rombos += `<span class="rombo ${i < esp ? "llena" : ""}"></span>`;
    return `<article class="cb-pj ${clases}" aria-label="${escapar(c.nombre || pr.usuario || "")}">
      <div class="cb-pj-retrato">${retrato(c.retrato, c.nombre)}</div>
      <div class="cb-pj-cuerpo">
        <div class="cb-pj-nombre"><strong>${escapar(c.nombre || pr.usuario || "?")}</strong>
          ${foco === "foco" ? '<span class="cb-insignia foco">FOCO</span>' : foco === "pide" ? '<span class="cb-insignia pide">PIDE FOCO</span>' : ""}</div>
        ${estado ? `<span class="cb-estado-texto">${estado}</span>` : ""}
        <div class="cb-recurso vida" title="Vida marcada: ${vida} de ${vMax}"><b>VID</b>${casillas(vida, vMax)}</div>
        <div class="cb-recurso estres" title="Estrés: ${estres} de ${eMax}"><b>EST</b>${casillas(estres, eMax)}</div>
        ${Number(m.armadura) ? `<div class="cb-recurso armadura" title="Armadura: ${Number(r.armadura) || 0} de ${m.armadura}"><b>ARM</b>${casillas(Number(r.armadura) || 0, Number(m.armadura))}</div>` : ""}
        <div class="cb-esperanza" title="Esperanza: ${esp}">${rombos}<span>${esp}</span></div>
        <div class="cb-pj-acciones">
          <button type="button" data-foco="${id}" data-valor="${foco === "foco" ? "quitar" : "dar"}">${foco === "foco" ? "Quitar foco" : "Dar foco"}</button>
          <button type="button" data-sacar-pj="${id}">Sacar</button>
        </div>
      </div>
    </article>`;
  }).join("");
}

function pintarEnemigos() {
  const caja = $("cb-enemigos");
  if (!caja) return;
  const lista = instanciasEscena();
  if (elegido && !lista.some((x) => x.id === elegido)) elegido = null;
  const vivos = lista.filter((x) => !(x.vidaMax && x.vida >= x.vidaMax));
  if (!elegido && vivos.length) elegido = vivos[0].id;
  $("cb-derrotados")?.classList.toggle("oculto", vivos.length === lista.length);
  if (caja.querySelector(":focus")?.matches("input")) return;
  if (!lista.length) { caja.innerHTML = '<p class="cb-vacio">No hay enemigos en escena. Pulsa «+ Enemigo».</p>'; return; }
  caja.innerHTML = lista.map((x) => {
    const restante = Math.max(0, (Number(x.vidaMax) || 0) - (Number(x.vida) || 0));
    const derrotado = x.vidaMax && restante <= 0;
    const casi = !derrotado && x.vidaMax && restante <= 1;
    const minion = esbirro(x);
    const at = x.ataque || {};
    const aviso = avisoInstancia(x.id);
    const conds = x.condiciones || [];
    return `<article class="cb-adv ${elegido === x.id ? "elegido" : ""} ${derrotado ? "derrotado" : casi ? "casi" : ""} ${x.visible === false ? "oculto-jug" : ""}" data-adv="${x.id}">
      <div class="cb-adv-cabeza"><strong>${escapar(nombreDeInstancia(x))}</strong><span class="cb-adv-meta">${escapar([x.clase, `T${x.tier ?? 1}`].filter(Boolean).join(" · "))}</span></div>
      <div class="cb-adv-datos">
        <span>Dif. <b>${escapar(x.dificultad ?? "—")}</b></span>
        ${minion ? `<span>Esbirro <b>(${minion})</b></span>` : `<span>Mayor <b>${escapar(x.umbralMayor ?? "—")}</b></span><span>Severo <b>${escapar(x.umbralSevero ?? "—")}</b></span>`}
        ${x.visible === false ? "<span>Oculto a los jugadores</span>" : ""}
      </div>
      <div class="cb-adv-vida">${casillas(restante, Number(x.vidaMax) || 0)}<span class="num">${restante}/${x.vidaMax || 0}</span></div>
      ${x.estresMax ? `<div class="cb-recurso estres"><b>EST</b>${casillas(Number(x.estres) || 0, Number(x.estresMax))}
        <button type="button" class="cb-boton" data-estres="${x.id}" data-delta="1" aria-label="Marcar 1 de Estrés">+1</button></div>` : ""}
      ${derrotado ? "" : `<div class="cb-niveles">
        <button type="button" class="menor" data-nivel="1" data-id="${x.id}">Menor<small>marca 1${elegido === x.id ? " · tecla 1" : ""}</small></button>
        <button type="button" class="mayor" data-nivel="2" data-id="${x.id}">Mayor<small>marca 2${elegido === x.id ? " · tecla 2" : ""}</small></button>
        <button type="button" class="severo" data-nivel="3" data-id="${x.id}">Severo<small>marca 3${elegido === x.id ? " · tecla 3" : ""}</small></button>
      </div>`}
      <form class="cb-adv-fila" data-dano="${x.id}">
        <label class="sr-solo" for="dano-${x.id}">Daño</label>
        <input id="dano-${x.id}" type="number" min="0" inputmode="numeric" placeholder="Daño">
        <button type="submit" class="cb-boton">Aplicar</button>
        <button type="button" class="cb-boton" data-vida="${x.id}" data-delta="-1" title="Recuperar 1 de Vida" aria-label="Recuperar 1 de Vida">+1 ♥</button>
        <button type="button" class="cb-boton" data-vida="${x.id}" data-delta="1" title="Quitar 1 de Vida" aria-label="Quitar 1 de Vida">−1 ♥</button>
      </form>
      ${aviso ? `<p class="cb-adv-aviso">${escapar(aviso)}</p>` : ""}
      <div class="cb-conds">${CONDICIONES.map((c) => `<button type="button" data-cond="${escapar(c)}" data-id="${x.id}" aria-pressed="${conds.includes(c)}">${escapar(c)}</button>`).join("")}</div>
      ${at.nombre || at.dano ? `<div class="cb-adv-ataque">Ataque: ${escapar([at.modificador, at.nombre, at.alcance, at.dano].filter(Boolean).join(" · "))}</div>` : ""}
      <div class="cb-adv-fila">
        <button type="button" class="cb-boton" data-visible="${x.id}">${x.visible === false ? "Mostrar a los jugadores" : "Ocultar"}</button>
        <button type="button" class="cb-boton" data-sacar-adv="${x.id}">Sacar</button>
      </div>
    </article>`;
  }).join("");
}

function pintarMiedo() {
  const n = Number(mesa.miedo) || 0;
  if ($("cb-miedo-n")) $("cb-miedo-n").textContent = String(n);
  const caja = $("cb-miedo");
  if (!caja) return;
  let h = "";
  for (let i = 0; i < MIEDO_MAX; i++) h += `<button type="button" class="${i < n ? "lleno" : ""}" data-fijar-miedo="${i + 1}" aria-label="Miedo ${i + 1}"></button>`;
  caja.innerHTML = h;
}

function pintarCuenta() {
  const caja = $("cb-cuenta");
  if (!caja) return;
  const ca = mesa.cuentaAtras;
  const bloque = caja.closest(".cb-bloque");
  if (!ca || !(Number(ca.max) > 0)) {
    bloque?.classList.remove("urgente");
    caja.innerHTML = '<p class="cb-vacio">No hay cuenta atrás.</p><button type="button" class="cb-boton cb-grande" data-editar-cuenta>Poner una cuenta atrás</button>';
    return;
  }
  const valor = Math.max(0, Math.min(Number(ca.max), Number(ca.valor) || 0));
  bloque?.classList.toggle("urgente", valor <= 1);
  caja.innerHTML = `
    <div class="cb-cuenta-nombre">${escapar(ca.nombre || "Cuenta atrás")}</div>
    <div class="cb-cuenta-valor">${valor} <small style="font-size:1rem;color:var(--suave)">de ${ca.max}</small></div>
    <div class="cb-cuenta-barra"><span style="width:${(valor / Number(ca.max)) * 100}%"></span></div>
    <div class="cb-dos" style="margin-top:.6rem">
      <button type="button" class="cb-boton cb-grande" data-cuenta="-1">− <kbd>A</kbd></button>
      <button type="button" class="cb-boton cb-grande" data-cuenta="1">+ <kbd>S</kbd></button>
    </div>
    <div class="cb-dos"><button type="button" class="cb-boton" data-editar-cuenta>Cambiar</button><button type="button" class="cb-boton" data-quitar-cuenta>Quitar</button></div>`;
}

function pintarGuion() {
  const caja = $("cb-guion");
  if (!caja) return;
  const sig = guion.findIndex((p) => !p.hecho);
  caja.innerHTML = guion.length ? guion.map((p, i) => `
    <li class="cb-paso ${p.hecho ? "hecho" : ""} ${i === sig ? "siguiente" : ""}">
      <button type="button" class="cb-boton cb-paso-marca" data-paso="${i}" aria-pressed="${!!p.hecho}"><span class="check">${p.hecho ? "✓" : ""}</span><span>${escapar(p.texto)}</span>${i === sig ? "<kbd>G</kbd>" : ""}</button>
      <button type="button" class="cb-boton cb-paso-quitar" data-quitar-paso="${i}" aria-label="Quitar el paso">×</button>
    </li>`).join("") : '<li class="cb-vacio">Apunta lo que tiene que pasar en esta escena.</li>';
}

function pintarCabecera() {
  if (SOLO) return;
  $("cb-escena-titulo").textContent = mesa.escena?.titulo || "Sin título";
  const b = $("cb-mesa");
  b.textContent = mesa.abierta ? "Mesa abierta" : "Mesa cerrada · abrir";
  b.classList.toggle("abierta", !!mesa.abierta);
  const n = $("cb-mensajes-n");
  n.textContent = String(noLeidos.length);
  n.classList.toggle("oculto", !noLeidos.length);
}

function pintarTodo() { pintarCabecera(); pintarJugadores(); pintarEnemigos(); pintarMiedo(); pintarCuenta(); pintarGuion(); }

/* ---------- acciones ---------- */

const avisar = (t) => { $("estado").textContent = t || ""; $("estado").classList.toggle("oculto", !t); };

async function cambiarMiedo(nuevo) {
  const v = Math.max(0, Math.min(MIEDO_MAX, nuevo));
  if (v === (Number(mesa.miedo) || 0)) return;
  await setDoc(doc(db, "mesa", "estado"), { miedo: v }, { merge: true }).catch(() => avisar("No se ha podido cambiar el Miedo."));
}
async function cambiarCuenta(delta) {
  const ca = mesa.cuentaAtras;
  if (!ca) return;
  const valor = Math.max(0, Math.min(Number(ca.max) || 0, (Number(ca.valor) || 0) + delta));
  await setDoc(doc(db, "mesa", "estado"), { cuentaAtras: { ...ca, valor } }, { merge: true }).catch(() => avisar("No se ha podido cambiar la cuenta atrás."));
}
async function guardarGuion() {
  await setDoc(doc(db, "dj", "guion"), { pasos: guion }).catch(() => avisar("No se ha podido guardar el guion."));
}
function siguientePaso() {
  const i = guion.findIndex((p) => !p.hecho);
  if (i < 0) return;
  guion[i].hecho = true;
  pintarGuion(); guardarGuion();
}
function elegirEnemigo(paso) {
  const lista = instanciasEscena().filter((x) => !(x.vidaMax && x.vida >= x.vidaMax));
  if (!lista.length) return;
  const i = Math.max(0, lista.findIndex((x) => x.id === elegido));
  elegido = lista[(i + paso + lista.length) % lista.length].id;
  pintarEnemigos();
  document.querySelector(`[data-adv="${elegido}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
async function abrirMesa() {
  await setDoc(doc(db, "mesa", "estado"), { abierta: true, abiertaEn: serverTimestamp(), cerradaEn: null, djLatido: serverTimestamp() }, { merge: true })
    .catch(() => avisar("No se ha podido abrir la mesa."));
}
async function cerrarMesa() {
  const lote = writeBatch(db);
  lote.set(doc(db, "mesa", "estado"), { abierta: false, cerradaEn: serverTimestamp(), djLatido: null }, { merge: true });
  for (const [uid, pr] of Object.entries(presencias)) if (pr.enMesa) lote.update(doc(db, "presencia", uid), { enMesa: false });
  await lote.commit().catch(() => avisar("No se ha podido cerrar la mesa."));
}

/* ---------- ventanas modales ---------- */

function modal(html) {
  const fondo = $("cb-modal");
  fondo.innerHTML = `<div class="cb-modal" role="dialog" aria-modal="true">${html}</div>`;
  fondo.classList.remove("oculto");
  fondo.querySelector("input, button")?.focus();
}
function cerrarModal() { $("cb-modal").classList.add("oculto"); $("cb-modal").innerHTML = ""; }

function modalPantallas() {
  modal(`<h2>¿Cuántas pantallas tienes ahora?</h2>
    <p>Repartiré la partida entre ellas. Si el navegador pide permiso para colocar ventanas en otras pantallas, dale a Permitir.</p>
    <div class="cb-pantallas">
      <button type="button" class="cb-boton" data-pantallas="1"><b>1</b>Todo aquí</button>
      <button type="button" class="cb-boton" data-pantallas="2"><b>2</b>La Mesa en la otra</button>
      <button type="button" class="cb-boton" data-pantallas="3"><b>3</b>Mesa y enemigos aparte</button>
    </div>`);
}

// Abre una ventana, a pantalla completa en otra pantalla si el navegador deja saber dónde están.
async function abrirEnPantalla(url, nombre, numero) {
  let medidas = "width=1280,height=800";
  try {
    if ("getScreenDetails" in window) {
      const det = await window.getScreenDetails();
      const otras = det.screens.filter((s) => s !== det.currentScreen);
      const p = otras[numero - 1] || otras[0];
      if (p) medidas = `left=${p.availLeft},top=${p.availTop},width=${p.availWidth},height=${p.availHeight}`;
    }
  } catch { /* sin permiso: se abre normal y se arrastra */ }
  const w = window.open(url, nombre, medidas);
  if (!w) avisar("El navegador ha bloqueado una ventana. Permite las ventanas emergentes para esta página y vuelve a elegir las pantallas.");
  return w;
}

async function repartir(n) {
  try { sessionStorage.setItem("cabina-pantallas", String(n)); } catch { /* nada */ }
  cerrarModal();
  if (n >= 2) await abrirEnPantalla("mesa.html", "punto0-mesa", 1);
  if (n >= 3) { const w = await abrirEnPantalla("cabina-bloque.html?solo=enemigos", "cabina-enemigos", 2); if (w) marcarFuera("enemigos", w); }
}

function marcarFuera(bloque, w) {
  fuera[bloque] = w;
  actualizarFuera();
}
function actualizarFuera() {
  for (const [b, w] of Object.entries(fuera)) if (!w || w.closed) delete fuera[b];
  document.querySelectorAll("#cb-rejilla [data-bloque]").forEach((s) => s.classList.toggle("fuera-ventana", !!fuera[s.dataset.bloque]));
  const rejilla = $("cb-rejilla");
  rejilla.classList.toggle("sin-enemigos", !!fuera.enemigos);
  rejilla.classList.toggle("sin-lado", ["miedo", "cuenta", "guion"].every((b) => fuera[b]));
}

function modalEscena() {
  const esc = mesa.escena || {};
  modal(`<h2>Escena</h2>
    <form id="cb-form-escena" style="display:flex;flex-direction:column;gap:.8rem">
      <label>Título<input name="titulo" value="${escapar(esc.titulo || "")}"></label>
      <label>Subtítulo<input name="sub" value="${escapar(esc.sub || "")}"></label>
      <label>Ambiente (separado por comas)<input name="ambiente" value="${escapar((mesa.ambiente || []).join(", "))}"></label>
      <label>Imagen (dirección web)<input name="imagen" value="${escapar(esc.imagen || "")}"></label>
      <label>Lo que narras<textarea name="texto">${escapar(esc.texto || "")}</textarea></label>
      <label style="flex-direction:row;align-items:center;gap:.5rem"><input type="checkbox" name="limpiarGuion" style="min-height:0;width:1.2rem;height:1.2rem"> Empezar el guion de cero</label>
      <div class="cb-botones-fila"><button type="button" class="cb-boton" data-cerrar-modal>Cancelar</button><button type="submit" class="cb-boton cb-principal">Mostrar en la Mesa</button></div>
    </form>`);
}

function modalCuenta() {
  const ca = mesa.cuentaAtras || {};
  modal(`<h2>Cuenta atrás</h2>
    <form id="cb-form-cuenta" style="display:flex;flex-direction:column;gap:.8rem">
      <label>Nombre<input name="nombre" value="${escapar(ca.nombre || "")}" placeholder="Refuerzos" required></label>
      <label>Casillas en total<input name="max" type="number" min="1" max="30" value="${escapar(ca.max || 6)}" required></label>
      <label>Casillas que quedan<input name="valor" type="number" min="0" max="30" value="${escapar(ca.valor ?? ca.max ?? 6)}" required></label>
      <div class="cb-botones-fila"><button type="button" class="cb-boton" data-cerrar-modal>Cancelar</button><button type="submit" class="cb-boton cb-principal">Guardar</button></div>
    </form>`);
}

async function modalEnemigos() {
  modal('<h2>Añadir enemigos</h2><p>Cargando tu biblioteca…</p>');
  if (!biblioteca) {
    try {
      const s = await getDocs(collection(db, "adversarios"));
      biblioteca = [];
      s.forEach((d) => { if (d.data().vida != null) biblioteca.push({ id: d.id, ...d.data() }); });
      biblioteca.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
    } catch { modal('<h2>Añadir enemigos</h2><p>No se ha podido cargar la biblioteca.</p><div class="cb-botones-fila"><button type="button" class="cb-boton" data-cerrar-modal>Cerrar</button></div>'); return; }
  }
  const pintarLista = (filtro = "") => {
    const f = filtro.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const l = biblioteca.filter((a) => String(a.nombre || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes(f)).slice(0, 40);
    return l.map((a) => `<li><span>${escapar(a.nombre)} <small>${escapar([a.clase, `T${a.tier ?? 1}`].filter(Boolean).join(" · "))}</small></span>
      <input type="number" min="1" max="12" value="1" aria-label="Cuántos" data-cantidad="${a.id}" style="width:4.5rem">
      <button type="button" class="cb-boton cb-principal" data-meter="${a.id}">Meter</button></li>`).join("") || '<li class="cb-vacio">No hay ninguno con ese nombre.</li>';
  };
  modal(`<h2>Añadir enemigos</h2>
    <label>Buscar<input id="cb-buscar-adv" placeholder="Matón, guardia…" autocomplete="off"></label>
    <ul class="cb-lista-advs" id="cb-lista-advs">${pintarLista()}</ul>
    <div class="cb-botones-fila"><button type="button" class="cb-boton" data-cerrar-modal>Cerrar</button></div>`);
  $("cb-buscar-adv").addEventListener("input", (e) => { $("cb-lista-advs").innerHTML = pintarLista(e.target.value); });
}

function modalMensajes() {
  modal(`<h2>Mensajes sin leer</h2>
    ${noLeidos.length ? `<ul class="cb-lista-advs">${noLeidos.map((m) => `<li><span><b>${escapar(m.autor || "Jugador")}:</b> ${escapar(m.texto)}</span></li>`).join("")}</ul>` : "<p>No tienes mensajes sin leer.</p>"}
    <div class="cb-botones-fila"><button type="button" class="cb-boton" data-cerrar-modal>Cerrar</button><a class="cb-boton cb-principal" href="dj.html" target="punto0-dj">Responder en Chats ↗</a></div>`);
}

function modalAyuda() {
  modal(`<h2>Atajos de teclado</h2>
    <div class="cb-atajos">
      <kbd>Q</kbd><span>Gastar 1 de Miedo</span><kbd>W</kbd><span>Ganar 1 de Miedo</span>
      <kbd>A</kbd><span>Bajar la cuenta atrás</span><kbd>S</kbd><span>Subir la cuenta atrás</span>
      <kbd>← →</kbd><span>Elegir enemigo</span>
      <kbd>1 2 3</kbd><span>Daño Menor, Mayor o Severo al enemigo elegido</span>
      <kbd>D</kbd><span>Escribir el daño del enemigo elegido</span>
      <kbd>G</kbd><span>Marcar el siguiente paso del guion</span>
      <kbd>Esc</kbd><span>Cerrar esta ventana</span>
    </div>
    <div class="cb-botones-fila"><button type="button" class="cb-boton" data-cerrar-modal>Entendido</button></div>`);
}

/* ---------- eventos ---------- */

function enlazar() {
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) {
      const adv = e.target.closest("[data-adv]");
      if (adv && !e.target.closest("input, form")) { elegido = adv.dataset.adv; pintarEnemigos(); }
      if (e.target === $("cb-modal")) cerrarModal();
      return;
    }
    const d = b.dataset;
    if (b.hasAttribute("data-cerrar-modal")) return cerrarModal();
    if (d.pantallas) return repartir(Number(d.pantallas));
    if (d.sacar) {
      const w = window.open(`cabina-bloque.html?solo=${d.sacar}`, `cabina-${d.sacar}`, "width=900,height=800");
      if (w) marcarFuera(d.sacar, w); else avisar("El navegador ha bloqueado la ventana. Permite las ventanas emergentes para esta página.");
      return;
    }
    if (d.miedo) return cambiarMiedo((Number(mesa.miedo) || 0) + Number(d.miedo));
    if (d.fijarMiedo) { const n = Number(d.fijarMiedo); return cambiarMiedo(n === (Number(mesa.miedo) || 0) ? n - 1 : n); }
    if (d.cuenta) return cambiarCuenta(Number(d.cuenta));
    if (b.hasAttribute("data-editar-cuenta")) return modalCuenta();
    if (b.hasAttribute("data-quitar-cuenta")) return setDoc(doc(db, "mesa", "estado"), { cuentaAtras: null }, { merge: true }).catch(() => {});
    if (d.paso !== undefined) { const p = guion[Number(d.paso)]; p.hecho = !p.hecho; pintarGuion(); return guardarGuion(); }
    if (d.quitarPaso !== undefined) { guion.splice(Number(d.quitarPaso), 1); pintarGuion(); return guardarGuion(); }
    if (d.nivel) { elegido = d.id; marcarNivel(d.id, Number(d.nivel)); return; }
    if (d.vida) return cambiarInstancia(d.vida, "vida", Number(d.delta));
    if (d.estres) return cambiarInstancia(d.estres, "estres", Number(d.delta));
    if (d.cond) return alternarCondicionInstancia(d.id, d.cond);
    if (d.visible) return alternarVisible(d.visible);
    if (d.sacarAdv) {
      if (b.dataset.confirmar !== "si") { b.dataset.confirmar = "si"; b.textContent = "¿Seguro? Pulsa otra vez"; return; }
      return sacarInstancia(d.sacarAdv);
    }
    if (d.meter) {
      const a = biblioteca.find((x) => x.id === d.meter);
      const n = Math.max(1, Math.min(12, Number($("cb-modal").querySelector(`[data-cantidad="${d.meter}"]`)?.value) || 1));
      if (a) { b.disabled = true; await introducirEnMesa(a.id, a, n); b.disabled = false; b.textContent = "✓ Dentro"; }
      return;
    }
    if (d.foco) {
      const datos = d.valor === "dar" ? { foco: "tomado", focoEn: serverTimestamp() } : { foco: null };
      return updateDoc(doc(db, "presencia", d.foco), datos).catch(() => avisar("No se ha podido cambiar el foco."));
    }
    if (d.sacarPj) {
      if (b.dataset.confirmar !== "si") { b.dataset.confirmar = "si"; b.textContent = "¿Seguro?"; return; }
      return updateDoc(doc(db, "presencia", d.sacarPj), { enMesa: false }).catch(() => avisar("No se ha podido sacar al jugador."));
    }
    if (b.id === "cb-mesa") {
      if (!mesa.abierta) return abrirMesa();
      return modal(`<h2>¿Cerrar la mesa?</h2><p>Saca a todos los jugadores. El Miedo, la escena y la cuenta atrás se quedan como están.</p>
        <div class="cb-botones-fila"><button type="button" class="cb-boton" data-cerrar-modal>No</button><button type="button" class="cb-boton cb-principal" id="cb-cerrar-si">Sí, cerrar</button></div>`);
    }
    if (b.id === "cb-cerrar-si") { cerrarModal(); return cerrarMesa(); }
    if (b.id === "cb-escena") return modalEscena();
    if (b.id === "cb-anadir") return modalEnemigos();
    if (b.id === "cb-derrotados") return sacarDerrotados();
    if (b.id === "cb-mensajes") return modalMensajes();
    if (b.id === "cb-pantallas") return modalPantallas();
    if (b.id === "cb-ayuda") return modalAyuda();
    if (b.id === "cb-menos") return ponerEscala(escala() - 0.1);
    if (b.id === "cb-mas") return ponerEscala(escala() + 0.1);
  });

  document.addEventListener("submit", async (e) => {
    const f = e.target;
    e.preventDefault();
    if (f.dataset.dano) {
      const input = f.querySelector("input");
      const v = input.value.trim();
      input.value = ""; input.blur();
      elegido = f.dataset.dano;
      if (v) danarInstancia(f.dataset.dano, v);
      pintarEnemigos();
    } else if (f.id === "cb-guion-nuevo") {
      const t = $("cb-guion-texto").value.trim();
      if (!t) return;
      guion.push({ id: nuevoId("g"), texto: t, hecho: false });
      $("cb-guion-texto").value = "";
      pintarGuion(); guardarGuion();
    } else if (f.id === "cb-form-escena") {
      const d = new FormData(f);
      try {
        await setDoc(doc(db, "mesa", "estado"), {
          escena: { titulo: String(d.get("titulo")).trim(), sub: String(d.get("sub")).trim(), imagen: String(d.get("imagen")).trim(), texto: String(d.get("texto")).trim() },
          ambiente: String(d.get("ambiente")).split(",").map((x) => x.trim()).filter(Boolean)
        }, { merge: true });
        if (d.get("limpiarGuion")) { guion = []; pintarGuion(); guardarGuion(); }
        cerrarModal();
      } catch { avisar("No se ha podido guardar la escena."); }
    } else if (f.id === "cb-form-cuenta") {
      const d = new FormData(f);
      const max = Math.max(1, Math.min(30, Number(d.get("max")) || 1));
      const valor = Math.max(0, Math.min(max, Number(d.get("valor")) || 0));
      await setDoc(doc(db, "mesa", "estado"), { cuentaAtras: { nombre: String(d.get("nombre")).trim(), max, valor } }, { merge: true }).catch(() => avisar("No se ha podido guardar la cuenta atrás."));
      cerrarModal();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("cb-modal").classList.contains("oculto")) { cerrarModal(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.("input, textarea, select") || !$("cb-modal").classList.contains("oculto")) return;
    const k = e.key.toLowerCase();
    const acciones = {
      q: () => cambiarMiedo((Number(mesa.miedo) || 0) - 1),
      w: () => cambiarMiedo((Number(mesa.miedo) || 0) + 1),
      a: () => cambiarCuenta(-1),
      s: () => cambiarCuenta(1),
      arrowleft: () => elegirEnemigo(-1),
      arrowright: () => elegirEnemigo(1),
      1: () => elegido && marcarNivel(elegido, 1),
      2: () => elegido && marcarNivel(elegido, 2),
      3: () => elegido && marcarNivel(elegido, 3),
      d: () => elegido && document.getElementById(`dano-${elegido}`)?.focus(),
      g: () => siguientePaso(),
      "?": () => modalAyuda()
    };
    if (acciones[k]) { e.preventDefault(); acciones[k](); }
  });
}

/* ---------- arranque ---------- */

function iniciar() {
  if (SOLO) {
    document.body.classList.add("solo");
    document.title = `Cabina · ${SOLO}`;
    const b = document.querySelector(`[data-bloque="${SOLO}"]`);
    b?.classList.add("visible");
    b?.closest(".cb-lado")?.classList.add("visible");
  }
  enlazar();
  iniciarDatosEscena();
  alCambiarEscena(pintarEnemigos);

  onSnapshot(doc(db, "mesa", "estado"), (d) => {
    mesa = d.exists() ? d.data({ serverTimestamps: "estimate" }) : { abierta: false };
    pintarCabecera(); pintarMiedo(); pintarCuenta(); pintarJugadores();
  }, () => avisar("Firebase ha bloqueado la mesa. Revisa las reglas."));
  onSnapshot(collection(db, "presencia"), (s) => {
    presencias = {};
    s.forEach((d) => { presencias[d.id] = d.data({ serverTimestamps: "estimate" }); rastreador.anotar(d.id, presencias[d.id].latido); });
    pintarJugadores();
  }, () => {});
  onSnapshot(doc(db, "dj", "guion"), (s) => {
    if (s.metadata.hasPendingWrites) return;
    guion = (s.exists() && s.data().pasos) || [];
    pintarGuion();
  }, () => {});
  onSnapshot(query(collection(db, "mensajes"), where("para", "==", "dj")), (s) => {
    noLeidos = [];
    s.forEach((d) => { const m = d.data(); if (!m.leidoDJ) noLeidos.push(m); });
    pintarCabecera();
  }, () => {});

  // Mientras la cabina está abierta, los jugadores ven que estás conectado.
  if (!SOLO) {
    setInterval(() => { if (mesa.abierta) updateDoc(doc(db, "mesa", "estado"), { djLatido: serverTimestamp() }).catch(() => {}); }, LATIDO_MS);
    setInterval(actualizarFuera, 2000);
    let pantallas = null;
    try { pantallas = sessionStorage.getItem("cabina-pantallas"); } catch { /* nada */ }
    if (!pantallas) modalPantallas();
  }
  setInterval(pintarJugadores, 15000);
  pintarTodo();
}

ponerEscala(escala());
let iniciado = false;
onAuthStateChanged(auth, (u) => {
  if (!u) return window.location.replace("index.html");
  if (u.uid !== DJ_UID) return window.location.replace("jugador.html");
  if (iniciado) return;
  iniciado = true;
  iniciar();
});
vigilarVersion();

// Cabina del DJ (cabina.html): La Mesa vista desde su silla.
// Misma composición que la de los jugadores: ellos a la izquierda, los enemigos a la derecha y abajo su
// consola. En el medallón, el Miedo; donde el jugador tiene sus recursos, el enemigo elegido; y sus herramientas.
// Aquí se ve todo lo secreto. Lo que se puede grabar o proyectar es mesa.html.
// Atajos: Q/W Miedo, A/S cuenta atrás, ←/→ enemigo, 1/2/3 daño, D escribir daño, T tirar, F ficha, G guion, V Voz Simón.
import { auth, db, DJ_UID, escapar } from "./firebase.js";
import { LATIDO_MS, MIEDO_MAX, CONDICIONES, crearRastreador, fechaMs, pintarRejillaCartas, htmlNombre } from "./mesa-comun.js";
import { RECURSOS, valorRecurso, textoRecurso, registrar } from "./comun.js";
import {
  iniciarDatosEscena, instanciasEscena, alCambiarEscena, nombreDeInstancia, danarInstancia, marcarNivel,
  cambiarInstancia, alternarCondicionInstancia, alternarVisible, avisoInstancia, esbirro
} from "./escena-dj.js";
import { iniciarCapas, abrirCapa, cerrarCapa, capaAbierta, refrescarCapa } from "./mesa-capas.js";
import { aroVida, dibujarMarco } from "./mesa-marco.js";
import { elegirJugador } from "./mesa-jugadores.js";
import "./mesa-ficha.js";
import "./mesa-equipo.js";
import "./mesa-botin.js";
import { ponerEscenaActual } from "./cabina-escenas.js";
import "./cabina-manual.js";
import "./cabina-voces.js";
import {
  derrotado, verEnemigo, guionActual, ponerGuion, escucharGuion, siguientePaso, ponerMensajes, alCerrarMesa
} from "./cabina-capas.js";
import { iniciarTirar, pintarTirar, abrirTirar, cerrarTirar, tirarAbierto, elegirObjetivo, objetivoTirada } from "./cabina-tirar.js";
import { aplicarTema } from "./mesa-ambiente.js";
import { seguirUltimo } from "./mesa-ultimo.js";
import { iniciarVisor } from "./visor-tiradas.js";
import { vigilarVersion } from "./version.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, onSnapshot, setDoc, updateDoc, writeBatch, query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const e = { uid: null, mesa: { abierta: false }, presencias: {}, personajes: {}, bib: {}, botin: null, reclamos: {}, elegido: null, abierto: null, consulta: null };
const rastreador = crearRastreador();
const estadoMesa = () => doc(db, "mesa", "estado");
const avisar = (t) => { $("estado").textContent = t || ""; $("estado").classList.toggle("oculto", !t); };

// Pinta solo si cambia, y nunca mientras se escribe dentro.
function poner(nodo, html) {
  if (nodo._html === html || nodo.contains(document.activeElement) && document.activeElement.matches("input")) return;
  const a = document.activeElement;
  const marca = nodo.contains(a) && a.id ? `#${CSS.escape(a.id)}` : nodo.contains(a) && a.dataset.clave ? `[data-clave="${CSS.escape(a.dataset.clave)}"]` : "";
  nodo.innerHTML = html; nodo._html = html;
  if (marca) nodo.querySelector(marca)?.focus({ preventScroll: true });
}

const ICONO = (c) => `<span class="mj-icono ${c}" aria-hidden="true"></span>`;
const cara = (url, quien) => `<img src="${escapar(url || `img/mesa/${quien}.webp`)}" alt="">`;

/* ---------- jugadores ---------- */

function enMesa() {
  return Object.entries(e.presencias).filter(([id, pr]) => pr.enMesa && rastreador.presente(id)).sort(([, a], [, b]) => fechaMs(a.entrada) - fechaMs(b.entrada));
}
function duenoFoco() {
  let mejor = null;
  for (const [id, pr] of enMesa()) if (pr.foco === "tomado" && (!mejor || fechaMs(pr.focoEn) >= fechaMs(mejor[1].focoEn))) mejor = [id, pr];
  return mejor?.[0] || null;
}
function alerta(c) {
  const vida = Number(c.recursos?.vida) || 0, vMax = Number(c.max?.vida) || 0;
  if (vMax && vida >= vMax) return "Caído";
  if (vMax && vMax - vida <= 1) return "Le queda 1 de Vida";
  if (Number(c.max?.estres) && (Number(c.recursos?.estres) || 0) >= Number(c.max.estres)) return "Estrés al límite";
  return "";
}

function pintarJugadores() {
  const lista = enMesa();
  const dueno = duenoFoco();
  const grupo = $("m-grupo");
  grupo.dataset.cuantos = lista.length > 5 ? "muchos" : lista.length > 4 ? "varios" : "pocos";
  grupo.classList.toggle("vacio", !lista.length);
  pintarRejillaCartas(grupo, lista.map(([id, pr]) => ({ clave: id, carta: pr.carta || { nombre: pr.usuario || "?", recursos: {}, max: {} }, foco: dueno === id ? "tomado" : pr.foco === "pedido" ? "pedido" : "" })), {
    clase: "mj-medallon",
    html: (x) => {
      const c = x.carta, max = Number(c.max?.vida) || 0, vida = Math.max(0, max - (Number(c.recursos?.vida) || 0)), av = alerta(c);
      return `<button type="button" class="cb-tocar" data-jugador="${escapar(x.clave)}" aria-label="Abrir a ${escapar(c.nombre || "")}">
        <span class="mj-medalla">${aroVida(vida, max)}<span class="mj-cara">${cara(c.retrato, "persona")}</span></span>
        <span class="mj-placa"><strong>${escapar(c.nombre || "?")}</strong></span>
        <span class="mj-cifras"><span title="Vida que le queda">${ICONO("vida")}${vida}/${max}</span><span title="Estrés marcado">${ICONO("estres")}${Number(c.recursos?.estres) || 0}</span><span title="Esperanza">${ICONO("esperanza")}${Number(c.recursos?.esperanza) || 0}</span></span>
        ${x.foco || av ? `<span class="mj-aviso-foco ${x.foco === "pedido" ? "pide" : ""} ${!x.foco ? "alerta" : ""}">${x.foco === "tomado" ? "Tiene el foco" : x.foco === "pedido" ? "Pide el foco" : av}</span>` : ""}</button>`;
    }
  });
  [...grupo.children].forEach((n) => {
    n.classList.toggle("foco", n.dataset.clave === dueno);
    n.classList.toggle("pide", n.dataset.clave !== dueno && e.presencias[n.dataset.clave]?.foco === "pedido");
    n.classList.toggle("elegido", n.dataset.clave === e.abierto);
    n.classList.toggle("objetivo", !!objetivoTirada() && e.presencias[n.dataset.clave]?.personajeId === objetivoTirada());
  });
  pintarFicha();
}

// La tarjeta que se abre al tocar a un jugador: sus casillas y lo que puedes hacer con él.
function pintarFicha() {
  const nodo = $("cb-ficha");
  const pr = e.presencias[e.abierto];
  nodo.classList.toggle("oculto", !pr?.enMesa);
  if (!pr?.enMesa) { e.abierto = null; nodo._html = ""; return; }
  const p = e.personajes[pr.personajeId];
  const foco = duenoFoco() === e.abierto;
  const filas = p ? Object.entries(RECURSOS).map(([clave, r]) => {
    const max = Number(r.max(p)) || 0, marcado = valorRecurso(p, clave);
    const valor = clave === "vida" || clave === "armadura" ? Math.max(0, max - marcado) : marcado;
    return `<div class="mj-recurso ${clave}">${ICONO(clave)}<span class="nombre">${r.nombre}</span><div class="mj-casillas">${Array.from({ length: max }, (_, i) => `<button type="button" class="${i < valor ? "llena" : ""}" data-recurso="${clave}" data-i="${i}" data-clave="r-${clave}-${i}" aria-label="${r.nombre}: ${i + 1} de ${max}" aria-pressed="${i < valor}"></button>`).join("")}</div><b>${valor}/${max}</b></div>`;
  }).join("") : '<p class="mj-suave">No se encuentra su ficha.</p>';
  poner(nodo, `<div class="cb-ficha-cabeza"><strong>${escapar(pr.carta?.nombre || pr.usuario || "?")}</strong><button type="button" class="mj-boton-fino" data-cerrar-ficha>Cerrar</button></div>
    ${filas}
    <div class="mj-fila-botones"><button type="button" class="mj-boton-fino ${pr.foco === "pedido" && !foco ? "si" : ""}" data-foco="${foco ? "quitar" : "dar"}">${foco ? "Quitar el foco" : "Dar el foco"}</button>
      <button type="button" class="mj-boton-fino" data-consultar="ficha">Ficha</button><button type="button" class="mj-boton-fino" data-consultar="inventario">Equipo</button>
      <button type="button" class="mj-boton-fino" data-consultar="jugadoresDJ">Bloquear</button><button type="button" class="mj-boton-fino" data-sacar-pj title="Sacarlo de la mesa">Sacar</button></div>`);
  const m = [...$("m-grupo").children].find((n) => n.dataset.clave === e.abierto)?.getBoundingClientRect();
  if (m && innerWidth > 1120) {
    const tope = $("m-juego").getBoundingClientRect();
    nodo.style.left = `${m.right + 8}px`;
    nodo.style.top = `${Math.max(tope.top + 4, Math.min(m.top, tope.bottom - nodo.offsetHeight - 8))}px`;
  } else nodo.removeAttribute("style");
}

async function tocarCasilla(clave, i) {
  const pr = e.presencias[e.abierto];
  const p = e.personajes[pr?.personajeId];
  if (!p) return;
  const max = Number(RECURSOS[clave].max(p)) || 0, antes = valorRecurso(p, clave), queda = clave === "vida" || clave === "armadura";
  const valor = queda ? max - antes : antes;
  const nuevo = valor === i + 1 ? i : i + 1;
  const despues = queda ? max - nuevo : nuevo;
  try {
    await updateDoc(doc(db, "personajes", pr.personajeId), { [`recursos.${clave}`]: despues, actualizado: serverTimestamp() });
    registrar({ personajeId: pr.personajeId, personajeNombre: p.nombre, jugadorUid: e.abierto, autor: "DJ", texto: textoRecurso(clave, antes, despues) });
  } catch { avisar("No se ha podido cambiar esa casilla."); }
}

/* ---------- enemigos ---------- */

const restante = (x) => Math.max(0, (Number(x.vidaMax) || 0) - (Number(x.vida) || 0));

// Con muchos en escena, uno y cuántos más: el detalle está en la consola al elegirlo.
function estados(x, junto) {
  let l = [...(x.visible === false ? ["No lo ven"] : []), ...(x.condiciones || [])];
  if (junto && l.length > 1) l = [`${l[0]} +${l.length - 1}`];
  return l.length ? `<span class="mj-estados">${l.map((c) => `<span>${escapar(c)}</span>`).join("")}</span>` : "";
}

function pintarEnemigos() {
  const lista = instanciasEscena();
  const vivos = lista.filter((x) => !derrotado(x));
  if (!lista.some((x) => x.id === e.elegido)) e.elegido = null;
  if (!e.elegido && vivos.length) e.elegido = vivos[0].id;
  const zona = $("m-enemigos-zona");
  zona.dataset.cuantos = lista.length > 5 ? "muchos" : lista.length > 4 ? "varios" : "pocos";
  pintarRejillaCartas($("m-enemigos"), lista.map((x) => ({ clave: x.id, x })), {
    clase: "mj-medallon adversario",
    medida: ({ x }) => Number(x.vida) || 0,
    estado: ({ x }) => (derrotado(x) ? "derrotado" : "activo"),
    html: ({ x }) => `<button type="button" class="cb-tocar" data-enemigo="${escapar(x.id)}" aria-label="Elegir a ${escapar(nombreDeInstancia(x))}">
      <span class="mj-medalla">${aroVida(restante(x), Number(x.vidaMax) || 1)}<span class="mj-cara">${cara(x.retrato, "agente")}</span></span>
      <span class="mj-placa">${htmlNombre(nombreDeInstancia(x))}</span>
      <span class="mj-cifras"><span title="Vida que le queda">${ICONO("vida")}${restante(x)}/${x.vidaMax || 0}</span>${x.estresMax ? `<span title="Estrés marcado">${ICONO("estres")}${Number(x.estres) || 0}</span>` : ""}</span>
      ${estados(x, lista.length > 5)}</button>`
  });
  [...$("m-enemigos").children].forEach((n) => {
    n.classList.toggle("elegido", n.dataset.clave === e.elegido);
    n.classList.toggle("escondido", lista.find((x) => x.id === n.dataset.clave)?.visible === false);
  });
  pintarConsola();
  refrescarCapa();
}

function pintarConsola() {
  const x = instanciasEscena().find((y) => y.id === e.elegido);
  const nodo = $("cb-consola");
  pintarTirar();
  if (!x) {
    poner(nodo, `<div class="cb-sin"><strong>Nadie a quien enfrentarse</strong><p class="mj-suave">Mete enemigos y aquí tendrás su Vida, su ataque y los botones de daño.</p><div class="mj-fila-botones"><button type="button" class="mj-boton-fino" data-abrir="enemigosDJ">Meter enemigos</button><button type="button" class="mj-boton-fino" data-tirar-dados data-clave="dados">Tirar dados</button></div></div>`);
    return dibujarMarco($("m-hud"));
  }
  const at = x.ataque || {}, minion = esbirro(x), fuera = derrotado(x), aviso = avisoInstancia(x.id), conds = x.condiciones || [];
  const fila = (clave, nombre, max, valor) => `<div class="mj-recurso ${clave}">${ICONO(clave)}<span class="nombre">${nombre}</span><div class="mj-casillas">${Array.from({ length: max }, (_, i) => `<button type="button" class="${i < valor ? "llena" : ""}" data-fijar="${clave}" data-i="${i}" data-clave="c-${clave}-${i}" aria-label="${nombre}: ${i + 1} de ${max}" aria-pressed="${i < valor}"></button>`).join("")}</div><b>${valor}/${max}</b></div>`;
  poner(nodo, `<div class="cb-datos">
      <div class="cb-nombre">${htmlNombre(nombreDeInstancia(x))}<span>${escapar([x.clase, `rango ${x.tier ?? 1}`].filter(Boolean).join(", "))}</span></div>
      <dl class="cb-cifras"><div><dt>Dificultad</dt><dd>${escapar(x.dificultad ?? "—")}</dd></div>${minion ? `<div><dt>Esbirro</dt><dd>${minion}</dd></div>` : `<div><dt>Mayor</dt><dd>${escapar(x.umbralMayor ?? "—")}</dd></div><div><dt>Severo</dt><dd>${escapar(x.umbralSevero ?? "—")}</dd></div>`}</dl>
      ${fila("vida", "Vida", Number(x.vidaMax) || 0, restante(x))}${Number(x.estresMax) ? fila("estres", "Estrés", Number(x.estresMax), Number(x.estres) || 0) : ""}
      <div class="cb-pie"><p class="cb-ataque ${aviso && !fuera ? "aviso" : ""}" title="${escapar([at.modificador, at.nombre, at.alcance, at.dano].filter(Boolean).join(" · "))}">${escapar(aviso && !fuera ? aviso : [at.modificador, at.nombre, at.alcance, at.dano].filter(Boolean).join(" · ") || "Sin ataque apuntado")}</p>${fuera ? "" : `<button type="button" class="mj-boton-fino cb-atacar" data-tirar-dados data-clave="dados" aria-pressed="${tirarAbierto()}">Atacar</button>`}</div>
    </div>
    <div class="cb-golpes">
      ${fuera ? `<p class="cb-fuera"><strong>Derrotado</strong>${aviso && aviso !== "Esbirro derrotado." ? `<span>${escapar(aviso)}</span>` : ""}</p>` : `<div class="cb-niveles">${(minion ? [["1", "Derrotar", "con cualquier daño"]] : [["1", "Menor", "1 de Vida"], ["2", "Mayor", "2 de Vida"], ["3", "Severo", "3 de Vida"]]).map(([n, t, s]) => `<button type="button" data-nivel="${n}" data-clave="n-${n}"><strong>${t}</strong><small>${s}</small></button>`).join("")}</div>
      <form class="cb-dano" data-form="dano"><label class="sr-solo" for="cb-dano">Daño</label><input id="cb-dano" type="number" min="0" inputmode="numeric" placeholder="Daño"><button type="submit" class="mj-boton-fino">Aplicar</button></form>`}
      <div class="cb-estados">${CONDICIONES.map((c) => `<button type="button" data-cond="${escapar(c)}" data-clave="e-${escapar(c)}" aria-pressed="${conds.includes(c)}">${escapar(c)}</button>`).join("")}</div>
      <div class="cb-enlaces"><button type="button" class="mj-enlace" data-ver-ficha>Ficha y rasgos</button><button type="button" class="mj-enlace" data-visible>${x.visible === false ? "Que lo vean" : "Que no lo vean"}</button></div>
    </div>`);
  dibujarMarco($("m-hud"));
}

function elegirEnemigo(paso) {
  const lista = instanciasEscena().filter((x) => !derrotado(x));
  if (!lista.length) return;
  const i = lista.findIndex((x) => x.id === e.elegido);
  e.elegido = lista[(i + paso + lista.length) % lista.length].id;
  pintarEnemigos();
}

/* ---------- Miedo, cuenta atrás, guion y cabecera ---------- */

function pintarMiedo() {
  const n = Math.max(0, Math.min(MIEDO_MAX, Number(e.mesa.miedo) || 0));
  poner($("cb-miedo"), `<div class="mj-medalla">${aroVida(n, MIEDO_MAX)}<div class="mj-cara"><img src="img/dj/miedo.webp" alt=""></div><output class="cb-miedo-n" aria-label="Miedo: ${n} de ${MIEDO_MAX}">${n}</output></div>
    <div class="cb-miedo-botones"><button type="button" id="cb-miedo-menos" data-miedo="-1" aria-label="Gastar 1 de Miedo" ${n ? "" : "disabled"}>−</button><span class="mj-placa"><strong>Miedo</strong></span><button type="button" id="cb-miedo-mas" data-miedo="1" aria-label="Ganar 1 de Miedo" ${n < MIEDO_MAX ? "" : "disabled"}>+</button></div>`);
  $("cb-miedo").style.setProperty("--fuerza", (n / MIEDO_MAX).toFixed(2));
}

function pintarCabecera() {
  const esc = e.mesa.escena || {};
  $("m-escena-titulo").textContent = esc.titulo || "Ponle título a la escena";
  $("m-escena-sub").textContent = [esc.sub, (e.mesa.ambiente || []).join(", ")].filter(Boolean).join(" · ");
  const img = $("m-escena-img");
  if (esc.imagen) { if (img.getAttribute("src") !== esc.imagen) img.src = esc.imagen; img.classList.remove("oculto"); } else img.classList.add("oculto");
  $("cb-mesa").textContent = e.mesa.abierta ? "Mesa abierta" : "Abrir la mesa";
  $("cb-mesa").classList.toggle("abierta", !!e.mesa.abierta);
  $("cb-mesa").classList.toggle("si", !e.mesa.abierta);
  const ca = e.mesa.cuentaAtras;
  if (!(Number(ca?.max) > 0)) poner($("cb-cuenta"), '<button type="button" class="mj-boton-fino" data-abrir="cuentaDJ">Poner una cuenta atrás</button>');
  else {
    const v = Math.max(0, Math.min(Number(ca.max), Number(ca.valor) || 0));
    poner($("cb-cuenta"), `<button type="button" class="cb-mini" id="cb-cuenta-menos" data-cuenta="-1" aria-label="Bajar la cuenta atrás">−</button>
      <button type="button" class="cb-cuenta-ver ${v <= 1 ? "urgente" : ""}" data-abrir="cuentaDJ" title="Cambiarla o quitarla"><span>${escapar(ca.nombre || "Cuenta atrás")}: ${v}</span><span class="mj-cuenta-casillas" aria-hidden="true">${Array.from({ length: Number(ca.max) }, (_, i) => `<i class="${i < v ? "llena" : ""}"></i>`).join("")}</span></button>
      <button type="button" class="cb-mini" id="cb-cuenta-mas" data-cuenta="1" aria-label="Subir la cuenta atrás">+</button>`);
  }
}

function pintarGuion() {
  const p = guionActual().find((x) => !x.hecho);
  $("cb-siguiente").classList.toggle("oculto", !p);
  if (p) poner($("cb-siguiente"), `<span><small>Lo siguiente</small>${escapar(p.texto)}</span><button type="button" class="mj-boton-fino" data-paso-hecho>Hecho</button>`);
}

function pintarHerramientas() {
  const abierta = capaAbierta();
  document.querySelectorAll(".mj-herramienta").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.capa === abierta || b.dataset.capa === "botinDJ" && abierta === "botin")));
  document.querySelector('[data-capa="botinDJ"]').classList.toggle("activa", !!e.botin?.abierto);
  document.body.dataset.capa = abierta || "";
}

function pintarTodo() { pintarCabecera(); pintarMiedo(); pintarJugadores(); pintarEnemigos(); pintarGuion(); pintarHerramientas(); }

/* ---------- acciones ---------- */

async function cambiarMiedo(d) {
  const antes = Number(e.mesa.miedo) || 0, v = Math.max(0, Math.min(MIEDO_MAX, antes + d));
  if (v !== antes) await setDoc(estadoMesa(), { miedo: v }, { merge: true }).catch(() => avisar("No se ha podido cambiar el Miedo."));
}
async function cambiarCuenta(d) {
  const ca = e.mesa.cuentaAtras;
  if (!ca) return;
  await setDoc(estadoMesa(), { cuentaAtras: { ...ca, valor: Math.max(0, Math.min(Number(ca.max) || 0, (Number(ca.valor) || 0) + d)) } }, { merge: true }).catch(() => avisar("No se ha podido cambiar la cuenta atrás."));
}
async function abrirMesa() {
  await setDoc(estadoMesa(), { abierta: true, abiertaEn: serverTimestamp(), cerradaEn: null, djLatido: serverTimestamp() }, { merge: true }).catch(() => avisar("No se ha podido abrir la mesa."));
}
alCerrarMesa(async () => {
  const lote = writeBatch(db);
  lote.set(estadoMesa(), { abierta: false, cerradaEn: serverTimestamp(), djLatido: null }, { merge: true });
  for (const [uid, pr] of Object.entries(e.presencias)) if (pr.enMesa) lote.update(doc(db, "presencia", uid), { enMesa: false });
  await lote.commit().catch(() => avisar("No se ha podido cerrar la mesa."));
});

function herramienta(tipo) {
  const real = tipo === "botinDJ" && e.botin?.abierto ? "botin" : tipo;
  e.abierto = null; cerrarTirar(); pintarJugadores();
  if (capaAbierta() === real) cerrarCapa(); else abrirCapa(real);
  pintarHerramientas();
}

function enlazar() {
  document.querySelector(".mj").addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) { if (e.abierto && !ev.target.closest("#cb-ficha")) { e.abierto = null; pintarJugadores(); } return; }
    const d = b.dataset;
    if (d.capa) return herramienta(d.capa);
    if (d.abrir) return abrirCapa(d.abrir);
    if (d.miedo) return cambiarMiedo(Number(d.miedo));
    if (d.cuenta) return cambiarCuenta(Number(d.cuenta));
    if ("tirarDados" in d) { e.abierto = null; if (tirarAbierto()) cerrarTirar(); else abrirTirar(); return; }
    if (d.jugador && tirarAbierto() && e.elegido) return elegirObjetivo(e.presencias[d.jugador]?.personajeId);
    if (d.jugador) { e.abierto = e.abierto === d.jugador ? null : d.jugador; return pintarJugadores(); }
    if (d.enemigo) { e.elegido = d.enemigo; return pintarEnemigos(); }
    if (d.recurso) return tocarCasilla(d.recurso, Number(d.i));
    if (d.nivel) return marcarNivel(e.elegido, Number(d.nivel));
    if (d.cond) return alternarCondicionInstancia(e.elegido, d.cond);
    if (d.fijar) {
      const x = instanciasEscena().find((y) => y.id === e.elegido), i = Number(d.i);
      const ahora = d.fijar === "vida" ? restante(x) : Number(x.estres) || 0;
      const nuevo = ahora === i + 1 ? i : i + 1;
      return cambiarInstancia(e.elegido, d.fijar, d.fijar === "vida" ? ahora - nuevo : nuevo - ahora);
    }
    if ("verFicha" in d) return verEnemigo(e.elegido);
    if ("visible" in d) return alternarVisible(e.elegido);
    if ("pasoHecho" in d) return siguientePaso();
    if ("cerrarFicha" in d) { e.abierto = null; return pintarJugadores(); }
    if (d.foco) return updateDoc(doc(db, "presencia", e.abierto), d.foco === "dar" ? { foco: "tomado", focoEn: serverTimestamp() } : { foco: null }).catch(() => avisar("No se ha podido cambiar el foco."));
    if (d.consultar) {
      e.consulta = e.presencias[e.abierto]?.personajeId;
      elegirJugador(e.consulta);
      e.abierto = null; pintarJugadores();
      abrirCapa(d.consultar);
      return pintarHerramientas();
    }
    if ("sacarPj" in d) {
      if (!d.seguro) { d.seguro = "1"; b.textContent = "¿Sacarlo?"; return; }
      return updateDoc(doc(db, "presencia", e.abierto), { enMesa: false }).catch(() => avisar("No se ha podido sacar al jugador."));
    }
    if (b.id === "cb-escena") return abrirCapa("escenaDJ");
    if (b.id === "cb-mesa") return e.mesa.abierta ? abrirCapa("cerrarDJ") : abrirMesa();
    if (b.id === "cb-mensajes") return abrirCapa("mensajesDJ");
    if (b.id === "cb-pantallas") return abrirCapa("pantallasDJ");
    if (b.id === "cb-ayuda") return abrirCapa("ayudaDJ");
    const panel = $("m-historial-panel");
    if (b.id === "m-historial" || "cerrarHistorial" in d) {
      const abrir = b.id === "m-historial" && panel.classList.contains("oculto");
      panel.classList.toggle("oculto", !abrir);
      $("m-historial").setAttribute("aria-expanded", String(abrir));
    }
  });
  document.addEventListener("submit", (ev) => {
    if (!ev.target.matches('[data-form="dano"]')) return;
    ev.preventDefault();
    const i = $("cb-dano"), v = i.value.trim();
    i.value = ""; i.blur();
    if (v) danarInstancia(e.elegido, v);
    pintarConsola();
  });
  iniciarTirar(() => ({
    enemigo: instanciasEscena().find((x) => x.id === e.elegido && !derrotado(x)) || null,
    personajes: e.personajes, enMesa: enMesa().map(([, pr]) => pr.personajeId)
  }), () => { pintarJugadores(); pintarConsola(); });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !capaAbierta() && tirarAbierto()) return cerrarTirar();
    if (ev.key === "Escape" && e.abierto) { e.abierto = null; return pintarJugadores(); }
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.target.closest?.("input, textarea, select") || capaAbierta() && capaAbierta() !== "mapa") return;
    const acciones = {
      q: () => cambiarMiedo(-1), w: () => cambiarMiedo(1), a: () => cambiarCuenta(-1), s: () => cambiarCuenta(1),
      arrowleft: () => elegirEnemigo(-1), arrowright: () => elegirEnemigo(1),
      1: () => e.elegido && marcarNivel(e.elegido, 1), 2: () => e.elegido && marcarNivel(e.elegido, 2), 3: () => e.elegido && marcarNivel(e.elegido, 3),
      d: () => $("cb-dano")?.focus(), t: () => (tirarAbierto() ? cerrarTirar() : abrirTirar()), f: () => e.elegido && verEnemigo(e.elegido), g: () => siguientePaso(), v: () => abrirCapa("vozDJ"), "?": () => abrirCapa("ayudaDJ")
    };
    const f = acciones[ev.key.toLowerCase()];
    if (f) { ev.preventDefault(); f(); }
  });
  new ResizeObserver(() => { dibujarMarco($("m-hud")); pintarFicha(); }).observe($("m-hud"));
}

/* ---------- arranque ---------- */

iniciarCapas(() => ({
  uid: e.uid, usuario: "DJ", soyDJ: true, conCartas: true, mesa: e.mesa, presencias: e.presencias, botin: e.botin, reclamos: e.reclamos,
  personajeId: e.consulta, personaje: e.personajes[e.consulta] || null, bib: e.bib, escena: []
}), { alAbrir: pintarHerramientas, alCerrar: pintarHerramientas });

function iniciar(uid) {
  e.uid = uid;
  ponerEscenaActual(() => e.mesa?.escena?.titulo || "");
  enlazar();
  escucharGuion(pintarGuion);
  seguirUltimo();
  iniciarVisor({ esDJ: true, registro: "m-registro" });
  iniciarDatosEscena();
  alCambiarEscena(pintarEnemigos);
  const seguir = (nombre, f) => onSnapshot(collection(db, nombre), (s) => { const o = {}; s.forEach((d) => { o[d.id] = d.data({ serverTimestamps: "estimate" }); }); f(o); }, () => {});
  onSnapshot(estadoMesa(), (d) => {
    e.mesa = d.exists() ? d.data({ serverTimestamps: "estimate" }) : { abierta: false };
    pintarCabecera(); pintarMiedo(); pintarJugadores(); refrescarCapa();
  }, () => avisar("Firebase ha bloqueado la mesa. Revisa las reglas."));
  seguir("presencia", (o) => { e.presencias = o; for (const [id, pr] of Object.entries(o)) rastreador.anotar(id, pr.latido); pintarJugadores(); refrescarCapa(); });
  seguir("personajes", (o) => { e.personajes = o; pintarFicha(); pintarTirar(); refrescarCapa(); });
  seguir("biblioteca", (o) => { e.bib = o; refrescarCapa(); });
  seguir("reclamos", (o) => { e.reclamos = o; refrescarCapa(); });
  onSnapshot(doc(db, "mesa", "botin"), (d) => { e.botin = d.exists() ? d.data() : null; pintarHerramientas(); refrescarCapa(); }, () => {});
  onSnapshot(doc(db, "mesa", "tema"), (d) => aplicarTema(d.exists() ? d.data() : null), () => {});
  onSnapshot(doc(db, "dj", "guion"), (s) => { if (!s.metadata?.hasPendingWrites) { ponerGuion((s.exists() && s.data().pasos) || []); pintarGuion(); } }, () => {});
  onSnapshot(query(collection(db, "mensajes"), where("para", "==", "dj")), (s) => {
    const l = []; s.forEach((d) => { if (!d.data().leidoDJ) l.push(d.data()); });
    ponerMensajes(l);
    $("cb-mensajes-n").textContent = l.length; $("cb-mensajes-n").classList.toggle("oculto", !l.length);
  }, () => {});
  // Mientras la cabina está abierta, los jugadores ven que estás conectado.
  setInterval(() => { if (e.mesa.abierta) updateDoc(estadoMesa(), { djLatido: serverTimestamp() }).catch(() => {}); }, LATIDO_MS);
  setInterval(pintarJugadores, 15000);
  pintarTodo();
}

let iniciado = false;
onAuthStateChanged(auth, (u) => {
  if (!u) return window.location.replace("index.html");
  if (u.uid !== DJ_UID) return window.location.replace("mesa.html");
  if (iniciado) return;
  iniciado = true;
  iniciar(u.uid);
});
vigilarVersion();

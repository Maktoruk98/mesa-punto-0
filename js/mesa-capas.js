// Lo que abren las herramientas de la Mesa: Acciones, Mapa, Notas y los formularios del DJ (escena y cuenta
// atrás). Ficha, Equipo, Botín y Jugadores viven en su propio archivo y se apuntan con registrarCapa().
// Los jugadores llevan sus cuentas a mano: Acciones no tira dados ni gasta recursos; deja claro
// qué tirar y lo anuncia en el registro de la mesa.
import { db, escapar, formatearTexto } from "./firebase.js";
import { TIPOS, COSTES, RASGOS_PJ } from "./biblioteca.js";
import { CLAVES_RASGOS, valorRecurso, registrar } from "./comun.js";
import { armaLista, equipoDe, claveArma } from "./equipo.js";
import { habilidadesDe, USOS } from "./habilidades.js";
import { VisorMapa } from "./mapa-dibujo.js";
import { aplicarViaje, posicionViaje } from "./rutas.js";
import { CATEGORIAS } from "./mapa.js";
import { VERSION } from "./version.js";
import { montarTarot, nombreArcano, htmlGuiaTarot } from "./tarot.js";
import {
  doc, collection, addDoc, updateDoc, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const raiz = () => document.getElementById("m-capa");
let contexto = () => ({});
let opciones = {};
let abierta = null;
let limpiar = [];

// Capas que viven en otros archivos: { pintar(ctx) → html, acciones: { nombre: (boton, ctx) }, alAbrir, refrescar, alPlegar }
const capas = {};
export function registrarCapa(tipo, capa) { capas[tipo] = capa; }
export const raizCapa = () => raiz();

// Repinta la capa abierta cuando cambian los datos, sin mover el foco ni el desplazamiento.
let ultimoHtml = "";
export function refrescarCapa() {
  if (abierta === "acciones" && !raiz().querySelector(".mj-dialogo-fondo")) return pintarAcciones(true);
  const capa = capas[abierta];
  if (!capa) return;
  const ctx = contexto();
  if (!ctx.personaje && !ctx.soyDJ) return cerrarCapa();
  if (capa.refrescar) return capa.refrescar(ctx, raiz());
  const html = capa.pintar(ctx);
  if (html === ultimoHtml) return;
  ultimoHtml = html;
  const dialogo = raiz().querySelector(".mj-dialogo-fondo");
  const foco = document.activeElement?.closest?.("#m-capa [data-accion]");
  const marca = foco ? Object.entries(foco.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${CSS.escape(v)}"]`).join("") : "";
  const y = raiz().scrollTop;
  raiz().innerHTML = html;
  if (dialogo) raiz().append(dialogo);
  else if (marca) raiz().querySelector(marca)?.focus({ preventScroll: true });
  raiz().scrollTop = y;
}

// Algo que hay que soltar al cerrar la capa (una escucha, una botonera).
export function alSoltarCapa(f) { limpiar.push(f); }

export function errorEnCapa(texto) {
  const p = raiz().querySelector("[data-error]");
  if (p) p.textContent = texto;
}

// Una línea en el registro de la mesa, firmada por el personaje.
export function anunciarEnMesa(ctx, titulo) {
  return addDoc(collection(db, "tiradas"), {
    tipo: "anuncio", autorUid: ctx.uid, autor: ctx.personaje?.nombre || ctx.usuario || "DJ", titulo, total: "", oculta: false, cuando: serverTimestamp()
  }).catch(() => {});
}

export function capaAbierta() { return abierta; }

export function iniciarCapas(fn, op = {}) {
  contexto = fn;
  opciones = op;
  raiz().addEventListener("click", alPulsar);
  raiz().addEventListener("input", alEscribir);
  raiz().addEventListener("toggle", (ev) => { if (ev.target.matches?.("details[data-clave]")) capas[abierta]?.alPlegar?.(ev.target); }, true);
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !abierta) return;
    if (document.querySelector(".mj-dialogo-fondo")) cerrarDialogo(); else cerrarCapa();
  });
}

export function abrirCapa(tipo) {
  limpiarCapa();
  abierta = tipo;
  raiz().classList.remove("oculto");
  raiz().dataset.tipo = tipo;
  document.body.style.overflow = "hidden";
  opciones.alAbrir?.();
  if (capas[tipo]) {
    const ctx = contexto();
    if (!ctx.personaje && !ctx.soyDJ) return cerrarCapa();
    ultimoHtml = capas[tipo].pintar(ctx);
    raiz().innerHTML = ultimoHtml;
    capas[tipo].alAbrir?.(ctx);
  } else if (tipo === "acciones") { acc = { paso: "menu", arma: null, carta: null, objetivo: null }; pintarAcciones(); }
  else if (tipo === "mapa") pintarMapa();
  else if (tipo === "notas") pintarNotas();
  else if (tipo === "escenaDJ") pintarEscenaDJ();
  else if (tipo === "cuentaDJ") pintarCuentaDJ();
  raiz().querySelector("button, input, textarea")?.focus({ preventScroll: true });
}

export function cerrarCapa() {
  limpiarCapa();
  abierta = null;
  raiz().classList.add("oculto");
  raiz().innerHTML = "";
  document.body.style.overflow = "";
  opciones.alCerrar?.();
}

function limpiarCapa() {
  limpiar.forEach((f) => { try { f(); } catch { /* nada */ } });
  limpiar = [];
  cerrarDialogo();
}

export function cabeza(titulo, sub = "") {
  return `<div class="mj-capa-cabeza"><span class="mj-etq">${escapar(titulo)}${sub ? ` <small>${escapar(sub)}</small>` : ""}</span><button type="button" class="mj-boton-fino" data-cerrar>Cerrar</button></div>`;
}

// Texto plano de un texto con formato (para las cartas pequeñas).
function plano(texto) {
  const d = document.createElement("div");
  d.innerHTML = formatearTexto(texto || "");
  return d.textContent.replace(/\s+/g, " ").trim();
}

function signo(n) {
  const v = Number(n) || 0;
  return v > 0 ? `+${v}` : String(v);
}
const normal = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

// Una carta pequeña. c: { accion, tipo, titulo, sub, texto, pie, color, apagada, datos }
function htmlCarta(c) {
  const datos = Object.entries(c.datos || {}).map(([k, v]) => `data-${k}="${escapar(v)}"`).join(" ");
  return `<button type="button" class="mj-carta ${c.corta ? "corta" : ""}" data-accion="${escapar(c.accion || "")}" ${datos} ${c.apagada ? "disabled" : ""} style="${c.color ? `--color:${c.color}` : ""}">
    ${c.tipo ? `<span class="tipo">${escapar(c.tipo)}</span>` : ""}
    <span class="titulo">${escapar(c.titulo || "")}</span>
    ${c.sub ? `<span class="sub">${escapar(c.sub)}</span>` : ""}
    <span class="texto">${escapar(c.texto || "")}</span>
    ${c.pie ? `<span class="pie">${escapar(c.pie)}</span>` : ""}
  </button>`;
}

/* ---------- diálogo encima de la capa ---------- */

export function abrirDialogo(html) {
  cerrarDialogo();
  const fondo = document.createElement("div");
  fondo.className = "mj-dialogo-fondo";
  fondo.innerHTML = `<div class="mj-dialogo" role="alertdialog" aria-modal="true">${html}</div>`;
  raiz().append(fondo);
  fondo.querySelector("button")?.focus();
}
export function cerrarDialogo() { document.querySelectorAll(".mj-dialogo-fondo").forEach((n) => n.remove()); }

/* ---------- Acciones ---------- */

const COLOR = { personal: "#e8a33d", dominio: "#3cc9b0", rasgo: "#a9c2f5", objetivo: "#ef7a80" };
let acc = { paso: "menu", arma: null, carta: null, objetivo: null };

function cartasDeFicha(ctx) {
  return (ctx.personaje?.cartas || []).map((id) => ({ id, ...ctx.bib[id] })).filter((c) => c.nombre);
}

function costeDe(c) {
  if (!c?.coste || c.coste.tipo === "ninguno" || !c.coste.cantidad) return null;
  return { tipo: c.coste.tipo, cantidad: Number(c.coste.cantidad) || 0, texto: `${c.coste.cantidad} de ${COSTES[c.coste.tipo] || c.coste.tipo}` };
}

// ¿Puede pagar la carta con lo que tiene marcado ahora?
function faltaPara(c, p) {
  const coste = costeDe(c);
  if (!coste) return "";
  if (coste.tipo === "esperanza" && valorRecurso(p, "esperanza") < coste.cantidad) return "Te falta Esperanza";
  if (coste.tipo === "estres" && valorRecurso(p, "estres") + coste.cantidad > (Number(p.valores?.estresMax) || 0)) return "No te queda Estrés";
  return "";
}

// Golpe sin armas, según las reglas: Fuerza o Destreza (a elección del DJ) y d4 físico.
const SIN_ARMA = { nombre: "Golpe sin armas", rasgo: "Fuerza o Destreza", dano: "d4 físico", alcance: "Cuerpo a cuerpo", carga: "" };

const lineasInventario = (p) => String(p.inventario || "").split("\n").map((l) => plano(l.replace(/^\s*-\s*/, ""))).filter(Boolean);

function estadoVida(a) {
  if (a.derrotado) return "Derrotado";
  const r = Number(a.restante ?? 1);
  return r >= 0.999 ? "Ileso" : r > 2 / 3 ? "Tocado" : r > 1 / 3 ? "Herido" : "Malherido";
}

// `refresco`: han cambiado los datos, no el paso; solo se repinta si algo es distinto y sin animar las cartas.
function pintarAcciones(refresco = false) {
  const ctx = contexto();
  const p = ctx.personaje;
  if (!p) return cerrarCapa();
  const armas = p.armas || [];
  const arma = acc.arma === -1 ? SIN_ARMA : armas[acc.arma];
  let titulo = "";
  let cuerpo = "";

  if (acc.paso === "menu") {
    titulo = `¿Qué hace ${p.nombre || ""}?`;
    cuerpo = [
      { accion: "atacar", titulo: "Atacar", sub: "Con un arma o un golpe", texto: "Elige con qué atacas y a quién." },
      { accion: "ir-habilidades", titulo: "Usar una habilidad", sub: "Rasgos, cartas y armas", texto: "Las que puedes activar, con lo que cuesta cada una." },
      { accion: "ir-objetos", titulo: "Usar un objeto", sub: "Lo que llevas encima", texto: "Elige algo de tu inventario." }
    ].map(htmlCarta).join("");
  } else if (acc.paso === "arma") {
    titulo = "¿Con qué atacas?";
    const eq = equipoDe(p);
    const carta = (a, i) => {
      const l = armaLista(p, a);
      return htmlCarta({
        accion: "arma", datos: { i }, tipo: a.incorporada ? "Incorporada" : a.tipo === "secundaria" ? "Secundaria" : "Principal", titulo: a.nombre,
        sub: [a.rasgo, a.dano].filter(Boolean).join(" · "),
        texto: [[a.alcance, a.carga].filter(Boolean).join(" · "), plano(a.especial)].filter(Boolean).join(". "), apagada: !l.ok, pie: l.motivo
      });
    };
    // Primero lo que puede usar ya; después lo guardado y lo que no está a su alcance.
    const orden = armas.map((a, i) => [a, i]).filter(([a]) => a.nombre).sort(([a], [b]) => Number(armaLista(p, b).ok) - Number(armaLista(p, a).ok));
    cuerpo = orden.map(([a, i]) => carta(a, i)).join("") + (eq.manosLibres && !eq.atado ? htmlCarta({
      accion: "arma", datos: { i: -1 }, tipo: "Sin arma", titulo: SIN_ARMA.nombre, sub: SIN_ARMA.dano, texto: "Un puñetazo, un codazo, un empujón. Tu DJ decide si tiras con Fuerza o con Destreza."
    }) : "") + (eq.atado && !orden.some(([a]) => armaLista(p, a).ok) ? `<p class="mj-vacio">${escapar(eq.atado.motivo)}: ahora no puedes atacar con las manos.</p>` : "");
  } else if (acc.paso === "habilidad") {
    titulo = "";
    const habs = habilidadesDe(p, ctx.bib).filter((h) => h.uso !== "pasiva" && !h.reserva);
    const fila = (h) => `<button type="button" class="mj-fila-hab" data-accion="usar-habilidad" data-clave="${escapar(h.clave)}" ${h.lista.ok ? "" : "disabled"}>
      <span><strong>${escapar(h.nombre)}</strong><small>${escapar(h.origen)}</small></span><span class="mj-hab-coste ${h.lista.ok && h.coste ? "paga" : ""}">${escapar(h.lista.ok ? [h.coste, h.frecuencia].filter(Boolean).join(" · ") || (h.opcional ? "Coste en el texto" : "Sin coste") : h.lista.motivo)}</span></button>`;
    const bloque = (t, sub, lista) => (lista.length ? `<section><h2>${t}</h2><p class="mj-suave">${sub}</p>${lista.map(fila).join("")}</section>` : "");
    const orden = (u) => habs.filter((h) => h.uso === u).sort((a, b) => Number(b.lista.ok) - Number(a.lista.ok));
    cuerpo = `<div class="mj-usar">${bloque("Cuando tú quieras", "Las activas.", orden("activa"))}${bloque("Cuando pase algo", "Las reacciones: cada una dice cuándo salta.", orden("reaccion"))}</div>`;
  } else if (acc.paso === "objeto") {
    titulo = "¿Qué usas?";
    const cosas = lineasInventario(p);
    cuerpo = cosas.length
      ? `<div class="mj-usar una"><section>${cosas.map((c) => `<button type="button" class="mj-fila-hab" data-accion="usar-objeto" data-nombre="${escapar(c)}"><span><strong>${escapar(c)}</strong></span></button>`).join("")}</section></div>`
      : '<p class="mj-vacio">No llevas objetos apuntados. Los escribes en Equipo.</p>';
  } else if (acc.paso === "golpe") {
    titulo = "¿Qué golpe?";
    const usables = new Set(habilidadesDe(p, ctx.bib).filter((h) => h.carta && h.uso === "activa" && h.lista.ok).map((h) => h.carta));
    const cartas = cartasDeFicha(ctx).filter((c) => usables.has(c.id));
    cuerpo = htmlCarta({ accion: "golpe-normal", tipo: "Golpe", titulo: "Golpe normal", sub: arma?.dano || "", texto: `Un ataque con ${arma?.nombre || "tu arma"}.` })
      + cartas.map((c) => {
        const falta = faltaPara(c, p);
        const coste = costeDe(c);
        return htmlCarta({
          accion: "carta", datos: { id: c.id }, tipo: TIPOS[c.tipo] || c.tipo, color: COLOR[c.tipo],
          titulo: c.nombre, sub: [coste ? `◆ ${coste.texto}` : "", c.dado ? `Dado ${c.dado}` : ""].filter(Boolean).join(" · "),
          texto: plano(c.texto), apagada: !!falta, pie: falta
        });
      }).join("");
  } else if (acc.paso === "objetivo") {
    titulo = "¿A quién?";
    const advs = (ctx.escena || []).filter((a) => !a.derrotado);
    cuerpo = advs.map((a) => htmlCarta({
      accion: "objetivo", datos: { nombre: a.etiqueta || a.nombre }, tipo: "Objetivo", color: COLOR.objetivo,
      titulo: a.etiqueta || a.nombre, sub: estadoVida(a), texto: (a.condiciones || []).join(" · "), corta: true
    })).join("") + htmlCarta({ accion: "objetivo", datos: { nombre: "otro objetivo" }, tipo: "Objetivo", titulo: "Otro objetivo", sub: "Fuera de la lista", texto: "Algo o alguien que no está en escena.", corta: true });
  }

  const migas = [];
  if (arma && acc.paso !== "arma") migas.push(`<button type="button" class="mj-miga" data-volver="arma"><small>Arma</small>${escapar(arma.nombre)}</button>`);
  if (["objetivo", "resumen"].includes(acc.paso) && acc.golpeElegido) {
    migas.push(`<button type="button" class="mj-miga" data-volver="golpe"><small>Golpe</small>${escapar(acc.carta ? ctx.bib[acc.carta]?.nombre : "Golpe normal")}</button>`);
  }
  if (acc.paso === "resumen") migas.push(`<button type="button" class="mj-miga" data-volver="objetivo"><small>Objetivo</small>${escapar(acc.objetivo)}</button>`);

  if (acc.paso === "resumen") {
    const carta = acc.carta ? ctx.bib[acc.carta] : null;
    const idx = RASGOS_PJ.findIndex((r) => normal(r) === normal(arma?.rasgo));
    const valor = idx >= 0 ? signo(p.rasgos?.[CLAVES_RASGOS[idx]]) : "";
    const coste = costeDe(carta);
    const exps = (p.experiencias || []).filter((x) => x.nombre);
    cuerpo = `<div class="mj-resumen">
      <span class="mj-etq" style="color:var(--j-acento)">Lo que va a hacer ${escapar(p.nombre || "")}</span>
      <h2>Ataca a ${escapar(acc.objetivo)}</h2>
      <span class="linea">${escapar([arma?.nombre, carta?.nombre].filter(Boolean).join(" · "))}</span>
      <div class="caja">
        <div><b>Tira:</b> Dados de Dualidad + ${escapar(arma?.rasgo || "el rasgo del arma")}${valor ? ` (${escapar(valor)})` : ""}</div>
        <div><b>Si impacta:</b> ${escapar([arma?.dano, carta?.dado ? `dado de la carta ${carta.dado}` : ""].filter(Boolean).join(" · ") || "lo que diga tu arma")}</div>
        <div><b>Coste:</b> <span style="color:var(--j-esperanza)">${coste ? `marca ${escapar(coste.texto)} en tu ficha` : "sin coste"}</span></div>
      </div>
      ${exps.length ? `<span class="extras">Puedes sumar una Experiencia gastando 1 de Esperanza: ${exps.map((x) => `${escapar(x.nombre)} (${escapar(signo(x.bonus))})`).join(" · ")}.</span>` : ""}
      <button type="button" class="mj-principal" data-accion="anunciar">Anunciar a la mesa</button>
    </div>`;
  }

  const html = `
    ${cabeza(acc.paso === "habilidad" ? "Usar una habilidad" : "Acciones")}
    ${migas.length ? `<div class="mj-migas">${migas.join("")}</div>` : ""}
    ${titulo ? `<div class="mj-etq mj-suave">${escapar(titulo)}</div>` : ""}
    ${acc.paso === "resumen" ? cuerpo : ["habilidad", "objeto"].includes(acc.paso) ? cuerpo : `<div class="mj-cartas">${cuerpo}</div>`}
    <p class="mj-error-mini" data-error></p>
    <div class="mj-botonera">
      ${acc.paso !== "menu" ? '<button type="button" class="mj-boton-fino" data-accion="atras">← Atrás</button>' : ""}
      <button type="button" class="mj-boton-fino" data-cerrar>Cancelar</button>
    </div>`;
  if (refresco && html === ultimoHtml) return;
  ultimoHtml = html;
  raiz().innerHTML = html;
  raiz().classList.toggle("sin-entrada", refresco);
}

function irPaso(paso, cambios = {}) {
  acc = { ...acc, ...cambios, paso };
  pintarAcciones();
}

function accionAtras() {
  const atras = { arma: "menu", habilidad: "menu", objeto: "menu", golpe: "arma", objetivo: acc.golpeElegido ? "golpe" : "arma", resumen: "objetivo" }[acc.paso] || "menu";
  irPaso(atras);
}

async function anunciar() {
  const ctx = contexto();
  const p = ctx.personaje;
  const arma = acc.arma === -1 ? SIN_ARMA : (p.armas || [])[acc.arma];
  const carta = acc.carta ? ctx.bib[acc.carta] : null;
  const titulo = `ataca a ${acc.objetivo} con ${[arma?.nombre, carta?.nombre].filter(Boolean).join(" · ")}`;
  try {
    await addDoc(collection(db, "tiradas"), {
      tipo: "anuncio", autorUid: ctx.uid, autor: p.nombre || ctx.usuario || "", titulo, total: "", oculta: false, cuando: serverTimestamp()
    });
    cerrarCapa();
  } catch {
    raiz().querySelector('[data-accion="anunciar"]')?.insertAdjacentHTML("afterend", '<p class="mj-error-mini">No se ha podido anunciar. Inténtalo de nuevo.</p>');
  }
}

/* ---------- usar una habilidad o un objeto ---------- */

// Enseña el texto y el coste, y al confirmar lo cuenta en la mesa. El coste se lo marca cada uno.
function confirmarUso(clave) {
  const ctx = contexto();
  const h = habilidadesDe(ctx.personaje, ctx.bib).find((x) => x.clave === clave);
  if (!h) return;
  abrirDialogo(`<p class="mj-hab-origen">${escapar(h.origen)} · ${USOS[h.uso]}</p><h2>${escapar(h.nombre)}</h2>
    <div class="texto-carta">${formatearTexto(h.texto)}</div>
    <p class="mj-dialogo-coste">${h.coste ? `${/Esperanza/.test(h.coste) ? "Gasta" : "Márcate"} ${escapar(h.coste)}.` : h.opcional ? "El coste depende de lo que elijas: está en el texto." : "No tiene coste."}${h.frecuencia ? ` ${escapar(h.frecuencia)}.` : ""}</p>
    ${h.lista.ok ? "" : `<p class="mj-hab-falta">${escapar(h.lista.motivo)}.</p>`}
    <div class="mj-fila dos"><button type="button" class="mj-boton-fino si" data-accion="confirmar-uso" data-titulo="usa ${escapar(h.nombre)}${h.coste ? ` (${escapar(h.coste)})` : ""}" ${h.lista.ok ? "" : "disabled"}>Usarla</button>
    <button type="button" class="mj-boton-fino" data-cerrar-dialogo>Volver</button></div>`);
}

function abrirTarot() {
  abrirDialogo(`<h2>Echar las cartas</h2>${htmlGuiaTarot()}<div data-tarot-zona></div><button type="button" class="mj-boton-fino" data-cerrar-dialogo>Volver</button>`);
  montarTarot(raiz().querySelector("[data-tarot-zona]"), {
    alEchar: ({ cartas }) => anunciarEnMesa(contexto(), `se echa las cartas: ${cartas.map((x) => nombreArcano(x.suma)).join(" · ")}`)
  });
}

/* ---------- Mapa ---------- */

let mapa = null; // { nodo, visor, base, capas }
let basePromesa = null;

async function cargarBase() {
  basePromesa = basePromesa || fetch(`datos/mapa-base.json?v=${VERSION}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  return basePromesa;
}

function pintarMapa() {
  raiz().innerHTML = `
    ${cabeza("Mapa")}
    <div class="mj-mapa">
      <div class="mj-mapa-lienzo" id="mj-mapa-lienzo"><p class="mj-vacio" style="margin:40px auto">Cargando el mapa…</p></div>
      <div class="mj-mapa-lado">
        <span class="mj-etq" style="color:var(--j-acento);font-size:11px">Dónde está el grupo</span>
        <strong id="mj-mapa-lugar">—</strong>
        <span id="mj-mapa-zona" class="mj-suave"></span>
        <span id="mj-mapa-camino" class="mj-suave" style="color:var(--j-acento)" aria-live="polite"></span>
        <button type="button" class="mj-boton-fino" data-accion="centrar-grupo">Centrar en el grupo</button>
        ${contexto().soyDJ ? `<button type="button" class="mj-boton-fino" data-accion="mapa-todos" aria-pressed="${contexto().mesa?.vista === "mapa"}">${contexto().mesa?.vista === "mapa" ? "Quitárselo a todos" : "Enseñárselo a todos"}</button>` : ""}
        <div class="nota ${contexto().soyDJ ? "oculto" : ""}">Solo el DJ coloca y mueve al grupo en el mapa. Tú puedes moverte por él y acercarte con la rueda del ratón.</div>
        <p id="mj-mapa-aviso" class="mj-error-mini"></p>
      </div>
    </div>`;
  montarMapa();
}

async function montarMapa() {
  const lienzo = document.getElementById("mj-mapa-lienzo");
  let base;
  try { base = await cargarBase(); } catch {
    if (lienzo) lienzo.innerHTML = '<p class="mj-vacio" style="margin:40px auto">No se ha podido cargar el mapa. Recarga la página.</p>';
    return;
  }
  if (abierta !== "mapa" || !document.getElementById("mj-mapa-lienzo")) return;
  const destino = document.getElementById("mj-mapa-lienzo");
  if (!mapa) {
    const nodo = document.createElement("div");
    nodo.style.cssText = "position:absolute;inset:0";
    nodo.innerHTML = `<canvas></canvas><div class="mj-mapa-zoom"><button type="button" class="mj-boton-fino" data-zoom="1.4" aria-label="Acercar">+</button><button type="button" class="mj-boton-fino" data-zoom="0.7" aria-label="Alejar">−</button></div>`;
    destino.innerHTML = "";
    destino.append(nodo);
    const visor = new VisorMapa(nodo.querySelector("canvas"), base);
    visor.modo = "noche";
    visor.categorias = CATEGORIAS;
    visor.capas.ocultos = false;
    mapa = { nodo, visor, base, centrado: false };
    enlazarLienzoMapa(nodo.querySelector("canvas"), visor);
  } else {
    destino.innerHTML = "";
    destino.append(mapa.nodo);
    mapa.visor.redimensionar();
  }
  const dejar = onSnapshot(doc(db, "mapaPublico", "capas"), (s) => {
    const aviso = document.getElementById("mj-mapa-aviso");
    if (!s.exists()) { if (aviso) aviso.textContent = contexto().soyDJ ? "Los jugadores aún no tienen tu mapa: se publica la próxima vez que lo abras en la Vista del DJ." : "Tu DJ todavía no ha publicado el mapa: se publica la próxima vez que abra su mapa."; }
    else if (aviso) aviso.textContent = "";
    const d = s.exists() ? s.data({ serverTimestamps: "estimate" }) : {};
    mapa.visor.nombres = { islas: {}, ciudades: {}, distritos: {}, ...(d.nombres || {}) };
    mapa.puntos = d.puntos || [];
    mapa.viaje = d.viaje || null;
    mapa.visor.lineas = d.lineas || [];
    pintarViaje();
    mapa.visor.dibujar();
    pintarUbicacion(!mapa.centrado);
    mapa.centrado = true;
    animarViajeJugador();
  }, () => {
    const aviso = document.getElementById("mj-mapa-aviso");
    if (aviso) aviso.textContent = "Todavía no podéis ver el mapa: tu DJ tiene que actualizar las reglas de Firebase.";
  });
  limpiar.push(dejar);
}

function puntoGrupo() {
  return (mapa?.visor.puntos || []).find((p) => p.cat === "grupo");
}

// El viaje del grupo: la ruta solo se ve si el DJ no ha ocultado el destino.
function pintarViaje() {
  if (!mapa) return null;
  const pos = aplicarViaje(mapa.visor, mapa.puntos || [], mapa.viaje, { verRuta: !mapa.viaje?.oculto });
  const estado = document.getElementById("mj-mapa-camino");
  if (estado) estado.textContent = pos ? (pos.pausado ? "El grupo se ha detenido." : "El grupo está en camino…") : "";
  return pos;
}
function animarViajeJugador() {
  if (mapa.animacion) return;
  const pos = posicionViaje(mapa.viaje);
  if (!pos || pos.terminado) return;
  mapa.animacion = setInterval(() => {
    const p = pintarViaje();
    if (abierta === "mapa") mapa.visor.dibujar();
    if (!p) { clearInterval(mapa.animacion); mapa.animacion = null; pintarUbicacion(false); }
  }, 100);
  limpiar.push(() => { clearInterval(mapa.animacion); mapa.animacion = null; });
}

function pintarUbicacion(centrar) {
  const g = puntoGrupo();
  const lugar = document.getElementById("mj-mapa-lugar");
  const zona = document.getElementById("mj-mapa-zona");
  if (!lugar) return;
  if (!g) { lugar.textContent = "Sin marcar"; zona.textContent = contexto().soyDJ ? "Márcalo en el mapa de la Vista del DJ." : "Tu DJ todavía no ha marcado dónde estáis."; return; }
  const v = mapa.visor;
  const d = v.distritoEn(g.x, g.y);
  const c = v.ciudadEn(g.x, g.y);
  lugar.textContent = g.nota || g.nombre || "El grupo";
  zona.textContent = [d ? v.nombreDistrito(d) : "", c ? v.nombreCiudad(c) : ""].filter(Boolean).join(" · ");
  if (centrar) v.irA(g.x, g.y, 0.6);
}

function enlazarLienzoMapa(cv, visor) {
  let gesto = null;
  const pos = (ev) => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  cv.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const [x, y] = pos(ev);
    visor.zoomEn(x, y, Math.exp(-ev.deltaY * (ev.deltaMode === 1 ? 0.05 : 0.0016)));
  }, { passive: false });
  cv.addEventListener("pointerdown", (ev) => {
    cv.setPointerCapture(ev.pointerId);
    const [x, y] = pos(ev);
    gesto = { x, y, vista: { ...visor.vista } };
    cv.style.cursor = "grabbing";
  });
  cv.addEventListener("pointermove", (ev) => {
    if (!gesto) return;
    const [x, y] = pos(ev);
    visor.vista.x = gesto.vista.x - (x - gesto.x) / visor.vista.s;
    visor.vista.y = gesto.vista.y - (y - gesto.y) / visor.vista.s;
    visor.limitar();
    visor.dibujar();
  });
  const fin = () => { gesto = null; cv.style.cursor = "grab"; };
  cv.addEventListener("pointerup", fin);
  cv.addEventListener("pointercancel", fin);
  cv.parentElement.addEventListener("click", (ev) => {
    const z = ev.target.closest("[data-zoom]");
    if (z) visor.zoomEn(visor.w / 2, visor.h / 2, Number(z.dataset.zoom));
  });
}

/* ---------- lo que se escribe y se guarda solo (notas, oro y objetos) ---------- */

let guardado = null; // { campos, temporizador, cambiado }

export function prepararGuardado(campos) {
  guardado = { campos, temporizador: null, cambiado: false };
  limpiar.push(() => {
    if (!guardado) return;
    if (guardado.temporizador) { clearTimeout(guardado.temporizador); guardarAhora(); }
    if (guardado.cambiado) {
      const ctx = contexto();
      registrar({ personajeId: ctx.personajeId, personajeNombre: ctx.personaje?.nombre, jugadorUid: ctx.uid, autor: ctx.usuario, texto: `Actualiza ${guardado.campos.includes("notas") ? "sus notas" : "su oro o inventario"} desde la Mesa` });
    }
    guardado = null;
  });
}

async function guardarAhora() {
  const ctx = contexto();
  if (!guardado || !ctx.personajeId) return;
  guardado.temporizador = null;
  const datos = { actualizado: serverTimestamp() };
  for (const campo of guardado.campos) {
    const el = raiz().querySelector(`[data-campo="${campo}"]`);
    if (el) datos[campo] = campo === "oro" ? el.value.trim() : el.value;
  }
  const estado = raiz().querySelector(".mj-estado-guardado");
  try {
    await updateDoc(doc(db, "personajes", ctx.personajeId), datos);
    if (guardado) guardado.cambiado = true;
    if (estado) estado.textContent = "Guardado";
  } catch {
    if (estado) estado.textContent = "No se ha podido guardar. Avisa a tu DJ.";
  }
}

function alEscribir(ev) {
  if (!ev.target.dataset.campo || !guardado) return;
  const estado = raiz().querySelector(".mj-estado-guardado");
  if (estado) estado.textContent = "Guardando…";
  clearTimeout(guardado.temporizador);
  guardado.temporizador = setTimeout(guardarAhora, 800);
}

function pintarNotas() {
  const ctx = contexto();
  const p = ctx.personaje;
  if (!p) return cerrarCapa();
  raiz().innerHTML = `
    ${cabeza("Mis notas")}
    <div class="mj-hoja mj-notas">
      <div class="mj-bloque" style="--color:var(--j-estres)">
        <label class="mj-etq" for="mj-notas">Pistas, nombres, sospechas…</label>
        <textarea id="mj-notas" data-campo="notas" placeholder="Escribe lo que quieras recordar.">${escapar(p.notas || "")}</textarea>
      </div>
      <span class="mj-estado-guardado" aria-live="polite">Se guardan solas. Solo las ves tú y tu DJ.</span>
    </div>`;
  prepararGuardado(["notas"]);
}

/* ---------- formularios del DJ ---------- */

function pintarEscenaDJ() {
  const m = contexto().mesa || {};
  const esc = m.escena || {};
  raiz().innerHTML = `
    ${cabeza("Escena")}
    <form class="mj-hoja mj-form" data-form="escena">
      <div class="mj-bloque mj-form">
        <label>Título<input name="titulo" value="${escapar(esc.titulo || "")}" placeholder="Callejón de Vía Hierro"></label>
        <label>Subtítulo<input name="sub" value="${escapar(esc.sub || "")}" placeholder="Escena 3 · Persecución"></label>
        <label>Ambiente (separado por comas)<input name="ambiente" value="${escapar((m.ambiente || []).join(", "))}" placeholder="Noche, Tensión alta"></label>
        <label>Imagen de la escena (dirección web)<input name="imagen" value="${escapar(esc.imagen || "")}" placeholder="https://…"></label>
        <label>Lo que narras<textarea name="texto" placeholder="Dos matones os cierran el paso…">${escapar(esc.texto || "")}</textarea></label>
      </div>
      <div class="mj-botonera"><button type="submit" class="mj-principal">Mostrar en la Mesa</button><button type="button" class="mj-boton-fino" data-cerrar>Cancelar</button></div>
      <p class="mj-error-mini" data-error></p>
    </form>`;
  raiz().querySelector("form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    try {
      await updateDoc(doc(db, "mesa", "estado"), {
        escena: { titulo: f.get("titulo").trim(), sub: f.get("sub").trim(), imagen: f.get("imagen").trim(), texto: f.get("texto").trim() },
        ambiente: f.get("ambiente").split(",").map((x) => x.trim()).filter(Boolean)
      });
      cerrarCapa();
    } catch { raiz().querySelector("[data-error]").textContent = "No se ha podido guardar. ¿Está la mesa abierta?"; }
  });
}

function pintarCuentaDJ() {
  const ca = contexto().mesa?.cuentaAtras || {};
  raiz().innerHTML = `
    ${cabeza("Cuenta atrás")}
    <form class="mj-hoja mj-form" data-form="cuenta">
      <div class="mj-bloque mj-form">
        <label>Nombre<input name="nombre" value="${escapar(ca.nombre || "")}" placeholder="Refuerzos" required></label>
        <label>Casillas en total<input name="max" type="number" min="1" max="30" value="${escapar(ca.max || 6)}" required></label>
        <label>Casillas que quedan<input name="valor" type="number" min="0" max="30" value="${escapar(ca.valor ?? ca.max ?? 6)}" required></label>
      </div>
      <div class="mj-botonera">
        <button type="submit" class="mj-principal">Mostrar en la Mesa</button>
        ${ca.nombre ? '<button type="button" class="mj-boton-fino" data-accion="quitar-cuenta">Quitar la cuenta atrás</button>' : ""}
        <button type="button" class="mj-boton-fino" data-cerrar>Cancelar</button>
      </div>
      <p class="mj-error-mini" data-error></p>
    </form>`;
  raiz().querySelector("form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const max = Math.max(1, Math.min(30, Number(f.get("max")) || 1));
    const valor = Math.max(0, Math.min(max, Number(f.get("valor")) || 0));
    try {
      await updateDoc(doc(db, "mesa", "estado"), { cuentaAtras: { nombre: f.get("nombre").trim(), max, valor } });
      cerrarCapa();
    } catch { raiz().querySelector("[data-error]").textContent = "No se ha podido guardar. ¿Está la mesa abierta?"; }
  });
}

/* ---------- clics ---------- */

function alPulsar(ev) {
  const b = ev.target.closest("button, a");
  if (!b) { if (ev.target.classList.contains("mj-dialogo-fondo")) cerrarDialogo(); return; }
  if (b.hasAttribute("data-cerrar")) return cerrarCapa();
  if (b.hasAttribute("data-cerrar-dialogo")) return cerrarDialogo();
  if (b.dataset.volver) {
    const paso = b.dataset.volver;
    const cambios = paso === "arma" ? { carta: null, golpeElegido: false, objetivo: null } : paso === "golpe" ? { objetivo: null } : {};
    return irPaso(paso, cambios);
  }
  const a = b.dataset.accion;
  if (!a) return;
  const ctx = contexto();
  const propia = capas[abierta]?.acciones?.[a];
  if (propia) return propia(b, ctx);
  if (a === "atacar") irPaso("arma");
  else if (a === "ir-habilidades") irPaso("habilidad");
  else if (a === "ir-objetos") irPaso("objeto");
  else if (a === "usar-habilidad") confirmarUso(b.dataset.clave);
  else if (a === "confirmar-uso") anunciarEnMesa(ctx, b.dataset.titulo).then(cerrarCapa);
  else if (a === "usar-objeto") anunciarEnMesa(ctx, `usa: ${b.dataset.nombre}`).then(cerrarCapa);
  else if (a === "tarot") abrirTarot();
  else if (a === "arma") {
    const hayCartas = habilidadesDe(ctx.personaje, ctx.bib).some((h) => h.carta && h.uso === "activa" && h.lista.ok);
    // Sin cartas no hay nada que elegir: directo al objetivo con un golpe normal.
    if (hayCartas) irPaso("golpe", { arma: Number(b.dataset.i), carta: null, golpeElegido: false });
    else irPaso("objetivo", { arma: Number(b.dataset.i), carta: null, golpeElegido: false });
  } else if (a === "golpe-normal") irPaso("objetivo", { carta: null, golpeElegido: true });
  else if (a === "carta") {
    const c = ctx.bib[b.dataset.id];
    abrirDialogo(`
      <h2>¿Se cumplen las condiciones necesarias?</h2>
      <div class="texto-carta"><strong>${escapar(c?.nombre || "")}</strong>${formatearTexto(c?.texto || "")}</div>
      <div class="mj-fila dos">
        <button type="button" class="mj-boton-fino si" data-accion="condiciones-si" data-id="${escapar(b.dataset.id)}">Sí, se cumplen</button>
        <button type="button" class="mj-boton-fino" data-cerrar-dialogo>No</button>
      </div>`);
  } else if (a === "condiciones-si") { cerrarDialogo(); irPaso("objetivo", { carta: b.dataset.id, golpeElegido: true }); }
  else if (a === "objetivo") irPaso("resumen", { objetivo: b.dataset.nombre });
  else if (a === "atras") accionAtras();
  else if (a === "anunciar") anunciar();
  else if (a === "centrar-grupo") pintarUbicacion(true);
  else if (a === "mapa-todos") {
    const puesto = ctx.mesa?.vista === "mapa";
    updateDoc(doc(db, "mesa", "estado"), { vista: puesto ? null : "mapa" }).then(() => { b.setAttribute("aria-pressed", String(!puesto)); b.textContent = puesto ? "Enseñárselo a todos" : "Quitárselo a todos"; }).catch(() => {});
  }
  else if (a === "quitar-cuenta") {
    updateDoc(doc(db, "mesa", "estado"), { cuentaAtras: null }).then(cerrarCapa).catch(() => {
      raiz().querySelector("[data-error]").textContent = "No se ha podido quitar.";
    });
  }
}

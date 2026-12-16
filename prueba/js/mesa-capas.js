// Capas a pantalla completa de la Mesa: Acciones (en cartas), Mis cartas, Mapa, Inventario, Notas
// y los formularios del DJ (escena y cuenta atrás).
// Los jugadores llevan sus cuentas a mano: Acciones no tira dados ni gasta recursos; deja claro
// qué tirar y lo anuncia en el registro de la mesa.
import { db, escapar, formatearTexto } from "./firebase.js";
import { htmlEntrada, TIPOS, COSTES, RASGOS_PJ } from "./biblioteca.js";
import { CLAVES_RASGOS, valorRecurso, rasgosHeredados, registrar } from "./comun.js";
import { VisorMapa } from "./mapa-dibujo.js";
import { aplicarViaje, posicionViaje } from "./rutas.js";
import { CATEGORIAS } from "./mapa.js";
import { VERSION } from "./version.js";
import { esCartaTarot, montarTarot, nombreArcano, htmlGuiaTarot } from "./tarot.js";
import {
  doc, collection, addDoc, updateDoc, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const raiz = () => document.getElementById("m-capa");
let contexto = () => ({});
let opciones = {};
let abierta = null;
let limpiar = [];

export function capaAbierta() { return abierta; }

export function iniciarCapas(fn, op = {}) {
  contexto = fn;
  opciones = op;
  raiz().addEventListener("click", alPulsar);
  raiz().addEventListener("input", alEscribir);
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !abierta) return;
    if (document.querySelector(".mj-dialogo-fondo")) cerrarDialogo(); else cerrarCapa();
  });
}

export function abrirCapa(tipo) {
  limpiarCapa();
  abierta = tipo;
  raiz().classList.remove("oculto");
  document.body.style.overflow = "hidden";
  if (tipo === "acciones") { acc = { paso: "menu", arma: null, carta: null, objetivo: null }; pintarAcciones(); }
  else if (tipo === "cartas") pintarCartas();
  else if (tipo === "mapa") pintarMapa();
  else if (tipo === "inventario") pintarInventario();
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

function cabeza(titulo) {
  return `<div class="mj-capa-cabeza"><span class="mj-etq">${escapar(titulo)}</span><button type="button" class="mj-boton-fino" data-cerrar>Cerrar</button></div>`;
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
    <span class="tipo">${escapar(c.tipo || "")}</span>
    <span class="titulo">${escapar(c.titulo || "")}</span>
    ${c.sub ? `<span class="sub">${escapar(c.sub)}</span>` : ""}
    <span class="texto">${escapar(c.texto || "")}</span>
    ${c.pie ? `<span class="pie">${escapar(c.pie)}</span>` : ""}
  </button>`;
}

/* ---------- diálogo encima de la capa ---------- */

function abrirDialogo(html) {
  cerrarDialogo();
  const fondo = document.createElement("div");
  fondo.className = "mj-dialogo-fondo";
  fondo.innerHTML = `<div class="mj-dialogo" role="alertdialog" aria-modal="true">${html}</div>`;
  raiz().append(fondo);
  fondo.querySelector("button")?.focus();
}
function cerrarDialogo() { document.querySelectorAll(".mj-dialogo-fondo").forEach((n) => n.remove()); }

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

function estadoVida(a) {
  if (a.derrotado) return "Derrotado";
  const r = Number(a.restante ?? 1);
  return r >= 0.999 ? "Ileso" : r > 2 / 3 ? "Tocado" : r > 1 / 3 ? "Herido" : "Malherido";
}

function pintarAcciones() {
  const ctx = contexto();
  const p = ctx.personaje;
  if (!p) return cerrarCapa();
  const armas = p.armas || [];
  const arma = armas[acc.arma];
  let titulo = "";
  let cuerpo = "";

  if (acc.paso === "menu") {
    titulo = `¿QUÉ HACE ${(p.nombre || "").toUpperCase()}?`;
    cuerpo = [
      { accion: "atacar", tipo: "Acción", titulo: "Atacar", sub: "Con un arma o un golpe", texto: "Elige con qué atacas y a quién." },
      { accion: "ir-cartas", tipo: "Acción", titulo: "Habilidades", sub: "Tus cartas", texto: "Abre tus cartas para consultarlas." },
      { tipo: "Acción", titulo: "Actuar", sub: "Moverse, trepar, convencer…", texto: "Cualquier cosa que no sea atacar.", apagada: true, pie: "Pronto" },
      { tipo: "Acción", titulo: "Apoyo", sub: "Ayudar o acción conjunta", texto: "Ayudar a un aliado o hacer una acción en equipo.", apagada: true, pie: "Pronto" },
      { accion: "ir-inventario", tipo: "Acción", titulo: "Objetos", sub: "Lo que llevas encima", texto: "Abre tu inventario." }
    ].map(htmlCarta).join("");
  } else if (acc.paso === "arma") {
    titulo = "¿CON QUÉ ATACAS?";
    cuerpo = armas.length
      ? armas.map((a, i) => htmlCarta({
        accion: "arma", datos: { i }, tipo: "Arma", titulo: a.nombre,
        sub: [a.rasgo, a.dano].filter(Boolean).join(" · "),
        texto: [[a.alcance, a.carga].filter(Boolean).join(" · "), plano(a.especial)].filter(Boolean).join(". ")
      })).join("")
      : '<p class="mj-vacio">Tu ficha no tiene armas. Pídele a tu DJ que las añada.</p>';
  } else if (acc.paso === "golpe") {
    titulo = "¿QUÉ GOLPE?";
    const cartas = cartasDeFicha(ctx).filter((c) => c.tipo === "dominio" || c.tipo === "personal");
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
    titulo = "¿A QUIÉN?";
    const advs = (ctx.escena || []).filter((a) => !a.derrotado);
    cuerpo = advs.map((a) => htmlCarta({
      accion: "objetivo", datos: { nombre: a.etiqueta || a.nombre }, tipo: "Objetivo", color: COLOR.objetivo,
      titulo: a.etiqueta || a.nombre, sub: estadoVida(a), texto: (a.condiciones || []).join(" · "), corta: true
    })).join("") + htmlCarta({ accion: "objetivo", datos: { nombre: "otro objetivo" }, tipo: "Objetivo", titulo: "Otro objetivo", sub: "Fuera de la lista", texto: "Algo o alguien que no está en escena.", corta: true });
  }

  const migas = [];
  if (arma && acc.paso !== "arma") migas.push(`<button type="button" class="mj-miga" data-volver="arma"><small>ARMA</small>${escapar(arma.nombre)}</button>`);
  if (["objetivo", "resumen"].includes(acc.paso) && acc.golpeElegido) {
    migas.push(`<button type="button" class="mj-miga" data-volver="golpe"><small>GOLPE</small>${escapar(acc.carta ? ctx.bib[acc.carta]?.nombre : "Golpe normal")}</button>`);
  }
  if (acc.paso === "resumen") migas.push(`<button type="button" class="mj-miga" data-volver="objetivo"><small>OBJETIVO</small>${escapar(acc.objetivo)}</button>`);

  if (acc.paso === "resumen") {
    const carta = acc.carta ? ctx.bib[acc.carta] : null;
    const idx = RASGOS_PJ.findIndex((r) => normal(r) === normal(arma?.rasgo));
    const valor = idx >= 0 ? signo(p.rasgos?.[CLAVES_RASGOS[idx]]) : "";
    const coste = costeDe(carta);
    const exps = (p.experiencias || []).filter((x) => x.nombre);
    cuerpo = `<div class="mj-resumen">
      <span class="mj-etq" style="color:var(--j-acento)">LO QUE VA A HACER ${escapar((p.nombre || "").toUpperCase())}</span>
      <h2>Ataca a ${escapar(acc.objetivo)}</h2>
      <span class="linea">${escapar([arma?.nombre, carta?.nombre].filter(Boolean).join(" · "))}</span>
      <div class="caja">
        <div><b>Tira:</b> Dados de Dualidad + ${escapar(arma?.rasgo || "el rasgo del arma")}${valor ? ` (${escapar(valor)})` : ""}</div>
        <div><b>Si impacta:</b> ${escapar([arma?.dano, carta?.dado ? `dado de la carta ${carta.dado}` : ""].filter(Boolean).join(" · ") || "lo que diga tu arma")}</div>
        <div><b>Coste:</b> <span style="color:var(--j-esperanza)">${coste ? `marca ${escapar(coste.texto)} en tu ficha` : "sin coste"}</span></div>
      </div>
      ${exps.length ? `<span class="extras">Puedes sumar una Experiencia gastando 1 de Esperanza: ${exps.map((x) => `${escapar(x.nombre)} (${escapar(signo(x.bonus))})`).join(" · ")}.</span>` : ""}
      <button type="button" class="mj-principal" data-accion="anunciar">ANUNCIAR A LA MESA</button>
    </div>`;
  }

  raiz().innerHTML = `
    ${cabeza("ACCIONES")}
    <div class="mj-migas">${migas.join("")}</div>
    ${titulo ? `<div class="mj-etq mj-suave">${escapar(titulo)}</div>` : ""}
    ${acc.paso === "resumen" ? cuerpo : `<div class="mj-cartas">${cuerpo}</div>`}
    <div class="mj-botonera">
      ${acc.paso !== "menu" ? '<button type="button" class="mj-boton-fino" data-accion="atras">← Atrás</button>' : ""}
      <button type="button" class="mj-boton-fino" data-cerrar>Cancelar</button>
    </div>`;
}

function irPaso(paso, cambios = {}) {
  acc = { ...acc, ...cambios, paso };
  pintarAcciones();
}

function accionAtras() {
  const atras = { arma: "menu", golpe: "arma", objetivo: acc.golpeElegido ? "golpe" : "arma", resumen: "objetivo" }[acc.paso] || "menu";
  irPaso(atras);
}

async function anunciar() {
  const ctx = contexto();
  const p = ctx.personaje;
  const arma = (p.armas || [])[acc.arma];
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

/* ---------- Mis cartas ---------- */

function listaCartas(ctx) {
  const p = ctx.personaje;
  const cartas = cartasDeFicha(ctx).map((c) => {
    const coste = costeDe(c);
    return {
      clave: `c:${c.id}`, tipo: TIPOS[c.tipo] || c.tipo, color: COLOR[c.tipo] || COLOR.dominio, titulo: c.nombre,
      sub: [coste ? `◆ ${coste.texto}` : "", c.tipo === "dominio" ? `${c.dominio || ""} · nivel ${c.nivel ?? "?"}` : ""].filter(Boolean).join(" · "),
      html: htmlEntrada(c)
    };
  });
  const rasgos = rasgosHeredados(p, ctx.bib).map((r, i) => ({
    clave: `r:${i}`, tipo: "Rasgo", color: COLOR.rasgo, titulo: r.nombre, sub: r.origen,
    html: `<h3>${escapar(r.nombre)}</h3><div class="meta">${escapar(r.origen)}</div>${formatearTexto(r.texto || "")}`
  }));
  return [...cartas, ...rasgos];
}

function pintarCartas() {
  const ctx = contexto();
  if (!ctx.personaje) return cerrarCapa();
  const lista = listaCartas(ctx);
  raiz().innerHTML = `
    ${cabeza(`LAS CARTAS DE ${(ctx.personaje.nombre || "").toUpperCase()}`)}
    <div class="mj-cartas">${lista.length
      ? lista.map((c) => htmlCarta({ accion: "leer", datos: { clave: c.clave }, tipo: c.tipo, color: c.color, titulo: c.titulo, sub: c.sub, texto: "", pie: "Toca para leerla", corta: true })).join("")
      : '<p class="mj-vacio">Todavía no tienes cartas en la ficha.</p>'}</div>`;
}

function leerCarta(clave) {
  const ctx = contexto();
  const c = listaCartas(ctx).find((x) => x.clave === clave);
  if (!c) return;
  cerrarDialogo();
  const fondo = document.createElement("div");
  fondo.className = "mj-dialogo-fondo";
  fondo.innerHTML = `<div class="mj-carta-grande" style="--color:${c.color}" role="dialog" aria-modal="true">
    <span class="tipo">${escapar(c.tipo)}</span>
    ${c.html}
    ${esCartaTarot(c.titulo) ? htmlGuiaTarot() + '<div data-tarot-zona style="margin-top:10px"></div>' : ""}
    <div class="mj-fila dos" style="margin-top:8px">
      <button type="button" class="mj-boton-fino si" data-accion="usar-carta" data-titulo="${escapar(c.titulo)}" style="min-height:46px">Usarla (avisar a la mesa)</button>
      <button type="button" class="mj-boton-fino" data-cerrar-dialogo style="min-height:46px">Volver a las cartas</button>
    </div>
  </div>`;
  raiz().append(fondo);
  const zonaTarot = fondo.querySelector("[data-tarot-zona]");
  if (zonaTarot) {
    const p = ctx.personaje;
    montarTarot(zonaTarot, { alEchar: ({ cartas }) => addDoc(collection(db, "tiradas"), {
      tipo: "anuncio", autorUid: ctx.uid, autor: p?.nombre || ctx.usuario || "",
      titulo: `se echa las cartas: ${cartas.map((x) => nombreArcano(x.suma)).join(" · ")}`,
      total: "", oculta: false, cuando: serverTimestamp()
    }) });
  }
  fondo.querySelector("button")?.focus();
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
    ${cabeza("MAPA")}
    <div class="mj-mapa">
      <div class="mj-mapa-lienzo" id="mj-mapa-lienzo"><p class="mj-vacio" style="margin:40px auto">Cargando el mapa…</p></div>
      <div class="mj-mapa-lado">
        <span class="mj-etq" style="color:var(--j-acento);font-size:11px">UBICACIÓN DEL GRUPO</span>
        <strong id="mj-mapa-lugar">—</strong>
        <span id="mj-mapa-zona" class="mj-suave"></span>
        <span id="mj-mapa-camino" class="mj-suave" style="color:var(--j-acento)" aria-live="polite"></span>
        <button type="button" class="mj-boton-fino" data-accion="centrar-grupo">Centrar en el grupo</button>
        <div class="nota">Solo el DJ coloca y mueve al grupo en el mapa. Tú puedes moverte por él y acercarte con la rueda del ratón.</div>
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
    if (!s.exists()) { if (aviso) aviso.textContent = "Tu DJ todavía no ha publicado el mapa: se publica la próxima vez que abra su mapa."; }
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
  if (!g) { lugar.textContent = "Sin marcar"; zona.textContent = "Tu DJ todavía no ha marcado dónde estáis."; return; }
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

/* ---------- Inventario y notas ---------- */

let guardado = null; // { campos, temporizador, cambiado }

function prepararGuardado(campos) {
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

function pintarInventario() {
  const ctx = contexto();
  const p = ctx.personaje;
  if (!p) return cerrarCapa();
  const armas = (p.armas || []).map((a) => `<div class="mj-equipo"><b>${escapar(a.nombre)}</b><span>${escapar([a.rasgo, a.alcance, a.dano].filter(Boolean).join(" · "))}</span></div>`).join("");
  const armadura = p.armadura?.nombre
    ? `<div class="mj-equipo"><b>${escapar(p.armadura.nombre)}</b><span>Puntuación ${escapar(p.armadura.puntuacion ?? "—")} · umbrales ${escapar(p.armadura.umbralMayor ?? "—")}/${escapar(p.armadura.umbralGrave ?? "—")}</span></div>`
    : "";
  raiz().innerHTML = `
    ${cabeza(`INVENTARIO DE ${(p.nombre || "").toUpperCase()}`)}
    <div class="mj-hoja">
      <div class="mj-bloque" style="--color:var(--j-esperanza)">
        <label class="mj-etq" for="mj-oro">ORO</label>
        <input id="mj-oro" data-campo="oro" value="${escapar(p.oro || "")}" placeholder="Puñados, bolsas, cofres…" autocomplete="off">
      </div>
      <div class="mj-bloque">
        <span class="mj-etq">EQUIPADO</span>
        ${armas + armadura || '<span class="mj-suave">Nada equipado en la ficha.</span>'}
        <a class="mj-boton-fino" href="jugador.html" style="align-self:flex-start">Pedir un cambio de equipo</a>
      </div>
      <div class="mj-bloque" style="--color:var(--j-estres)">
        <label class="mj-etq" for="mj-inventario">OBJETOS</label>
        <textarea id="mj-inventario" data-campo="inventario" placeholder="Lo que llevas encima: un objeto por línea.">${escapar(p.inventario || "")}</textarea>
      </div>
      <span class="mj-estado-guardado" aria-live="polite">El oro y los objetos se guardan solos. Los cambios de equipo van por solicitud a tu DJ.</span>
    </div>`;
  prepararGuardado(["oro", "inventario"]);
}

function pintarNotas() {
  const ctx = contexto();
  const p = ctx.personaje;
  if (!p) return cerrarCapa();
  raiz().innerHTML = `
    ${cabeza("MIS NOTAS")}
    <div class="mj-hoja mj-notas">
      <div class="mj-bloque" style="--color:var(--j-estres)">
        <label class="mj-etq" for="mj-notas">PISTAS, NOMBRES, SOSPECHAS…</label>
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
    ${cabeza("ESCENA")}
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
    ${cabeza("CUENTA ATRÁS")}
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
  if (a === "atacar") irPaso("arma");
  else if (a === "ir-cartas") abrirCapa("cartas");
  else if (a === "ir-inventario") abrirCapa("inventario");
  else if (a === "arma") {
    const hayCartas = cartasDeFicha(ctx).some((c) => c.tipo === "dominio" || c.tipo === "personal");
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
  else if (a === "leer") leerCarta(b.dataset.clave);
  else if (a === "usar-carta") {
    const p = ctx.personaje;
    addDoc(collection(db, "tiradas"), { tipo: "anuncio", autorUid: ctx.uid, autor: p?.nombre || ctx.usuario || "", titulo: `usa ${b.dataset.titulo}`, total: "", oculta: false, cuando: serverTimestamp() })
      .then(cerrarCapa)
      .catch(() => { b.textContent = "No se ha podido avisar"; });
  }
  else if (a === "centrar-grupo") pintarUbicacion(true);
  else if (a === "quitar-cuenta") {
    updateDoc(doc(db, "mesa", "estado"), { cuentaAtras: null }).then(cerrarCapa).catch(() => {
      raiz().querySelector("[data-error]").textContent = "No se ha podido quitar.";
    });
  }
}

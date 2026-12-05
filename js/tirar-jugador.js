// Panel de tiradas del jugador en la mesa: tirada de acción (Dualidad), daño y tirada libre,
// con las habilidades de su ficha que están automatizadas (ver efectos.js).
// Aplica solo los efectos: costes de Esperanza y Estrés, +1 Esperanza con Esperanza,
// y en un crítico +1 Esperanza y −1 Estrés. El Miedo lo suma el panel del DJ.
import { db, escapar } from "./firebase.js";
import { CLAVES_RASGOS, registrar } from "./comun.js";
import {
  tirarDualidad, leerFormula, tirarFormula, formulaArma, textoFormula, publicarTirada, signo, azar
} from "./tiradas.js";
import {
  habilidadesAuto, valeConArma, agotada, textoCoste, sumarCostes, sePuedePagar, disponibles,
  FRECUENCIA_TEXTO, claveSesion, escamasLibres, normal
} from "./efectos.js";
import { VECINOS_D8, direccionDesplazamiento } from "./d8.js";
import { doc, updateDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const NOMBRES_RASGO = {
  agilidad: "Agilidad", fuerza: "Fuerza", destreza: "Destreza",
  instinto: "Instinto", presencia: "Presencia", conocimiento: "Conocimiento"
};
const RETRASO_EFECTOS = 2600; // que el resultado se vea en los dados antes de tocar las barras
const ESPERA_DESPLAZAMIENTO = 20000;

let obtener = () => ({});
let modo = "accion";
let estado = nuevoEstado();
let ultimoCritico = false;
let tirando = false;
let mensaje = "";
// Habilidades elegidas para la próxima tirada: clave -> índice de opción.
let elegidas = {};
let ventajaPor = null;            // clave de la habilidad que da la ventaja
let danoPendiente = [];           // bonos de daño que vienen de la tirada de acción (p. ej. +3)
let reservaElegida = "";          // carta que pasa a la reserva (Canalización)
let usoInmediato = null;          // { clave, opcion } esperando a elegir carta
let ultimaAccion = null;          // { id, arma, exito, usadas: Set }
let pararUltima = null;
let desplazamiento = null;        // { tiradaId, dados, total, indice, hasta, fase, intermedio }

const $ = (id) => document.getElementById(id);

function nuevoEstado() {
  return { objetivo: "", rasgo: null, arma: null, experiencias: new Set(), ventaja: 0, dificultad: "", armaDano: 0, extra: "", critico: false, libre: "" };
}

function armasCon(p) {
  return (p.armas || []).filter((a) => a && a.nombre);
}

function habs() {
  const { personaje: p, bib } = obtener();
  return habilidadesAuto(p, bib || {});
}

function opcionesDe(h) {
  const a = h.auto;
  return a.opciones?.length ? a.opciones : [{ etiqueta: a.etiqueta || "", tirada: a.tirada, dano: a.dano, coste: a.coste }];
}

function costeOpcion(h, o) {
  return o.coste || h.auto.coste || {};
}

// Modificadores aplicables ahora mismo (por momento y arma), sin los inmediatos.
function modificadores(momento, arma) {
  return habs().filter((h) => h.auto.tipo === "modificador" && (h.auto.momento || "accion") === momento && valeConArma(h, arma))
    .map((h) => ({ h, opciones: opcionesDe(h).map((o, i) => ({ o, i })).filter(({ o }) => !o.inmediato) }))
    .filter((x) => x.opciones.length);
}

function costeElegido(momento, arma) {
  const costes = [];
  for (const { h, opciones } of modificadores(momento, arma)) {
    const i = elegidas[h.clave];
    const sel = opciones.find((x) => x.i === i);
    if (sel) costes.push(costeOpcion(h, sel.o));
  }
  return sumarCostes(...costes);
}

function bonusElegido(momento, arma) {
  const r = { tirada: 0, dano: 0, diferido: [], partes: [], usadas: [] };
  for (const { h, opciones } of modificadores(momento, arma)) {
    const sel = opciones.find((x) => x.i === elegidas[h.clave]);
    if (!sel) continue;
    const o = sel.o;
    r.usadas.push({ h, o });
    if (o.tirada) { r.tirada += o.tirada; r.partes.push(`${h.nombre} ${signo(o.tirada)}`); }
    if (o.dano && momento === "accion") r.diferido.push({ nombre: h.nombre, dano: o.dano });
    else if (o.dano) { r.dano += o.dano; r.partes.push(`${h.nombre} ${signo(o.dano)}`); }
  }
  return r;
}

function necesitaReserva(usadas) {
  return usadas.some(({ h }) => h.auto.reservaCarta);
}

function cartasParaReserva(p) {
  const { bib } = obtener();
  return (p.cartas || []).filter((id) => !(p.reserva || []).includes(id) && bib?.[id]?.tipo !== "personal")
    .map((id) => ({ id, nombre: bib?.[id]?.nombre || id }));
}

function htmlReserva(p) {
  return `<div class="tirar-bloque tirar-reserva">
    <span class="tirar-etq">¿Qué carta de dominio pasa a la reserva?</span>
    <div class="chips">${cartasParaReserva(p).map((c) => `<button type="button" data-reserva="${escapar(c.id)}" aria-pressed="${reservaElegida === c.id}">${escapar(c.nombre)}</button>`).join("")}</div>
  </div>`;
}

// Chips de habilidades para la tirada que se va a hacer.
function htmlHabilidades(p, momento, arma, costeBase = {}) {
  const lista = modificadores(momento, arma);
  if (!lista.length) return "";
  const yaElegido = sumarCostes(costeBase, costeElegido(momento, arma));
  const chips = lista.flatMap(({ h, opciones }) => opciones.map(({ o, i }) => {
    const marcada = elegidas[h.clave] === i;
    const coste = costeOpcion(h, o);
    const libre = marcada || sePuedePagar(p, sumarCostes(yaElegido, coste));
    const gastada = agotada(p, h);
    const detalle = [textoCoste(coste), FRECUENCIA_TEXTO[h.auto.frecuencia]].filter(Boolean).join(" · ");
    const efecto = o.etiqueta || [o.tirada ? `${signo(o.tirada)} a la tirada` : "", o.dano ? `${signo(o.dano)} al daño` : ""].filter(Boolean).join(", ");
    return `<button type="button" data-hab="${escapar(h.clave)}" data-op="${i}" aria-pressed="${marcada}" ${(!libre || gastada) && !marcada ? "disabled" : ""} title="${escapar(h.texto || "")}">
      ${escapar(h.nombre)}: ${escapar(efecto)}${detalle ? ` <span class="suave">(${escapar(detalle)})</span>` : ""}${gastada ? " · ya usada" : ""}</button>`;
  })).join("");
  const r = bonusElegido(momento, arma);
  return `<div class="tirar-bloque">
    <span class="tirar-etq">Habilidades</span>
    <div class="chips">${chips}</div>
  </div>${necesitaReserva(r.usadas) ? htmlReserva(p) : ""}`;
}

function htmlVentajas() {
  const lista = habs().filter((h) => h.auto.tipo === "ventaja");
  if (!lista.length) return "";
  return `<div class="tirar-bloque">
    <span class="tirar-etq">Tienes ventaja si…</span>
    <div class="chips">${lista.map((h) => `<button type="button" data-ventaja-por="${escapar(h.clave)}" aria-pressed="${ventajaPor === h.clave}" title="${escapar(h.texto || "")}">${escapar(h.nombre)}: ${escapar(h.auto.cuando || "")}</button>`).join("")}</div>
  </div>`;
}

// Adversarios en escena a los que se puede apuntar.
function objetivos() {
  const lista = (obtener().escena || []).filter((a) => !a.derrotado);
  if (estado.objetivo && !lista.some((a) => a.id === estado.objetivo)) estado.objetivo = "";
  return lista;
}

function htmlObjetivos() {
  const lista = objetivos();
  if (!lista.length) return "";
  return `<div class="tirar-bloque">
    <span class="tirar-etq">Objetivo</span>
    <div class="chips">
      <button type="button" data-objetivo="" aria-pressed="${!estado.objetivo}">Ninguno</button>
      ${lista.map((a) => `<button type="button" data-objetivo="${escapar(a.id)}" aria-pressed="${estado.objetivo === a.id}">${escapar(a.etiqueta || a.nombre)}</button>`).join("")}
    </div>
  </div>`;
}

function objetivoElegido() {
  const a = objetivos().find((x) => x.id === estado.objetivo);
  return a ? { tipo: "adversario", id: a.id, nombre: a.etiqueta || a.nombre } : null;
}

function armaAccion(p) {
  return estado.arma !== null ? armasCon(p)[estado.arma] : null;
}

function htmlAccion(p) {
  const esperanza = p.recursos?.esperanza ?? 2;
  const exps = (p.experiencias || []).filter((e) => e.nombre);
  const coste = estado.experiencias.size;
  const arma = armaAccion(p);
  return `
    <div class="tirar-bloque">
      <span class="tirar-etq">Rasgo</span>
      <div class="chips">${CLAVES_RASGOS.map((k) => `<button type="button" data-rasgo="${k}" aria-pressed="${estado.rasgo === k}">${NOMBRES_RASGO[k]} ${signo(Number(p.rasgos?.[k]) || 0)}</button>`).join("")}</div>
    </div>
    ${armasCon(p).length ? `<div class="tirar-bloque">
      <span class="tirar-etq">O ataca con</span>
      <div class="chips">${armasCon(p).map((a, i) => {
        const k = normal(a.rasgo);
        return `<button type="button" data-arma="${i}" aria-pressed="${estado.arma === i}">${escapar(a.nombre)}${CLAVES_RASGOS.includes(k) ? ` · ${NOMBRES_RASGO[k]} ${signo(Number(p.rasgos?.[k]) || 0)}` : ""}</button>`;
      }).join("")}</div>
    </div>` : ""}
    ${htmlObjetivos()}
    ${exps.length ? `<div class="tirar-bloque">
      <span class="tirar-etq">Experiencias <span class="suave">(cada una cuesta 1 de Esperanza; tienes ${esperanza})</span></span>
      <div class="chips">${exps.map((e, i) => {
        const marcada = estado.experiencias.has(i);
        const sinEsperanza = !marcada && !sePuedePagar(p, sumarCostes({ esperanza: coste + 1 }, costeElegido("accion", arma)));
        return `<button type="button" data-exp="${i}" aria-pressed="${marcada}" ${sinEsperanza ? "disabled" : ""}>${escapar(e.nombre)} ${signo(Number(e.bonus) || 0)}</button>`;
      }).join("")}</div>
    </div>` : ""}
    ${htmlHabilidades(p, "accion", arma, { esperanza: coste })}
    ${htmlVentajas()}
    <div class="tirar-fila">
      <div class="chips" role="group" aria-label="Ventaja">
        <button type="button" data-ventaja="0" aria-pressed="${estado.ventaja === 0}">Normal</button>
        <button type="button" data-ventaja="1" aria-pressed="${estado.ventaja === 1}">Ventaja (+d6)</button>
        <button type="button" data-ventaja="-1" aria-pressed="${estado.ventaja === -1}">Desventaja (−d6)</button>
      </div>
      ${estado.objetivo ? '<span class="suave" style="font-size:12px">La Dificultad del objetivo la pone el DJ: verás si aciertas.</span>' : `<label class="tirar-dif">Dificultad <input data-campo="dificultad" type="number" min="1" inputmode="numeric" placeholder="Si te la dicen" value="${escapar(estado.dificultad)}"></label>`}
    </div>
    <button type="button" class="principal tirar-boton" data-tirar="accion" ${estado.rasgo ? "" : "disabled"}>${estado.rasgo ? `Tirar ${NOMBRES_RASGO[estado.rasgo]}` : "Elige un rasgo"}</button>`;
}

function armaDano(p) {
  const armas = armasCon(p);
  return armas[estado.armaDano] || armas[0];
}

function htmlDano(p) {
  const armas = armasCon(p);
  if (!armas.length) return '<p class="suave" style="margin:0">Tu ficha no tiene armas. Usa la tirada libre.</p>';
  const arma = armaDano(p);
  const formula = formulaArma(arma.dano, p.competencia);
  return `
    <div class="tirar-bloque">
      <span class="tirar-etq">Arma</span>
      <div class="chips">${armas.map((a, i) => `<button type="button" data-arma-dano="${i}" aria-pressed="${(armas[estado.armaDano] ? estado.armaDano : 0) === i}">${escapar(a.nombre)} · ${escapar(a.dano || "")}</button>`).join("")}</div>
    </div>
    ${htmlObjetivos()}
    <p class="suave" style="margin:0;font-size:13px">${formula ? `Con Competencia ${Number(p.competencia) || 1}: <strong>${escapar(textoFormula(formula))}</strong>` : "No entiendo el daño de esta arma. Usa la tirada libre."}</p>
    ${danoPendiente.length ? `<div class="tirar-bloque"><span class="tirar-etq">De tu tirada de acción</span><div class="chips">${danoPendiente.map((d, i) => `<button type="button" data-quitar-pendiente="${i}" aria-pressed="true" title="Quitar">${escapar(d.nombre)} ${signo(d.dano)} al daño ×</button>`).join("")}</div></div>` : ""}
    ${htmlHabilidades(p, "dano", arma)}
    <div class="tirar-fila">
      <label class="tirar-dif">Extra <input data-campo="extra" type="number" inputmode="numeric" placeholder="Otro bonificador" value="${escapar(estado.extra)}"></label>
      <label class="casilla"><input type="checkbox" data-campo="critico" ${estado.critico ? "checked" : ""}> Crítico (suma el máximo de los dados)</label>
    </div>
    <button type="button" class="principal tirar-boton" data-tirar="dano" ${formula ? "" : "disabled"}>Tirar daño</button>`;
}

function htmlLibre() {
  const f = leerFormula(estado.libre);
  return `
    <label>Fórmula <input data-campo="libre" placeholder="Ej.: 2d6+1" value="${escapar(estado.libre)}" autocomplete="off"></label>
    <p class="suave" style="margin:0;font-size:13px">${estado.libre ? (f ? `Vas a tirar ${escapar(textoFormula(f))}` : "No la entiendo. Prueba con algo como 1d8+2.") : "Dados de 4, 6, 8, 10, 12 y 20 caras."}</p>
    <button type="button" class="principal tirar-boton" data-tirar="libre" ${f ? "" : "disabled"}>Tirar</button>`;
}

/* ---------- Avisos de habilidades que no dependen de la pestaña ---------- */

function htmlDesplazamiento() {
  const d = desplazamiento;
  if (!d || Date.now() > d.hasta) return "";
  const quedan = Math.max(0, Math.ceil((d.hasta - Date.now()) / 1000));
  if (d.fase === "elegir") {
    return `<div class="tirar-accion-rapida">
      <strong>Desplazamiento:</strong> el d8 ha caído hacia abajo y ahora muestra <strong>${d.intermedio}</strong>. Elige hacia dónde vuelve a volcarse:
      <div class="chips">
        <button type="button" data-volcar-lado="izquierda">Izquierda → ${VECINOS_D8[d.intermedio].izquierda}</button>
        <button type="button" data-volcar-lado="derecha">Derecha → ${VECINOS_D8[d.intermedio].derecha}</button>
      </div></div>`;
  }
  return `<div class="tirar-accion-rapida">
    <strong>Desplazamiento</strong> (2 de Esperanza): tu d8 de daño ha sacado <strong>${d.dados[d.indice].valor}</strong>. ¿Lo vuelcas a una cara vecina?
    <div class="chips">
      <button type="button" class="principal" data-volcar="si">Volcar el d8</button>
      <button type="button" data-volcar="no">Dejarlo así</button>
      <span class="suave mono">${quedan} s</span>
    </div></div>`;
}

function htmlTrasImpacto(p) {
  const u = ultimaAccion;
  if (!u || u.exito === false || Date.now() - u.cuando > 90000) return "";
  const lista = habs().filter((h) => h.auto.tipo === "tras-impacto" && valeConArma(h, u.arma) && !u.usadas.has(h.clave));
  if (!lista.length) return "";
  return lista.map((h) => {
    const coste = h.auto.coste || {};
    const puede = sePuedePagar(p, coste) && !agotada(p, h);
    return `<div class="tirar-accion-rapida">
      ${u.exito === true ? "Has acertado." : "Si has acertado:"} <strong>${escapar(h.nombre)}</strong>${textoCoste(coste) ? ` (${escapar(textoCoste(coste))})` : ""}: ${escapar(h.auto.anuncio || "")}
      <div class="chips"><button type="button" data-tras="${escapar(h.clave)}" ${puede ? "" : "disabled"}>Usar ${escapar(h.nombre)}</button></div>
    </div>`;
  }).join("");
}

function htmlInmediatos(p) {
  const lista = habs().filter((h) => h.auto.tipo === "modificador")
    .flatMap((h) => opcionesDe(h).map((o, i) => ({ h, o, i })).filter(({ o }) => o.inmediato));
  if (!lista.length) return "";
  const botones = lista.map(({ h, o, i }) => {
    const gastada = agotada(p, h);
    const puede = sePuedePagar(p, costeOpcion(h, o)) && !gastada;
    return `<button type="button" data-inmediato="${escapar(h.clave)}" data-op="${i}" ${puede ? "" : "disabled"} title="${escapar(h.texto || "")}">${escapar(h.nombre)}: ${escapar(o.etiqueta)}${FRECUENCIA_TEXTO[h.auto.frecuencia] ? ` <span class="suave">(${escapar(FRECUENCIA_TEXTO[h.auto.frecuencia])})</span>` : ""}${gastada ? " · ya usada" : ""}</button>`;
  }).join("");
  return `<div class="tirar-bloque"><span class="tirar-etq">Usar sin tirar</span><div class="chips">${botones}</div></div>
    ${usoInmediato ? htmlReserva(p) + '<div class="chips"><button type="button" class="principal" data-confirmar-inmediato>Confirmar</button><button type="button" data-cancelar-inmediato>Cancelar</button></div>' : ""}`;
}

function htmlEscamas(p) {
  const h = habs().find((x) => x.auto.tipo === "escamas");
  if (!h) return "";
  const { mesa } = obtener();
  const sesion = claveSesion(mesa);
  if (!sesion) return "";
  const e = p.escamas;
  if (!e || e.sesion !== sesion) {
    return `<div class="tirar-accion-rapida"><strong>${escapar(h.nombre)}:</strong> empieza la sesión. Tira tus ${escapar(h.auto.tirar || "2d4")} a la vista de todos.
      <div class="chips"><button type="button" class="principal" data-escamas>Tirar ${escapar(h.auto.tirar || "2d4")}</button></div></div>`;
  }
  const libres = escamasLibres(p, mesa);
  return `<p class="suave tirar-escamas">${escapar(h.nombre)}: ${e.valores.map((v, i) => (e.usados?.[i] ? `<s>${v}</s>` : `<strong>${v}</strong>`)).join(" · ")}${libres.length ? " · se usan al recibir daño" : " · gastadas"}</p>`;
}

export function pintarPanelTiradas() {
  const zona = $("jm-tirar");
  if (!zona) return;
  const { personaje: p } = obtener();
  if (!p) { zona.innerHTML = ""; return; }
  const contenido = modo === "accion" ? htmlAccion(p) : modo === "dano" ? htmlDano(p) : htmlLibre();
  const activo = document.activeElement;
  const escribiendo = zona.contains(activo) && activo.matches("input");
  const campo = escribiendo ? activo.dataset.campo : null;
  zona.innerHTML = `
    ${htmlDesplazamiento()}
    ${htmlTrasImpacto(p)}
    ${htmlEscamas(p)}
    <div class="pestanas subpestanas" role="tablist" aria-label="Tipo de tirada">
      <button role="tab" data-modo="accion" aria-selected="${modo === "accion"}">Tirada de acción</button>
      <button role="tab" data-modo="dano" aria-selected="${modo === "dano"}">Daño</button>
      <button role="tab" data-modo="libre" aria-selected="${modo === "libre"}">Libre</button>
    </div>
    <div class="tirar-contenido">${contenido}</div>
    ${htmlInmediatos(p)}
    ${mensaje ? `<p class="aviso" role="status" style="margin:0">${escapar(mensaje)}</p>` : ""}`;
  if (campo) {
    const nuevo = zona.querySelector(`[data-campo="${campo}"]`);
    if (nuevo) { nuevo.focus(); if (nuevo.setSelectionRange && nuevo.type === "text") nuevo.setSelectionRange(nuevo.value.length, nuevo.value.length); }
  }
}

/* ---------- Escritura en la ficha ---------- */

async function aplicarEfectos(cambios, texto, extra = {}) {
  const { personajeId, personaje: p, uid } = obtener();
  if (!personajeId || !p) return;
  const datos = { ...extra };
  for (const [clave, delta] of Object.entries(cambios)) {
    if (!delta) continue;
    const max = clave === "esperanza" ? 6 : Number(p.valores?.[`${clave}Max`]) || 0;
    const actual = clave === "esperanza" ? (p.recursos?.esperanza ?? 2) : Number(p.recursos?.[clave]) || 0;
    const nuevo = Math.max(0, Math.min(max, actual + delta));
    if (nuevo !== actual) datos[`recursos.${clave}`] = nuevo;
  }
  if (!Object.keys(datos).length) return;
  try {
    await updateDoc(doc(db, "personajes", personajeId), datos);
    if (texto) registrar({ personajeId, personajeNombre: p.nombre, jugadorUid: uid, autor: p.nombre, texto });
  } catch (e) {
    console.warn("No se han podido aplicar los efectos", e);
  }
}

// Paga el coste de las habilidades usadas, cuenta sus usos y manda cartas a la reserva.
async function pagarHabilidades(usadas, costeExtra = {}, motivo = "") {
  const { personaje: p } = obtener();
  const coste = sumarCostes(costeExtra, ...usadas.map(({ h, o }) => costeOpcion(h, o)));
  const extra = {};
  const conLimite = usadas.filter(({ h }) => (h.auto.frecuencia || "libre") !== "libre");
  if (conLimite.length) {
    const usos = { ...(p.usos || {}) };
    conLimite.forEach(({ h }) => { usos[h.clave] = (Number(usos[h.clave]) || 0) + 1; });
    extra.usos = usos;
  }
  if (necesitaReserva(usadas) && reservaElegida) extra.reserva = [...(p.reserva || []), reservaElegida];
  const nombres = usadas.map(({ h }) => h.nombre).join(", ");
  const texto = [motivo, nombres && `usa ${nombres}`, textoCoste(coste) && `paga ${textoCoste(coste)}`].filter(Boolean).join(": ");
  await aplicarEfectos({ esperanza: -coste.esperanza, estres: coste.estres }, (coste.esperanza || coste.estres || extra.reserva) ? texto : "", extra);
}

/* ---------- Tiradas ---------- */

async function tirarAccion() {
  const { personaje: p, personajeId, uid } = obtener();
  const k = estado.rasgo;
  const valorRasgo = Number(p.rasgos?.[k]) || 0;
  const exps = (p.experiencias || []).filter((e) => e.nombre);
  const usadasExp = [...estado.experiencias].map((i) => exps[i]).filter(Boolean);
  const arma = armaAccion(p);
  const hab = bonusElegido("accion", arma);
  const coste = sumarCostes({ esperanza: usadasExp.length }, costeElegido("accion", arma));
  if (!sePuedePagar(p, coste)) { mensaje = "No te llega la Esperanza o el Estrés para todo lo que has elegido."; return; }
  if (necesitaReserva(hab.usadas) && !reservaElegida) { mensaje = "Elige qué carta pasa a la reserva."; return; }
  const bonusExp = usadasExp.reduce((s, e) => s + (Number(e.bonus) || 0), 0);
  const modificador = valorRasgo + bonusExp + hab.tirada;
  const r = tirarDualidad({ modificador, ventaja: estado.ventaja });
  const objetivo = objetivoElegido();
  const dificultad = objetivo ? null : Number(estado.dificultad) || null;
  const exito = dificultad ? (r.resultado === "critico" || r.total >= dificultad) : null;
  const [dE, dM, dV] = r.dados;
  const partes = [`Esperanza ${dE.valor}`, `Miedo ${dM.valor}`];
  if (dV) partes.push(`${dV.rol === "ventaja" ? "ventaja +" : "desventaja −"}${dV.valor}`);
  partes.push(`${NOMBRES_RASGO[k]} ${signo(valorRasgo)}`);
  usadasExp.forEach((e) => partes.push(`${e.nombre} ${signo(Number(e.bonus) || 0)}`));
  partes.push(...hab.partes);
  const razonVentaja = ventajaPor && estado.ventaja === 1 ? habs().find((h) => h.clave === ventajaPor)?.nombre : null;
  const efectos = r.resultado === "critico" ? "Éxito automático · +1 Esperanza · −1 Estrés"
    : r.resultado === "esperanza" ? "+1 Esperanza" : "El DJ gana 1 Miedo";
  const id = await publicarTirada({
    tipo: "accion", autorUid: uid, autor: p.nombre, personajeId,
    titulo: `${arma ? `${NOMBRES_RASGO[k]} · ${arma.nombre}` : NOMBRES_RASGO[k]}${objetivo ? ` contra ${objetivo.nombre}` : ""}`,
    objetivo,
    detalle: `${partes.join(" + ")} = ${r.total}${dificultad ? ` (Dificultad ${dificultad})` : ""}${razonVentaja ? ` · ventaja por ${razonVentaja}` : ""}${coste.esperanza || coste.estres ? ` · paga ${textoCoste(coste)}` : ""}`,
    dados: r.dados, modificador, total: r.total, resultado: r.resultado, dificultad, exito, efectos
  });
  ultimoCritico = r.resultado === "critico";
  estado.critico = ultimoCritico;
  await pagarHabilidades(hab.usadas, { esperanza: usadasExp.length }, usadasExp.length ? `Gasta Esperanza en ${usadasExp.map((e) => e.nombre).join(", ")}` : "");
  danoPendiente = hab.diferido;
  estado.experiencias = new Set();
  elegidas = {}; reservaElegida = ""; ventajaPor = null; estado.ventaja = 0;
  seguirAccion(id, arma, exito);
  // Después de atacar con un arma, el daño queda preparado con la misma arma y objetivo.
  if (arma) {
    modo = "dano";
    estado.armaDano = estado.arma;
    mensaje = objetivo ? "Si aciertas, tira el daño: se aplicará solo al objetivo." : "Si aciertas, tira el daño.";
  }
  setTimeout(() => {
    if (r.resultado === "critico") aplicarEfectos({ esperanza: 1, estres: -1 }, `¡Crítico! en ${NOMBRES_RASGO[k]} (${r.total}): +1 Esperanza y −1 Estrés`);
    else if (r.resultado === "esperanza") aplicarEfectos({ esperanza: 1 }, `Tira ${NOMBRES_RASGO[k]} con Esperanza (${r.total}): +1 Esperanza`);
  }, RETRASO_EFECTOS);
}

// Sigue la última tirada de acción para saber si acertó (lo resuelve el panel del DJ).
function seguirAccion(id, arma, exito) {
  if (pararUltima) pararUltima();
  ultimaAccion = { id, arma, exito, cuando: Date.now(), usadas: new Set() };
  pararUltima = onSnapshot(doc(db, "tiradas", id), (d) => {
    if (!ultimaAccion || ultimaAccion.id !== id) return;
    const t = d.data();
    if (t && t.exito !== undefined && t.exito !== null) { ultimaAccion.exito = t.exito; pintarPanelTiradas(); }
  }, () => {});
}

async function tirarDano() {
  const { personaje: p, personajeId, uid } = obtener();
  const arma = armaDano(p);
  const formula = formulaArma(arma.dano, p.competencia);
  if (!formula) return;
  const hab = bonusElegido("dano", arma);
  const coste = costeElegido("dano", arma);
  if (!sePuedePagar(p, coste)) { mensaje = "No te llega la Esperanza o el Estrés para todo lo que has elegido."; return; }
  if (necesitaReserva(hab.usadas) && !reservaElegida) { mensaje = "Elige qué carta pasa a la reserva."; return; }
  const extra = Number(estado.extra) || 0;
  const pendiente = danoPendiente.reduce((s, d) => s + d.dano, 0);
  const f = { grupos: formula.grupos, fijo: formula.fijo + extra + hab.dano + pendiente };
  const r = tirarFormula(f, { critico: estado.critico });
  const tipoDano = /mag/i.test(arma.dano || "") ? "mágico" : "físico";
  const objetivo = objetivoElegido();
  // ¿Puede usar Desplazamiento con este golpe? (necesita un d8 y 2 de Esperanza después de pagar lo demás)
  const desp = habs().find((h) => h.auto.tipo === "volcar-d8" && valeConArma(h, arma));
  const indiceD8 = r.dados.findIndex((d) => d.caras === 8);
  const puedeDesplazar = desp && indiceD8 >= 0 && sePuedePagar(p, sumarCostes(coste, desp.auto.coste || { esperanza: 2 }));
  const bonos = [...hab.partes, ...danoPendiente.map((d) => `${d.nombre} ${signo(d.dano)}`), extra ? `extra ${signo(extra)}` : ""].filter(Boolean);
  const detalle = `${r.dados.map((d) => d.valor).join(" + ")}${formula.fijo ? ` ${signo(formula.fijo)}` : ""}${bonos.length ? ` + ${bonos.join(" + ")}` : ""}${r.extraCritico ? ` + ${r.extraCritico} (crítico)` : ""} = ${r.total} de daño ${tipoDano}`;
  const id = await publicarTirada({
    tipo: "dano", autorUid: uid, autor: p.nombre, personajeId,
    titulo: `Daño · ${arma.nombre}${objetivo ? ` a ${objetivo.nombre}` : ""}`,
    objetivo, esperaAutor: !!puedeDesplazar,
    detalle, dados: r.dados, total: r.total, resultado: null,
    efectos: [estado.critico ? "Daño crítico" : "", ...hab.usadas.map(({ h }) => h.nombre)].filter(Boolean).join(" · ")
  });
  await pagarHabilidades(hab.usadas, {}, `Daño con ${arma.nombre}`);
  if (puedeDesplazar) {
    desplazamiento = { tiradaId: id, dados: r.dados, total: r.total, detalle, indice: indiceD8, hasta: Date.now() + ESPERA_DESPLAZAMIENTO, fase: "pregunta", coste: desp.auto.coste || { esperanza: 2 }, nombre: desp.nombre };
  }
  estado.critico = false;
  ultimoCritico = false;
  danoPendiente = [];
  elegidas = {}; reservaElegida = "";
}

async function tirarLibre() {
  const { personaje: p, personajeId, uid } = obtener();
  const f = leerFormula(estado.libre);
  if (!f) return;
  const r = tirarFormula(f, { rol: "dano" });
  await publicarTirada({
    tipo: "libre", autorUid: uid, autor: p.nombre, personajeId,
    titulo: textoFormula(f),
    detalle: `${r.dados.map((d) => d.valor).join(" + ")}${f.fijo ? ` ${f.fijo > 0 ? "+" : "−"} ${Math.abs(f.fijo)}` : ""} = ${r.total}`,
    dados: r.dados, total: r.total, resultado: null
  });
}

/* ---------- Habilidades fuera de las tiradas ---------- */

async function volcar(lado) {
  const d = desplazamiento;
  const { personaje: p, personajeId, uid } = obtener();
  const antes = d.dados[d.indice].valor;
  let tiradaDir = d.tiradaDir;
  let final;
  if (!lado) {
    tiradaDir = azar(8);
    const dir = direccionDesplazamiento(tiradaDir);
    const intermedio = VECINOS_D8[antes][dir.direccion];
    if (dir.eliges) { desplazamiento = { ...d, fase: "elegir", intermedio, tiradaDir, hasta: Date.now() + ESPERA_DESPLAZAMIENTO }; return; }
    final = intermedio;
    d.camino = `${dir.direccion}`;
  } else {
    final = VECINOS_D8[d.intermedio][lado];
    d.camino = `abajo y ${lado}`;
  }
  const dados = d.dados.map((x, i) => (i === d.indice ? { ...x, valor: final } : x));
  const total = d.total - antes + final;
  desplazamiento = null;
  await updateDoc(doc(db, "tiradas", d.tiradaId), {
    dados, total, confirmado: true,
    detalle: `${d.detalle} · Desplazamiento: el d8 pasa de ${antes} a ${final} → ${total}`,
    efectos: `Desplazamiento: ${antes} → ${final}`
  });
  await publicarTirada({
    tipo: "habilidad", autorUid: uid, autor: p.nombre, personajeId,
    titulo: d.nombre,
    detalle: `Dirección (d8): ${tiradaDir} → ${d.camino}. El d8 de daño pasa de ${antes} a ${final}. Daño: ${d.total} → ${total}.`,
    dados: [{ caras: 8, valor: tiradaDir, rol: "dj" }, { caras: 8, valor: final, rol: "dano" }],
    total, resultado: null, efectos: `${d.nombre}: ${antes} → ${final}`
  });
  await aplicarEfectos({ esperanza: -(d.coste.esperanza || 0), estres: d.coste.estres || 0 }, `${d.nombre}: el d8 de daño pasa de ${antes} a ${final} (paga ${textoCoste(d.coste)})`);
}

async function noVolcar() {
  const d = desplazamiento;
  desplazamiento = null;
  await updateDoc(doc(db, "tiradas", d.tiradaId), { confirmado: true }).catch(() => {});
}

async function usarTrasImpacto(clave) {
  const { personaje: p, personajeId, uid } = obtener();
  const h = habs().find((x) => x.clave === clave);
  if (!h || !ultimaAccion) return;
  ultimaAccion.usadas.add(clave);
  await pagarHabilidades([{ h, o: { coste: h.auto.coste } }], {}, "Tras acertar");
  await publicarTirada({
    tipo: "habilidad", autorUid: uid, autor: p.nombre, personajeId,
    titulo: h.nombre, detalle: h.auto.anuncio || "", dados: [], total: "", resultado: null,
    efectos: `${h.nombre}: ${h.auto.anuncio || ""}`
  });
}

async function usarInmediato() {
  const { personaje: p, personajeId, uid } = obtener();
  const h = habs().find((x) => x.clave === usoInmediato.clave);
  const o = opcionesDe(h)[usoInmediato.opcion];
  if (h.auto.reservaCarta && !reservaElegida) { mensaje = "Elige qué carta pasa a la reserva."; return; }
  const carta = reservaElegida ? (obtener().bib?.[reservaElegida]?.nombre || reservaElegida) : "";
  await pagarHabilidades([{ h, o }], {}, "");
  const gana = o.inmediato || {};
  await aplicarEfectos({ esperanza: gana.esperanza || 0, estres: -(gana.estresRecupera || 0) }, `${h.nombre}: ${o.etiqueta}${carta ? ` (pasa ${carta} a la reserva)` : ""}`);
  await publicarTirada({
    tipo: "habilidad", autorUid: uid, autor: p.nombre, personajeId,
    titulo: h.nombre, detalle: `${o.etiqueta}${carta ? ` · ${carta} pasa a la reserva` : ""}`, dados: [], total: "", resultado: null,
    efectos: `${h.nombre}: ${o.etiqueta}`
  });
  usoInmediato = null; reservaElegida = "";
}

async function tirarEscamas() {
  const { personaje: p, personajeId, uid, mesa } = obtener();
  const h = habs().find((x) => x.auto.tipo === "escamas");
  const f = leerFormula(h.auto.tirar || "2d4");
  const r = tirarFormula(f, { rol: "dano" });
  await publicarTirada({
    tipo: "libre", autorUid: uid, autor: p.nombre, personajeId,
    titulo: `${h.nombre} (${textoFormula(f)})`,
    detalle: `${r.dados.map((d) => d.valor).join(" y ")}: cada valor se puede restar una vez del daño que reciba esta sesión.`,
    dados: r.dados, total: r.total, resultado: null, efectos: `${h.nombre}: ${r.dados.map((d) => d.valor).join(" · ")}`
  });
  await aplicarEfectos({}, `${h.nombre}: tira ${textoFormula(f)} y saca ${r.dados.map((d) => d.valor).join(" y ")}`,
    { escamas: { sesion: claveSesion(mesa), valores: r.dados.map((d) => d.valor), usados: r.dados.map(() => false) } });
}

export function iniciarTiradasJugador(obtenerDatos) {
  obtener = obtenerDatos;
  const zona = $("jm-tirar");
  zona.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    mensaje = "";
    const { personaje: p } = obtener();
    const ejecutar = async (fn) => {
      if (tirando) return;
      tirando = true;
      b.disabled = true;
      try { await fn(); } catch (err) { console.warn(err); mensaje = "No se ha podido completar. Comprueba la conexión."; }
      tirando = false;
    };
    if (b.dataset.modo) modo = b.dataset.modo;
    else if (b.dataset.objetivo !== undefined) estado.objetivo = b.dataset.objetivo;
    else if (b.dataset.rasgo) { estado.rasgo = b.dataset.rasgo; estado.arma = null; }
    else if (b.dataset.arma !== undefined) {
      const a = armasCon(p)[Number(b.dataset.arma)];
      const k = normal(a?.rasgo);
      estado.arma = Number(b.dataset.arma);
      estado.armaDano = estado.arma;
      estado.rasgo = CLAVES_RASGOS.includes(k) ? k : estado.rasgo;
    }
    else if (b.dataset.exp !== undefined) {
      const i = Number(b.dataset.exp);
      if (estado.experiencias.has(i)) estado.experiencias.delete(i); else estado.experiencias.add(i);
    }
    else if (b.dataset.hab) {
      const i = Number(b.dataset.op);
      if (elegidas[b.dataset.hab] === i) delete elegidas[b.dataset.hab]; else elegidas[b.dataset.hab] = i;
    }
    else if (b.dataset.reserva) reservaElegida = reservaElegida === b.dataset.reserva ? "" : b.dataset.reserva;
    else if (b.dataset.ventajaPor) {
      if (ventajaPor === b.dataset.ventajaPor) { ventajaPor = null; estado.ventaja = 0; }
      else { ventajaPor = b.dataset.ventajaPor; estado.ventaja = 1; }
    }
    else if (b.dataset.quitarPendiente !== undefined) danoPendiente.splice(Number(b.dataset.quitarPendiente), 1);
    else if (b.dataset.ventaja !== undefined) { estado.ventaja = Number(b.dataset.ventaja); if (estado.ventaja !== 1) ventajaPor = null; }
    else if (b.dataset.armaDano !== undefined) estado.armaDano = Number(b.dataset.armaDano);
    else if (b.dataset.volcar === "si") await ejecutar(() => volcar());
    else if (b.dataset.volcar === "no") await ejecutar(noVolcar);
    else if (b.dataset.volcarLado) await ejecutar(() => volcar(b.dataset.volcarLado));
    else if (b.dataset.tras) await ejecutar(() => usarTrasImpacto(b.dataset.tras));
    else if (b.dataset.inmediato) {
      const h = habs().find((x) => x.clave === b.dataset.inmediato);
      usoInmediato = { clave: b.dataset.inmediato, opcion: Number(b.dataset.op) };
      reservaElegida = "";
      if (!h?.auto.reservaCarta) await ejecutar(usarInmediato);
    }
    else if (b.dataset.confirmarInmediato !== undefined) await ejecutar(usarInmediato);
    else if (b.dataset.cancelarInmediato !== undefined) { usoInmediato = null; reservaElegida = ""; }
    else if (b.dataset.escamas !== undefined) await ejecutar(tirarEscamas);
    else if (b.dataset.tirar) {
      await ejecutar(async () => {
        if (b.dataset.tirar === "accion") await tirarAccion();
        else if (b.dataset.tirar === "dano") await tirarDano();
        else await tirarLibre();
      });
    }
    pintarPanelTiradas();
  });
  zona.addEventListener("input", (e) => {
    const c = e.target.dataset.campo;
    if (!c) return;
    estado[c] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    if (c === "libre") pintarPanelTiradas();
  });
  zona.addEventListener("change", (e) => {
    if (e.target.dataset.campo === "critico") estado.critico = e.target.checked;
  });
  // La cuenta atrás de Desplazamiento.
  setInterval(() => {
    if (desplazamiento) {
      if (Date.now() > desplazamiento.hasta) desplazamiento = null;
      pintarPanelTiradas();
    }
  }, 1000);
  pintarPanelTiradas();
}

export function fueCritico() { return ultimoCritico; }

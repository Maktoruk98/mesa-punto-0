// Panel de tiradas del jugador en la mesa: tirada de acción (Dualidad), daño y tirada libre.
// Aplica solo los efectos: Esperanza por usar Experiencias, +1 Esperanza con Esperanza,
// y en un crítico +1 Esperanza y −1 Estrés. El Miedo lo suma el panel del DJ.
import { db, escapar } from "./firebase.js";
import { CLAVES_RASGOS, registrar } from "./comun.js";
import {
  tirarDualidad, leerFormula, tirarFormula, formulaArma, textoFormula, publicarTirada, signo
} from "./tiradas.js";
import { doc, updateDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const NOMBRES_RASGO = {
  agilidad: "Agilidad", fuerza: "Fuerza", destreza: "Destreza",
  instinto: "Instinto", presencia: "Presencia", conocimiento: "Conocimiento"
};
const RETRASO_EFECTOS = 2600; // que el resultado se vea en los dados antes de tocar las barras

const normal = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

let obtener = () => ({});
let modo = "accion";
let estado = { objetivo: "", rasgo: null, arma: null, experiencias: new Set(), ventaja: 0, dificultad: "", armaDano: 0, extra: "", critico: false, libre: "" };
let ultimoCritico = false;
let tirando = false;
let mensaje = "";

const $ = (id) => document.getElementById(id);

function armasCon(p) {
  return (p.armas || []).filter((a) => a && a.nombre);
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

function htmlAccion(p) {
  const esperanza = p.recursos?.esperanza ?? 2;
  const exps = (p.experiencias || []).filter((e) => e.nombre);
  const coste = estado.experiencias.size;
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
        const sinEsperanza = !marcada && coste >= esperanza;
        return `<button type="button" data-exp="${i}" aria-pressed="${marcada}" ${sinEsperanza ? "disabled" : ""}>${escapar(e.nombre)} ${signo(Number(e.bonus) || 0)}</button>`;
      }).join("")}</div>
    </div>` : ""}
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

function htmlDano(p) {
  const armas = armasCon(p);
  if (!armas.length) return '<p class="suave" style="margin:0">Tu ficha no tiene armas. Usa la tirada libre.</p>';
  const arma = armas[estado.armaDano] || armas[0];
  const formula = formulaArma(arma.dano, p.competencia);
  return `
    <div class="tirar-bloque">
      <span class="tirar-etq">Arma</span>
      <div class="chips">${armas.map((a, i) => `<button type="button" data-arma-dano="${i}" aria-pressed="${(armas[estado.armaDano] ? estado.armaDano : 0) === i}">${escapar(a.nombre)} · ${escapar(a.dano || "")}</button>`).join("")}</div>
    </div>
    ${htmlObjetivos()}
    <p class="suave" style="margin:0;font-size:13px">${formula ? `Con Competencia ${Number(p.competencia) || 1}: <strong>${escapar(textoFormula(formula))}</strong>` : "No entiendo el daño de esta arma. Usa la tirada libre."}</p>
    <div class="tirar-fila">
      <label class="tirar-dif">Extra <input data-campo="extra" type="number" inputmode="numeric" placeholder="+2 Doble golpe…" value="${escapar(estado.extra)}"></label>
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
    <div class="pestanas subpestanas" role="tablist" aria-label="Tipo de tirada">
      <button role="tab" data-modo="accion" aria-selected="${modo === "accion"}">Tirada de acción</button>
      <button role="tab" data-modo="dano" aria-selected="${modo === "dano"}">Daño</button>
      <button role="tab" data-modo="libre" aria-selected="${modo === "libre"}">Libre</button>
    </div>
    <div class="tirar-contenido">${contenido}</div>
    ${mensaje ? `<p class="aviso" role="status" style="margin:0">${escapar(mensaje)}</p>` : ""}`;
  if (campo) {
    const nuevo = zona.querySelector(`[data-campo="${campo}"]`);
    if (nuevo) { nuevo.focus(); if (nuevo.setSelectionRange && nuevo.type === "text") nuevo.setSelectionRange(nuevo.value.length, nuevo.value.length); }
  }
}

async function aplicarEfectos(cambios, texto) {
  const { personajeId, personaje: p, uid } = obtener();
  if (!personajeId || !p) return;
  const datos = {};
  for (const [clave, delta] of Object.entries(cambios)) {
    const max = clave === "esperanza" ? 6 : Number(p.valores?.[`${clave}Max`]) || 0;
    const actual = clave === "esperanza" ? (p.recursos?.esperanza ?? 2) : Number(p.recursos?.[clave]) || 0;
    const nuevo = Math.max(0, Math.min(max, actual + delta));
    if (nuevo !== actual) datos[`recursos.${clave}`] = nuevo;
  }
  if (!Object.keys(datos).length) return;
  try {
    await updateDoc(doc(db, "personajes", personajeId), datos);
    registrar({ personajeId, personajeNombre: p.nombre, jugadorUid: uid, autor: p.nombre, texto });
  } catch (e) {
    console.warn("No se han podido aplicar los efectos de la tirada", e);
  }
}

async function tirarAccion() {
  const { personaje: p, personajeId, uid } = obtener();
  const k = estado.rasgo;
  const valorRasgo = Number(p.rasgos?.[k]) || 0;
  const exps = (p.experiencias || []).filter((e) => e.nombre);
  const usadas = [...estado.experiencias].map((i) => exps[i]).filter(Boolean);
  const esperanza = p.recursos?.esperanza ?? 2;
  if (usadas.length > esperanza) { mensaje = "No tienes Esperanza suficiente para esas Experiencias."; return; }
  const bonusExp = usadas.reduce((s, e) => s + (Number(e.bonus) || 0), 0);
  const modificador = valorRasgo + bonusExp;
  const r = tirarDualidad({ modificador, ventaja: estado.ventaja });
  const objetivo = objetivoElegido();
  const dificultad = objetivo ? null : Number(estado.dificultad) || null;
  const exito = dificultad ? (r.resultado === "critico" || r.total >= dificultad) : null;
  const arma = estado.arma !== null ? armasCon(p)[estado.arma] : null;
  const [dE, dM, dV] = r.dados;
  const partes = [`Esperanza ${dE.valor}`, `Miedo ${dM.valor}`];
  if (dV) partes.push(`${dV.rol === "ventaja" ? "ventaja +" : "desventaja −"}${dV.valor}`);
  partes.push(`${NOMBRES_RASGO[k]} ${signo(valorRasgo)}`);
  usadas.forEach((e) => partes.push(`${e.nombre} ${signo(Number(e.bonus) || 0)}`));
  const efectos = r.resultado === "critico" ? "Éxito automático · +1 Esperanza · −1 Estrés"
    : r.resultado === "esperanza" ? "+1 Esperanza" : "El DJ gana 1 Miedo";
  await publicarTirada({
    tipo: "accion", autorUid: uid, autor: p.nombre, personajeId,
    titulo: `${arma ? `${NOMBRES_RASGO[k]} · ${arma.nombre}` : NOMBRES_RASGO[k]}${objetivo ? ` contra ${objetivo.nombre}` : ""}`,
    objetivo,
    detalle: `${partes.join(" + ")} = ${r.total}${dificultad ? ` (Dificultad ${dificultad})` : ""}${usadas.length ? ` · gasta ${usadas.length} de Esperanza` : ""}`,
    dados: r.dados, modificador, total: r.total, resultado: r.resultado, dificultad, exito, efectos
  });
  ultimoCritico = r.resultado === "critico";
  estado.critico = ultimoCritico;
  if (usadas.length) await aplicarEfectos({ esperanza: -usadas.length }, `Gasta ${usadas.length} de Esperanza en ${usadas.map((e) => e.nombre).join(", ")}`);
  estado.experiencias = new Set();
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

async function tirarDano() {
  const { personaje: p, personajeId, uid } = obtener();
  const armas = armasCon(p);
  const arma = armas[estado.armaDano] || armas[0];
  const formula = formulaArma(arma.dano, p.competencia);
  if (!formula) return;
  const extra = Number(estado.extra) || 0;
  const f = { grupos: formula.grupos, fijo: formula.fijo + extra };
  const r = tirarFormula(f, { critico: estado.critico });
  const tipoDano = /mag/i.test(arma.dano || "") ? "mágico" : "físico";
  const objetivo = objetivoElegido();
  await publicarTirada({
    tipo: "dano", autorUid: uid, autor: p.nombre, personajeId,
    titulo: `Daño · ${arma.nombre}${objetivo ? ` a ${objetivo.nombre}` : ""}`,
    objetivo,
    detalle: `${r.dados.map((d) => d.valor).join(" + ")}${f.fijo ? ` ${f.fijo > 0 ? "+" : "−"} ${Math.abs(f.fijo)}` : ""}${r.extraCritico ? ` + ${r.extraCritico} (crítico)` : ""} = ${r.total} de daño ${tipoDano}`,
    dados: r.dados, total: r.total, resultado: null, efectos: estado.critico ? "Daño crítico" : ""
  });
  estado.critico = false;
  ultimoCritico = false;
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

export function iniciarTiradasJugador(obtenerDatos) {
  obtener = obtenerDatos;
  const zona = $("jm-tirar");
  zona.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    mensaje = "";
    if (b.dataset.modo) modo = b.dataset.modo;
    else if (b.dataset.objetivo !== undefined) estado.objetivo = b.dataset.objetivo;
    else if (b.dataset.rasgo) { estado.rasgo = b.dataset.rasgo; estado.arma = null; }
    else if (b.dataset.arma !== undefined) {
      const { personaje: p } = obtener();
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
    else if (b.dataset.ventaja !== undefined) estado.ventaja = Number(b.dataset.ventaja);
    else if (b.dataset.armaDano !== undefined) estado.armaDano = Number(b.dataset.armaDano);
    else if (b.dataset.tirar && !tirando) {
      tirando = true;
      b.disabled = true;
      try {
        if (b.dataset.tirar === "accion") await tirarAccion();
        else if (b.dataset.tirar === "dano") await tirarDano();
        else await tirarLibre();
      } catch (err) {
        mensaje = "No se ha podido hacer la tirada. Comprueba la conexión.";
      }
      tirando = false;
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
  pintarPanelTiradas();
}

export function fueCritico() { return ultimoCritico; }

// Tiradas del DJ y el Miedo.
// - Ataque de un adversario en escena contra la Evasión de un personaje.
// - Daño (con los umbrales del objetivo y la opción de gastar Armadura), d20 y tirada libre.
// - Públicas u ocultas: el panel cambia de color en cada modo.
// - El Miedo sube solo cuando un jugador saca una tirada con Miedo.
import { db, escapar } from "./firebase.js";
import { registrar } from "./comun.js";
import { MIEDO_MAX, htmlMiedo } from "./mesa-comun.js";
import { instanciasEscena, alCambiarEscena, nombreDeInstancia } from "./escena-dj.js";
import {
  tirarD20, leerFormula, tirarFormula, textoFormula, publicarTirada, signo
} from "./tiradas.js";
import {
  collection, doc, onSnapshot, updateDoc, setDoc, writeBatch, query, where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const AUTOR_DJ = "Larry (DJ)";

let personajes = {};
let mesa = {};
let modo = "ataque";
let oculta = false;
let tirando = false;
let st = { adv: "", objetivo: "", ventaja: 0, mod: "", formula: "", critico: false, d20mod: "", libre: "" };
let resultadoDano = null; // { personajeId, total } pendiente de aplicar
let aviso = "";
const procesadas = new Set();
let mesaCargada = false;
let ultimasConMiedo = [];

const modNum = (m) => Number(String(m ?? "").replace(/[^\d+-]/g, "")) || 0;

function objetivos() {
  return Object.entries(personajes)
    .filter(([, p]) => p.jugadorUid)
    .sort(([, a], [, b]) => (a.nombre || "").localeCompare(b.nombre || ""));
}

function selectorObjetivo(conNinguno = true) {
  return `<label>Objetivo
    <select data-st="objetivo">
      ${conNinguno ? '<option value="">— Sin objetivo —</option>' : ""}
      ${objetivos().map(([id, p]) => `<option value="${escapar(id)}" ${st.objetivo === id ? "selected" : ""}>${escapar(p.nombre)} · Evasión ${escapar(p.valores?.evasion ?? "—")}</option>`).join("")}
    </select></label>`;
}

function selectorVentaja() {
  return `<div class="chips" role="group" aria-label="Ventaja">
    <button type="button" data-ventaja="0" aria-pressed="${st.ventaja === 0}">Normal</button>
    <button type="button" data-ventaja="1" aria-pressed="${st.ventaja === 1}">Ventaja</button>
    <button type="button" data-ventaja="-1" aria-pressed="${st.ventaja === -1}">Desventaja</button>
  </div>`;
}

function htmlAtaque() {
  const advs = instanciasEscena().filter((x) => !(x.vidaMax && x.vida >= x.vidaMax));
  if (!advs.length) return '<p class="suave" style="margin:0">No hay adversarios en pie en la escena. Mételos desde la biblioteca o usa el d20 libre.</p>';
  if (!advs.some((x) => x.id === st.adv)) st.adv = advs[0].id;
  const a = advs.find((x) => x.id === st.adv);
  const at = a.ataque || {};
  return `
    <label>Atacante
      <select data-st="adv">${advs.map((x) => `<option value="${escapar(x.id)}" ${x.id === st.adv ? "selected" : ""}>${escapar(nombreDeInstancia(x))}</option>`).join("")}</select>
    </label>
    <p class="suave" style="margin:0;font-size:13px">${escapar([at.nombre, at.modificador, at.alcance, at.dano].filter(Boolean).join(" · ") || "Sin ataque definido")}</p>
    ${selectorObjetivo()}
    ${selectorVentaja()}
    <button type="button" class="principal tirar-boton" data-tirar="ataque">Tirar ataque (d20 ${signo(modNum(at.modificador))})</button>`;
}

function htmlDano() {
  const f = leerFormula(st.formula);
  return `
    <label>Fórmula de daño <input data-st="formula" value="${escapar(st.formula)}" placeholder="Ej.: 1d8+3" autocomplete="off"></label>
    ${selectorObjetivo()}
    <label class="casilla"><input type="checkbox" data-st="critico" ${st.critico ? "checked" : ""}> Crítico (suma el máximo de los dados)</label>
    <button type="button" class="principal tirar-boton" data-tirar="dano" ${f ? "" : "disabled"}>${f ? `Tirar ${escapar(textoFormula(f))}` : "Escribe una fórmula"}</button>
    ${htmlResultadoDano()}`;
}

function nivelDano(p, total) {
  const mayor = Number(p.valores?.umbralMayor) || 0;
  const severo = Number(p.valores?.umbralGrave) || 0;
  if (total <= 0) return 0;
  if (severo && total >= severo) return 3;
  if (mayor && total >= mayor) return 2;
  return 1;
}
const NIVELES = ["Nada", "Menor", "Mayor", "Severo"];

function htmlResultadoDano() {
  if (!resultadoDano) return "";
  const p = personajes[resultadoDano.personajeId];
  if (!p) return "";
  const nivel = nivelDano(p, resultadoDano.total);
  const armMax = Number(p.valores?.armaduraMax) || 0;
  const armUsada = Number(p.recursos?.armadura) || 0;
  const puedeArmadura = nivel > 0 && armUsada < armMax;
  return `<div class="tirar-resultado">
    <p style="margin:0"><strong>${escapar(resultadoDano.total)}</strong> de daño a <strong>${escapar(p.nombre)}</strong> (umbrales ${escapar(p.valores?.umbralMayor ?? "—")} / ${escapar(p.valores?.umbralGrave ?? "—")}): daño <strong>${NIVELES[nivel]}</strong>, marca ${nivel} de Vida.</p>
    <div class="chips">
      <button type="button" data-aplicar="0">Aplicar</button>
      ${puedeArmadura ? `<button type="button" data-aplicar="1">Gastar 1 de Armadura (${NIVELES[nivel]} → ${NIVELES[nivel - 1]})</button>` : ""}
      <button type="button" class="fantasma" data-aplicar="no">Descartar</button>
    </div>
  </div>`;
}

function htmlD20() {
  return `
    <label>Modificador <input data-st="d20mod" type="number" inputmode="numeric" value="${escapar(st.d20mod)}" placeholder="0"></label>
    ${selectorVentaja()}
    <button type="button" class="principal tirar-boton" data-tirar="d20">Tirar d20 ${signo(Number(st.d20mod) || 0)}</button>`;
}

function htmlLibre() {
  const f = leerFormula(st.libre);
  return `
    <label>Fórmula <input data-st="libre" value="${escapar(st.libre)}" placeholder="Ej.: 2d6+1" autocomplete="off"></label>
    <button type="button" class="principal tirar-boton" data-tirar="libre" ${f ? "" : "disabled"}>${f ? `Tirar ${escapar(textoFormula(f))}` : "Escribe una fórmula"}</button>`;
}

export function pintarPanelDJ() {
  const zona = $("dj-tirar");
  if (!zona) return;
  const activo = document.activeElement;
  const campo = zona.contains(activo) && activo.matches("input[type=text], input:not([type])") ? activo.dataset.st : null;
  if (zona.contains(activo) && activo.matches("input[type=number], select")) return; // no molestar mientras se elige
  zona.classList.toggle("tirar-oculta", oculta);
  const contenido = { ataque: htmlAtaque, dano: htmlDano, d20: htmlD20, libre: htmlLibre }[modo]();
  zona.innerHTML = `
    <div class="tirar-cabeza">
      <h2>Tiradas del DJ</h2>
      <div class="chips" role="group" aria-label="Quién ve la tirada">
        <button type="button" data-oculta="0" aria-pressed="${!oculta}">Pública</button>
        <button type="button" data-oculta="1" aria-pressed="${oculta}">Oculta</button>
      </div>
    </div>
    <p class="suave tirar-modo-texto">${oculta ? "Solo tú verás estas tiradas." : "Toda la mesa verá estas tiradas."}</p>
    <div class="pestanas subpestanas" role="tablist" aria-label="Tipo de tirada">
      <button role="tab" data-modo="ataque" aria-selected="${modo === "ataque"}">Ataque</button>
      <button role="tab" data-modo="dano" aria-selected="${modo === "dano"}">Daño</button>
      <button role="tab" data-modo="d20" aria-selected="${modo === "d20"}">d20</button>
      <button role="tab" data-modo="libre" aria-selected="${modo === "libre"}">Libre</button>
    </div>
    <div class="tirar-contenido">${contenido}</div>
    ${aviso ? `<p class="aviso" role="status" style="margin:0">${escapar(aviso)}</p>` : ""}`;
  if (campo) {
    const nuevo = zona.querySelector(`[data-st="${campo}"]`);
    if (nuevo) { nuevo.focus(); nuevo.setSelectionRange?.(nuevo.value.length, nuevo.value.length); }
  }
}

function pintarMiedo() {
  const el = $("mesa-miedo-valor");
  if (el) el.innerHTML = htmlMiedo(mesa.miedo);
}

async function cambiarMiedo(delta) {
  const actual = Number(mesa.miedo) || 0;
  const nuevo = Math.max(0, Math.min(MIEDO_MAX, actual + delta));
  if (nuevo === actual) return;
  try {
    await updateDoc(doc(db, "mesa", "estado"), { miedo: nuevo });
  } catch (e) {
    await setDoc(doc(db, "mesa", "estado"), { abierta: !!mesa.abierta, miedo: nuevo }).catch(() => {});
  }
}

async function tirarAtaque() {
  const a = instanciasEscena().find((x) => x.id === st.adv);
  if (!a) return;
  const at = a.ataque || {};
  const mod = modNum(at.modificador);
  const r = tirarD20({ modificador: mod, ventaja: st.ventaja });
  const p = personajes[st.objetivo];
  const evasion = Number(p?.valores?.evasion) || null;
  const critico = r.natural === 20;
  const exito = p && evasion ? (critico || r.total >= evasion) : null;
  const nombre = nombreDeInstancia(a);
  await publicarTirada({
    tipo: "dj", autorUid: "dj", autor: nombre,
    titulo: `Ataque${at.nombre ? ` · ${at.nombre}` : ""}${p ? ` contra ${p.nombre}` : ""}`,
    detalle: `d20 ${r.natural} ${signo(mod)} = ${r.total}${evasion ? ` contra Evasión ${evasion}` : ""}${critico ? " · ¡20 natural: crítico!" : ""}${st.ventaja ? (st.ventaja > 0 ? " · con ventaja" : " · con desventaja") : ""}`,
    dados: r.dados, total: r.total, resultado: null, exito,
    efectos: critico ? "¡Crítico!" : exito === true ? "Impacta" : exito === false ? "Falla" : ""
  }, { oculta });
  // Si impacta, el daño queda preparado.
  if (exito !== false && at.dano) {
    st.formula = String(at.dano).replace(/\s*(físico|fisico|mágico|magico|fís|mág)\.?\s*$/i, "").trim();
    st.critico = critico;
    resultadoDano = null;
    aviso = exito === true ? `Impacta. El daño (${at.dano}) está listo en la pestaña Daño.` : "Daño preparado en la pestaña Daño.";
  } else aviso = exito === false ? "Falla." : "";
}

async function tirarDano() {
  const f = leerFormula(st.formula);
  if (!f) return;
  const r = tirarFormula(f, { critico: st.critico });
  const p = personajes[st.objetivo];
  const a = instanciasEscena().find((x) => x.id === st.adv);
  await publicarTirada({
    tipo: "dano", autorUid: "dj", autor: a ? nombreDeInstancia(a) : "DJ",
    titulo: `Daño${p ? ` a ${p.nombre}` : ""}`,
    detalle: `${r.dados.map((d) => d.valor).join(" + ")}${f.fijo ? ` ${f.fijo > 0 ? "+" : "−"} ${Math.abs(f.fijo)}` : ""}${r.extraCritico ? ` + ${r.extraCritico} (crítico)` : ""} = ${r.total}`,
    dados: r.dados, total: r.total, resultado: null, efectos: st.critico ? "Daño crítico" : ""
  }, { oculta });
  st.critico = false;
  resultadoDano = p ? { personajeId: st.objetivo, total: r.total } : null;
  aviso = "";
}

async function tirarD20Libre() {
  const mod = Number(st.d20mod) || 0;
  const r = tirarD20({ modificador: mod, ventaja: st.ventaja });
  await publicarTirada({
    tipo: "dj", autorUid: "dj", autor: "DJ", titulo: `d20 ${signo(mod)}`,
    detalle: `d20 ${r.natural} ${signo(mod)} = ${r.total}${st.ventaja ? (st.ventaja > 0 ? " · con ventaja" : " · con desventaja") : ""}`,
    dados: r.dados, total: r.total, resultado: null
  }, { oculta });
}

async function tirarLibreDJ() {
  const f = leerFormula(st.libre);
  if (!f) return;
  const r = tirarFormula(f, { rol: "dj" });
  await publicarTirada({
    tipo: "libre", autorUid: "dj", autor: "DJ", titulo: textoFormula(f),
    detalle: `${r.dados.map((d) => d.valor).join(" + ")}${f.fijo ? ` ${f.fijo > 0 ? "+" : "−"} ${Math.abs(f.fijo)}` : ""} = ${r.total}`,
    dados: r.dados, total: r.total, resultado: null
  }, { oculta });
}

async function aplicarDano(conArmadura) {
  const p = personajes[resultadoDano?.personajeId];
  if (!p) return;
  let nivel = nivelDano(p, resultadoDano.total);
  const datos = {};
  let texto = `Recibe ${resultadoDano.total} de daño (${NIVELES[nivel]})`;
  if (conArmadura && nivel > 0) {
    datos["recursos.armadura"] = Math.min(Number(p.valores?.armaduraMax) || 0, (Number(p.recursos?.armadura) || 0) + 1);
    nivel -= 1;
    texto += `, gasta 1 de Armadura y lo reduce a ${NIVELES[nivel]}`;
  }
  const antes = Number(p.recursos?.vida) || 0;
  datos["recursos.vida"] = Math.min(Number(p.valores?.vidaMax) || 0, antes + nivel);
  texto += `: marca ${nivel} de Vida (${antes} → ${datos["recursos.vida"]})`;
  try {
    await updateDoc(doc(db, "personajes", resultadoDano.personajeId), datos);
    registrar({ personajeId: resultadoDano.personajeId, personajeNombre: p.nombre, jugadorUid: p.jugadorUid, autor: AUTOR_DJ, texto });
    aviso = `${p.nombre}: ${texto.charAt(0).toLowerCase()}${texto.slice(1)}.`;
  } catch (e) {
    aviso = "No se ha podido aplicar el daño.";
  }
  resultadoDano = null;
}

// Cada tirada con Miedo de un jugador da 1 de Miedo al DJ (una sola vez).
async function sumarMiedoPendiente(lista) {
  if (!mesaCargada) return; // se vuelve a intentar al cargar la mesa
  const pendientes = lista.filter((t) => !t.miedoAplicado && !procesadas.has(t.id));
  if (!pendientes.length) return;
  pendientes.forEach((t) => procesadas.add(t.id));
  const lote = writeBatch(db);
  pendientes.forEach((t) => lote.update(doc(db, "tiradas", t.id), { miedoAplicado: true }));
  const nuevo = Math.min(MIEDO_MAX, (Number(mesa.miedo) || 0) + pendientes.length);
  if (mesa.abierta !== undefined) lote.update(doc(db, "mesa", "estado"), { miedo: nuevo });
  else lote.set(doc(db, "mesa", "estado"), { abierta: false, miedo: nuevo });
  try { await lote.commit(); } catch (e) { pendientes.forEach((t) => procesadas.delete(t.id)); }
}

export function iniciarTiradasDJ() {
  const zona = $("dj-tirar");
  zona.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    if (b.dataset.modo) { modo = b.dataset.modo; aviso = ""; }
    else if (b.dataset.oculta !== undefined) oculta = b.dataset.oculta === "1";
    else if (b.dataset.ventaja !== undefined) st.ventaja = Number(b.dataset.ventaja);
    else if (b.dataset.aplicar !== undefined) {
      if (b.dataset.aplicar === "no") resultadoDano = null;
      else await aplicarDano(b.dataset.aplicar === "1");
    } else if (b.dataset.tirar && !tirando) {
      tirando = true;
      b.disabled = true;
      try {
        if (b.dataset.tirar === "ataque") await tirarAtaque();
        else if (b.dataset.tirar === "dano") await tirarDano();
        else if (b.dataset.tirar === "d20") await tirarD20Libre();
        else await tirarLibreDJ();
      } catch (err) {
        aviso = "No se ha podido hacer la tirada.";
      }
      tirando = false;
    }
    pintarPanelDJ();
  });
  zona.addEventListener("input", (e) => {
    const c = e.target.dataset.st;
    if (!c) return;
    st[c] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    if (c === "formula" || c === "libre") pintarPanelDJ();
  });
  zona.addEventListener("change", (e) => {
    const c = e.target.dataset.st;
    if (!c) return;
    st[c] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    e.target.blur();
    pintarPanelDJ();
  });

  $("mesa-miedo").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-miedo]");
    if (b) cambiarMiedo(Number(b.dataset.miedo));
  });

  onSnapshot(collection(db, "personajes"), (s) => {
    personajes = {};
    s.forEach((d) => { personajes[d.id] = d.data(); });
    pintarPanelDJ();
  }, () => {});
  onSnapshot(doc(db, "mesa", "estado"), (d) => {
    mesa = d.exists() ? d.data() : {};
    mesaCargada = true;
    pintarMiedo();
    sumarMiedoPendiente(ultimasConMiedo);
  }, () => {});
  onSnapshot(query(collection(db, "tiradas"), where("resultado", "==", "miedo")), (s) => {
    const lista = [];
    s.forEach((d) => lista.push({ id: d.id, ...d.data() }));
    ultimasConMiedo = lista;
    sumarMiedoPendiente(lista);
  }, () => {});
  alCambiarEscena(() => { if (modo === "ataque") pintarPanelDJ(); });
  pintarPanelDJ();
  pintarMiedo();
}

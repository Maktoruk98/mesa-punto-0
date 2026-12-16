// Tirar desde la Cabina: el ataque del enemigo elegido, su daño y cualquier otra fórmula.
// Se abre sobre la consola y deja la mesa a la vista. Con él abierto, tocar a un jugador lo elige como objetivo.
// El resultado no se canta aquí hasta que los dados han caído en el visor.
import { escapar } from "./firebase.js";
import { valoresDe } from "./equipo.js";
import { nombreDeInstancia } from "./escena-dj.js";
import { leerFormula, textoFormula, signo } from "./tiradas.js";
import { modNum, formulaDano, tirarAtaqueDe, tirarDanoDe, tirarFormulaSuelta } from "./ataques-dj.js";

const nodo = () => document.getElementById("cb-tirar");
const st = { abierto: false, enemigo: null, objetivo: "", ventaja: 0, oculta: false, fase: "ataque", ataque: null, dano: null, formula: "", critico: false, libre: "", suelta: null, tirando: false, error: "" };
let ctx = () => ({ enemigo: null, personajes: {}, enMesa: [] });
let alCambiar = () => {};

export const tirarAbierto = () => st.abierto;
export const objetivoTirada = () => (st.abierto && st.enemigo ? st.objetivo : "");

const empezar = () => Object.assign(st, { fase: "ataque", ataque: null, dano: null, critico: false, formula: "", error: "" });

// Los que están en la mesa; si todavía no hay nadie dentro, todos los personajes con jugador.
function objetivos() {
  const { personajes, enMesa } = ctx();
  const ids = enMesa.filter((id) => personajes[id]);
  const todos = ids.length ? ids : Object.keys(personajes).filter((id) => personajes[id].jugadorUid);
  return todos.map((id) => [id, personajes[id]]).sort(([, a], [, b]) => String(a.nombre).localeCompare(String(b.nombre), "es"));
}

function htmlResultado() {
  const p = ctx().personajes[st.objetivo];
  const l = [];
  if (st.ataque) {
    const r = st.ataque;
    l.push(`<p class="${r.exito === false ? "falla" : r.exito ? "impacta" : ""}"><b>${r.total}</b><span>${r.critico ? "¡Crítico! Suma el máximo de los dados al daño" : r.exito === true ? `Impacta: su Evasión es ${r.evasion}` : r.exito === false ? `Falla: su Evasión es ${r.evasion}` : "Compáralo con la Evasión de quien ataque"}</span></p>`);
  }
  if (st.dano) l.push(`<p class="dano"><b>${st.dano.total}</b><span>${p ? `Daño ${escapar(st.dano.nombreNivel)}: ${escapar(p.nombre)} marca ${st.dano.nivel} de Vida` : "de daño"}</span></p>`);
  return l.join("");
}

export function pintarTirar() {
  const n = nodo();
  n.classList.toggle("oculto", !st.abierto);
  document.body.classList.toggle("tirando", st.abierto);
  if (!st.abierto) { n._html = ""; n.innerHTML = ""; return; }
  const { enemigo: x } = ctx();
  if ((x?.id || null) !== st.enemigo) { st.enemigo = x?.id || null; empezar(); }
  const lista = objetivos();
  if (st.objetivo && !lista.some(([id]) => id === st.objetivo)) st.objetivo = "";
  if (!st.objetivo && lista.length === 1) st.objetivo = lista[0][0];
  const at = x?.ataque || {};
  const f = leerFormula(st.formula);
  const boton = !x ? "" : st.fase === "ataque" ? `<button type="button" class="mj-principal" data-tirar="ataque" data-clave="tirar">Tirar ataque, d20 ${signo(modNum(at.modificador))}</button>`
    : st.fase === "dano" ? `<button type="button" class="mj-principal" data-tirar="dano" data-clave="tirar" ${f ? "" : "disabled"}>${f ? `Tirar daño, ${escapar(textoFormula(f))}` : "Escribe el daño"}</button>`
      : '<button type="button" class="mj-principal" data-otra data-clave="tirar">Otro ataque</button>';
  const html = `
    <div class="cb-tirar-cabeza"><strong>${x ? escapar(nombreDeInstancia(x)) : "Tirar dados"}</strong>
      <button type="button" class="mj-boton-fino" data-cerrar-tirar>Cerrar</button></div>
    <div class="cb-tirar-quien"><span>Quién ve la tirada</span><div class="cb-opciones" role="group" aria-label="Quién ve la tirada"><button type="button" data-ver="todos" data-clave="v0" aria-pressed="${!st.oculta}">La ven todos</button><button type="button" data-ver="yo" data-clave="v1" aria-pressed="${st.oculta}">Solo yo</button></div></div>
    ${x ? `<p class="cb-tirar-ataque">${escapar([at.nombre, at.alcance, at.dano].filter(Boolean).join(", ") || "No tiene ataque apuntado: tira un d20 sin modificador")}${x.visible === false && !st.oculta ? "<br><em>No lo ven: la tirada saldrá como «Alguien».</em>" : ""}</p>
    <div class="cb-objetivos" role="group" aria-label="Objetivo">${lista.map(([id, p]) => `<button type="button" data-objetivo="${escapar(id)}" data-clave="o-${escapar(id)}" aria-pressed="${st.objetivo === id}"><img src="${escapar(p.retrato || "img/mesa/persona.webp")}" alt=""><span>${escapar(p.nombre)}<small>Evasión ${escapar(valoresDe(p).evasion ?? "—")}</small></span></button>`).join("") || '<p class="mj-suave">No hay personajes con jugador.</p>'}</div>
    ${st.fase === "ataque" ? `<div class="cb-opciones tres" role="group" aria-label="Ventaja">${[[-1, "Desventaja"], [0, "Normal"], [1, "Ventaja"]].map(([v, t]) => `<button type="button" data-ventaja="${v}" data-clave="w${v}" aria-pressed="${st.ventaja === v}">${t}</button>`).join("")}</div>` : ""}
    <div class="cb-resultado" role="status">${htmlResultado()}</div>
    ${st.fase === "dano" ? `<div class="cb-formula"><label>Daño<input data-formula autocomplete="off" value="${escapar(st.formula)}" placeholder="1d8+3"></label><label class="cb-critico"><input type="checkbox" data-critico ${st.critico ? "checked" : ""}> Crítico</label></div>` : ""}
    <div class="cb-tirar-fila">${boton}${st.fase === "dano" ? '<button type="button" class="mj-boton-fino" data-otra>Volver al ataque</button>' : ""}</div>` : ""}
    <form class="cb-suelta" data-form="suelta"><label for="cb-suelta">Otra tirada</label><input id="cb-suelta" autocomplete="off" value="${escapar(st.libre)}" placeholder="d20+2, 2d6…"><button type="submit" class="mj-boton-fino">Tirar</button>${st.suelta ? `<output>${st.suelta.total}</output>` : ""}</form>
    ${st.error ? `<p class="mj-error-mini" role="alert">${escapar(st.error)}</p>` : ""}`;
  if (n._html === html) return;
  const a = document.activeElement;
  const marca = n.contains(a) ? (a.dataset.clave ? `[data-clave="${CSS.escape(a.dataset.clave)}"]` : a.id ? `#${a.id}` : a.matches("[data-formula]") ? "[data-formula]" : "") : "";
  const cursor = a?.selectionStart;
  n.innerHTML = html; n._html = html;
  if (marca) { const b = n.querySelector(marca); b?.focus({ preventScroll: true }); if (cursor != null && b?.matches("input:not([type=checkbox])")) b.setSelectionRange(cursor, cursor); }
}

// Espera a que el visor enseñe esta tirada (o a que pase un rato, si no puede).
const vista = (id) => new Promise((listo) => {
  const fin = () => { window.removeEventListener("visor:visto", oir); clearTimeout(t); listo(); };
  const oir = (e) => { if (e.detail.id === id) fin(); };
  const t = setTimeout(fin, 9000);
  window.addEventListener("visor:visto", oir);
});

async function tirar(hacer, despues) {
  if (st.tirando) return;
  st.tirando = true; st.error = "";
  nodo().classList.add("esperando");
  const para = st.enemigo;
  try {
    const r = await hacer();
    if (r) { await vista(r.id); if (para === st.enemigo) despues(r); }
    else st.error = "No entiendo esa fórmula. Prueba con algo como 2d6+3.";
  } catch { st.error = "No se ha podido hacer la tirada."; }
  st.tirando = false;
  nodo().classList.remove("esperando");
  pintarTirar();
}

const atacar = () => tirar(() => {
  const { enemigo, personajes } = ctx();
  return tirarAtaqueDe(enemigo, { p: personajes[st.objetivo] || null, ventaja: st.ventaja, oculta: st.oculta });
}, (r) => { Object.assign(st, { ataque: r, dano: null, critico: r.critico, formula: formulaDano(ctx().enemigo?.ataque), fase: r.exito === false ? "hecho" : "dano", ventaja: 0 }); });

const danar = () => tirar(() => {
  const { enemigo, personajes } = ctx();
  return tirarDanoDe(enemigo, { p: personajes[st.objetivo] || null, objetivoId: st.objetivo, formula: st.formula, critico: st.critico, oculta: st.oculta });
}, (r) => { Object.assign(st, { dano: r, fase: "hecho" }); });

export function elegirObjetivo(id) {
  if (st.tirando) return;
  if (st.fase !== "ataque") empezar();
  st.objetivo = st.objetivo === id ? "" : id;
  pintarTirar(); alCambiar();
}
export function abrirTirar() {
  st.abierto = true; empezar(); st.suelta = null;
  pintarTirar(); alCambiar();
  (nodo().querySelector('[data-clave="tirar"]') || nodo().querySelector("#cb-suelta"))?.focus({ preventScroll: true });
}
export function cerrarTirar() { if (!st.abierto) return; st.abierto = false; pintarTirar(); alCambiar(); }

export function iniciarTirar(contexto, cambio) {
  ctx = contexto; alCambiar = cambio;
  const n = nodo();
  n.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"), d = b?.dataset;
    if (!b || b.disabled) return;
    if ("cerrarTirar" in d) return cerrarTirar();
    if (st.tirando) return;
    if (d.ver) st.oculta = d.ver === "yo";
    else if (d.objetivo) return elegirObjetivo(d.objetivo);
    else if (d.ventaja) st.ventaja = Number(d.ventaja);
    else if ("otra" in d) empezar();
    else if (d.tirar) return d.tirar === "ataque" ? atacar() : danar();
    else return;
    pintarTirar();
  });
  n.addEventListener("input", (ev) => {
    if (ev.target.id === "cb-suelta") st.libre = ev.target.value;
    else if ("formula" in ev.target.dataset) { st.formula = ev.target.value; pintarTirar(); }
    else if ("critico" in ev.target.dataset) st.critico = ev.target.checked;
  });
  n.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && "formula" in ev.target.dataset) { ev.preventDefault(); danar(); } });
  n.addEventListener("submit", (ev) => { ev.preventDefault(); if (st.libre.trim()) tirar(() => tirarFormulaSuelta(st.libre, { oculta: st.oculta }), (r) => { st.suelta = r; }); });
}

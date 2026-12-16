// Las tiradas del DJ, sin pantalla: ataque de un enemigo, daño y fórmula libre. Las usan la Cabina y la Vista del DJ.
// Una tirada oculta va a tiradasDJ, que los jugadores no pueden leer. Y si el enemigo está oculto a los jugadores,
// su tirada pública no dice quién es ni con qué ataca.
import { JUGADORES_A_MANO } from "./config.js";
import { valoresDe } from "./equipo.js";
import { nombreDeInstancia } from "./escena-dj.js";
import { nivelDanoPersonaje, NIVELES } from "./resolver-dj.js";
import { tirarD20, leerFormula, tirarFormula, textoFormula, publicarTirada, signo } from "./tiradas.js";

export const modNum = (m) => Number(String(m ?? "").replace(/−/g, "-").replace(/[^\d+-]/g, "")) || 0;
export const formulaDano = (at) => String(at?.dano || "").replace(/\s*(físico|fisico|mágico|magico|fís|mág)\.?\s*$/i, "").trim();

const tapado = (a, oculta) => !oculta && a?.visible === false;
const quien = (a, oculta) => (!a ? "DJ" : tapado(a, oculta) ? "Alguien" : nombreDeInstancia(a));
const conVentaja = (v) => (v ? (v > 0 ? " · con ventaja" : " · con desventaja") : "");
const sumaFijo = (f) => (f.fijo ? ` ${f.fijo > 0 ? "+" : "−"} ${Math.abs(f.fijo)}` : "");

export async function tirarAtaqueDe(a, { p = null, ventaja = 0, oculta = false } = {}) {
  const at = a.ataque || {};
  const mod = modNum(at.modificador);
  const r = tirarD20({ modificador: mod, ventaja });
  const evasion = (p && Number(valoresDe(p).evasion)) || null;
  const critico = r.natural === 20;
  const exito = evasion ? critico || r.total >= evasion : null;
  const id = await publicarTirada({
    tipo: "dj", autorUid: "dj", autor: quien(a, oculta),
    titulo: `Ataque${at.nombre && !tapado(a, oculta) ? ` · ${at.nombre}` : ""}${p ? ` contra ${p.nombre}` : ""}`,
    detalle: `d20 ${r.natural} ${signo(mod)} = ${r.total}${evasion ? ` contra Evasión ${evasion}` : ""}${critico ? " · ¡20 natural: crítico!" : ""}${conVentaja(ventaja)}`,
    dados: r.dados, total: r.total, resultado: null, exito,
    efectos: critico ? "¡Crítico!" : exito === true ? "Impacta" : exito === false ? "Falla" : ""
  }, { oculta });
  return { id, total: r.total, evasion, critico, exito };
}

export async function tirarDanoDe(a, { p = null, objetivoId = "", formula = "", critico = false, oculta = false } = {}) {
  const f = leerFormula(formula);
  if (!f) return null;
  if (p && !JUGADORES_A_MANO) oculta = false; // el daño automático lo tiene que ver su jugador
  const r = tirarFormula(f, { critico });
  const nivel = p ? nivelDanoPersonaje(p, r.total) : 0;
  const id = await publicarTirada({
    tipo: "dano", autorUid: "dj", autor: quien(a, oculta),
    titulo: `Daño${p ? ` a ${p.nombre}` : ""}`,
    // Con los jugadores a mano, el daño es un número público: cada jugador marca su Vida.
    objetivo: p && !JUGADORES_A_MANO ? { tipo: "personaje", id: objetivoId, nombre: p.nombre, uid: p.jugadorUid } : null,
    nivel: p ? NIVELES[nivel] : null,
    detalle: `${r.dados.map((d) => d.valor).join(" + ")}${sumaFijo(f)}${r.extraCritico ? ` + ${r.extraCritico} (crítico)` : ""} = ${r.total}`,
    dados: r.dados, total: r.total, resultado: null,
    efectos: [critico ? "Daño crítico" : "", p ? `Daño ${NIVELES[nivel]}` : ""].filter(Boolean).join(" · ")
  }, { oculta });
  return { id, total: r.total, nivel, nombreNivel: p ? NIVELES[nivel] : "" };
}

export async function tirarD20Suelto({ modificador = 0, ventaja = 0, oculta = false } = {}) {
  const r = tirarD20({ modificador, ventaja });
  const id = await publicarTirada({
    tipo: "dj", autorUid: "dj", autor: "DJ", titulo: `d20 ${signo(modificador)}`,
    detalle: `d20 ${r.natural} ${signo(modificador)} = ${r.total}${conVentaja(ventaja)}`,
    dados: r.dados, total: r.total, resultado: null
  }, { oculta });
  return { id, total: r.total };
}

export async function tirarFormulaSuelta(texto, { oculta = false } = {}) {
  const f = leerFormula(texto);
  if (!f) return null;
  const r = tirarFormula(f, { rol: "dj" });
  const id = await publicarTirada({
    tipo: "libre", autorUid: "dj", autor: "DJ", titulo: textoFormula(f),
    detalle: `${r.dados.map((d) => d.valor).join(" + ")}${sumaFijo(f)} = ${r.total}`,
    dados: r.dados, total: r.total, resultado: null
  }, { oculta });
  return { id, total: r.total };
}

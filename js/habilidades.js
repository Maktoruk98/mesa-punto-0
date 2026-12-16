// Todo lo que sabe hacer un personaje, en una sola lista y ordenado por de dónde viene.
// Cada cosa lleva su uso: "activa" (la decides tú), "reaccion" (cuando pasa algo) o "pasiva" (siempre).
// Manda lo que ponga la ficha (personajes/{id}.clasificacion); si no dice nada, lo conocido de aquí abajo,
// y si tampoco está, se deduce del texto.
import { rasgosHeredados } from "./comun.js";
import { FRECUENCIAS } from "./biblioteca.js";
import { equipoDe, armaLista, claveArma, bloqueoDe } from "./equipo.js";
import { normal } from "./efectos.js";

export const USOS = { activa: "Activa", reaccion: "Reacción", pasiva: "Pasiva" };
export const GRUPOS = [
  ["esperanza", "Rasgo de Esperanza"], ["herencia", "Herencia"], ["clase", "Clase"],
  ["subclase", "Subclase"], ["cartas", "Cartas"], ["armas", "Armas"]
];

// uso, mano (pide una mano libre), arma (pide esa arma en la mano), aplicada (ya sumada en la ficha).
const CONOCIDAS = {
  "hb-clase-invocador|Primer círculo: Espíritu del destino": { uso: "reaccion" },
  "hb-sub-nigromancia|Cosecha siniestra": { uso: "pasiva" },
  "asc-human|Gran aguante": { uso: "pasiva", aplicada: true },
  "asc-human|Adaptabilidad": { uso: "reaccion" },
  "asc-simiah|Ágil": { uso: "pasiva", aplicada: true },
  "asc-giant|Resistencia": { uso: "pasiva", aplicada: true },
  "asc-galapa|Caparazón": { uso: "pasiva", aplicada: true },
  "asc-clank|Diseño con propósito": { uso: "pasiva", aplicada: true },
  "asc-clank|Eficiente": { uso: "pasiva" },
  "asc-elf|Reflejos rápidos": { uso: "reaccion" },
  "asc-elf|Trance celestial": { uso: "pasiva" },
  "asc-goblin|Sentido del peligro": { uso: "reaccion" },
  "asc-drakona|Escamas": { uso: "reaccion" },
  "asc-katari|Garras retráctiles": { uso: "activa", mano: true },
  "com-loreborne|Leído": { uso: "pasiva" },
  "com-highborne|Privilegio": { uso: "pasiva" },
  "com-slyborne|Granuja": { uso: "pasiva" },
  "com-wanderborne|Hatillo nómada": { uso: "activa" },
  "clase-sorcerer|Magia volátil": { uso: "activa", arma: "guantelete" },
  "clase-sorcerer|Sentido arcano": { uso: "pasiva" },
  "clase-sorcerer|Ilusión menor": { uso: "activa" },
  "clase-sorcerer|Canalizar poder puro": { uso: "activa" },
  "sub-elemental-origin|Elementalista": { uso: "activa" },
  "hb-clase-bruja|Encanto de bruja": { uso: "reaccion" },
  "clase-wizard|Esta vez no": { uso: "reaccion" },
  "clase-wizard|Prestidigitación": { uso: "activa" },
  "clase-wizard|Patrones extraños": { uso: "pasiva" },
  "sub-school-of-knowledge|Preparado": { uso: "pasiva" },
  "sub-school-of-knowledge|Experto": { uso: "activa" },
  "clase-ranger|Contenerlos": { uso: "activa", arma: "tirachinas" },
  "clase-ranger|Concentración del explorador": { uso: "activa", arma: "tirachinas" },
  "sub-beastbound|Compañero": { uso: "reaccion" },
  "dom-reassurance": { uso: "reaccion" },
  "dom-pick-and-pull": { uso: "pasiva" },
  "dom-untouchable": { uso: "pasiva", aplicada: true },
  "dom-gifted-tracker": { uso: "activa" },
  "hb-masoquismo": { uso: "reaccion" },
  "hb-garras-katari": { uso: "activa", mano: true },
  "hb-impulso-negativo": { uso: "activa", arma: "guantelete" },
  "hb-no-te-tires-las-cartas": { uso: "activa" }
};

const limpio = (t) => String(t || "").replace(/[*_]/g, "").replace(/\s+/g, " ").trim();

export function usoPorTexto(texto) {
  const t = limpio(texto).toLowerCase();
  if (/^siempre activ/.test(t)) return "pasiva";
  const pide = /\b(gasta|gastar|marca|marcar|haz una|tira|repet|elige|una vez por|a voluntad|puedes)\b/.test(t);
  if (/^(una vez por [^,.]+, )?(justo |inmediatamente )?(después de que|antes de que|cuando)\b/.test(t) && pide) return "reaccion";
  if (/^tienes ventaja|^obtienes|^al crear/.test(t)) return "pasiva";
  return pide ? "activa" : "pasiva";
}

// «Gasta 3 de Esperanza», «marca 1 de Estrés»… No cuenta lo que pagan los demás («deben marcar…»).
export function costePorTexto(texto) {
  for (const m of limpio(texto).matchAll(/(\S+ )?\b(?:gast|marc)(?:a|ar|as) (\d+) de (Esperanza|Estrés)/gi)) {
    if (!/^deben? $/i.test(m[1] || "")) return `${m[2]} de ${m[3]}`;
  }
  return "";
}

const NOMBRE_COSTE = { esperanza: "Esperanza", estres: "Estrés" };

function completar(p, h) {
  const c = { ...(CONOCIDAS[h.clave] || {}), ...(p.clasificacion?.[h.clave] || {}) };
  h.uso = USOS[c.uso] ? c.uso : usoPorTexto(h.texto);
  h.mano = !!c.mano;
  h.aplicada = h.uso === "pasiva" && !!c.aplicada;
  h.pideArma = c.arma || h.auto?.arma || "";
  h.lista = disponible(p, h);
  return h;
}

// ¿La puede usar ahora mismo? Mira la reserva, lo que ha bloqueado el DJ, las manos y el arma que pide.
function disponible(p, h) {
  if (h.reserva) return { ok: false, motivo: "Está en la reserva" };
  if (h.bloqueo) return { ok: false, motivo: h.bloqueo.motivo || "Bloqueada" };
  const eq = equipoDe(p);
  if (h.arma) return armaLista(p, h.arma);
  if (h.pideArma) {
    const a = (p.armas || []).find((x) => normal(x.nombre).includes(normal(h.pideArma).replace(/s$/, "")));
    if (!a) return { ok: false, motivo: `Necesitas ${h.pideArma}` };
    const l = armaLista(p, a);
    return l.ok ? l : { ok: false, motivo: l.motivo === "La llevas guardada" ? `Necesitas en la mano: ${a.nombre}` : `${a.nombre}: ${l.motivo.toLowerCase()}` };
  }
  if (h.mano) {
    if (eq.atado) return { ok: false, motivo: eq.atado.motivo };
    if (eq.manosLibres < 1) return { ok: false, motivo: "Necesitas una mano libre" };
  }
  return { ok: true, motivo: "" };
}

export function habilidadesDe(p, bib = {}) {
  if (!p) return [];
  const lista = [];
  const esperanza = bib[p.claseId]?.rasgoEsperanza?.nombre;
  for (const r of rasgosHeredados(p, bib)) {
    const origenId = r.clave.split("|")[0];
    const grupo = r.clave === `${p.claseId}|${esperanza}` ? "esperanza" : origenId === p.claseId ? "clase" : origenId === p.subclaseId ? "subclase" : "herencia";
    lista.push(completar(p, { clave: r.clave, grupo, nombre: r.nombre, texto: r.texto || "", origen: bib[origenId]?.nombre || r.origen, auto: r.auto, coste: costePorTexto(r.texto) }));
  }
  for (const id of p.cartas || []) {
    const c = bib[id];
    if (!c?.nombre) continue;
    const fijo = c.coste && c.coste.tipo !== "ninguno" && Number(c.coste.cantidad) ? `${c.coste.cantidad} de ${NOMBRE_COSTE[c.coste.tipo] || c.coste.tipo}` : "";
    const texto = [c.texto, ...(c.rasgos || []).map((r) => `**${r.nombre || ""}** ${r.texto || ""}`)].filter(Boolean).join("\n");
    lista.push(completar(p, {
      clave: id, carta: id, grupo: "cartas", nombre: c.nombre, texto, auto: c.auto,
      origen: c.tipo === "personal" ? "Carta personal" : `${c.dominio || "Dominio"}, nivel ${c.nivel ?? "?"}`,
      dominio: c.tipo === "dominio", recuperar: Number(c.costeRecuperacion) || 0,
      coste: fijo, opcional: !fijo && /\b(gast|marc)(a|ar|as) (\d+|la Esperanza|el Estrés)/i.test(limpio(texto)),
      frecuencia: c.frecuencia && c.frecuencia !== "libre" ? FRECUENCIAS[c.frecuencia] : "",
      reserva: (p.reserva || []).includes(id), bloqueo: bloqueoDe(p, `carta:${id}`)
    }));
  }
  for (const a of p.armas || []) {
    for (const x of a.habilidades || []) {
      if (!x?.nombre) continue;
      const coste = x.auto?.coste ? Object.entries(x.auto.coste).map(([k, n]) => `${n} de ${NOMBRE_COSTE[k] || k}`).join(" y ") : costePorTexto(x.texto);
      lista.push(completar(p, { clave: `arma|${a.nombre}|${x.nombre}`, grupo: "armas", nombre: x.nombre, texto: x.texto || "", origen: a.nombre, arma: a, armaClave: claveArma(a), auto: x.auto, coste }));
    }
  }
  for (const x of p.armadura?.habilidades || []) {
    if (x?.nombre) lista.push(completar(p, { clave: `armadura|${x.nombre}`, grupo: "armas", nombre: x.nombre, texto: x.texto || "", origen: p.armadura.nombre, auto: x.auto, coste: costePorTexto(x.texto), bloqueo: bloqueoDe(p, "armadura") }));
  }
  return lista;
}

// Cartas de dominio activas (las personales no cuentan para el límite de cinco).
export const MAX_CARTAS = 5;
export const cartasActivas = (p, bib) => habilidadesDe(p, bib).filter((h) => h.carta && h.dominio && !h.reserva);

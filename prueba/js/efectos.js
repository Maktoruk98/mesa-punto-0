// Motor de habilidades automatizadas.
// Una habilidad se automatiza si lleva un campo `auto` (en su sustitución, en su carta de la
// biblioteca o en la habilidad de un arma). Tipos de `auto`:
//   modificador   — antes de tirar: coste (esperanza/estrés) y +X a la tirada o al daño.
//                   momento "accion" o "dano"; opciones: varias variantes excluyentes;
//                   una opción con `inmediato` se usa sin tirar (p. ej. ganar Esperanza).
//                   reservaCarta: al usarla, una carta de dominio pasa a la reserva.
//   ventaja       — recordatorio de cuándo tienes ventaja (marca ventaja con un toque).
//   tras-impacto  — tras acertar un ataque (con el arma indicada): coste y anuncio a la mesa.
//   volcar-d8     — Desplazamiento: tras tirar el daño, vuelca el d8 a una cara vecina.
//   escamas       — dados que se tiran al empezar la sesión y se restan del daño recibido.
// Campos comunes: frecuencia ("libre" | "descanso" | "descanso-largo" | "sesion") y arma
// (trozo del nombre del arma con la que funciona; las habilidades de un arma ya van con ella).
import { rasgosHeredados } from "./comun.js";

// Automatizaciones de cartas oficiales (no se tocan los datos oficiales de la biblioteca).
export const AUTO_OFICIAL = {
  "dom-pick-and-pull": { tipo: "ventaja", cuando: "forzar cerraduras, desactivar trampas o robar objetos" }
};

export const normal = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export const FRECUENCIA_TEXTO = {
  descanso: "1 vez por descanso",
  "descanso-largo": "1 vez por descanso largo",
  sesion: "1 vez por sesión"
};

// Todas las habilidades automatizadas del personaje, con una clave estable para contar sus usos.
export function habilidadesAuto(p, bib = {}) {
  if (!p) return [];
  const lista = [];
  for (const r of rasgosHeredados(p, bib)) {
    const auto = p.sustituciones?.[r.clave]?.auto || r.auto;
    if (auto) lista.push({ clave: r.clave, nombre: r.nombre, texto: r.texto, auto });
  }
  for (const id of p.cartas || []) {
    const e = bib[id];
    const auto = e?.auto || AUTO_OFICIAL[id];
    if (auto && !(p.reserva || []).includes(id)) lista.push({ clave: `carta|${id}`, nombre: e?.nombre || id, texto: e?.texto || "", auto });
  }
  (p.armas || []).forEach((a, i) => {
    for (const h of a.habilidades || []) {
      if (h.auto) lista.push({ clave: `arma|${a.nombre}|${h.nombre}`, nombre: h.nombre, texto: h.texto, auto: { ...h.auto, arma: h.auto.arma || a.nombre }, armaIndice: i });
    }
  });
  for (const h of p.armadura?.habilidades || []) {
    if (h.auto) lista.push({ clave: `armadura|${h.nombre}`, nombre: h.nombre, texto: h.texto, auto: h.auto });
  }
  return lista;
}

// ¿Sirve con esta arma? Sin arma indicada, sirve con cualquiera (o sin arma).
export function valeConArma(h, arma) {
  if (!h.auto.arma) return true;
  return !!arma && normal(arma.nombre).includes(normal(h.auto.arma).replace(/s$/, ""));
}

export function usosHechos(p, h) {
  return Number(p?.usos?.[h.clave]) || 0;
}

export function agotada(p, h) {
  const f = h.auto.frecuencia || "libre";
  return f !== "libre" && usosHechos(p, h) >= 1;
}

export function textoCoste(c = {}) {
  const partes = [];
  if (c.esperanza) partes.push(`${c.esperanza} de Esperanza`);
  if (c.estres) partes.push(`${c.estres} de Estrés`);
  return partes.join(" y ");
}

// Estrés libre (casillas sin marcar) y Esperanza disponible.
export function disponibles(p) {
  return {
    esperanza: p?.recursos?.esperanza ?? 2,
    estres: (Number(p?.valores?.estresMax) || 6) - (Number(p?.recursos?.estres) || 0)
  };
}

export function sumarCostes(...costes) {
  const t = { esperanza: 0, estres: 0 };
  for (const c of costes) { t.esperanza += Number(c?.esperanza) || 0; t.estres += Number(c?.estres) || 0; }
  return t;
}

export function sePuedePagar(p, coste) {
  const d = disponibles(p);
  return (coste.esperanza || 0) <= d.esperanza && (coste.estres || 0) <= d.estres;
}

// Sesión actual de la mesa (para las Escamas): la marca de cuándo se abrió.
export function claveSesion(mesa) {
  const t = mesa?.abiertaEn;
  return t && typeof t.toMillis === "function" ? String(t.toMillis()) : t ? String(t) : "";
}

// Escamas disponibles en esta sesión: [{ indice, valor }].
export function escamasLibres(p, mesa) {
  const e = p?.escamas;
  if (!e || !e.valores || e.sesion !== claveSesion(mesa)) return [];
  return e.valores.map((valor, indice) => ({ indice, valor })).filter((x) => !(e.usados || [])[x.indice]);
}

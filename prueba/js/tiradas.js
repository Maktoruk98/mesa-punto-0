// Reglas de las tiradas de Daggerheart y su registro en Firestore.
// tiradas/{id}: las públicas, que ve toda la mesa. tiradasDJ/{id}: las ocultas del DJ.
// Cada tirada guarda los dados ya resueltos para que todas las pantallas animen lo mismo.
import { db } from "./firebase.js";
import {
  collection, addDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const COLORES = {
  esperanza: { color: 0xF2B544, texto: "#1A1405", css: "#F2B544", nombre: "Esperanza" },
  miedo: { color: 0x7B5CE0, texto: "#FFFFFF", css: "#C9B8FF", nombre: "Miedo" },
  ventaja: { color: 0x86EFAC, texto: "#0D1015", css: "#86EFAC", nombre: "Ventaja" },
  desventaja: { color: 0xE5484D, texto: "#FFFFFF", css: "#FF9C90", nombre: "Desventaja" },
  dano: { color: 0xE9EDF2, texto: "#0D1015", css: "#E9EDF2", nombre: "Daño" },
  dj: { color: 0xC9B8FF, texto: "#1B1530", css: "#C9B8FF", nombre: "DJ" },
  descartado: { color: 0x3A414B, texto: "#9AA5B1", css: "#9AA5B1", nombre: "Descartado" }
};

export const azar = (caras) => 1 + Math.floor(Math.random() * caras);
const signo = (n) => (n >= 0 ? `+${n}` : `${n}`);

// Tirada de acción: 2d12 (Esperanza y Miedo) + modificador, con ventaja o desventaja (d6).
// ventaja: 1, desventaja: -1, nada: 0.
export function tirarDualidad({ modificador = 0, ventaja = 0 } = {}) {
  const esperanza = azar(12);
  const miedo = azar(12);
  const dados = [
    { caras: 12, valor: esperanza, rol: "esperanza" },
    { caras: 12, valor: miedo, rol: "miedo" }
  ];
  let extra = 0;
  if (ventaja) {
    const d6 = azar(6);
    extra = ventaja > 0 ? d6 : -d6;
    dados.push({ caras: 6, valor: d6, rol: ventaja > 0 ? "ventaja" : "desventaja" });
  }
  const total = esperanza + miedo + extra + Number(modificador || 0);
  const resultado = esperanza === miedo ? "critico" : esperanza > miedo ? "esperanza" : "miedo";
  return { dados, total, resultado };
}

// "2d8+3", "d6", "1d12+1d4-1"… Devuelve null si no se entiende.
export function leerFormula(texto) {
  const limpio = String(texto || "").toLowerCase().replace(/\s+/g, "").replace(/físico|fisico|mágico|magico|fis|mag/g, "");
  if (!limpio || !/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(limpio)) return null;
  const partes = limpio.match(/[+-]?(\d*d\d+|\d+)/g);
  const grupos = [];
  let fijo = 0;
  for (const p of partes) {
    const neg = p.startsWith("-");
    const cuerpo = p.replace(/^[+-]/, "");
    if (cuerpo.includes("d")) {
      const [n, c] = cuerpo.split("d").map(Number);
      const cantidad = n || 1;
      if (![4, 6, 8, 10, 12, 20].includes(c) || cantidad > 12 || neg) return null;
      grupos.push({ cantidad, caras: c });
    } else fijo += neg ? -Number(cuerpo) : Number(cuerpo);
  }
  if (!grupos.length) return null;
  return { grupos, fijo };
}

export function textoFormula({ grupos, fijo }) {
  return grupos.map((g) => `${g.cantidad}d${g.caras}`).join(" + ") + (fijo ? ` ${fijo > 0 ? "+" : "−"} ${Math.abs(fijo)}` : "");
}

// Tira una fórmula. critico: suma además el máximo de los dados (daño crítico de Daggerheart).
export function tirarFormula(formula, { critico = false, rol = "dano" } = {}) {
  const dados = [];
  let suma = 0;
  let maximo = 0;
  for (const g of formula.grupos) {
    for (let i = 0; i < g.cantidad; i++) {
      const v = azar(g.caras);
      dados.push({ caras: g.caras, valor: v, rol });
      suma += v;
      maximo += g.caras;
    }
  }
  const extraCritico = critico ? maximo : 0;
  return { dados, total: suma + formula.fijo + extraCritico, extraCritico };
}

// Daño de un arma: tantos dados como la Competencia. "d8+2 físico" con Competencia 2 → 2d8+2.
export function formulaArma(dano, competencia = 1) {
  const m = String(dano || "").toLowerCase().match(/(\d*)d(\d+)\s*([+-]\s*\d+)?/);
  if (!m) return null;
  const caras = Number(m[2]);
  const fijo = m[3] ? Number(m[3].replace(/\s/g, "")) : 0;
  const cantidad = Math.max(1, Number(competencia) || 1) * (Number(m[1]) || 1);
  return leerFormula(`${cantidad}d${caras}${fijo ? signo(fijo) : ""}`);
}

// d20 del DJ, con ventaja o desventaja (se tiran dos y se queda el mejor o el peor).
export function tirarD20({ modificador = 0, ventaja = 0 } = {}) {
  const a = azar(20);
  if (!ventaja) return { dados: [{ caras: 20, valor: a, rol: "dj" }], total: a + Number(modificador || 0), natural: a };
  const b = azar(20);
  const vale = ventaja > 0 ? Math.max(a, b) : Math.min(a, b);
  const primeroVale = a === vale;
  return {
    dados: [
      { caras: 20, valor: a, rol: primeroVale ? "dj" : "descartado" },
      { caras: 20, valor: b, rol: primeroVale ? "descartado" : "dj" }
    ],
    total: vale + Number(modificador || 0),
    natural: vale
  };
}

// Guarda la tirada. Las ocultas del DJ van a otra colección que los jugadores no pueden leer.
export async function publicarTirada(tirada, { oculta = false } = {}) {
  const ref = await addDoc(collection(db, oculta ? "tiradasDJ" : "tiradas"), { ...tirada, oculta, cuando: serverTimestamp() });
  return ref.id;
}

export { signo };

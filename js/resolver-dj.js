// Resolución automática de tiradas en el panel del DJ: nadie suma ni resta Vida a mano.
// - Ataque de un jugador contra un adversario: éxito o fallo según su Dificultad.
// - Daño de un jugador a un adversario: marca Vida según sus umbrales (o la regla de esbirros).
// - Daño de un adversario a un personaje: el jugador decide si gasta Armadura; si no contesta
//   en 20 segundos (o no puede gastarla), se aplica sin Armadura.
// El panel del DJ es quien aplica, así cada tirada se resuelve una sola vez.
import { valoresDe } from "./equipo.js";
import { db } from "./firebase.js";
import { registrar } from "./comun.js";
import { danarInstancia, datosInstancia, escenaCargada, alCambiarEscena } from "./escena-dj.js";
import { escamasLibres } from "./efectos.js";
import { JUGADORES_A_MANO } from "./config.js";
import {
  collection, doc, onSnapshot, updateDoc, writeBatch, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const ESPERA_ARMADURA_MS = 20000;
const AUTOR_DJ = "Larry (DJ)";
const NIVELES = ["Nada", "Menor", "Mayor", "Severo"];

let personajes = {};
let mesa = {};
let tiradas = [];
const enCurso = new Set();
const relojes = {};
const oyentes = [];
const vistas = new Map(); // cuándo vio este navegador cada tirada (hora local)
const VIEJA_MS = 3 * 60 * 1000;

// Segundos que le quedan al jugador para decidir, contados desde que la tirada llegó aquí.
export function segundosRestantes(id) {
  const desde = vistas.get(id);
  return desde ? Math.max(0, Math.ceil((ESPERA_ARMADURA_MS - (Date.now() - desde)) / 1000)) : 0;
}

export function nivelDanoPersonaje(p, total) {
  const mayor = Number(valoresDe(p).umbralMayor) || 0;
  const severo = Number(valoresDe(p).umbralGrave) || 0;
  if (!(total > 0)) return 0;
  if (severo && total >= severo) return 3;
  if (mayor && total >= mayor) return 2;
  return 1;
}
export { NIVELES };

export function puedeGastarArmadura(p, total) {
  return nivelDanoPersonaje(p, total) > 0 && (Number(p?.recursos?.armadura) || 0) < (Number(valoresDe(p).armaduraMax) || 0);
}

// ¿El jugador tiene algo que decidir al recibir este daño (Armadura o Escamas)?
function puedeDecidir(p, total) {
  return nivelDanoPersonaje(p, total) > 0 && (puedeGastarArmadura(p, total) || escamasLibres(p, mesa).length > 0);
}

// Daños a personajes que esperan la decisión del jugador.
export function pendientesArmadura() {
  if (JUGADORES_A_MANO) return [];
  return tiradas.filter((t) => t.tipo === "dano" && t.objetivo?.tipo === "personaje" && !t.aplicado);
}
export function alCambiarPendientes(fn) { oyentes.push(fn); }

async function resolverAtaque(t) {
  const inst = datosInstancia(t.objetivo.id);
  const datos = { resuelta: true };
  if (inst && inst.dificultad != null) {
    datos.exito = t.resultado === "critico" || Number(t.total) >= Number(inst.dificultad);
  }
  await updateDoc(doc(db, "tiradas", t.id), datos);
}

async function resolverDanoAdversario(t) {
  const r = danarInstancia(t.objetivo.id, Number(t.total));
  const efectos = [t.efectos, r?.publico || `${t.objetivo.nombre || "El objetivo"} ya no está en escena`].filter(Boolean).join(" · ");
  await updateDoc(doc(db, "tiradas", t.id), { aplicado: true, efectos });
}

export async function aplicarDanoPersonaje(t, conArmadura) {
  if (enCurso.has(`aplicar-${t.id}`)) return;
  enCurso.add(`aplicar-${t.id}`);
  clearTimeout(relojes[t.id]);
  const p = personajes[t.objetivo.id];
  const lote = writeBatch(db);
  let texto = "";
  if (p) {
    const resta = Math.max(0, Number(t.respuestaEscamas) || 0);
    const danoFinal = Math.max(0, Number(t.total) - resta);
    let nivel = nivelDanoPersonaje(p, danoFinal);
    const datos = {};
    const usa = conArmadura && nivel > 0 && puedeGastarArmadura(p, danoFinal);
    if (usa) {
      datos["recursos.armadura"] = (Number(p.recursos?.armadura) || 0) + 1;
      nivel -= 1;
    }
    const antes = Number(p.recursos?.vida) || 0;
    const despues = Math.min(Number(p.valores?.vidaMax) || 0, antes + nivel);
    datos["recursos.vida"] = despues;
    lote.update(doc(db, "personajes", t.objetivo.id), datos);
    texto = `${p.nombre} ${resta ? `resta ${resta} con sus Escamas, ` : ""}${usa ? "gasta 1 de Armadura y " : ""}marca ${nivel} de Vida${despues >= (Number(p.valores?.vidaMax) || 0) && nivel > 0 ? " · ¡Cae!" : ""}`;
    registrar({
      personajeId: t.objetivo.id, personajeNombre: p.nombre, jugadorUid: p.jugadorUid, autor: AUTOR_DJ,
      texto: `Recibe ${t.total} de daño de ${t.autor} (${NIVELES[nivelDanoPersonaje(p, Number(t.total))]})${resta ? `, resta ${resta} con Escamas` : ""}${usa ? ", gasta 1 de Armadura" : ""}: marca ${nivel} de Vida (${antes} → ${despues})`
    });
  }
  lote.update(doc(db, "tiradas", t.id), { aplicado: true, efectos: [t.efectos, texto].filter(Boolean).join(" · ") });
  try { await lote.commit(); } catch (e) { enCurso.delete(`aplicar-${t.id}`); }
}

// El autor puede estar decidiendo algo sobre su daño (p. ej. Desplazamiento). Se le esperan
// 20 segundos desde que la tirada llega aquí; después se aplica tal cual.
const esperas = {};
function esperandoAutor(t) {
  if (!t.esperaAutor || t.confirmado) return false;
  const desde = vistas.get(t.id) || Date.now();
  const falta = ESPERA_ARMADURA_MS - (Date.now() - desde);
  const vieja = Date.now() - (t.cuando?.toMillis?.() || Date.now()) > VIEJA_MS;
  if (falta <= 0 || vieja) return false;
  if (!esperas[t.id]) esperas[t.id] = setTimeout(procesar, falta + 50);
  return true;
}

function procesar() {
  for (const t of tiradas) {
    const o = t.objetivo;
    if (!o) continue;
    if (o.tipo === "adversario" && !escenaCargada()) continue;
    if (o.tipo === "adversario" && t.tipo === "accion" && !t.resuelta && !enCurso.has(t.id)) {
      enCurso.add(t.id);
      resolverAtaque(t).catch(() => enCurso.delete(t.id));
    } else if (o.tipo === "adversario" && t.tipo === "dano" && !t.aplicado && !enCurso.has(t.id)
      && !esperandoAutor(t)) {
      enCurso.add(t.id);
      resolverDanoAdversario(t).catch(() => enCurso.delete(t.id));
    } else if (o.tipo === "personaje" && t.tipo === "dano" && !t.aplicado && !JUGADORES_A_MANO) {
      const p = personajes[o.id];
      if (!p) continue;
      if (t.respuestaArmadura === true || t.respuestaArmadura === false) aplicarDanoPersonaje(t, t.respuestaArmadura);
      else if (!puedeDecidir(p, Number(t.total))) aplicarDanoPersonaje(t, false);
      else if (!relojes[t.id]) {
        // La espera cuenta desde que la tirada llega a este navegador. Si es de hace minutos
        // (el DJ ha recargado la página), se aplica ya.
        const vieja = Date.now() - (t.cuando?.toMillis?.() || Date.now()) > VIEJA_MS;
        relojes[t.id] = setTimeout(() => {
          const actual = tiradas.find((x) => x.id === t.id);
          if (actual && !actual.aplicado) aplicarDanoPersonaje(actual, actual.respuestaArmadura === true);
        }, vieja ? 0 : ESPERA_ARMADURA_MS);
      }
    }
  }
  oyentes.forEach((f) => f());
}

export function iniciarResolutor() {
  alCambiarEscena(procesar);
  onSnapshot(doc(db, "mesa", "estado"), (d) => { mesa = d.exists() ? d.data() : {}; procesar(); }, () => {});
  onSnapshot(collection(db, "personajes"), (s) => {
    personajes = {};
    s.forEach((d) => { personajes[d.id] = d.data(); });
    procesar();
  }, () => {});
  onSnapshot(query(collection(db, "tiradas"), orderBy("cuando", "desc"), limit(30)), (s) => {
    tiradas = [];
    s.forEach((d) => {
      tiradas.push({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) });
      if (!vistas.has(d.id)) vistas.set(d.id, Date.now());
    });
    procesar();
  }, () => {});
}

export function personajeDe(id) { return personajes[id]; }

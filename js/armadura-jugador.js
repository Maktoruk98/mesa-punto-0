// Cuando un adversario daña a tu personaje, decides cómo encajarlo antes de que se aplique:
// - restar valores de tus Escamas (u otra habilidad de tipo "escamas") al daño,
// - y/o gastar 1 de Armadura para bajarlo un nivel.
// El panel del DJ lo aplica; si no contestas en 20 segundos, se aplica sin nada.
import { db, escapar } from "./firebase.js";
import { habilidadesAuto, escamasLibres } from "./efectos.js";
import {
  collection, doc, onSnapshot, updateDoc, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const ESPERA_MS = 20000;
const NIVELES = ["Nada", "Menor", "Mayor", "Severo"];
let obtener = () => ({});
let tiradas = [];
let caja = null;
const respondidas = new Set();
const elegidas = new Map(); // tiradaId -> Set de índices de escamas
const conArmadura = new Map(); // tiradaId -> bool
// Cuándo ha visto este navegador cada tirada: así no depende de que su reloj coincida con el del servidor.
const vistas = new Map();
const edad = (t) => Date.now() - (vistas.get(t.id) ?? Date.now());

function nivel(p, total) {
  const mayor = Number(p?.valores?.umbralMayor) || 0;
  const severo = Number(p?.valores?.umbralGrave) || 0;
  if (!(total > 0)) return 0;
  if (severo && total >= severo) return 3;
  if (mayor && total >= mayor) return 2;
  return 1;
}

function armaduraLibre(p) {
  return (Number(p?.valores?.armaduraMax) || 0) - (Number(p?.recursos?.armadura) || 0);
}

function escamasDe(p) {
  const { mesa, bib } = obtener();
  const tiene = habilidadesAuto(p, bib || {}).find((h) => h.auto.tipo === "escamas");
  return tiene ? { nombre: tiene.nombre, libres: escamasLibres(p, mesa) } : { nombre: "", libres: [] };
}

function pendiente() {
  const { personajeId, personaje: p } = obtener();
  if (!personajeId || !p) return null;
  return tiradas.find((t) => t.tipo === "dano" && t.objetivo?.tipo === "personaje" && t.objetivo.id === personajeId
    && !t.aplicado && t.respuestaArmadura == null && !respondidas.has(t.id)
    && nivel(p, Number(t.total)) > 0
    && (armaduraLibre(p) > 0 || escamasDe(p).libres.length > 0)
    && edad(t) < ESPERA_MS
    // Aparece cuando ya han caído los dados.
    && edad(t) > 1400) || null;
}

function calculo(p, t) {
  const sel = elegidas.get(t.id) || new Set();
  const { libres } = escamasDe(p);
  const resta = libres.filter((x) => sel.has(x.indice)).reduce((s, x) => s + x.valor, 0);
  const dano = Math.max(0, Number(t.total) - resta);
  let n = nivel(p, dano);
  const usaArm = !!conArmadura.get(t.id) && n > 0 && armaduraLibre(p) > 0;
  if (usaArm) n -= 1;
  return { resta, dano, n, usaArm, sel };
}

function pintar() {
  const t = pendiente();
  if (!t) { caja.classList.add("oculto"); return; }
  const { personaje: p } = obtener();
  const quedan = Math.max(0, Math.ceil((ESPERA_MS - edad(t)) / 1000));
  const libres = armaduraLibre(p);
  const esc = escamasDe(p);
  const c = calculo(p, t);
  const n0 = nivel(p, Number(t.total));
  caja.classList.remove("oculto");
  caja.innerHTML = `
    <p class="aviso-dano-titulo">${escapar(t.autor)} te hace <strong>${escapar(t.total)}</strong> de daño</p>
    <p class="aviso-dano-texto">Daño <strong>${NIVELES[n0]}</strong>: marcarías ${n0} de Vida. Elige cómo lo encajas:</p>
    ${esc.libres.length ? `<div class="escamas-chips"><span>${escapar(esc.nombre)} (resta al daño):</span>
      ${esc.libres.map((x) => `<button type="button" class="pequeno" data-escama="${x.indice}" aria-pressed="${c.sel.has(x.indice)}">−${x.valor}</button>`).join("")}</div>` : ""}
    ${libres > 0 ? `<div class="escamas-chips"><span>Armadura (te quedan ${libres}):</span>
      <button type="button" class="pequeno" data-armadura-toggle aria-pressed="${!!conArmadura.get(t.id)}">Gastar 1 (baja un nivel)</button></div>` : ""}
    <p class="resumen">Resultado: ${c.resta ? `${t.total} − ${c.resta} = ${c.dano} → ` : ""}daño <strong>${NIVELES[nivel(p, c.dano)]}</strong>${c.usaArm ? ` → con Armadura <strong>${NIVELES[c.n]}</strong>` : ""}: marcas <strong>${c.n}</strong> de Vida.</p>
    <div class="aviso-dano-botones">
      <button type="button" class="principal" data-confirmar="${escapar(t.id)}">Confirmar</button>
      <button type="button" data-nada="${escapar(t.id)}">No usar nada</button>
      <span class="suave mono">${quedan} s</span>
    </div>
    <div class="aviso-dano-tiempo"><span style="width:${(quedan / (ESPERA_MS / 1000)) * 100}%"></span></div>`;
}

async function responder(t, usar) {
  const { personaje: p, personajeId } = obtener();
  respondidas.add(t.id);
  pintar();
  const c = usar ? calculo(p, t) : { resta: 0, usaArm: false, sel: new Set() };
  try {
    // Las escamas gastadas se marcan en la ficha (las puede escribir el jugador).
    if (c.resta && p.escamas) {
      const usados = [...(p.escamas.usados || [])];
      c.sel.forEach((i) => { usados[i] = true; });
      await updateDoc(doc(db, "personajes", personajeId), { escamas: { ...p.escamas, usados } });
    }
    await updateDoc(doc(db, "tiradas", t.id), { respuestaArmadura: !!c.usaArm, respuestaEscamas: c.resta || 0 });
  } catch (err) {
    console.warn("No se ha podido enviar la respuesta", err);
  }
}

export function iniciarArmadura(obtenerDatos) {
  obtener = obtenerDatos;
  caja = document.createElement("div");
  caja.className = "aviso-dano oculto";
  caja.setAttribute("role", "alertdialog");
  caja.setAttribute("aria-label", "Recibes daño");
  document.body.append(caja);
  caja.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const t = pendiente();
    if (!t) return;
    if (b.dataset.escama !== undefined) {
      const sel = elegidas.get(t.id) || new Set();
      const i = Number(b.dataset.escama);
      if (sel.has(i)) sel.delete(i); else sel.add(i);
      elegidas.set(t.id, sel);
      pintar();
    } else if (b.dataset.armaduraToggle !== undefined) {
      conArmadura.set(t.id, !conArmadura.get(t.id));
      pintar();
    } else if (b.dataset.confirmar) responder(t, true);
    else if (b.dataset.nada) responder(t, false);
  });
  onSnapshot(query(collection(db, "tiradas"), orderBy("cuando", "desc"), limit(20)), (s) => {
    tiradas = [];
    s.forEach((d) => {
      tiradas.push({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) });
      if (!vistas.has(d.id)) { vistas.set(d.id, Date.now()); setTimeout(pintar, 1450); }
    });
    pintar();
  }, () => {});
  setInterval(pintar, 1000);
}

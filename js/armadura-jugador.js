// Cuando un adversario daña a tu personaje, eliges si gastas 1 de Armadura para bajar el daño
// un nivel. El panel del DJ lo aplica; si no contestas en 20 segundos, se aplica sin Armadura.
import { db, escapar } from "./firebase.js";
import {
  collection, doc, onSnapshot, updateDoc, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const ESPERA_MS = 20000;
const NIVELES = ["Nada", "Menor", "Mayor", "Severo"];
let obtener = () => ({});
let tiradas = [];
let caja = null;
let respondidas = new Set();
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

function pendiente() {
  const { personajeId, personaje: p } = obtener();
  if (!personajeId || !p) return null;
  const libres = (Number(p.valores?.armaduraMax) || 0) - (Number(p.recursos?.armadura) || 0);
  return tiradas.find((t) => t.tipo === "dano" && t.objetivo?.tipo === "personaje" && t.objetivo.id === personajeId
    && !t.aplicado && t.respuestaArmadura == null && !respondidas.has(t.id)
    && libres > 0 && nivel(p, Number(t.total)) > 0
    && edad(t) < ESPERA_MS
    // Aparece cuando ya han caído los dados.
    && edad(t) > 1400) || null;
}

function pintar() {
  const t = pendiente();
  if (!t) { caja.classList.add("oculto"); return; }
  const { personaje: p } = obtener();
  const n = nivel(p, Number(t.total));
  const quedan = Math.max(0, Math.ceil((ESPERA_MS - edad(t)) / 1000));
  const libres = (Number(p.valores?.armaduraMax) || 0) - (Number(p.recursos?.armadura) || 0);
  caja.classList.remove("oculto");
  caja.innerHTML = `
    <p class="aviso-dano-titulo">${escapar(t.autor)} te hace <strong>${escapar(t.total)}</strong> de daño</p>
    <p class="aviso-dano-texto">Daño <strong>${NIVELES[n]}</strong>: marcarías ${n} de Vida. Si gastas 1 de Armadura (te quedan ${libres}), baja a <strong>${NIVELES[n - 1]}</strong> y marcas ${n - 1}.</p>
    <div class="aviso-dano-botones">
      <button type="button" class="principal" data-armadura="si" data-id="${escapar(t.id)}">Gastar 1 de Armadura</button>
      <button type="button" data-armadura="no" data-id="${escapar(t.id)}">No gastar</button>
      <span class="suave mono">${quedan} s</span>
    </div>
    <div class="aviso-dano-tiempo"><span style="width:${(quedan / (ESPERA_MS / 1000)) * 100}%"></span></div>`;
}

export function iniciarArmadura(obtenerDatos) {
  obtener = obtenerDatos;
  caja = document.createElement("div");
  caja.className = "aviso-dano oculto";
  caja.setAttribute("role", "alertdialog");
  caja.setAttribute("aria-label", "Recibes daño");
  document.body.append(caja);
  caja.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-armadura]");
    if (!b) return;
    respondidas.add(b.dataset.id);
    pintar();
    try {
      await updateDoc(doc(db, "tiradas", b.dataset.id), { respuestaArmadura: b.dataset.armadura === "si" });
    } catch (err) {
      console.warn("No se ha podido enviar la respuesta", err);
    }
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

// NPCs: todos los que no son jugadores, con ficha de combate o sin ella, viven en la colección «adversarios»
// y salen en Personajes › NPCs.
//   quien, foto        quién es en una línea y su retrato entero (retrato es la cara, para la Mesa).
//   npcId              el id que usan las escenas para sacar su foto ({ tipo: "npc", npcId }).
// Un NPC puede no tener ficha de combate (vida vacía): entonces no se ofrece para meterlo en la mesa.
import { db } from "./firebase.js";
import { doc, getDoc, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const tieneFicha = (a) => a?.vida != null;

// Alguien con nombre propio («quién es»), no un enemigo genérico del manual.
export const esPersona = (a) => !!(a?.npcId || a?.quien);

// Como lo ven las escenas.
export const comoNpc = (id, a) => ({ id: a.npcId || id, nombre: a.nombre, descripcion: a.quien || a.descripcion || "", imagen: a.foto || a.retrato || "" });
export const buscarNpc = (adversarios, npcId) => {
  const e = Object.entries(adversarios).find(([id, a]) => id === npcId || a.npcId === npcId);
  return e ? comoNpc(...e) : null;
};

/* ---------- traslado ---------- */
// Antes los NPCs estaban en dj/objetos, y los 24 de la baraja del one-shot además en un cajón de Combates.
// Se hace una vez, en una sola transacción: junta cada NPC con su ficha, lo quita de Objetos y borra el cajón
// solo si está tal como se creó.
const CAJON = "ev-p0-baraja";
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

function cajonIntacto(ev, paquete) {
  const { actualizado, ...hay } = ev;
  const { id, ...c } = paquete.cajones[0];
  const fichas = Object.fromEntries(paquete.adversarios.map(({ id: x, ...d }) => [x, { ...d, origen: "propio", editado: false }]));
  return canon(hay) === canon({ ...c, adversarios: c.adversarios.map((a) => ({ ...a, datos: fichas[a.advId] })) });
}

export async function trasladarNpcs() {
  const refObjetos = doc(db, "dj", "objetos"), refCajon = doc(db, "eventos", CAJON);
  const [o, c] = await Promise.all([getDoc(refObjetos), getDoc(refCajon)]);
  if (!c.exists() && !((o.exists() && o.data().lista) || []).some((x) => x.clase === "npc")) return;
  const paquete = await (await fetch("datos/personajes-oneshot.json", { cache: "no-store" })).json();
  await runTransaction(db, async (t) => {
    const objetos = await t.get(refObjetos), cajon = await t.get(refCajon);
    const lista = (objetos.exists() && objetos.data().lista) || [];
    const npcs = lista.filter((x) => x.clase === "npc");
    const deBaraja = paquete.adversarios.map((a) => a.id);
    const destino = (n) => { const a = n.id.replace(/^npc-p0-/, "adv-p0-baraja-"); return deBaraja.includes(a) ? a : n.id; };
    const ids = [...new Set(npcs.map(destino))];
    const hay = Object.fromEntries(await Promise.all(ids.map(async (id) => { const s = await t.get(doc(db, "adversarios", id)); return [id, s.exists() ? s.data() : null]; })));
    const cambios = {};
    for (const n of npcs) {
      const id = destino(n), original = paquete.npcs.find((x) => x.id === n.id);
      const x = { npcId: n.id, quien: n.descripcion || "", foto: n.imagen || "" };
      // Lo que se haya cambiado en Objetos manda sobre lo que venía puesto.
      if (!hay[id]) Object.assign(x, { nombre: n.nombre, retrato: n.imagen || "", clase: "", tier: 1, rasgos: [], tipo: "adversario", origen: "propio", editado: false });
      else if (original) { if (n.nombre !== original.nombre) x.nombre = n.nombre; if (n.imagen && n.imagen !== original.imagen) x.retrato = n.imagen; }
      cambios[id] = x;
    }
    for (const [id, x] of Object.entries(cambios)) t.set(doc(db, "adversarios", id), { ...x, actualizado: serverTimestamp() }, { merge: true });
    if (npcs.length) t.update(refObjetos, { lista: lista.filter((x) => x.clase !== "npc") });
    if (cajon.exists() && cajonIntacto(cajon.data(), paquete)) t.delete(refCajon);
  });
}

// Utilidades compartidas por el panel del DJ y la pantalla del jugador:
// historial, recursos y descripción de solicitudes de cambio.
import { db, escapar } from "./firebase.js";
import { RASGOS_PJ } from "./biblioteca.js";
import { valoresDe } from "./equipo.js";
import {
  collection, addDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const CLAVES_RASGOS = ["agilidad", "fuerza", "destreza", "instinto", "presencia", "conocimiento"];

export const RECURSOS = {
  vida: { nombre: "Vida", color: "#FF9C90", max: (p) => p.valores?.vidaMax },
  estres: { nombre: "Estrés", color: "#7DD3FC", max: (p) => p.valores?.estresMax },
  esperanza: { nombre: "Esperanza", color: "#F2B544", max: () => 6 },
  armadura: { nombre: "Armadura", color: "#C3CBD5", max: (p) => valoresDe(p).armaduraMax }
};

export function valorRecurso(p, clave) {
  const r = p.recursos || {};
  if (clave === "esperanza") return r.esperanza ?? 2;
  return r[clave] || 0;
}

// Texto del historial para un cambio de recurso.
export function textoRecurso(clave, antes, despues) {
  const nombre = RECURSOS[clave].nombre;
  if (clave === "esperanza") {
    const d = despues - antes;
    return d > 0 ? `Gana ${d} de Esperanza (${antes} → ${despues})` : `Gasta ${-d} de Esperanza (${antes} → ${despues})`;
  }
  const d = despues - antes;
  return d > 0 ? `Marca ${d} de ${nombre} (${antes} → ${despues})` : `Recupera ${-d} de ${nombre} (${antes} → ${despues})`;
}

export async function registrar({ personajeId, personajeNombre, jugadorUid, autor, texto }) {
  try {
    await addDoc(collection(db, "historial"), {
      personajeId, personajeNombre: personajeNombre || "", jugadorUid: jugadorUid || "",
      autor, texto, cuando: serverTimestamp()
    });
  } catch (e) {
    // El historial nunca debe impedir el cambio principal.
    console.warn("No se ha podido registrar en el historial", e);
  }
}

export function fechaDe(valor) {
  if (valor && typeof valor.toDate === "function") return valor.toDate();
  if (valor instanceof Date) return valor;
  return new Date();
}

export function formatearFecha(valor) {
  const f = fechaDe(valor);
  return f.toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function ordenarPorFecha(lista, campo) {
  return lista.sort((a, b) => fechaDe(b[campo]) - fechaDe(a[campo]));
}

function signo(n) {
  const v = Number(n) || 0;
  return v > 0 ? `+${v}` : String(v);
}

function listaNombres(lista, clave = "nombre") {
  return (lista || []).map((x) => x[clave]).filter(Boolean).join(", ") || "ninguna";
}

// Convierte una solicitud en líneas legibles «antes → después».
export function describirCambios(cambios, actual, bib) {
  const lineas = [];
  const nombreCarta = (id) => bib[id]?.nombre || id;
  for (const [campo, nuevo] of Object.entries(cambios || {})) {
    const viejo = actual?.[campo];
    if (campo === "nivel") lineas.push(`Nivel: ${viejo ?? "—"} → ${nuevo}`);
    else if (campo === "subclaseId") lineas.push(`Subclase: ${bib[viejo]?.nombre || "—"} → ${bib[nuevo]?.nombre || "—"}`);
    else if (campo === "rasgos") {
      CLAVES_RASGOS.forEach((k, i) => {
        if (Number(viejo?.[k] || 0) !== Number(nuevo?.[k] || 0)) {
          lineas.push(`${RASGOS_PJ[i]}: ${signo(viejo?.[k])} → ${signo(nuevo?.[k])}`);
        }
      });
    } else if (campo === "cartas") {
      const antes = new Set(viejo || []);
      const despues = new Set(nuevo || []);
      for (const id of despues) if (!antes.has(id)) lineas.push(`Añade la carta ${nombreCarta(id)}`);
      for (const id of antes) if (!despues.has(id)) lineas.push(`Quita la carta ${nombreCarta(id)}`);
    } else if (campo === "experiencias") {
      const fmt = (l) => (l || []).map((x) => `${x.nombre} ${signo(x.bonus)}`).join(", ") || "ninguna";
      lineas.push(`Experiencias: ${fmt(viejo)} → ${fmt(nuevo)}`);
    } else if (campo === "armas") {
      lineas.push(`Armas: ${listaNombres(viejo)} → ${listaNombres(nuevo)}`);
    } else if (campo === "armadura") {
      const fmt = (a) => (a?.nombre ? `${a.nombre} (${a.umbralMayor || 0}/${a.umbralGrave || 0}, puntuación ${a.puntuacion || 0})` : "sin armadura");
      lineas.push(`Armadura: ${fmt(viejo)} → ${fmt(nuevo)}`);
    } else {
      lineas.push(`${campo}: cambiado`);
    }
  }
  return lineas;
}

export function htmlCambios(cambios, actual, bib) {
  const lineas = describirCambios(cambios, actual, bib);
  return lineas.length
    ? `<ul class="cambios">${lineas.map((l) => `<li>${escapar(l)}</li>`).join("")}</ul>`
    : '<p class="suave" style="margin:0;font-size:13px">Sin cambios.</p>';
}

// Rasgos que el personaje hereda de su clase, subclase, ascendencia y comunidad,
// aplicando las versiones personalizadas (sustituciones) de esa ficha.
export function rasgosHeredados(p, bib) {
  const lista = [];
  const clase = bib[p.claseId];
  const sub = bib[p.subclaseId];
  const com = bib[p.comunidadId];
  const anadir = (origenId, r, origen) => {
    const clave = `${origenId}|${r.nombre}`;
    const s = p.sustituciones?.[clave];
    lista.push({
      clave, origen, nombreOriginal: r.nombre, textoOriginal: r.texto,
      nombre: s?.nombre || r.nombre, texto: s?.texto || r.texto, sustituido: !!s,
      auto: s?.auto || r.auto || null
    });
  };
  if (clase?.rasgoEsperanza?.nombre) anadir(p.claseId, clase.rasgoEsperanza, `${clase.nombre} · rasgo de Esperanza`);
  for (const r of clase?.rasgos || []) anadir(p.claseId, r, clase.nombre);
  for (const r of sub?.rasgos || []) anadir(p.subclaseId, r, sub.nombre);
  for (const x of p.rasgosAscendencia || []) {
    const r = (bib[x.asc]?.rasgos || []).find((y) => y.nombre === x.nombre);
    if (r) anadir(x.asc, r, bib[x.asc].nombre);
  }
  for (const r of com?.rasgos || []) anadir(p.comunidadId, r, com.nombre);
  return lista;
}

export const ESTADOS = {
  pendiente: { texto: "PENDIENTE", color: "#F2B544" },
  aprobada: { texto: "APROBADA", color: "#86EFAC" },
  rechazada: { texto: "RECHAZADA", color: "#FF9C90" },
  cancelada: { texto: "CANCELADA", color: "#9AA5B1" }
};

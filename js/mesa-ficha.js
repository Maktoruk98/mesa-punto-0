// La Mesa › Ficha: tu personaje para leer, ordenado por de dónde viene cada cosa.
// Un grupo a la vez (rasgos, Esperanza, herencia, clase, subclase, cartas, armas) y cada habilidad plegada.
// Las cartas se pasan aquí a la reserva y se recuperan: cuesta Estrés salvo que el DJ abra el cambio de cartas.
import { db, escapar, formatearTexto } from "./firebase.js";
import { RASGOS_PJ } from "./biblioteca.js";
import { CLAVES_RASGOS, registrar } from "./comun.js";
import { valoresDe } from "./equipo.js";
import { habilidadesDe, cartasActivas, GRUPOS, USOS, MAX_CARTAS } from "./habilidades.js";
import { esCartaTarot } from "./tarot.js";
import {
  registrarCapa, raizCapa, cabeza, abrirDialogo, cerrarDialogo, refrescarCapa, anunciarEnMesa, errorEnCapa
} from "./mesa-capas.js";
import { doc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let grupo = "rasgos";
const abiertas = new Set();

const signo = (n) => { const v = Number(n) || 0; return v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0"; };
const cambioAbierto = (ctx) => !!ctx.mesa?.cambioCartas;

export const etiquetaUso = (h) => `<span class="mj-uso ${h.uso}">${USOS[h.uso]}</span>`;

export function lineaCoste(h) {
  return [h.coste, !h.coste && h.opcional ? "Coste en el texto" : "", h.frecuencia].filter(Boolean).join(" · ");
}

function htmlHabilidad(h, ctx) {
  const abierta = abiertas.has(h.clave);
  const coste = lineaCoste(h);
  const botones = [];
  if (ctx.soyDJ) { /* el DJ consulta: no usa las habilidades de otro */ }
  else if (h.uso !== "pasiva" && !h.reserva) {
    botones.push(`<button type="button" class="mj-boton-fino si" data-accion="usar-habilidad" data-clave="${escapar(h.clave)}" ${h.lista.ok ? "" : "disabled"}>Usarla</button>`);
  }
  if (!ctx.soyDJ && esCartaTarot(h.nombre)) botones.push('<button type="button" class="mj-boton-fino" data-accion="tarot">Echar las cartas</button>');
  if (!ctx.soyDJ && h.dominio && !h.bloqueo) {
    if (h.reserva) {
      const precio = cambioAbierto(ctx) ? "gratis" : h.recuperar ? `${h.recuperar} de Estrés` : "sin coste";
      botones.push(`<button type="button" class="mj-boton-fino si" data-accion="recuperar-carta" data-id="${escapar(h.carta)}">Recuperar, ${precio}</button>`);
    } else {
      botones.push(`<button type="button" class="mj-boton-fino" data-accion="reservar-carta" data-id="${escapar(h.carta)}">Pasar a la reserva</button>`);
    }
  }
  return `<details class="mj-hab ${h.reserva || h.bloqueo ? "apagada" : ""}" data-clave="${escapar(h.clave)}" ${abierta ? "open" : ""}>
    <summary><span class="mj-hab-nombre">${escapar(h.nombre)}</span>${h.aplicada ? '<span class="mj-hab-nota">Ya sumada</span>' : ""}${coste ? `<span class="mj-hab-coste ${h.coste ? "paga" : ""}">${escapar(coste)}</span>` : ""}${h.bloqueo ? `<span class="mj-tira" data-color="${escapar(h.bloqueo.color || "rojo")}">${escapar(h.bloqueo.motivo)}</span>` : ""}${etiquetaUso(h)}</summary>
    <div class="mj-hab-cuerpo"><p class="mj-hab-origen">${escapar(h.origen)}</p>${formatearTexto(h.texto)}
      ${h.uso !== "pasiva" && !h.lista.ok && !h.reserva && !h.bloqueo ? `<p class="mj-hab-falta">${escapar(h.lista.motivo)}.</p>` : ""}
      ${botones.length ? `<div class="mj-fila-botones">${botones.join("")}</div>` : ""}</div>
  </details>`;
}

function htmlRasgos(p) {
  const v = valoresDe(p);
  const exps = (p.experiencias || []).filter((x) => x.nombre);
  return `<dl class="mj-rasgos">${CLAVES_RASGOS.map((k, i) => `<div><dt>${escapar(RASGOS_PJ[i])}</dt><dd>${signo(p.rasgos?.[k])}</dd></div>`).join("")}</dl>
    <dl class="mj-linea-datos">
      <div><dt>Evasión</dt><dd>${escapar(v.evasion ?? "—")}</dd></div><div><dt>Umbral mayor</dt><dd>${escapar(v.umbralMayor ?? "—")}</dd></div>
      <div><dt>Umbral severo</dt><dd>${escapar(v.umbralGrave ?? "—")}</dd></div><div><dt>Competencia</dt><dd>${escapar(p.competencia || 1)}</dd></div>
    </dl>
    <h3>Experiencias</h3>
    ${exps.length ? `<ul class="mj-exps">${exps.map((x) => `<li><span>${escapar(x.nombre)}</span><b>${signo(x.bonus)}</b></li>`).join("")}</ul><p class="mj-suave">Gasta 1 de Esperanza para sumar una a tu tirada.</p>` : '<p class="mj-suave">Todavía no tiene experiencias.</p>'}`;
}

function htmlGrupo(id, ctx, habs) {
  const p = ctx.personaje;
  if (id === "rasgos") return htmlRasgos(p);
  const suyas = habs.filter((h) => h.grupo === id);
  if (id === "cartas") {
    const activas = suyas.filter((h) => !h.reserva);
    const reserva = suyas.filter((h) => h.reserva);
    const n = cartasActivas(p, ctx.bib).length;
    return `<p class="mj-suave">${n} de ${MAX_CARTAS} cartas de dominio activas.${cambioAbierto(ctx) ? ' <strong class="mj-abierto">Cambio de cartas abierto: ahora es gratis.</strong>' : ""}</p>
      ${activas.map((h) => htmlHabilidad(h, ctx)).join("")}
      ${reserva.length ? `<h3>En la reserva</h3>${reserva.map((h) => htmlHabilidad(h, ctx)).join("")}` : ""}`;
  }
  if (id === "armas") {
    const por = new Map();
    suyas.forEach((h) => por.set(h.origen, [...(por.get(h.origen) || []), h]));
    return [...por].map(([arma, lista]) => `<h3>${escapar(arma)}</h3>${lista.map((h) => htmlHabilidad(h, ctx)).join("")}`).join("");
  }
  return suyas.map((h) => htmlHabilidad(h, ctx)).join("");
}

function pintar(ctx) {
  const p = ctx.personaje;
  const habs = habilidadesDe(p, ctx.bib);
  const grupos = [["rasgos", "Rasgos y experiencias"], ...GRUPOS.filter(([id]) => habs.some((h) => h.grupo === id))];
  if (!grupos.some(([id]) => id === grupo)) grupo = "rasgos";
  const linea = [ctx.bib[p.claseId]?.nombre, ctx.bib[p.subclaseId]?.nombre, `Nivel ${p.nivel || 1}`].filter(Boolean).join(" · ");
  return `${cabeza(`Ficha de ${p.nombre || ""}`, linea)}
    <div class="mj-ficha">
      <nav class="mj-indice" aria-label="Partes de la ficha">${grupos.map(([id, t]) => {
        const n = habs.filter((h) => h.grupo === id).length;
        return `<button type="button" data-accion="ver-grupo" data-grupo="${id}" aria-current="${id === grupo}"><span>${t}</span>${n ? `<small>${n}</small>` : ""}</button>`;
      }).join("")}</nav>
      <section class="mj-ficha-hoja" aria-live="polite"><h2>${grupos.find(([id]) => id === grupo)[1]}</h2>${htmlGrupo(grupo, ctx, habs)}<p class="mj-error-mini" data-error></p></section>
    </div>`;
}

async function guardarReserva(ctx, reserva, texto) {
  try {
    await updateDoc(doc(db, "personajes", ctx.personajeId), { reserva, actualizado: serverTimestamp() });
    registrar({ personajeId: ctx.personajeId, personajeNombre: ctx.personaje?.nombre, jugadorUid: ctx.uid, autor: ctx.usuario, texto });
    anunciarEnMesa(ctx, texto.charAt(0).toLowerCase() + texto.slice(1));
    cerrarDialogo();
  } catch { errorEnCapa("No se ha podido cambiar la carta. Avisa a tu DJ."); }
}

// Recuperar una carta: si ya hay cinco activas, otra tiene que pasar a la reserva.
function recuperar(ctx, id, sale = null) {
  const p = ctx.personaje;
  const c = habilidadesDe(p, ctx.bib).find((h) => h.carta === id);
  if (!c?.reserva) return;
  const activas = cartasActivas(p, ctx.bib);
  const coste = cambioAbierto(ctx) ? 0 : c.recuperar;
  const recursos = p.recursos || {};
  const libre = (Number(valoresDe(p).estresMax) || 6) - (Number(recursos.estres) || 0);
  if (activas.length >= MAX_CARTAS && !sale) {
    return abrirDialogo(`<h2>Ya tienes ${MAX_CARTAS} cartas activas</h2><p class="texto-carta">¿Cuál pasa a la reserva para recuperar ${escapar(c.nombre)}?</p>
      <div class="mj-lista-botones">${activas.map((h) => `<button type="button" class="mj-boton-fino" data-accion="recuperar-carta" data-id="${escapar(id)}" data-sale="${escapar(h.carta)}">${escapar(h.nombre)}</button>`).join("")}</div>
      <button type="button" class="mj-boton-fino" data-cerrar-dialogo>Cancelar</button>`);
  }
  const s = sale ? ctx.bib[sale]?.nombre : "";
  abrirDialogo(`<h2>Recuperar ${escapar(c.nombre)}</h2>
    <p class="texto-carta">${coste ? `Márcate <strong>${coste} de Estrés</strong> en tu ficha.${libre < coste ? ` Solo te queda${libre === 1 ? "" : "n"} ${libre}.` : ""}` : "No cuesta nada."}${s ? ` ${escapar(s)} pasa a la reserva.` : ""}</p>
    <div class="mj-fila dos"><button type="button" class="mj-boton-fino si" data-accion="confirmar-recuperar" data-id="${escapar(id)}" data-sale="${escapar(sale || "")}" data-coste="${coste}" ${libre < coste ? "disabled" : ""}>Recuperarla</button>
    <button type="button" class="mj-boton-fino" data-cerrar-dialogo>Cancelar</button></div>`);
}

registrarCapa("ficha", {
  pintar,
  acciones: {
    "ver-grupo": (b) => { grupo = b.dataset.grupo; refrescarCapa(); raizCapa().querySelector(`[data-grupo="${grupo}"]`)?.focus(); },
    "recuperar-carta": (b, ctx) => recuperar(ctx, b.dataset.id, b.dataset.sale || null),
    "confirmar-recuperar": (b, ctx) => {
      const { id, sale, coste } = b.dataset;
      const reserva = (ctx.personaje.reserva || []).filter((x) => x !== id);
      if (sale) reserva.push(sale);
      guardarReserva(ctx, reserva, `Recupera ${ctx.bib[id]?.nombre}${sale ? ` y guarda ${ctx.bib[sale]?.nombre}` : ""}${Number(coste) ? ` (${coste} de Estrés)` : ""}`);
    },
    "reservar-carta": (b, ctx) => guardarReserva(ctx, [...(ctx.personaje.reserva || []), b.dataset.id], `Pasa ${ctx.bib[b.dataset.id]?.nombre} a la reserva`)
  },
  alPlegar: (d) => { if (d.open) abiertas.add(d.dataset.clave); else abiertas.delete(d.dataset.clave); }
});
export function abrirFichaEn(id) { grupo = id; }

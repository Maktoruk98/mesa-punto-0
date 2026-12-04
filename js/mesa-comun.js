// La mesa como lobby: piezas comunes al panel del DJ y a la pantalla del jugador.
// - mesa/estado: { abierta, abiertaEn, cerradaEn, djLatido } — solo lo escribe el DJ.
// - presencia/{uid}: { enMesa, latido, entrada, usuario, personajeId, carta } — cada jugador el suyo.
// La "carta" es la parte pública del personaje (nombre, clase, retrato y recursos),
// para que los demás la vean sin poder leer la ficha completa.
import { escapar } from "./firebase.js";
import { RECURSOS, valorRecurso } from "./comun.js";

// Cada cuánto se avisa de que sigues ahí, y cuánto silencio hace falta para darte por ido.
// Con la pestaña en segundo plano el navegador puede retrasar el aviso hasta un minuto.
export const LATIDO_MS = 30000;
export const AUSENTE_MS = 100000;

const ICONOS = {
  vida: "M12 20.5l-1.2-1.1C5.4 14.5 2 11.4 2 7.6 2 4.5 4.4 2 7.5 2c1.7 0 3.4.8 4.5 2.1C13.1 2.8 14.8 2 16.5 2 19.6 2 22 4.5 22 7.6c0 3.8-3.4 6.9-8.8 11.8L12 20.5z",
  estres: "M13 2L4 14h7l-1 8 9-12h-7l1-8z",
  esperanza: "M12 2l2.6 6.9L22 12l-7.4 3.1L12 22l-2.6-6.9L2 12l7.4-3.1z",
  armadura: "M12 2l8 3v6c0 5-3.4 9.3-8 11-4.6-1.7-8-6-8-11V5l8-3z"
};

// En Vida y Armadura se marcan casillas al perderlas: el icono lleno es lo que queda.
// En Estrés y Esperanza el icono lleno es lo que tienes marcado.
const LLENO_ES_RESTANTE = { vida: true, armadura: true, estres: false, esperanza: false };

export function cartaDesdePersonaje(p, bib = {}) {
  const clase = bib[p.claseId]?.nombre;
  const recursos = {};
  const max = {};
  for (const clave of Object.keys(RECURSOS)) {
    recursos[clave] = valorRecurso(p, clave);
    max[clave] = Number(RECURSOS[clave].max(p)) || 0;
  }
  return {
    nombre: p.nombre || "Sin nombre",
    linea: [clase, `Nivel ${p.nivel || 1}`].filter(Boolean).join(" · "),
    retrato: p.retrato || "",
    recursos,
    max
  };
}

// Estado visual de la carta, pensado para las futuras animaciones por personaje.
export function estadoCarta(carta) {
  const marcada = Number(carta?.recursos?.vida) || 0;
  const max = Number(carta?.max?.vida) || 0;
  if (!max) return "base";
  if (marcada >= max) return "caido";
  if (max - marcada <= Math.ceil(max / 3)) return "malherido";
  return "base";
}

const ETIQUETA_ESTADO = { malherido: "Malherido", caido: "Caído" };

function iconos(clave, carta) {
  const max = Number(carta.max?.[clave]) || 0;
  const valor = Number(carta.recursos?.[clave]) || 0;
  const llenos = LLENO_ES_RESTANTE[clave] ? max - valor : valor;
  let html = "";
  for (let i = 0; i < max; i++) {
    html += `<svg viewBox="0 0 24 24" class="${i < llenos ? "lleno" : ""}" aria-hidden="true"><path d="${ICONOS[clave]}"/></svg>`;
  }
  return html;
}

function textoRecurso(clave, carta) {
  const max = Number(carta.max?.[clave]) || 0;
  const valor = Number(carta.recursos?.[clave]) || 0;
  return LLENO_ES_RESTANTE[clave] ? `${max - valor}/${max}` : `${valor}/${max}`;
}

// HTML interior de una carta de la mesa. `controles(clave)` añade botones al final de cada línea (DJ).
export function htmlCarta(carta, { propia = false, controles = null, pie = "" } = {}) {
  const estado = estadoCarta(carta);
  const inicial = escapar((carta.nombre || "?").trim().charAt(0).toUpperCase());
  return `
    <div class="carta-mesa-visual">
      ${carta.retrato ? `<img src="${escapar(carta.retrato)}" alt="">` : `<span class="carta-mesa-inicial">${inicial}</span>`}
      ${ETIQUETA_ESTADO[estado] ? `<span class="carta-mesa-estado">${ETIQUETA_ESTADO[estado]}</span>` : ""}
      ${propia ? '<span class="carta-mesa-tu">Tú</span>' : ""}
    </div>
    <div class="carta-mesa-cuerpo">
      <div class="carta-mesa-nombre">${escapar(carta.nombre)}</div>
      <div class="suave carta-mesa-linea">${escapar(carta.linea || "")}</div>
      ${Object.entries(RECURSOS).map(([clave, r]) => `
        <div class="carta-mesa-recurso" style="color:${r.color}" title="${r.nombre}">
          <span class="iconos">${iconos(clave, carta)}</span>
          <span class="mono suave cifra">${textoRecurso(clave, carta)}</span>
          ${controles ? controles(clave) : ""}
        </div>`).join("")}
      ${pie}
    </div>`;
}

// Pinta una rejilla de cartas conservando cada elemento entre repintados,
// para que las animaciones de golpe y curación no se corten.
// elementos: [{ clave, carta, propia, controles, pie }]
// opciones: html(e) para el interior, medida(e) = daño recibido (sube con cada golpe) y estado(e).
export function pintarRejillaCartas(contenedor, elementos, opciones = {}) {
  const html = opciones.html || ((e) => htmlCarta(e.carta, e));
  const medida = opciones.medida || ((e) => Number(e.carta.recursos?.vida) || 0);
  const estado = opciones.estado || ((e) => estadoCarta(e.carta));
  const clase = opciones.clase || "carta-mesa";
  const existentes = new Map([...contenedor.children].map((n) => [n.dataset.clave, n]));
  const vistos = new Set();
  elementos.forEach((e, indice) => {
    vistos.add(e.clave);
    let nodo = existentes.get(e.clave);
    const dano = medida(e);
    if (!nodo) {
      nodo = document.createElement("article");
      nodo.className = `${clase} entra`;
      nodo.dataset.clave = e.clave;
      nodo.dataset.dano = String(dano);
      setTimeout(() => nodo.classList.remove("entra"), 600);
    } else if (Number(nodo.dataset.dano) !== dano) {
      const efecto = dano > Number(nodo.dataset.dano) ? "golpe" : "cura";
      nodo.classList.remove("golpe", "cura", "entra");
      void nodo.offsetWidth; // reinicia la animación
      nodo.classList.add(efecto);
      nodo.dataset.dano = String(dano);
      clearTimeout(nodo._efecto);
      nodo._efecto = setTimeout(() => nodo.classList.remove(efecto), 1000);
    }
    nodo.dataset.estado = estado(e);
    nodo.classList.toggle("propia", !!e.propia);
    nodo.classList.toggle("oculta", !!e.oculta);
    // Solo se reescribe si algo ha cambiado, para que el retrato (o su animación) no parpadee,
    // y nunca mientras se está escribiendo dentro de la carta.
    const nuevo = html(e);
    const escribiendo = nodo.contains(document.activeElement) && document.activeElement.matches("input, textarea, select");
    if (nodo._html !== nuevo && !escribiendo) { nodo.innerHTML = nuevo; nodo._html = nuevo; }
    if (contenedor.children[indice] !== nodo) contenedor.insertBefore(nodo, contenedor.children[indice] || null);
  });
  for (const [clave, nodo] of existentes) if (!vistos.has(clave)) nodo.remove();
}

/* ---------- Adversarios en escena ---------- */

// Estados que se pueden poner a un adversario con un toque. Se pueden añadir otros a mano.
export const CONDICIONES = ["Oculto", "Inmovilizado", "Vulnerable", "Cautivado"];

// Nombre con número solo si hay más de uno del mismo tipo (o ya no es el primero).
export function nombreInstancia(inst, todas) {
  const iguales = todas.filter((x) => x.grupo === inst.grupo).length;
  return iguales > 1 || inst.numero > 1 ? `${inst.nombre} ${inst.numero}` : inst.nombre;
}

// Lo que ven los jugadores de un adversario: nombre, barra de vida sin números y estados.
export function htmlAdversarioPublico(e) {
  const a = e.adv;
  const pct = Math.max(0, Math.min(1, Number(a.restante ?? 1)));
  const nivel = a.derrotado ? "fuera" : pct <= 1 / 3 ? "baja" : pct <= 2 / 3 ? "media" : "alta";
  return `
    <div class="adv-mesa-cabeza">
      <span class="adv-mesa-nombre">${escapar(e.nombre)}</span>
      ${a.derrotado ? '<span class="adv-mesa-derrotado">Derrotado</span>' : ""}
    </div>
    <div class="adv-barra ${nivel}" role="img" aria-label="Vida de ${escapar(e.nombre)}"><span style="width:${(pct * 100).toFixed(1)}%"></span></div>
    ${(a.condiciones || []).length ? `<div class="adv-mesa-condiciones">${a.condiciones.map((c) => `<span>${escapar(c)}</span>`).join("")}</div>` : ""}`;
}

// Lleva la cuenta de cuándo se ha visto cambiar el latido de cada uno,
// con la hora de este ordenador, para no depender de que los relojes coincidan.
export function crearRastreador() {
  const visto = {};
  return {
    anotar(clave, latido) {
      const ms = latido && typeof latido.toMillis === "function" ? latido.toMillis() : null;
      const marca = ms ?? String(latido ?? "");
      const v = visto[clave];
      if (v && v.marca === marca) return;
      // La primera vez se fía de la hora del servidor; después, de cuándo llega el cambio.
      const ahora = Date.now();
      visto[clave] = { marca, local: !v && ms ? Math.min(ahora, ms) : ahora };
    },
    presente(clave) {
      const v = visto[clave];
      return !!v && Date.now() - v.local < AUSENTE_MS;
    },
    olvidar(clave) { delete visto[clave]; }
  };
}

export function fechaMs(valor) {
  return valor && typeof valor.toMillis === "function" ? valor.toMillis() : 0;
}

/* ---------- Miedo del DJ ---------- */
export const MIEDO_MAX = 12;

export function htmlMiedo(n) {
  const valor = Math.max(0, Math.min(MIEDO_MAX, Number(n) || 0));
  let puntos = "";
  for (let i = 0; i < MIEDO_MAX; i++) puntos += `<span class="${i < valor ? "lleno" : ""}"></span>`;
  return `<span class="etq">Miedo</span><span class="puntos" aria-hidden="true">${puntos}</span><strong>${valor}</strong>`;
}

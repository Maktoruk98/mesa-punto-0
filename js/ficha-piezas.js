// Las piezas con las que se ve y se toca una ficha en la Vista del DJ: la cabecera con el medallón,
// los números con − y +, los huecos del equipo y las habilidades con su texto a mano.
// Aquí solo se pinta; quien guarda y escucha es fichas.js.
import { escapar, formatearTexto } from "./firebase.js";
import { aroVida } from "./mesa-marco.js";
import { equipoDe, valoresDe, resumenArma, textoMod, claveArma, MAX_GUARDADAS } from "./equipo.js";
import { USOS, MAX_CARTAS } from "./habilidades.js";

const limpio = (t) => String(t || "").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/[*_]/g, "").replace(/\s+/g, " ").trim();

export function medallon(p, clase = "") {
  const max = Number(p.valores?.vidaMax) || 0;
  const queda = Math.max(0, max - (Number(p.recursos?.vida) || 0));
  return `<span class="fp-medalla ${clase}">${aroVida(queda, max || 1)}<img src="${escapar(p.retrato || "img/mesa/persona.webp")}" alt="" loading="lazy"></span>`;
}

// Lo que cambia de la cabecera mientras se edita.
export function cabeceraFicha(b, bib, usuario) {
  const v = valoresDe(b);
  const linea = [bib[b.claseId]?.nombre || "Sin clase", bib[b.subclaseId]?.nombre, `nivel ${Number(b.nivel) || 1}`].filter(Boolean).join(", ");
  const cifra = (t, n, icono = "") => `<div><dt>${t}</dt><dd>${icono ? `<span class="fp-icono ${icono}" aria-hidden="true"></span>` : ""}${escapar(n ?? "—")}</dd></div>`;
  return {
    medalla: medallon(b, "grande"),
    nombre: escapar(b.nombre || "Personaje sin nombre"),
    linea: `${escapar(linea)}<span>${usuario ? `Lo juega ${escapar(usuario)}` : "Sin jugador"}</span>`,
    cifras: cifra("Evasión", v.evasion) + cifra("Vida", v.vidaMax, "vida") + cifra("Estrés", v.estresMax, "estres") + cifra("Armadura", v.armaduraMax, "armadura") + cifra("Umbral mayor", v.umbralMayor) + cifra("Umbral severo", v.umbralGrave)
  };
}

// Un número que se puede escribir o mover con − y +.
export function numero(etiqueta, ruta, valor, { min = "", max = "", nota = "" } = {}) {
  const id = `n-${ruta.replace(/\W/g, "-")}`;
  return `<div class="fp-num"><label for="${id}">${etiqueta}</label><div class="fp-paso">
    <button type="button" data-paso="-1" tabindex="-1" aria-label="Bajar ${etiqueta}">−</button>
    <input id="${id}" data-campo="${ruta}" type="number" value="${escapar(valor ?? "")}" min="${min}" max="${max}" autocomplete="off">
    <button type="button" data-paso="1" tabindex="-1" aria-label="Subir ${etiqueta}">+</button></div>${nota}</div>`;
}

/* ---------- equipo ---------- */

// Los mismos huecos que ve el jugador en La Mesa. Al tocar uno lleno se edita; uno vacío crea el arma.
export function huecosEquipo(b, elegida) {
  const eq = equipoDe(b);
  const indice = (a) => b.armas.indexOf(a);
  const lleno = (titulo, a, nota = "") => `<button type="button" class="fp-hueco lleno" data-arma="${indice(a)}" aria-pressed="${indice(a) === elegida}">
    <small>${titulo}</small><strong>${escapar(a.nombre || "Arma nueva")}</strong><span>${escapar(resumenArma(a) || "Sin datos")}</span>${textoMod(a.mod) || nota ? `<em>${escapar([textoMod(a.mod), nota].filter(Boolean).join(", "))}</em>` : ""}</button>`;
  const vacio = (titulo, tipo, texto = "Vacío") => `<button type="button" class="fp-hueco" data-nueva-arma="${tipo}"><small>${titulo}</small><strong>${texto}</strong><span>Añadir</span></button>`;
  const ocupado = (titulo, texto) => `<div class="fp-hueco quieto"><small>${titulo}</small><strong>${texto}</strong></div>`;
  const dosManos = eq.manosLibres === 0 && eq.enMano.length === 1;
  const guardadas = eq.guardadas.map((a, i) => lleno(i < MAX_GUARDADAS ? `Guardada ${i + 1}` : "No le cabe", a));
  for (let i = guardadas.length; i < MAX_GUARDADAS; i++) guardadas.push(vacio(`Guardada ${i + 1}`, "principal"));
  const sinNombre = b.armas.filter((a) => !a.nombre);
  const aparte = [...eq.incorporadas.map((a) => lleno("Incorporada", a)), ...eq.confiscadas.map((a) => lleno("Bloqueada", a)), ...sinNombre.map((a) => lleno("Por rellenar", a))];
  const arm = b.armadura?.nombre ? b.armadura : null;
  return `<div class="fp-huecos">
    ${eq.principal ? lleno("En la mano, principal", eq.principal) : dosManos ? ocupado("En la mano, principal", "Las dos manos ocupadas") : vacio("En la mano, principal", "principal")}
    ${eq.secundaria ? lleno("En la mano, secundaria", eq.secundaria) : dosManos ? ocupado("En la mano, secundaria", "Las dos manos ocupadas") : vacio("En la mano, secundaria", "secundaria")}
    ${guardadas.join("")}
    <button type="button" class="fp-hueco ${arm ? "lleno" : ""}" data-ver-armadura><small>Armadura puesta</small><strong>${arm ? escapar(arm.nombre) : "Vacío"}</strong><span>${arm ? `Puntuación ${escapar(arm.puntuacion || 0)}, umbrales ${escapar(arm.umbralMayor || 0)} y ${escapar(arm.umbralGrave || 0)}` : "Añadir"}</span></button>
  </div>${aparte.length ? `<div class="fp-huecos aparte">${aparte.join("")}</div>` : ""}`;
}

/* ---------- cartas y habilidades ---------- */

// El texto completo está siempre a un toque, sin salir de la ficha.
export function textoPlegado(texto) {
  const t = limpio(texto);
  if (!t) return "";
  return `<details class="fp-texto"><summary><span>${escapar(t)}</span></summary><div>${formatearTexto(texto)}</div></details>`;
}

export function controlUso(h) {
  if (!h) return "";
  return `<div class="fp-uso"><select data-uso="${escapar(h.clave)}" aria-label="Cuándo se usa ${escapar(h.nombre)}">${Object.entries(USOS).map(([v, t]) => `<option value="${v}" ${h.uso === v ? "selected" : ""}>${t}</option>`).join("")}</select>
    <label><input type="checkbox" data-uso-mano="${escapar(h.clave)}" ${h.mano ? "checked" : ""}> Pide mano libre</label></div>`;
}

export function cuentaCartas(b, bib) {
  const n = b.cartas.filter((id) => bib[id]?.tipo === "dominio" && !(b.reserva || []).includes(id)).length;
  const r = b.cartas.filter((id) => (b.reserva || []).includes(id)).length;
  return `${n} de ${MAX_CARTAS} activas${r ? `, ${r} en reserva` : ""}`;
}

export { claveArma };

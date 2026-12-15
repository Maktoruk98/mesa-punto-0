// Carta personal de Nyx, «No te tires las cartas»: al empezar la sesión se echa 3 cartas.
// Cada carta sale de sumar 2d12 (de 2 a 24); si se repite una carta, esa tirada se repite.
// Las tres tiradas se animan a la vez, en triángulo, con los dados 3D de la mesa.
import { crearTablero } from "./dados3d.js";
import { escapar } from "./firebase.js";

// La guía del tarot de Larry: el número es directamente la suma de los 2d12.
export const ARCANOS = {
  2: ["II", "El Loco", "Inicio"],
  3: ["III", "El Mago", "Acción"],
  4: ["IV", "La Sacerdotisa", "Intuición"],
  5: ["V", "La Emperatriz", "Abundancia"],
  6: ["VI", "El Emperador", "Estructura"],
  7: ["VII", "El Sumo Sacerdote", "Tradición"],
  8: ["VIII", "Los Enamorados", "Elección"],
  9: ["IX", "El Carro", "Triunfo"],
  10: ["X", "La Fuerza", "Valentía"],
  11: ["XI", "El Ermitaño", "Introspección"],
  12: ["XII", "La Niebla", "Incertidumbre"],
  13: ["XIII", "La Rueda de la Fortuna", "Destino"],
  14: ["XIV", "La Justicia", "Equilibrio"],
  15: ["XV", "El Colgado", "Pausa"],
  16: ["XVI", "La Muerte", "Transformación"],
  17: ["XVII", "La Templanza", "Armonía"],
  18: ["XVIII", "El Diablo", "Atadura"],
  19: ["XIX", "La Torre", "Ruptura"],
  20: ["XX", "La Estrella", "Esperanza"],
  21: ["XXI", "La Luna", "Ilusión"],
  22: ["XXII", "El Sol", "Éxito"],
  23: ["XXIII", "El Juicio", "Despertar"],
  24: ["XXIV", "El Mundo", "Plenitud"]
};

// Desplegable «Guía del Tarot» con la lista completa.
export function htmlGuiaTarot() {
  const filas = Object.values(ARCANOS).map(([num, nombre, clave]) =>
    `<li><strong>${num}.</strong> ${escapar(nombre)}: ${escapar(clave)}${nombre === "La Niebla" ? ' <span class="suave">(Inventada)</span>' : ""}</li>`).join("");
  return `<details class="tarot-guia"><summary>Guía del Tarot</summary><ul>${filas}</ul></details>`;
}

export function esCartaTarot(nombre) {
  return String(nombre || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase() === "no te tires las cartas";
}

const d12 = () => 1 + Math.floor(Math.random() * 12);

// Tres cartas distintas. Guarda también las tiradas que salieron repetidas.
export function echarCartas() {
  const cartas = [];
  const repetidas = [];
  while (cartas.length < 3) {
    const dados = [d12(), d12()];
    const suma = dados[0] + dados[1];
    if (cartas.some((c) => c.suma === suma)) { repetidas.push({ dados, suma }); continue; }
    cartas.push({ dados, suma });
  }
  return { cartas, repetidas };
}

export function nombreArcano(suma) {
  const [num, nombre] = ARCANOS[suma];
  return `${num}. ${nombre}`;
}

// Vértices del triángulo: arriba en el centro, abajo a la izquierda y abajo a la derecha.
const VERTICES = [[0, -1.35], [-2.55, 1.25], [2.55, 1.25]];
const COLORES = ["#C9A86A", "#9B7FD1", "#6FB3A8"];

function htmlCartas(cartas, repetidas) {
  const tarjeta = (c, i) => {
    const [num, nombre, clave] = ARCANOS[c.suma];
    return `<div class="tarot-carta" style="--color:${COLORES[i]}">
      <div class="tarot-num">${num}</div>
      <div class="tarot-nombre">${escapar(nombre)}</div>
      <div class="tarot-clave">${escapar(clave)}</div>
      <div class="tarot-dados mono">${c.dados[0]} + ${c.dados[1]} = ${c.suma}</div>
    </div>`;
  };
  return `<div class="tarot-triangulo">
      <div class="tarot-fila">${tarjeta(cartas[0], 0)}</div>
      <div class="tarot-fila">${tarjeta(cartas[1], 1)}${tarjeta(cartas[2], 2)}</div>
    </div>
    ${repetidas.length ? `<p class="suave" style="font-size:12px;margin:6px 0 0;text-align:center">Repetida y vuelta a tirar: ${repetidas.map((r) => `${r.dados[0]} + ${r.dados[1]} = ${r.suma} (${escapar(ARCANOS[r.suma][1])})`).join(", ")}.</p>` : ""}`;
}

// Monta el desplegable: botón, tablero 3D y las tres cartas.
// alEchar(resultado) se llama con las cartas para apuntarlo en el registro de tiradas.
export function montarTarot(zona, { alEchar } = {}) {
  zona.innerHTML = `
    <div class="tarot">
      <button type="button" class="pequeno" data-tarot-echar>Echar las cartas</button>
      <div class="tarot-tablero" data-tarot-tablero></div>
      <div data-tarot-resultado></div>
    </div>`;
  const boton = zona.querySelector("[data-tarot-echar]");
  const hueco = zona.querySelector("[data-tarot-tablero]");
  const salida = zona.querySelector("[data-tarot-resultado]");
  let tablero = null;
  let promesa = null;

  boton.addEventListener("click", async () => {
    boton.disabled = true;
    salida.innerHTML = "";
    const { cartas, repetidas } = echarCartas();
    try {
      const ancho = Math.min(520, Math.max(280, zona.clientWidth || 520));
      promesa ||= crearTablero(hueco, { ancho, alto: Math.round(ancho * 0.62) });
      tablero ||= await promesa;
      const lista = [];
      cartas.forEach((c, i) => {
        const [x, z] = VERTICES[i];
        c.dados.forEach((valor, j) => lista.push({
          caras: 12, valor, color: COLORES[i], pos: [x + (j ? 0.72 : -0.72), 0, z], escala: 0.62,
          marca: j ? escapar(ARCANOS[c.suma][0]) : "", colorMarca: COLORES[i], marcaEn: [x, z]
        }));
      });
      await tablero.tirar(lista);
    } catch (e) {
      // Sin 3D (sin WebGL o sin conexión al CDN): solo el resultado.
      hueco.innerHTML = "";
    }
    salida.innerHTML = htmlCartas(cartas, repetidas);
    boton.disabled = false;
    boton.textContent = "Volver a echar las cartas";
    try { await alEchar?.({ cartas, repetidas }); } catch (e) { /* el registro no es imprescindible */ }
  });
}

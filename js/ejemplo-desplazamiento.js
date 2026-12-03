// Ejemplo visual animado de Desplazamiento (Leopol): el d8 de daño se vuelca
// hacia una cara vecina según el d8 de dirección.
import { VECINOS_D8, direccionDesplazamiento } from "./d8.js";

const ANCHO = 360;
const ALTO = 250;
const L = 112;                       // lado del triángulo
const H = L * Math.sqrt(3) / 2;      // altura
const CX = ANCHO / 2;
const CY = 2 * H / 3 + 28;           // centro de la cara de arriba

const P = {
  A: [CX, CY - 2 * H / 3],           // vértice superior de la cara de arriba
  B: [CX - L / 2, CY + H / 3],       // abajo a la izquierda
  D: [CX + L / 2, CY + H / 3],       // abajo a la derecha
  IZ: [CX - L, CY - 2 * H / 3],
  DE: [CX + L, CY - 2 * H / 3],
  AB: [CX, CY + 4 * H / 3]
};
const CARAS = {
  arriba: { puntos: [P.A, P.B, P.D], centro: [CX, CY] },
  izquierda: { puntos: [P.IZ, P.A, P.B], centro: [CX - L / 2, CY - H / 3], arista: [P.A, P.B] },
  derecha: { puntos: [P.A, P.DE, P.D], centro: [CX + L / 2, CY - H / 3], arista: [P.A, P.D] },
  abajo: { puntos: [P.B, P.D, P.AB], centro: [CX, CY + 2 * H / 3], arista: [P.B, P.D] }
};
const TEXTO_RANGO = { izquierda: "1-2", derecha: "3-4", abajo: "5-6" };
const sinMovimiento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function poligono(puntos) {
  return `polygon(${puntos.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(", ")})`;
}

export function crearEjemplo(contenedor) {
  let cara = 3;
  let ocupado = false;

  contenedor.innerHTML = `
    <div class="d8-ejemplo">
      <p class="d8-texto" data-estado aria-live="polite"></p>
      <div class="d8-escena" style="width:${ANCHO}px;height:${ALTO}px" role="img" aria-label="Cara de arriba del d8 de daño y sus tres caras vecinas">
        ${Object.keys(CARAS).map((k) => `<div class="d8-cara d8-${k}" data-cara="${k}" style="clip-path:${poligono(CARAS[k].puntos)}">
          <span class="d8-num" style="left:${CARAS[k].centro[0]}px;top:${CARAS[k].centro[1] + (k === "arriba" ? 0 : 12)}px"></span>
          ${k === "arriba" ? "" : `<span class="d8-etiqueta" style="left:${CARAS[k].centro[0]}px;top:${CARAS[k].centro[1] - 30}px">${k} · ${TEXTO_RANGO[k]}</span>`}
        </div>`).join("")}
        <svg class="d8-lineas" width="${ANCHO}" height="${ALTO}" aria-hidden="true">
          ${Object.values(CARAS).map((c) => `<polygon points="${c.puntos.map((p) => p.join(",")).join(" ")}" />`).join("")}
          <line data-arista x1="0" y1="0" x2="0" y2="0" />
        </svg>
      </div>
      <div class="d8-botones">
        <button type="button" class="pequeno" data-tirada="1">1-2 · izquierda</button>
        <button type="button" class="pequeno" data-tirada="3">3-4 · derecha</button>
        <button type="button" class="pequeno" data-tirada="5">5-6 · abajo</button>
        <button type="button" class="pequeno" data-tirada="7">7-8 · abajo y eliges</button>
        <button type="button" class="pequeno principal" data-azar>Tirar el d8 al azar</button>
      </div>
      <div class="d8-botones oculto" data-segundo>
        <span class="suave" style="font-size:13px">Segundo giro:</span>
        <button type="button" class="pequeno principal" data-giro="izquierda">Volcar a la izquierda</button>
        <button type="button" class="pequeno principal" data-giro="derecha">Volcar a la derecha</button>
      </div>
      <div class="d8-botones">
        <span class="suave" style="font-size:13px">El d8 de daño ha salido con un</span>
        <select data-inicial aria-label="Cara inicial del dado de daño">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option ${n === cara ? "selected" : ""}>${n}</option>`).join("")}</select>
      </div>
    </div>`;

  const $ = (sel) => contenedor.querySelector(sel);
  const estado = $("[data-estado]");

  function pintar() {
    const v = VECINOS_D8[cara];
    $(".d8-arriba .d8-num").textContent = cara;
    for (const k of ["izquierda", "derecha", "abajo"]) $(`.d8-${k} .d8-num`).textContent = v[k];
    contenedor.querySelectorAll(".d8-cara").forEach((el) => {
      el.getAnimations().forEach((a) => a.cancel());
      el.style.opacity = "";
    });
    $("[data-inicial]").value = String(cara);
  }

  function texto(html) { estado.innerHTML = html; }

  function botones(activos) {
    contenedor.querySelectorAll("[data-tirada],[data-azar],[data-inicial]").forEach((b) => { b.disabled = !activos; });
  }

  // Vuelca el dado hacia una dirección: la cara vecina se levanta y cae arriba.
  async function volcar(direccion) {
    const destino = CARAS[direccion];
    const nueva = VECINOS_D8[cara][direccion];
    const [p, q] = destino.arista;
    const largo = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const ux = (q[0] - p[0]) / largo;
    const uy = (q[1] - p[1]) / largo;
    const origen = `${p[0]}px ${p[1]}px`;
    const linea = $("[data-arista]");
    linea.setAttribute("x1", p[0]); linea.setAttribute("y1", p[1]);
    linea.setAttribute("x2", q[0]); linea.setAttribute("y2", q[1]);
    linea.classList.add("activa");
    $(".d8-escena").classList.add("animando");

    const vecina = $(`.d8-${direccion}`);
    const arriba = $(".d8-arriba");
    if (sinMovimiento()) {
      await esperar(300);
    } else {
      vecina.classList.add("resaltada");
      await esperar(500);
      // 1) La cara vecina se levanta sobre la arista común.
      vecina.style.transformOrigin = origen;
      await vecina.animate(
        [{ transform: `rotate3d(${ux}, ${uy}, 0, 0deg)` }, { transform: `rotate3d(${ux}, ${uy}, 0, 90deg)` }],
        { duration: 420, easing: "ease-in", fill: "forwards" }
      ).finished;
      vecina.style.opacity = "0";
      // 2) Cae sobre la posición de arriba, ya con su número.
      arriba.querySelector(".d8-num").textContent = nueva;
      arriba.style.transformOrigin = origen;
      await arriba.animate(
        [{ transform: `rotate3d(${ux}, ${uy}, 0, -90deg)` }, { transform: `rotate3d(${ux}, ${uy}, 0, 0deg)` }],
        { duration: 420, easing: "ease-out", fill: "forwards" }
      ).finished;
      vecina.classList.remove("resaltada");
    }
    linea.classList.remove("activa");
    $(".d8-escena").classList.remove("animando");
    cara = nueva;
    pintar();
    if (!sinMovimiento()) {
      for (const k of ["izquierda", "derecha", "abajo"]) {
        $(`.d8-${k}`).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
      }
    }
    return nueva;
  }

  async function jugar(tirada) {
    if (ocupado) return;
    ocupado = true;
    botones(false);
    const inicial = cara;
    const { direccion, eliges } = direccionDesplazamiento(tirada);
    texto(`El d8 de dirección saca un <strong>${tirada}</strong>: se vuelca hacia <strong>${direccion}</strong>${eliges ? " y luego eliges" : ""}.`);
    const tras = await volcar(direccion);
    if (eliges) {
      texto(`El ${inicial} se ha volcado hacia abajo y ahora arriba hay un <strong>${tras}</strong>. Elige el segundo giro, mirando desde el número nuevo.`);
      $("[data-segundo]").classList.remove("oculto");
      return; // espera a que el jugador elija
    }
    terminar(inicial, tras);
  }

  function terminar(inicial, final) {
    const cambio = final > inicial ? "sube" : final < inicial ? "baja" : "se queda igual";
    texto(`El ${inicial} pasa a <strong>${final}</strong> (${cambio}). Daño con los guanteletes: ${final} + 2 = <strong>${final + 2}</strong>.`);
    $("[data-segundo]").classList.add("oculto");
    botones(true);
    ocupado = false;
  }

  let inicialAntesDeElegir = null;
  contenedor.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.tirada) {
      inicialAntesDeElegir = cara;
      jugar(Number(b.dataset.tirada) + Math.floor(Math.random() * 2));
    } else if (b.hasAttribute("data-azar")) {
      inicialAntesDeElegir = cara;
      jugar(1 + Math.floor(Math.random() * 8));
    } else if (b.dataset.giro) {
      $("[data-segundo]").classList.add("oculto");
      const final = await volcar(b.dataset.giro);
      terminar(inicialAntesDeElegir, final);
    }
  });
  $("[data-inicial]").addEventListener("change", (e) => {
    if (ocupado) return;
    cara = Number(e.target.value);
    pintar();
    texto(`El d8 de daño muestra un <strong>${cara}</strong>. Debajo de cada cara vecina ves hacia dónde se vuelca y con qué resultado del d8 de dirección.`);
  });

  pintar();
  texto(`El d8 de daño muestra un <strong>${cara}</strong>. Debajo de cada cara vecina ves hacia dónde se vuelca y con qué resultado del d8 de dirección. Pulsa un rango o tira al azar.`);
}

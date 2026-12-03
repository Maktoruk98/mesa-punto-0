// Ejemplo visual en 3D de Desplazamiento.
// «Tirada completa»: se tira el daño (tantos d8 como la Competencia), se decide usar
// Desplazamiento, se tira el d8 de dirección y el dado elegido se vuelca.
// «Practicar un rango»: un solo d8 para ver cada dirección por separado.
// Usa three.js desde un CDN; si no carga, quien lo llama muestra el ejemplo plano.
import { VECINOS_D8, direccionDesplazamiento } from "./d8.js";

const URL_THREE = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
const ANCHO = 400;
const ALTO = 320;
const RANGOS = { izquierda: "1-2", derecha: "3-4", abajo: "5-6" };
const SIGNOS = { 1: [1, 1, 1], 2: [1, 1, -1], 3: [1, -1, 1], 4: [-1, 1, 1], 5: [1, -1, -1], 6: [-1, 1, -1], 7: [-1, -1, 1], 8: [-1, -1, -1] };
const GRIS = { vecina: 0x6B7789, resaltada: 0xB8C4D6, resto: 0x2A323D };
const sinMovimiento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const azar = (n) => 1 + Math.floor(Math.random() * n);

function texturaNumero(THREE, n) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#0D1015";
  g.font = "700 76px 'JetBrains Mono', ui-monospace, monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(n), 64, 70);
  if (n === 6) g.fillRect(40, 108, 48, 7); // para no confundir 6 con 9
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

// Un d8 (octaedro) con sus números. colorArriba es el color de la cara superior.
function crearDado(THREE, colorArriba) {
  const grupo = new THREE.Group();
  const caras = {};
  for (const [n, s] of Object.entries(SIGNOS)) {
    const vx = new THREE.Vector3(s[0], 0, 0);
    const vy = new THREE.Vector3(0, s[1], 0);
    const vz = new THREE.Vector3(0, 0, s[2]);
    const normal = new THREE.Vector3(...s).normalize();
    let [b, c] = [vy, vz];
    if (new THREE.Vector3().subVectors(b, vx).cross(new THREE.Vector3().subVectors(c, vx)).dot(normal) < 0) [b, c] = [c, b];
    const geo = new THREE.BufferGeometry().setFromPoints([vx, b, c]);
    geo.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ color: GRIS.resto, roughness: 0.55, metalness: 0.05, flatShading: true });
    grupo.add(new THREE.Mesh(geo, material));
    grupo.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x0D1015 })));
    const centro = new THREE.Vector3().add(vx).add(b).add(c).divideScalar(3);
    const arribaNum = new THREE.Vector3().subVectors(vx, centro).projectOnPlane(normal).normalize();
    const derechaNum = new THREE.Vector3().crossVectors(arribaNum, normal);
    const etiqueta = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.5),
      new THREE.MeshBasicMaterial({ map: texturaNumero(THREE, Number(n)), transparent: true })
    );
    etiqueta.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(derechaNum, arribaNum, normal));
    etiqueta.position.copy(centro).addScaledVector(normal, 0.01).addScaledVector(arribaNum, -0.04);
    grupo.add(etiqueta);
    caras[n] = { normal, apex: vx, vertices: [vx, b, c], centro, material };
  }
  const dado = { grupo, caras, valor: 1, colorArriba };

  // Orientación en la que la cara n queda arriba con su número derecho.
  dado.orientacion = (n) => {
    const c = caras[n];
    const a = new THREE.Vector3().subVectors(c.apex, c.centro).normalize();
    const origen = new THREE.Matrix4().makeBasis(c.normal, a, new THREE.Vector3().crossVectors(c.normal, a));
    const destino = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0));
    return new THREE.Quaternion().setFromRotationMatrix(destino.multiply(origen.transpose()));
  };
  dado.poner = (n) => { dado.valor = n; grupo.quaternion.copy(dado.orientacion(n)); };
  // vecinas: true para pintar en gris claro las tres caras vecinas; resaltada: dirección a destacar.
  dado.colorear = (vecinas, resaltada) => {
    const v = VECINOS_D8[dado.valor];
    for (const [n, c] of Object.entries(caras)) {
      const num = Number(n);
      let col = GRIS.resto;
      if (num === dado.valor) col = colorArriba;
      else if (vecinas && num === v[resaltada]) col = GRIS.resaltada;
      else if (vecinas && [v.izquierda, v.derecha, v.abajo].includes(num)) col = GRIS.vecina;
      c.material.color.setHex(col);
    }
  };
  return dado;
}

export async function crearEjemplo3D(contenedor, opciones = {}) {
  const THREE = await import(URL_THREE);
  const prueba = document.createElement("canvas");
  if (!(prueba.getContext("webgl2") || prueba.getContext("webgl"))) throw new Error("sin WebGL");

  const numDados = Math.max(1, Math.min(4, Number(opciones.dados) || 1));
  const bonus = Number.isFinite(Number(opciones.bonus)) ? Number(opciones.bonus) : 2;

  contenedor.innerHTML = `
    <div class="d8-ejemplo">
      <div class="d8-botones" role="tablist" aria-label="Modo del ejemplo">
        <button type="button" class="pequeno" role="tab" data-modo="tirada" aria-selected="true">Tirada completa</button>
        <button type="button" class="pequeno" role="tab" data-modo="practica" aria-selected="false">Practicar un rango</button>
      </div>
      <p class="d8-texto" data-estado aria-live="polite"></p>
      <div class="d8-escena3d" style="width:${ANCHO}px;height:${ALTO}px" role="img" aria-label="Dados de ocho caras en 3D">
        <span class="d8-rotulo" data-rotulo="izquierda"></span>
        <span class="d8-rotulo" data-rotulo="derecha"></span>
        <span class="d8-rotulo" data-rotulo="abajo"></span>
        <span class="d8-marcador" data-marcador-dano></span>
        <span class="d8-marcador d8-marcador-dir" data-marcador-dir></span>
        <div class="d8-cartel" data-cartel aria-hidden="true"></div>
      </div>
      <div class="d8-botones" data-acciones></div>
      <div class="d8-botones oculto" data-practica>
        <button type="button" class="pequeno" data-tirada="1">1-2 · izquierda</button>
        <button type="button" class="pequeno" data-tirada="3">3-4 · derecha</button>
        <button type="button" class="pequeno" data-tirada="5">5-6 · abajo</button>
        <button type="button" class="pequeno" data-tirada="7">7-8 · abajo y eliges</button>
        <label class="d8-inline"><span class="suave">Cara de arriba</span>
          <select data-inicial>${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option ${n === 3 ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      </div>
    </div>`;
  const $ = (sel) => contenedor.querySelector(sel);
  const escena3d = $(".d8-escena3d");
  const texto = (html) => { $("[data-estado]").innerHTML = html; };
  const acciones = (lista) => {
    $("[data-acciones]").innerHTML = lista.map(([accion, etiqueta, principal]) =>
      `<button type="button" class="pequeno ${principal ? "principal" : ""}" data-accion="${accion}">${etiqueta}</button>`).join("");
  };

  // Escena vista desde arriba: arriba de la pantalla es el fondo de la mesa (−z).
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(ANCHO, ALTO);
  escena3d.prepend(renderer.domElement);
  const escena = new THREE.Scene();
  const camara = new THREE.PerspectiveCamera(34, ANCHO / ALTO, 0.1, 60);
  camara.position.set(0, 7.2, 1.1);
  camara.up.set(0, 0, -1);
  camara.lookAt(0, 0, 0.15);
  escena.add(new THREE.AmbientLight(0xffffff, 0.95));
  const luz = new THREE.DirectionalLight(0xffffff, 1.1);
  luz.position.set(1.5, 6, 3);
  escena.add(luz);
  const dibujar = () => renderer.render(escena, camara);

  const danos = Array.from({ length: numDados }, () => crearDado(THREE, 0xF2B544));
  const direccion = crearDado(THREE, 0x7DD3FC);
  for (const d of [...danos, direccion]) escena.add(d.grupo);

  let rapido = false;
  let ocupado = false;
  let modo = "tirada";
  let elegido = 0;
  let enfocado = null; // dado sobre el que se ponen los rótulos de dirección

  function animar(duracion, paso) {
    if (sinMovimiento() || rapido) { paso(1); dibujar(); return Promise.resolve(); }
    return new Promise((resolver) => {
      const inicio = performance.now();
      const marco = (ahora) => {
        const t = rapido ? 1 : Math.min(1, (ahora - inicio) / duracion);
        paso(t);
        dibujar();
        if (t < 1) requestAnimationFrame(marco); else resolver();
      };
      requestAnimationFrame(marco);
    });
  }
  const pausa = (ms) => (rapido || sinMovimiento() ? Promise.resolve() : new Promise((r) => setTimeout(r, ms)));

  // Mueve y escala un dado.
  function llevar(dado, pos, escala, ms = 600) {
    const p0 = dado.grupo.position.clone();
    const e0 = dado.grupo.scale.x;
    const p1 = new THREE.Vector3(...pos);
    return animar(ms, (t) => {
      const k = suave(t);
      dado.grupo.position.lerpVectors(p0, p1, k);
      dado.grupo.scale.setScalar(e0 + (escala - e0) * k);
    });
  }

  // Tira un dado: cae dando vueltas y se para mostrando el resultado.
  function rodar(dado, resultado, pos, escala) {
    dado.valor = resultado;
    dado.colorear(false);
    dado.grupo.visible = true;
    dado.grupo.scale.setScalar(escala);
    const destino = dado.orientacion(resultado);
    const eje = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.4, Math.random() - 0.5).normalize();
    const vueltas = Math.PI * 2 * (2 + Math.random());
    const desde = new THREE.Vector3(pos[0] + (Math.random() - 0.5) * 1.5, 0, pos[2] - 1.6);
    return animar(1200, (t) => {
      const k = 1 - Math.pow(1 - t, 3);
      dado.grupo.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(eje, (1 - k) * vueltas).multiply(destino));
      const bote = Math.abs(Math.cos(t * Math.PI * 2.5)) * (1 - t) * 1.6;
      dado.grupo.position.set(desde.x + (pos[0] - desde.x) * k, bote, desde.z + (pos[2] - desde.z) * k);
    });
  }

  // Rótulos de dirección sobre las caras vecinas del dado enfocado.
  function rotulos(visibles) {
    for (const dir of ["izquierda", "derecha", "abajo"]) {
      const el = $(`[data-rotulo="${dir}"]`);
      if (!visibles || !enfocado) { el.style.opacity = "0"; continue; }
      const v = VECINOS_D8[enfocado.valor];
      enfocado.grupo.updateMatrixWorld();
      const c = enfocado.grupo.position.clone().project(camara);
      const p = enfocado.caras[v[dir]].centro.clone().applyMatrix4(enfocado.grupo.matrixWorld).project(camara);
      const x = c.x + (p.x - c.x) * 2.3;
      const y = c.y + (p.y - c.y) * 2.3;
      el.style.left = `${(x + 1) / 2 * ANCHO}px`;
      el.style.top = `${(1 - y) / 2 * ALTO}px`;
      el.textContent = `${dir} · ${RANGOS[dir]} → ${v[dir]}`;
      el.style.opacity = "1";
    }
  }

  function marcador(sel, html, pos) {
    const el = $(sel);
    if (!html) { el.style.opacity = "0"; return; }
    const p = new THREE.Vector3(...pos).project(camara);
    el.innerHTML = html;
    el.style.left = `${(p.x + 1) / 2 * ANCHO}px`;
    el.style.top = `${(1 - p.y) / 2 * ALTO}px`;
    el.style.opacity = "1";
  }

  async function cartel(html) {
    const el = $("[data-cartel]");
    el.innerHTML = html;
    el.classList.remove("visible");
    void el.offsetWidth; // reinicia la animación
    el.classList.add("visible");
    await pausa(1700);
    el.classList.remove("visible");
  }

  // Vuelca el dado sobre la arista que comparte con la vecina de esa dirección.
  async function volcar(dado, dir) {
    const nueva = VECINOS_D8[dado.valor][dir];
    enfocado = dado;
    dado.colorear(true, dir);
    rotulos(true);
    dibujar();
    await pausa(700);
    rotulos(false);
    const comunes = dado.caras[dado.valor].vertices.filter((v) => dado.caras[nueva].vertices.some((w) => w.equals(v)));
    const [p, q] = comunes.map((v) => v.clone().applyQuaternion(dado.grupo.quaternion));
    const eje = new THREE.Vector3().subVectors(q, p).normalize();
    const angulo = Math.PI - Math.acos(-1 / 3);
    const normalNueva = dado.caras[nueva].normal.clone().applyQuaternion(dado.grupo.quaternion);
    const signo = normalNueva.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(eje, angulo)).y > 0.99 ? 1 : -1;
    const q0 = dado.grupo.quaternion.clone();
    await animar(850, (t) => {
      dado.grupo.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(eje, signo * angulo * suave(t)).multiply(q0));
    });
    dado.valor = nueva;
    dado.colorear(false);
    const q1 = dado.grupo.quaternion.clone();
    const q2 = dado.orientacion(nueva);
    await animar(650, (t) => { dado.grupo.quaternion.slerpQuaternions(q1, q2, suave(t)); });
    dado.colorear(true);
    rotulos(true);
    dibujar();
    return nueva;
  }

  const suma = () => danos.reduce((t, d) => t + d.valor, 0);
  const formula = () => `${danos.map((d) => d.valor).join(" + ")} + ${bonus} = <strong>${suma() + bonus}</strong>`;
  const posicionesGrandes = () => danos.map((_, i) => [(i - (numDados - 1) / 2) * 2.3, 0, 0.2]);
  const escalaGrande = numDados > 1 ? 0.85 : 1;
  const posicionPequena = (i) => [-2.55 + i * 0.95, 0, -1.75];

  /* ---------- Tirada completa ---------- */

  function prepararTirada() {
    rapido = false;
    ocupado = false;
    enfocado = null;
    rotulos(false);
    marcador("[data-marcador-dano]", "");
    marcador("[data-marcador-dir]", "");
    danos.forEach((d) => { d.grupo.visible = false; });
    direccion.grupo.visible = false;
    dibujar();
    texto(`Leopol acierta con los guanteletes. Su daño es <strong>${numDados}d8 + ${bonus}</strong>: tira tantos d8 como su Competencia (${numDados}).`);
    acciones([["dano", "Tirar el daño", true]]);
  }

  async function tirarDano() {
    ocupado = true;
    acciones([["saltar", "Saltar animación"]]);
    const pos = posicionesGrandes();
    await Promise.all(danos.map((d, i) => rodar(d, azar(8), pos[i], escalaGrande)));
    danos.forEach((d) => d.colorear(false));
    dibujar();
    texto(`Daño: ${formula()}.`);
    if (numDados > 1) {
      texto(`Daño: ${formula()}. Elige qué dado quieres manipular con Desplazamiento.`);
      acciones(danos.map((d, i) => [`elegir-${i}`, `Dado ${i + 1} (sacó ${d.valor})`, true]));
      ocupado = false;
      rapido = false;
      return;
    }
    elegido = 0;
    await usarDesplazamiento();
  }

  async function usarDesplazamiento() {
    ocupado = true;
    acciones([["saltar", "Saltar animación"]]);
    await pausa(600);
    await cartel('<span class="grande">¡Decides usar Desplazamiento!</span><span>−2 de Esperanza</span>');
    await Promise.all(danos.map((d, i) => llevar(d, posicionPequena(i), 0.42)));
    marcador("[data-marcador-dano]", `Daño ${suma() + bonus}`, [-2.55 + (numDados - 1) * 0.475, 0, -1.0]);
    texto(`El daño queda arriba a la izquierda (${formula()}). Ahora tira el d8 de dirección para saber hacia dónde se vuelca ${numDados > 1 ? `el dado ${elegido + 1}` : "el dado de daño"}.`);
    acciones([["direccion", "Tirar el d8 de dirección", true]]);
    ocupado = false;
    rapido = false;
  }

  async function tirarDireccion() {
    ocupado = true;
    acciones([["saltar", "Saltar animación"]]);
    const tirada = azar(8);
    await rodar(direccion, tirada, [0, 0, 0.2], 0.9);
    direccion.colorear(false);
    dibujar();
    const { direccion: dir, eliges } = direccionDesplazamiento(tirada);
    const rango = eliges ? "7-8" : RANGOS[dir];
    texto(`El d8 de dirección saca un <strong>${tirada}</strong> (${rango}): se vuelca hacia <strong>${dir}</strong>${eliges ? " y luego eliges el segundo giro" : ""}.`);
    await pausa(1000);
    await llevar(direccion, [2.5, 0, -1.55], 0.45);
    marcador("[data-marcador-dir]", `${tirada} → ${dir}${eliges ? " y eliges" : ""}`, [2.5, 0, -0.85]);
    // El dado elegido vuelve al centro, en grande.
    const dado = danos[elegido];
    const antes = suma();
    await llevar(dado, [0, 0, 0.35], 1);
    await pausa(300);
    await volcar(dado, dir);
    if (eliges) {
      texto(`Ahora arriba hay un <strong>${dado.valor}</strong>. Elige el segundo giro: izquierda y derecha se miran desde este número nuevo.`);
      acciones([["giro-izquierda", "Volcar a la izquierda", true], ["giro-derecha", "Volcar a la derecha", true]]);
      ocupado = false;
      rapido = false;
      dado.antesDeElegir = antes;
      return;
    }
    terminar(antes);
  }

  function terminar(antes) {
    const despues = suma();
    const cambio = despues > antes ? "sube" : despues < antes ? "baja" : "se queda igual";
    texto(`Daño final: ${formula()}. Antes era ${antes + bonus}: ${cambio}.`);
    marcador("[data-marcador-dano]", `Daño ${antes + bonus} → ${despues + bonus}`, [-2.55 + (numDados - 1) * 0.475, 0, -1.0]);
    acciones([["repetir", "Repetir", true]]);
    ocupado = false;
    rapido = false;
  }

  /* ---------- Practicar un rango ---------- */

  function prepararPractica() {
    rapido = false;
    ocupado = false;
    marcador("[data-marcador-dano]", "");
    marcador("[data-marcador-dir]", "");
    danos.forEach((d, i) => { d.grupo.visible = i === 0; });
    direccion.grupo.visible = false;
    const d = danos[0];
    d.poner(Number($("[data-inicial]").value) || 3);
    d.grupo.position.set(0, 0, 0.35);
    d.grupo.scale.setScalar(1);
    d.colorear(true);
    enfocado = d;
    dibujar();
    rotulos(true);
    acciones([]);
    texto(`La cara de arriba es un <strong>${d.valor}</strong>. Cada rótulo dice hacia dónde se vuelca el dado, con qué resultado del d8 de dirección y qué número saldría.`);
  }

  async function practicar(tirada) {
    if (ocupado) return;
    ocupado = true;
    const d = danos[0];
    const inicial = d.valor;
    const { direccion: dir, eliges } = direccionDesplazamiento(tirada);
    texto(`Con un ${eliges ? "7-8" : RANGOS[dir]} el dado se vuelca hacia <strong>${dir}</strong>${eliges ? " y luego eliges" : ""}.`);
    await volcar(d, dir);
    if (eliges) {
      texto(`Ahora arriba hay un <strong>${d.valor}</strong>. Elige el segundo giro.`);
      acciones([["pgiro-izquierda", "Volcar a la izquierda", true], ["pgiro-derecha", "Volcar a la derecha", true]]);
      d.antesDeElegir = inicial;
      ocupado = false;
      return;
    }
    texto(`El ${inicial} pasa a <strong>${d.valor}</strong>.`);
    $("[data-inicial]").value = String(d.valor);
    ocupado = false;
  }

  /* ---------- Eventos ---------- */

  contenedor.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.modo) {
      if (ocupado) return;
      modo = b.dataset.modo;
      contenedor.querySelectorAll("[data-modo]").forEach((x) => x.setAttribute("aria-selected", String(x.dataset.modo === modo)));
      $("[data-practica]").classList.toggle("oculto", modo !== "practica");
      if (modo === "tirada") prepararTirada(); else prepararPractica();
      return;
    }
    if (b.dataset.tirada) { practicar(Number(b.dataset.tirada) + Math.floor(Math.random() * 2)); return; }
    const a = b.dataset.accion;
    if (!a) return;
    if (a === "saltar") { rapido = true; return; }
    if (ocupado) return;
    if (a === "dano") tirarDano();
    else if (a.startsWith("elegir-")) { elegido = Number(a.split("-")[1]); usarDesplazamiento(); }
    else if (a === "direccion") tirarDireccion();
    else if (a.startsWith("giro-")) {
      ocupado = true;
      acciones([]);
      const d = danos[elegido];
      await volcar(d, a.split("-")[1]);
      terminar(d.antesDeElegir);
    } else if (a.startsWith("pgiro-")) {
      ocupado = true;
      acciones([]);
      const d = danos[0];
      await volcar(d, a.split("-")[1]);
      texto(`El ${d.antesDeElegir} pasa a <strong>${d.valor}</strong>.`);
      $("[data-inicial]").value = String(d.valor);
      ocupado = false;
    } else if (a === "repetir") prepararTirada();
  });
  $("[data-inicial]").addEventListener("change", () => { if (!ocupado) prepararPractica(); });

  prepararTirada();
}

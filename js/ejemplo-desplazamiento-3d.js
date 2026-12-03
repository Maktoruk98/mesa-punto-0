// Ejemplo visual en 3D de Desplazamiento: un d8 real que se vuelca hacia la cara
// vecina que marque el d8 de dirección. Usa three.js desde un CDN; si no carga,
// quien lo llama muestra el ejemplo en 2D.
import { VECINOS_D8, direccionDesplazamiento } from "./d8.js";

const URL_THREE = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
const ANCHO = 380;
const ALTO = 300;
const RANGOS = { izquierda: "1-2", derecha: "3-4", abajo: "5-6" };
const SIGNOS = { 1: [1, 1, 1], 2: [1, 1, -1], 3: [1, -1, 1], 4: [-1, 1, 1], 5: [1, -1, -1], 6: [-1, 1, -1], 7: [-1, -1, 1], 8: [-1, -1, -1] };
const COLOR = { arriba: 0xF2B544, vecina: 0x6B7789, resaltada: 0xB8C4D6, resto: 0x252C36 };
const sinMovimiento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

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

export async function crearEjemplo3D(contenedor) {
  const THREE = await import(URL_THREE);
  const prueba = document.createElement("canvas");
  if (!(prueba.getContext("webgl2") || prueba.getContext("webgl"))) throw new Error("sin WebGL");

  contenedor.innerHTML = `
    <div class="d8-ejemplo">
      <p class="d8-texto" data-estado aria-live="polite"></p>
      <div class="d8-escena3d" style="width:${ANCHO}px;height:${ALTO}px" role="img" aria-label="d8 de daño en 3D con sus caras vecinas">
        <span class="d8-rotulo" data-rotulo="izquierda"></span>
        <span class="d8-rotulo" data-rotulo="derecha"></span>
        <span class="d8-rotulo" data-rotulo="abajo"></span>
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
        <select data-inicial aria-label="Cara inicial del dado de daño">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option>${n}</option>`).join("")}</select>
      </div>
    </div>`;
  const $ = (sel) => contenedor.querySelector(sel);
  const escena3d = $(".d8-escena3d");
  const estado = $("[data-estado]");
  const texto = (html) => { estado.innerHTML = html; };

  // Escena, cámara y luces. La cámara mira el dado desde arriba y un poco por delante.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(ANCHO, ALTO);
  escena3d.prepend(renderer.domElement);
  const escena = new THREE.Scene();
  const camara = new THREE.PerspectiveCamera(34, ANCHO / ALTO, 0.1, 50);
  camara.position.set(0, 4.9, 0.75);
  camara.up.set(0, 0, -1);
  camara.lookAt(0, 0, 0.12);
  escena.add(new THREE.AmbientLight(0xffffff, 0.95));
  const luz = new THREE.DirectionalLight(0xffffff, 1.1);
  luz.position.set(1.5, 5, 3);
  escena.add(luz);

  // El octaedro, cara a cara, con su número mirando hacia el vértice del eje x.
  const dado = new THREE.Group();
  escena.add(dado);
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
    const material = new THREE.MeshStandardMaterial({ color: COLOR.resto, roughness: 0.55, metalness: 0.05, flatShading: true });
    const malla = new THREE.Mesh(geo, material);
    dado.add(malla);
    const borde = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x0D1015 }));
    dado.add(borde);
    const centro = new THREE.Vector3().add(vx).add(b).add(c).divideScalar(3);
    const arribaNum = new THREE.Vector3().subVectors(vx, centro).projectOnPlane(normal).normalize();
    const derechaNum = new THREE.Vector3().crossVectors(arribaNum, normal);
    const etiqueta = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.5),
      new THREE.MeshBasicMaterial({ map: texturaNumero(THREE, Number(n)), transparent: true })
    );
    etiqueta.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(derechaNum, arribaNum, normal));
    etiqueta.position.copy(centro).addScaledVector(normal, 0.01).addScaledVector(arribaNum, -0.04);
    dado.add(etiqueta);
    caras[n] = { normal, apex: vx, vertices: [vx, b, c], centro, material };
  }

  // Orientación en la que la cara n queda arriba con su número derecho.
  function orientacion(n) {
    const c = caras[n];
    const a = new THREE.Vector3().subVectors(c.apex, c.centro).normalize();
    const origen = new THREE.Matrix4().makeBasis(c.normal, a, new THREE.Vector3().crossVectors(c.normal, a));
    const destino = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0));
    return new THREE.Quaternion().setFromRotationMatrix(destino.multiply(origen.transpose()));
  }

  let cara = 3;
  let ocupado = false;
  let inicialAntesDeElegir = null;
  dado.quaternion.copy(orientacion(cara));

  function colorear(resaltada) {
    const v = VECINOS_D8[cara];
    for (const [n, c] of Object.entries(caras)) {
      const num = Number(n);
      let col = COLOR.resto;
      if (num === cara) col = COLOR.arriba;
      else if (num === v[resaltada]) col = COLOR.resaltada;
      else if ([v.izquierda, v.derecha, v.abajo].includes(num)) col = COLOR.vecina;
      c.material.color.setHex(col);
    }
  }

  function dibujar() {
    renderer.render(escena, camara);
  }

  // Coloca los rótulos de dirección encima de cada cara vecina.
  function rotulos(visibles) {
    const v = VECINOS_D8[cara];
    for (const dir of ["izquierda", "derecha", "abajo"]) {
      const el = $(`[data-rotulo="${dir}"]`);
      if (!visibles) { el.style.opacity = "0"; continue; }
      // El rótulo se aleja del centro en la dirección de su cara, para que no se pisen.
      const c = new THREE.Vector3().applyMatrix4(dado.matrixWorld).project(camara);
      const p = caras[v[dir]].centro.clone().applyMatrix4(dado.matrixWorld).project(camara);
      const x = c.x + (p.x - c.x) * 2.3;
      const y = c.y + (p.y - c.y) * 2.3;
      el.style.left = `${(x + 1) / 2 * ANCHO}px`;
      el.style.top = `${(1 - y) / 2 * ALTO}px`;
      el.textContent = `${dir} · ${RANGOS[dir]} → ${v[dir]}`;
      el.style.opacity = "1";
    }
  }

  function animar(duracion, paso) {
    if (sinMovimiento()) { paso(1); dibujar(); return Promise.resolve(); }
    return new Promise((resolver) => {
      const inicio = performance.now();
      const marco = (ahora) => {
        const t = Math.min(1, (ahora - inicio) / duracion);
        paso(suave(t));
        dibujar();
        if (t < 1) requestAnimationFrame(marco); else resolver();
      };
      requestAnimationFrame(marco);
    });
  }

  // Vuelca el dado sobre la arista que comparte con la vecina de esa dirección.
  async function volcar(direccion) {
    const nueva = VECINOS_D8[cara][direccion];
    colorear(direccion);
    rotulos(true);
    dibujar();
    await new Promise((r) => setTimeout(r, sinMovimiento() ? 0 : 450));
    rotulos(false);

    dado.updateMatrixWorld();
    const comunes = caras[cara].vertices.filter((v) => caras[nueva].vertices.some((w) => w.equals(v)));
    const [p, q] = comunes.map((v) => v.clone().applyMatrix4(dado.matrixWorld));
    const eje = new THREE.Vector3().subVectors(q, p).normalize();
    const angulo = Math.PI - Math.acos(-1 / 3);
    const normalNueva = caras[nueva].normal.clone().applyQuaternion(dado.quaternion);
    const probar = new THREE.Quaternion().setFromAxisAngle(eje, angulo);
    const signo = normalNueva.clone().applyQuaternion(probar).y > 0.99 ? 1 : -1;
    const q0 = dado.quaternion.clone();
    const p0 = dado.position.clone();

    // 1) Rueda sobre la arista común (con el dado centrado): la cara vecina sube arriba.
    await animar(800, (t) => {
      const giro = new THREE.Quaternion().setFromAxisAngle(eje, signo * angulo * t);
      dado.quaternion.copy(giro.clone().multiply(q0));
      dado.position.copy(p0);
    });
    cara = nueva;
    colorear(null);
    // 2) Se recoloca: el número nuevo queda derecho, y con él la izquierda, la derecha y abajo.
    const q1 = dado.quaternion.clone();
    const p1 = dado.position.clone();
    const q2 = orientacion(cara);
    await animar(650, (t) => {
      dado.quaternion.slerpQuaternions(q1, q2, t);
      dado.position.lerpVectors(p1, new THREE.Vector3(), t);
    });
    dado.updateMatrixWorld();
    rotulos(true);
    return nueva;
  }

  function botones(activos) {
    contenedor.querySelectorAll("[data-tirada],[data-azar],[data-inicial]").forEach((b) => { b.disabled = !activos; });
  }

  function reposo(mensaje) {
    $("[data-inicial]").value = String(cara);
    colorear(null);
    dado.updateMatrixWorld();
    dibujar();
    rotulos(true);
    if (mensaje) texto(mensaje);
  }

  function terminar(inicial, final) {
    const cambio = final > inicial ? "sube" : final < inicial ? "baja" : "se queda igual";
    texto(`El ${inicial} pasa a <strong>${final}</strong> (${cambio}). Daño con los guanteletes: ${final} + 2 = <strong>${final + 2}</strong>.`);
    $("[data-segundo]").classList.add("oculto");
    botones(true);
    ocupado = false;
  }

  async function jugar(tirada) {
    if (ocupado) return;
    ocupado = true;
    botones(false);
    inicialAntesDeElegir = cara;
    const { direccion, eliges } = direccionDesplazamiento(tirada);
    texto(`El d8 de dirección saca un <strong>${tirada}</strong>: el dado se vuelca hacia <strong>${direccion}</strong>${eliges ? " y luego eliges" : ""}.`);
    const tras = await volcar(direccion);
    if (eliges) {
      texto(`Ahora arriba hay un <strong>${tras}</strong>. Elige el segundo giro: izquierda y derecha se miran desde este número nuevo.`);
      $("[data-segundo]").classList.remove("oculto");
      return;
    }
    terminar(inicialAntesDeElegir, tras);
  }

  contenedor.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.tirada) jugar(Number(b.dataset.tirada) + Math.floor(Math.random() * 2));
    else if (b.hasAttribute("data-azar")) jugar(1 + Math.floor(Math.random() * 8));
    else if (b.dataset.giro) {
      $("[data-segundo]").classList.add("oculto");
      const final = await volcar(b.dataset.giro);
      terminar(inicialAntesDeElegir, final);
    }
  });
  $("[data-inicial]").addEventListener("change", (e) => {
    if (ocupado) return;
    cara = Number(e.target.value);
    dado.quaternion.copy(orientacion(cara));
    dado.position.set(0, 0, 0);
    reposo(`El d8 de daño muestra un <strong>${cara}</strong>. Pulsa un rango o tira al azar para ver cómo se vuelca.`);
  });

  reposo(`El d8 de daño muestra un <strong>${cara}</strong> (en dorado). Las caras grises son sus vecinas: cada rótulo dice hacia dónde se vuelca, con qué resultado del d8 de dirección y qué número saldría. Pulsa un rango o tira al azar.`);
}

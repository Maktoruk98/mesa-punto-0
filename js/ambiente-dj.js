// Vista del DJ: Sonidos (botonera, música y ambiente) y Multimedia (vídeos e imágenes a pantalla completa).
// La botonera se puede usar en tres sitios a la vez: en su sección, en miniatura dentro de la página
// (siempre a mano en cualquier sección), en una ventana aparte del navegador o en una ventana flotante
// que queda siempre encima (Chrome y Edge).
// Datos:
//   ambiente/biblioteca: { sonidos: [{ id, nombre, url, tipo: 'efecto'|'musica' }], videos: [{ id, nombre, url }] } (solo DJ)
//   mesa/sonido:     { id, nombre, url, en }       → cada pantalla de la Mesa lo reproduce una vez
//   mesa/musica:     { url, nombre, volumen, en }  → música en bucle (url null = parar)
//   mesa/tema:       { hora, tension, flashback, transicion, en } → color de la Mesa
//   mesa/multimedia: { id, url, nombre, tipo, en } → vídeo o imagen a pantalla completa (url null = quitar)
import { auth, db, DJ_UID, escapar } from "./firebase.js";
import { FRASES } from "./narrador.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, onSnapshot, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const REF_BIB = () => doc(db, "ambiente", "biblioteca");
const nuevoId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const HORAS = { dia: "Día", atardecer: "Atardecer", anochecer: "Anochecer", noche: "Noche" };
export const TENSIONES = { calma: "Calma", alerta: "Alerta", peligro: "Peligro" };
const TRANSICIONES = [[0, "Al momento"], [10, "10 s"], [30, "30 s"], [60, "1 min"], [300, "5 min"]];

let bib = { sonidos: [], videos: [] };
let musica = null, tema = null, multimedia = null;
let aviso = "";
const destinos = new Set(); // { raiz, compacta, cerrar }

/* ---------- acciones ---------- */

async function sonar(nombre, url) {
  try { await setDoc(doc(db, "mesa", "sonido"), { id: nuevoId("s"), nombre, url, en: serverTimestamp() }); aviso = ""; }
  catch { aviso = "No se ha podido lanzar el sonido."; repintar(); }
}
async function ponerMusica(s) {
  try { await setDoc(doc(db, "mesa", "musica"), s ? { url: s.url, nombre: s.nombre, volumen: Number(musica?.volumen ?? 60), en: serverTimestamp() } : { url: null, en: serverTimestamp() }); }
  catch { aviso = "No se ha podido cambiar la música."; repintar(); }
}
async function volumenMusica(v) {
  if (!musica?.url) return;
  await setDoc(doc(db, "mesa", "musica"), { ...musica, volumen: Number(v) }).catch(() => {});
}
async function aplicarTema(raiz) {
  const val = (n) => raiz.querySelector(`[name="${n}"]:checked`)?.value || raiz.querySelector(`[name="${n}"]`)?.value;
  const datos = {
    hora: val("amb-hora") || "noche",
    tension: val("amb-tension") || "calma",
    flashback: !!raiz.querySelector('[name="amb-flashback"]')?.checked,
    transicion: Number(raiz.querySelector('[name="amb-transicion"]')?.value) || 0,
    en: serverTimestamp()
  };
  try { await setDoc(doc(db, "mesa", "tema"), datos); aviso = ""; } catch { aviso = "No se ha podido cambiar el ambiente."; repintar(); }
}
async function guardarBib(cambio) {
  const nueva = { sonidos: [...bib.sonidos], videos: [...bib.videos] };
  cambio(nueva);
  try { await setDoc(REF_BIB(), nueva); aviso = ""; } catch { aviso = "No se ha podido guardar la biblioteca."; repintar(); }
}
function tipoMedio(url) {
  const u = String(url || "");
  if (/youtube\.com\/watch|youtu\.be\/|youtube\.com\/embed/.test(u)) return "youtube";
  if (/\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(u)) return "imagen";
  return "video";
}
async function lanzarMedio(v) {
  try {
    await setDoc(doc(db, "mesa", "multimedia"), v
      ? { id: nuevoId("m"), url: v.url, nombre: v.nombre, tipo: tipoMedio(v.url), en: serverTimestamp() }
      : { url: null, en: serverTimestamp() });
  } catch { aviso = "No se ha podido lanzar."; repintar(); }
}

/* ---------- botonera (sirve para la sección, la miniatura y las ventanas) ---------- */

function htmlBotonera(compacta) {
  const efectos = bib.sonidos.filter((s) => s.tipo !== "musica");
  const temas = bib.sonidos.filter((s) => s.tipo === "musica");
  const t = tema || {};
  const radio = (nombre, opciones, actual) => Object.entries(opciones).map(([v, txt]) =>
    `<label class="amb-chip"><input type="radio" name="${nombre}" value="${v}" ${actual === v ? "checked" : ""}><span>${escapar(txt)}</span></label>`).join("");
  return `
    ${aviso ? `<p class="amb-aviso" role="alert">${escapar(aviso)}</p>` : ""}
    <div class="amb-bloque">
      <h3>Narrador</h3>
      <div class="amb-botones">${Object.entries(FRASES).map(([k, txt]) => `<button type="button" data-frase="${k}">${escapar(txt)}</button>`).join("")}</div>
    </div>
    <div class="amb-bloque">
      <h3>Efectos</h3>
      <div class="amb-botones">${efectos.length ? efectos.map((s) => `<button type="button" data-efecto="${s.id}">${escapar(s.nombre)}</button>`).join("") : '<span class="suave">Todavía no hay efectos.</span>'}</div>
    </div>
    <div class="amb-bloque">
      <h3>Música</h3>
      <p class="amb-sonando">${musica?.url ? `Sonando: <strong>${escapar(musica.nombre || "")}</strong>` : "<span class=\"suave\">No suena nada.</span>"}</p>
      <div class="amb-botones">${temas.map((s) => `<button type="button" data-musica="${s.id}" aria-pressed="${musica?.url === s.url}">▶ ${escapar(s.nombre)}</button>`).join("")}
        ${musica?.url ? '<button type="button" data-accion="parar-musica">■ Parar</button>' : ""}</div>
      ${musica?.url ? `<label class="amb-volumen"><span>Volumen</span><input type="range" min="0" max="100" step="5" value="${Number(musica.volumen ?? 60)}" data-accion="volumen-musica"></label>` : ""}
    </div>
    <div class="amb-bloque">
      <h3>Ambiente de la Mesa</h3>
      <div class="amb-fila"><span>Hora</span>${radio("amb-hora", HORAS, t.hora || "noche")}</div>
      <div class="amb-fila"><span>Tensión</span>${radio("amb-tension", TENSIONES, t.tension || "calma")}</div>
      <label class="amb-chip"><input type="checkbox" name="amb-flashback" ${t.flashback ? "checked" : ""}><span>Flashback</span></label>
      <div class="amb-fila"><span>Cambio</span><select name="amb-transicion">${TRANSICIONES.map(([v, txt]) => `<option value="${v}" ${Number(t.transicion ?? 10) === v ? "selected" : ""}>${txt}</option>`).join("")}</select>
        <button type="button" class="principal" data-accion="aplicar-tema">Aplicar</button></div>
    </div>
    ${compacta === "cabina" ? `<div class="amb-bloque">
      <h3>En la pantalla de todos</h3>
      <div class="amb-botones">${bib.videos.length ? bib.videos.map((v) => `<button type="button" data-lanzar="${v.id}" aria-pressed="${multimedia?.url === v.url}">${escapar(v.nombre)}</button>`).join("") : '<span class="suave">No hay vídeos ni imágenes. Se añaden en la Vista del DJ, en Multimedia.</span>'}
        ${multimedia?.url ? '<button type="button" data-accion="quitar-medio">Quitar para todos</button>' : ""}</div>
    </div>` : ""}
    ${compacta ? "" : `
    <div class="amb-bloque">
      <h3>Añadir un sonido</h3>
      <p class="suave">Pega un enlace directo a un archivo de audio (.mp3, .ogg…), o pásame los archivos y los subo con la web.</p>
      <form class="amb-form" data-form="sonido">
        <input name="nombre" placeholder="Nombre (Puerta, Lluvia…)" required>
        <input name="url" placeholder="https://…/sonido.mp3" required>
        <select name="tipo"><option value="efecto">Efecto (suena una vez)</option><option value="musica">Música (en bucle)</option></select>
        <button type="submit">Añadir</button>
      </form>
      ${bib.sonidos.length ? `<ul class="amb-lista">${bib.sonidos.map((s) => `<li><span>${escapar(s.nombre)} <small class="suave">${s.tipo === "musica" ? "música" : "efecto"}</small></span><button type="button" class="pequeno fantasma" data-borrar-sonido="${s.id}">Quitar</button></li>`).join("")}</ul>` : ""}
    </div>`}`;
}

function htmlModos() {
  return `<div class="amb-modos">
    <button type="button" data-modo="mini">Miniatura</button>
    <button type="button" data-modo="ventana">Ventana aparte</button>
    <button type="button" data-modo="flotante">Flotante (siempre encima)</button>
  </div>`;
}

function repintar() {
  for (const d of destinos) {
    if (d.raiz.querySelector(":focus") && d.raiz.querySelector(":focus").matches("input, select")) continue;
    d.raiz.innerHTML = htmlBotonera(d.compacta);
  }
  pintarMultimedia();
}

function enlazarBotonera(raiz) {
  raiz.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.frase) sonar(FRASES[d.frase], `audio/narrador/${d.frase}.mp3`);
    else if (d.efecto) { const s = bib.sonidos.find((x) => x.id === d.efecto); if (s) sonar(s.nombre, s.url); }
    else if (d.musica) { const s = bib.sonidos.find((x) => x.id === d.musica); if (s) ponerMusica(s); }
    else if (d.lanzar) { const v = bib.videos.find((x) => x.id === d.lanzar); if (v) lanzarMedio(v); }
    else if (d.accion === "quitar-medio") lanzarMedio(null);
    else if (d.accion === "parar-musica") ponerMusica(null);
    else if (d.accion === "aplicar-tema") aplicarTema(raiz);
    else if (d.borrarSonido) guardarBib((n) => { n.sonidos = n.sonidos.filter((s) => s.id !== d.borrarSonido); });
  });
  raiz.addEventListener("change", (e) => {
    if (e.target.dataset.accion === "volumen-musica") volumenMusica(e.target.value);
  });
  raiz.addEventListener("submit", (e) => {
    const f = e.target.closest('[data-form="sonido"]');
    if (!f) return;
    e.preventDefault();
    const datos = new FormData(f);
    const s = { id: nuevoId("a"), nombre: String(datos.get("nombre")).trim(), url: String(datos.get("url")).trim(), tipo: datos.get("tipo") === "musica" ? "musica" : "efecto" };
    if (s.nombre && s.url) guardarBib((n) => { n.sonidos.push(s); });
  });
}

function registrarDestino(raiz, compacta, cerrar = null) {
  const d = { raiz, compacta, cerrar };
  destinos.add(d);
  enlazarBotonera(raiz);
  raiz.innerHTML = htmlBotonera(compacta);
  return d;
}

// Para la cabina: la botonera dentro de una de sus capas. Devuelve cómo soltarla.
export function montarBotonera(raiz) {
  const d = registrarDestino(raiz, "cabina");
  return () => destinos.delete(d);
}

/* ---------- miniatura, ventana aparte y ventana flotante ---------- */

let mini = null;
function abrirMini() {
  if (mini) { mini.caja.remove(); destinos.delete(mini.d); mini = null; return; }
  const caja = document.createElement("aside");
  caja.className = "amb-mini";
  caja.setAttribute("aria-label", "Botonera en miniatura");
  caja.innerHTML = `<div class="amb-mini-cabeza"><strong>Botonera</strong><button type="button" class="pequeno fantasma" data-cerrar-mini aria-label="Cerrar la miniatura">×</button></div><div class="amb-mini-cuerpo amb"></div>`;
  document.body.append(caja);
  const d = registrarDestino(caja.querySelector(".amb-mini-cuerpo"), true);
  mini = { caja, d };
  caja.querySelector("[data-cerrar-mini]").addEventListener("click", abrirMini);
  // Se puede arrastrar por la cabecera.
  const cabeza = caja.querySelector(".amb-mini-cabeza");
  cabeza.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    const r = caja.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mover = (ev) => { caja.style.left = `${Math.max(0, ev.clientX - dx)}px`; caja.style.top = `${Math.max(0, ev.clientY - dy)}px`; caja.style.right = "auto"; caja.style.bottom = "auto"; };
    const soltar = () => { window.removeEventListener("pointermove", mover); window.removeEventListener("pointerup", soltar); };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
  });
}

// Copia los estilos de esta página a otra ventana para que la botonera se vea igual.
function prepararVentana(w, titulo) {
  const d = w.document;
  d.title = titulo;
  d.documentElement.lang = "es";
  for (const l of document.querySelectorAll('link[rel="stylesheet"]')) {
    const n = d.createElement("link"); n.rel = "stylesheet"; n.href = l.href; d.head.append(n);
  }
  d.body.className = document.body.className;
  d.body.style.margin = "0";
  d.body.innerHTML = '<div class="amb amb-ventana"></div>';
  return d.body.querySelector(".amb");
}

let ventana = null;
function abrirVentana() {
  if (ventana && !ventana.w.closed) { ventana.w.focus(); return; }
  const w = window.open("", "punto0-botonera", "width=460,height=760");
  if (!w) { aviso = "El navegador ha bloqueado la ventana. Permite las ventanas emergentes para esta página."; repintar(); return; }
  const raiz = prepararVentana(w, "Botonera · Punto 0");
  const d = registrarDestino(raiz, true);
  ventana = { w, d };
  w.addEventListener("pagehide", () => destinos.delete(d));
}

async function abrirFlotante() {
  if (!("documentPictureInPicture" in window)) {
    aviso = "Este navegador no tiene ventanas flotantes. Funcionan en Chrome y Edge; mientras, usa «Ventana aparte».";
    repintar();
    return;
  }
  try {
    const w = await window.documentPictureInPicture.requestWindow({ width: 420, height: 640 });
    const raiz = prepararVentana(w, "Botonera");
    const d = registrarDestino(raiz, true);
    w.addEventListener("pagehide", () => destinos.delete(d));
  } catch { aviso = "No se ha podido abrir la ventana flotante."; repintar(); }
}

/* ---------- multimedia ---------- */

function pintarMultimedia() {
  const caja = $("mm-panel");
  if (!caja) return;
  if (caja.querySelector(":focus")?.matches("input")) return;
  const activo = multimedia?.url ? bib.videos.find((v) => v.url === multimedia.url) || { nombre: multimedia.nombre, url: multimedia.url } : null;
  caja.innerHTML = `
    ${aviso ? `<p class="amb-aviso" role="alert">${escapar(aviso)}</p>` : ""}
    <div class="amb-bloque">
      <h3>En pantalla</h3>
      ${activo ? `<p>Se está mostrando <strong>${escapar(activo.nombre || "")}</strong> a todos.</p><button type="button" class="principal" data-accion="quitar-medio">Quitar para todos</button>`
        : '<p class="suave">No se está mostrando nada.</p>'}
    </div>
    <div class="amb-bloque">
      <h3>Vídeos e imágenes</h3>
      ${bib.videos.length ? `<ul class="amb-lista">${bib.videos.map((v) => `<li><span>${escapar(v.nombre)} <small class="suave">${{ youtube: "YouTube", imagen: "imagen", video: "vídeo" }[tipoMedio(v.url)]}</small></span>
        <span class="amb-acciones"><button type="button" data-lanzar="${v.id}">Mostrar a todos</button><button type="button" class="pequeno fantasma" data-borrar-video="${v.id}">Quitar</button></span></li>`).join("")}</ul>`
        : '<p class="suave">Todavía no hay nada.</p>'}
    </div>
    <div class="amb-bloque">
      <h3>Añadir</h3>
      <p class="suave">Un enlace de YouTube, un enlace directo a un vídeo (.mp4, .webm) o a una imagen.</p>
      <form class="amb-form" data-form="video">
        <input name="nombre" placeholder="Nombre (Intro del metro…)" required>
        <input name="url" placeholder="https://…" required>
        <button type="submit">Añadir</button>
      </form>
    </div>`;
}

function enlazarMultimedia() {
  const caja = $("mm-panel");
  if (!caja) return;
  caja.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.lanzar) { const v = bib.videos.find((x) => x.id === b.dataset.lanzar); if (v) lanzarMedio(v); }
    else if (b.dataset.accion === "quitar-medio") lanzarMedio(null);
    else if (b.dataset.borrarVideo) guardarBib((n) => { n.videos = n.videos.filter((v) => v.id !== b.dataset.borrarVideo); });
  });
  caja.addEventListener("submit", (e) => {
    const f = e.target.closest('[data-form="video"]');
    if (!f) return;
    e.preventDefault();
    const datos = new FormData(f);
    const v = { id: nuevoId("v"), nombre: String(datos.get("nombre")).trim(), url: String(datos.get("url")).trim() };
    if (v.nombre && v.url) guardarBib((n) => { n.videos.push(v); });
  });
}

/* ---------- arranque ---------- */

function iniciar() {
  const seccion = $("amb-seccion");
  if (seccion) {
    seccion.insertAdjacentHTML("beforebegin", htmlModos());
    seccion.parentElement.querySelector(".amb-modos").addEventListener("click", (e) => {
      const m = e.target.closest("[data-modo]")?.dataset.modo;
      if (m === "mini") abrirMini(); else if (m === "ventana") abrirVentana(); else if (m === "flotante") abrirFlotante();
    });
    registrarDestino(seccion, false);
  }
  $("amb-mini-rapida")?.addEventListener("click", abrirMini);
  enlazarMultimedia();
  pintarMultimedia();

  onSnapshot(REF_BIB(), (s) => {
    const d = s.exists() ? s.data() : {};
    bib = { sonidos: d.sonidos || [], videos: d.videos || [] };
    repintar();
  }, () => { aviso = "No se puede leer la biblioteca de sonidos."; repintar(); });
  onSnapshot(doc(db, "mesa", "musica"), (s) => { musica = s.exists() ? s.data() : null; repintar(); }, () => {});
  onSnapshot(doc(db, "mesa", "tema"), (s) => { tema = s.exists() ? s.data() : null; repintar(); }, () => {});
  onSnapshot(doc(db, "mesa", "multimedia"), (s) => { multimedia = s.exists() ? s.data() : null; repintar(); }, () => {});
}

let iniciado = false;
onAuthStateChanged(auth, (u) => {
  if (!u || u.uid !== DJ_UID || iniciado) return;
  iniciado = true;
  iniciar();
});

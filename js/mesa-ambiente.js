// La Mesa: lo que lanza el DJ desde Sonidos y Multimedia.
// - mesa/sonido: un efecto o una frase del narrador; suena una vez en cada pantalla.
// - mesa/musica: música en bucle; al cambiar de tema se funde.
// - mesa/tema: color de la Mesa según la hora, la tensión y el flashback, con la duración de cambio que elija el DJ.
// - mesa/multimedia: vídeo (archivo o YouTube) o imagen a pantalla completa para todos.
import { db } from "./firebase.js";
import { doc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let opciones = { activo: () => true, volumen: () => 70, esDJ: () => false };
let musica = null;        // <audio> que suena
let datosMusica = null;   // último mesa/musica
let medio = null;         // último mesa/multimedia
let apagadoMusica = 1;    // baja la música mientras hay un vídeo
let cerrado = null;       // id del vídeo o imagen que este jugador ha cerrado

const vol = (extra = 100) => Math.max(0, Math.min(1, (opciones.volumen() / 100) * (extra / 100)));

function fundir(a, hasta, ms, alAcabar) {
  const desde = a.volume, inicio = performance.now();
  const paso = (t) => {
    const f = Math.min(1, (t - inicio) / ms);
    a.volume = Math.max(0, Math.min(1, desde + (hasta - desde) * f));
    if (f < 1) requestAnimationFrame(paso); else alAcabar?.();
  };
  requestAnimationFrame(paso);
}

function ajustarMusica() {
  const d = datosMusica;
  const debe = d?.url && opciones.activo();
  if (!debe) {
    if (musica) { const m = musica; musica = null; fundir(m, 0, 1200, () => m.pause()); }
    return;
  }
  const objetivo = vol(Number(d.volumen ?? 60)) * apagadoMusica;
  if (musica && musica.dataset.url === d.url) { fundir(musica, objetivo, 600); return; }
  if (musica) { const m = musica; fundir(m, 0, 1500, () => m.pause()); }
  const a = new Audio(d.url);
  a.loop = true; a.volume = 0; a.dataset.url = d.url;
  musica = a;
  a.play().then(() => fundir(a, objetivo, 1500)).catch(() => {});
}

export function aplicarTema(t) {
  const raiz = document.body;
  const s = Math.max(0, Number(t?.transicion) || 0);
  raiz.style.setProperty("--tema-transicion", `${s}s`);
  raiz.dataset.hora = t?.hora || "";
  raiz.dataset.tension = t?.tension || "";
  raiz.classList.toggle("flashback", !!t?.flashback);
}

function idYouTube(url) {
  const m = String(url).match(/(?:youtu\.be\/|v=|embed\/)([\w-]{6,})/);
  return m ? m[1] : null;
}

function quitarMedio() {
  const capa = document.getElementById("m-medio");
  if (!capa) return;
  if (medio?.id) cerrado = medio.id;
  capa.classList.add("oculto");
  capa.innerHTML = "";
  apagadoMusica = 1;
  ajustarMusica();
}

function mostrarMedio() {
  const capa = document.getElementById("m-medio");
  if (!capa) return;
  if (!medio?.url || !opciones.activo() || cerrado === medio.id) {
    if (!capa.classList.contains("oculto")) { capa.classList.add("oculto"); capa.innerHTML = ""; apagadoMusica = 1; ajustarMusica(); }
    return;
  }
  if (capa.dataset.id === medio.id && !capa.classList.contains("oculto")) return;
  capa.dataset.id = medio.id;
  // Una imagen ocupa la escena y deja a la vista la mesa; una cinemática lo tapa todo.
  capa.dataset.tipo = medio.tipo === "imagen" ? "imagen" : "video";
  let contenido = "";
  if (medio.tipo === "youtube") {
    const id = idYouTube(medio.url);
    contenido = id ? `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&controls=0&rel=0&modestbranding=1&playsinline=1" title="${medio.nombre || "Vídeo"}" allow="autoplay; encrypted-media" allowfullscreen></iframe>` : "";
  } else if (medio.tipo === "imagen") {
    contenido = '<img alt="">';
  } else {
    contenido = '<video autoplay playsinline></video>';
  }
  capa.innerHTML = `${contenido}<button type="button" class="mj-boton-fino m-medio-cerrar">${opciones.esDJ() ? "Quitar para todos" : "Cerrar"}</button>`;
  const img = capa.querySelector("img");
  if (img) img.src = medio.url;
  const v = capa.querySelector("video");
  if (v) {
    v.src = medio.url;
    v.volume = vol();
    v.addEventListener("ended", quitarMedio);
    v.play().catch(() => { v.controls = true; });
  }
  capa.classList.remove("oculto");
  // Mientras hay vídeo, la música baja.
  apagadoMusica = medio.tipo === "imagen" ? 1 : 0.2;
  ajustarMusica();
}

export function iniciarAmbienteMesa(op) {
  opciones = { ...opciones, ...op };
  document.getElementById("m-medio")?.addEventListener("click", (e) => {
    if (!e.target.closest(".m-medio-cerrar")) return;
    if (opciones.esDJ()) opciones.quitarParaTodos?.(); else quitarMedio();
  });

  let primerSonido = true;
  onSnapshot(doc(db, "mesa", "sonido"), (s) => {
    const d = s.data();
    if (primerSonido) { primerSonido = false; return; }
    if (!d?.url || !opciones.activo()) return;
    const a = new Audio(d.url);
    a.volume = vol();
    a.play().catch(() => {});
  }, () => {});

  onSnapshot(doc(db, "mesa", "musica"), (s) => { datosMusica = s.exists() ? s.data() : null; ajustarMusica(); }, () => {});
  onSnapshot(doc(db, "mesa", "tema"), (s) => aplicarTema(s.exists() ? s.data() : null), () => {});
  onSnapshot(doc(db, "mesa", "multimedia"), (s) => { medio = s.exists() ? s.data() : null; mostrarMedio(); }, () => {});
}

// Llamar cuando cambia si se está jugando (entrar o salir de la mesa) o el volumen.
export function refrescarAmbienteMesa() {
  ajustarMusica();
  mostrarMedio();
}

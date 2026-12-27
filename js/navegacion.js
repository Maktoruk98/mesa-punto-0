// Navegación de la Vista del DJ: siete espacios (Inicio, Mis escenas, Personajes, Objetos, Mundo, Multimedia, Manual)
// con sus secciones, más la campana (chats y puente).
// - El botón de una sección (data-seccion) sigue siendo quien la abre (dj.js); aquí solo se decide
//   qué grupo de pestañas se ve, se recuerda la última sección de cada espacio y se lleva la dirección
//   (dj.html#mapa), para que Atrás, Adelante y recargar funcionen.
// - Teclas 1 a 7: cambiar de espacio. Repetir la tecla pasa a la sección siguiente.
// - También guarda lo último abierto, para ofrecerlo en el buscador.

const $ = (id) => document.getElementById(id);
const CLAVE = "punto0-vista-dj";

// Se guarda en este navegador. Si no se puede (modo privado), todo funciona igual, sin recordar.
let memoria = { ultima: {}, recientes: [], abiertos: {} };
try { memoria = { ...memoria, ...JSON.parse(localStorage.getItem(CLAVE) || "{}") }; } catch { /* sin memoria */ }
function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(memoria)); } catch { /* sin memoria */ } }

const boton = (seccion) => document.querySelector(`#secciones [data-seccion="${CSS.escape(seccion)}"]`);
const grupoDe = (b) => b.closest("[data-grupo]").dataset.grupo;
const seccionesDe = (grupo) => [...document.querySelectorAll(`#secciones [data-grupo="${grupo}"] [data-seccion]`)].map((b) => b.dataset.seccion);
const actual = () => document.querySelector('#secciones [data-seccion][aria-selected="true"]')?.dataset.seccion || "inicio";

export function irA(seccion) { boton(seccion)?.click(); }

// Secciones con su espacio, para el buscador.
export function listaSecciones() {
  return [...document.querySelectorAll("#secciones [data-seccion]")].map((b) => ({
    id: b.dataset.seccion,
    titulo: b.querySelector(".rail-texto").textContent.trim(),
    espacio: document.querySelector(`[data-espacio="${grupoDe(b)}"]`)?.firstChild.textContent.trim() || "Avisos"
  }));
}

/* ---------- lo último abierto ---------- */

export function anotarReciente({ grupo, id, titulo, meta }) {
  if (!id || String(id).startsWith("puente:")) return;
  memoria.recientes = [{ grupo, id, titulo, meta }, ...memoria.recientes.filter((r) => !(r.grupo === grupo && r.id === id))].slice(0, 6);
  guardar();
}
export const recientes = () => memoria.recientes;

function apuntarListas() {
  const listas = [["fichas-lista", "id", "personajes"], ["mundo-lista", "articulo", "mundo"], ["bib-lista", "id", "biblioteca"]];
  for (const [lista, dato, grupo] of listas) {
    $(lista).addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b?.dataset[dato]) return;
      anotarReciente({ grupo, id: b.dataset[dato], titulo: b.firstElementChild?.firstChild?.textContent.trim() || b.textContent.trim(), meta: b.querySelector(".meta")?.textContent.trim() || "" });
    }, true);
  }
}

/* ---------- espacios ---------- */

function mostrar(seccion) {
  const b = boton(seccion);
  if (!b) return;
  const grupo = grupoDe(b);
  document.querySelectorAll("#secciones [data-grupo]").forEach((g) => { g.hidden = g.dataset.grupo !== grupo; });
  document.querySelectorAll("#espacios [data-espacio]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.espacio === grupo)));
  $("campana")?.setAttribute("aria-pressed", String(grupo === "avisos"));
  document.querySelectorAll("[data-solo-grupo]").forEach((x) => { x.hidden = x.dataset.soloGrupo !== grupo; });
  document.querySelectorAll("#secciones [data-seccion]").forEach((x) => { x.tabIndex = x === b ? 0 : -1; });
  document.body.dataset.seccion = seccion;
  document.title = `${b.querySelector(".rail-texto").textContent.trim()} · Punto 0`;
  // Personajes tiene dos niveles: Jugadores (con sus secciones) y NPCs.
  const sub = b.closest("[data-subgrupo]");
  if (grupo === "personajes") {
    document.querySelector('[data-subgrupo="jugadores"]').hidden = !sub;
    document.querySelector("[data-ir-jugadores]").setAttribute("aria-pressed", String(!!sub));
    if (sub) memoria.ultima.jugadores = seccion;
  }
  memoria.ultima[grupo] = seccion;
  guardar();
}

function abrirEspacio(grupo, avanzar = false) {
  const lista = seccionesDe(grupo);
  const ahora = actual();
  if (lista.includes(ahora)) {
    if (avanzar) irA(lista[(lista.indexOf(ahora) + 1) % lista.length]);
    return;
  }
  irA(lista.includes(memoria.ultima[grupo]) ? memoria.ultima[grupo] : lista[0]);
}

// El aviso de un espacio suma los de sus secciones (solicitudes, chats y puente).
function pintarAvisos() {
  document.querySelectorAll("#espacios [data-espacio]").forEach((e) => {
    const n = [...document.querySelectorAll(`#secciones [data-grupo="${e.dataset.espacio}"] .contador-puente:not(.oculto)`)]
      .reduce((s, c) => s + (Number(c.textContent) || 0), 0);
    const aviso = e.querySelector("[data-aviso]");
    aviso.textContent = n || "";
    aviso.classList.toggle("oculto", !n);
  });
  // La campana suma chats y puente.
  const n = [...document.querySelectorAll('#secciones [data-grupo="avisos"] .contador-puente:not(.oculto)')].reduce((s, c) => s + (Number(c.textContent) || 0), 0);
  const c = $("campana-aviso");
  if (c) { c.textContent = n || ""; c.classList.toggle("oculto", !n); }
}

const deLaDireccion = () => {
  const s = decodeURIComponent(location.hash.slice(1));
  return s && /^[a-z]+$/.test(s) && boton(s) ? s : null;
};

// Se llama cuando ya están en marcha todas las secciones (el mapa se dibuja al abrir la suya).
export function iniciarNavegacion() {
  let desdeHistorial = false;

  $("secciones").addEventListener("click", (e) => {
    const s = e.target.closest("[data-seccion]")?.dataset.seccion;
    if (!s) return;
    const cambia = document.body.dataset.seccion !== s;
    mostrar(s);
    if (cambia) document.querySelector(".app-contenido").scrollTop = 0;
    if (!desdeHistorial && deLaDireccion() !== s) history.pushState(null, "", `#${s}`);
  });
  document.querySelector("[data-ir-jugadores]").addEventListener("click", () => irA(memoria.ultima.jugadores || "fichas"));
  $("espacios").addEventListener("click", (e) => {
    const g = e.target.closest("[data-espacio]")?.dataset.espacio;
    if (g) abrirEspacio(g);
  });
  // Los cuadros del Inicio y la campana abren su espacio.
  document.addEventListener("click", (e) => {
    const g = e.target.closest("[data-ir-espacio]")?.dataset.irEspacio;
    if (g) abrirEspacio(g);
  });
  $("campana")?.addEventListener("click", () => abrirEspacio("avisos"));

  const seguirDireccion = () => {
    const s = deLaDireccion() || "inicio";
    if (s === actual()) return;
    desdeHistorial = true;
    irA(s);
    desdeHistorial = false;
  };
  window.addEventListener("popstate", seguirDireccion);

  // Flechas dentro de las pestañas, como en cualquier barra de pestañas.
  $("secciones").addEventListener("keydown", (e) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key) || !e.target.dataset.seccion) return;
    e.preventDefault();
    const lista = seccionesDe(grupoDe(e.target));
    const i = lista.indexOf(e.target.dataset.seccion);
    const j = e.key === "Home" ? 0 : e.key === "End" ? lista.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + lista.length) % lista.length;
    irA(lista[j]);
    boton(lista[j]).focus();
  });

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
    if (document.querySelector(".visor-tirada:not(.oculto), dialog[open]")) return;
    const g = document.querySelectorAll("#espacios [data-espacio]")[Number(e.key) - 1];
    if (g && /^[1-9]$/.test(e.key)) { e.preventDefault(); abrirEspacio(g.dataset.espacio, true); }
  });

  // Menú «Más»: se cierra al pulsar fuera, al elegir o con Escape.
  const mas = $("menu-mas");
  document.addEventListener("click", (e) => { if (mas.open && (!mas.contains(e.target) || e.target.closest(".menu-mas-opcion"))) mas.open = false; });
  mas.addEventListener("keydown", (e) => { if (e.key === "Escape" && mas.open) { mas.open = false; mas.querySelector("summary").focus(); } });

  // Los bloques plegables recuerdan cómo los dejaste.
  document.querySelectorAll("details[data-recordar]").forEach((d) => {
    d.open = !!memoria.abiertos[d.dataset.recordar];
    d.addEventListener("toggle", () => { memoria.abiertos[d.dataset.recordar] = d.open; guardar(); });
  });

  apuntarListas();
  new MutationObserver(pintarAvisos).observe($("secciones"), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class"] });
  pintarAvisos();

  mostrar(actual());
  seguirDireccion();
}

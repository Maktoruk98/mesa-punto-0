// Pestaña Mapa del panel del DJ: dos islas fijas (datos/mapa-base.json) y lo que el DJ va añadiendo.
// mapa/capas: {
//   nombres: { islas: {id: nombre}, ciudades: {id: nombre}, distritos: {id: nombre} },
//   puntos: [{ id, cat, nombre, nota, x, y, oculto }],
//   lineas: [{ id, nombre, tipo, color, oculto, vertices: [{ x, y, parada, nombre }] }],
//     tipo "carretera" o "camino": rutas sin paradas; oculto = no lo ven los jugadores.
//   actualizado
// }
// Solo el DJ lo lee y lo escribe (lo cubre la regla general de firestore.rules).
// mapaPublico/capas: la misma información sin nada oculto; es lo que ven los jugadores en la Mesa.
//   Además guarda el viaje del grupo: viaje: { ruta: [x,y,…], inicio, duracion, desplazamiento, pausa, oculto }
//   (ver rutas.js). Lo escribe el DJ desde la pestaña Viaje; cada pantalla calcula dónde va el grupo.
import { db, escapar } from "./firebase.js";
import { VERSION } from "./version.js";
import { VisorMapa, ICONOS, dentroPoly } from "./mapa-dibujo.js";
import { cargarTopo, calcularAire, nivelAireEn, alturaEn, VIENTOS, NIVELES_AIRE } from "./mapa-vistas.js";
import { construirRed, rutaPorCalles, rutaPorLinea, aplanar, posicionViaje, aplicarViaje } from "./rutas.js";
import { doc, onSnapshot, setDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const REF = () => doc(db, "mapa", "capas");
const REF_PUBLICO = () => doc(db, "mapaPublico", "capas");
let publicado = false;

// Copia para los jugadores: sin puntos ni caminos ocultos.
async function publicar(datos) {
  const publico = {
    nombres: datos.nombres || {},
    puntos: (datos.puntos || []).filter((p) => !p.oculto && !CATEGORIAS[p.cat]?.oculto),
    lineas: (datos.lineas || []).filter((l) => !l.oculto),
    actualizado: serverTimestamp()
  };
  // mergeFields: sustituye estos campos enteros y deja el viaje del grupo como esté.
  try { await setDoc(REF_PUBLICO(), publico, { mergeFields: ["nombres", "puntos", "lineas", "actualizado"] }); } catch (e) {
    indicador(e.code === "permission-denied" ? "Guardado, pero los jugadores no lo ven: actualiza las reglas de Firebase" : "Guardado, pero no se ha podido publicar para los jugadores.", true);
  }
}

// ---------- categorías de puntos ----------
const GRIS = "#5f6b7a";
export const CATEGORIAS = {
  hospital: { nombre: "Hospital", grupo: "importante", color: "#d93025", icono: "hospital", nombres: ["Hospital General", "Hospital del Norte", "Clínica San Rafael", "Hospital Universitario", "Centro de Salud"] },
  iglesia: { nombre: "Iglesia", grupo: "importante", color: GRIS, icono: "iglesia", nombres: ["Catedral", "Iglesia Mayor", "Capilla del Puerto", "Basílica", "Parroquia del Carmen", "Ermita"] },
  comisaria: { nombre: "Comisaría", grupo: "importante", color: GRIS, icono: "policia", nombres: ["Comisaría Central", "Comisaría de Distrito", "Cuartel de la Guardia", "Puesto de Policía"] },
  oficial: { nombre: "Edificio oficial", grupo: "importante", color: GRIS, icono: "oficial", nombres: ["Ayuntamiento", "Delegación del Estado", "Juzgados", "Archivo Municipal", "Oficina del Censo"] },
  educacion: { nombre: "Educación", grupo: "importante", color: GRIS, icono: "escuela", nombres: ["Universidad", "Instituto", "Escuela Pública", "Facultad de Ciencias", "Biblioteca Municipal"] },
  cultura: { nombre: "Museo o cultura", grupo: "importante", color: "#12858f", icono: "museo", nombres: ["Museo de Historia", "Teatro Principal", "Auditorio", "Museo de Ciencias", "Galería de Arte"] },
  estacion: { nombre: "Estación", grupo: "importante", color: "#1a73e8", icono: "tren", nombres: ["Estación Central", "Estación del Norte", "Terminal de Autobuses", "Estación Marítima"] },
  puerto: { nombre: "Puerto o muelle", grupo: "importante", color: "#1a73e8", icono: "ancla", nombres: ["Puerto Comercial", "Muelle de Pescadores", "Terminal de Ferris", "Puerto Deportivo"] },
  industria: { nombre: "Industria", grupo: "importante", color: GRIS, icono: "fabrica", nombres: ["Gasificadora", "Central Eléctrica", "Fábrica de Conservas", "Astilleros", "Planta de Reciclaje"] },
  monumento: { nombre: "Monumento", grupo: "importante", color: "#12858f", icono: "estrella", nombres: ["Mirador", "Plaza de la Memoria", "Faro", "Torre del Reloj", "Fuente Vieja"] },
  acceso: { nombre: "Entrada o salida", grupo: "importante", color: "#188038", icono: "entrada", nombres: ["Salida de emergencia", "Entrada", "Acceso de servicio", "Salida", "Boca de metro"] },
  trama: { nombre: "Lugar de trama", grupo: "importante", color: "#a142f4", icono: "bandera", oculto: true, nombres: ["Lugar clave"] },
  bar: { prefijo: "Bar", nombre: "Bar", grupo: "negocio", color: "#e8710a", icono: "comida", nombres: ["Bar La Esquina", "Bar Central", "Taberna del Puerto", "Bar El Farol", "Bodega Vieja", "Bar La Escama", "Cervecería Nueva", "Bar Los Faroles"] },
  restaurante: { prefijo: "Restaurante", nombre: "Restaurante", grupo: "negocio", color: "#e8710a", icono: "comida", nombres: ["Casa Galapa", "Ramen Hongo", "Asador del Norte", "Restaurante La Marea", "Fonda Real", "Marisquería El Ancla", "Casa Fermín"] },
  cafe: { prefijo: "Café", nombre: "Cafetería", grupo: "negocio", color: "#e8710a", icono: "taza", nombres: ["Café Alba", "Café del Reloj", "Pastelería Mediana", "Horno de Leña", "Café Lumbre", "Churrería La Plaza"] },
  tienda: { prefijo: "Tienda", nombre: "Tienda", grupo: "negocio", color: "#1a73e8", icono: "bolsa", nombres: ["Ultramarinos", "Electrónica Voltio", "Ferretería Tuerca", "Librería Papel", "Moda Urbana", "Quiosco", "Floristería"] },
  mercado: { prefijo: "Mercado", nombre: "Mercado o súper", grupo: "negocio", color: "#1a73e8", icono: "bolsa", nombres: ["Mercado de Abastos", "Supermercado Ahorro", "Mercado del Puerto", "Supermercado 24h"] },
  barkla: { prefijo: "Barkla", nombre: "Barkla", grupo: "negocio", color: "#0b8a8a", icono: "rayo", nombres: ["Barkla 24h", "Barkla Pistón", "Barkla Voltio", "Barkla del Andén", "Barkla Engranaje", "Barkla Tuerca"] },
  hotel: { prefijo: "Hotel", nombre: "Hotel", grupo: "negocio", color: "#d01884", icono: "cama", nombres: ["Hotel Central", "Hostal del Puerto", "Hotel Bahía", "Pensión La Estrella", "Hotel Mirador"] },
  ocio: { prefijo: "Sala", nombre: "Club u ocio", grupo: "negocio", color: "#a142f4", icono: "musica", nombres: ["Club Nocturno", "Sala Eco", "Cine Estrella", "Bolera", "Salón Recreativo"] },
  taller: { prefijo: "Taller", nombre: "Taller o servicios", grupo: "negocio", color: GRIS, icono: "herramienta", nombres: ["Taller Goblin Exprés", "Taller Mecánico", "Reparaciones Clank", "Lavandería", "Cerrajería"] },
  farmacia: { prefijo: "Farmacia", nombre: "Farmacia", grupo: "negocio", color: "#188038", icono: "hospital", nombres: ["Farmacia", "Farmacia 24h", "Farmacia Central"] },
  banco: { nombre: "Banco", grupo: "negocio", color: GRIS, icono: "oficial", nombres: ["Banco Central", "Caja de Ahorros", "Banco del Puerto"] },
  grupo: { nombre: "El grupo (estáis aquí)", grupo: "otro", color: "#12a58f", icono: "bandera", nombres: ["El grupo"] },
  otro: { nombre: "Otro", grupo: "otro", color: "#5f6368", icono: "punto", nombres: ["Lugar"] }
};
const GRUPOS = [["importante", "Edificios importantes"], ["negocio", "Negocios"], ["otro", "Otros"]];
const TIPOS_LINEA = { metro: "Metro", tren: "Tren", tranvia: "Tranvía", autobus: "Autobús", ferry: "Ferri", carretera: "Carretera", camino: "Camino o sendero" };
const esRuta = (l) => l?.tipo === "carretera" || l?.tipo === "camino";
const PALETA = ["#e53935", "#1e88e5", "#43a047", "#fb8c00", "#8e24aa", "#00897b", "#fdd835", "#6d4c41", "#d81b60", "#546e7a"];

// ---------- estado ----------
let base = null, visor = null;
let estado = vacio();
let ultimo = "";            // última versión guardada o recibida
let temporizador = null;
let historial = [];
let previo = null;          // copia al empezar a escribir en un campo
let pestana = "lugares";
let modo = null;            // { tipo: 'punto', cat } | { tipo: 'trazar' } | { tipo: 'ruta' }
let viaje = null;           // viaje del grupo en curso (de mapaPublico/capas)
let plan = { marcas: [], modos: [], min: 2, seg: 0, oculto: false };
let red = null, rutaPlan = null, errorPlan = "";
let animacion = null, limpiando = false;
let seleccion = null;       // { tipo: 'punto'|'linea'|'distrito', id }
let ciudadDistritos = "c1";
let mensajeReparto = "";
let activado = false;
let vista = "normal";        // 'normal' | 'topo' | 'aire' | 'noche'
let viento = "poniente";
let topoDatos = null, cargandoTopo = null;
try { vista = localStorage.getItem("mapa-vista") || "normal"; viento = localStorage.getItem("mapa-viento") || "poniente"; } catch { /* sin almacenamiento */ }
if (!VIENTOS[viento]) viento = "poniente";

function vacio() { return { nombres: { islas: {}, ciudades: {}, distritos: {} }, puntos: [], lineas: [] }; }
function normalizar(d) {
  return {
    nombres: { islas: { ...(d?.nombres?.islas || {}) }, ciudades: { ...(d?.nombres?.ciudades || {}) }, distritos: { ...(d?.nombres?.distritos || {}) } },
    puntos: Array.isArray(d?.puntos) ? d.puntos : [],
    lineas: Array.isArray(d?.lineas) ? d.lineas : []
  };
}
const nuevoId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const json = () => JSON.stringify(estado);

export function iniciarMapa() {
  onSnapshot(REF(), (snap) => {
    if (snap.metadata.hasPendingWrites || temporizador) return;
    const nuevo = normalizar(snap.exists() ? snap.data() : {});
    const j = JSON.stringify(nuevo);
    if (j === ultimo) return;
    estado = nuevo; ultimo = j;
    if (!publicado) { publicado = true; publicar(JSON.parse(j)); }
    if (seleccion && !existe(seleccion)) seleccion = null;
    if (visor) { sincronizar(); if (!document.activeElement?.closest("#mapa-panel")) pintarPanel(); }
  }, (e) => console.warn("No se ha podido leer el mapa", e));
  onSnapshot(REF_PUBLICO(), (snap) => {
    viaje = snap.exists() ? (snap.data({ serverTimestamps: "estimate" }).viaje || null) : null;
    if (visor) { sincronizar(); if (pestana === "viaje") pintarPanel(); }
    animarViaje();
  }, () => {});
  document.querySelector(".pestanas")?.addEventListener("click", (e) => {
    if (e.target.closest("button")?.dataset.seccion === "mapa") activar();
  });
  // Ir a un sitio del mapa desde el buscador: "p:" punto, "l:" línea, "c:" ciudad, "d:" distrito, "i:" isla.
  window.addEventListener("puente:ir", async (e) => {
    if (e.detail.coleccion !== "mapa") return;
    await activar();
    if (!visor) return;
    requestAnimationFrame(() => irAElemento(e.detail.id));
  });
}

function irAElemento(clave) {
  const [tipo, id] = String(clave).split(":");
  visor.redimensionar();
  if (tipo === "p") {
    const p = estado.puntos.find((q) => q.id === id);
    if (!p) return;
    seleccion = { tipo: "punto", id }; pestana = "puntos"; modo = null;
    visor.irA(p.x, p.y, Math.max(visor.vista.s, 0.8));
  } else if (tipo === "l") {
    const l = estado.lineas.find((q) => q.id === id);
    if (!l) return;
    seleccion = { tipo: "linea", id }; pestana = "transporte"; modo = null;
    if (l.vertices.length) {
      const xs = l.vertices.map((v) => v.x), ys = l.vertices.map((v) => v.y);
      visor.encuadrar(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), 90);
    }
  } else if (tipo === "c") {
    const c = ciudad(id);
    if (!c) return;
    visor.irA(c.centro[0], c.centro[1], Math.min(visor.w, visor.h) / (c.radio * 2.6));
  } else if (tipo === "d") {
    const dd = visor.distritos.find((q) => q.id === id);
    if (!dd) return;
    seleccion = { tipo: "distrito", id }; modo = null;
    visor.encuadrar(dd.caja[0], dd.caja[1], dd.caja[2], dd.caja[3], 80);
  } else if (tipo === "i") {
    const isla = base.islas.find((q) => q.id === id);
    if (!isla) return;
    const xs = [], ys = [];
    for (const poly of isla.poly) for (const r of poly) for (let k = 0; k < r.length; k += 2) { xs.push(r[k]); ys.push(r[k + 1]); }
    if (xs.length) visor.encuadrar(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), 60);
  }
  sincronizar(); pintarPanel();
}

function existe(sel) {
  if (sel.tipo === "punto") return estado.puntos.some((p) => p.id === sel.id);
  if (sel.tipo === "linea") return estado.lineas.some((l) => l.id === sel.id);
  return true;
}

// ---------- guardar y deshacer ----------
function guardar() {
  clearTimeout(temporizador);
  indicador("Guardando…");
  temporizador = setTimeout(async () => {
    const datos = JSON.parse(json());
    ultimo = JSON.stringify(datos);
    try {
      await setDoc(REF(), { ...datos, actualizado: serverTimestamp() });
      indicador("Guardado");
      await publicar(datos);
    } catch (e) {
      console.error(e);
      indicador(e.code === "permission-denied" ? "Firebase no deja guardar el mapa: revisa las reglas" : "No se ha podido guardar. Revisa la conexión.", true);
    }
    temporizador = null;
  }, 700);
}
function indicador(t, error) {
  const el = $("mapa-guardado");
  if (!el) return;
  el.textContent = t;
  el.classList.toggle("error", !!error);
}
function apuntar() {
  historial.push(json());
  if (historial.length > 80) historial.shift();
  pintarBotonDeshacer();
}
function cambiar(fn, { panel = true } = {}) {
  apuntar();
  fn();
  sincronizar();
  guardar();
  if (panel) pintarPanel();
}
function deshacer() {
  if (!historial.length) return;
  estado = normalizar(JSON.parse(historial.pop()));
  if (seleccion && !existe(seleccion)) seleccion = null;
  sincronizar(); guardar(); pintarPanel(); pintarBotonDeshacer();
}
function pintarBotonDeshacer() {
  const b = $("mapa-deshacer");
  if (b) b.disabled = !historial.length;
}

function sincronizar() {
  if (!visor) return;
  visor.nombres = estado.nombres;
  visor.puntos = estado.puntos;
  visor.lineas = estado.lineas;
  visor.seleccion = seleccion;
  visor.resaltado = seleccion?.tipo === "distrito" ? seleccion.id : null;
  visor.trazo = null;
  pintarViajeEnVisor();
  if (vista === "aire") visor.aire = calcularAire(base, estado.puntos, viento, topoDatos?.altura);
  visor.dibujar();
  pintarAviso();
}

// ---------- viaje del grupo ----------
function viajeActivo() {
  const pos = posicionViaje(viaje);
  return pos && !pos.terminado ? pos : null;
}
function pintarViajeEnVisor() {
  if (!visor) return;
  visor.recorrido = null;
  if (viajeActivo()) { aplicarViaje(visor, estado.puntos, viaje, { verRuta: true }); return; }
  if (pestana === "viaje" && plan.marcas.length) visor.recorrido = { ruta: rutaPlan || [], f: 0, ver: !!rutaPlan, marcas: plan.marcas };
}
// Mientras el grupo va de camino, se redibuja unas diez veces por segundo.
function animarViaje() {
  if (animacion) return;
  if (!viajeActivo() && !(viaje && !limpiando)) return;
  animacion = setInterval(() => {
    const pos = posicionViaje(viaje);
    if (visor && !$("seccion-mapa")?.classList.contains("oculto")) {
      pintarViajeEnVisor(); visor.dibujar();
      actualizarProgreso(pos);
    }
    if (!pos || pos.terminado) {
      clearInterval(animacion); animacion = null;
      // Ha llegado: se quita el viaje (el punto del grupo ya está en el destino).
      if (pos?.terminado && !limpiando) {
        limpiando = true;
        updateDoc(REF_PUBLICO(), { viaje: null }).catch(() => {}).finally(() => { limpiando = false; });
      }
      if (visor) { sincronizar(); if (pestana === "viaje") pintarPanel(); }
    }
  }, 100);
}
function actualizarProgreso(pos) {
  const barra = $("mapa-viaje-barra"), texto = $("mapa-viaje-texto");
  if (!pos || !barra || !texto) return;
  barra.style.width = `${Math.round(pos.f * 100)}%`;
  const s = Math.ceil(pos.restanteMs / 1000);
  texto.textContent = `${pos.pausado ? "En pausa · " : ""}Quedan ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} · ${Math.round(pos.f * 100)} %`;
}

function recalcularPlan() {
  errorPlan = ""; rutaPlan = null;
  const m = plan.marcas;
  plan.modos = plan.modos.slice(0, Math.max(0, m.length - 1));
  while (plan.modos.length < m.length - 1) plan.modos.push("calles");
  if (m.length < 2) { sincronizar(); return; }
  red = red || construirRed(base);
  const tramos = [];
  for (let i = 0; i < m.length - 1; i++) {
    const modoTramo = plan.modos[i];
    let t = null;
    if (modoTramo === "recta") t = [m[i], m[i + 1]];
    else if (modoTramo.startsWith("linea:")) t = rutaPorLinea(estado.lineas.find((l) => l.id === modoTramo.slice(6)), m[i], m[i + 1]);
    else t = rutaPorCalles(red, m[i], m[i + 1]);
    if (!t) {
      errorPlan = modoTramo === "calles"
        ? `El tramo ${i + 1} no se puede hacer por calles (¿cruza de una isla a otra?). Ponlo en línea recta o por una línea de transporte.`
        : `El tramo ${i + 1} no se puede hacer por esa línea.`;
      sincronizar();
      return;
    }
    tramos.push(t);
  }
  rutaPlan = aplanar(tramos);
  sincronizar();
}

async function empezarViaje() {
  const panel = $("mapa-panel");
  const min = Math.max(0, Number(panel.querySelector('[data-viaje="min"]')?.value) || 0);
  const seg = Math.max(0, Number(panel.querySelector('[data-viaje="seg"]')?.value) || 0);
  plan.min = min; plan.seg = seg;
  plan.oculto = !!panel.querySelector('[data-viaje="oculto"]')?.checked;
  const duracion = (min * 60 + seg) * 1000;
  if (!rutaPlan || duracion <= 0) { errorPlan = !rutaPlan ? "Marca al menos dos puntos." : "Pon cuánto tiene que tardar."; pintarPanel(); return; }
  const destino = plan.marcas[plan.marcas.length - 1].map(Math.round);
  // El punto del grupo se guarda ya en el destino; mientras dura el viaje se dibuja por el camino.
  cambiar(() => {
    let g = estado.puntos.find((p) => p.cat === "grupo");
    if (!g) { g = { id: nuevoId("p"), cat: "grupo", nombre: "El grupo", nota: "", x: destino[0], y: destino[1], oculto: false }; estado.puntos.push(g); }
    g.x = destino[0]; g.y = destino[1];
  }, { panel: false });
  try {
    await setDoc(REF_PUBLICO(), { viaje: { ruta: rutaPlan, inicio: serverTimestamp(), duracion, desplazamiento: 0, pausa: null, oculto: plan.oculto } }, { merge: true });
    plan = { marcas: [], modos: [], min, seg, oculto: plan.oculto };
    rutaPlan = null; modo = null; errorPlan = "";
  } catch (e) {
    errorPlan = e.code === "permission-denied" ? "Firebase no deja guardar el viaje: actualiza las reglas." : "No se ha podido empezar el viaje. Revisa la conexión.";
  }
  sincronizar(); pintarPanel();
}

async function controlViaje(accion) {
  const pos = posicionViaje(viaje);
  if (!pos) return;
  try {
    if (accion === "pausar") await updateDoc(REF_PUBLICO(), { "viaje.pausa": Math.round(pos.f * Number(viaje.duracion)) });
    else if (accion === "seguir") await updateDoc(REF_PUBLICO(), { "viaje.inicio": serverTimestamp(), "viaje.desplazamiento": Number(viaje.pausa) || 0, "viaje.pausa": null });
    else if (accion === "llegar") await updateDoc(REF_PUBLICO(), { viaje: null });
    else if (accion === "parar") {
      // Se queda donde va ahora mismo.
      cambiar(() => { const g = estado.puntos.find((p) => p.cat === "grupo"); if (g) { g.x = Math.round(pos.x); g.y = Math.round(pos.y); } }, { panel: false });
      await updateDoc(REF_PUBLICO(), { viaje: null });
    }
  } catch { indicador("No se ha podido cambiar el viaje. Revisa la conexión.", true); }
}

// ---------- nombres ----------
const ciudad = (id) => base.ciudades.find((c) => c.id === id);
const nombreCiudad = (c) => estado.nombres.ciudades[c.id] || c.nombre;
const nombreDistrito = (d) => estado.nombres.distritos[d.id] || d.nombre;
const nombreIsla = (i) => estado.nombres.islas[i.id] || i.nombre;
function lugarDe(x, y) {
  const d = visor.distritoEn(x, y);
  if (d) return `${nombreCiudad(ciudad(d.ciudad))} · ${nombreDistrito(d)}`;
  const c = visor.ciudadEn(x, y);
  if (c) return nombreCiudad(c);
  const isla = base.islas.find((i) => i.poly.some((p) => dentroPoly(x, y, p)));
  return isla ? `${nombreIsla(isla)}, fuera de las ciudades` : "En el mar";
}
const COLETILLAS = ["La Luna", "El Rincón", "Los Arcos", "El Cruce", "La Parada", "El Andén", "La Farola", "El Muelle", "Las Palmas",
  "La Bruma", "El Faro", "La Esquina Azul", "El Reloj", "La Marea", "El Engranaje", "Los Pinos", "La Plaza", "El Mirlo", "La Niebla",
  "El Puente", "La Estrella", "El Ancla", "Los Tilos", "La Escarcha", "El Olmo", "La Lumbre", "El Telar", "La Brújula", "El Cobre", "La Salina"];
function nombreLibre(cat, x, y) {
  const c = CATEGORIAS[cat] || CATEGORIAS.otro;
  const usados = new Set(estado.puntos.filter((p) => p.cat === cat).map((p) => p.nombre));
  const libre = c.nombres.find((n) => !usados.has(n));
  if (libre) return libre;
  if (c.prefijo) {
    const opciones = COLETILLAS.map((w) => `${c.prefijo} ${w}`).filter((n) => !usados.has(n));
    if (opciones.length) return opciones[Math.floor(Math.random() * opciones.length)];
  }
  const d = visor.distritoEn(x, y);
  const conBarrio = d ? `${c.nombres[0]} · ${nombreDistrito(d)}` : null;
  if (conBarrio && !usados.has(conBarrio)) return conBarrio;
  let n = 2;
  while (usados.has(`${c.nombres[0]} ${n}`)) n++;
  return `${c.nombres[0]} ${n}`;
}
function nombreParada(linea, x, y) {
  const d = visor.distritoEn(x, y);
  const c = d ? null : visor.ciudadEn(x, y);
  let base_ = d ? nombreDistrito(d) : c ? nombreCiudad(c) : `Parada ${linea.vertices.filter((v) => v.parada !== false).length + 1}`;
  const usados = new Set(estado.lineas.flatMap((l) => l.vertices.map((v) => v.nombre)));
  if (!usados.has(base_)) return base_;
  let n = 2;
  while (usados.has(`${base_} ${n}`)) n++;
  return `${base_} ${n}`;
}

// ---------- activar ----------
let cargaMapa = null;
function activar() {
  if (activado) { visor?.redimensionar(); return cargaMapa; }
  activado = true;
  cargaMapa = cargarMapa();
  return cargaMapa;
}

async function cargarMapa() {
  const zona = $("mapa-lienzo");
  try {
    const r = await fetch(`datos/mapa-base.json?v=${VERSION}`);
    if (!r.ok) throw new Error(r.status);
    base = await r.json();
  } catch (e) {
    zona.querySelector(".mapa-cargando").textContent = "No se ha podido cargar el mapa base. Recarga la página.";
    activado = false;
    return;
  }
  zona.querySelector(".mapa-cargando").remove();
  visor = new VisorMapa($("mapa-canvas"), base);
  visor.categorias = CATEGORIAS;
  sincronizar();
  enlazarLienzo();
  enlazarPanel();
  enlazarVistas();
  pintarPanel();
  pintarBotonDeshacer();
}

// ---------- ratón y teclado sobre el mapa ----------
function enlazarLienzo() {
  const cv = $("mapa-canvas");
  let gesto = null;
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  cv.addEventListener("wheel", (e) => {
    e.preventDefault();
    const [x, y] = pos(e);
    visor.zoomEn(x, y, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)));
  }, { passive: false });

  cv.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    cv.setPointerCapture(e.pointerId);
    const [x, y] = pos(e);
    gesto = { x0: x, y0: y, x, y, movido: false, tipo: "mover", vista: { ...visor.vista } };
    if (modo) return;
    const p = visor.puntoBajo(x, y);
    if (p) { gesto.tipo = "punto"; gesto.id = p.id; return; }
    const lsel = seleccion?.tipo === "linea" ? estado.lineas.find((l) => l.id === seleccion.id) : null;
    const v = visor.verticeBajo(lsel, x, y);
    if (v >= 0) { gesto.tipo = "vertice"; gesto.indice = v; }
  });

  cv.addEventListener("pointermove", (e) => {
    const [x, y] = pos(e);
    visor.cursor = visor.aMundo(x, y);
    if (!gesto) {
      lecturaBajoRaton();
      if (modo?.tipo === "trazar") visor.dibujar();
      cv.style.cursor = modo ? "crosshair" : (visor.puntoBajo(x, y) || visor.lineaBajo(x, y)) ? "pointer" : "grab";
      return;
    }
    if (!gesto.movido && Math.hypot(x - gesto.x0, y - gesto.y0) < 4) return;
    if (!gesto.movido) {
      gesto.movido = true;
      if (gesto.tipo === "punto" || gesto.tipo === "vertice") apuntar();
      if (gesto.tipo === "punto") { seleccion = { tipo: "punto", id: gesto.id }; visor.seleccion = seleccion; }
    }
    if (gesto.tipo === "mover") {
      cv.style.cursor = "grabbing";
      visor.vista.x = gesto.vista.x - (x - gesto.x0) / visor.vista.s;
      visor.vista.y = gesto.vista.y - (y - gesto.y0) / visor.vista.s;
      visor.limitar(); visor.dibujar();
    } else if (gesto.tipo === "punto") {
      const p = estado.puntos.find((q) => q.id === gesto.id);
      if (p) { [p.x, p.y] = visor.aMundo(x, y).map(Math.round); visor.dibujar(); }
    } else if (gesto.tipo === "vertice") {
      const l = estado.lineas.find((q) => q.id === seleccion.id);
      if (l) { const v = l.vertices[gesto.indice]; [v.x, v.y] = visor.aMundo(x, y).map(Math.round); visor.dibujar(); }
    }
  });

  const soltar = (e) => {
    if (!gesto) return;
    const g = gesto; gesto = null;
    cv.style.cursor = modo ? "crosshair" : "grab";
    if (g.movido) {
      if (g.tipo === "punto" || g.tipo === "vertice") { guardar(); pintarPanel(); }
      return;
    }
    clic(g.x0, g.y0, e.shiftKey);
  };
  cv.addEventListener("pointerup", soltar);
  cv.addEventListener("pointercancel", () => { gesto = null; });
  cv.addEventListener("pointerleave", () => { visor.cursor = null; if (modo?.tipo === "trazar") visor.dibujar(); });
  cv.addEventListener("dblclick", (e) => { if (modo?.tipo === "trazar") { e.preventDefault(); terminarTrazado(); } });

  document.addEventListener("keydown", (e) => {
    if ($("seccion-mapa")?.classList.contains("oculto")) return;
    const escribiendo = e.target.closest?.("input, textarea, select");
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !escribiendo) { e.preventDefault(); deshacer(); return; }
    if (e.key === "Escape") {
      if (modo?.tipo === "trazar") terminarTrazado(); else if (modo) { modo = null; sincronizar(); pintarPanel(); }
      else if (seleccion) { seleccion = null; sincronizar(); pintarPanel(); }
      return;
    }
    if (e.key === "Enter" && modo?.tipo === "trazar" && !escribiendo) { terminarTrazado(); return; }
    if ((e.key === "Delete" || e.key === "Backspace") && !escribiendo && seleccion?.tipo === "punto") { e.preventDefault(); borrarPunto(seleccion.id); }
  });

  $("mapa-zoom-mas").addEventListener("click", () => visor.zoomEn(visor.w / 2, visor.h / 2, 1.6));
  $("mapa-zoom-menos").addEventListener("click", () => visor.zoomEn(visor.w / 2, visor.h / 2, 1 / 1.6));
  $("mapa-ver-todo").addEventListener("click", () => visor.verTodo());
  $("mapa-deshacer").addEventListener("click", deshacer);
  $("mapa-imagen").addEventListener("click", async () => {
    const blob = await visor.imagen();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mapa-punto-0.png";
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $("mapa-capas-boton").addEventListener("click", () => $("mapa-capas").classList.toggle("oculto"));
  $("mapa-capas").addEventListener("change", (e) => {
    const k = e.target.dataset.capa;
    if (k) { visor.capas[k] = e.target.checked; visor.dibujar(); }
  });
  $("mapa-aviso-fin").addEventListener("click", () => { if (modo?.tipo === "trazar") terminarTrazado(); else { modo = null; sincronizar(); pintarPanel(); } });
}

function clic(x, y, mayus) {
  const [wx, wy] = visor.aMundo(x, y).map(Math.round);
  if (modo?.tipo === "ruta") { plan.marcas.push([wx, wy]); recalcularPlan(); pintarPanel(); return; }
  if (modo?.tipo === "punto") {
    const c = CATEGORIAS[modo.cat];
    const p = { id: nuevoId("p"), cat: modo.cat, nombre: nombreLibre(modo.cat, wx, wy), nota: "", x: wx, y: wy, oculto: !!c.oculto };
    cambiar(() => { estado.puntos.push(p); seleccion = { tipo: "punto", id: p.id }; });
    return;
  }
  if (modo?.tipo === "trazar") {
    const l = estado.lineas.find((q) => q.id === seleccion?.id);
    if (!l) { modo = null; return; }
    cambiar(() => {
      // En carreteras y caminos cada clic es un punto de paso; con Mayús, un punto con nombre.
      const parada = esRuta(l) ? mayus : !mayus;
      l.vertices.push({ x: wx, y: wy, parada, nombre: parada ? nombreParada(l, wx, wy) : "" });
    });
    return;
  }
  const p = visor.puntoBajo(x, y);
  if (p) { seleccion = { tipo: "punto", id: p.id }; pestana = "puntos"; sincronizar(); pintarPanel(); return; }
  const l = visor.lineaBajo(x, y);
  if (l) { seleccion = { tipo: "linea", id: l.id }; pestana = "transporte"; sincronizar(); pintarPanel(); return; }
  if (pestana === "lugares") {
    const d = visor.distritoEn(wx, wy);
    if (d) {
      seleccion = { tipo: "distrito", id: d.id }; ciudadDistritos = d.ciudad;
      sincronizar(); pintarPanel();
      $("mapa-panel").querySelector(`[data-nombre="distritos"][data-id="${d.id}"]`)?.focus();
      return;
    }
  }
  if (seleccion) { seleccion = null; sincronizar(); pintarPanel(); }
}

function terminarTrazado() {
  modo = null;
  const l = estado.lineas.find((q) => q.id === seleccion?.id);
  if (l && !l.vertices.length) {
    cambiar(() => { estado.lineas = estado.lineas.filter((q) => q.id !== l.id); seleccion = null; });
    return;
  }
  sincronizar(); pintarPanel();
}

function pintarAviso() {
  const caja = $("mapa-aviso");
  if (!caja) return;
  let t = "";
  if (modo?.tipo === "punto") t = `Haz clic en el mapa para colocar: ${CATEGORIAS[modo.cat].nombre}. Esc para salir.`;
  if (modo?.tipo === "trazar") t = esRuta(estado.lineas.find((q) => q.id === seleccion?.id))
    ? "Haz clic para dibujar el camino. Con Mayús, un punto con nombre. Intro o doble clic para terminar."
    : "Haz clic para añadir paradas. Con Mayús, punto de paso sin parada. Intro o doble clic para terminar.";
  if (modo?.tipo === "ruta") t = "Haz clic en el mapa para marcar los puntos del recorrido, en orden. Esc para terminar.";
  caja.classList.toggle("oculto", !t);
  $("mapa-aviso-texto").textContent = t;
  $("mapa-aviso-fin").textContent = modo?.tipo === "trazar" ? "Terminar" : "Salir";
}

// ---------- vistas ----------
function enlazarVistas() {
  $("mapa-vistas").addEventListener("click", (e) => {
    const v = e.target.closest("[data-vista]")?.dataset.vista;
    if (v) ponerVista(v);
  });
  $("mapa-leyenda").addEventListener("change", (e) => {
    if (e.target.id !== "mapa-viento") return;
    viento = e.target.value;
    try { localStorage.setItem("mapa-viento", viento); } catch { /* nada */ }
    sincronizar();
  });
  ponerVista(vista);
}

async function ponerVista(v) {
  vista = v;
  try { localStorage.setItem("mapa-vista", v); } catch { /* nada */ }
  document.querySelectorAll("#mapa-vistas [data-vista]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vista === v)));
  $("mapa-lienzo")?.classList.toggle("noche", v === "noche");
  pintarLeyenda();
  if ((v === "topo" || v === "aire") && !topoDatos) {
    if (!cargandoTopo) cargandoTopo = cargarTopo(VERSION).then((d) => { topoDatos = d; visor.topo = d; }).catch((e) => { console.error(e); cargandoTopo = null; });
    $("mapa-leyenda-estado").textContent = "Cargando el relieve…";
    await cargandoTopo;
    if (!topoDatos) { $("mapa-leyenda-estado").textContent = "No se ha podido cargar el relieve. Recarga la página."; return; }
    if (vista !== v) return;
    pintarLeyenda();
  }
  visor.modo = v;
  sincronizar();
}

function pintarLeyenda() {
  const caja = $("mapa-leyenda");
  if (vista === "normal" || vista === "noche") { caja.classList.add("oculto"); caja.innerHTML = ""; return; }
  caja.classList.remove("oculto");
  if (vista === "topo") {
    caja.innerHTML = `
      <strong>Altura</strong>
      <div class="mapa-escala-topo" aria-hidden="true"></div>
      <div class="mapa-escala-numeros"><span>0</span><span>350</span><span>700</span><span>1.050</span><span>1.400 m</span></div>
      <p>Curvas de nivel cada 50 m; las gruesas, cada 250 m.</p>
      <p id="mapa-leyenda-estado" class="mapa-lectura"></p>`;
  } else {
    caja.innerHTML = `
      <strong>Calidad del aire</strong>
      <div class="mapa-niveles-aire">${NIVELES_AIRE.map((n) => `<span><i style="background:rgb(${n.color.join(",")})"></i>${n.nombre}</span>`).join("")}</div>
      <label class="mapa-campo"><span>Viento</span><select id="mapa-viento">${Object.entries(VIENTOS).map(([k, w]) => `<option value="${k}" ${k === viento ? "selected" : ""}>${w.nombre}</option>`).join("")}</select></label>
      <p>Sale del tráfico, la industria, los puertos y la densidad de edificios. Cambia si añades o mueves puntos de industria, puerto o estación.</p>
      <p id="mapa-leyenda-estado" class="mapa-lectura"></p>`;
  }
}

function lecturaBajoRaton() {
  const el = $("mapa-leyenda-estado");
  if (!el || !visor.cursor || vista === "normal" || vista === "noche") return;
  const [x, y] = visor.cursor;
  const enTierra = visor.ciudadEn(x, y) || base.islas.some((i) => i.poly.some((p) => dentroPoly(x, y, p)));
  if (!enTierra) { el.textContent = ""; return; }
  if (vista === "topo") {
    const z = alturaEn(topoDatos?.altura, x, y);
    el.textContent = `Aquí: ${Math.round(z / 10) * 10} m sobre el mar`;
  } else {
    const n = nivelAireEn(visor.aire, x, y);
    el.textContent = n ? `Aquí: ${n.nombre.toLowerCase()}` : "";
  }
}

// ---------- panel lateral ----------
function enlazarPanel() {
  $("mapa-pestanas").addEventListener("click", (e) => {
    const t = e.target.closest("[data-pestana]")?.dataset.pestana;
    if (!t) return;
    pestana = t;
    if (modo?.tipo === "trazar") terminarTrazado();
    modo = null;
    if (seleccion?.tipo === "distrito" && t !== "lugares") seleccion = null;
    sincronizar(); pintarPanel();
  });
  const panel = $("mapa-panel");
  panel.addEventListener("focusin", (e) => { if (e.target.matches("input, textarea, select")) previo = json(); });
  panel.addEventListener("change", (e) => {
    if (previo && previo !== json()) { historial.push(previo); if (historial.length > 80) historial.shift(); pintarBotonDeshacer(); }
    previo = json();
    alCambiar(e);
  });
  panel.addEventListener("input", alEscribir);
  panel.addEventListener("click", alClicPanel);
  panel.addEventListener("mouseover", (e) => {
    const id = e.target.closest("[data-resaltar]")?.dataset.resaltar;
    if (visor && visor.resaltado !== (id || (seleccion?.tipo === "distrito" ? seleccion.id : null))) {
      visor.resaltado = id || (seleccion?.tipo === "distrito" ? seleccion.id : null);
      visor.dibujar();
    }
  });
}

function alEscribir(e) {
  const t = e.target;
  if (t.dataset.nombre) {
    const grupo = estado.nombres[t.dataset.nombre];
    const v = t.value.trim();
    if (!v || v === t.dataset.original) delete grupo[t.dataset.id]; else grupo[t.dataset.id] = v;
  } else if (t.dataset.punto && t.dataset.campo) {
    const p = estado.puntos.find((q) => q.id === t.dataset.punto);
    if (!p) return;
    p[t.dataset.campo] = t.value;
  } else if (t.dataset.linea && (t.dataset.campo || t.dataset.vertice !== undefined)) {
    const l = estado.lineas.find((q) => q.id === t.dataset.linea);
    if (!l) return;
    if (t.dataset.vertice !== undefined) l.vertices[Number(t.dataset.vertice)].nombre = t.value;
    else l[t.dataset.campo] = t.value;
  } else if (t.id === "mapa-buscar") { pintarPanel(true); return; }
  else return;
  visor.dibujar();
  guardar();
}

function alCambiar(e) {
  const t = e.target;
  if (t.dataset.tramo !== undefined) { plan.modos[Number(t.dataset.tramo)] = t.value; recalcularPlan(); pintarPanel(); return; }
  if (t.dataset.viaje) {
    if (t.dataset.viaje === "oculto") plan.oculto = t.checked; else plan[t.dataset.viaje] = Math.max(0, Number(t.value) || 0);
    return;
  }
  if (t.dataset.punto && t.type === "checkbox") {
    const p = estado.puntos.find((q) => q.id === t.dataset.punto);
    if (p) { p.oculto = t.checked; sincronizar(); guardar(); }
  } else if (t.dataset.punto && t.tagName === "SELECT") {
    const p = estado.puntos.find((q) => q.id === t.dataset.punto);
    if (p) { p.cat = t.value; sincronizar(); guardar(); pintarPanel(); }
  } else if (t.dataset.lineaOculta) {
    const l = estado.lineas.find((q) => q.id === t.dataset.lineaOculta);
    if (l) { l.oculto = t.checked; sincronizar(); guardar(); pintarPanel(); }
  } else if (t.dataset.linea && t.dataset.paradaDe !== undefined) {
    const l = estado.lineas.find((q) => q.id === t.dataset.linea);
    const v = l?.vertices[Number(t.dataset.paradaDe)];
    if (v) { v.parada = t.checked; if (t.checked && !v.nombre) v.nombre = nombreParada(l, v.x, v.y); sincronizar(); guardar(); pintarPanel(); }
  } else if (t.dataset.linea && t.tagName === "SELECT") {
    const l = estado.lineas.find((q) => q.id === t.dataset.linea);
    if (l) { l.tipo = t.value; sincronizar(); guardar(); pintarPanel(); }
  } else if (t.id === "mapa-ciudad-distritos") {
    ciudadDistritos = t.value; pintarPanel();
  } else if (t.dataset.reparto) {
    pintarPanel();
  }
}

function alClicPanel(e) {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.cat) {
    if (modo?.tipo === "punto" && modo.cat === d.cat) modo = null;
    else { modo = { tipo: "punto", cat: d.cat }; seleccion = null; }
    sincronizar(); pintarPanel(); return;
  }
  if (d.verCiudad) { const c = ciudad(d.verCiudad); visor.irA(c.centro[0], c.centro[1], Math.min(visor.w, visor.h) / (c.radio * 2.6)); return; }
  if (d.verDistrito) {
    const dd = visor.distritos.find((q) => q.id === d.verDistrito);
    seleccion = { tipo: "distrito", id: dd.id };
    visor.encuadrar(dd.caja[0], dd.caja[1], dd.caja[2], dd.caja[3], 80);
    sincronizar(); pintarPanel(); return;
  }
  if (d.centrar) {
    const p = estado.puntos.find((q) => q.id === d.centrar);
    if (p) visor.irA(p.x, p.y, Math.max(visor.vista.s, 0.8));
    return;
  }
  if (d.borrarPunto) { borrarPunto(d.borrarPunto); return; }
  if (d.accion === "nueva-linea" || d.accion === "nuevo-camino") {
    const usados = new Set(estado.lineas.map((l) => l.color));
    const camino = d.accion === "nuevo-camino";
    const l = camino
      ? { id: nuevoId("l"), nombre: `Ruta oculta ${estado.lineas.filter((q) => q.oculto).length + 1}`, tipo: "carretera", color: "#a142f4", oculto: true, vertices: [] }
      : { id: nuevoId("l"), nombre: `Línea ${estado.lineas.length + 1}`, tipo: "metro", color: PALETA.find((c) => !usados.has(c)) || PALETA[0], vertices: [] };
    cambiar(() => { estado.lineas.push(l); seleccion = { tipo: "linea", id: l.id }; });
    modo = { tipo: "trazar" }; sincronizar(); pintarPanel(); return;
  }
  if (d.elegirLinea) { seleccion = { tipo: "linea", id: d.elegirLinea }; modo = null; sincronizar(); pintarPanel(); return; }
  if (d.color) {
    const l = estado.lineas.find((q) => q.id === d.lineaColor);
    if (l) cambiar(() => { l.color = d.color; });
    return;
  }
  if (d.accion === "trazar") {
    if (modo?.tipo === "trazar") terminarTrazado(); else { modo = { tipo: "trazar" }; sincronizar(); pintarPanel(); }
    return;
  }
  if (d.quitarVertice !== undefined) {
    const l = estado.lineas.find((q) => q.id === seleccion?.id);
    if (l) cambiar(() => { l.vertices.splice(Number(d.quitarVertice), 1); });
    return;
  }
  if (d.accion === "invertir") {
    const l = estado.lineas.find((q) => q.id === seleccion?.id);
    if (l) cambiar(() => { l.vertices.reverse(); });
    return;
  }
  if (d.accion === "borrar-linea") {
    if (b.dataset.confirmar !== "si") { b.dataset.confirmar = "si"; b.textContent = "Pulsa otra vez para borrarla"; return; }
    cambiar(() => { estado.lineas = estado.lineas.filter((q) => q.id !== seleccion.id); seleccion = null; modo = null; });
    return;
  }
  if (d.accion === "repartir") { repartir(); return; }
  if (d.accion === "marcar-ruta") { modo = modo?.tipo === "ruta" ? null : { tipo: "ruta" }; seleccion = null; sincronizar(); pintarPanel(); return; }
  if (d.accion === "desde-grupo") {
    const g = estado.puntos.find((p) => p.cat === "grupo");
    if (g && !(plan.marcas[0]?.[0] === g.x && plan.marcas[0]?.[1] === g.y)) { plan.marcas.unshift([g.x, g.y]); plan.modos.unshift("calles"); }
    modo = { tipo: "ruta" }; recalcularPlan(); pintarPanel(); return;
  }
  if (d.quitarMarca !== undefined) { const i = Number(d.quitarMarca); plan.marcas.splice(i, 1); plan.modos.splice(Math.max(0, i - 1), 1); recalcularPlan(); pintarPanel(); return; }
  if (d.accion === "borrar-ruta") { plan.marcas = []; plan.modos = []; recalcularPlan(); pintarPanel(); return; }
  if (d.accion === "empezar-viaje") { empezarViaje(); return; }
  if (d.viajeControl) { controlViaje(d.viajeControl); return; }
  if (d.accion === "marcar-ciudades") {
    $("mapa-panel").querySelectorAll('[data-reparto="ciudad"]').forEach((c) => { c.checked = d.valor === "todas"; });
    pintarPanel(); return;
  }
  if (d.ir) {
    const [tipo, id] = d.ir.split(":");
    if (tipo === "p") {
      const p = estado.puntos.find((q) => q.id === id);
      seleccion = { tipo: "punto", id }; pestana = "puntos";
      visor.irA(p.x, p.y, Math.max(visor.vista.s, 0.7));
    } else {
      const l = estado.lineas.find((q) => q.id === id);
      seleccion = { tipo: "linea", id }; pestana = "transporte";
      if (l.vertices.length) {
        const xs = l.vertices.map((v) => v.x), ys = l.vertices.map((v) => v.y);
        visor.encuadrar(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), 90);
      }
    }
    sincronizar(); pintarPanel();
  }
}

function borrarPunto(id) {
  cambiar(() => { estado.puntos = estado.puntos.filter((p) => p.id !== id); if (seleccion?.id === id) seleccion = null; });
}

// ---------- reparto aleatorio ----------
let edificiosPorDistrito = null;
function prepararEdificios() {
  if (edificiosPorDistrito) return;
  edificiosPorDistrito = [];
  for (const [ciudadId, lista] of Object.entries(base.edificios)) {
    for (const r of lista) {
      let sx = 0, sy = 0;
      for (let i = 0; i < r.length; i += 2) { sx += r[i]; sy += r[i + 1]; }
      const x = sx / (r.length / 2), y = sy / (r.length / 2);
      let ax = 0;
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) ax += r[j] * r[i + 1] - r[i] * r[j + 1];
      if (Math.abs(ax) / 2 < 120) continue;
      const d = visor.distritoEn(x, y);
      edificiosPorDistrito.push({ ciudad: ciudadId, distrito: d?.id || null, x: Math.round(x), y: Math.round(y) });
    }
  }
}
function repartir() {
  const panel = $("mapa-panel");
  const cat = panel.querySelector("#mapa-reparto-cat").value;
  const n = Math.max(1, Math.min(60, Number(panel.querySelector("#mapa-reparto-n").value) || 1));
  const ciudades = [...panel.querySelectorAll('[data-reparto="ciudad"]:checked')].map((c) => c.value);
  const distritos = [...panel.querySelectorAll('[data-reparto="distrito"]:checked')].map((c) => c.value);
  const ocultos = panel.querySelector("#mapa-reparto-ocultos").checked;
  if (!ciudades.length) { mensajeReparto = "Elige al menos una ciudad."; pintarPanel(); return; }
  prepararEdificios();
  let cand = edificiosPorDistrito.filter((e) => ciudades.includes(e.ciudad));
  const distEnCiudades = distritos.filter((id) => ciudades.includes(id.split("-")[0]));
  if (distEnCiudades.length) {
    // en las ciudades con distritos marcados, solo esos distritos; en las demás, toda la ciudad
    const conFiltro = new Set(distEnCiudades.map((id) => id.split("-")[0]));
    cand = cand.filter((e) => !conFiltro.has(e.ciudad) || distEnCiudades.includes(e.distrito));
  }
  const ya = estado.puntos.map((p) => [p.x, p.y, p.cat]);
  const nuevos = [];
  for (let i = 0; i < n; i++) {
    let elegido = null;
    for (let intento = 0; intento < 60 && cand.length; intento++) {
      const e = cand[Math.floor(Math.random() * cand.length)];
      const minimo = intento < 40 ? 70 : 25;
      if (ya.some(([x, y, c]) => Math.hypot(x - e.x, y - e.y) < (c === cat ? minimo * 2.5 : minimo))) continue;
      elegido = e; break;
    }
    if (!elegido) break;
    const p = { id: nuevoId("p"), cat, nombre: "", nota: "", x: elegido.x, y: elegido.y, oculto: ocultos || !!CATEGORIAS[cat].oculto };
    ya.push([p.x, p.y, cat]);
    nuevos.push(p);
  }
  if (!nuevos.length) { mensajeReparto = "No queda sitio libre en esas zonas."; pintarPanel(); return; }
  cambiar(() => {
    for (const p of nuevos) { p.nombre = nombreLibre(cat, p.x, p.y); estado.puntos.push(p); }
  }, { panel: false });
  const porCiudad = {};
  for (const p of nuevos) { const c = visor.ciudadEn(p.x, p.y); const k = c ? nombreCiudad(c) : "fuera"; porCiudad[k] = (porCiudad[k] || 0) + 1; }
  mensajeReparto = `Colocados ${nuevos.length} (${CATEGORIAS[cat].nombre.toLowerCase()}): ${Object.entries(porCiudad).map(([k, v]) => `${v} en ${k}`).join(", ")}.`
    + (nuevos.length < n ? ` No había sitio para ${n - nuevos.length} más.` : "") + " Si no te gusta, pulsa Deshacer.";
  pintarPanel();
}

// ---------- pintar el panel ----------
function svgIcono(cat, tam = 26) {
  const c = CATEGORIAS[cat] || CATEGORIAS.otro;
  return `<span class="mapa-icono" style="--c:${c.color};width:${tam}px;height:${tam}px"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONOS[c.icono]}"/></svg></span>`;
}
function inputNombre(grupo, id, original, etiqueta, extra = "") {
  const v = estado.nombres[grupo][id] || original;
  return `<div class="mapa-fila" ${grupo === "distritos" ? `data-resaltar="${escapar(id)}"` : ""}>
    <label class="mapa-campo"><span>${escapar(etiqueta)}</span>
      <input data-nombre="${grupo}" data-id="${escapar(id)}" data-original="${escapar(original)}" value="${escapar(v)}" placeholder="${escapar(original)}" autocomplete="off"></label>
    ${extra}</div>`;
}

function pintarPanel(soloLista) {
  const panel = $("mapa-panel");
  if (!panel || !base) return;
  document.querySelectorAll("#mapa-pestanas [data-pestana]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.pestana === pestana)));
  if (soloLista && pestana === "lista") { $("mapa-resultados").innerHTML = htmlResultados(); return; }
  const foco = document.activeElement?.closest("#mapa-panel") ? document.activeElement : null;
  const clave = foco ? [foco.id, foco.dataset.nombre, foco.dataset.id, foco.dataset.punto, foco.dataset.campo, foco.dataset.vertice].join("|") : null;
  panel.innerHTML = ({ lugares: htmlLugares, puntos: htmlPuntos, transporte: htmlTransporte, viaje: htmlViaje, reparto: htmlReparto, lista: htmlLista })[pestana]();
  if (pestana === "viaje") actualizarProgreso(posicionViaje(viaje));
  if (clave) {
    const nuevo = [...panel.querySelectorAll("input, textarea, select")].find((el) => [el.id, el.dataset.nombre, el.dataset.id, el.dataset.punto, el.dataset.campo, el.dataset.vertice].join("|") === clave);
    if (nuevo) { nuevo.focus(); if (nuevo.setSelectionRange && nuevo.type === "text") { const n = nuevo.value.length; nuevo.setSelectionRange(n, n); } }
  }
}

function htmlViaje() {
  const activo = viajeActivo();
  if (activo) {
    return `
      <h3>El grupo está en camino</h3>
      <div class="mapa-viaje-progreso"><span id="mapa-viaje-barra"></span></div>
      <p id="mapa-viaje-texto" class="suave"></p>
      <div class="mapa-viaje-botones">
        ${activo.pausado ? '<button type="button" class="principal" data-viaje-control="seguir">Seguir</button>' : '<button type="button" data-viaje-control="pausar">Pausar</button>'}
        <button type="button" data-viaje-control="llegar">Llegar ya</button>
        <button type="button" data-viaje-control="parar">Parar aquí</button>
      </div>
      <p class="suave mapa-ayuda">${viaje.oculto ? "Los jugadores ven moverse al grupo, pero no la ruta ni el destino." : "Los jugadores ven la ruta y al grupo moviéndose."} «Parar aquí» deja al grupo donde va ahora mismo.</p>`;
  }
  const grupo = estado.puntos.find((p) => p.cat === "grupo");
  const opcionesTramo = (i) => {
    const v = plan.modos[i] || "calles";
    const lineas = estado.lineas.filter((l) => (l.vertices || []).length > 1)
      .map((l) => `<option value="linea:${l.id}" ${v === `linea:${l.id}` ? "selected" : ""}>Por ${escapar(l.nombre)}</option>`).join("");
    return `<select data-tramo="${i}" aria-label="Cómo va el tramo ${i + 1}">
      <option value="calles" ${v === "calles" ? "selected" : ""}>Por las calles</option>
      <option value="recta" ${v === "recta" ? "selected" : ""}>En línea recta</option>${lineas}</select>`;
  };
  const marcas = plan.marcas.map((m, i) => `
    ${i ? `<li class="mapa-tramo">${opcionesTramo(i - 1)}</li>` : ""}
    <li class="mapa-marca"><span class="mapa-marca-num">${i + 1}</span><span>${escapar(lugarDe(m[0], m[1]))}</span>
      <button type="button" class="pequeno fantasma" data-quitar-marca="${i}" aria-label="Quitar el punto ${i + 1}">×</button></li>`).join("");
  return `
    <h3>Mover al grupo</h3>
    <p class="suave mapa-ayuda">Marca en el mapa los puntos del recorrido, en orden, y cuánto tiene que tardar en tiempo real. El grupo irá por las calles a la velocidad justa para llegar a tiempo.</p>
    <div class="mapa-viaje-botones">
      <button type="button" data-accion="marcar-ruta" aria-pressed="${modo?.tipo === "ruta"}">${modo?.tipo === "ruta" ? "Dejar de marcar" : "Marcar puntos en el mapa"}</button>
      ${grupo ? '<button type="button" data-accion="desde-grupo">Salir desde donde está el grupo</button>' : ""}
    </div>
    ${marcas ? `<ol class="mapa-recorrido">${marcas}</ol>` : '<p class="suave">Todavía no hay puntos.</p>'}
    <div class="mapa-viaje-duracion">
      <span>Tarda</span>
      <input type="number" min="0" max="180" data-viaje="min" value="${plan.min}" aria-label="Minutos"><span>min</span>
      <input type="number" min="0" max="59" data-viaje="seg" value="${plan.seg}" aria-label="Segundos"><span>s</span>
    </div>
    <label class="mapa-check"><input type="checkbox" data-viaje="oculto" ${plan.oculto ? "checked" : ""}> Destino oculto: los jugadores ven moverse al grupo, pero no la ruta</label>
    ${errorPlan ? `<p class="mapa-error">${escapar(errorPlan)}</p>` : ""}
    <div class="mapa-viaje-botones">
      <button type="button" class="principal" data-accion="empezar-viaje" ${rutaPlan ? "" : "disabled"}>Empezar el viaje</button>
      ${plan.marcas.length ? '<button type="button" class="fantasma" data-accion="borrar-ruta">Borrar los puntos</button>' : ""}
    </div>
    ${grupo ? "" : '<p class="suave mapa-ayuda">Si todavía no hay punto «El grupo», se crea en el destino.</p>'}`;
}

function htmlLugares() {
  const islas = base.islas.map((i) => inputNombre("islas", i.id, i.nombre, i.id === "isla-a" ? "Isla mayor (tres ciudades)" : "Isla menor (dos ciudades)")).join("");
  const ciudades = base.ciudades.map((c) => inputNombre("ciudades", c.id, c.nombre,
    `${c.isla === "isla-a" ? "Isla mayor" : "Isla menor"} · ${c.nombre}`,
    `<button type="button" class="pequeno fantasma" data-ver-ciudad="${c.id}">Ver</button>`)).join("");
  const opciones = base.ciudades.map((c) => `<option value="${c.id}" ${c.id === ciudadDistritos ? "selected" : ""}>${escapar(nombreCiudad(c))}</option>`).join("");
  const tipos = { centro: "centro histórico", ensanche: "ensanche", barrio: "barrio", puerto: "puerto" };
  const distritos = base.distritos.filter((d) => d.ciudad === ciudadDistritos).map((d) => inputNombre("distritos", d.id, d.nombre,
    `${d.nombre} · ${tipos[d.tipo] || d.tipo}`, `<button type="button" class="pequeno fantasma" data-ver-distrito="${d.id}">Ver</button>`)).join("");
  return `
    <h3>Islas</h3>${islas}
    <h3>Ciudades</h3>${ciudades}
    <h3>Distritos</h3>
    <p class="suave mapa-ayuda">Salen de la forma de cada ciudad. Haz clic en uno del mapa para cambiarle el nombre.</p>
    <label class="mapa-campo"><span>Ciudad</span><select id="mapa-ciudad-distritos">${opciones}</select></label>
    <div class="mapa-lista-distritos">${distritos}</div>`;
}

function htmlCategorias() {
  return GRUPOS.map(([g, titulo]) => `
    <h3>${titulo}</h3>
    <div class="mapa-cats">${Object.entries(CATEGORIAS).filter(([, c]) => c.grupo === g).map(([id, c]) => `
      <button type="button" data-cat="${id}" aria-pressed="${modo?.tipo === "punto" && modo.cat === id}">${svgIcono(id, 22)}<span>${escapar(c.nombre)}</span></button>`).join("")}
    </div>`).join("");
}

function htmlPuntos() {
  const p = seleccion?.tipo === "punto" ? estado.puntos.find((q) => q.id === seleccion.id) : null;
  let editor = "";
  if (p) {
    const opciones = GRUPOS.map(([g, t]) => `<optgroup label="${t}">${Object.entries(CATEGORIAS).filter(([, c]) => c.grupo === g)
      .map(([id, c]) => `<option value="${id}" ${id === p.cat ? "selected" : ""}>${escapar(c.nombre)}</option>`).join("")}</optgroup>`).join("");
    editor = `
      <div class="mapa-tarjeta">
        <div class="mapa-tarjeta-cab">${svgIcono(p.cat, 30)}<div><strong>${escapar(p.nombre || CATEGORIAS[p.cat]?.nombre)}</strong><div class="suave">${escapar(lugarDe(p.x, p.y))}</div></div></div>
        <label class="mapa-campo"><span>Nombre</span><input data-punto="${p.id}" data-campo="nombre" value="${escapar(p.nombre)}" autocomplete="off"></label>
        <label class="mapa-campo"><span>Tipo</span><select data-punto="${p.id}">${opciones}</select></label>
        <label class="mapa-campo"><span>Nota (solo la ves tú)</span><textarea data-punto="${p.id}" data-campo="nota" rows="3">${escapar(p.nota || "")}</textarea></label>
        <label class="mapa-check"><input type="checkbox" data-punto="${p.id}" ${p.oculto ? "checked" : ""}> Oculto a los jugadores</label>
        <p class="suave mapa-ayuda">Arrastra el icono en el mapa para moverlo. Supr lo borra.</p>
        <div class="mapa-botones"><button type="button" class="pequeno" data-centrar="${p.id}">Centrar</button>
          <button type="button" class="pequeno fantasma" data-borrar-punto="${p.id}">Borrar punto</button></div>
      </div>`;
  }
  return `${editor}<p class="suave mapa-ayuda">Elige qué quieres poner y haz clic en el mapa. Puedes colocar varios seguidos; Esc para parar.</p>${htmlCategorias()}`;
}

function htmlTransporte() {
  const l = seleccion?.tipo === "linea" ? estado.lineas.find((q) => q.id === seleccion.id) : null;
  const lista = estado.lineas.map((q) => `
    <button type="button" class="mapa-item ${q.id === l?.id ? "activo" : ""}" data-elegir-linea="${q.id}">
      <span class="mapa-linea-color" style="background:${escapar(q.color)}"></span>
      <span><strong>${escapar(q.nombre || "Sin nombre")}</strong><span class="suave mapa-donde">${[TIPOS_LINEA[q.tipo] || "", esRuta(q) ? "" : `${q.vertices.filter((v) => v.parada !== false).length} paradas`, q.oculto ? "oculto" : ""].filter(Boolean).join(" · ")}</span></span>
    </button>`).join("") || '<p class="suave mapa-ayuda">Todavía no hay líneas.</p>';
  let editor = "";
  if (l) {
    const trazando = modo?.tipo === "trazar";
    editor = `
      <div class="mapa-tarjeta">
        <label class="mapa-campo"><span>Nombre</span><input data-linea="${l.id}" data-campo="nombre" value="${escapar(l.nombre)}" autocomplete="off"></label>
        <label class="mapa-campo"><span>Tipo</span><select data-linea="${l.id}">${Object.entries(TIPOS_LINEA).map(([k, t]) => `<option value="${k}" ${k === l.tipo ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="mapa-check"><input type="checkbox" data-linea-oculta="${l.id}" ${l.oculto ? "checked" : ""}> Oculto a los jugadores</label>
        ${l.oculto ? '<p class="suave mapa-ayuda">Cuando la descubran, desmarca «Oculto» y pasará a ser visible.</p>' : ""}
        <div class="mapa-campo"><span>Color</span><div class="mapa-colores">${PALETA.map((c) => `<button type="button" class="mapa-color" style="background:${c}" data-color="${c}" data-linea-color="${l.id}" aria-pressed="${c === l.color}" aria-label="Color ${c}"></button>`).join("")}</div></div>
        <div class="mapa-botones">
          <button type="button" class="pequeno ${trazando ? "principal" : ""}" data-accion="trazar">${trazando ? "Terminar trazado" : esRuta(l) ? "Seguir dibujando" : "Añadir paradas al final"}</button>
          <button type="button" class="pequeno fantasma" data-accion="invertir" ${l.vertices.length < 2 ? "disabled" : ""}>Invertir sentido</button>
        </div>
        <p class="suave mapa-ayuda">${esRuta(l) ? "Arrastra los puntos en el mapa para moverlos. Marca «Parada» si quieres poner nombre a un punto (un cruce, una entrada…)." : "Arrastra las paradas en el mapa para moverlas. Desmarca «Parada» para que un punto solo dé forma al recorrido."}</p>
        <ol class="mapa-paradas">${l.vertices.map((v, i) => `
          <li class="${v.parada === false ? "paso" : ""}">
            ${v.parada === false ? '<span class="suave">Punto de paso</span>' : `<input data-linea="${l.id}" data-vertice="${i}" value="${escapar(v.nombre || "")}" aria-label="Nombre de la parada ${i + 1}" autocomplete="off">`}
            <label class="mapa-check"><input type="checkbox" data-linea="${l.id}" data-parada-de="${i}" ${v.parada === false ? "" : "checked"}> Parada</label>
            <button type="button" class="pequeno fantasma" data-quitar-vertice="${i}" aria-label="Quitar">✕</button>
          </li>`).join("") || '<li class="suave">Haz clic en el mapa para poner la primera parada.</li>'}</ol>
        <button type="button" class="pequeno fantasma" data-accion="borrar-linea">${esRuta(l) ? "Borrar camino" : "Borrar línea"}</button>
      </div>`;
  }
  return `
    <div class="mapa-botones"><button type="button" class="principal pequeno" data-accion="nueva-linea">Nueva línea</button><button type="button" class="pequeno" data-accion="nuevo-camino">Nueva ruta oculta</button></div>
    ${editor}
    <h3>Líneas y caminos</h3>${lista}`;
}

function htmlReparto() {
  const panel = $("mapa-panel");
  const previoCat = panel.querySelector("#mapa-reparto-cat")?.value || "bar";
  const previoN = panel.querySelector("#mapa-reparto-n")?.value || "5";
  const previoOcultos = panel.querySelector("#mapa-reparto-ocultos")?.checked || false;
  const marcadas = panel.querySelector('[data-reparto="ciudad"]') ? new Set([...panel.querySelectorAll('[data-reparto="ciudad"]:checked')].map((c) => c.value)) : new Set(base.ciudades.map((c) => c.id));
  const distMarcados = new Set([...panel.querySelectorAll('[data-reparto="distrito"]:checked')].map((c) => c.value));
  const opciones = GRUPOS.map(([g, t]) => `<optgroup label="${t}">${Object.entries(CATEGORIAS).filter(([, c]) => c.grupo === g)
    .map(([id, c]) => `<option value="${id}" ${id === previoCat ? "selected" : ""}>${escapar(c.nombre)}</option>`).join("")}</optgroup>`).join("");
  const ciudades = base.ciudades.map((c) => `<label class="mapa-check"><input type="checkbox" data-reparto="ciudad" value="${c.id}" ${marcadas.has(c.id) ? "checked" : ""}> ${escapar(nombreCiudad(c))}</label>`).join("");
  const distritos = base.ciudades.filter((c) => marcadas.has(c.id)).map((c) => `
    <div class="mapa-reparto-ciudad"><strong>${escapar(nombreCiudad(c))}</strong>
      ${base.distritos.filter((d) => d.ciudad === c.id).map((d) => `<label class="mapa-check" data-resaltar="${d.id}"><input type="checkbox" data-reparto="distrito" value="${d.id}" ${distMarcados.has(d.id) ? "checked" : ""}> ${escapar(nombreDistrito(d))}</label>`).join("")}
    </div>`).join("");
  return `
    <p class="suave mapa-ayuda">Coloca varios elementos al azar sobre edificios de las ciudades que elijas. Luego puedes moverlos, renombrarlos o borrarlos uno a uno.</p>
    <label class="mapa-campo"><span>Qué</span><select id="mapa-reparto-cat">${opciones}</select></label>
    <label class="mapa-campo"><span>Cuántos (máximo 60)</span><input id="mapa-reparto-n" type="number" min="1" max="60" value="${escapar(previoN)}"></label>
    <div class="mapa-campo"><span>En qué ciudades</span>
      <div class="mapa-checks">${ciudades}</div>
      <div class="mapa-botones"><button type="button" class="pequeno fantasma" data-accion="marcar-ciudades" data-valor="todas">Todas</button><button type="button" class="pequeno fantasma" data-accion="marcar-ciudades" data-valor="ninguna">Ninguna</button></div>
    </div>
    <details class="mapa-detalles" ${distMarcados.size ? "open" : ""}><summary>Solo en distritos concretos (opcional)</summary>
      <p class="suave mapa-ayuda">Si en una ciudad marcas distritos, solo se reparte en esos. Las ciudades sin distritos marcados se usan enteras.</p>
      ${distritos || '<p class="suave mapa-ayuda">Marca antes alguna ciudad.</p>'}
    </details>
    <label class="mapa-check"><input type="checkbox" id="mapa-reparto-ocultos" ${previoOcultos ? "checked" : ""}> Ocultos a los jugadores</label>
    <div class="mapa-botones"><button type="button" class="principal" data-accion="repartir">Repartir</button></div>
    <p class="aviso" role="status">${escapar(mensajeReparto)}</p>`;
}

function htmlLista() {
  const q = $("mapa-buscar")?.value || "";
  return `
    <label class="mapa-campo"><span>Buscar</span><input id="mapa-buscar" type="search" value="${escapar(q)}" placeholder="Nombre, tipo o nota" autocomplete="off"></label>
    <div id="mapa-resultados">${htmlResultados()}</div>`;
}
function htmlResultados() {
  const q = ($("mapa-buscar")?.value || "").trim().toLowerCase();
  const casa = (...t) => !q || t.some((x) => String(x || "").toLowerCase().includes(q));
  const puntos = estado.puntos.filter((p) => casa(p.nombre, CATEGORIAS[p.cat]?.nombre, p.nota))
    .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
  const lineas = estado.lineas.filter((l) => casa(l.nombre, TIPOS_LINEA[l.tipo], ...l.vertices.map((v) => v.nombre)));
  const cuenta = {};
  for (const p of estado.puntos) cuenta[p.cat] = (cuenta[p.cat] || 0) + 1;
  const resumen = Object.entries(cuenta).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${n} ${CATEGORIAS[c]?.nombre.toLowerCase() || c}`).join(" · ");
  return `
    ${resumen && !q ? `<p class="suave mapa-ayuda">${escapar(resumen)}</p>` : ""}
    ${lineas.length ? `<h3>Transporte</h3>${lineas.map((l) => `<button type="button" class="mapa-item" data-ir="l:${l.id}"><span class="mapa-linea-color" style="background:${escapar(l.color)}"></span><span>${escapar(l.nombre)}<span class="suave mapa-donde">${TIPOS_LINEA[l.tipo] || ""} · ${l.vertices.filter((v) => v.parada !== false).length} paradas</span></span></button>`).join("")}` : ""}
    ${puntos.length ? `<h3>Puntos (${puntos.length})</h3>${puntos.map((p) => `<button type="button" class="mapa-item" data-ir="p:${p.id}">${svgIcono(p.cat, 22)}<span>${escapar(p.nombre || CATEGORIAS[p.cat]?.nombre)}${p.oculto ? ' <span class="mapa-oculto">oculto</span>' : ""}<span class="suave mapa-donde">${escapar(lugarDe(p.x, p.y))}</span></span></button>`).join("")}` : ""}
    ${!puntos.length && !lineas.length ? `<p class="suave mapa-ayuda">${q ? "Nada coincide con la búsqueda." : "Todavía no has añadido nada al mapa."}</p>` : ""}`;
}

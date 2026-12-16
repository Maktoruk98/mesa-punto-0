// Visor de tiradas: cuando alguien tira en la mesa, todos ven los dados caer a la vez,
// con el cartel del resultado (Con Esperanza, Con Miedo, ¡Crítico!) y el desglose.
// También lleva el registro de las últimas tiradas.
import { db, escapar } from "./firebase.js";
import { crearTablero, sonidoActivo, activarSonido } from "./dados3d.js";
import { COLORES } from "./tiradas.js";
import { formatearFecha } from "./comun.js";
import {
  collection, onSnapshot, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const CARTELES = {
  critico: { texto: "¡Crítico!", clase: "critico" },
  esperanza: { texto: "Con Esperanza", clase: "esperanza" },
  miedo: { texto: "Con Miedo", clase: "miedo" }
};

let tablero = null;
let anchoTablero = 0;
let sinTablero = false;
const cola = [];
let mostrando = false;
let cerrarAhora = null;
let saltarAhora = false;
let raiz = null;
const recientes = new Map(); // id -> datos más recientes (el DJ puede resolver la tirada mientras cae)

function crearRaiz() {
  raiz = document.createElement("div");
  raiz.className = "visor-tirada oculto";
  raiz.setAttribute("role", "dialog");
  raiz.setAttribute("aria-label", "Tirada");
  raiz.innerHTML = `
    <div class="visor-caja">
      <div class="visor-quien" data-v="quien"></div>
      <div class="visor-escena" data-v="escena">
        <div class="visor-cartel" data-v="cartel" aria-live="polite"></div>
      </div>
      <div class="visor-total" data-v="total"></div>
      <div class="visor-detalle" data-v="detalle"></div>
      <div class="visor-botones">
        <button type="button" class="pequeno fantasma" data-v="sonido"></button>
        <span style="flex:1"></span>
        <button type="button" class="pequeno" data-v="saltar">Saltar</button>
        <button type="button" class="pequeno principal" data-v="cerrar">Cerrar</button>
      </div>
    </div>`;
  document.body.append(raiz);
  const pintarSonido = () => { raiz.querySelector('[data-v="sonido"]').textContent = sonidoActivo() ? "Sonido: sí" : "Sonido: no"; };
  pintarSonido();
  raiz.addEventListener("click", (e) => {
    const v = e.target.closest("[data-v]")?.dataset.v;
    if (v === "cerrar") cerrarAhora?.();
    else if (v === "saltar") { saltarAhora = true; tablero?.saltar(); }
    else if (v === "sonido") { activarSonido(!sonidoActivo()); pintarSonido(); }
    else if (e.target === raiz && !mostrando) cerrarAhora?.();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !raiz.classList.contains("oculto")) cerrarAhora?.();
  });
}

const parte = (sel) => raiz.querySelector(`[data-v="${sel}"]`);
const espera = (ms) => (saltarAhora ? Promise.resolve() : new Promise((r) => setTimeout(r, ms)));

function datosDado(d, t) {
  const c = COLORES[d.rol] || COLORES.dano;
  const marca = t.tipo === "accion" && (d.rol === "esperanza" || d.rol === "miedo")
    ? `${c.nombre} ${d.valor}`
    : d.rol === "ventaja" ? `+${d.valor}` : d.rol === "desventaja" ? `−${d.valor}` : d.rol === "descartado" ? `${d.valor} ✕` : String(d.valor);
  return { caras: d.caras, valor: d.valor, color: c.color, texto: c.texto, marca, colorMarca: c.css };
}

function textoQuien(t) {
  const quien = escapar(t.autor || "Alguien");
  const que = t.titulo ? ` · ${escapar(t.titulo)}` : "";
  return `<strong>${quien}</strong>${que}${t.oculta ? ' <span class="visor-oculta">Tirada oculta</span>' : ""}`;
}

function textoTotal(t) {
  if (t.total === "" || t.total == null) return "";
  const etiqueta = t.tipo === "dano" ? "Daño" : t.tipo === "dj" ? (t.titulo?.startsWith("Ataque") ? "Ataque" : "Total") : "Total";
  let html = `<span class="etq">${etiqueta}</span> <span class="num">${escapar(t.total)}</span>`;
  if (t.exito === true) html += ' <span class="visor-exito si">Éxito</span>';
  if (t.exito === false) html += ' <span class="visor-exito no">Fallo</span>';
  return html;
}

async function mostrar(t) {
  mostrando = true;
  saltarAhora = false;
  raiz.classList.remove("oculto");
  raiz.classList.toggle("es-oculta", !!t.oculta);
  parte("quien").innerHTML = textoQuien(t);
  parte("cartel").className = "visor-cartel";
  parte("cartel").innerHTML = "";
  parte("total").innerHTML = "";
  parte("detalle").textContent = "";
  parte("saltar").classList.remove("oculto");

  const escena = parte("escena");
  // Si la ventana se ha estrechado desde la última tirada, el tablero se hace de nuevo a su medida.
  if (tablero && escena.clientWidth < anchoTablero - 8) { tablero.destruir(); escena.firstElementChild.remove(); tablero = null; }
  if (!tablero && !sinTablero) {
    const hueco = document.createElement("div");
    escena.prepend(hueco);
    const ancho = Math.min(620, escena.clientWidth || window.innerWidth - 48);
    anchoTablero = ancho;
    try {
      tablero = await crearTablero(hueco, { ancho, alto: Math.round(ancho * 0.52) });
    } catch (e) {
      sinTablero = true;
      hueco.remove();
    }
  }
  const lista = (t.dados || []).map((d) => datosDado(d, t));
  if (tablero) {
    await tablero.tirar(lista);
  } else {
    let plano = escena.querySelector(".visor-plano");
    if (!plano) { plano = document.createElement("div"); plano.className = "visor-plano"; escena.prepend(plano); }
    plano.innerHTML = lista.map((d) => `<span style="border-color:${d.colorMarca}">${d.valor}<small>d${d.caras}</small></span>`).join("");
  }

  // El resultado (éxito, daño aplicado) llega del panel del DJ mientras ruedan los dados.
  // Si va contra un adversario y aún no ha llegado, se espera un poco.
  for (let i = 0; i < 12; i++) {
    const r = recientes.get(t.id) || {};
    if (t.objetivo?.tipo !== "adversario" || r.resuelta || r.aplicado || t.oculta) break;
    await new Promise((x) => setTimeout(x, 150));
  }
  t = { ...t, ...(recientes.get(t.id) || {}) };
  if (t.tipo === "habilidad") {
    parte("cartel").innerHTML = `<span class="grande habilidad">${escapar(t.titulo || "")}</span>${t.efectos ? `<span>${escapar(t.efectos.replace(`${t.titulo}: `, ""))}</span>` : ""}`;
    parte("cartel").classList.add("visible", "habilidad");
  } else if (t.tipo === "accion" && CARTELES[t.resultado]) {
    const c = CARTELES[t.resultado];
    const ganador = t.resultado === "critico" ? [0, 1] : t.resultado === "esperanza" ? [0] : [1];
    tablero?.resaltar(ganador);
    parte("cartel").innerHTML = `<span class="grande">${c.texto}</span>${t.efectos ? `<span>${escapar(t.efectos)}</span>` : ""}`;
    parte("cartel").classList.add("visible", c.clase);
  } else if (t.efectos) {
    parte("cartel").innerHTML = `<span>${escapar(t.efectos)}</span>`;
    parte("cartel").classList.add("visible");
  }
  parte("total").innerHTML = textoTotal(t);
  parte("detalle").textContent = t.detalle || "";
  parte("saltar").classList.add("oculto");
  mostrando = false;
  window.dispatchEvent(new CustomEvent("visor:visto", { detail: { id: t.id } }));

  // Se cierra solo al cabo de unos segundos, o antes con Cerrar.
  await new Promise((resolver) => {
    const reloj = setTimeout(resolver, cola.length ? 2500 : 6500);
    cerrarAhora = () => { clearTimeout(reloj); resolver(); };
  });
  cerrarAhora = null;
  raiz.classList.add("oculto");
}

async function procesar() {
  if (mostrando || !raiz.classList.contains("oculto") || !cola.length) return;
  const t = cola.shift();
  try { await mostrar(t); } catch (e) { console.warn("No se ha podido mostrar la tirada", e); raiz.classList.add("oculto"); mostrando = false; }
  procesar();
}

// Una línea del registro de tiradas.
export function lineaRegistro(t) {
  const c = CARTELES[t.resultado];
  return `<li class="${t.oculta ? "oculta" : ""}" ${t.dados?.length ? "data-dados" : ""}>
    <span class="mono suave">${escapar(formatearFecha(t.cuando))}</span>
    <strong>${escapar(t.autor || "")}</strong>
    <span>${escapar(t.titulo || "")}</span>
    <span class="reg-total">${escapar(t.total)}</span>
    ${c ? `<span class="reg-${c.clase}">${c.texto}</span>` : ""}
    ${t.oculta ? '<span class="suave">oculta</span>' : ""}
  </li>`;
}

// esDJ: también escucha las tiradas ocultas. activo(): si hay que enseñar el visor ahora.
// registro: id del <ul> donde se listan las últimas tiradas.
export function iniciarVisor({ esDJ = false, activo = () => true, registro = null } = {}) {
  if (!raiz) crearRaiz();
  const vistas = new Set();
  const listas = { tiradas: [], tiradasDJ: [] };
  const primera = { tiradas: true, tiradasDJ: true };

  const pintarRegistro = () => {
    const el = registro && document.getElementById(registro);
    if (!el) return;
    const todas = [...listas.tiradas, ...listas.tiradasDJ]
      .sort((a, b) => (b.cuando?.toMillis?.() || 0) - (a.cuando?.toMillis?.() || 0))
      .slice(0, 15);
    el.innerHTML = todas.length ? todas.map(lineaRegistro).join("") : '<li class="suave">Todavía no hay tiradas.</li>';
  };

  const escuchar = (col) => onSnapshot(query(collection(db, col), orderBy("cuando", "desc"), limit(20)), (s) => {
    const nuevas = [];
    listas[col] = [];
    s.forEach((d) => {
      const t = { id: d.id, ...d.data({ serverTimestamps: "estimate" }) };
      listas[col].push(t);
      recientes.set(d.id, t);
      if (!vistas.has(d.id)) { vistas.add(d.id); if (!primera[col]) nuevas.push(t); }
    });
    primera[col] = false;
    // Las nuevas, de la más antigua a la más reciente.
    // Los anuncios de acciones (jugadores a mano) no tienen dados: solo van al registro.
    nuevas.reverse().forEach((t) => { if (activo() && t.tipo !== "anuncio") cola.push(t); });
    // Si ya se ha visto el resultado anterior, no se hace esperar al siguiente (ataque y, enseguida, su daño).
    if (cola.length && !mostrando) cerrarAhora?.();
    pintarRegistro();
    procesar();
  }, () => {});

  escuchar("tiradas");
  if (esDJ) escuchar("tiradasDJ");
  return { pintarRegistro };
}

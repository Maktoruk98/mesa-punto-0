// Biblioteca de adversarios del DJ: cuadrícula, ficha completa (con anterior / siguiente), edición e importación.
// Se guardan en la colección «adversarios», que solo puede leer y escribir el DJ.
import { db, escapar, formatearTexto } from "./firebase.js";
import {
  collection, doc, onSnapshot, setDoc, deleteDoc, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { introducirEnMesa, enEscenaPorAdv, alCambiarEscena } from "./escena-dj.js";

const $ = (id) => document.getElementById(id);
export const CLASES_ADV = ["Estándar", "Esbirro", "Bruto", "Acechador", "A distancia", "Apoyo", "Social", "Líder", "Solitario", "Horda"];
const TIPOS_RASGO = ["Pasivo", "Acción", "Reacción"];
const ALCANCES = ["Cuerpo a cuerpo", "Muy cercana", "Cercana", "Lejana", "Muy lejana"];
const FILTROS = { todos: "Todos", urbanos: "Sugerencias urbanas", oficiales: "Oficiales", propios: "Propios" };

let adversarios = {};
let filtro = "todos";
let busqueda = "";
let vista = "rejilla"; // rejilla | ficha | editar
let actual = null;      // id abierto; "" = nuevo
let borrador = null;    // copia en edición

const ordenar = (a, b) => a[1].nombre.localeCompare(b[1].nombre, "es");
function visibles() {
  const q = busqueda.trim().toLowerCase();
  return Object.entries(adversarios).filter(([, a]) => {
    if (filtro === "urbanos" && !a.sugerenciaUrbana) return false;
    if (filtro === "oficiales" && a.origen !== "oficial") return false;
    if (filtro === "propios" && a.origen === "oficial") return false;
    if (!q) return true;
    return [a.nombre, a.nombreOriginal, a.clase].some((t) => (t || "").toLowerCase().includes(q));
  }).sort(ordenar);
}

function mostrarVista(v) {
  vista = v;
  $("adv-rejilla-zona").classList.toggle("oculto", v !== "rejilla");
  $("adv-ficha").classList.toggle("oculto", v !== "ficha");
  $("adv-form").classList.toggle("oculto", v !== "editar");
}

/* ---------- Cuadrícula ---------- */
function pintarRejilla() {
  $("adv-filtros").innerHTML = Object.entries(FILTROS).map(([k, t]) =>
    `<button type="button" data-filtro="${k}" aria-pressed="${filtro === k}">${t}</button>`).join("");
  const lista = visibles();
  const total = Object.keys(adversarios).length;
  const enEscena = enEscenaPorAdv();
  $("adv-contador").textContent = total ? `${lista.length} de ${total} adversarios` : "";
  $("adv-rejilla").innerHTML = lista.length ? lista.map(([id, a]) => `
    <button type="button" class="adv-celda${a.sugerenciaUrbana ? " urbano" : ""}" data-abrir="${escapar(id)}">
      <span class="adv-celda-nombre">${escapar(a.nombre)}</span>
      <span class="adv-celda-meta">${escapar(a.clase || "")} · Tier ${escapar(a.tier ?? 1)}</span>
      <span class="adv-celda-datos"><span>Dif. ${escapar(a.dificultad ?? "—")}</span><span>Vida ${escapar(a.vida ?? "—")}</span></span>
      <span class="adv-celda-marcas">${enEscena[id] ? `<span class="marca en-mesa">En la mesa ×${enEscena[id]}</span>` : ""}${a.sugerenciaUrbana ? '<span class="marca urbana">Urbano</span>' : ""}${a.origen !== "oficial" ? '<span class="marca">Propio</span>' : a.editado ? '<span class="marca">Editado</span>' : ""}</span>
    </button>`).join("")
    : `<p class="suave" style="margin:0">${total ? "Ningún adversario coincide con el filtro." : "Aún no hay adversarios. Pulsa «Cargar adversarios oficiales» o crea uno nuevo."}</p>`;
}

/* ---------- Ficha completa ---------- */
function pintarFicha() {
  const a = adversarios[actual];
  if (!a) { mostrarVista("rejilla"); return pintarRejilla(); }
  const lista = visibles().map(([id]) => id);
  const pos = lista.indexOf(actual);
  const umbrales = [a.umbralMayor ?? "—", a.umbralSevero ?? "—"].join(" / ");
  const at = a.ataque || {};
  $("adv-ficha").innerHTML = `
    <div class="adv-nav">
      <button type="button" data-adv="volver">← Volver a la cuadrícula</button>
      <span class="suave">${pos >= 0 ? `${pos + 1} de ${lista.length}` : ""}</span>
      <span style="flex:1"></span>
      <button type="button" data-adv="anterior" ${pos <= 0 ? "disabled" : ""} aria-label="Adversario anterior">‹ Anterior</button>
      <button type="button" data-adv="siguiente" ${pos < 0 || pos >= lista.length - 1 ? "disabled" : ""} aria-label="Adversario siguiente">Siguiente ›</button>
    </div>
    <article class="adv-perfil">
      <header>
        <h3>${escapar(a.nombre)}</h3>
        <p class="suave">${[a.nombreOriginal, `Tier ${a.tier ?? 1}`, a.clase].filter(Boolean).map(escapar).join(" · ")}</p>
        <div class="adv-celda-marcas">${a.sugerenciaUrbana ? '<span class="marca urbana">Sugerencia urbana</span>' : ""}${a.origen !== "oficial" ? '<span class="marca">Propio</span>' : a.editado ? '<span class="marca">Oficial, editado</span>' : '<span class="marca">Oficial</span>'}</div>
      </header>
      ${a.descripcion ? `<div class="adv-desc">${formatearTexto(a.descripcion)}</div>` : ""}
      ${a.motivos ? `<p><strong>Motivos y tácticas:</strong> ${escapar(a.motivos)}</p>` : ""}
      <div class="adv-stats">
        <div><span>Dificultad</span><strong>${escapar(a.dificultad ?? "—")}</strong></div>
        <div><span>Umbrales</span><strong>${escapar(umbrales)}</strong><small>Mayor / Severo</small></div>
        <div><span>Vida</span><strong>${escapar(a.vida ?? "—")}</strong></div>
        <div><span>Estrés</span><strong>${escapar(a.estres ?? "—")}</strong></div>
      </div>
      <p class="adv-ataque"><strong>Ataque:</strong> ${[at.modificador, at.nombre, at.alcance, at.dano].filter(Boolean).map(escapar).join(" · ") || "—"}</p>
      <p><strong>Experiencias:</strong> ${escapar(a.experiencias || "Ninguna")}</p>
      ${(a.rasgos || []).length ? `<h4>Rasgos</h4>${a.rasgos.map((r) => `
        <div class="adv-rasgo">
          <div><strong>${escapar(r.nombre)}</strong> <span class="marca tipo-${escapar((r.tipo || "").toLowerCase())}">${escapar(r.tipo || "")}</span></div>
          <div class="texto-mini">${formatearTexto(r.texto || "")}</div>
        </div>`).join("")}` : ""}
      ${a.nota ? `<p class="aviso">${escapar(a.nota)}</p>` : ""}
    </article>
    <div class="adv-acciones adv-a-mesa">
      <label class="adv-cantidad">Cantidad
        <select id="adv-cantidad">${[1, 2, 3, 4, 5, 6, 8, 10].map((n) => `<option>${n}</option>`).join("")}</select>
      </label>
      <button type="button" class="principal" data-adv="a-mesa">Introducir en la mesa</button>
      <span id="adv-a-mesa-estado" class="suave" role="status">${(enEscenaPorAdv()[actual] || 0) ? `Ahora hay ${enEscenaPorAdv()[actual]} en la mesa.` : ""}</span>
    </div>
    <div class="adv-acciones">
      <button type="button" data-adv="editar">Editar</button>
      <button type="button" data-adv="duplicar">Duplicar como propio</button>
      ${a.origen !== "oficial" ? '<button type="button" class="fantasma" data-adv="borrar">Borrar</button>' : ""}
    </div>`;
}

/* ---------- Edición ---------- */
const campo = (etq, id, valor, tipo = "text", extra = "") =>
  `<label>${etq}<input id="${id}" type="${tipo}" value="${escapar(valor ?? "")}" autocomplete="off" ${extra}></label>`;
const selector = (etq, id, opciones, valor) =>
  `<label>${etq}<select id="${id}">${opciones.map((o) => `<option ${o === valor ? "selected" : ""}>${escapar(o)}</option>`).join("")}</select></label>`;

function pintarFormulario() {
  const a = borrador;
  const at = a.ataque || {};
  const claseBase = (a.clase || "Estándar").startsWith("Horda") ? "Horda" : a.clase;
  const porVida = ((a.clase || "").match(/\((\d+)\/Vida\)/) || [])[1] || "";
  $("adv-form").innerHTML = `
    <div class="adv-nav">
      <button type="button" data-adv="cancelar">← ${actual ? "Volver a la ficha" : "Volver a la cuadrícula"}</button>
    </div>
    <h3 style="margin:0">${actual ? "Editar adversario" : "Nuevo adversario"}</h3>
    <div class="rejilla-2">
      ${campo("Nombre", "a-nombre", a.nombre)}
      ${campo("Nombre original (opcional)", "a-nombreOriginal", a.nombreOriginal)}
    </div>
    ${campo("Retrato para la Mesa (enlace a una imagen, opcional)", "a-retrato", a.retrato, "url")}
    <div class="rejilla-3">
      ${selector("Tipo", "a-clase", CLASES_ADV, claseBase)}
      ${campo("Horda: criaturas por punto de Vida", "a-porVida", porVida, "number", 'min="1" max="20"')}
      ${campo("Tier", "a-tier", a.tier ?? 1, "number", 'min="1" max="4"')}
    </div>
    <label>Descripción<textarea id="a-descripcion" rows="2" data-formato>${escapar(a.descripcion || "")}</textarea></label>
    ${campo("Motivos y tácticas", "a-motivos", a.motivos)}
    <div class="rejilla-3">
      ${campo("Dificultad", "a-dificultad", a.dificultad, "number", 'min="1" max="30"')}
      ${campo("Umbral Mayor", "a-umbralMayor", a.umbralMayor, "number", 'min="0" max="60"')}
      ${campo("Umbral Severo", "a-umbralSevero", a.umbralSevero, "number", 'min="0" max="80"')}
      ${campo("Vida", "a-vida", a.vida, "number", 'min="1" max="30"')}
      ${campo("Estrés", "a-estres", a.estres, "number", 'min="0" max="20"')}
    </div>
    <fieldset><legend>Ataque estándar</legend>
      <div class="rejilla-3">
        ${campo("Modificador", "a-atMod", at.modificador, "text", 'placeholder="+2"')}
        ${campo("Nombre", "a-atNombre", at.nombre, "text", 'placeholder="Porra"')}
        ${selector("Alcance", "a-atAlcance", ALCANCES, at.alcance || "Cuerpo a cuerpo")}
        ${campo("Daño", "a-atDano", at.dano, "text", 'placeholder="1d8+2 físico"')}
      </div>
    </fieldset>
    ${campo("Experiencias", "a-experiencias", a.experiencias, "text", 'placeholder="Conocimiento local +2"')}
    <label class="casilla-linea"><input id="a-urbano" type="checkbox" ${a.sugerenciaUrbana ? "checked" : ""}> Sugerencia para el thriller urbano</label>
    <fieldset><legend>Rasgos</legend>
      <div id="a-rasgos" class="formulario">${(a.rasgos || []).map((r, i) => `
        <div class="adv-rasgo-edit" data-i="${i}">
          <div class="rejilla-2">
            <label>Nombre<input data-r="nombre" value="${escapar(r.nombre || "")}" autocomplete="off"></label>
            <label>Tipo<select data-r="tipo">${TIPOS_RASGO.map((t) => `<option ${t === r.tipo ? "selected" : ""}>${t}</option>`).join("")}</select></label>
          </div>
          <label>Texto<textarea data-r="texto" rows="3" data-formato>${escapar(r.texto || "")}</textarea></label>
          <button type="button" class="fantasma pequeno" data-quitar="${i}">Quitar rasgo</button>
        </div>`).join("")}</div>
      <button type="button" class="pequeno" data-adv="anadir-rasgo">Añadir rasgo</button>
    </fieldset>
    <p id="adv-error" class="error" role="alert"></p>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="principal" type="submit">Guardar</button>
      <button type="button" data-adv="cancelar">Cancelar</button>
    </div>`;
}

function leerFormulario() {
  const num = (id) => { const v = $(id).value.trim(); return v === "" ? null : Number(v); };
  const claseBase = $("a-clase").value;
  const porVida = $("a-porVida").value.trim();
  const rasgos = [...document.querySelectorAll("#a-rasgos .adv-rasgo-edit")].map((bloque) => ({
    nombre: bloque.querySelector('[data-r="nombre"]').value.trim(),
    tipo: bloque.querySelector('[data-r="tipo"]').value,
    texto: bloque.querySelector('[data-r="texto"]').value.trim()
  })).filter((r) => r.nombre || r.texto);
  return {
    ...borrador,
    nombre: $("a-nombre").value.trim(),
    nombreOriginal: $("a-nombreOriginal").value.trim(),
    clase: claseBase === "Horda" && porVida ? `Horda (${porVida}/Vida)` : claseBase,
    tier: num("a-tier") ?? 1,
    retrato: $("a-retrato").value.trim(),
    descripcion: $("a-descripcion").value.trim(),
    motivos: $("a-motivos").value.trim(),
    dificultad: num("a-dificultad"), umbralMayor: num("a-umbralMayor"), umbralSevero: num("a-umbralSevero"),
    vida: num("a-vida"), estres: num("a-estres"),
    ataque: { modificador: $("a-atMod").value.trim(), nombre: $("a-atNombre").value.trim(), alcance: $("a-atAlcance").value, dano: $("a-atDano").value.trim() },
    experiencias: $("a-experiencias").value.trim() || null,
    sugerenciaUrbana: $("a-urbano").checked,
    rasgos
  };
}

const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function guardar(evento) {
  evento.preventDefault();
  const datos = leerFormulario();
  if (!datos.nombre) { $("adv-error").textContent = "Ponle un nombre al adversario."; return; }
  const existente = actual ? adversarios[actual] : null;
  const id = actual || `adv-propio-${slug(datos.nombre)}-${Date.now().toString(36)}`;
  const origen = existente?.origen || "propio";
  const completo = { ...datos, tipo: "adversario", origen, editado: origen === "oficial" ? true : false, actualizado: serverTimestamp() };
  try {
    await setDoc(doc(db, "adversarios", id), completo);
    actual = id; borrador = null;
    mostrarVista("ficha"); pintarFicha();
  } catch (e) {
    $("adv-error").textContent = "No se ha podido guardar. Revisa la conexión y las reglas de Firebase.";
  }
}

async function importar() {
  const estado = $("adv-importar-estado");
  const boton = $("adv-importar");
  estado.textContent = "Cargando…"; boton.disabled = true;
  try {
    const paquete = await (await fetch("datos/adversarios-tier1.json", { cache: "no-store" })).json();
    const sinCampos = ({ actualizado, origen, editado, ...resto }) => resto;
    const igual = (a, b) => JSON.stringify(a, Object.keys(a).sort()) === JSON.stringify(b, Object.keys(b).sort());
    const nuevas = paquete.entradas.filter((e) => !adversarios[e.id]);
    const cambiadas = paquete.entradas.filter(({ id, ...d }) => {
      const e = adversarios[id];
      return e && e.origen === "oficial" && !e.editado && !igual(sinCampos({ id, ...e }), { id, ...d });
    });
    const escribir = [...nuevas, ...cambiadas];
    for (let i = 0; i < escribir.length; i += 400) {
      const lote = writeBatch(db);
      for (const { id, ...d } of escribir.slice(i, i + 400)) {
        lote.set(doc(db, "adversarios", id), { ...d, origen: "oficial", editado: false, actualizado: serverTimestamp() });
      }
      await lote.commit();
    }
    const partes = [];
    if (nuevas.length) partes.push(`añadidos ${nuevas.length}`);
    if (cambiadas.length) partes.push(`actualizados ${cambiadas.length}`);
    estado.textContent = partes.length ? `Adversarios oficiales: ${partes.join(", ")}. Los que editaste tú no se han tocado.` : "Ya estaban todos cargados y al día.";
  } catch (e) {
    estado.textContent = "No se han podido cargar los adversarios oficiales. Revisa la conexión.";
  }
  boton.disabled = false;
}

function abrir(id) { actual = id; mostrarVista("ficha"); pintarFicha(); $("adv-ficha").querySelector("[data-adv='volver']")?.focus(); }
function mover(paso) {
  const lista = visibles().map(([id]) => id);
  const i = lista.indexOf(actual) + paso;
  if (i >= 0 && i < lista.length) abrir(lista[i]);
}

export function iniciarAdversarios() {
  // Subpestañas de la biblioteca: Cartas / Adversarios
  document.querySelector("#seccion-biblioteca .subpestanas").addEventListener("click", (e) => {
    const b = e.target.closest("[data-bib]");
    if (!b) return;
    document.querySelectorAll(".subpestanas [data-bib]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    for (const sub of ["cartas", "adversarios", "eventos"]) $(`bib-${sub}`)?.classList.toggle("oculto", b.dataset.bib !== sub);
  });

  $("adv-buscar").addEventListener("input", (e) => { busqueda = e.target.value; pintarRejilla(); });
  $("adv-filtros").addEventListener("click", (e) => { const b = e.target.closest("[data-filtro]"); if (b) { filtro = b.dataset.filtro; pintarRejilla(); } });
  $("adv-rejilla").addEventListener("click", (e) => { const b = e.target.closest("[data-abrir]"); if (b) abrir(b.dataset.abrir); });
  $("adv-importar").addEventListener("click", importar);
  $("adv-nuevo").addEventListener("click", () => {
    actual = ""; borrador = { nombre: "", tier: 1, clase: "Estándar", ataque: { alcance: "Cuerpo a cuerpo" }, rasgos: [], sugerenciaUrbana: false };
    mostrarVista("editar"); pintarFormulario(); $("a-nombre").focus();
  });

  $("bib-adversarios").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-adv], [data-quitar]");
    if (!b) return;
    if (b.dataset.quitar !== undefined) {
      borrador = leerFormulario(); borrador.rasgos.splice(Number(b.dataset.quitar), 1); pintarFormulario(); return;
    }
    const accion = b.dataset.adv;
    if (accion === "volver") { mostrarVista("rejilla"); pintarRejilla(); document.querySelector(`[data-abrir="${CSS.escape(actual)}"]`)?.focus(); }
    else if (accion === "anterior") mover(-1);
    else if (accion === "siguiente") mover(1);
    else if (accion === "a-mesa") {
      const cantidad = Number($("adv-cantidad").value) || 1;
      b.disabled = true;
      const nombres = await introducirEnMesa(actual, adversarios[actual], cantidad);
      b.disabled = false;
      $("adv-a-mesa-estado").textContent = `Añadido a la mesa: ${nombres.join(", ")}.`;
    }
    else if (accion === "editar") { borrador = JSON.parse(JSON.stringify({ ...adversarios[actual], actualizado: null })); mostrarVista("editar"); pintarFormulario(); }
    else if (accion === "duplicar") {
      const base = adversarios[actual];
      actual = ""; borrador = JSON.parse(JSON.stringify({ ...base, actualizado: null, nombre: `${base.nombre} (copia)`, nombreOriginal: base.nombreOriginal ? `Basado en ${base.nombreOriginal}` : "", origen: "propio", editado: false }));
      mostrarVista("editar"); pintarFormulario(); $("a-nombre").focus();
    }
    else if (accion === "anadir-rasgo") { borrador = leerFormulario(); borrador.rasgos.push({ nombre: "", tipo: "Acción", texto: "" }); pintarFormulario(); }
    else if (accion === "cancelar") { borrador = null; if (actual) { mostrarVista("ficha"); pintarFicha(); } else { mostrarVista("rejilla"); pintarRejilla(); } }
    else if (accion === "borrar") {
      if (b.dataset.confirmar !== "1") { b.dataset.confirmar = "1"; b.textContent = "Pulsa otra vez para borrar"; return; }
      await deleteDoc(doc(db, "adversarios", actual));
      actual = null; mostrarVista("rejilla"); pintarRejilla();
    }
  });
  $("adv-form").addEventListener("submit", guardar);
  // Ir a un adversario desde el buscador.
  window.addEventListener("puente:ir", (e) => {
    if (e.detail.coleccion !== "adversarios" || !adversarios[e.detail.id]) return;
    document.querySelector('.subpestanas [data-bib="adversarios"]')?.click();
    abrir(e.detail.id);
  });

  // Flechas para pasar de ficha y Escape para volver a la cuadrícula
  document.addEventListener("keydown", (e) => {
    if (vista !== "ficha" || $("bib-adversarios").classList.contains("oculto") || $("seccion-biblioteca").classList.contains("oculto")) return;
    if (e.target.closest("input, textarea, select")) return;
    if (e.key === "ArrowRight") mover(1);
    else if (e.key === "ArrowLeft") mover(-1);
    else if (e.key === "Escape") { mostrarVista("rejilla"); pintarRejilla(); }
  });

  onSnapshot(collection(db, "adversarios"), (instantanea) => {
    adversarios = {};
    instantanea.forEach((d) => { adversarios[d.id] = d.data(); });
    if (vista === "rejilla") pintarRejilla();
    else if (vista === "ficha") pintarFicha();
  });
  alCambiarEscena(() => { if (vista === "rejilla") pintarRejilla(); });
  pintarRejilla();
}

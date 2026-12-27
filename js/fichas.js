// Creador de fichas del panel del DJ.
import { db, DJ_UID, escapar } from "./firebase.js";
import { RASGOS_PJ, DOMINIOS } from "./biblioteca.js";
import { rasgosHeredados } from "./comun.js";
import { calcularValores } from "./equipo.js";
import { habilidadesDe } from "./habilidades.js";
import { medallon, cabeceraFicha, numero, huecosEquipo, textoPlegado, controlUso, cuentaCartas } from "./ficha-piezas.js";
import {
  collection, doc, onSnapshot, writeBatch, serverTimestamp, arrayUnion
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { crecerVisibles } from "./editor.js";
import { huecoBocadillo, refrescarBocadillos, alCambiarPuente, pendientesDe } from "./puente.js";

const $ = (id) => document.getElementById(id);

export const CLAVES_RASGOS = ["agilidad", "fuerza", "destreza", "instinto", "presencia", "conocimiento"];
const VALORES = {
  evasion: "Evasión",
  vidaMax: "Casillas de Vida",
  estresMax: "Casillas de Estrés",
  armaduraMax: "Casillas de Armadura",
  umbralMayor: "Umbral Mayor",
  umbralGrave: "Umbral Severo"
};
const ALCANCES = ["Cuerpo a cuerpo", "Muy cercana", "Cercana", "Lejana", "Muy lejana"];

let personajes = {};
let usuarios = {};
let bib = {};
let seleccion = null;
let borrador = null;
let original = null; // la ficha tal como estaba al abrirla
let verTodasLasCartas = false;
let armaElegida = 0;   // la que se está editando en Equipo
let referencia = "";   // el borrador tal como quedó al abrirlo, para saber si hay cambios
const pendientes = {}; // borradores sin guardar de las fichas que has dejado a medias

const sucio = () => !!borrador && JSON.stringify(borrador) !== referencia;

function nuevoPersonaje() {
  return {
    nombre: "", jugadorUid: "", retrato: "", nivel: 1, competencia: 1,
    claseId: "", subclaseId: "", comunidadId: "",
    ascendencias: ["", ""], rasgosAscendencia: [],
    rasgos: Object.fromEntries(CLAVES_RASGOS.map((k) => [k, 0])),
    valores: {}, manual: [],
    experiencias: [{ nombre: "", bonus: 2 }, { nombre: "", bonus: 2 }],
    armas: [], armadura: { nombre: "", umbralMayor: 0, umbralGrave: 0, puntuacion: 0, especial: "" },
    cartas: [], inventario: "", oro: "", trasfondo: "", sustituciones: {},
    recursos: { vida: 0, estres: 0, esperanza: 2, armadura: 0 }
  };
}

function porTipo(tipo) {
  return Object.entries(bib).filter(([, e]) => e.tipo === tipo)
    .sort(([, a], [, b]) => (a.nombre || "").localeCompare(b.nombre || ""));
}

// Rasgos de ascendencia disponibles según las ascendencias elegidas.
function rasgosDeAscendencias(b) {
  return b.ascendencias.filter(Boolean).flatMap((id) =>
    (bib[id]?.rasgos || []).map((r) => ({ asc: id, nombre: r.nombre })));
}

function tieneRasgo(b, asc, nombre) {
  return b.rasgosAscendencia.some((r) => r.asc === asc && r.nombre === nombre);
}

// Valores automáticos a partir de clase, subclase, ascendencia, nivel y armadura.
export const calcular = (b) => calcularValores(b, bib);

function aplicarCalculo() {
  const reparto = CLAVES_RASGOS.map((k) => Number(borrador.rasgos[k]) || 0).sort((x, y) => y - x).join(",") === "2,1,1,0,0,-1";
  const aviso = $("ficha-reparto");
  if (aviso) {
    aviso.className = reparto ? "aviso" : "suave";
    aviso.textContent = reparto ? "Reparto inicial correcto (+2, +1, +1, 0, 0, −1)." : "El reparto inicial es +2, +1, +1, 0, 0 y −1.";
  }
  const auto = calcular(borrador);
  for (const k of Object.keys(VALORES)) {
    if (!borrador.manual.includes(k)) borrador.valores[k] = auto[k];
  }
  pintarPiezas();
  for (const k of Object.keys(VALORES)) {
    const campo = document.querySelector(`[data-campo="valores.${k}"]`);
    if (campo && document.activeElement !== campo) campo.value = borrador.valores[k];
    const marca = document.querySelector(`[data-auto="${k}"]`);
    if (marca) {
      const fijo = borrador.manual.includes(k);
      marca.innerHTML = fijo ? `<button type="button" data-auto-de="${k}" title="Volver al valor automático">Fijo. Auto: ${auto[k]}</button>` : "";
    }
  }
}

// Lo que se ve sin ser un campo: la cabecera, los huecos del equipo y si queda algo por guardar.
function pintarPiezas() {
  const c = cabeceraFicha({ ...borrador, recursos: personajes[seleccion]?.recursos || borrador.recursos }, bib, usuarios[borrador.jugadorUid]?.usuario);
  for (const [id, html] of [["fp-medalla", c.medalla], ["fp-nombre", c.nombre], ["fp-linea", c.linea], ["fp-cifras", c.cifras], ["fp-equipo", huecosEquipo(borrador, armaElegida)]]) {
    const n = $(id);
    if (n && n._html !== html) { n.innerHTML = html; n._html = html; }
  }
  // Lo que suma un escudo solo se pregunta en las secundarias (o si ya suma algo).
  $("ficha-form").querySelectorAll("[data-bloque-arma]").forEach((n) => {
    const a = borrador.armas[Number(n.dataset.bloqueArma)];
    n.dataset.va = !a || Number(a.mod?.armadura) || Number(a.mod?.evasion) ? "suma" : a.incorporada ? "incorporada" : a.tipo === "secundaria" ? "secundaria" : "principal";
  });
  marcarCambios();
}
function marcarCambios() {
  const hay = sucio();
  const barra = document.querySelector(".barra-guardar");
  if (barra) barra.dataset.cambios = hay ? "si" : "no";
  const fila = $("fichas-lista").querySelector('[aria-current="true"]');
  fila?.classList.toggle("sin-guardar", hay);
}
// Enseña solo el arma elegida. Las demás siguen en el formulario.
function elegirArma(i) {
  armaElegida = Math.max(0, Math.min(i, borrador.armas.length - 1));
  $("ficha-form").querySelectorAll("[data-bloque-arma]").forEach((n) => { n.hidden = Number(n.dataset.bloqueArma) !== armaElegida; });
  pintarPiezas();
  crecerVisibles($("ficha-form"));
}

function leerRuta(obj, ruta) { return ruta.split(".").reduce((o, k) => (o == null ? o : o[k]), obj); }
function ponerRuta(obj, ruta, valor) {
  const partes = ruta.split(".");
  const ultima = partes.pop();
  const destino = partes.reduce((o, k) => (o[k] ??= {}), obj);
  destino[ultima] = valor;
}

function opcionesHtml(lista, actual, vacio = "—") {
  return `<option value="">${vacio}</option>` + lista.map(([v, t]) =>
    `<option value="${escapar(v)}" ${v === actual ? "selected" : ""}>${escapar(t)}</option>`).join("");
}

function campo(etiqueta, ruta, tipo = "text", extra = "") {
  const v = leerRuta(borrador, ruta) ?? "";
  return `<label>${etiqueta}<input data-campo="${ruta}" type="${tipo}" value="${escapar(v)}" ${extra} autocomplete="off"></label>`;
}

function pintarFormulario() {
  // Bocadillo del puente para un punto de esta ficha (solo si ya existe).
  const B = (ancla) => (seleccion ? huecoBocadillo("personajes", seleccion, ancla) : "");
  const b = borrador;
  const clase = bib[b.claseId];
  const subclases = porTipo("subclase").filter(([, e]) => !clase || e.clase === clase.nombre);
  const jugadores = Object.entries(usuarios).filter(([uid]) => uid !== DJ_UID)
    .map(([uid, u]) => [uid, u.usuario]);
  const disponibles = rasgosDeAscendencias(b);
  const nivel = Number(b.nivel) || 1;
  const dominios = clase?.dominios || [];
  const cartas = Object.entries(bib)
    .filter(([id, e]) => (e.tipo === "dominio" && (verTodasLasCartas || (dominios.includes(e.dominio) && (e.nivel || 1) <= nivel)))
      || e.tipo === "personal" || b.cartas.includes(id))
    .sort(([, a], [, x]) => (a.tipo === x.tipo ? 0 : a.tipo === "personal" ? -1 : 1)
      || (a.dominio || "").localeCompare(x.dominio || "") || (a.nivel || 0) - (x.nivel || 0)
      || (a.nombre || "").localeCompare(x.nombre || ""));

  const habilidades = habilidadesDe(b, bib);
  const usos = Object.fromEntries(habilidades.map((h) => [h.clave, h]));
  const delEquipo = habilidades.filter((h) => h.grupo === "armas");
  const suyas = cartas.filter(([id]) => b.cartas.includes(id)), otras = cartas.filter(([id]) => !b.cartas.includes(id));
  const carta = ([id, e]) => {
    const tiene = b.cartas.includes(id);
    const meta = e.tipo === "personal" ? `Personal${e.exclusivaDe ? `, de ${escapar(e.exclusivaDe)}` : ""}` : `${escapar(e.dominio)}, nivel ${escapar(e.nivel)}, ${escapar(String(e.categoria || "").toLowerCase())}`;
    const texto = [e.texto, ...(e.rasgos || []).map((r) => `**${r.nombre || ""}** ${r.texto || ""}`)].filter(Boolean).join("\n");
    return `<article class="fp-carta ${tiene ? "tiene" : ""} dom-${e.tipo === "personal" ? "personal" : escapar((e.dominio || "").toLowerCase())}">
      <div class="fp-carta-cabeza"><label><input type="checkbox" data-carta="${escapar(id)}" ${tiene ? "checked" : ""}><span><strong>${escapar(e.nombre)}</strong><small>${meta}${(b.reserva || []).includes(id) ? ", en reserva" : ""}</small></span></label>${huecoBocadillo("biblioteca", id, "")}${B(`carta:${id}`)}</div>
      ${textoPlegado(texto)}${tiene ? controlUso(usos[id]) : ""}</article>`;
  };

  $("ficha-form").innerHTML = `
    <header class="fp-cabeza">
      <button type="button" class="fp-retrato" id="fp-medalla" data-ir-retrato aria-label="Cambiar el retrato"></button>
      <div class="fp-quien"><h2 id="ficha-titulo"><span id="fp-nombre"></span> ${B("")}</h2><p id="fp-linea"></p></div>
      <dl class="fp-cifras" id="fp-cifras"></dl>
    </header>
    <nav class="partes-ficha" role="tablist" aria-label="Partes de la ficha">
      ${PARTES_FICHA.map(([id, t]) => `<button type="button" role="tab" data-parte="${id}"><span>${t}</span><span class="contador-puente oculto" title="Del puente"></span></button>`).join("")}
    </nav>

    <fieldset id="fs-identidad" class="f-identidad"><legend>Identidad ${B("bloque:identidad")}</legend>
      <div class="rejilla-3">
        ${campo("Nombre del personaje", "nombre")}
        <label>Usuario asignado<select data-campo="jugadorUid">${opcionesHtml(jugadores, b.jugadorUid, "Sin asignar")}</select></label>
        ${numero("Nivel", "nivel", b.nivel, { min: 1, max: 10 })}
        ${numero("Competencia", "competencia", b.competencia, { min: 1, max: 6 })}
      </div>
      ${campo("Retrato (enlace a una imagen, opcional)", "retrato", "url")}
    </fieldset>

    <fieldset id="fs-clase" class="f-clase"><legend>Clase ${B("bloque:clase")}</legend>
      <div class="rejilla-3">
        <label>Clase<select data-campo="claseId" data-recargar>${opcionesHtml(porTipo("clase").map(([id, e]) => [id, e.nombre]), b.claseId)}</select></label>
        <label>Subclase<select data-campo="subclaseId" data-recargar>${opcionesHtml(subclases.map(([id, e]) => [id, e.nombre]), b.subclaseId)}</select></label>
      </div>
    </fieldset>

    <fieldset id="fs-herencia" class="f-herencia"><legend>Ascendencia y comunidad ${B("bloque:herencia")}</legend>
      <div class="rejilla-3">
        <label>Ascendencia<select data-campo="ascendencias.0" data-recargar>${opcionesHtml(porTipo("ascendencia").map(([id, e]) => [id, e.nombre]), b.ascendencias[0])}</select></label>
        <label>Segunda ascendencia (si es mixta)<select data-campo="ascendencias.1" data-recargar>${opcionesHtml(porTipo("ascendencia").map(([id, e]) => [id, e.nombre]), b.ascendencias[1], "Ninguna")}</select></label>
        <label>Comunidad<select data-campo="comunidadId">${opcionesHtml(porTipo("comunidad").map(([id, e]) => [id, e.nombre]), b.comunidadId)}</select></label>
      </div>
      <div>
        <p class="suave" style="font-size:12px;margin:0 0 6px">Rasgos de ascendencia${b.ascendencias[1] ? " (mixta: normalmente uno de cada)" : ""}</p>
        <div class="chips">${disponibles.map((r) => `
          <label class="casilla"><input type="checkbox" data-rasgo-asc="${escapar(r.asc)}|${escapar(r.nombre)}" ${tieneRasgo(b, r.asc, r.nombre) ? "checked" : ""}>
          ${escapar(r.nombre)} <span class="suave">(${escapar(bib[r.asc]?.nombre)})</span></label>`).join("") || '<span class="suave" style="font-size:13px">Elige una ascendencia.</span>'}
        </div>
      </div>
    </fieldset>

    <fieldset id="fs-rasgos" class="f-rasgos"><legend>Rasgos ${B("bloque:rasgos")}</legend>
      <div class="rejilla-6">
        ${CLAVES_RASGOS.map((k, i) => numero(RASGOS_PJ[i], `rasgos.${k}`, b.rasgos[k], { min: -3, max: 6 })).join("")}
      </div>
      <p id="ficha-reparto" class="suave" style="font-size:12px;margin:0"></p>
    </fieldset>

    <fieldset id="fs-valores" class="f-valores"><legend>Valores ${B("bloque:valores")}</legend>
      <div class="rejilla-6 fp-valores">
        ${Object.entries(VALORES).map(([k, t]) => numero(t, `valores.${k}`, b.valores[k], { nota: `<span class="fp-fijo" data-auto="${k}"></span>` })).join("")}
      </div>
      <p class="suave fp-nota">Se calculan solos según clase, subclase, ascendencia, nivel y armadura. Si cambias uno a mano, se queda fijo.</p>
    </fieldset>

    <fieldset id="fs-experiencias" class="f-experiencias"><legend>Experiencias ${B("bloque:experiencias")}</legend>
      ${b.experiencias.map((x, i) => `
        <div class="fila-lista">
          <label style="flex:3 1 200px">Experiencia<input data-lista="experiencias" data-i="${i}" data-prop="nombre" value="${escapar(x.nombre)}" autocomplete="off"></label>
          <label style="flex:1 1 80px">Bonificador<input data-lista="experiencias" data-i="${i}" data-prop="bonus" type="number" value="${escapar(x.bonus)}"></label>
          <button type="button" class="pequeno fantasma" data-quitar="experiencias" data-i="${i}">Quitar</button>
        </div>`).join("")}
      <button type="button" class="pequeno" data-anadir="experiencias">Añadir experiencia</button>
    </fieldset>

    <fieldset id="fs-armas" class="f-armas"><legend>Lo que lleva ${B("bloque:armas")}</legend>
      <div id="fp-equipo"></div>
      <p class="suave fp-nota">Toca un hueco para editar lo que lleva o para añadir. Qué tiene en la mano lo decide el jugador en La Mesa.</p>
      ${b.armas.map((a, i) => `
        <div class="rasgo-fila fp-arma" data-bloque-arma="${i}" ${i === armaElegida ? "" : "hidden"}>
          <div class="rejilla-3">
            <label>Nombre<input data-lista="armas" data-i="${i}" data-prop="nombre" value="${escapar(a.nombre)}" autocomplete="off"></label>
            <label>Rasgo<select data-lista="armas" data-i="${i}" data-prop="rasgo">${opcionesHtml(RASGOS_PJ.map((r) => [r, r]), a.rasgo)}</select></label>
            <label>Alcance<select data-lista="armas" data-i="${i}" data-prop="alcance">${opcionesHtml(ALCANCES.map((r) => [r, r]), a.alcance)}</select></label>
            <label>Daño<input data-lista="armas" data-i="${i}" data-prop="dano" value="${escapar(a.dano)}" placeholder="d8+2 físico" autocomplete="off"></label>
            <label>Carga<select data-lista="armas" data-i="${i}" data-prop="carga">${opcionesHtml([["Una mano", "Una mano"], ["Dos manos", "Dos manos"]], a.carga)}</select></label>
            <label>Hueco<select data-lista="armas" data-i="${i}" data-prop="hueco">${opcionesHtml([["secundaria", "Secundaria"], ["incorporada", "Incorporada"]], a.incorporada ? "incorporada" : a.tipo === "secundaria" ? "secundaria" : "", "Principal")}</select></label>
            <label class="fp-mod">Suma a la Armadura<input data-lista="armas" data-i="${i}" data-prop="mod.armadura" type="number" value="${escapar(a.mod?.armadura || 0)}"></label>
            <label class="fp-mod">Suma a la Evasión<input data-lista="armas" data-i="${i}" data-prop="mod.evasion" type="number" value="${escapar(a.mod?.evasion || 0)}"></label>
          </div>
          ${B(`arma:${i}`)}
          <label>Rasgo especial (opcional)<textarea data-lista="armas" data-i="${i}" data-prop="especial" rows="4" data-formato>${escapar(a.especial)}</textarea></label>
          <button type="button" class="pequeno fantasma" data-quitar="armas" data-i="${i}">Quitar esta arma</button>
        </div>`).join("")}
    </fieldset>

    <fieldset id="fs-armadura" class="f-armadura"><legend>Armadura ${B("bloque:armadura")}</legend>
      <div class="rejilla-3">
        ${campo("Nombre (vacío si no lleva)", "armadura.nombre")}
        ${campo("Umbral Mayor base", "armadura.umbralMayor", "number")}
        ${campo("Umbral Severo base", "armadura.umbralGrave", "number")}
        ${campo("Puntuación base", "armadura.puntuacion", "number")}
      </div>
      <label>Rasgo especial (opcional)<textarea data-campo="armadura.especial" rows="3" data-formato>${escapar(borrador.armadura?.especial)}</textarea></label>
    </fieldset>

    <fieldset id="fs-cartas" class="f-cartas"><legend>Cartas de dominio ${B("bloque:cartas")}</legend>
      <p class="suave fp-nota">${cuentaCartas(b, bib)}. Lo que ya tiene va primero.</p>
      <div class="fp-cartas">${suyas.map(carta).join("") || '<p class="suave fp-nota">Todavía no tiene cartas.</p>'}</div>
      <div class="fp-subtitulo"><h3>Puede coger</h3><label class="casilla"><input type="checkbox" data-accion="todas" ${verTodasLasCartas ? "checked" : ""}> De todos los dominios y niveles</label></div>
      <p class="suave fp-nota">${dominios.length ? `Cartas de ${dominios.join(" y ")} hasta nivel ${nivel}, y cartas personales.` : "Elige una clase para ver sus cartas de dominio."}</p>
      <div class="fp-cartas">${otras.map(carta).join("") || '<p class="suave fp-nota">No queda ninguna por coger.</p>'}</div>
    </fieldset>

    <fieldset id="fs-heredados" class="f-heredados"><legend>De su clase y su herencia ${B("bloque:heredados")}</legend>
      <p class="suave fp-nota">Activa: la decide el jugador. Reacción: cuando pasa algo. Pasiva: siempre. Con «Personalizar» escribes una versión que solo vale para este personaje.</p>
      ${rasgosHeredados(b, bib).map((r) => `
        <div class="rasgo-fila fp-hab">
          <div class="fp-hab-cabeza">
            <span><strong>${escapar(r.nombre)}</strong> ${B(`rasgo:${r.clave}`)}<small>${escapar(r.origen.replace(" · ", ", "))}${r.sustituido ? (r.nombre === r.nombreOriginal ? ", versión propia" : `, sustituye a ${escapar(r.nombreOriginal)}`) : ""}</small></span>
            ${controlUso(usos[r.clave])}
            ${r.sustituido
              ? `<button type="button" class="pequeno fantasma" data-despersonalizar="${escapar(r.clave)}">Volver al original</button>`
              : `<button type="button" class="pequeno fantasma" data-personalizar="${escapar(r.clave)}">Personalizar</button>`}
          </div>
          ${r.sustituido ? `
            <label>Nombre<input data-sust="${escapar(r.clave)}" data-prop="nombre" value="${escapar(r.nombre)}" autocomplete="off"></label>
            <label>Texto<textarea data-sust="${escapar(r.clave)}" data-prop="texto" rows="4" data-formato>${escapar(r.texto)}</textarea></label>` : textoPlegado(r.texto)}
        </div>`).join("") || '<span class="suave">Elige clase, subclase, ascendencia y comunidad.</span>'}
    </fieldset>

    <fieldset id="fs-usos" class="f-usos ${delEquipo.length ? "" : "vacio"}"><legend>De su equipo</legend>
      ${delEquipo.map((h) => `<div class="rasgo-fila fp-hab"><div class="fp-hab-cabeza"><span><strong>${escapar(h.nombre)}</strong><small>${escapar(h.origen)}</small></span>${controlUso(h)}</div>${textoPlegado(h.texto)}</div>`).join("")}
    </fieldset>

    <fieldset id="fs-inventario" class="f-inventario"><legend>Inventario y oro ${B("bloque:inventario")}</legend>
      <label>Inventario (un objeto por línea)<textarea data-campo="inventario" rows="4">${escapar(b.inventario)}</textarea></label>
      ${campo("Oro", "oro", "text", 'placeholder="Un puñado"')}
    </fieldset>

    <fieldset id="fs-trasfondo" class="f-trasfondo"><legend>Trasfondo ${B("bloque:trasfondo")}</legend>
      <label>Trasfondo<textarea data-campo="trasfondo" rows="5" data-formato>${escapar(b.trasfondo)}</textarea></label>
    </fieldset>

    <div class="barra-guardar">
      <button class="principal" type="submit">Guardar ficha</button>
      <button type="button" class="fantasma fp-descartar" data-accion="descartar">Descartar cambios</button>
      <span class="fp-por-guardar">Cambios sin guardar</span>
      <p id="ficha-error" class="error" role="alert"></p>
      <p id="ficha-aviso" class="aviso" role="status"></p>
      ${seleccion ? '<button type="button" class="fantasma fp-borrar" data-accion="borrar">Borrar ficha</button>' : ""}
    </div>`;
  aplicarCalculo();
  refrescarBocadillos($("ficha-form"));
  mostrarParte(parte);
}

// Enseña una sola parte de la ficha. Las demás siguen en el formulario: se guarda todo a la vez.
function mostrarParte(id) {
  const form = $("ficha-form");
  parte = id;
  for (const [clave, , bloques] of PARTES_FICHA) {
    for (const b of bloques) form.querySelector(`#fs-${b}`).hidden = clave !== id;
    const pestana = form.querySelector(`[data-parte="${clave}"]`);
    pestana.setAttribute("aria-selected", String(clave === id));
    pestana.tabIndex = clave === id ? 0 : -1;
  }
  contarBocadillos();
  crecerVisibles(form);
}

const parteDe = (bloque) => PARTES_FICHA.find(([, , bloques]) => bloques.includes(bloque?.id?.replace("fs-", "")))?.[0];

// Cuántas cosas del puente hay en cada parte, para no perderlas de vista al estar plegadas.
function contarBocadillos() {
  const form = $("ficha-form");
  for (const [clave, , bloques] of PARTES_FICHA) {
    const n = bloques.reduce((s, b) => s + form.querySelectorAll(`#fs-${b} .bocadillo`).length, 0);
    const c = form.querySelector(`[data-parte="${clave}"] .contador-puente`);
    if (!c) return;
    c.textContent = n;
    c.classList.toggle("oculto", !n);
  }
}

// Los trece bloques del editor, repartidos en cinco partes.
const PARTES_FICHA = [
  ["quien", "Quién es", ["identidad", "clase", "herencia", "trasfondo"]],
  ["numeros", "Rasgos y valores", ["rasgos", "valores", "experiencias"]],
  ["equipo", "Equipo", ["armas", "armadura", "inventario"]],
  ["cartas", "Cartas", ["cartas"]],
  ["habilidades", "Habilidades", ["heredados", "usos"]]
];
let parte = "quien";

function pintarLista() {
  const lista = Object.entries(personajes).sort(([, a], [, b]) => (a.nombre || "").localeCompare(b.nombre || ""));
  $("fichas-lista").innerHTML = lista.length ? lista.map(([id, p]) => {
    const u = usuarios[p.jugadorUid]?.usuario;
    const clase = bib[p.claseId]?.nombre;
    const n = pendientesDe("personajes", id).length;
    return `<li><button type="button" data-id="${escapar(id)}" aria-current="${id === seleccion}" class="${(id === seleccion ? sucio() : pendientes[id]) ? "sin-guardar" : ""}">${medallon(p)}
      <span>${escapar(p.nombre || "Sin nombre")}${n ? ` <span class="contador-puente" title="${n} del puente">${n}</span>` : ""}</span>
      <span class="meta">${escapar([clase, `nivel ${p.nivel || 1}`, u || "sin jugador"].filter(Boolean).join(", "))}</span></button></li>`;
  }).join("") : '<li class="suave" style="font-size:13px">Todavía no hay fichas.</li>';
}

// Al cambiar de ficha, lo que tuvieras a medias se queda guardado aquí (no en Firebase) hasta que vuelvas.
function aparcar() {
  if (!borrador) return;
  const clave = seleccion || "nueva";
  if (sucio()) pendientes[clave] = { borrador, original, referencia }; else delete pendientes[clave];
}

function abrir(id) {
  const otra = id !== seleccion;
  aparcar();
  seleccion = id;
  if (otra) armaElegida = 0;
  try { if (id) localStorage.setItem("p0-ficha", id); } catch { /* sin almacén */ }
  const medias = pendientes[id || "nueva"];
  if (medias) {
    ({ borrador, original, referencia } = medias);
    delete pendientes[id || "nueva"];
    $("fichas-vacio").classList.add("oculto");
    $("ficha-form").classList.remove("oculto");
    pintarFormulario();
    return pintarLista();
  }
  borrador = id ? structuredClone(personajes[id]) : nuevoPersonaje();
  original = id ? structuredClone(personajes[id]) : null;
  const base = nuevoPersonaje();
  for (const k of Object.keys(base)) if (borrador[k] === undefined) borrador[k] = base[k];
  if (!Array.isArray(borrador.ascendencias)) borrador.ascendencias = ["", ""];
  if (!borrador.sustituciones || typeof borrador.sustituciones !== "object") borrador.sustituciones = {};
  $("fichas-vacio").classList.add("oculto");
  $("ficha-form").classList.remove("oculto");
  pintarFormulario();
  referencia = JSON.stringify(borrador); // después de pintar: los valores automáticos ya están puestos
  marcarCambios();
  pintarLista();
}

function alCambiar(evento) {
  cambiar(evento);
  if (borrador) pintarPiezas();
}

function cambiar(evento) {
  const el = evento.target;
  if (el.dataset.campo) {
    const ruta = el.dataset.campo;
    let valor = el.type === "number" ? (el.value === "" ? "" : Number(el.value)) : el.value;
    ponerRuta(borrador, ruta, valor);
    if (ruta.startsWith("valores.")) {
      const k = ruta.split(".")[1];
      if (!borrador.manual.includes(k)) borrador.manual.push(k);
    }
    if (ruta.startsWith("ascendencias.")) {
      // Una ascendencia aporta sus dos rasgos. Si es mixta, por defecto el primer
      // rasgo de la primera y el segundo de la segunda (luego se puede cambiar).
      const ids = borrador.ascendencias.filter(Boolean);
      const rasgo = (id, i) => bib[id]?.rasgos?.[i]?.nombre;
      if (ids.length === 1) {
        borrador.rasgosAscendencia = (bib[ids[0]]?.rasgos || []).map((r) => ({ asc: ids[0], nombre: r.nombre }));
      } else if (ids.length === 2) {
        borrador.rasgosAscendencia = [{ asc: ids[0], nombre: rasgo(ids[0], 0) }, { asc: ids[1], nombre: rasgo(ids[1], 1) }]
          .filter((r) => r.nombre);
      } else {
        borrador.rasgosAscendencia = [];
      }
    }
    if (ruta === "claseId" && borrador.subclaseId && bib[borrador.subclaseId]?.clase !== bib[borrador.claseId]?.nombre) {
      borrador.subclaseId = "";
    }
    if (el.hasAttribute("data-recargar") || ruta === "nivel") {
      if (evento.type === "change") return pintarFormulario();
    }
    aplicarCalculo();
    return;
  }
  if (el.dataset.sust) {
    borrador.sustituciones[el.dataset.sust][el.dataset.prop] = el.value;
    return;
  }
  if (el.dataset.lista) {
    const lista = borrador[el.dataset.lista];
    const v = el.type === "number" ? Number(el.value) : el.value;
    const uno = lista[Number(el.dataset.i)];
    if (el.dataset.prop === "hueco") {
      delete uno.tipo; delete uno.incorporada;
      if (v === "incorporada") uno.incorporada = true; else if (v) uno.tipo = v;
    } else ponerRuta(uno, el.dataset.prop, v);
    return;
  }
  if (el.dataset.uso || el.dataset.usoMano) {
    const clave = el.dataset.uso || el.dataset.usoMano;
    const c = ((borrador.clasificacion ??= {})[clave] ??= {});
    if (el.dataset.uso) c.uso = el.value; else c.mano = el.checked;
    return;
  }
  if (el.dataset.rasgoAsc && evento.type === "change") {
    const [asc, nombre] = el.dataset.rasgoAsc.split("|");
    borrador.rasgosAscendencia = borrador.rasgosAscendencia.filter((r) => !(r.asc === asc && r.nombre === nombre));
    if (el.checked) borrador.rasgosAscendencia.push({ asc, nombre });
    aplicarCalculo();
    return;
  }
  if (el.dataset.carta && evento.type === "change") {
    borrador.cartas = borrador.cartas.filter((c) => c !== el.dataset.carta);
    if (el.checked) borrador.cartas.push(el.dataset.carta);
    pintarFormulario();
    return;
  }
  if (el.dataset.accion === "todas" && evento.type === "change") {
    verTodasLasCartas = el.checked;
    pintarFormulario();
  }
}

function alPulsar(evento) {
  const boton = evento.target.closest("button");
  if (!boton) return;
  const d = boton.dataset;
  if (d.parte) return mostrarParte(d.parte);
  if (d.paso) {
    const i = boton.parentElement.querySelector("input");
    if (i.value === "") i.value = 0;
    if (Number(d.paso) > 0) i.stepUp(); else i.stepDown();
    i.dispatchEvent(new Event("input", { bubbles: true }));
    if (i.dataset.campo === "nivel") i.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if ("irRetrato" in d) { mostrarParte("quien"); return $("ficha-form").querySelector('[data-campo="retrato"]').focus(); }
  if (d.arma) return elegirArma(Number(d.arma));
  if ("verArmadura" in d) return $("ficha-form").querySelector('[data-campo="armadura.nombre"]').focus();
  if (d.autoDe) { borrador.manual = borrador.manual.filter((k) => k !== d.autoDe); return aplicarCalculo(); }
  if (d.accion === "descartar") { referencia = JSON.stringify(borrador); const p = parte; abrirLimpia(); return mostrarParte(p); }
  if (d.nuevaArma) {
    borrador.armas.push({ nombre: "", rasgo: "", alcance: "", dano: "", carga: "Una mano", especial: "", ...(d.nuevaArma === "secundaria" ? { tipo: "secundaria" } : {}) });
    armaElegida = borrador.armas.length - 1;
    pintarFormulario();
    return $("ficha-form").querySelector(`[data-bloque-arma="${armaElegida}"] input`).focus();
  }
  if (boton.dataset.anadir === "experiencias") borrador.experiencias.push({ nombre: "", bonus: 2 });
  else if (boton.dataset.quitar) { borrador[boton.dataset.quitar].splice(Number(boton.dataset.i), 1); armaElegida = Math.max(0, Math.min(armaElegida, borrador.armas.length - 1)); }
  else if (boton.dataset.personalizar) {
    const r = rasgosHeredados(borrador, bib).find((x) => x.clave === boton.dataset.personalizar);
    if (r) borrador.sustituciones[r.clave] = { nombre: r.nombreOriginal, texto: r.textoOriginal };
  }
  else if (boton.dataset.despersonalizar) delete borrador.sustituciones[boton.dataset.despersonalizar];
  else if (boton.dataset.accion === "borrar") return borrar();
  else return;
  pintarFormulario();
}

// Vuelve a abrir la ficha tal como está en Firebase.
function abrirLimpia() {
  const id = seleccion;
  delete pendientes[id || "nueva"];
  borrador = null;
  abrir(id);
}

async function guardar(evento) {
  evento.preventDefault();
  repintarAlCargarBiblioteca = false;
  const error = $("ficha-error");
  const aviso = $("ficha-aviso");
  error.textContent = "";
  aviso.textContent = "";
  if (!borrador.nombre.trim()) { error.textContent = "Ponle nombre al personaje."; mostrarParte("quien"); $("ficha-form").querySelector('[data-campo="nombre"]').focus(); return; }
  if (!borrador.claseId) { error.textContent = "Elige una clase."; mostrarParte("quien"); $("ficha-form").querySelector('[data-campo="claseId"]').focus(); return; }

  const id = seleccion || doc(collection(db, "personajes")).id;
  const anterior = seleccion ? personajes[seleccion] : null;
  const datos = {
    ...borrador,
    nombre: borrador.nombre.trim(),
    nivel: Number(borrador.nivel) || 1,
    competencia: Number(borrador.competencia) || 1,
    experiencias: borrador.experiencias.filter((x) => String(x.nombre).trim()),
    armas: borrador.armas.filter((a) => String(a.nombre).trim()),
    actualizado: serverTimestamp()
  };
  if (!anterior) datos.creado = serverTimestamp();

  const lote = writeBatch(db);
  if (anterior) {
    // Lo que el jugador puede cambiar por su cuenta (recursos, oro, inventario, notas, qué lleva en la mano, reserva y usos)
    // solo se sobrescribe si el DJ lo ha tocado en el formulario.
    delete datos.recursos;
    delete datos.notas;
    for (const campo of ["enMano", "reserva", "usos", "escamas", "bloqueos"]) delete datos[campo];
    delete datos.creado;
    // Y de lo demás, solo lo que ha cambiado aquí: si entretanto un botín o una solicitud han tocado otra cosa, no se pisa.
    for (const campo of Object.keys(datos)) {
      if (campo !== "nombre" && campo !== "actualizado" && JSON.stringify(datos[campo]) === JSON.stringify(original?.[campo])) delete datos[campo];
    }
    lote.update(doc(db, "personajes", id), datos);
  } else {
    lote.set(doc(db, "personajes", id), datos);
  }
  // Asignación al usuario: el personaje activo anterior de ese usuario pasa a archivados.
  // Se mira en el borrador: en `datos` solo está el jugador si ha cambiado.
  const jugador = borrador.jugadorUid || "";
  const antes = anterior?.jugadorUid || "";
  if (antes && antes !== jugador && usuarios[antes]?.personajeActivo === id) {
    lote.update(doc(db, "usuarios", antes), { personajeActivo: null, personajeActivoNombre: null });
  }
  const activo = usuarios[jugador]?.personajeActivo;
  if (jugador && (antes !== jugador || !activo || activo === id)) {
    const cambios = { personajeActivo: id, personajeActivoNombre: datos.nombre };
    if (activo && activo !== id) cambios.archivados = arrayUnion(activo);
    lote.update(doc(db, "usuarios", jugador), cambios);
  }
  const eraNueva = !seleccion;
  try {
    await lote.commit();
    seleccion = id;
    if (eraNueva) pintarLista();
    original = structuredClone(borrador);
    referencia = JSON.stringify(borrador);
    try { localStorage.setItem("p0-ficha", id); } catch { /* sin almacén */ }
    marcarCambios();
    aviso.textContent = jugador
      ? `Ficha guardada y asignada a ${usuarios[jugador]?.usuario}.`
      : "Ficha guardada.";
  } catch (e) {
    error.textContent = e.code === "permission-denied"
      ? "Firebase ha bloqueado el guardado. ¿Has pegado las reglas nuevas de firestore.rules?"
      : "No se ha podido guardar la ficha.";
  }
}

// Un fallo antiguo dejaba al jugador sin personaje activo al guardar su ficha, aunque la ficha siguiera
// siendo suya. Al abrir la vista del DJ se vuelven a unir; si hay dudas entre varias fichas, no se toca nada.
let personajesListos = false;
let usuariosListos = false;
let reparado = false;
async function repararAsignaciones() {
  if (!personajesListos || !usuariosListos || reparado) return;
  reparado = true;
  const lote = writeBatch(db);
  let cuantos = 0;
  for (const [uid, u] of Object.entries(usuarios)) {
    if (u.personajeActivo) continue;
    const suyas = Object.entries(personajes).filter(([id, p]) => p.jugadorUid === uid && !(u.archivados || []).includes(id));
    if (suyas.length !== 1) continue;
    const [id, p] = suyas[0];
    lote.update(doc(db, "usuarios", uid), { personajeActivo: id, personajeActivoNombre: p.nombre || "" });
    cuantos++;
  }
  if (!cuantos) return;
  try { await lote.commit(); } catch {
    $("ficha-error").textContent = "Hay jugadores sin su personaje y no se ha podido arreglar. Recarga la página.";
  }
}

async function borrar() {
  if (!seleccion) return;
  const p = personajes[seleccion];
  if (!window.confirm(`¿Borrar la ficha de «${p.nombre}»? No se puede deshacer.`)) return;
  const lote = writeBatch(db);
  lote.delete(doc(db, "personajes", seleccion));
  if (p.jugadorUid && usuarios[p.jugadorUid]?.personajeActivo === seleccion) {
    lote.update(doc(db, "usuarios", p.jugadorUid), { personajeActivo: null, personajeActivoNombre: null });
  }
  try {
    await lote.commit();
    seleccion = null;
    borrador = null;
    $("ficha-form").classList.add("oculto");
    $("fichas-vacio").classList.remove("oculto");
  } catch (e) {
    $("ficha-error").textContent = "No se ha podido borrar la ficha.";
  }
}

let repintarAlCargarBiblioteca = false;

async function importarArchivo(archivo) {
  const estado = $("fichas-importar-estado");
  estado.className = "aviso";
  estado.textContent = "Importando…";
  try {
    const paquete = JSON.parse(await archivo.text());
    if (!paquete.personaje || !paquete.personaje.nombre) throw new Error("formato");
    const nuevas = (paquete.biblioteca || []).filter((e) => e.id && !bib[e.id]);
    if (nuevas.length) {
      const lote = writeBatch(db);
      for (const { id, ...datos } of nuevas) {
        lote.set(doc(db, "biblioteca", id), { ...datos, origen: "homebrew", editado: false, actualizado: serverTimestamp() });
      }
      await lote.commit();
    }
    abrir(null);
    borrador = { ...nuevoPersonaje(), ...structuredClone(paquete.personaje), jugadorUid: "" };
    repintarAlCargarBiblioteca = true;
    pintarFormulario();
    estado.textContent = `Ficha de ${paquete.personaje.nombre} cargada en el editor${nuevas.length ? ` y ${nuevas.length} cartas añadidas a la biblioteca` : ""}. Revísala, asígnale usuario y pulsa «Guardar ficha».`;
  } catch (e) {
    estado.className = "error";
    estado.textContent = "No se ha podido leer el archivo. ¿Es una ficha exportada para la Mesa Punto 0?";
  }
}

// Descarga todas las fichas con las entradas de biblioteca que usan (y todas las propias).
// Sirve de copia de seguridad y para revisar las habilidades fuera de la web. Sin contraseñas.
function exportarFichas() {
  const texto = JSON.stringify(personajes);
  const entradas = {};
  for (const [id, e] of Object.entries(bib)) {
    if (e.origen !== "oficial" || texto.includes(`"${id}"`)) entradas[id] = e;
  }
  const fichas = Object.fromEntries(Object.entries(personajes).map(([id, p]) => [id, {
    ...p, jugador: usuarios[p.jugadorUid]?.usuario || null
  }]));
  const datos = { exportado: new Date().toISOString(), fichas, biblioteca: entradas };
  const blob = new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `fichas-punto0-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

const cargado = () => [personajes, usuarios, bib].every((x) => Object.keys(x).length);

// Al entrar, la última ficha que tocaste: nunca una pantalla vacía.
function abrirPrimera() {
  if (borrador || !cargado()) return;
  let id = null;
  try { id = localStorage.getItem("p0-ficha"); } catch { /* sin almacén */ }
  if (!personajes[id]) id = $("fichas-lista").querySelector("button")?.dataset.id;
  if (id) abrir(id);
}

// Si la ficha abierta cambia fuera (un botín, una solicitud aprobada) y no tienes nada a medias, se pone al día.
const sinPartida = (p) => { const { recursos, notas, enMano, reserva, usos, escamas, actualizado, ...resto } = p || {}; return JSON.stringify(resto, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)); };
function ponerAlDia() {
  if (!borrador) return abrirPrimera();
  pintarPiezas();
  if (!seleccion || !personajes[seleccion] || sucio()) return;
  if ($("ficha-form").contains(document.activeElement)) return;
  if (sinPartida(personajes[seleccion]) !== sinPartida(original)) abrirLimpia();
}

export function iniciarFichas() {
  window.addEventListener("beforeunload", (e) => { if (sucio() || Object.keys(pendientes).length) e.preventDefault(); });
  alCambiarPuente(() => { pintarLista(); refrescarBocadillos($("ficha-form")); if (borrador) contarBocadillos(); });
  window.addEventListener("puente:ir", (e) => {
    if (e.detail.coleccion !== "personajes") return;
    $("fichas-lista").querySelector(`[data-id="${CSS.escape(e.detail.id)}"]`)?.click();
    // Si hay algo del puente en otra parte de la ficha, se abre esa.
    const b = $("ficha-form").querySelector("fieldset .bocadillo");
    if (b && b.closest("fieldset").hidden) mostrarParte(parteDe(b.closest("fieldset")));
    const arma = b?.closest("[data-bloque-arma]");
    if (arma) elegirArma(Number(arma.dataset.bloqueArma));
  });
  // Lo que encuentra el buscador puede estar en una parte que no se ve.
  $("seccion-fichas").addEventListener("buscador:encontrado", (e) => {
    const bloques = e.detail.elementos.map((x) => x.closest("#ficha-form fieldset")).filter(Boolean);
    if (bloques.length && bloques.every((b) => b.hidden)) mostrarParte(parteDe(bloques[0]));
    const armas = e.detail.elementos.map((x) => x.closest("[data-bloque-arma]")).filter(Boolean);
    if (armas.length && armas.every((a) => a.hidden)) elegirArma(Number(armas[0].dataset.bloqueArma));
  });
  $("fichas-exportar").addEventListener("click", exportarFichas);
  $("fichas-importar").addEventListener("change", (e) => {
    const archivo = e.target.files?.[0];
    if (archivo) importarArchivo(archivo);
    e.target.value = "";
  });
  $("fichas-nueva").addEventListener("click", () => { parte = "quien"; abrir(null); $("ficha-form").querySelector('[data-campo="nombre"]').focus(); });
  $("fichas-lista").addEventListener("click", (e) => {
    const id = e.target.closest("button")?.dataset.id;
    if (id) abrir(id);
  });
  const form = $("ficha-form");
  form.addEventListener("input", alCambiar);
  form.addEventListener("change", alCambiar);
  form.addEventListener("click", alPulsar);
  form.addEventListener("keydown", (e) => {
    const p = e.target.dataset.parte;
    if (!p || !["ArrowRight", "ArrowLeft"].includes(e.key)) return;
    e.preventDefault();
    const ids = PARTES_FICHA.map(([id]) => id);
    mostrarParte(ids[(ids.indexOf(p) + (e.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length]);
    form.querySelector(`[data-parte="${parte}"]`).focus();
  });
  form.addEventListener("submit", guardar);

  onSnapshot(collection(db, "personajes"), (s) => {
    personajes = {};
    s.forEach((d) => { personajes[d.id] = d.data(); });
    pintarLista();
    ponerAlDia();
    personajesListos = true;
    repararAsignaciones();
  });
  onSnapshot(collection(db, "usuarios"), (s) => {
    usuarios = {};
    s.forEach((d) => { usuarios[d.id] = d.data(); });
    pintarLista();
    abrirPrimera();
    usuariosListos = true;
    repararAsignaciones();
  });
  onSnapshot(collection(db, "biblioteca"), (s) => {
    bib = {};
    s.forEach((d) => { bib[d.id] = d.data(); });
    pintarLista();
    abrirPrimera();
    if (repintarAlCargarBiblioteca && borrador) { repintarAlCargarBiblioteca = false; pintarFormulario(); }
  });
}

export { DOMINIOS };

// Biblioteca de cartas del panel del DJ: crear, editar, borrar e importar.
import { db, escapar, formatearTexto } from "./firebase.js";
import {
  collection, doc, onSnapshot, setDoc, deleteDoc, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const TIPOS = {
  dominio: "Carta de dominio",
  personal: "Carta personal",
  clase: "Clase",
  subclase: "Subclase",
  ascendencia: "Ascendencia",
  comunidad: "Comunidad"
};
export const DOMINIOS = ["Arcana", "Blade", "Bone", "Codex", "Grace", "Midnight", "Sage", "Splendor", "Valor"];
export const FRECUENCIAS = {
  libre: "Libre",
  descanso: "Una vez por descanso",
  "descanso-largo": "Una vez por descanso largo",
  sesion: "Una vez por sesión"
};
export const COSTES = { ninguno: "Sin coste", esperanza: "Esperanza", estres: "Estrés" };
export const RASGOS_PJ = ["Agilidad", "Fuerza", "Destreza", "Instinto", "Presencia", "Conocimiento"];

const $ = (id) => document.getElementById(id);

let entradas = {};
let filtroTipo = "todos";
let busqueda = "";
let seleccion = null; // id de la entrada abierta, o "" para una nueva
let rasgos = [];

function opciones(select, valores, conVacio) {
  const lista = Array.isArray(valores) ? valores.map((v) => [v, v]) : Object.entries(valores);
  select.innerHTML = (conVacio ? '<option value="">—</option>' : "") +
    lista.map(([v, t]) => `<option value="${escapar(v)}">${escapar(t)}</option>`).join("");
}

function slug(texto) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "entrada";
}

function etiquetaMeta(e) {
  const partes = [TIPOS[e.tipo] || e.tipo];
  if (e.tipo === "dominio") partes.push(`${e.dominio || "?"} · nivel ${e.nivel ?? "?"} · ${e.categoria || ""}`);
  if (e.tipo === "personal" && e.exclusivaDe) partes.push(`exclusiva de ${e.exclusivaDe}`);
  if (e.tipo === "subclase" && e.clase) partes.push(e.clase);
  if (e.tipo === "clase" && e.dominios) partes.push(e.dominios.join(" y "));
  partes.push(e.origen === "oficial" ? (e.editado ? "oficial, editada" : "oficial") : "homebrew");
  return partes.join(" · ");
}

export function htmlEntrada(e) {
  let meta = etiquetaMeta(e);
  let cuerpo = "";
  if (e.tipo === "dominio" || e.tipo === "personal") {
    const extra = [];
    if (e.costeRecuperacion != null && e.tipo === "dominio") extra.push(`Coste de recuperación ${e.costeRecuperacion}`);
    if (e.coste && e.coste.tipo !== "ninguno" && e.coste.cantidad) extra.push(`Cuesta ${e.coste.cantidad} de ${COSTES[e.coste.tipo]}`);
    if (e.frecuencia && e.frecuencia !== "libre") extra.push(FRECUENCIAS[e.frecuencia]);
    if (e.dado) extra.push(`Dado ${e.dado}`);
    if (extra.length) meta += " · " + extra.join(" · ");
  }
  if (e.tipo === "clase") {
    cuerpo += `<p><strong>Evasión inicial</strong> ${escapar(e.evasion ?? "—")} · <strong>Vida inicial</strong> ${escapar(e.vida ?? "—")}</p>`;
    if (e.objetos) cuerpo += `<p><strong>Objetos de clase:</strong> ${escapar(e.objetos)}</p>`;
    if (e.rasgoEsperanza?.nombre) {
      cuerpo += `<p><span class="rasgo-nombre">${escapar(e.rasgoEsperanza.nombre)}</span> (rasgo de Esperanza)</p>${formatearTexto(e.rasgoEsperanza.texto)}`;
    }
  }
  if (e.tipo === "subclase") {
    cuerpo += `<p><strong>Rasgo de Lanzamiento:</strong> ${escapar(e.rasgoLanzamiento || "ninguno")}</p>`;
  }
  if (e.tipo === "comunidad" && e.adjetivos) cuerpo += `<p><em>Suelen ser ${escapar(e.adjetivos)}.</em></p>`;
  if (e.texto) cuerpo += formatearTexto(e.texto);
  for (const r of e.rasgos || []) {
    if (!r.nombre && !r.texto) continue;
    cuerpo += `<p><span class="rasgo-nombre">${escapar(r.nombre)}</span></p>${formatearTexto(r.texto)}`;
  }
  const original = e.nombreOriginal ? ` <span class="suave" style="font-size:12px">(${escapar(e.nombreOriginal)})</span>` : "";
  return `<h3>${escapar(e.nombre || "Sin nombre")}${original}</h3><div class="meta">${escapar(meta)}</div>${cuerpo}`;
}

function pintarFiltros() {
  const conteo = { todos: Object.keys(entradas).length };
  for (const e of Object.values(entradas)) conteo[e.tipo] = (conteo[e.tipo] || 0) + 1;
  const botones = [["todos", "Todo"], ...Object.entries(TIPOS)];
  $("bib-filtros").innerHTML = botones.map(([id, texto]) =>
    `<button type="button" data-filtro="${id}" aria-pressed="${filtroTipo === id}">${texto} (${conteo[id] || 0})</button>`
  ).join("");
}

function pintarLista() {
  const q = busqueda.trim().toLowerCase();
  const orden = Object.keys(TIPOS);
  const lista = Object.entries(entradas)
    .filter(([, e]) => filtroTipo === "todos" || e.tipo === filtroTipo)
    .filter(([, e]) => !q || `${e.nombre} ${e.nombreOriginal || ""}`.toLowerCase().includes(q))
    .sort(([, a], [, b]) =>
      orden.indexOf(a.tipo) - orden.indexOf(b.tipo) ||
      (a.dominio || "").localeCompare(b.dominio || "") ||
      (a.nivel || 0) - (b.nivel || 0) ||
      (a.nombre || "").localeCompare(b.nombre || ""));
  $("bib-contador").textContent = `${lista.length} entradas`;
  $("bib-lista").innerHTML = lista.length
    ? lista.map(([id, e]) => `<li><button type="button" data-id="${escapar(id)}" aria-current="${id === seleccion}">
        <span>${escapar(e.nombre)}</span><span class="meta">${escapar(etiquetaMeta(e))}</span></button></li>`).join("")
    : '<li class="suave" style="font-size:13px">No hay entradas. Crea una o carga el contenido oficial.</li>';
}

function pintarRasgos() {
  $("f-rasgos").innerHTML = rasgos.map((r, i) => `
    <div class="rasgo-fila">
      <label>Nombre del rasgo<input data-rasgo="${i}" data-campo="nombre" value="${escapar(r.nombre)}" autocomplete="off"></label>
      <label>Texto<textarea data-rasgo="${i}" data-campo="texto" rows="3" data-formato>${escapar(r.texto)}</textarea></label>
      <button type="button" class="pequeno fantasma" data-quitar="${i}">Quitar rasgo</button>
    </div>`).join("") || '<p class="suave" style="margin:0;font-size:13px">Sin rasgos.</p>';
}

function mostrarSegunTipo() {
  const tipo = $("f-tipo").value;
  document.querySelectorAll("#bib-form [data-tipos]").forEach((el) => {
    el.classList.toggle("oculto", !el.dataset.tipos.split(" ").includes(tipo));
  });
  $("f-texto-etiqueta").textContent = (tipo === "dominio" || tipo === "personal") ? "Efecto" : "Descripción (opcional)";
}

function leerFormulario() {
  const tipo = $("f-tipo").value;
  const num = (id) => { const v = $(id).value; return v === "" ? null : Number(v); };
  const datos = {
    tipo,
    nombre: $("f-nombre").value.trim(),
    nombreOriginal: $("f-nombreOriginal").value.trim(),
    texto: $("f-texto").value.trim()
  };
  if (tipo === "dominio" || tipo === "personal") {
    Object.assign(datos, {
      dominio: $("f-dominio").value,
      nivel: num("f-nivel"),
      categoria: $("f-categoria").value,
      costeRecuperacion: num("f-costeRecuperacion"),
      coste: { tipo: $("f-costeTipo").value, cantidad: num("f-costeCantidad") || 0 },
      frecuencia: $("f-frecuencia").value,
      dado: $("f-dado").value.trim()
    });
    if (tipo === "personal") datos.exclusivaDe = $("f-exclusivaDe").value.trim();
  }
  if (tipo === "clase") {
    Object.assign(datos, {
      dominios: [$("f-dominio1").value, $("f-dominio2").value].filter(Boolean),
      evasion: num("f-evasion"),
      vida: num("f-vida"),
      objetos: $("f-objetos").value.trim(),
      rasgoEsperanza: { nombre: $("f-esperanzaNombre").value.trim(), texto: $("f-esperanzaTexto").value.trim() }
    });
  }
  if (tipo === "subclase") {
    datos.clase = $("f-clase").value.trim();
    datos.rasgoLanzamiento = $("f-rasgoLanzamiento").value;
  }
  if (tipo === "comunidad") datos.adjetivos = $("f-adjetivos").value.trim();
  if (["clase", "subclase", "ascendencia", "comunidad"].includes(tipo)) {
    datos.rasgos = rasgos.filter((r) => r.nombre.trim() || r.texto.trim())
      .map((r) => ({ ...r, nombre: r.nombre.trim(), texto: r.texto.trim() }));
  }
  return datos;
}

function actualizarVista() {
  const actual = seleccion ? entradas[seleccion] : null;
  $("f-vista").innerHTML = htmlEntrada({ ...leerFormulario(), origen: actual?.origen || "homebrew", editado: actual?.editado });
}

function abrir(id) {
  seleccion = id;
  const e = id ? entradas[id] : { tipo: filtroTipo !== "todos" ? filtroTipo : "personal", origen: "homebrew" };
  if (!e) return;
  $("bib-vacio").classList.add("oculto");
  $("bib-form").classList.remove("oculto");
  $("bib-error").textContent = "";
  $("bib-aviso").textContent = "";
  $("bib-titulo-form").textContent = id ? `Editar: ${e.nombre}` : "Nueva entrada";
  $("bib-borrar").classList.toggle("oculto", !id);
  $("f-tipo").value = e.tipo;
  $("f-tipo").disabled = !!id;
  $("f-origen").value = e.origen === "oficial" ? (e.editado ? "Oficial (editada)" : "Oficial") : "Homebrew";
  const val = (campo, v) => { $(campo).value = v ?? ""; };
  val("f-nombre", e.nombre); val("f-nombreOriginal", e.nombreOriginal); val("f-texto", e.texto);
  val("f-dominio", e.dominio); val("f-nivel", e.nivel ?? (id ? "" : 1)); val("f-categoria", e.categoria || "Habilidad");
  val("f-costeRecuperacion", e.costeRecuperacion); val("f-costeTipo", e.coste?.tipo || "ninguno");
  val("f-costeCantidad", e.coste?.cantidad || ""); val("f-frecuencia", e.frecuencia || "libre");
  val("f-dado", e.dado); val("f-exclusivaDe", e.exclusivaDe);
  val("f-dominio1", e.dominios?.[0]); val("f-dominio2", e.dominios?.[1]);
  val("f-evasion", e.evasion); val("f-vida", e.vida); val("f-objetos", e.objetos);
  val("f-esperanzaNombre", e.rasgoEsperanza?.nombre); val("f-esperanzaTexto", e.rasgoEsperanza?.texto);
  val("f-clase", e.clase); val("f-rasgoLanzamiento", e.rasgoLanzamiento); val("f-adjetivos", e.adjetivos);
  rasgos = (e.rasgos || []).map((r) => ({ ...r }));
  pintarRasgos();
  mostrarSegunTipo();
  actualizarVista();
  pintarLista();
}

async function guardar(evento) {
  evento.preventDefault();
  $("bib-error").textContent = "";
  $("bib-aviso").textContent = "";
  const datos = leerFormulario();
  if (!datos.nombre) { $("bib-error").textContent = "Ponle un nombre."; return; }
  if (datos.tipo === "dominio" && !datos.dominio) { $("bib-error").textContent = "Elige el dominio de la carta."; return; }
  if (datos.tipo === "personal" && !datos.exclusivaDe) { $("bib-error").textContent = "Indica de qué personaje es la carta personal."; return; }

  const existente = seleccion ? entradas[seleccion] : null;
  let id = seleccion;
  if (!id) {
    id = `hb-${slug(datos.nombre)}`;
    let n = 2;
    while (entradas[id]) id = `hb-${slug(datos.nombre)}-${n++}`;
  }
  // Se parte de lo que ya había: hay datos (los efectos automáticos) que no salen en el formulario.
  const completo = {
    ...existente,
    ...datos,
    ...(datos.rasgoEsperanza ? { rasgoEsperanza: { ...existente?.rasgoEsperanza, ...datos.rasgoEsperanza } } : {}),
    origen: existente?.origen || "homebrew",
    editado: existente?.origen === "oficial" ? true : (existente?.editado || false),
    actualizado: serverTimestamp()
  };
  try {
    await setDoc(doc(db, "biblioteca", id), completo);
    seleccion = id;
    $("bib-aviso").textContent = "Guardado.";
    $("bib-titulo-form").textContent = `Editar: ${datos.nombre}`;
    $("bib-borrar").classList.remove("oculto");
    $("f-tipo").disabled = true;
  } catch (e) {
    $("bib-error").textContent = "No se ha podido guardar. Revisa la conexión y las reglas de Firestore.";
  }
}

async function borrar() {
  if (!seleccion) return;
  const e = entradas[seleccion];
  const aviso = e.origen === "oficial"
    ? `¿Borrar «${e.nombre}»? Podrás recuperarla con «Cargar contenido oficial», pero perderás tus cambios.`
    : `¿Borrar «${e.nombre}»? No se puede deshacer.`;
  if (!window.confirm(aviso)) return;
  try {
    await deleteDoc(doc(db, "biblioteca", seleccion));
    seleccion = null;
    $("bib-form").classList.add("oculto");
    $("bib-vacio").classList.remove("oculto");
  } catch (err) {
    $("bib-error").textContent = "No se ha podido borrar.";
  }
}

async function importar() {
  const estado = $("bib-importar-estado");
  const boton = $("bib-importar");
  estado.textContent = "Cargando…";
  boton.disabled = true;
  try {
    const respuesta = await fetch("datos/oficial-nivel1.json", { cache: "no-store" });
    const paquete = await respuesta.json();
    // Se añaden las que faltan y se actualizan las oficiales que no has tocado (por ejemplo,
    // si cambia una traducción). Las que has editado tú no se tocan nunca.
    const sinCampos = ({ actualizado, origen, editado, ...resto }) => resto;
    const igual = (a, b) => JSON.stringify(a, Object.keys(a).sort()) === JSON.stringify(b, Object.keys(b).sort());
    const nuevas = paquete.entradas.filter((e) => !entradas[e.id]);
    const cambiadas = paquete.entradas.filter(({ id, ...datos }) => {
      const e = entradas[id];
      return e && e.origen === "oficial" && !e.editado && !igual(sinCampos({ id, ...e }), { id, ...datos });
    });
    const escribir = [...nuevas, ...cambiadas];
    for (let i = 0; i < escribir.length; i += 400) {
      const lote = writeBatch(db);
      for (const { id, ...datos } of escribir.slice(i, i + 400)) {
        lote.set(doc(db, "biblioteca", id), { ...datos, origen: "oficial", editado: false, actualizado: serverTimestamp() });
      }
      await lote.commit();
    }
    const partes = [];
    if (nuevas.length) partes.push(`añadidas ${nuevas.length}`);
    if (cambiadas.length) partes.push(`actualizadas ${cambiadas.length}`);
    estado.textContent = partes.length
      ? `Entradas oficiales: ${partes.join(", ")}. Las que editaste tú no se han tocado.`
      : "Ya estaba todo cargado y al día.";
  } catch (e) {
    estado.textContent = "No se ha podido cargar el contenido oficial. Revisa la conexión.";
  }
  boton.disabled = false;
}

export function iniciarBiblioteca() {
  opciones($("f-tipo"), TIPOS);
  opciones($("f-dominio"), DOMINIOS, true);
  opciones($("f-dominio1"), DOMINIOS, true);
  opciones($("f-dominio2"), DOMINIOS, true);
  opciones($("f-costeTipo"), COSTES);
  opciones($("f-frecuencia"), FRECUENCIAS);
  opciones($("f-rasgoLanzamiento"), RASGOS_PJ, true);

  $("bib-buscar").addEventListener("input", (e) => { busqueda = e.target.value; pintarLista(); });
  $("bib-filtros").addEventListener("click", (e) => {
    const f = e.target.closest("button")?.dataset.filtro;
    if (!f) return;
    filtroTipo = f; pintarFiltros(); pintarLista();
  });
  $("bib-lista").addEventListener("click", (e) => {
    const id = e.target.closest("button")?.dataset.id;
    if (id) abrir(id);
  });
  $("bib-nueva").addEventListener("click", () => abrir(""));
  $("f-tipo").addEventListener("change", () => { mostrarSegunTipo(); actualizarVista(); });
  $("bib-form").addEventListener("input", (e) => {
    const i = e.target.dataset.rasgo;
    if (i !== undefined) rasgos[Number(i)][e.target.dataset.campo] = e.target.value;
    actualizarVista();
  });
  $("bib-form").addEventListener("change", actualizarVista);
  $("f-anadir-rasgo").addEventListener("click", () => { rasgos.push({ nombre: "", texto: "" }); pintarRasgos(); });
  $("f-rasgos").addEventListener("click", (e) => {
    const i = e.target.closest("button")?.dataset.quitar;
    if (i === undefined) return;
    rasgos.splice(Number(i), 1); pintarRasgos(); actualizarVista();
  });
  $("bib-form").addEventListener("submit", guardar);
  $("bib-borrar").addEventListener("click", borrar);
  $("bib-importar").addEventListener("click", importar);
  // Ir a una carta desde el buscador o el puente.
  window.addEventListener("puente:ir", (e) => {
    if (e.detail.coleccion !== "biblioteca" || !entradas[e.detail.id]) return;
    document.querySelector('.subpestanas [data-bib="cartas"]')?.click();
    abrir(e.detail.id);
    $("bib-lista").querySelector(`[data-id="${CSS.escape(e.detail.id)}"]`)?.scrollIntoView({ block: "nearest" });
  });

  onSnapshot(collection(db, "biblioteca"), (instantanea) => {
    entradas = {};
    instantanea.forEach((d) => { entradas[d.id] = d.data(); });
    $("lista-clases").innerHTML = Object.values(entradas).filter((e) => e.tipo === "clase")
      .map((e) => `<option value="${escapar(e.nombre)}">`).join("");
    pintarFiltros();
    pintarLista();
    // Al entrar, la primera de la lista: nunca media pantalla vacía.
    const primera = $("bib-form").classList.contains("oculto") && !seleccion ? $("bib-lista").querySelector("button")?.dataset.id : null;
    if (primera) abrir(primera);
  }, () => {
    $("bib-lista").innerHTML = '<li class="error">No se ha podido cargar la biblioteca.</li>';
  });
}

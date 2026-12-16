// Mundo: la enciclopedia de Punto 0 en el panel del DJ.
// mundo/{id}: { titulo, orden, resumen, publico, secreto, fuentes: [texto], actualizado }
//   publico = lo que sabe todo el mundo en la ciudad; secreto = solo el DJ.
// Los borradores que deja Claude llegan por el puente y se ven aquí como «Propuesta».
import { db, escapar, formatearTexto } from "./firebase.js";
import { formatearFecha } from "./comun.js";
import { pendientes, alCambiarPuente, huecoBocadillo, refrescarBocadillos } from "./puente.js";
import {
  collection, doc, onSnapshot, setDoc, deleteDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
let articulos = {};
let seleccion = null;      // id de artículo o "puente:<id>" para un borrador
let capa = "publico";
let editando = false;
let confirmarBorrar = false;

function borradores() {
  return pendientes().filter((e) => e.tipo === "cambio" && e.destino?.coleccion === "mundo"
    && !articulos[e.destino.id] && (e.cambios || []).some((c) => !c.ruta?.length));
}

function datosBorrador(e) {
  return (e.cambios || []).find((c) => !c.ruta?.length)?.despues || {};
}

function lista() {
  const reales = Object.entries(articulos).map(([id, a]) => ({ id, a, borrador: false }));
  const nuevos = borradores().map((e) => ({ id: `puente:${e.id}`, a: datosBorrador(e), borrador: true, entrada: e }));
  return [...reales, ...nuevos].sort((x, y) => (Number(x.a.orden) || 99) - (Number(y.a.orden) || 99) || (x.a.titulo || "").localeCompare(y.a.titulo || ""));
}

function pintarLista() {
  const items = lista();
  if (!seleccion && items.length) seleccion = items[0].id;
  $("mundo-lista").innerHTML = items.length ? items.map(({ id, a, borrador }) => {
    const n = borrador ? 0 : pendientes().filter((e) => e.destino?.coleccion === "mundo" && e.destino.id === id).length;
    return `<li><button type="button" data-articulo="${escapar(id)}" aria-current="${id === seleccion}" class="${borrador ? "es-borrador" : ""}">
      <span>${escapar(a.titulo || "Sin título")}${borrador ? ' <span class="marca-propuesta">Propuesta</span>' : ""}${n ? ` <span class="marca-propuesta">${n} del puente</span>` : ""}</span>
      ${a.resumen ? `<span class="meta">${escapar(a.resumen)}</span>` : ""}
    </button></li>`;
  }).join("") : '<li class="suave" style="font-size:13px">Todavía no hay artículos.</li>';
}

function htmlCapas(a) {
  return `
    <div class="pestanas subpestanas mundo-capas" role="tablist" aria-label="Capa">
      <button role="tab" data-capa="publico" aria-selected="${capa === "publico"}">Lo que sabe todo el mundo</button>
      <button role="tab" data-capa="secreto" aria-selected="${capa === "secreto"}">Solo el DJ</button>
    </div>
    <div class="mundo-texto capa-${capa}">${formatearTexto(a[capa] || "") || '<p class="suave">Nada escrito en esta capa todavía.</p>'}</div>
    ${(a.fuentes || []).length ? `<details class="mundo-fuentes"><summary>De dónde sale (${a.fuentes.length})</summary><ul>${a.fuentes.map((f) => `<li>${escapar(f)}</li>`).join("")}</ul></details>` : ""}`;
}

function pintarArticulo() {
  const zona = $("mundo-articulo");
  const item = lista().find((x) => x.id === seleccion);
  if (!item) { zona.innerHTML = '<p class="suave">Elige un artículo o crea uno nuevo.</p>'; return; }
  const { a, borrador, entrada } = item;
  if (borrador) {
    zona.innerHTML = `
      <div class="mundo-cabeza"><h2>${escapar(a.titulo)}</h2><span class="marca-propuesta">Propuesta del puente</span></div>
      ${entrada.texto ? `<div class="texto-mini mundo-nota">${formatearTexto(entrada.texto)}</div>` : ""}
      ${htmlCapas(a)}
      <div class="mundo-acciones">
        <button type="button" class="principal" data-aplicar-puente="${escapar(entrada.id)}">Aplicar: crear el artículo</button>
        <button type="button" class="fantasma" data-descartar-puente="${escapar(entrada.id)}">Descartar</button>
      </div>`;
    return;
  }
  if (editando) {
    zona.innerHTML = `
      <form id="mundo-form" class="mundo-form">
        <div class="rejilla-3">
          <label>Título<input name="titulo" value="${escapar(a.titulo || "")}" required></label>
          <label>Orden<input name="orden" type="number" value="${escapar(a.orden ?? "")}"></label>
        </div>
        <label>Resumen (una línea)<input name="resumen" value="${escapar(a.resumen || "")}"></label>
        <label>Lo que sabe todo el mundo<textarea name="publico" rows="12" data-formato>${escapar(a.publico || "")}</textarea></label>
        <label>Solo el DJ<textarea name="secreto" rows="12" data-formato>${escapar(a.secreto || "")}</textarea></label>
        <label>De dónde sale (una fuente por línea)<textarea name="fuentes" rows="3">${escapar((a.fuentes || []).join("\n"))}</textarea></label>
        <div class="mundo-acciones">
          <button type="submit" class="principal">Guardar</button>
          <button type="button" class="fantasma" data-mundo="cancelar">Cancelar</button>
          <button type="button" class="${confirmarBorrar ? "peligro" : "fantasma"}" data-mundo="borrar">${confirmarBorrar ? "Pulsa otra vez para borrar" : "Borrar artículo"}</button>
        </div>
      </form>`;
    return;
  }
  zona.innerHTML = `
    <div class="mundo-cabeza">
      <h2>${escapar(a.titulo || "Sin título")}</h2>
      ${huecoBocadillo("mundo", seleccion, "")}
      <button type="button" class="pequeno" data-mundo="editar">Editar</button>
    </div>
    ${a.resumen ? `<p class="suave" style="margin:0">${escapar(a.resumen)}</p>` : ""}
    ${htmlCapas(a)}
    ${a.actualizado ? `<p class="suave" style="font-size:12px;margin:0">Actualizado: ${escapar(formatearFecha(a.actualizado))}</p>` : ""}`;
  refrescarBocadillos(zona);
}

function pintar() {
  pintarLista();
  pintarArticulo();
}

async function guardar(form) {
  const f = new FormData(form);
  const id = seleccion && !seleccion.startsWith("puente:") ? seleccion : `art-${Date.now().toString(36)}`;
  await setDoc(doc(db, "mundo", id), {
    titulo: f.get("titulo").trim(),
    orden: Number(f.get("orden")) || 99,
    resumen: f.get("resumen").trim(),
    publico: f.get("publico"),
    secreto: f.get("secreto"),
    fuentes: String(f.get("fuentes") || "").split("\n").map((x) => x.trim()).filter(Boolean),
    actualizado: serverTimestamp()
  });
  seleccion = id;
  editando = false;
}

export function iniciarMundo() {
  $("mundo-lista").addEventListener("click", (e) => {
    const b = e.target.closest("[data-articulo]");
    if (!b) return;
    seleccion = b.dataset.articulo;
    editando = false; confirmarBorrar = false;
    pintar();
  });
  $("mundo-nuevo").addEventListener("click", () => {
    seleccion = `art-${Date.now().toString(36)}`;
    articulos[seleccion] = { titulo: "Nuevo artículo", orden: 99, publico: "", secreto: "", fuentes: [] };
    editando = true;
    pintar();
  });
  $("mundo-articulo").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.capa) { capa = b.dataset.capa; pintarArticulo(); }
    else if (b.dataset.mundo === "editar") { editando = true; pintarArticulo(); }
    else if (b.dataset.mundo === "cancelar") { editando = false; confirmarBorrar = false; pintar(); }
    else if (b.dataset.mundo === "borrar") {
      if (!confirmarBorrar) { confirmarBorrar = true; pintarArticulo(); return; }
      await deleteDoc(doc(db, "mundo", seleccion)).catch(() => {});
      delete articulos[seleccion];
      seleccion = null; editando = false; confirmarBorrar = false;
      pintar();
    }
  });
  $("mundo-articulo").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await guardar(e.target); } catch (err) { console.warn(err); }
    pintar();
  });
  window.addEventListener("puente:ir", (e) => {
    if (e.detail.coleccion !== "mundo") return;
    seleccion = e.detail.id; editando = false;
    if (e.detail.capa) capa = e.detail.capa;
    pintar();
  });
  onSnapshot(collection(db, "mundo"), (s) => {
    const nuevos = {};
    s.forEach((d) => { nuevos[d.id] = d.data(); });
    // Un artículo nuevo sin guardar se conserva mientras se edita.
    if (editando && seleccion && !nuevos[seleccion] && articulos[seleccion]) nuevos[seleccion] = articulos[seleccion];
    articulos = nuevos;
    // Si se acaba de aplicar un borrador, se pasa a ver el artículo real.
    if (seleccion?.startsWith("puente:")) {
      const e = pendientes().find((x) => `puente:${x.id}` === seleccion);
      if (!e) { const real = Object.keys(articulos).find((id) => borradoresAplicados.has(id)); if (real) seleccion = real; }
    }
    if (!editando) pintar(); else pintarLista();
  }, () => {});
  alCambiarPuente(() => {
    // Al aplicar un borrador, su artículo pasa a existir con el id de destino.
    if (seleccion?.startsWith("puente:")) {
      const idPuente = seleccion.slice(7);
      const e = pendientes().find((x) => x.id === idPuente);
      if (!e) {
        const destino = ultimoDestino[idPuente];
        if (destino) seleccion = destino;
      }
    }
    if (!editando) pintar(); else pintarLista();
  });
  pintar();
}

// Recuerda a qué artículo iba cada borrador, para seguirlo cuando se aplique.
const ultimoDestino = {};
const borradoresAplicados = new Set();
alCambiarPuente(() => {
  for (const e of pendientes()) if (e.destino?.coleccion === "mundo") { ultimoDestino[e.id] = e.destino.id; borradoresAplicados.add(e.destino.id); }
});

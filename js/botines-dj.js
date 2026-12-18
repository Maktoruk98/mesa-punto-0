// Vista del DJ › Objetos: preparar los botines que luego se enseñan en La Mesa para que los jugadores se repartan.
// Datos: botines/{id}: { nombre, nota, objetos: [...] } (solo DJ). Cómo es cada objeto: js/botin.js.
import { htmlFoto } from "./foto-enemigo.js";
import { auth, db, DJ_UID, escapar } from "./firebase.js";
import { RASGOS_PJ } from "./biblioteca.js";
import { CLASES, MAX_UNIDADES } from "./botin.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, doc, onSnapshot, setDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const caja = () => document.getElementById("botines-panel");
const nuevoId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ALCANCES = ["Cuerpo a cuerpo", "Muy cercana", "Cercana", "Lejana", "Muy lejana"];

let botines = {};
let arsenal = []; // datos/arsenal.json: armas, protecciones y equipo listos para añadir a un botín
let editando = null; // { id, datos }
let aviso = "";

const opciones = (lista, actual, vacio) => `${vacio ? `<option value="">${vacio}</option>` : ""}${lista.map((x) => { const [v, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${escapar(v)}" ${v === (actual || "") ? "selected" : ""}>${escapar(t)}</option>`; }).join("")}`;

function htmlObjeto(o, i) {
  const c = (etq, prop, tipo = "text", extra = "") => {
    const v = prop.split(".").reduce((x, k) => x?.[k], o) ?? (tipo === "number" ? 0 : "");
    return `<label>${etq}<input data-i="${i}" data-prop="${prop}" type="${tipo}" value="${escapar(v)}" ${extra} autocomplete="off"></label>`;
  };
  const s = (etq, prop, lista, vacio = "") => `<label>${etq}<select data-i="${i}" data-prop="${prop}">${opciones(lista, o[prop], vacio)}</select></label>`;
  return `<div class="botin-objeto">
    <div class="rejilla-3">
      ${c("Nombre", "nombre")}${s("Qué es", "clase", Object.entries(CLASES))}${c("Cuántos hay", "cantidad", "number", `min="1" max="${MAX_UNIDADES}"`)}
      ${o.clase === "arma" ? `${s("Hueco", "tipo", [["principal", "Principal"], ["secundaria", "Secundaria (o escudo)"]])}${s("Carga", "carga", ["Una mano", "Dos manos"])}${c("Daño", "dano", "text", 'placeholder="d8+2 físico"')}${s("Rasgo", "rasgo", RASGOS_PJ, "—")}${s("Alcance", "alcance", ALCANCES, "—")}${c("Suma a la Armadura", "mod.armadura", "number")}${c("Suma a la Evasión", "mod.evasion", "number")}` : ""}
      ${o.clase === "armadura" ? `${c("Puntuación", "puntuacion", "number")}${c("Umbral Mayor base", "umbralMayor", "number")}${c("Umbral Severo base", "umbralGrave", "number")}` : ""}
    </div>
    ${htmlFoto(`data-i="${i}" data-prop="imagen"`, o.imagen, "Foto del objeto")}
    <label>${o.clase === "objeto" ? "Para qué sirve (opcional)" : "Rasgo especial (opcional)"}<textarea data-i="${i}" data-prop="especial" rows="2">${escapar(o.especial || "")}</textarea></label>
    <button type="button" class="pequeno fantasma" data-quitar="${i}">Quitar ${escapar(o.nombre || "esto")}</button>
  </div>`;
}

function pintar() {
  if (!caja()) return;
  if (editando) {
    const d = editando.datos;
    caja().innerHTML = `<div class="amb-bloque"><h3>${botines[editando.id] ? "Editar el botín" : "Botín nuevo"}</h3>
      <form class="botin-form">
        <div class="rejilla-3"><label>Nombre<input data-campo="nombre" value="${escapar(d.nombre || "")}" placeholder="Furgón de los Mossos" autocomplete="off"></label>
        <label>Nota para los jugadores (opcional)<input data-campo="nota" value="${escapar(d.nota || "")}" autocomplete="off"></label></div>
        ${d.objetos.map(htmlObjeto).join("")}
        <div class="amb-botones">${Object.entries(CLASES).map(([v, t]) => `<button type="button" data-anadir="${v}">Añadir ${t.toLowerCase()}</button>`).join("")}</div>
        ${arsenal.length ? `<div class="amb-botones"><label>Del arsenal<select data-arsenal>${arsenal.map((o) => `<option value="${escapar(o.id)}">${escapar(o.nombre)}</option>`).join("")}</select></label><button type="button" data-del-arsenal>Añadir del arsenal</button></div>` : ""}
        <div class="barra-guardar"><button type="submit" class="principal">Guardar botín</button><button type="button" class="fantasma" data-cancelar>Cancelar</button>
        ${botines[editando.id] ? '<button type="button" class="fantasma" data-borrar>Borrar botín</button>' : ""}<p class="error" role="alert">${escapar(aviso)}</p></div>
      </form></div>`;
    return;
  }
  const lista = Object.entries(botines).sort(([, a], [, b]) => (a.nombre || "").localeCompare(b.nombre || "", "es"));
  caja().innerHTML = `<div class="amb-bloque"><h3>Botines</h3>
    <p class="suave">Prepáralos aquí y enséñalos en La Mesa con el botón Botín: cada jugador reclama lo suyo y, al cerrar, pasa a su ficha.</p>
    ${aviso ? `<p class="amb-aviso" role="alert">${escapar(aviso)}</p>` : ""}
    ${lista.length ? `<ul class="amb-lista objetos-lista">${lista.map(([id, b]) => `<li><span><strong>${escapar(b.nombre)}</strong><small class="suave"> ${escapar((b.objetos || []).map((o) => `${o.cantidad || 1} ${o.nombre}`).join(", "))}</small></span>
      <span class="amb-acciones"><button type="button" data-editar="${escapar(id)}">Editar</button></span></li>`).join("")}</ul>` : ""}
    <div class="amb-botones"><button type="button" data-nuevo>Preparar un botín</button><button type="button" data-ejemplo>Cargar el furgón de los Mossos</button></div></div>`;
}

function abrir(id, datos) { aviso = ""; editando = { id, datos: structuredClone(datos) }; editando.datos.objetos ??= []; pintar(); }

async function guardar() {
  const d = editando.datos;
  const objetos = d.objetos.filter((o) => String(o.nombre).trim()).map((o) => ({ ...o, nombre: o.nombre.trim(), cantidad: Math.max(1, Math.min(MAX_UNIDADES, Number(o.cantidad) || 1)) }));
  if (!String(d.nombre || "").trim()) { aviso = "Ponle nombre al botín."; return pintar(); }
  if (!objetos.length) { aviso = "Añade al menos una cosa con nombre."; return pintar(); }
  try {
    await setDoc(doc(db, "botines", editando.id), { nombre: d.nombre.trim(), nota: String(d.nota || "").trim(), objetos });
    editando = null; aviso = "";
  } catch { aviso = "No se ha podido guardar."; }
  pintar();
}

function enlazar() {
  caja().addEventListener("click", async (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if ("nuevo" in d) abrir(nuevoId("bt"), { nombre: "", nota: "", objetos: [] });
    else if ("ejemplo" in d) {
      try { abrir(nuevoId("bt"), await (await fetch("datos/botin-mossos.json")).json()); }
      catch { aviso = "No se ha podido cargar."; pintar(); }
    } else if (d.editar) abrir(d.editar, botines[d.editar]);
    else if ("delArsenal" in d) {
      const o = arsenal.find((x) => x.id === caja().querySelector("[data-arsenal]")?.value);
      if (!o) return;
      editando.datos.objetos.push({ ...structuredClone(o), id: nuevoId("o"), cantidad: 1 });
      pintar();
    }
    else if (d.anadir) {
      const base = { id: nuevoId("o"), clase: d.anadir, cantidad: 1, nombre: "", especial: "" };
      editando.datos.objetos.push(d.anadir === "arma" ? { ...base, tipo: "principal", carga: "Una mano", rasgo: "", alcance: "", dano: "" } : d.anadir === "armadura" ? { ...base, puntuacion: 0, umbralMayor: 0, umbralGrave: 0 } : base);
      pintar();
      [...caja().querySelectorAll('[data-prop="nombre"]')].pop()?.focus();
    } else if (d.quitar) { editando.datos.objetos.splice(Number(d.quitar), 1); pintar(); }
    else if ("cancelar" in d) { editando = null; aviso = ""; pintar(); }
    else if ("borrar" in d) {
      if (!confirm(`¿Borrar el botín «${editando.datos.nombre}»?`)) return;
      await deleteDoc(doc(db, "botines", editando.id)).catch(() => {});
      editando = null; pintar();
    }
  });
  caja().addEventListener("input", (ev) => {
    const el = ev.target;
    if (!editando) return;
    const v = el.type === "number" ? Number(el.value) || 0 : el.value;
    if (el.dataset.campo) editando.datos[el.dataset.campo] = v;
    else if (el.dataset.prop) {
      const partes = el.dataset.prop.split(".");
      const ultima = partes.pop();
      partes.reduce((o, k) => (o[k] ??= {}), editando.datos.objetos[Number(el.dataset.i)])[ultima] = v;
    }
  });
  caja().addEventListener("change", (ev) => { if (ev.target.dataset.prop === "clase") pintar(); });
  caja().addEventListener("submit", (ev) => { ev.preventDefault(); guardar(); });
}

let iniciado = false;
onAuthStateChanged(auth, (u) => {
  if (!u || u.uid !== DJ_UID || iniciado || !caja()) return;
  iniciado = true;
  enlazar();
  fetch("datos/arsenal.json").then((r) => r.json()).then((a) => { arsenal = a.objetos || []; pintar(); }).catch(() => {});
  onSnapshot(collection(db, "botines"), (s) => { botines = {}; s.forEach((d) => { botines[d.id] = d.data(); }); if (!editando) pintar(); }, () => {});
  pintar();
});

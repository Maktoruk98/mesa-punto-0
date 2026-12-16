// Adversarios en escena (DJ): meterlos en la mesa desde la biblioteca, llevar su Vida,
// Estrés y estados, y decidir qué ven los jugadores.
// - escenaDJ/{id}: la copia completa del adversario en esta escena. Solo la lee el DJ.
// - escena/{id}: lo que ven los jugadores (nombre, barra de vida y estados). Solo existe si es visible.
import { db, escapar, formatearTexto } from "./firebase.js";
import { CONDICIONES, nombreInstancia, pintarRejillaCartas } from "./mesa-comun.js";
import {
  collection, doc, onSnapshot, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);

let instancias = {};
let cargada = false;
const oyentes = [];
let confirmarVaciar = false;
const avisos = {}; // id -> texto del último daño aplicado
const desplegados = new Set(); // "id:bloque" de lo que el DJ tiene abierto, para no cerrárselo al repintar

function lista() {
  return Object.entries(instancias)
    .map(([id, x]) => ({ id, ...x }))
    .sort((a, b) => (a.orden || 0) - (b.orden || 0));
}

function publico(inst, todas) {
  const max = Number(inst.vidaMax) || 0;
  const marcada = Number(inst.vida) || 0;
  return {
    nombre: inst.nombre,
    numero: inst.numero,
    grupo: inst.advId,
    etiqueta: nombreInstancia(inst, todas),
    retrato: inst.retrato || "",
    restante: max ? Math.max(0, (max - marcada) / max) : 1,
    derrotado: !!max && marcada >= max,
    condiciones: inst.condiciones || [],
    orden: inst.orden || 0
  };
}

// Guarda los cambios de una o varias instancias y mantiene al día lo que ven los jugadores.
// Como el número visible depende de cuántos hay del mismo tipo, se rehace la parte pública de todos.
async function guardar(cambios = {}, quitar = []) {
  const nuevas = { ...instancias };
  for (const id of quitar) delete nuevas[id];
  for (const [id, c] of Object.entries(cambios)) nuevas[id] = { ...(nuevas[id] || {}), ...c };
  const todas = Object.entries(nuevas).map(([id, x]) => ({ id, ...x }));
  const lote = writeBatch(db);
  for (const id of quitar) {
    lote.delete(doc(db, "escenaDJ", id));
    lote.delete(doc(db, "escena", id));
  }
  for (const id of Object.keys(cambios)) lote.set(doc(db, "escenaDJ", id), nuevas[id]);
  for (const inst of todas) {
    if (inst.visible === false) lote.delete(doc(db, "escena", inst.id));
    else lote.set(doc(db, "escena", inst.id), publico(inst, todas));
  }
  try {
    await lote.commit();
  } catch (e) {
    const estado = $("estado");
    if (estado) estado.textContent = "No se ha podido actualizar la escena.";
  }
}

// Mete uno o varios ejemplares de un adversario de la biblioteca en la mesa.
// Devuelve los nombres con los que han entrado.
export async function introducirEnMesa(advId, adv, cantidad = 1) {
  const mismos = lista().filter((x) => x.advId === advId);
  let numero = mismos.reduce((m, x) => Math.max(m, x.numero || 0), 0);
  const ahora = Date.now();
  const cambios = {};
  for (let i = 0; i < cantidad; i++) {
    numero += 1;
    cambios[`esc-${ahora.toString(36)}-${i}`] = {
      advId, nombre: adv.nombre, retrato: adv.retrato || "", numero, clase: adv.clase || "", tier: adv.tier ?? 1,
      vidaMax: Number(adv.vida) || 0, vida: 0, estresMax: Number(adv.estres) || 0, estres: 0,
      dificultad: adv.dificultad ?? null, umbralMayor: adv.umbralMayor ?? null, umbralSevero: adv.umbralSevero ?? null,
      ataque: adv.ataque || {}, experiencias: adv.experiencias || "", rasgos: adv.rasgos || [],
      motivos: adv.motivos || "", condiciones: [], visible: true, orden: ahora + i
    };
  }
  await guardar(cambios);
  const todas = [...mismos, ...Object.values(cambios)];
  return Object.values(cambios).map((c) => nombreInstancia({ ...c, grupo: advId }, todas.map((x) => ({ ...x, grupo: advId }))));
}

export function enEscenaPorAdv() {
  const cuenta = {};
  for (const x of Object.values(instancias)) cuenta[x.advId] = (cuenta[x.advId] || 0) + 1;
  return cuenta;
}

export function alCambiarEscena(fn) { oyentes.push(fn); }

export function instanciasEscena() { return lista(); }

export function nombreDeInstancia(inst) {
  const todas = lista().map((i) => ({ ...i, grupo: i.advId }));
  return nombreInstancia({ ...inst, grupo: inst.advId }, todas);
}

// Daño según los umbrales: Menor marca 1, Mayor marca 2 y Severo marca 3.
function marcasPorDano(inst, dano) {
  if (!(dano > 0)) return { marcas: 0, nivel: "" };
  if (inst.umbralSevero != null && dano >= inst.umbralSevero) return { marcas: 3, nivel: "Severo" };
  if (inst.umbralMayor != null && dano >= inst.umbralMayor) return { marcas: 2, nivel: "Mayor" };
  return { marcas: 1, nivel: "Menor" };
}

function iconosAdv(total, marcadas, restante) {
  let html = "";
  for (let i = 0; i < total; i++) {
    const lleno = restante ? i < total - marcadas : i < marcadas;
    html += `<span class="${lleno ? "lleno" : ""}"></span>`;
  }
  return html;
}

function htmlAdvDJ(e) {
  const x = e.inst;
  const todas = lista().map((i) => ({ ...i, grupo: i.advId }));
  const nombre = nombreInstancia({ ...x, grupo: x.advId }, todas);
  const at = x.ataque || {};
  const id = escapar(x.id);
  const condiciones = x.condiciones || [];
  const derrotado = x.vidaMax && x.vida >= x.vidaMax;
  return `
    <div class="adv-mesa-cabeza">
      <span class="adv-mesa-nombre">${escapar(nombre)}</span>
      ${derrotado ? '<span class="adv-mesa-derrotado">Derrotado</span>' : ""}
      <span class="suave adv-mesa-meta">${escapar([x.clase, `T${x.tier ?? 1}`].filter(Boolean).join(" · "))}</span>
    </div>
    <div class="adv-mesa-datos">
      <span>Dif. <strong>${escapar(x.dificultad ?? "—")}</strong></span>
      ${umbralEsbirro(x) ? `<span>Esbirro <strong>(${umbralEsbirro(x)})</strong></span>` : `<span>Umbrales <strong>${escapar(x.umbralMayor ?? "—")} / ${escapar(x.umbralSevero ?? "—")}</strong></span>`}
    </div>
    <div class="adv-mesa-recurso vida">
      <span class="etq">Vida</span><span class="cuadros">${iconosAdv(x.vidaMax, x.vida, true)}</span>
      <span class="mono suave">${Math.max(0, x.vidaMax - x.vida)}/${x.vidaMax}</span>
      <button class="pequeno" data-esc="vida" data-id="${id}" data-delta="1" title="Marcar 1 de Vida">−</button>
      <button class="pequeno" data-esc="vida" data-id="${id}" data-delta="-1" title="Recuperar 1 de Vida">+</button>
    </div>
    ${x.estresMax ? `<div class="adv-mesa-recurso estres">
      <span class="etq">Estrés</span><span class="cuadros">${iconosAdv(x.estresMax, x.estres, false)}</span>
      <span class="mono suave">${x.estres}/${x.estresMax}</span>
      <button class="pequeno" data-esc="estres" data-id="${id}" data-delta="-1" title="Quitar 1 de Estrés">−</button>
      <button class="pequeno" data-esc="estres" data-id="${id}" data-delta="1" title="Marcar 1 de Estrés">+</button>
    </div>` : ""}
    <form class="adv-mesa-dano" data-dano="${id}">
      <input type="number" min="0" inputmode="numeric" placeholder="Daño recibido" aria-label="Daño recibido por ${escapar(nombre)}">
      <button class="pequeno" type="submit">Aplicar</button>
    </form>
    ${avisos[x.id] ? `<p class="adv-mesa-aviso">${escapar(avisos[x.id])}</p>` : ""}
    ${condiciones.length ? `<div class="adv-mesa-condiciones editables">
      ${condiciones.map((c) => `<button type="button" data-cond="${escapar(c)}" data-id="${id}" aria-pressed="true" title="Quitar">${escapar(c)} ×</button>`).join("")}
    </div>` : ""}
    <details class="adv-mesa-detalle" data-detalle="${id}:estados" ${desplegados.has(`${x.id}:estados`) ? "open" : ""}>
      <summary>Poner un estado</summary>
      <div class="adv-mesa-condiciones editables">
        ${CONDICIONES.filter((c) => !condiciones.includes(c)).map((c) => `<button type="button" data-cond="${escapar(c)}" data-id="${id}" aria-pressed="false">${escapar(c)}</button>`).join("")}
        <form data-otra="${id}" class="adv-mesa-otra"><input placeholder="Otro estado…" aria-label="Añadir otro estado"></form>
      </div>
    </details>
    <details class="adv-mesa-detalle" data-detalle="${id}:rasgos" ${desplegados.has(`${x.id}:rasgos`) ? "open" : ""}>
      <summary>Ataque y rasgos</summary>
      <p><strong>Ataque:</strong> ${[at.modificador, at.nombre, at.alcance, at.dano].filter(Boolean).map(escapar).join(" · ") || "—"}</p>
      ${x.experiencias ? `<p><strong>Experiencias:</strong> ${escapar(x.experiencias)}</p>` : ""}
      ${x.motivos ? `<p><strong>Motivos:</strong> ${escapar(x.motivos)}</p>` : ""}
      ${(x.rasgos || []).map((r) => `<div class="adv-rasgo"><div><strong>${escapar(r.nombre)}</strong> <span class="marca tipo-${escapar((r.tipo || "").toLowerCase())}">${escapar(r.tipo || "")}</span></div><div class="texto-mini">${formatearTexto(r.texto || "")}</div></div>`).join("")}
    </details>
    <div class="adv-mesa-pie">
      <button class="pequeno fantasma" data-esc="visible" data-id="${id}" title="${x.visible === false ? "Los jugadores no lo ven. Pulsa para mostrarlo." : "Pulsa para que los jugadores dejen de verlo."}">${x.visible === false ? "Mostrar" : "Ocultar"}</button>
      ${x.visible === false ? '<span class="suave" style="font-size:12px;align-self:center">Oculto a los jugadores</span>' : ""}
      <button class="pequeno fantasma" data-esc="sacar" data-id="${id}" title="Sacar de la mesa">Sacar</button>
    </div>`;
}

function pintar() {
  oyentes.forEach((f) => f());
  if (!$("escena-lista")) return; // en la Cabina no hay esta lista: solo avisa a los oyentes
  const todas = lista();
  const vivos = todas.filter((x) => !(x.vidaMax && x.vida >= x.vidaMax)).length;
  $("escena-titulo").textContent = todas.length ? `Adversarios en escena (${todas.length})` : "Adversarios en escena";
  $("escena-sub").textContent = todas.length
    ? `${vivos} en pie${todas.length - vivos ? ` · ${todas.length - vivos} derrotados` : ""}. Los jugadores solo ven el nombre, la barra de vida y los estados.`
    : "Ninguno. Pulsa «Adversarios» para meterlos desde la Biblioteca o desde tus combates.";
  $("escena-derrotados").classList.toggle("oculto", vivos === todas.length);
  $("escena-vaciar").classList.toggle("oculto", !todas.length);
  $("escena-vaciar").textContent = confirmarVaciar ? "Pulsa otra vez para vaciar" : "Vaciar escena";
  pintarRejillaCartas($("escena-lista"), todas.map((inst) => ({ clave: inst.id, inst, oculta: inst.visible === false })), {
    clase: "adv-mesa",
    html: htmlAdvDJ,
    medida: (e) => Number(e.inst.vida) || 0,
    estado: (e) => (e.inst.vidaMax && e.inst.vida >= e.inst.vidaMax ? "derrotado" : "activo")
  });
}

function cambiar(id, clave, delta) {
  const x = instancias[id];
  if (!x) return;
  const max = clave === "vida" ? x.vidaMax : x.estresMax;
  const nuevo = Math.max(0, Math.min(Number(max) || 0, (Number(x[clave]) || 0) + delta));
  if (nuevo !== x[clave]) guardar({ [id]: { [clave]: nuevo } });
}

// Los esbirros caen con cualquier daño; cada X puntos derrota a otro esbirro al alcance.
function umbralEsbirro(x) {
  if (!String(x.clase || "").startsWith("Esbirro")) return 0;
  const r = (x.rasgos || []).find((r) => /^Esbirro\s*\(\d+\)/.test(r.nombre || ""));
  return r ? Number(r.nombre.match(/\((\d+)\)/)[1]) : 0;
}

// Aplica daño a un adversario según sus umbrales (o la regla de esbirros).
// Devuelve { publico, dj }: lo que pueden saber los jugadores y el detalle para el DJ.
export function danarInstancia(id, valor) {
  const x = instancias[id];
  if (!x) return null;
  const dano = Number(valor);
  if (!(dano > 0)) return null;
  const nombre = nombreDeInstancia({ id, ...x });
  const esbirro = umbralEsbirro(x);
  if (esbirro) {
    const mas = Math.floor(dano / esbirro);
    avisos[id] = `Esbirro derrotado.${mas ? ` Con ${dano} de daño derrota también a ${mas} ${mas === 1 ? "esbirro más" : "esbirros más"} al alcance del ataque.` : ""}`;
    setTimeout(() => { delete avisos[id]; pintar(); }, 10000);
    guardar({ [id]: { vida: Number(x.vidaMax) || 1 } });
    return {
      publico: `${nombre} cae${mas ? ` · puedes derrotar a ${mas} ${mas === 1 ? "esbirro más" : "esbirros más"} a tu alcance` : ""}`,
      dj: avisos[id]
    };
  }
  const { marcas, nivel } = marcasPorDano(x, dano);
  const antes = Number(x.vida) || 0;
  const despues = Math.min(Number(x.vidaMax) || 0, antes + marcas);
  const derrotado = despues >= x.vidaMax;
  avisos[id] = `${dano} de daño → ${nivel}: marca ${marcas} de Vida${derrotado ? ". ¡Derrotado!" : ""}`;
  setTimeout(() => { delete avisos[id]; pintar(); }, 8000);
  guardar({ [id]: { vida: despues } });
  return { publico: `Daño ${nivel} a ${nombre}${derrotado ? " · ¡Derrotado!" : ""}`, dj: avisos[id] };
}

export function escenaCargada() { return cargada; }

export function datosInstancia(id) {
  return instancias[id] ? { id, ...instancias[id] } : null;
}

function aplicarDano(id, valor) { danarInstancia(id, valor); }

// Para la Cabina: marcar Vida por nivel (Menor 1, Mayor 2, Severo 3), sumar o quitar, estados, ocultar y sacar.
export function marcarNivel(id, marcas) {
  const x = instancias[id];
  if (!x) return null;
  if (umbralEsbirro(x)) return danarInstancia(id, 1); // cae con cualquier daño; para arrastrar a más, se escribe la cifra
  const despues = Math.min(Number(x.vidaMax) || 0, (Number(x.vida) || 0) + marcas);
  guardar({ [id]: { vida: despues } });
  return { derrotado: despues >= x.vidaMax };
}
export function cambiarInstancia(id, clave, delta) { cambiar(id, clave, delta); }
export function alternarCondicionInstancia(id, cond) { alternarCondicion(id, cond); }
export function alternarVisible(id) { if (instancias[id]) guardar({ [id]: { visible: instancias[id].visible === false } }); }
export function sacarInstancia(id) { guardar({}, [id]); }
export function sacarDerrotados() { guardar({}, lista().filter((x) => x.vidaMax && x.vida >= x.vidaMax).map((x) => x.id)); }
export function avisoInstancia(id) { return avisos[id] || ""; }
export function esbirro(x) { return umbralEsbirro(x); }

// Solo los datos (sin la lista del panel): para la Cabina.
let soloDatos = false;
export function iniciarDatosEscena() {
  if (soloDatos) return;
  soloDatos = true;
  onSnapshot(collection(db, "escenaDJ"), (s) => {
    instancias = {};
    s.forEach((d) => { instancias[d.id] = d.data(); });
    cargada = true;
    pintar();
  }, () => {});
}

function alternarCondicion(id, cond) {
  const x = instancias[id];
  if (!x || !cond) return;
  const actuales = x.condiciones || [];
  const nuevas = actuales.includes(cond) ? actuales.filter((c) => c !== cond) : [...actuales, cond];
  guardar({ [id]: { condiciones: nuevas } });
}

export function iniciarEscena() {
  const zona = $("escena");
  zona.addEventListener("toggle", (e) => {
    const d = e.target.dataset?.detalle;
    if (d) { if (e.target.open) desplegados.add(d); else desplegados.delete(d); }
  }, true);
  zona.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const id = b.dataset.id;
    if (b.dataset.esc === "vida" || b.dataset.esc === "estres") cambiar(id, b.dataset.esc, Number(b.dataset.delta));
    else if (b.dataset.esc === "visible") guardar({ [id]: { visible: instancias[id]?.visible === false } });
    else if (b.dataset.esc === "sacar") guardar({}, [id]);
    else if (b.dataset.cond) alternarCondicion(id, b.dataset.cond);
    else if (b.id === "escena-derrotados") guardar({}, lista().filter((x) => x.vidaMax && x.vida >= x.vidaMax).map((x) => x.id));
    else if (b.id === "escena-vaciar") {
      if (!confirmarVaciar) { confirmarVaciar = true; pintar(); setTimeout(() => { confirmarVaciar = false; pintar(); }, 4000); return; }
      confirmarVaciar = false;
      guardar({}, Object.keys(instancias));
    }
  });
  zona.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    const input = f.querySelector("input");
    const valor = input.value.trim();
    input.value = "";
    input.blur(); // antes de guardar, para que la carta se pueda repintar
    if (f.dataset.dano) aplicarDano(f.dataset.dano, valor);
    if (f.dataset.otra) alternarCondicion(f.dataset.otra, valor);
  });

  onSnapshot(collection(db, "escenaDJ"), (s) => {
    instancias = {};
    s.forEach((d) => { instancias[d.id] = d.data(); });
    cargada = true;
    pintar();
  }, () => {});
  pintar();
}

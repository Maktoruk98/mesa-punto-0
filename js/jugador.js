import { auth, db, DJ_UID, escapar, formatearTexto } from "./firebase.js";
import { htmlEntrada, RASGOS_PJ } from "./biblioteca.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, collection, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const CLAVES = ["agilidad", "fuerza", "destreza", "instinto", "presencia", "conocimiento"];
const saludo = document.getElementById("saludo");
const mensaje = document.getElementById("mensaje");
const contenedor = document.getElementById("ficha");

let bib = {};
let personaje = null;
let dejarDeEscucharFicha = null;

document.getElementById("salir").addEventListener("click", async () => {
  await signOut(auth);
  window.location.replace("index.html");
});

function avisar(texto) {
  mensaje.textContent = texto;
  mensaje.classList.remove("oculto");
  contenedor.classList.add("oculto");
}

function casillas(total, marcadas, color) {
  let html = "";
  for (let i = 0; i < (Number(total) || 0); i++) html += `<span class="${i < marcadas ? "llena" : ""}"></span>`;
  return `<div class="casillas" style="color:${color}">${html}</div>`;
}

function recurso(nombre, total, marcadas, color) {
  return `<div class="recurso"><div class="cabeza"><span style="color:${color}">${nombre}</span>
    <span class="mono suave">${marcadas} / ${total}</span></div>${casillas(total, marcadas, color)}</div>`;
}

function dato(etiqueta, valor) {
  return `<div class="dato"><div class="etiqueta">${escapar(etiqueta)}</div><div class="valor">${escapar(valor ?? "—")}</div></div>`;
}

function signo(n) {
  const v = Number(n) || 0;
  return v > 0 ? `+${v}` : String(v);
}

function pintar() {
  if (!personaje) return;
  const p = personaje;
  const v = p.valores || {};
  const r = p.recursos || {};
  const clase = bib[p.claseId];
  const subclase = bib[p.subclaseId];
  const comunidad = bib[p.comunidadId];
  const ascs = (p.ascendencias || []).filter(Boolean).map((id) => bib[id]?.nombre).filter(Boolean);
  const linea = [clase?.nombre, subclase?.nombre, ascs.join("-"), comunidad?.nombre, `Nivel ${p.nivel || 1}`]
    .filter(Boolean).map(escapar).join(" · ");

  // Rasgos que vienen de clase, subclase, ascendencia y comunidad.
  const propios = [];
  if (clase?.rasgoEsperanza?.nombre) propios.push({ ...clase.rasgoEsperanza, origen: `${clase.nombre} · rasgo de Esperanza (3 de Esperanza)` });
  for (const x of clase?.rasgos || []) propios.push({ ...x, origen: clase.nombre });
  for (const x of subclase?.rasgos || []) propios.push({ ...x, origen: subclase.nombre });
  for (const x of p.rasgosAscendencia || []) {
    const r2 = (bib[x.asc]?.rasgos || []).find((y) => y.nombre === x.nombre);
    if (r2) propios.push({ ...r2, origen: bib[x.asc].nombre });
  }
  for (const x of comunidad?.rasgos || []) propios.push({ ...x, origen: comunidad.nombre });

  const cartas = (p.cartas || []).map((id) => bib[id]).filter(Boolean);
  const inventario = String(p.inventario || "").split("\n").map((l) => l.trim()).filter(Boolean);

  contenedor.innerHTML = `
    <section class="panel ficha-cabecera">
      ${p.retrato ? `<img src="${escapar(p.retrato)}" alt="Retrato de ${escapar(p.nombre)}">` : ""}
      <div>
        <h1>${escapar(p.nombre)}</h1>
        <div class="suave">${linea}</div>
      </div>
    </section>

    <section class="panel" style="display:flex;flex-direction:column;gap:12px">
      <div class="recursos">
        ${recurso("Vida", v.vidaMax, r.vida || 0, "#FF9C90")}
        ${recurso("Estrés", v.estresMax, r.estres || 0, "#7DD3FC")}
        ${recurso("Esperanza", 6, r.esperanza ?? 2, "#F2B544")}
        ${recurso("Armadura", v.armaduraMax, r.armadura || 0, "#C3CBD5")}
      </div>
      <p class="suave" style="font-size:12px;margin:0">Vida, Estrés y Armadura muestran las casillas marcadas. Muy pronto podrás marcarlas tú desde aquí.</p>
      <div class="datos">
        ${dato("Evasión", v.evasion)}
        ${dato("Umbral Mayor", v.umbralMayor)}
        ${dato("Umbral Grave", v.umbralGrave)}
        ${dato("Competencia", p.competencia || 1)}
      </div>
      <div class="datos">${CLAVES.map((k, i) => dato(RASGOS_PJ[i], signo(p.rasgos?.[k]))).join("")}</div>
    </section>

    <div class="columnas">
      <section class="panel ancha" style="display:flex;flex-direction:column;gap:10px">
        <h2 style="margin:0;font-size:18px">Cartas</h2>
        ${cartas.length ? cartas.map((c) => `<details class="carta"><summary>${escapar(c.nombre)}</summary><div class="vista-carta">${htmlEntrada(c)}</div></details>`).join("") : '<p class="suave" style="margin:0">Sin cartas.</p>'}
        <h2 style="margin:8px 0 0;font-size:18px">Rasgos</h2>
        ${propios.length ? propios.map((x) => `<details class="carta"><summary>${escapar(x.nombre)} <span class="suave" style="font-weight:400;font-size:12px">· ${escapar(x.origen)}</span></summary><div class="vista-carta">${formatearTexto(x.texto)}</div></details>`).join("") : '<p class="suave" style="margin:0">Sin rasgos.</p>'}
      </section>

      <section class="panel estrecha" style="display:flex;flex-direction:column;gap:10px">
        <h2 style="margin:0;font-size:18px">Experiencias</h2>
        ${(p.experiencias || []).map((x) => `<div class="dato" style="display:flex;justify-content:space-between"><span>${escapar(x.nombre)}</span><span class="mono">${signo(x.bonus)}</span></div>`).join("") || '<p class="suave" style="margin:0">Sin experiencias.</p>'}
        <h2 style="margin:8px 0 0;font-size:18px">Armas</h2>
        ${(p.armas || []).map((a) => `<div class="dato"><div style="font-weight:600">${escapar(a.nombre)}</div><div class="suave" style="font-size:13px">${[a.rasgo, a.alcance, a.dano, a.carga].filter(Boolean).map(escapar).join(" · ")}</div>${a.especial ? `<div style="font-size:13px;margin-top:4px">${escapar(a.especial)}</div>` : ""}</div>`).join("") || '<p class="suave" style="margin:0">Sin armas.</p>'}
        <h2 style="margin:8px 0 0;font-size:18px">Armadura</h2>
        ${p.armadura?.nombre ? `<div class="dato"><div style="font-weight:600">${escapar(p.armadura.nombre)}</div>${p.armadura.especial ? `<div style="font-size:13px">${escapar(p.armadura.especial)}</div>` : ""}</div>` : '<p class="suave" style="margin:0">Sin armadura.</p>'}
        <h2 style="margin:8px 0 0;font-size:18px">Inventario</h2>
        ${inventario.length ? `<ul style="margin:0;padding-left:20px">${inventario.map((i) => `<li>${escapar(i)}</li>`).join("")}</ul>` : '<p class="suave" style="margin:0">Vacío.</p>'}
        <p style="margin:0"><span class="suave">Oro:</span> ${escapar(p.oro || "—")}</p>
      </section>
    </div>

    ${p.trasfondo ? `<section class="panel"><h2 style="margin:0 0 8px;font-size:18px">Trasfondo</h2><div class="vista-carta" style="background:none;padding:0">${formatearTexto(p.trasfondo)}</div></section>` : ""}`;
  mensaje.classList.add("oculto");
  contenedor.classList.remove("oculto");
}

onAuthStateChanged(auth, (usuario) => {
  if (!usuario) return window.location.replace("index.html");
  if (usuario.uid === DJ_UID) return window.location.replace("dj.html");

  onSnapshot(collection(db, "biblioteca"), (s) => {
    bib = {};
    s.forEach((d) => { bib[d.id] = d.data(); });
    pintar();
  }, () => { /* sin biblioteca la ficha se pinta igual, sin textos de cartas */ });

  onSnapshot(doc(db, "usuarios", usuario.uid), (d) => {
    if (!d.exists()) return avisar("Tu usuario todavía no está preparado. Avisa a tu DJ.");
    const datos = d.data();
    saludo.textContent = `Hola, ${datos.usuario}`;
    if (dejarDeEscucharFicha) { dejarDeEscucharFicha(); dejarDeEscucharFicha = null; }
    if (!datos.personajeActivo) {
      personaje = null;
      return avisar("Tu DJ todavía no te ha asignado personaje. Aparecerá aquí en cuanto lo haga.");
    }
    dejarDeEscucharFicha = onSnapshot(doc(db, "personajes", datos.personajeActivo), (f) => {
      if (!f.exists()) { personaje = null; return avisar("No se encuentra tu ficha. Avisa a tu DJ."); }
      personaje = f.data();
      pintar();
    }, () => avisar("No se ha podido cargar tu ficha. Avisa a tu DJ."));
  }, () => avisar("No se ha podido cargar tu información. Recarga la página."));
});

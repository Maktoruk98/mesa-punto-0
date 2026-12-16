import { auth, db, DJ_UID, escapar, formatearTexto } from "./firebase.js";
import { valoresDe } from "./equipo.js";
import { htmlEntrada, RASGOS_PJ } from "./biblioteca.js";
import {
  CLAVES_RASGOS, RECURSOS, valorRecurso, textoRecurso, registrar, htmlCambios, ESTADOS,
  formatearFecha, ordenarPorFecha, rasgosHeredados
} from "./comun.js";
import { crearEjemplo } from "./ejemplo-desplazamiento.js";
import { crearEjemplo3D } from "./ejemplo-desplazamiento-3d.js";
import { esCartaTarot, montarTarot, nombreArcano, htmlGuiaTarot } from "./tarot.js";
import { iniciarEditores } from "./editor.js";
import { vigilarVersion } from "./version.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc, collection, onSnapshot, updateDoc, addDoc, query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

iniciarEditores();

const $ = (id) => document.getElementById(id);
const ALCANCES = ["Cuerpo a cuerpo", "Muy cercana", "Cercana", "Lejana", "Muy lejana"];
const CAMPOS_SOLICITUD = ["nivel", "rasgos", "experiencias", "armas", "armadura", "cartas"];

let uid = null;
let usuario = null;
let bib = {};
let personajeId = null;
let personaje = null;
let solicitudes = {};
let historial = [];
let pestana = "ficha";
let cosasSinGuardar = false;
let solicitudAbierta = null; // { id|null, borrador }
let dejarDeEscucharFicha = null;
let ultimoCuerpo = "";

function esDesplazamiento(nombre) {
  return String(nombre).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase() === "desplazamiento";
}

$("salir").addEventListener("click", async () => {
  await signOut(auth);
  window.location.replace("index.html");
});

function avisar(texto) {
  $("mensaje").textContent = texto;
  $("mensaje").classList.remove("oculto");
  $("zona").classList.add("oculto");
}

function signo(n) {
  const v = Number(n) || 0;
  return v > 0 ? `+${v}` : String(v);
}

function dato(etiqueta, valor) {
  return `<div class="dato"><div class="etiqueta">${escapar(etiqueta)}</div><div class="valor">${escapar(valor ?? "—")}</div></div>`;
}

function opcionesHtml(lista, actual) {
  return '<option value="">—</option>' + lista.map((v) =>
    `<option value="${escapar(v)}" ${v === actual ? "selected" : ""}>${escapar(v)}</option>`).join("");
}

/* ---------- Ficha ---------- */

function pintarFicha() {
  const p = personaje;
  const v = valoresDe(p);
  const clase = bib[p.claseId];
  const subclase = bib[p.subclaseId];
  const comunidad = bib[p.comunidadId];
  const ascs = (p.ascendencias || []).filter(Boolean).map((id) => bib[id]?.nombre).filter(Boolean);
  const linea = [clase?.nombre, subclase?.nombre, ascs.join("-"), comunidad?.nombre, `Nivel ${p.nivel || 1}`]
    .filter(Boolean).map(escapar).join(" · ");

  const propios = rasgosHeredados(p, bib).map((x) => ({
    ...x,
    origen: !x.sustituido ? x.origen
      : x.nombre === x.nombreOriginal ? `${x.origen} · versión de Punto 0`
      : `${x.origen} · versión de Punto 0 (sustituye a ${x.nombreOriginal})`
  }));
  const cartas = (p.cartas || []).map((id) => bib[id]).filter(Boolean);

  $("f-cabecera").innerHTML = `
    ${p.retrato ? `<img src="${escapar(p.retrato)}" alt="Retrato de ${escapar(p.nombre)}">` : ""}
    <div><h1>${escapar(p.nombre)}</h1><div class="suave">${linea}</div></div>`;

  $("f-recursos").innerHTML = `
    <div class="recursos">
      ${Object.entries(RECURSOS).map(([clave, r]) => {
        const valor = valorRecurso(p, clave);
        const max = Number(r.max(p)) || 0;
        let botones = "";
        for (let i = 0; i < max; i++) {
          botones += `<button type="button" class="${i < valor ? "llena" : ""}" data-recurso="${clave}" data-i="${i}" aria-label="${r.nombre}: casilla ${i + 1}"></button>`;
        }
        return `<div class="recurso"><div class="cabeza"><span style="color:${r.color}">${r.nombre}</span>
          <span class="mono suave">${valor} / ${max}</span></div>
          <div class="casillas" style="color:${r.color}">${botones}</div></div>`;
      }).join("")}
    </div>
    <p class="suave" style="font-size:12px;margin:0">Toca una casilla para marcarla o desmarcarla. Vida, Estrés y Armadura cuentan las casillas marcadas.</p>
    <div class="datos">
      ${dato("Evasión", v.evasion)}${dato("Umbral Mayor", v.umbralMayor)}${dato("Umbral Severo", v.umbralGrave)}${dato("Competencia", p.competencia || 1)}
    </div>
    <div class="datos">${CLAVES_RASGOS.map((k, i) => dato(RASGOS_PJ[i], signo(p.rasgos?.[k]))).join("")}</div>`;

  const cuerpo = `
    <h2 style="margin:0;font-size:18px">Cartas</h2>
    ${cartas.length ? cartas.map((c) => `<details class="carta"><summary>${escapar(c.nombre)}</summary><div class="vista-carta">${htmlEntrada(c)}${esCartaTarot(c.nombre) ? htmlGuiaTarot() + '<button type="button" class="pequeno" data-tarot-abrir>Echar las cartas</button><div class="oculto" data-tarot-zona></div>' : ""}</div></details>`).join("") : '<p class="suave" style="margin:0">Sin cartas.</p>'}
    <h2 style="margin:8px 0 0;font-size:18px">Rasgos</h2>
    ${propios.length ? propios.map((x) => `<details class="carta"><summary>${escapar(x.nombre)} <span class="suave" style="font-weight:400;font-size:12px">· ${escapar(x.origen)}</span></summary><div class="vista-carta">${formatearTexto(x.texto)}${esDesplazamiento(x.nombre) ? '<button type="button" class="pequeno" data-ejemplo>Ver ejemplo visual</button><div class="oculto" data-ejemplo-zona></div>' : ""}</div></details>`).join("") : '<p class="suave" style="margin:0">Sin rasgos.</p>'}
    ${p.trasfondo ? `<h2 style="margin:8px 0 0;font-size:18px">Trasfondo</h2><div class="vista-carta" style="background:none;padding:0">${formatearTexto(p.trasfondo)}</div>` : ""}`;
  // Solo se repinta si cambia, para no cerrar desplegables ni cortar el ejemplo animado.
  if (cuerpo !== ultimoCuerpo) {
    $("f-cuerpo").innerHTML = cuerpo;
    ultimoCuerpo = cuerpo;
  }

  $("f-equipo").innerHTML = `
    <h2 style="margin:0;font-size:18px">Experiencias</h2>
    ${(p.experiencias || []).map((x) => `<div class="dato" style="display:flex;justify-content:space-between"><span>${escapar(x.nombre)}</span><span class="mono">${signo(x.bonus)}</span></div>`).join("") || '<p class="suave" style="margin:0">Sin experiencias.</p>'}
    <h2 style="margin:8px 0 0;font-size:18px">Armas</h2>
    ${(p.armas || []).map((a) => `<div class="dato"><div style="font-weight:600">${escapar(a.nombre)}</div><div class="suave" style="font-size:13px">${[a.rasgo, a.alcance, a.dano, a.carga].filter(Boolean).map(escapar).join(" · ")}</div>${a.especial ? `<div class="texto-mini">${formatearTexto(a.especial)}</div>` : ""}</div>`).join("") || '<p class="suave" style="margin:0">Sin armas.</p>'}
    <h2 style="margin:8px 0 0;font-size:18px">Armadura</h2>
    ${p.armadura?.nombre ? `<div class="dato"><div style="font-weight:600">${escapar(p.armadura.nombre)}</div>${p.armadura.especial ? `<div class="texto-mini">${formatearTexto(p.armadura.especial)}</div>` : ""}</div>` : '<p class="suave" style="margin:0">Sin armadura.</p>'}
    <button type="button" class="pequeno" data-ir="solicitudes" style="margin-top:4px">Pedir un cambio (nivel, cartas, rasgos, equipo)</button>`;

  // Oro, inventario y notas: no se repintan si el jugador está escribiendo.
  if (!cosasSinGuardar) {
    $("c-oro").value = p.oro || "";
    $("c-inventario").value = p.inventario || "";
    $("c-notas").value = p.notas || "";
  }
}

async function tocarCasilla(clave, i) {
  const antes = valorRecurso(personaje, clave);
  const despues = antes === i + 1 ? i : i + 1;
  try {
    await updateDoc(doc(db, "personajes", personajeId), { [`recursos.${clave}`]: despues, actualizado: serverTimestamp() });
    registrar({ personajeId, personajeNombre: personaje.nombre, jugadorUid: uid, autor: usuario, texto: textoRecurso(clave, antes, despues) });
  } catch (e) {
    $("c-estado").textContent = "No se ha podido guardar el cambio. Avisa a tu DJ.";
  }
}

async function guardarCosas() {
  const estado = $("c-estado");
  estado.textContent = "";
  try {
    await updateDoc(doc(db, "personajes", personajeId), {
      oro: $("c-oro").value.trim(),
      inventario: $("c-inventario").value,
      notas: $("c-notas").value,
      actualizado: serverTimestamp()
    });
    cosasSinGuardar = false;
    estado.className = "aviso";
    estado.textContent = "Guardado.";
    registrar({ personajeId, personajeNombre: personaje.nombre, jugadorUid: uid, autor: usuario, texto: "Actualiza su oro, inventario o notas" });
  } catch (e) {
    estado.className = "error";
    estado.textContent = "No se ha podido guardar. Avisa a tu DJ.";
  }
}

/* ---------- Solicitudes ---------- */

function pintarSolicitudes() {
  const lista = ordenarPorFecha(Object.entries(solicitudes).map(([id, s]) => ({ id, ...s })), "creada");
  const hayPendiente = lista.some((s) => s.estado === "pendiente");
  $("s-nueva").classList.toggle("oculto", !!solicitudAbierta);
  $("s-lista").innerHTML = lista.length ? lista.map((s) => {
    const est = ESTADOS[s.estado] || ESTADOS.pendiente;
    return `<article class="panel" style="display:flex;flex-direction:column;gap:8px">
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <span style="font-size:12px;font-weight:600;color:${est.color}">${est.texto}</span>
        <span class="suave" style="font-size:12px">${escapar(formatearFecha(s.actualizada || s.creada))}</span>
      </div>
      ${s.nota ? `<p style="margin:0">«${escapar(s.nota)}»</p>` : ""}
      ${htmlCambios(s.cambios, s.estado === "aprobada" && s.antes ? s.antes : personaje, bib)}
      ${s.comentario ? `<p style="margin:0;font-size:13px"><span class="suave">Tu DJ dice:</span> ${escapar(s.comentario)}</p>` : ""}
      ${s.estado === "pendiente" ? `<div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="pequeno" data-editar="${escapar(s.id)}">Modificar</button>
        <button class="pequeno fantasma" data-cancelar="${escapar(s.id)}">Cancelar solicitud</button></div>` : ""}
    </article>`;
  }).join("") : '<p class="suave" style="margin:0">Todavía no has pedido ningún cambio.</p>';
  $("s-aviso-pendiente").classList.toggle("oculto", !hayPendiente);
}

function abrirSolicitud(id) {
  const base = structuredClone({
    nivel: personaje.nivel || 1,
    rasgos: personaje.rasgos || {},
    experiencias: personaje.experiencias || [],
    armas: personaje.armas || [],
    armadura: personaje.armadura || { nombre: "", umbralMayor: 0, umbralGrave: 0, puntuacion: 0, especial: "" },
    cartas: personaje.cartas || []
  });
  const existente = id ? solicitudes[id] : null;
  solicitudAbierta = { id, borrador: { ...base, ...structuredClone(existente?.cambios || {}) }, nota: existente?.nota || "" };
  pintarFormularioSolicitud();
  pintarSolicitudes();
}

function pintarFormularioSolicitud() {
  const f = $("s-form");
  if (!solicitudAbierta) { f.classList.add("oculto"); f.innerHTML = ""; return; }
  const b = solicitudAbierta.borrador;
  const clase = bib[personaje.claseId];
  const dominios = clase?.dominios || [];
  const nivel = Number(b.nivel) || 1;
  const cartas = Object.entries(bib).filter(([id, e]) =>
    (e.tipo === "dominio" && dominios.includes(e.dominio) && (e.nivel || 1) <= nivel)
    || (e.tipo === "personal" && (!e.exclusivaDe || e.exclusivaDe === personaje.nombre))
    || b.cartas.includes(id))
    .sort(([, a], [, x]) => (a.dominio || "").localeCompare(x.dominio || "") || (a.nivel || 0) - (x.nivel || 0) || (a.nombre || "").localeCompare(x.nombre || ""));
  f.classList.remove("oculto");
  f.innerHTML = `
    <h2 style="margin:0;font-size:18px">${solicitudAbierta.id ? "Modificar solicitud" : "Nueva solicitud"}</h2>
    <p class="suave" style="margin:0;font-size:13px">Cambia lo que quieras pedir. Tu DJ verá solo lo que cambies y decidirá si lo aprueba.</p>
    <fieldset><legend>Nivel y rasgos</legend>
      <div class="rejilla-6">
        <label>Nivel<input data-s="nivel" type="number" min="1" max="10" value="${escapar(b.nivel)}"></label>
        ${CLAVES_RASGOS.map((k, i) => `<label>${RASGOS_PJ[i]}<input data-s="rasgos.${k}" type="number" min="-3" max="6" value="${escapar(b.rasgos?.[k] ?? 0)}"></label>`).join("")}
      </div>
    </fieldset>
    <fieldset><legend>Experiencias</legend>
      ${b.experiencias.map((x, i) => `<div class="fila-lista">
        <label style="flex:3 1 200px">Experiencia<input data-l="experiencias" data-i="${i}" data-p="nombre" value="${escapar(x.nombre)}" autocomplete="off"></label>
        <label style="flex:1 1 80px">Bonificador<input data-l="experiencias" data-i="${i}" data-p="bonus" type="number" value="${escapar(x.bonus)}"></label>
        <button type="button" class="pequeno fantasma" data-quitar="experiencias" data-i="${i}">Quitar</button></div>`).join("")}
      <button type="button" class="pequeno" data-anadir="experiencias">Añadir experiencia</button>
    </fieldset>
    <fieldset><legend>Armas</legend>
      ${b.armas.map((a, i) => `<div class="rasgo-fila"><div class="rejilla-3">
        <label>Nombre<input data-l="armas" data-i="${i}" data-p="nombre" value="${escapar(a.nombre)}" autocomplete="off"></label>
        <label>Rasgo<select data-l="armas" data-i="${i}" data-p="rasgo">${opcionesHtml(RASGOS_PJ, a.rasgo)}</select></label>
        <label>Alcance<select data-l="armas" data-i="${i}" data-p="alcance">${opcionesHtml(ALCANCES, a.alcance)}</select></label>
        <label>Daño<input data-l="armas" data-i="${i}" data-p="dano" value="${escapar(a.dano)}" autocomplete="off"></label>
        <label>Carga<select data-l="armas" data-i="${i}" data-p="carga">${opcionesHtml(["Una mano", "Dos manos"], a.carga)}</select></label></div>
        <label>Rasgo especial<textarea data-l="armas" data-i="${i}" data-p="especial" rows="4" data-formato>${escapar(a.especial)}</textarea></label>
        <button type="button" class="pequeno fantasma" data-quitar="armas" data-i="${i}">Quitar arma</button></div>`).join("")}
      <button type="button" class="pequeno" data-anadir="armas">Añadir arma</button>
    </fieldset>
    <fieldset><legend>Armadura</legend>
      <div class="rejilla-3">
        <label>Nombre<input data-s="armadura.nombre" value="${escapar(b.armadura?.nombre)}" autocomplete="off"></label>
        <label>Umbral Mayor base<input data-s="armadura.umbralMayor" type="number" value="${escapar(b.armadura?.umbralMayor ?? 0)}"></label>
        <label>Umbral Severo base<input data-s="armadura.umbralGrave" type="number" value="${escapar(b.armadura?.umbralGrave ?? 0)}"></label>
        <label>Puntuación base<input data-s="armadura.puntuacion" type="number" value="${escapar(b.armadura?.puntuacion ?? 0)}"></label>
      </div>
      <label>Rasgo especial<textarea data-s="armadura.especial" rows="3" data-formato>${escapar(b.armadura?.especial)}</textarea></label>
    </fieldset>
    <fieldset><legend>Cartas</legend>
      <p class="suave" style="font-size:12px;margin:0">Cartas de ${escapar(dominios.join(" y ") || "tu clase")} hasta nivel ${nivel}. Elegidas: ${b.cartas.length}.</p>
      <div class="lista-cartas">${cartas.map(([id, e]) => `
        <label class="casilla carta-opcion" title="${escapar(String(e.texto || "").replace(/[*_]/g, ""))}"><input type="checkbox" data-carta="${escapar(id)}" ${b.cartas.includes(id) ? "checked" : ""}>
        <span><strong>${escapar(e.nombre)}</strong><br><span class="suave" style="font-size:11px">${e.tipo === "personal" ? "Personal" : `${escapar(e.dominio)} · nivel ${escapar(e.nivel)} · ${escapar(e.categoria)}`}</span></span></label>`).join("")}</div>
    </fieldset>
    <label>Mensaje para tu DJ (opcional)<textarea data-nota rows="2" placeholder="Por qué pides este cambio">${escapar(solicitudAbierta.nota)}</textarea></label>
    <div>
      <p class="suave" style="font-size:12px;margin:0 0 6px">Resumen de lo que pides</p>
      <div id="s-resumen"></div>
    </div>
    <p id="s-error" class="error" role="alert"></p>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button type="submit" class="principal">${solicitudAbierta.id ? "Guardar cambios" : "Enviar solicitud"}</button>
      <button type="button" class="fantasma" data-cerrar>Cerrar sin enviar</button>
    </div>`;
  pintarResumen();
}

function cambiosDe(b) {
  const actual = {
    nivel: personaje.nivel || 1, rasgos: personaje.rasgos || {}, experiencias: personaje.experiencias || [],
    armas: personaje.armas || [], armadura: personaje.armadura || {}, cartas: personaje.cartas || []
  };
  const limpio = {
    ...b,
    experiencias: b.experiencias.filter((x) => String(x.nombre).trim()),
    armas: b.armas.filter((a) => String(a.nombre).trim())
  };
  const cambios = {};
  for (const campo of CAMPOS_SOLICITUD) {
    if (JSON.stringify(limpio[campo]) !== JSON.stringify(actual[campo])) cambios[campo] = limpio[campo];
  }
  return cambios;
}

function pintarResumen() {
  const zona = $("s-resumen");
  if (zona) zona.innerHTML = htmlCambios(cambiosDe(solicitudAbierta.borrador), personaje, bib);
}

function ponerRuta(obj, ruta, valor) {
  const partes = ruta.split(".");
  const ultima = partes.pop();
  const destino = partes.reduce((o, k) => (o[k] ??= {}), obj);
  destino[ultima] = valor;
}

function alEscribirSolicitud(e) {
  const el = e.target;
  const b = solicitudAbierta?.borrador;
  if (!b) return;
  const num = el.type === "number";
  if (el.dataset.s) ponerRuta(b, el.dataset.s, num ? Number(el.value) : el.value);
  else if (el.dataset.l) b[el.dataset.l][Number(el.dataset.i)][el.dataset.p] = num ? Number(el.value) : el.value;
  else if (el.hasAttribute("data-nota")) solicitudAbierta.nota = el.value;
  else if (el.dataset.carta && e.type === "change") {
    b.cartas = b.cartas.filter((c) => c !== el.dataset.carta);
    if (el.checked) b.cartas.push(el.dataset.carta);
  } else return;
  if (el.dataset.s === "nivel" && e.type === "change") return pintarFormularioSolicitud();
  pintarResumen();
}

function alPulsarSolicitud(e) {
  const boton = e.target.closest("button");
  if (!boton || !solicitudAbierta) return;
  const b = solicitudAbierta.borrador;
  if (boton.dataset.anadir === "experiencias") b.experiencias.push({ nombre: "", bonus: 2 });
  else if (boton.dataset.anadir === "armas") b.armas.push({ nombre: "", rasgo: "", alcance: "", dano: "", carga: "", especial: "" });
  else if (boton.dataset.quitar) b[boton.dataset.quitar].splice(Number(boton.dataset.i), 1);
  else if (boton.hasAttribute("data-cerrar")) { solicitudAbierta = null; pintarFormularioSolicitud(); pintarSolicitudes(); return; }
  else return;
  pintarFormularioSolicitud();
}

async function enviarSolicitud(e) {
  e.preventDefault();
  const cambios = cambiosDe(solicitudAbierta.borrador);
  if (!Object.keys(cambios).length) { $("s-error").textContent = "No has cambiado nada todavía."; return; }
  const nota = solicitudAbierta.nota.trim();
  try {
    if (solicitudAbierta.id) {
      await updateDoc(doc(db, "solicitudes", solicitudAbierta.id), { cambios, nota, actualizada: serverTimestamp() });
      registrar({ personajeId, personajeNombre: personaje.nombre, jugadorUid: uid, autor: usuario, texto: "Modifica una solicitud de cambio" });
    } else {
      await addDoc(collection(db, "solicitudes"), {
        personajeId, personajeNombre: personaje.nombre, jugadorUid: uid, usuario,
        estado: "pendiente", cambios, nota, creada: serverTimestamp(), actualizada: serverTimestamp()
      });
      registrar({ personajeId, personajeNombre: personaje.nombre, jugadorUid: uid, autor: usuario, texto: "Envía una solicitud de cambio" });
    }
    solicitudAbierta = null;
    pintarFormularioSolicitud();
    pintarSolicitudes();
  } catch (err) {
    $("s-error").textContent = "No se ha podido enviar la solicitud. Avisa a tu DJ.";
  }
}

async function cancelarSolicitud(id) {
  if (!window.confirm("¿Cancelar esta solicitud?")) return;
  try {
    await updateDoc(doc(db, "solicitudes", id), { estado: "cancelada", actualizada: serverTimestamp() });
    registrar({ personajeId, personajeNombre: personaje.nombre, jugadorUid: uid, autor: usuario, texto: "Cancela una solicitud de cambio" });
  } catch (e) {
    window.alert("No se ha podido cancelar la solicitud.");
  }
}

/* ---------- Historial ---------- */

function pintarHistorial() {
  const lista = ordenarPorFecha([...historial], "cuando").filter((h) => h.personajeId === personajeId);
  $("h-lista").innerHTML = lista.length ? lista.map((h) => `
    <li class="fila-historial"><span class="mono suave">${escapar(formatearFecha(h.cuando))}</span>
    <span>${escapar(h.texto)}</span><span class="suave" style="margin-left:auto;font-size:12px">${escapar(h.autor)}</span></li>`).join("")
    : '<li class="suave">Todavía no hay cambios registrados.</li>';
}

/* ---------- Pestañas y arranque ---------- */

function mostrarPestana(nombre) {
  pestana = nombre;
  document.querySelectorAll("#j-pestanas button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.pestana === nombre)));
  ["ficha", "solicitudes", "historial"].forEach((n) => $(`p-${n}`).classList.toggle("oculto", n !== nombre));
}

function pintarTodo() {
  if (!personaje) return;
  $("mensaje").classList.add("oculto");
  $("zona").classList.remove("oculto");
  pintarFicha();
  pintarSolicitudes();
  pintarHistorial();
}

function prepararEventos() {
  $("j-pestanas").addEventListener("click", (e) => {
    const n = e.target.closest("button")?.dataset.pestana;
    if (n) mostrarPestana(n);
  });
  $("f-recursos").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-recurso]");
    if (b) tocarCasilla(b.dataset.recurso, Number(b.dataset.i));
  });
  $("f-cuerpo").addEventListener("click", (e) => {
    const tarot = e.target.closest("[data-tarot-abrir]");
    if (tarot) {
      const zona = tarot.nextElementSibling;
      const abrir = zona.classList.contains("oculto");
      if (abrir && !zona.dataset.creado) {
        zona.dataset.creado = "1";
        montarTarot(zona, { alEchar: ({ cartas }) => addDoc(collection(db, "tiradas"), {
          tipo: "anuncio", autorUid: uid, autor: personaje?.nombre || usuario || "",
          titulo: `se echa las cartas: ${cartas.map((c) => nombreArcano(c.suma)).join(" · ")}`,
          total: "", oculta: false, cuando: serverTimestamp()
        }) });
      }
      zona.classList.toggle("oculto", !abrir);
      tarot.textContent = abrir ? "Ocultar la tirada" : "Echar las cartas";
      return;
    }
    const boton = e.target.closest("[data-ejemplo]");
    if (!boton) return;
    const zona = boton.nextElementSibling;
    const abrir = zona.classList.contains("oculto");
    if (abrir && !zona.dataset.creado) {
      zona.dataset.creado = "1";
      zona.innerHTML = '<p class="suave" style="margin:8px 0 0;font-size:13px">Cargando el dado en 3D…</p>';
      // Si el 3D no puede cargarse (sin conexión al CDN o sin WebGL), se muestra el ejemplo plano.
      // Tantos d8 de daño como la Competencia; el bonificador sale del arma con d8 (los guanteletes).
      const arma = (personaje.armas || []).find((a) => /d8\s*\+\s*\d+/i.test(a.dano || ""));
      const bonus = arma ? Number(arma.dano.match(/d8\s*\+\s*(\d+)/i)[1]) : 0;
      crearEjemplo3D(zona, { dados: personaje.competencia || 1, bonus }).catch(() => crearEjemplo(zona));
    }
    zona.classList.toggle("oculto", !abrir);
    boton.textContent = abrir ? "Ocultar ejemplo visual" : "Ver ejemplo visual";
  });
  $("f-equipo").addEventListener("click", (e) => {
    if (e.target.closest("[data-ir]")) { mostrarPestana("solicitudes"); abrirSolicitud(null); }
  });
  ["c-oro", "c-inventario", "c-notas"].forEach((id) => $(id).addEventListener("input", () => {
    cosasSinGuardar = true;
    $("c-estado").textContent = "Tienes cambios sin guardar.";
    $("c-estado").className = "suave";
  }));
  $("c-guardar").addEventListener("click", guardarCosas);
  $("s-nueva").addEventListener("click", () => abrirSolicitud(null));
  $("s-lista").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.editar) abrirSolicitud(b.dataset.editar);
    if (b.dataset.cancelar) cancelarSolicitud(b.dataset.cancelar);
  });
  const f = $("s-form");
  f.addEventListener("input", alEscribirSolicitud);
  f.addEventListener("change", alEscribirSolicitud);
  f.addEventListener("click", alPulsarSolicitud);
  f.addEventListener("submit", enviarSolicitud);
}

prepararEventos();

onAuthStateChanged(auth, (u) => {
  if (!u) return window.location.replace("index.html");
  if (u.uid === DJ_UID) return window.location.replace("dj.html");
  uid = u.uid;

  onSnapshot(collection(db, "biblioteca"), (s) => {
    bib = {};
    s.forEach((d) => { bib[d.id] = d.data(); });
    pintarTodo();
  }, () => {});

  onSnapshot(query(collection(db, "solicitudes"), where("jugadorUid", "==", uid)), (s) => {
    solicitudes = {};
    s.forEach((d) => { solicitudes[d.id] = d.data(); });
    if (personaje) pintarSolicitudes();
  }, () => {});

  onSnapshot(query(collection(db, "historial"), where("jugadorUid", "==", uid)), (s) => {
    historial = [];
    s.forEach((d) => historial.push(d.data()));
    if (personaje) pintarHistorial();
  }, () => {});

  onSnapshot(doc(db, "usuarios", uid), (d) => {
    if (!d.exists()) return avisar("Tu usuario todavía no está preparado. Avisa a tu DJ.");
    const datos = d.data();
    usuario = datos.usuario;
    $("saludo").textContent = `Hola, ${datos.usuario}`;
    if (dejarDeEscucharFicha) { dejarDeEscucharFicha(); dejarDeEscucharFicha = null; }
    if (!datos.personajeActivo) {
      personaje = null;
      return avisar("Tu DJ todavía no te ha asignado personaje. Aparecerá aquí en cuanto lo haga.");
    }
    personajeId = datos.personajeActivo;
    dejarDeEscucharFicha = onSnapshot(doc(db, "personajes", personajeId), (f) => {
      if (!f.exists()) { personaje = null; return avisar("No se encuentra tu ficha. Avisa a tu DJ."); }
      personaje = f.data();
      pintarTodo();
    }, () => avisar("No se ha podido cargar tu ficha. Avisa a tu DJ."));
  }, () => avisar("No se ha podido cargar tu información. Recarga la página."));
});

vigilarVersion();

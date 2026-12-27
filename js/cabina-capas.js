// Lo que abren las herramientas de la cabina: enemigos, ficha del enemigo, guion, sonido, mensajes,
// pantallas, atajos y cerrar la mesa. Jugadores, Botín, Escena, Cuenta atrás y Mapa son las de La Mesa.
import { db, escapar, formatearTexto } from "./firebase.js";
import { registrarCapa, cabeza, refrescarCapa, raizCapa, abrirCapa, cerrarCapa, errorEnCapa, alSoltarCapa } from "./mesa-capas.js";
import { instanciasEscena, introducirEnMesa, nombreDeInstancia, sacarInstancia, sacarDerrotados, alternarVisible, datosInstancia } from "./escena-dj.js";
import { montarBotonera } from "./ambiente-dj.js";
import { collection, doc, getDocs, setDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const nuevoId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const sinTildes = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const derrotado = (x) => !!x.vidaMax && Number(x.vida) >= Number(x.vidaMax);

/* ---------- enemigos: los que hay, los encuentros preparados y la biblioteca ---------- */

let biblioteca = null, encuentros = [], filtro = "", dicho = "";

function htmlBiblioteca() {
  if (!biblioteca) return '<p class="mj-suave">Cargando tu biblioteca…</p>';
  const f = sinTildes(filtro);
  const l = biblioteca.filter((a) => sinTildes(a.nombre).includes(f)).slice(0, 30);
  return l.map((a) => `<div class="mj-fila-hab quieta"><span><strong>${escapar(a.nombre)}</strong><small>${escapar([a.clase, `rango ${a.tier ?? 1}`].filter(Boolean).join(", "))}</small></span>
    <input type="number" min="1" max="12" value="1" aria-label="Cuántos ${escapar(a.nombre)}" data-cantidad="${escapar(a.id)}"><button type="button" class="mj-boton-fino" data-accion="meter" data-id="${escapar(a.id)}">Meter</button></div>`).join("") || '<p class="mj-vacio">No hay ninguno con ese nombre.</p>';
}
function htmlEnEscena() {
  const lista = instanciasEscena();
  return `${lista.length ? lista.map((x) => `<div class="mj-fila-hab quieta"><span><strong>${escapar(nombreDeInstancia(x))}</strong><small>${derrotado(x) ? "Derrotado" : `${Math.max(0, (Number(x.vidaMax) || 0) - (Number(x.vida) || 0))} de ${x.vidaMax || 0} de Vida`}${x.visible === false ? ", oculto a los jugadores" : ""}</small></span>
      <button type="button" class="mj-boton-fino" data-accion="ver-enemigo" data-id="${escapar(x.id)}">Ficha</button>
      <button type="button" class="mj-boton-fino" data-accion="ocultar" data-id="${escapar(x.id)}">${x.visible === false ? "Mostrar" : "Ocultar"}</button>
      <button type="button" class="mj-boton-fino" data-accion="sacar-enemigo" data-id="${escapar(x.id)}">Sacar</button></div>`).join("") : '<p class="mj-suave">No hay nadie en escena.</p>'}
    ${lista.some(derrotado) ? '<div class="mj-fila-botones"><button type="button" class="mj-boton-fino" data-accion="quitar-derrotados">Quitar a los derrotados</button></div>' : ""}`;
}

registrarCapa("enemigosDJ", {
  pintar: () => `${cabeza("Enemigos")}
    <div class="mj-usar">
      <section><h2>En escena</h2><div id="cb-en-escena">${htmlEnEscena()}</div>
        ${encuentros.length ? `<h2 class="cb-segundo">Encuentros preparados</h2>${encuentros.map((e) => `<div class="mj-fila-hab quieta"><span><strong>${escapar(e.nombre)}</strong><small>${escapar((e.adversarios || []).map((a) => a.datos?.nombre).filter(Boolean).join(", "))}</small></span><button type="button" class="mj-boton-fino" data-accion="meter-encuentro" data-id="${escapar(e.id)}">Meter a todos</button></div>`).join("")}` : ""}
        <p class="cb-dicho" role="status">${escapar(dicho)}</p><p class="mj-error-mini" data-error role="alert"></p></section>
      <section><h2>Tu biblioteca</h2><input id="cb-buscar" class="cb-buscar" placeholder="Buscar por nombre" aria-label="Buscar en tu biblioteca" autocomplete="off" value="${escapar(filtro)}"><div id="cb-biblioteca">${htmlBiblioteca()}</div></section>
    </div>`,
  // Al cambiar la escena solo se repinta la lista: lo que estés buscando no se pierde.
  refrescar: (ctx, raiz) => {
    const z = raiz.querySelector("#cb-en-escena"); const h = htmlEnEscena();
    if (z && z._html !== h) { z.innerHTML = h; z._html = h; }
  },
  alAbrir: async () => {
    const buscar = () => {
      const i = raizCapa().querySelector("#cb-buscar");
      i?.addEventListener("input", () => { filtro = i.value; raizCapa().querySelector("#cb-biblioteca").innerHTML = htmlBiblioteca(); });
    };
    dicho = "";
    buscar();
    if (biblioteca) return;
    const leer = async (n) => (await getDocs(collection(db, n)).catch(() => ({ docs: [] }))).docs.map((d) => ({ id: d.id, ...d.data() }));
    const [a, e] = await Promise.all([leer("adversarios"), leer("eventos")]);
    biblioteca = a.filter((x) => x.vida != null).sort((x, y) => String(x.nombre).localeCompare(String(y.nombre), "es"));
    encuentros = e.filter((x) => (x.adversarios || []).length).sort((x, y) => (x.orden || 0) - (y.orden || 0));
    if (raizCapa().dataset.tipo === "enemigosDJ" && raizCapa().querySelector("#cb-biblioteca")) abrirCapa("enemigosDJ");
  },
  acciones: {
    meter: async (b) => {
      const a = biblioteca.find((x) => x.id === b.dataset.id);
      const n = Math.max(1, Math.min(12, Number(raizCapa().querySelector(`[data-cantidad="${CSS.escape(b.dataset.id)}"]`)?.value) || 1));
      b.disabled = true;
      const nombres = await introducirEnMesa(a.id, a, n);
      b.disabled = false;
      decir(`Han entrado: ${nombres.join(", ")}.`);
    },
    "meter-encuentro": async (b) => {
      const e = encuentros.find((x) => x.id === b.dataset.id);
      b.disabled = true;
      const nombres = [];
      for (const a of e.adversarios) { nombres.push(...await introducirEnMesa(`ev:${e.id}:${a.uid}`, a.datos || {}, 1)); await new Promise((r) => setTimeout(r, 5)); }
      b.disabled = false;
      decir(`Han entrado: ${nombres.join(", ")}.`);
    },
    ocultar: (b) => alternarVisible(b.dataset.id),
    "sacar-enemigo": (b) => {
      if (b.dataset.seguro) return sacarInstancia(b.dataset.id);
      b.dataset.seguro = "1"; b.textContent = "¿Seguro?";
    },
    "quitar-derrotados": () => sacarDerrotados(),
    "ver-enemigo": (b) => verEnemigo(b.dataset.id)
  }
});
function decir(t) { dicho = t; const p = raizCapa().querySelector(".cb-dicho"); if (p) p.textContent = t; }

/* ---------- la ficha completa de un enemigo ---------- */

let visto = null;
export function verEnemigo(id) { visto = id; abrirCapa("enemigoDJ"); }
registrarCapa("enemigoDJ", {
  pintar: () => {
    const x = datosInstancia(visto);
    if (!x) return `${cabeza("Enemigo")}<p class="mj-vacio">Ya no está en escena.</p>`;
    const at = x.ataque || {};
    return `${cabeza(nombreDeInstancia(x), [x.clase, `Rango ${x.tier ?? 1}`].filter(Boolean).join(", "))}
      <div class="mj-ficha-hoja cb-enemigo">
        <dl class="mj-linea-datos"><div><dt>Dificultad</dt><dd>${escapar(x.dificultad ?? "—")}</dd></div><div><dt>Umbral mayor</dt><dd>${escapar(x.umbralMayor ?? "—")}</dd></div><div><dt>Umbral severo</dt><dd>${escapar(x.umbralSevero ?? "—")}</dd></div><div><dt>Vida</dt><dd>${x.vidaMax || 0}</dd></div><div><dt>Estrés</dt><dd>${x.estresMax || 0}</dd></div></dl>
        ${at.nombre || at.dano ? `<h3>Ataque</h3><p>${escapar([at.modificador, at.nombre, at.alcance, at.dano].filter(Boolean).join(" · "))}</p>` : ""}
        ${x.experiencias ? `<h3>Experiencias</h3><p>${escapar(x.experiencias)}</p>` : ""}${x.motivos ? `<h3>Motivos y tácticas</h3><p>${escapar(x.motivos)}</p>` : ""}
        ${(x.rasgos || []).map((r) => `<h3>${escapar(r.nombre)}${r.tipo ? ` <small>${escapar(r.tipo)}</small>` : ""}</h3><div>${formatearTexto(r.texto || "")}</div>`).join("")}
      </div>`;
  }
});

/* ---------- guion de la escena ---------- */

let guion = [];
export const guionActual = () => guion;
export function ponerGuion(g) { guion = g; refrescarCapa(); }
let alCambiarGuion = () => {};
export function escucharGuion(f) { alCambiarGuion = f; }
async function guardarGuion() {
  alCambiarGuion();
  refrescarCapa();
  await setDoc(doc(db, "dj", "guion"), { pasos: guion }).catch(() => errorEnCapa("No se ha podido guardar el guion."));
}
export function siguientePaso() {
  const p = guion.find((x) => !x.hecho);
  if (p) { p.hecho = true; guardarGuion(); }
}
registrarCapa("guionDJ", {
  pintar: () => {
    const sig = guion.findIndex((p) => !p.hecho);
    return `${cabeza("Guion de la escena")}
      <div class="mj-usar una"><section>
        ${guion.length ? guion.map((p, i) => `<div class="mj-fila-hab quieta cb-paso ${p.hecho ? "hecho" : ""} ${i === sig ? "siguiente" : ""}"><button type="button" class="cb-marca" data-accion="marcar-paso" data-i="${i}" aria-pressed="${!!p.hecho}" aria-label="${p.hecho ? "Desmarcar" : "Marcar como hecho"}: ${escapar(p.texto)}"></button><span><strong>${escapar(p.texto)}</strong></span><button type="button" class="mj-boton-fino" data-accion="quitar-paso" data-i="${i}">Quitar</button></div>`).join("") : '<p class="mj-suave">Apunta lo que tiene que pasar en esta escena. El siguiente paso se ve sobre la mesa, y solo lo ves tú.</p>'}
        <form class="cb-nuevo" data-form="paso"><input name="texto" placeholder="Qué tiene que pasar…" aria-label="Nuevo paso" autocomplete="off"><button type="submit" class="mj-principal">Añadir</button></form>
        ${guion.length ? '<div class="mj-fila-botones"><button type="button" class="mj-boton-fino" data-accion="vaciar-guion">Empezar de cero</button></div>' : ""}
        <p class="mj-error-mini" data-error role="alert"></p></section></div>`;
  },
  acciones: {
    "marcar-paso": (b) => { const p = guion[Number(b.dataset.i)]; p.hecho = !p.hecho; guardarGuion(); },
    "quitar-paso": (b) => { guion.splice(Number(b.dataset.i), 1); guardarGuion(); },
    "vaciar-guion": (b) => { if (b.dataset.seguro) { guion = []; guardarGuion(); } else { b.dataset.seguro = "1"; b.textContent = "¿Seguro? Se borra entero"; } }
  }
});
document.addEventListener("submit", (ev) => {
  if (!ev.target.matches('[data-form="paso"]')) return;
  ev.preventDefault();
  const i = ev.target.elements.texto;
  const t = i.value.trim();
  if (!t) return;
  i.value = "";
  guion.push({ id: nuevoId("g"), texto: t, hecho: false });
  guardarGuion();
  raizCapa().querySelector('[name="texto"]')?.focus();
});

/* ---------- sonido, ambiente y pantalla ---------- */

registrarCapa("sonidoDJ", {
  pintar: () => `${cabeza("Sonido y ambiente")}<div class="amb cb-sonido" id="cb-sonido"></div>`,
  alAbrir: () => alSoltarCapa(montarBotonera(document.getElementById("cb-sonido")))
});

/* ---------- mensajes, pantallas, atajos y cerrar ---------- */

let mensajes = [];
export function ponerMensajes(m) { mensajes = m; refrescarCapa(); }
registrarCapa("mensajesDJ", {
  pintar: () => `${cabeza("Mensajes sin leer")}<div class="mj-usar una"><section>${mensajes.length ? mensajes.map((m) => `<div class="mj-fila-hab quieta"><span><small>${escapar(m.autor || "Jugador")}</small><strong>${escapar(m.texto)}</strong></span></div>`).join("") : '<p class="mj-suave">No tienes mensajes sin leer.</p>'}
    <div class="mj-fila-botones"><a class="mj-boton-fino" href="dj.html#chats" target="punto0-dj">Responder en Chats</a></div></section></div>`
});

registrarCapa("pantallasDJ", {
  pintar: () => `${cabeza("Pantallas")}<div class="mj-usar una"><section>
    <p class="mj-suave">Si el navegador pide permiso para colocar ventanas en otras pantallas, dale a Permitir.</p>
    <button type="button" class="mj-fila-hab" data-accion="abrir-mesa"><span><strong>La Mesa en otra pantalla</strong><small>Lo que ven los jugadores, sin nada secreto: para el proyector o para grabar.</small></span></button>
    <button type="button" class="mj-fila-hab" data-accion="abrir-bloque" data-bloque="enemigos"><span><strong>Los enemigos en otra ventana</strong><small>Todos a la vez y en grande. Solo para ti.</small></span></button>
    <button type="button" class="mj-fila-hab" data-accion="abrir-bloque" data-bloque="jugadores"><span><strong>Los jugadores en otra ventana</strong><small>Los recursos de todos, en grande.</small></span></button>
    <p class="mj-error-mini" data-error role="alert"></p></section></div>`,
  acciones: {
    "abrir-mesa": () => abrirEnPantalla("mesa.html", "punto0-mesa", 1),
    "abrir-bloque": (b) => abrirEnPantalla(`cabina-bloque.html?solo=${b.dataset.bloque}`, `cabina-${b.dataset.bloque}`, 2)
  }
});
// Abre una ventana, en otra pantalla si el navegador deja saber dónde están.
async function abrirEnPantalla(url, nombre, numero) {
  let medidas = "width=1280,height=800";
  try {
    if ("getScreenDetails" in window) {
      const det = await window.getScreenDetails();
      const otras = det.screens.filter((s) => s !== det.currentScreen);
      const p = otras[numero - 1] || otras[0];
      if (p) medidas = `left=${p.availLeft},top=${p.availTop},width=${p.availWidth},height=${p.availHeight}`;
    }
  } catch { /* sin permiso: se abre normal y se arrastra */ }
  if (!window.open(url, nombre, medidas)) errorEnCapa("El navegador ha bloqueado la ventana. Permite las ventanas emergentes para esta página.");
}

export const ATAJOS = [["Q", "Gastar 1 de Miedo"], ["W", "Ganar 1 de Miedo"], ["A", "Bajar la cuenta atrás"], ["S", "Subir la cuenta atrás"], ["← →", "Elegir enemigo"],
  ["1 2 3", "Daño menor, mayor o severo al enemigo elegido"], ["D", "Escribir el daño"], ["T", "Tirar dados: el ataque del enemigo elegido"], ["F", "Ficha del enemigo elegido"], ["G", "Marcar el siguiente paso del guion"], ["Esc", "Cerrar lo que esté abierto"]];
registrarCapa("ayudaDJ", { pintar: () => `${cabeza("Atajos de teclado")}<dl class="mj-ficha-hoja cb-atajos">${ATAJOS.map(([k, t]) => `<div><dt><kbd>${k}</kbd></dt><dd>${t}</dd></div>`).join("")}</dl>` });

let cerrarLaMesa = () => {};
export function alCerrarMesa(f) { cerrarLaMesa = f; }
registrarCapa("cerrarDJ", {
  pintar: () => `${cabeza("Cerrar la mesa")}<div class="mj-resumen"><h2>¿Cerrar la mesa?</h2><p>Salen todos los jugadores. El Miedo, la escena y la cuenta atrás se quedan como están.</p><div class="mj-fila dos"><button type="button" class="mj-boton-fino si" data-accion="cerrar-mesa">Sí, cerrarla</button><button type="button" class="mj-boton-fino" data-cerrar>No</button></div></div>`,
  acciones: { "cerrar-mesa": () => { cerrarCapa(); cerrarLaMesa(); } }
});

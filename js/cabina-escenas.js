// Cabina › Escenas y Notas.
// Escenas: las que preparas en la Vista del DJ (Mis escenas › Escenas). Aquí se lanzan de verdad: cada cosa con
// su «Sacar», o todo lo marcado con «Lanzar todo». Del mundo y Recursos no se lanzan: se abren en ventanas
// para consultarlos (cada uno en su ventana, o todos juntos en una flotante que queda siempre encima).
// Debajo, el progreso de la campaña (dj/progreso), que solo ves tú y puedes ir marcando.
// Notas: apuntes rápidos mientras juegas. Se guardan en notasPartida y se consultan en Mis escenas.
import { buscarNpc } from "./npcs.js";
import { db, escapar, formatearTexto } from "./firebase.js";
import { registrarCapa, cabeza, refrescarCapa, errorEnCapa } from "./mesa-capas.js";
import { introducirEnMesa } from "./escena-dj.js";
import { formatearFecha } from "./comun.js";
import { unidadesDe } from "./botin.js";
import {
  collection, doc, getDoc, getDocs, onSnapshot, setDoc, addDoc, writeBatch, serverTimestamp, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const nuevoId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ORDEN = ["visual", "audio", "pjs", "obj", "guion"];
const CONSULTA = ["mundo", "rec"];
const ETQ = { fondo: "Fondo", video: "Vídeo", musica: "Música", efecto: "Efecto", paso: "Guion", enemigo: "Enemigo", npc: "NPC", botin: "Botín", articulo: "Artículo", nota: "Nota", enlace: "Enlace" };

let escenas = null, abierta = null, sacados = new Set(), ocupado = false, dicho = "";
let notasPartida = [];
let progreso = { partes: [] };
const ESTADOS = { pendiente: "Pendiente", "en-curso": "En curso", hecho: "Hecho", descartado: "Descartado" };
const SIGUIENTE = { pendiente: "en-curso", "en-curso": "hecho", hecho: "descartado", descartado: "pendiente" };
let escuchando = false;

function escuchar() {
  if (escuchando) return;
  escuchando = true;
  onSnapshot(collection(db, "escenasDJ"), (s) => {
    escenas = {}; s.forEach((d) => { escenas[d.id] = d.data(); });
    refrescarCapa();
  }, () => { escenas = {}; refrescarCapa(); });
  onSnapshot(doc(db, "dj", "progreso"), (s) => { progreso = (s.exists() && s.data()) || { partes: [] }; progreso.partes ||= []; refrescarCapa(); }, () => {});
  onSnapshot(query(collection(db, "notasPartida"), orderBy("en", "desc"), limit(8)), (s) => {
    notasPartida = s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
    refrescarCapa();
  }, () => {});
}

const lista = () => Object.entries(escenas || {}).sort(([, a], [, b]) => (a.orden || 0) - (b.orden || 0));
const cosasDe = (e, claves) => claves.flatMap((k) => (e.cajones?.[k] || []).map((x) => ({ ...x, cajon: k })));

/* ---------- lanzar cada cosa ---------- */

function tipoVideo(url) { return /youtube\.com\/watch|youtu\.be\/|youtube\.com\/embed/.test(String(url)) ? "youtube" : "video"; }

async function lanzar(x, e) {
  if (x.tipo === "fondo") {
    return setDoc(doc(db, "mesa", "estado"), { escena: { titulo: e.nombre || "", sub: "", imagen: x.url || "", texto: "" } }, { merge: true });
  }
  if (x.tipo === "video") return setDoc(doc(db, "mesa", "multimedia"), { id: nuevoId("m"), url: x.url, nombre: x.nombre, tipo: tipoVideo(x.url), en: serverTimestamp() });
  if (x.tipo === "musica") return setDoc(doc(db, "mesa", "musica"), { url: x.url, nombre: x.nombre, volumen: 60, en: serverTimestamp() });
  if (x.tipo === "efecto") return setDoc(doc(db, "mesa", "sonido"), { id: nuevoId("s"), nombre: x.nombre, url: x.url, en: serverTimestamp() });
  if (x.tipo === "paso") {
    const s = await getDoc(doc(db, "dj", "guion"));
    const pasos = (s.exists() && s.data().pasos) || [];
    return setDoc(doc(db, "dj", "guion"), { pasos: [...pasos, { id: nuevoId("g"), texto: x.nombre, hecho: false }] });
  }
  if (x.tipo === "enemigo") {
    const s = await getDoc(doc(db, "adversarios", x.advId));
    if (!s.exists()) throw new Error(`«${x.nombre}» ya no está en tu biblioteca.`);
    return introducirEnMesa(x.advId, s.data(), Math.max(1, Math.min(12, Number(x.cantidad) || 1)));
  }
  if (x.tipo === "npc") {
    const s = await getDocs(collection(db, "adversarios"));
    const n = buscarNpc(Object.fromEntries(s.docs.map((d) => [d.id, d.data()])), x.npcId) || { nombre: x.nombre };
    if (n.imagen) return setDoc(doc(db, "mesa", "multimedia"), { id: nuevoId("m"), url: n.imagen, nombre: n.nombre, tipo: "imagen", en: serverTimestamp() });
    return addDoc(collection(db, "mensajes"), { de: "dj", para: "todos", texto: `Entra en escena: ${n.nombre}${n.descripcion ? `. ${n.descripcion}` : ""}`, autor: "DJ", tipo: "mensaje", en: serverTimestamp(), leido: false });
  }
  if (x.tipo === "botin") {
    const s = await getDoc(doc(db, "botines", x.botinId));
    if (!s.exists()) throw new Error(`El botín «${x.nombre}» ya no existe.`);
    const b = s.data();
    if (!(b.objetos || []).length) throw new Error(`El botín «${x.nombre}» está vacío.`);
    const lote = writeBatch(db);
    (await getDocs(collection(db, "reclamos"))).forEach((r) => lote.delete(doc(db, "reclamos", r.id)));
    lote.set(doc(db, "mesa", "botin"), { abierto: true, origen: x.botinId, nombre: b.nombre || "Botín", nota: b.nota || "", objetos: b.objetos, unidades: unidadesDe(b.objetos), abiertoEn: serverTimestamp() });
    return lote.commit();
  }
  return null;
}

async function sacar(ids, e, id) {
  if (ocupado) return;
  ocupado = true; dicho = "";
  const cosas = cosasDe(e, ORDEN).filter((x) => ids.includes(x.id));
  const fallos = [];
  for (const x of cosas) {
    try { await lanzar(x, e); sacados.add(`${id}:${x.id}`); }
    catch (err) { fallos.push(err?.message && !String(err.message).startsWith("Firebase") ? err.message : `No se ha podido sacar «${x.nombre}».`); }
  }
  ocupado = false;
  dicho = fallos.length ? fallos.join(" ") : cosas.length > 1 ? "Hecho: ya está todo en la mesa." : "";
  refrescarCapa();
}

/* ---------- ventanas para consultar ---------- */

const ESTILO = `body{margin:0;background:#0e0c1a;color:#e7e9f0;font:15px/1.55 Manrope,Inter,system-ui,sans-serif}
  article{padding:18px 20px;border-bottom:1px solid #2a2540}h1{font-size:20px;margin:0 0 4px}small{color:#9a94b5;text-transform:uppercase;letter-spacing:.06em;font-size:11px;font-weight:700}
  .secreto{margin-top:12px;padding:10px 12px;border-radius:8px;background:#2b2158;color:#d9ceff}a{color:#cabdff}img{max-width:100%}`;

async function htmlRecurso(x) {
  if (x.tipo === "articulo") {
    const s = await getDoc(doc(db, "mundo", x.articuloId));
    const a = s.exists() ? s.data() : null;
    if (!a) return `<article><small>Artículo</small><h1>${escapar(x.nombre)}</h1><p>Ya no está en Mundo.</p></article>`;
    return `<article><small>Del mundo</small><h1>${escapar(a.titulo || x.nombre)}</h1>${a.resumen ? `<p><em>${escapar(a.resumen)}</em></p>` : ""}
      <div>${formatearTexto(a.publico || "")}</div>${a.secreto ? `<div class="secreto"><small>Solo tú</small><div>${formatearTexto(a.secreto)}</div></div>` : ""}</article>`;
  }
  if (x.tipo === "nota") {
    const s = await getDoc(doc(db, "notasDJ", x.notaId));
    const n = s.exists() ? s.data() : null;
    return `<article><small>Nota</small><h1>${escapar(n?.nombre || x.nombre)}</h1><div>${n ? formatearTexto(n.texto || "") : "<p>Ya no está en Notas.</p>"}</div></article>`;
  }
  if (x.tipo === "enlace") return `<article><small>Enlace</small><h1>${escapar(x.nombre)}</h1><p><a href="${escapar(x.url)}" target="_blank" rel="noopener">${escapar(x.url)}</a></p></article>`;
  return "";
}

function escribirVentana(w, titulo, cuerpo) {
  w.document.title = titulo;
  w.document.head.innerHTML = `<meta charset="utf-8"><style>${ESTILO}</style>`;
  w.document.body.innerHTML = cuerpo;
}

async function abrirUno(x) {
  if (x.tipo === "enlace") {
    if (!window.open(x.url, `p0-rec-${x.id}`, "width=900,height=760")) errorEnCapa("El navegador ha bloqueado la ventana. Permite las ventanas emergentes para esta página.");
    return;
  }
  const w = window.open("", `p0-rec-${x.id}`, "width=460,height=640");
  if (!w) return errorEnCapa("El navegador ha bloqueado la ventana. Permite las ventanas emergentes para esta página.");
  escribirVentana(w, x.nombre, await htmlRecurso(x));
}

async function abrirTodosFlotante(e) {
  const cosas = cosasDe(e, CONSULTA);
  if (!cosas.length) return;
  if (!("documentPictureInPicture" in window)) {
    for (const x of cosas) await abrirUno(x);
    return;
  }
  try {
    const w = await window.documentPictureInPicture.requestWindow({ width: 440, height: 620 });
    const partes = await Promise.all(cosas.map(htmlRecurso));
    escribirVentana(w, e.nombre || "Recursos", partes.join(""));
  } catch { errorEnCapa("No se ha podido abrir la ventana flotante."); }
}

/* ---------- progreso de la campaña: a la vista en la Cabina, solo para ti ---------- */

function htmlProgreso() {
  const partes = progreso.partes.filter((p) => (p.objetivos || []).length);
  if (!partes.length) return "";
  return `<p class="mj-etq cb-esc-sep">Progreso de la campaña</p>${partes.map((p, ip) => `<p class="mj-suave cb-prog-parte">${escapar(p.nombre || "Parte")}</p>
    ${(p.objetivos || []).map((o, io) => `<div class="mj-fila-hab quieta cb-prog ${escapar(o.estado || "pendiente")}"><span><strong>${escapar(o.texto || "Objetivo sin texto")}</strong></span>
      <button type="button" class="mj-boton-fino" data-accion="estado-objetivo" data-parte="${progreso.partes.indexOf(p)}" data-i="${io}" title="Cambiar estado">${ESTADOS[o.estado] || "Pendiente"}</button></div>`).join("")}`).join("")}`;
}

async function cambiarEstado(ip, io) {
  const partes = structuredClone(progreso.partes);
  const o = partes[ip]?.objetivos?.[io];
  if (!o) return;
  o.estado = SIGUIENTE[o.estado] || "pendiente";
  await setDoc(doc(db, "dj", "progreso"), { ...progreso, partes }).catch(() => errorEnCapa("No se ha podido cambiar el estado."));
}

/* ---------- la herramienta Escenas ---------- */

function htmlLista() {
  if (escenas === null) return '<p class="mj-suave">Cargando tus escenas…</p>';
  const l = lista();
  if (!l.length) return '<p class="mj-vacio">No tienes escenas preparadas. Se preparan en la Vista del DJ, en Mis escenas › Escenas.</p>';
  return l.map(([id, e]) => {
    const n = cosasDe(e, ORDEN).length, c = cosasDe(e, CONSULTA).length;
    return `<button type="button" class="mj-fila-hab" data-accion="abrir-escena" data-id="${escapar(id)}"><span><strong>${escapar(e.nombre || "Escena sin nombre")}</strong>
      <small>${n} para sacar${c ? `, ${c} para consultar` : ""}</small></span><span class="mj-hab-coste">Abrir</span></button>`;
  }).join("");
}

function htmlEscena(id, e) {
  const cosas = cosasDe(e, ORDEN), consulta = cosasDe(e, CONSULTA);
  const autos = cosas.filter((x) => x.auto && !sacados.has(`${id}:${x.id}`));
  return `<div class="mj-fila-botones cb-esc-cab">
      <button type="button" class="mj-boton-fino" data-accion="todas-escenas">← Todas las escenas</button>
      <button type="button" class="mj-principal" data-accion="lanzar-todo" ${autos.length && !ocupado ? "" : "disabled"} title="Saca lo marcado con «Entra con Lanzar todo»">Lanzar todo${autos.length ? ` (${autos.length})` : ""}</button>
    </div>
    ${cosas.length ? cosas.map((x) => {
      const fuera = sacados.has(`${id}:${x.id}`);
      return `<div class="mj-fila-hab quieta cb-esc-cosa ${fuera ? "fuera" : ""}"><span><small>${escapar(ETQ[x.tipo] || "")}${x.auto ? " · con Lanzar todo" : ""}</small>
        <strong>${escapar(x.nombre || "")}${x.tipo === "enemigo" ? ` ×${Number(x.cantidad) || 1}` : ""}</strong></span>
        ${fuera ? '<span class="cb-esc-hecho">En la mesa</span>' : ""}
        <button type="button" class="mj-boton-fino" data-accion="sacar" data-cosa="${escapar(x.id)}" ${ocupado ? "disabled" : ""}>${fuera ? "Otra vez" : "Sacar"}</button></div>`;
    }).join("") : '<p class="mj-suave">Esta escena no tiene nada para sacar.</p>'}
    ${consulta.length ? `<p class="mj-etq cb-esc-sep">Para consultar</p>${consulta.map((x) => `<div class="mj-fila-hab quieta"><span><small>${escapar(ETQ[x.tipo] || "")}</small><strong>${escapar(x.nombre || "")}</strong></span>
        <button type="button" class="mj-boton-fino" data-accion="abrir-recurso" data-cosa="${escapar(x.id)}">Abrir en ventana</button></div>`).join("")}
      <div class="mj-fila-botones"><button type="button" class="mj-boton-fino" data-accion="abrir-recursos">Abrir todos en una ventana flotante</button></div>` : ""}
    ${dicho ? `<p class="mj-suave cb-esc-dicho" role="status">${escapar(dicho)}</p>` : ""}`;
}

registrarCapa("escenasDJ", {
  pintar: () => {
    const e = abierta && escenas?.[abierta];
    return `${cabeza(e ? e.nombre || "Escena" : "Escenas", e ? "Saca cada cosa cuando toque" : "Elige la escena que vas a jugar")}
      <div class="mj-usar una"><section>${e ? htmlEscena(abierta, e) : htmlLista()}${htmlProgreso()}<p class="mj-error-mini" data-error role="alert"></p></section></div>`;
  },
  alAbrir: () => { escuchar(); },
  acciones: {
    "abrir-escena": (b) => { abierta = b.dataset.id; dicho = ""; refrescarCapa(); },
    "todas-escenas": () => { abierta = null; dicho = ""; refrescarCapa(); },
    sacar: (b) => { const e = escenas?.[abierta]; if (e) sacar([b.dataset.cosa], e, abierta); },
    "lanzar-todo": () => {
      const e = escenas?.[abierta]; if (!e) return;
      sacar(cosasDe(e, ORDEN).filter((x) => x.auto && !sacados.has(`${abierta}:${x.id}`)).map((x) => x.id), e, abierta);
    },
    "abrir-recurso": (b) => { const e = escenas?.[abierta]; const x = e && cosasDe(e, CONSULTA).find((y) => y.id === b.dataset.cosa); if (x) abrirUno(x); },
    "abrir-recursos": () => { const e = escenas?.[abierta]; if (e) abrirTodosFlotante(e); },
    "estado-objetivo": (b) => cambiarEstado(Number(b.dataset.parte), Number(b.dataset.i))
  }
});

/* ---------- la herramienta Notas ---------- */

function htmlNotasLista() {
  return notasPartida.length ? notasPartida.map((n) => `<div class="mj-fila-hab quieta"><span><small>${escapar(n.escena || "Sin escena")}${n.en ? ` · ${escapar(formatearFecha(n.en))}` : ""}</small><strong class="cb-nota-texto">${escapar(n.texto)}</strong></span></div>`).join("")
    : '<p class="mj-suave">Aún no has apuntado nada en esta partida.</p>';
}

registrarCapa("notasPartidaDJ", {
  pintar: (ctx) => `${cabeza("Notas de partida", "Las consultas luego en Mis escenas")}
    <div class="mj-usar una"><section>
      <form class="cb-nuevo cb-nota-form" data-form="nota-partida">
        <textarea name="texto" rows="3" placeholder="Apunta algo de la partida…" aria-label="Nota de partida"></textarea>
        <button type="submit" class="mj-principal">Guardar nota</button>
      </form>
      <p class="mj-suave cb-nota-escena">Se guarda con la escena: ${escapar(ctx.mesa?.escena?.titulo || "sin escena")}</p>
      <div data-notas-lista>${htmlNotasLista()}</div>
      <p class="mj-error-mini" data-error role="alert"></p></section></div>`,
  alAbrir: () => { escuchar(); },
  // No se repinta entero: así no se borra lo que estás escribiendo.
  refrescar: (ctx, raiz) => { const l = raiz.querySelector("[data-notas-lista]"); if (l) l.innerHTML = htmlNotasLista(); }
});

let escenaActual = () => "";
export function ponerEscenaActual(f) { escenaActual = f; }

document.addEventListener("submit", async (ev) => {
  if (!ev.target.matches('[data-form="nota-partida"]')) return;
  ev.preventDefault();
  const t = ev.target.elements.texto;
  const texto = t.value.trim();
  if (!texto) return;
  try {
    await addDoc(collection(db, "notasPartida"), { texto, escena: escenaActual() || "", en: serverTimestamp() });
    t.value = "";
    t.focus();
  } catch { errorEnCapa("No se ha podido guardar la nota."); }
});

// Ctrl+Enter guarda la nota.
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey) && ev.target.closest?.('[data-form="nota-partida"]')) { ev.preventDefault(); ev.target.form.requestSubmit(); }
});


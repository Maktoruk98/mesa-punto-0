// Cabina › Voz Simón: Larry escribe una frase y suena en la pantalla de Jon con palabras que ha grabado él.
// - Decir: el buscador. Cada palabra de la frase busca su clip; se ordenan, se elige la toma y se lanza la frase
//   entera o palabra a palabra.
// - Grabar: se lee una lista seguida (o se sube un audio), se corta sola por los silencios y se guarda.
// Datos: voces/{id} { voz, palabra, clave, audio (ley mu, ver voz-audio.js), en }, solo del DJ.
// Lo que suena viaja en mensajes/{id} con tipo «voz», que solo puede leer su destinatario, y se borra al rato.
// Para añadir otra voz basta con otra entrada en VOCES (y su lista en datos/), con su propia capa.
import { db, escapar } from "./firebase.js";
import { registrarCapa, cabeza, raizCapa, alSoltarCapa } from "./mesa-capas.js";
import { HZ, aMu, deMu, cortar, unir, pulir, montar, leerAudio, crearVoz } from "./voz-audio.js";
import {
  collection, doc, addDoc, deleteDoc, getDocs, onSnapshot, query, where, writeBatch, serverTimestamp, Bytes
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const VOCES = { simon: { nombre: "Simón", lista: "datos/voz-simon.json", para: /^jon\b/i, quien: "Jon" } };
const VOZ = "simon", V = VOCES[VOZ];
const MAX_BYTES = 1000000; // un documento de Firestore no pasa de 1 MB: unos 40 segundos

const $ = (id) => raizCapa().querySelector(`#${id}`);
export const claveDe = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/n\u0303/g, "ñ").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zñ0-9\s]/g, " ").replace(/\s+/g, " ").trim();

let clips = null;         // [{ id, palabra, clave, audio: Uint8Array }]
let porClave = new Map();
let tandas = [];
let texto = "", bloques = [];
let vista = "decir", tocar = "poner", para = "", dicho = "", borrando = "";
let pausa = 0.15, lejos = 0.5, oirme = true;
let lista = "", tandaElegida = "", trozos = null, etiquetas = [], grabacion = null, ocupado = false;
let presencias = {};
const voz = crearVoz();

/* ---------- la frase ---------- */

const PAUSA_SIGNO = (s) => (/\.\.\.|…/.test(s) ? 1 : /[.;:?!]/.test(s) ? 0.6 : /,/.test(s) ? 0.3 : 0);

// Del texto a los bloques: prueba primero las expresiones largas («no estás solo») y luego palabra a palabra.
export function leerFrase(t, tiene) {
  const pal = t.trim().split(/\s+/).filter((p) => claveDe(p)).map((p) => ({ txt: p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""), signo: (p.match(/[.,;:?!…]+$/) || [""])[0] }));
  const r = [];
  for (let i = 0; i < pal.length;) {
    let n = 1;
    for (let k = Math.min(6, pal.length - i); k > 1; k--) {
      const g = pal.slice(i, i + k);
      if (g.slice(0, -1).some((x) => x.signo)) continue;
      if (tiene(claveDe(g.map((x) => x.txt).join(" ")))) { n = k; break; }
    }
    const g = pal.slice(i, i + n), txt = g.map((x) => x.txt).join(" ");
    r.push({ txt, clave: claveDe(txt), signo: g[n - 1].signo });
    i += n;
  }
  return r;
}
// Al reescribir se respeta la toma que ya se había elegido para cada palabra.
function recalcular() {
  const viejos = [...bloques];
  bloques = leerFrase(texto, (c) => porClave.has(c));
  for (const b of bloques) {
    const i = viejos.findIndex((v) => v.clave === b.clave);
    if (i >= 0) b.toma = viejos.splice(i, 1)[0].toma;
  }
}
function reescribir() {
  texto = bloques.map((b) => b.txt + b.signo).join(" ");
  const i = $("cv-texto");
  if (i) i.value = texto;
  recalcular();
  pintarFrase(); pintarLista();
}
function clipDe(b) {
  const l = porClave.get(b.clave) || [];
  return l.find((c) => c.id === b.toma) || l[0] || null;
}
const faltan = () => bloques.filter((b) => !clipDe(b));

// Para una palabra que no está: las que más se le parecen (misma raíz o una letra de diferencia).
function parecidas(clave) {
  const raiz = clave.slice(0, Math.max(3, clave.length - 2));
  const casi = (a, b) => {
    if (Math.abs(a.length - b.length) > 1 || a.length < 4) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
  };
  return [...porClave].filter(([k]) => clave.length > 2 && k.startsWith(raiz) || casi(clave, k)).slice(0, 4).map(([, l]) => l[0].palabra);
}

const muestras = (b) => montar(b.map((x) => ({ audio: deMu(clipDe(x).audio), pausa: pausa + PAUSA_SIGNO(x.signo) })));
const oir = (x) => { voz.callar(); return voz.decir(x, { lejos }); };

/* ---------- lanzarla ---------- */

const enMesa = () => Object.entries(presencias).filter(([, p]) => p.enMesa).map(([uid, p]) => ({ uid, nombre: p.carta?.nombre || p.usuario || "?" }));
function destino() {
  if (para === "todos") return { uid: "todos", nombre: "toda la mesa" };
  const l = enMesa();
  return para ? l.find((x) => x.uid === para) || null : l.find((x) => V.para.test(x.nombre)) || null;
}

async function lanzar(b) {
  const d = destino(), listos = b.filter(clipDe);
  if (!listos.length) return decir("No hay ninguna palabra grabada en la frase.", true);
  if (!d) return decir(`${para ? "Ese jugador" : V.quien} no está ahora en la mesa.`, true);
  const x = muestras(listos), audio = aMu(x);
  if (audio.length > MAX_BYTES) return decir("La frase es demasiado larga (más de 40 segundos). Lánzala en dos partes.", true);
  const frase = listos.map((y) => y.txt).join(" ");
  if (oirme) voz.decir(x, { lejos });
  try {
    const ref = await addDoc(collection(db, "mensajes"), {
      de: "dj", para: d.uid, tipo: "voz", voz: VOZ, texto: "", autor: "DJ", leido: true, leidoDJ: true,
      audio: Bytes.fromUint8Array(audio), lejos, en: serverTimestamp()
    });
    decir(`Suena para ${d.nombre}: «${frase}».`);
    setTimeout(() => deleteDoc(ref).catch(() => {}), 45000);
  } catch { decir("No se ha podido enviar la voz.", true); }
}
// Lo que se quedó sin borrar porque se cerró la Cabina antes.
async function limpiarEnviados() {
  const s = await getDocs(query(collection(db, "mensajes"), where("tipo", "==", "voz"))).catch(() => null);
  s?.forEach((d) => { if (Date.now() - (d.data().en?.toMillis?.() || 0) > 60000) deleteDoc(d.ref).catch(() => {}); });
}

/* ---------- pintar: Decir ---------- */

function decir(t, mal = false) {
  dicho = t;
  const p = $("cv-dicho");
  if (p) { p.textContent = t; p.classList.toggle("mal", mal); }
}

function htmlPara() {
  const l = enMesa(), auto = l.find((x) => V.para.test(x.nombre));
  return `<option value="" ${para ? "" : "selected"}>${escapar(auto ? `Solo ${auto.nombre}` : `Solo ${V.quien} (no está en la mesa)`)}</option>
    ${l.filter((x) => x !== auto).map((x) => `<option value="${escapar(x.uid)}" ${para === x.uid ? "selected" : ""}>Solo ${escapar(x.nombre)}</option>`).join("")}
    <option value="todos" ${para === "todos" ? "selected" : ""}>Toda la mesa</option>`;
}

function htmlFrase() {
  if (!clips) return '<p class="mj-suave">Cargando las palabras…</p>';
  if (!bloques.length) return `<p class="mj-suave">${clips.length ? "Escribe la frase o toca las palabras de abajo. Lo que esté grabado sale aquí, en orden." : "Todavía no hay palabras grabadas. Empieza por la pestaña «Grabar»."}</p>`;
  return bloques.map((b, i) => {
    const l = porClave.get(b.clave) || [], c = clipDe(b), n = l.indexOf(c) + 1;
    return `<div class="cv-bloque ${c ? "" : "falta"}" draggable="true" data-i="${i}">
      <button type="button" class="cv-palabra" data-accion="cv-oir-una" data-i="${i}" ${c ? "" : "disabled"} title="${c ? "Oírla solo yo" : "No está grabada"}">${escapar(b.txt + b.signo)}</button>
      <span class="cv-mandos"><button type="button" data-accion="cv-mover" data-i="${i}" data-paso="-1" aria-label="Adelantar «${escapar(b.txt)}»" ${i ? "" : "disabled"}>‹</button>
      ${l.length > 1 ? `<button type="button" data-accion="cv-toma" data-i="${i}" title="Cambiar de toma">${n}/${l.length}</button>` : ""}
      <button type="button" data-accion="cv-quitar" data-i="${i}" aria-label="Quitar «${escapar(b.txt)}»">×</button>
      <button type="button" data-accion="cv-mover" data-i="${i}" data-paso="1" aria-label="Retrasar «${escapar(b.txt)}»" ${i < bloques.length - 1 ? "" : "disabled"}>›</button></span></div>`;
  }).join("");
}

function htmlFaltan() {
  const f = [...new Map(faltan().map((b) => [b.clave, b])).values()];
  if (!clips?.length || !f.length) return "";
  return `<div class="cv-faltan"><span>Sin grabar:</span>${f.map((b) => `<span><strong>${escapar(b.txt)}</strong>${parecidas(b.clave).map((p) => ` <button type="button" class="mj-boton-fino" data-accion="cv-cambiar" data-de="${escapar(b.clave)}" data-a="${escapar(p)}">${escapar(p)}</button>`).join("")}</span>`).join("")}
    <button type="button" class="mj-enlace" data-accion="cv-grabar-faltan">Grabar ${f.length === 1 ? "esta" : "estas"}</button></div>`;
}

function pintarFrase() {
  if (vista !== "decir" || !$("cv-frase")) return;
  $("cv-frase").innerHTML = htmlFrase();
  $("cv-avisos").innerHTML = htmlFaltan();
  const hay = bloques.some(clipDe), f = faltan().length;
  $("cv-oir").disabled = $("cv-lanzar").disabled = !hay;
  $("cv-lanzar").textContent = f && hay ? `Lanzar sin ${f === 1 ? "la que falta" : `las ${f} que faltan`}` : "Lanzar la frase";
}

function pintarLista() {
  if (vista !== "decir" || !$("cv-lista") || !clips) return;
  // Filtra por lo que se está escribiendo; si la palabra ya está completa, vuelve a enseñarlas todas.
  const ultima = /\s$/.test(texto) ? "" : claveDe(texto.split(/\s+/).pop());
  const todas = [...porClave].sort(([a], [b]) => a.localeCompare(b, "es"));
  const f = ultima && !porClave.has(ultima) ? todas.filter(([k]) => k.split(" ").some((p) => p.startsWith(ultima))) : [];
  const ver = f.length ? f : todas;
  $("cv-cuantas").textContent = f.length ? `Empiezan por «${ultima}»` : `Palabras grabadas (${todas.length})`;
  $("cv-lista").innerHTML = tocar === "borrar"
    ? ver.flatMap(([, l]) => l.map((c, i) => `<button type="button" class="cv-ficha ${borrando === c.id ? "borrar" : ""}" data-accion="cv-borrar" data-id="${escapar(c.id)}">${borrando === c.id ? `¿Borrar «${escapar(c.palabra)}»?` : escapar(c.palabra) + (l.length > 1 ? ` <small>toma ${i + 1}</small>` : "")}</button>`)).join("")
    : ver.map(([k, l]) => `<button type="button" class="cv-ficha" data-accion="cv-tocar" data-clave="${escapar(k)}">${escapar(l[0].palabra)}${l.length > 1 ? ` <small>${l.length} tomas</small>` : ""}</button>`).join("");
}

const htmlDecir = () => `
  <label class="sr-solo" for="cv-texto">Frase de ${V.nombre}</label>
  <input id="cv-texto" class="cb-buscar cv-texto" autocomplete="off" spellcheck="false" placeholder="Escribe lo que dice ${V.nombre}…" value="${escapar(texto)}">
  <div id="cv-frase" class="cv-frase"></div>
  <div id="cv-avisos"></div>
  <div class="cv-mandar">
    <label>Quién la oye <select id="cv-para">${htmlPara()}</select></label>
    <button type="button" class="mj-boton-fino" id="cv-oir" data-accion="cv-oir">Probarla yo</button>
    <button type="button" class="mj-principal" id="cv-lanzar" data-accion="cv-lanzar">Lanzar la frase</button>
    <button type="button" class="mj-boton-fino" data-accion="cv-vaciar">Vaciar</button>
  </div>
  <p id="cv-dicho" class="cb-dicho" role="status">${escapar(dicho)}</p>
  <div class="cv-ajustes">
    <label>Pausa entre palabras <input type="range" id="cv-pausa" min="0" max="1" step="0.05" value="${pausa}"></label>
    <label>Cerca <input type="range" id="cv-lejos" min="0" max="1" step="0.05" value="${lejos}" aria-label="De cerca a lejos"> Lejos</label>
    <label><input type="checkbox" id="cv-oirme" ${oirme ? "checked" : ""}> Oírla yo también al lanzarla</label>
  </div>
  <div class="cv-lista-cabeza"><h2 id="cv-cuantas">Palabras grabadas</h2>
    <div class="mj-fila-botones" role="group" aria-label="Al tocar una palabra">${[["poner", "Añadir a la frase"], ["sonar", "Que suene ya"], ["borrar", "Borrar"]].map(([k, t]) => `<button type="button" class="mj-boton-fino" data-accion="cv-modo" data-modo="${k}" aria-pressed="${tocar === k}">${t}</button>`).join("")}</div></div>
  <div id="cv-lista" class="cv-lista"></div>`;

/* ---------- pintar: Grabar ---------- */

const palabrasLista = () => lista.split(/\n+/).map((p) => p.trim()).filter(claveDe);
const sinGrabar = (t) => t.palabras.filter((p) => !porClave.has(claveDe(p)));

const htmlGrabar = () => `
  ${trozos ? "" : `<ol class="cv-pasos"><li>Elige una lista o escribe tus palabras, una por línea.</li><li>Pulsa Grabar y léelas seguidas, callando un segundo entre una y otra.</li><li>Pulsa Parar, repasa los cortes y guárdalos.</li></ol>`}
  <div class="cv-mandar">
    <label>Lista <select id="cv-tanda"><option value="">La mía</option>${tandas.map((t, i) => { const f = sinGrabar(t).length; return `<option value="${i}" ${String(i) === tandaElegida ? "selected" : ""}>${escapar(t.nombre)} (${f ? `faltan ${f}` : "completa"})</option>`; }).join("")}</select></label>
    <button type="button" class="mj-principal ${grabacion ? "cv-rojo" : ""}" data-accion="cv-grabar" ${ocupado ? "disabled" : ""}>${grabacion ? "Parar" : "Grabar"}</button>
    <label class="mj-boton-fino cv-archivo ${grabacion || ocupado ? "oculto" : ""}">Subir un audio<input type="file" id="cv-archivo" accept="audio/*,video/*"></label>
    <span id="cv-nivel" class="cv-nivel ${grabacion ? "" : "oculto"}" aria-hidden="true"><i></i></span>
  </div>
  <p id="cv-dicho" class="cb-dicho" role="status">${escapar(dicho)}</p>
  ${trozos ? htmlTrozos() : grabacion
    ? `<ol class="cv-leer">${palabrasLista().map((p) => `<li>${escapar(p)}</li>`).join("")}</ol>`
    : `<label class="sr-solo" for="cv-palabras">Palabras que vas a leer, una por línea</label><textarea id="cv-palabras" class="cb-buscar cv-palabras" spellcheck="false" placeholder="Una palabra o expresión por línea">${escapar(lista)}</textarea>`}`;

function htmlTrozos() {
  const n = trozos.length, m = etiquetas.length;
  return `<p class="mj-suave">${n === m ? `${n} trozos para ${m} palabras: cuadra. Escucha alguno para comprobarlo.` : `Han salido ${n} trozos y la lista tiene ${m} palabras. Si un trozo sobra, quítalo; si te saltaste una palabra, sáltala: lo de debajo se recoloca solo.`}</p>
    <div class="cv-trozos">${Array.from({ length: Math.max(n, m) }, (_, i) => `<div class="mj-fila-hab quieta">
      <button type="button" class="mj-boton-fino" data-accion="cv-oir-trozo" data-i="${i}" ${i < n ? "" : "disabled"} aria-label="Oír el trozo ${i + 1}">▶</button>
      <input data-etiqueta="${i}" value="${escapar(etiquetas[i] || "")}" placeholder="¿Qué dice?" aria-label="Palabra del trozo ${i + 1}">
      <small>${i < n ? `${(trozos[i].length / HZ).toFixed(1).replace(".", ",")} s` : "sin audio"}</small>
      ${i < n ? `<button type="button" class="mj-boton-fino" data-accion="cv-quitar-trozo" data-i="${i}">Quitar trozo</button>` : ""}
      ${i < n - 1 ? `<button type="button" class="mj-boton-fino" data-accion="cv-unir-trozo" data-i="${i}">Unir al siguiente</button>` : ""}
      ${i < m ? `<button type="button" class="mj-boton-fino" data-accion="cv-saltar" data-i="${i}">Saltar palabra</button>` : ""}</div>`).join("")}</div>
    <div class="mj-fila-botones"><button type="button" class="mj-principal" data-accion="cv-guardar" ${ocupado ? "disabled" : ""}>Guardar ${paraGuardar().length} palabras</button><button type="button" class="mj-boton-fino" data-accion="cv-descartar">Descartar</button></div>`;
}
const paraGuardar = () => (trozos || []).map((x, i) => ({ x, palabra: (etiquetas[i] || "").trim() })).filter((t) => claveDe(t.palabra));

function pintarVista() {
  const z = $("cv-cuerpo");
  if (!z) return;
  z.innerHTML = vista === "decir" ? htmlDecir() : htmlGrabar();
  raizCapa().querySelectorAll("[data-accion='cv-vista']").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vista === vista)));
  pintarFrase(); pintarLista();
}

async function empezarAGrabar() {
  let flujo;
  try { flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: false } }); }
  catch { return decir("El navegador no deja usar el micrófono. Dale permiso en el icono de la barra de direcciones.", true); }
  if (!$("cv-cuerpo")) return flujo.getTracks().forEach((t) => t.stop()); // se cerró la capa mientras pedía permiso
  voz.callar();
  const partes = [], r = new MediaRecorder(flujo), c = new AudioContext(), a = c.createAnalyser(), datos = new Float32Array(1024);
  c.createMediaStreamSource(flujo).connect(a);
  const soltar = () => { clearInterval(reloj); flujo.getTracks().forEach((t) => t.stop()); c.close().catch(() => {}); grabacion = null; };
  const reloj = setInterval(() => {
    a.getFloatTimeDomainData(datos);
    const i = $("cv-nivel")?.firstElementChild;
    if (i) i.style.width = `${Math.min(100, Math.max(...datos.map(Math.abs)) * 130)}%`;
  }, 80);
  r.ondataavailable = (ev) => { if (ev.data.size) partes.push(ev.data); };
  r.onstop = async () => {
    const tirar = grabacion?.tirar;
    soltar();
    if (!tirar) await repartir(new Blob(partes, { type: r.mimeType }));
  };
  grabacion = { parar: () => r.stop(), cancelar: () => { grabacion.tirar = true; r.stop(); } };
  r.start();
  decir("Grabando. Léelas en orden, callando un segundo entre una y otra.");
  pintarVista();
}

async function repartir(archivo) {
  ocupado = true; decir("Cortando la grabación…"); pintarVista();
  try {
    const x = await leerAudio(await archivo.arrayBuffer());
    etiquetas = palabrasLista();
    trozos = cortar(x, etiquetas.length);
    dicho = "";
    if (!trozos.length) { trozos = null; dicho = "No se oye ninguna palabra en esa grabación. Comprueba el micrófono."; }
  } catch { trozos = null; dicho = "No se puede leer ese archivo. Sirven MP3, WAV, M4A, OGG o WebM; los WMA de la grabadora antigua de Windows, no."; }
  ocupado = false;
  pintarVista();
}

async function guardarTrozos() {
  const l = paraGuardar();
  if (!l.length || ocupado) return;
  ocupado = true; decir("Guardando…"); pintarVista();
  try {
    // Lotes pequeños: cada palabra lleva su audio dentro.
    for (let i = 0; i < l.length; i += 50) {
      const lote = writeBatch(db);
      l.slice(i, i + 50).forEach(({ x, palabra }) => lote.set(doc(collection(db, "voces")), { voz: VOZ, palabra, clave: claveDe(palabra), audio: Bytes.fromUint8Array(aMu(x)), en: serverTimestamp() }));
      await lote.commit();
    }
    trozos = null; etiquetas = []; lista = ""; tandaElegida = "";
    dicho = `Guardadas ${l.length} palabras. Ya salen en el buscador.`;
  } catch { dicho = "No se han podido guardar. Los cortes siguen aquí: vuelve a intentarlo."; }
  ocupado = false;
  pintarVista();
}

/* ---------- la capa ---------- */

let escuchando = false;
function escuchar() {
  if (escuchando) return;
  escuchando = true;
  limpiarEnviados();
  fetch(V.lista).then((r) => r.json()).then((d) => { tandas = d.tandas || []; if (vista === "grabar" && !grabacion && !trozos) pintarVista(); }).catch(() => {});
  onSnapshot(query(collection(db, "voces"), where("voz", "==", VOZ)), (s) => {
    clips = [];
    s.forEach((d) => { const v = d.data({ serverTimestamps: "estimate" }); clips.push({ id: d.id, palabra: v.palabra, clave: v.clave, audio: v.audio.toUint8Array(), en: v.en?.toMillis?.() || 0 }); });
    clips.sort((a, b) => a.en - b.en);
    porClave = new Map();
    for (const c of clips) porClave.set(c.clave, [...(porClave.get(c.clave) || []), c]);
    recalcular();
    if (vista === "decir") { pintarFrase(); pintarLista(); }
  }, () => { escuchando = false; decir("No se pueden leer las palabras grabadas.", true); });
}

registrarCapa("vozDJ", {
  pintar: (ctx) => {
    presencias = ctx.presencias || {};
    return `${cabeza(`Voz ${V.nombre}`)}<div class="cv">
      <div class="mj-fila-botones" role="group" aria-label="Qué quieres hacer"><button type="button" class="mj-boton-fino" data-accion="cv-vista" data-vista="decir">Decir</button><button type="button" class="mj-boton-fino" data-accion="cv-vista" data-vista="grabar">Grabar</button></div>
      <div id="cv-cuerpo"></div></div>`;
  },
  alAbrir: () => {
    escuchar();
    pintarVista();
    if (vista === "decir") setTimeout(() => $("cv-texto")?.focus(), 0);
    alSoltarCapa(() => { grabacion?.cancelar(); borrando = ""; });
  },
  // Con los datos de la partida solo cambia quién puede oírla.
  refrescar: (ctx) => {
    presencias = ctx.presencias || {};
    const s = $("cv-para"), h = htmlPara();
    if (s && s._html !== h && document.activeElement !== s) { s.innerHTML = h; s._html = h; }
  },
  acciones: {
    "cv-vista": (b) => { if (grabacion || b.dataset.vista === vista) return; vista = b.dataset.vista; dicho = ""; pintarVista(); },
    "cv-oir": () => { const l = bloques.filter(clipDe); if (l.length) oir(muestras(l)); },
    "cv-oir-una": (b) => { const x = bloques[Number(b.dataset.i)]; if (clipDe(x)) oir(muestras([x])); },
    "cv-lanzar": () => lanzar(bloques),
    "cv-vaciar": () => { bloques = []; voz.callar(); decir(""); reescribir(); $("cv-texto").focus(); },
    "cv-mover": (b) => mover(Number(b.dataset.i), Number(b.dataset.i) + Number(b.dataset.paso)),
    "cv-quitar": (b) => { bloques.splice(Number(b.dataset.i), 1); reescribir(); },
    "cv-toma": (b) => {
      const x = bloques[Number(b.dataset.i)], l = porClave.get(x.clave);
      x.toma = l[(l.indexOf(clipDe(x)) + 1) % l.length].id;
      pintarFrase(); oir(muestras([x]));
    },
    "cv-cambiar": (b) => { bloques.filter((x) => x.clave === b.dataset.de).forEach((x) => { x.txt = b.dataset.a; }); reescribir(); },
    "cv-grabar-faltan": () => { lista = [...new Set(faltan().map((b) => b.txt))].join("\n"); tandaElegida = ""; trozos = null; vista = "grabar"; dicho = ""; pintarVista(); },
    "cv-modo": (b) => {
      tocar = b.dataset.modo; borrando = "";
      raizCapa().querySelectorAll("[data-accion='cv-modo']").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      pintarLista();
    },
    "cv-tocar": (b) => {
      const c = porClave.get(b.dataset.clave)?.[0];
      if (!c) return;
      if (tocar === "sonar") return lanzar([{ txt: c.palabra, clave: c.clave, signo: "" }]);
      // Si estabas a medias de escribirla, la completa; si no, la pone al final.
      const ultima = /\s$/.test(texto) ? "" : claveDe(texto.split(/\s+/).pop());
      if (ultima && !porClave.has(ultima) && c.clave.split(" ").some((p) => p.startsWith(ultima))) bloques.pop();
      bloques.push({ txt: c.palabra, clave: c.clave, signo: "" });
      reescribir();
    },
    "cv-borrar": (b) => {
      const c = clips.find((x) => x.id === b.dataset.id);
      if (!c) return;
      if (borrando === c.id) { borrando = ""; return deleteDoc(doc(db, "voces", c.id)).catch(() => decir("No se ha podido borrar.", true)); }
      borrando = c.id; pintarLista(); oir(deMu(c.audio));
    },
    "cv-grabar": () => { if (grabacion) return grabacion.parar(); if (trozos) { trozos = null; } return empezarAGrabar(); },
    "cv-oir-trozo": (b) => { voz.callar(); voz.decir(trozos[Number(b.dataset.i)]); },
    "cv-quitar-trozo": (b) => { trozos.splice(Number(b.dataset.i), 1); pintarVista(); },
    "cv-unir-trozo": (b) => { const i = Number(b.dataset.i); trozos.splice(i, 2, pulir(unir(trozos[i], trozos[i + 1]))); pintarVista(); },
    "cv-saltar": (b) => { etiquetas.splice(Number(b.dataset.i), 1); pintarVista(); },
    "cv-guardar": () => guardarTrozos(),
    "cv-descartar": (b) => { if (!b.dataset.seguro) { b.dataset.seguro = "1"; b.textContent = "¿Seguro? Se pierde la grabación"; return; } trozos = null; dicho = ""; pintarVista(); }
  }
});

function mover(de, a) {
  if (a < 0 || a >= bloques.length || a === de) return;
  bloques.splice(a, 0, bloques.splice(de, 1)[0]);
  reescribir();
}

document.addEventListener("input", (ev) => {
  const t = ev.target;
  if (t.id === "cv-texto") { texto = t.value; recalcular(); pintarFrase(); pintarLista(); }
  else if (t.id === "cv-pausa") pausa = Number(t.value);
  else if (t.id === "cv-lejos") lejos = Number(t.value);
  else if (t.id === "cv-palabras") { lista = t.value; tandaElegida = ""; const s = $("cv-tanda"); if (s) s.value = ""; }
  else if (t.dataset?.etiqueta) {
    etiquetas[Number(t.dataset.etiqueta)] = t.value;
    for (let i = 0; i < etiquetas.length; i++) etiquetas[i] ??= "";
    const b = raizCapa().querySelector("[data-accion='cv-guardar']");
    if (b) b.textContent = `Guardar ${paraGuardar().length} palabras`;
  }
});
document.addEventListener("change", (ev) => {
  const t = ev.target;
  if (t.id === "cv-para") para = t.value;
  else if (t.id === "cv-oirme") oirme = t.checked;
  else if (t.id === "cv-tanda") {
    tandaElegida = t.value;
    const x = tandas[Number(t.value)];
    // De una lista empezada solo salen las que faltan.
    if (t.value !== "" && x) lista = (sinGrabar(x).length ? sinGrabar(x) : x.palabras).join("\n");
    else lista = "";
    if (!grabacion && !trozos) pintarVista();
  } else if (t.id === "cv-archivo" && t.files[0]) repartir(t.files[0]);
});
// Intro la prueba; Ctrl+Intro la lanza.
document.addEventListener("keydown", (ev) => {
  if (ev.target.id !== "cv-texto" || ev.key !== "Enter") return;
  ev.preventDefault();
  raizCapa().querySelector(ev.ctrlKey || ev.metaKey ? "#cv-lanzar" : "#cv-oir")?.click();
});
// Arrastrar las palabras para cambiar el orden.
let arrastrada = -1;
document.addEventListener("dragstart", (ev) => { const b = ev.target.closest?.(".cv-bloque"); if (b) { arrastrada = Number(b.dataset.i); ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", ""); } });
document.addEventListener("dragover", (ev) => { if (arrastrada >= 0 && ev.target.closest?.("#cv-frase")) ev.preventDefault(); });
document.addEventListener("drop", (ev) => {
  const z = arrastrada >= 0 && ev.target.closest?.("#cv-frase");
  if (!z) return;
  ev.preventDefault();
  const b = ev.target.closest(".cv-bloque");
  mover(arrastrada, b ? Number(b.dataset.i) : bloques.length - 1);
});
document.addEventListener("dragend", () => { arrastrada = -1; });

// La Mesa › Botín: el reparto en directo. El DJ lo enseña, cada jugador toca una cosa y la reclama, y todos
// ven quién la mira (retrato apagado) y quién se la queda (retrato entero). Al cerrar, pasa a las fichas.
import { db, escapar, formatearTexto } from "./firebase.js";
import { registrar } from "./comun.js";
import { equipoDe, textoMod } from "./equipo.js";
import { listaBotin, planReclamo, aplicarReclamos, repartir, unidadesDe, CLASES } from "./botin.js";
import { registrarCapa, cabeza, abrirDialogo, refrescarCapa, errorEnCapa, abrirCapa, cerrarCapa, anunciarEnMesa, raizCapa } from "./mesa-capas.js";
import {
  doc, collection, setDoc, updateDoc, deleteDoc, getDocs, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let elegido = null;
let error = "";
let ocupado = false;
let preparados = null; // los botines del DJ, al abrir la lista

const REGLAS = "Todavía no se puede: tu DJ tiene que actualizar las reglas de Firebase.";
const datosDe = (o) => (o.clase === "arma" ? [o.rasgo, o.alcance, o.carga] : []).filter(Boolean).join(" · ");
const tipoDe = (o) => (o.clase === "arma" ? (o.tipo === "secundaria" ? "Arma secundaria" : "Arma principal") : CLASES[o.clase] || "Objeto");
const destacado = (o) => (o.clase === "arma" ? o.dano || "" : o.clase === "armadura" ? `${o.puntuacion || 0} de Armadura, umbrales ${o.umbralMayor || 0} y ${o.umbralGrave || 0}` : "");

function cara(ctx, uid, clase) {
  const c = ctx.presencias?.[uid]?.carta || {};
  const nombre = c.nombre || "?";
  const texto = clase === "mira" ? `${nombre} lo está mirando` : `${nombre} lo ha reclamado`;
  return `<span class="mj-cara-mini ${clase}" role="img" aria-label="${escapar(texto)}" title="${escapar(texto)}">${c.retrato ? `<img src="${escapar(c.retrato)}" alt="">` : escapar(nombre.charAt(0).toUpperCase())}</span>`;
}

function htmlObjeto(o, ctx) {
  const suyos = o.unidades.map((u) => ctx.reclamos[u]).filter(Boolean);
  const miran = Object.entries(ctx.presencias || {}).filter(([uid, pr]) => pr.enMesa && pr.mira === o.id && uid !== ctx.uid && !suyos.some((r) => r.uid === uid));
  const total = o.unidades.length;
  const quedan = o.libres.length;
  const mio = suyos.some((r) => r.uid === ctx.uid);
  const mod = textoMod(o.mod);
  return `<button type="button" class="mj-botin-cosa ${mio ? "mia" : ""} ${quedan ? "" : "agotada"}" data-accion="elegir-botin" data-id="${escapar(o.id)}" aria-pressed="${elegido === o.id}">
    <span class="mj-botin-tipo">${tipoDe(o)}${o.de ? `, lo deja ${escapar(ctx.presencias?.[o.deUid]?.carta?.nombre || "un compañero")}` : ""}</span>
    ${o.imagen ? `<img src="${escapar(o.imagen)}" alt="" style="width:100%;max-height:96px;object-fit:contain">` : ""}
    <strong>${escapar(o.nombre)}</strong>
    ${destacado(o) ? `<span class="mj-hueco-dano">${escapar(destacado(o))}</span>` : ""}
    ${datosDe(o) ? `<span>${escapar(datosDe(o))}</span>` : ""}${mod ? `<span>${mod}</span>` : ""}
    <span class="mj-botin-pie-cosa"><span>${quedan ? (total > 1 ? `Quedan ${quedan} de ${total}` : "Queda 1") : "Ya no quedan"}</span><span class="mj-caras">${suyos.map((r) => cara(ctx, r.uid, "suya")).join("")}${miran.map(([uid]) => cara(ctx, uid, "mira")).join("")}</span></span>
  </button>`;
}

// Cómo quedan los cinco huecos con lo que lleva reclamado.
function htmlMisHuecos(ctx, lista) {
  const r = aplicarReclamos(ctx.personaje, ctx.reclamos, ctx.uid, lista);
  const eq = equipoDe({ ...ctx.personaje, armas: r.armas, armadura: r.armadura, enMano: r.enMano });
  const hueco = (titulo, a, nuevo, ocupada = "") => `<div class="${a ? "" : "vacio"} ${nuevo ? "nuevo" : ""}"><dt>${titulo}</dt><dd>${a ? escapar(a.nombre) : ocupada || "Vacío"}</dd></div>`;
  const es = (a) => r.nuevas.includes(a);
  const dos = eq.enMano.length === 1 && eq.manosLibres === 0 ? "Manos ocupadas" : "";
  return `<dl class="mj-mis-huecos" aria-label="Cómo quedan tus huecos">${hueco("Principal", eq.principal, es(eq.principal), dos)}${hueco("Secundaria", eq.secundaria, es(eq.secundaria), dos)}
    ${[0, 1].map((i) => hueco("Guardada", eq.guardadas[i], es(eq.guardadas[i]))).join("")}${hueco("Armadura", eq.armadura, r.cambiaArmadura)}</dl>
    ${r.cosas.length ? `<p class="mj-suave">Y al inventario: ${escapar(r.cosas.map((o) => o.nombre).join(", "))}.</p>` : ""}`;
}

function htmlAccion(ctx, lista) {
  const o = lista.find((x) => x.id === elegido);
  if (!o) return '<p class="mj-suave">Toca una cosa para ver si la quieres.</p>';
  const mia = o.unidades.find((u) => ctx.reclamos[u]?.uid === ctx.uid);
  const plan = planReclamo(ctx.personaje, ctx.reclamos, ctx.uid, lista, o);
  const otra = mia && (plan.ok || plan.dejar?.length);
  const botones = [];
  if (plan.ok) botones.push(`<button type="button" class="${mia ? "mj-boton-fino" : "mj-principal"}" data-accion="reclamar" ${ocupado ? "disabled" : ""}>${mia ? "Reclamar otra" : "Reclamar"}</button>`);
  else if (plan.dejar?.length && !mia) {
    plan.dejar.forEach((d) => botones.push(`<button type="button" class="${plan.dejar.length === 1 ? "mj-principal" : "mj-boton-fino"}" data-accion="reclamar" data-dejar="${escapar(d.clave)}" ${ocupado ? "disabled" : ""}>Cambiar por ${escapar(d.nombre)}</button>`));
  }
  if (mia) botones.unshift(`<button type="button" class="mj-boton-fino" data-accion="devolver" data-unidad="${escapar(mia)}" ${ocupado ? "disabled" : ""}>Devolver</button>`);
  const motivo = mia ? "Es tuyo hasta que tu DJ cierre el reparto." : plan.ok ? "" : `${plan.motivo}${plan.dejar?.length ? ". ¿Qué dejas a cambio?" : "."}`;
  return `<div class="mj-botin-elegido">${o.imagen ? `<img src="${escapar(o.imagen)}" alt="" style="display:block;max-width:100%;max-height:200px;object-fit:contain;margin:0 auto 8px">` : ""}<strong>${escapar(o.nombre)}</strong>${o.especial ? `<div class="mj-botin-texto">${formatearTexto(o.especial)}</div>` : ""}
    ${motivo ? `<p class="mj-suave">${escapar(motivo)}</p>` : ""}</div>
    <div class="mj-fila-botones" data-otra="${otra ? 1 : 0}">${botones.join("")}</div>`;
}

function pintar(ctx) {
  const b = ctx.botin;
  if (!b?.abierto) return `${cabeza("Botín")}<p class="mj-vacio">No hay ningún botín a la vista.</p>`;
  const lista = listaBotin(b, ctx.reclamos);
  if (elegido && !lista.some((o) => o.id === elegido)) elegido = null;
  const n = Object.keys(ctx.reclamos).length;
  return `${cabeza(b.nombre || "Botín", b.nota || "")}
    <div class="mj-botin">
      <div class="mj-botin-cosas">${lista.map((o) => htmlObjeto(o, ctx)).join("")}</div>
      <div class="mj-botin-lado">${ctx.soyDJ
        ? `<p class="mj-suave">${n ? `${n} ${n === 1 ? "cosa reclamada" : "cosas reclamadas"}. Al cerrar, cada cosa pasa a la ficha de su dueño; lo que nadie quiere se queda aquí.` : "Todavía no han reclamado nada."}</p>
           <div class="mj-fila-botones"><button type="button" class="mj-principal" data-accion="cerrar-botin" ${n && !ocupado ? "" : "disabled"}>Cerrar y repartir</button><button type="button" class="mj-boton-fino" data-accion="quitar-botin">Quitarlo sin repartir</button></div>`
        : `<h3>Así quedas</h3>${htmlMisHuecos(ctx, lista)}${htmlAccion(ctx, lista)}`}
        <p class="mj-error-mini" data-error role="alert">${escapar(error)}</p></div>
    </div>`;
}

function mirar(ctx, id) {
  updateDoc(doc(db, "presencia", ctx.uid), { mira: id }).catch(() => {});
}

async function reclamar(ctx, dejar) {
  const lista = listaBotin(ctx.botin, ctx.reclamos);
  const o = lista.find((x) => x.id === elegido);
  const plan = planReclamo(ctx.personaje, ctx.reclamos, ctx.uid, lista, o);
  const suelta = dejar ? plan.dejar?.find((d) => d.clave === dejar) : null;
  if (!o || (!plan.ok && !suelta)) return;
  ocupado = true; error = "";
  let ultimo = null;
  for (const unidad of o.libres) {
    try {
      await setDoc(doc(db, "reclamos", unidad), {
        uid: ctx.uid, personajeId: ctx.personajeId, objetoId: o.id, de: o.de || "", suelta: suelta || null, en: serverTimestamp()
      });
      ultimo = null;
      break;
    } catch (e) { ultimo = e; }
  }
  ocupado = false;
  if (ultimo) {
    // Si otro llegó antes, su reclamo ya está ahí; si no hay ninguno, son las reglas.
    const s = await getDocs(collection(db, "reclamos")).catch(() => null);
    const quien = s?.docs.find((d) => o.libres.includes(d.id))?.data();
    error = quien ? `Se te ha adelantado ${ctx.presencias?.[quien.uid]?.carta?.nombre || "otro jugador"}.` : REGLAS;
  }
  refrescarCapa();
}

async function devolver(ctx, unidad) {
  if (ctx.reclamos[`suelto__${unidad}`]) {
    const otro = ctx.reclamos[`suelto__${unidad}`];
    error = `Lo que dejaste a cambio ya lo tiene ${ctx.presencias?.[otro.uid]?.carta?.nombre || "otro jugador"}.`;
    return refrescarCapa();
  }
  error = "";
  await deleteDoc(doc(db, "reclamos", unidad)).catch(() => { error = "No se ha podido devolver."; });
  refrescarCapa();
}

/* ---------- el DJ ---------- */

async function vaciar(lote, ctx) { Object.keys(ctx.reclamos).forEach((id) => lote.delete(doc(db, "reclamos", id))); }

async function cerrarReparto(ctx) {
  ocupado = true; error = "";
  try {
    const leer = async (nombre) => { const o = {}; (await getDocs(collection(db, nombre))).forEach((d) => { o[d.id] = d.data(); }); return o; };
    const [fichas, bib, reclamos] = await Promise.all([leer("personajes"), leer("biblioteca"), leer("reclamos")]);
    const cambios = repartir(ctx.botin, reclamos, fichas, bib);
    const lote = writeBatch(db);
    for (const c of cambios) lote.update(doc(db, "personajes", c.id), { ...c.datos, actualizado: serverTimestamp() });
    Object.keys(reclamos).forEach((id) => lote.delete(doc(db, "reclamos", id)));
    lote.update(doc(db, "mesa", "botin"), { abierto: false });
    await lote.commit();
    const frase = (c) => `${c.nombre}: ${c.gana.join(", ")}${c.deja.length ? ` (deja ${c.deja.join(", ")})` : ""}`;
    cambios.forEach((c) => registrar({ personajeId: c.id, personajeNombre: c.nombre, jugadorUid: c.uid, autor: "DJ", texto: `Botín de ${ctx.botin.nombre}: coge ${c.gana.join(", ")}${c.deja.length ? ` y deja ${c.deja.join(", ")}` : ""}` }));
    for (const c of cambios) await anunciarEnMesa(ctx, `reparte a ${frase(c)}`);
    const avisos = cambios.flatMap((c) => c.avisos);
    ocupado = false;
    if (avisos.length) abrirDialogo(`<h2>Repartido</h2>${avisos.map((a) => `<p class="texto-carta">${escapar(a)}</p>`).join("")}<button type="button" class="mj-boton-fino" data-cerrar>Entendido</button>`);
    else cerrarCapa();
  } catch (e) {
    console.error(e);
    ocupado = false;
    error = e?.code === "permission-denied" ? "Firebase no deja repartir: publica las reglas nuevas." : "No se ha podido repartir. No ha cambiado ninguna ficha.";
    refrescarCapa();
  }
}

registrarCapa("botin", {
  pintar,
  alAbrir: () => { error = ""; },
  acciones: {
    "elegir-botin": (b, ctx) => {
      if (ctx.soyDJ) return;
      elegido = elegido === b.dataset.id ? null : b.dataset.id;
      error = "";
      mirar(ctx, elegido);
      refrescarCapa();
    },
    reclamar: (b, ctx) => reclamar(ctx, b.dataset.dejar || null),
    devolver: (b, ctx) => devolver(ctx, b.dataset.unidad),
    "cerrar-botin": (b, ctx) => cerrarReparto(ctx),
    "quitar-botin": async (b, ctx) => {
      const lote = writeBatch(db);
      vaciar(lote, ctx);
      lote.update(doc(db, "mesa", "botin"), { abierto: false });
      await lote.commit().then(cerrarCapa).catch(() => errorEnCapa("No se ha podido quitar."));
    }
  }
});

registrarCapa("botinDJ", {
  pintar: () => `${cabeza("Enseñar un botín")}
    <div class="mj-usar una"><section>${preparados === null ? '<p class="mj-suave">Cargando…</p>' : preparados.length
      ? preparados.map((b) => `<button type="button" class="mj-fila-hab" data-accion="mostrar-botin" data-id="${escapar(b.id)}"><span><strong>${escapar(b.nombre)}</strong><small>${escapar((b.objetos || []).map((o) => `${o.cantidad || 1} ${o.nombre}`).join(", "))}</small></span><span class="mj-hab-coste">Mostrar a todos</span></button>`).join("")
      : '<p class="mj-vacio">No tienes ninguno preparado. Se preparan en la Vista del DJ, en Objetos.</p>'}</section></div><p class="mj-error-mini" data-error role="alert"></p>`,
  alAbrir: async () => {
    const s = await getDocs(collection(db, "botines")).catch(() => null);
    preparados = s ? s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((b) => (b.objetos || []).length) : [];
    refrescarCapa();
  },
  acciones: {
    "mostrar-botin": async (b, ctx) => {
      const { id, ...botin } = preparados.find((x) => x.id === b.dataset.id);
      const lote = writeBatch(db);
      vaciar(lote, ctx);
      lote.set(doc(db, "mesa", "botin"), { abierto: true, origen: id, nombre: botin.nombre || "Botín", nota: botin.nota || "", objetos: botin.objetos, unidades: unidadesDe(botin.objetos), abiertoEn: serverTimestamp() });
      await lote.commit().then(() => abrirCapa("botin")).catch(() => errorEnCapa("No se ha podido mostrar."));
    }
  }
});

// Se abre solo cuando el DJ lo enseña y se cierra cuando lo retira. Si un jugador lo cierra, no se le reabre.
let visto = null;
export function seguirBotin(ctx, jugando, abierta) {
  const b = ctx.botin;
  const clave = b?.abierto ? String(b.abiertoEn?.toMillis?.() || b.origen || "si") : null;
  if (!jugando || b === undefined) return;
  if (!clave) { if (visto) { visto = null; elegido = null; mirarFuera(ctx); if (abierta === "botin" && !raizCapa().querySelector(".mj-dialogo-fondo")) cerrarCapa(); } return; }
  if (visto === null) { visto = clave; if (abierta !== "botin") abrirCapa("botin"); }
}
function mirarFuera(ctx) { if (!ctx.soyDJ && ctx.uid) mirar(ctx, null); }

// La Mesa del DJ › Jugadores: atar manos, confiscar armas, armadura o cartas (con un motivo corto y un color)
// y devolverlas. Se guarda en personajes/{id}.bloqueos, que solo escribe el DJ.
import { db, escapar } from "./firebase.js";
import { registrar } from "./comun.js";
import { claveArma } from "./equipo.js";
import { registrarCapa, cabeza, abrirDialogo, cerrarDialogo, refrescarCapa, errorEnCapa } from "./mesa-capas.js";
import { doc, collection, getDocs, updateDoc, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let fichas = null, bib = null, dejar = null, elegida = null;
export const COLORES = [["rojo", "Rojo"], ["ambar", "Ámbar"], ["azul", "Azul"], ["gris", "Gris"]];
const MOTIVOS = { manos: ["Esposado", "Inmovilizado"], otro: ["Confiscado", "Sin batería", "Roto"] };
const PALABRAS = 5;

const lista = () => Object.entries(fichas || {}).filter(([, p]) => p.jugadorUid).sort(([, a], [, b]) => (a.nombre || "").localeCompare(b.nombre || "", "es"));

function cosas(p) {
  return [
    { clave: "manos", nombre: "Las manos", sub: "No ataca ni cambia de arma" },
    ...(p.armas || []).map((a) => ({ clave: `arma:${claveArma(a)}`, nombre: a.nombre, sub: a.incorporada ? "Arma incorporada" : "Arma" })),
    ...(p.armadura?.nombre ? [{ clave: "armadura", nombre: p.armadura.nombre, sub: "Armadura" }] : []),
    ...(p.cartas || []).map((id) => ({ clave: `carta:${id}`, nombre: bib?.[id]?.nombre || id, sub: "Carta" }))
  ];
}

function pintar(ctx) {
  if (!fichas || !bib) return `${cabeza("Jugadores")}<p class="mj-suave">Cargando…</p>`;
  const todos = lista();
  if (!fichas[elegida]) elegida = todos[0]?.[0] || null;
  const p = fichas[elegida];
  const n = (x) => Object.keys(x.bloqueos || {}).length;
  return `${cabeza("Bloquear equipo y cartas")}
    ${ctx?.conCartas ? `<div class="mj-aviso-cartas"><span><strong>Cambio de cartas</strong><small>${ctx.mesa?.cambioCartas ? "Abierto: recuperar una carta es gratis." : "Cerrado: recuperar una carta cuesta Estrés."}</small></span><button type="button" class="mj-boton-fino" data-accion="cambio-cartas" aria-pressed="${!!ctx.mesa?.cambioCartas}">${ctx.mesa?.cambioCartas ? "Cerrarlo" : "Abrirlo"}</button></div>` : ""}
    <div class="mj-ficha">
      <nav class="mj-indice" aria-label="Jugadores">${todos.map(([id, x]) => `<button type="button" data-accion="ver-jugador" data-id="${escapar(id)}" aria-current="${id === elegida}"><span>${escapar(x.nombre)}</span>${n(x) ? `<small>${n(x)}</small>` : ""}</button>`).join("")}</nav>
      <section class="mj-ficha-hoja">${p ? `<h2>${escapar(p.nombre)}</h2>${cosas(p).map((c) => {
        const b = p.bloqueos?.[c.clave];
        return `<div class="mj-fila-hab quieta"><span><strong>${escapar(c.nombre)}</strong><small>${escapar(c.sub)}</small></span>${b ? `<span class="mj-tira" data-color="${escapar(b.color || "rojo")}">${escapar(b.motivo)}</span><button type="button" class="mj-boton-fino" data-accion="desbloquear" data-clave="${escapar(c.clave)}">${c.clave === "manos" ? "Soltar" : "Devolver"}</button>` : `<button type="button" class="mj-boton-fino" data-accion="bloquear" data-clave="${escapar(c.clave)}">Bloquear</button>`}</div>`;
      }).join("")}` : '<p class="mj-vacio">No hay personajes con jugador.</p>'}<p class="mj-error-mini" data-error role="alert"></p></section>
    </div>`;
}

async function guardar(clave, bloqueo) {
  const p = fichas[elegida];
  const bloqueos = { ...(p.bloqueos || {}) };
  if (bloqueo) bloqueos[clave] = bloqueo; else delete bloqueos[clave];
  const nombre = cosas(p).find((c) => c.clave === clave)?.nombre || clave;
  try {
    await updateDoc(doc(db, "personajes", elegida), { bloqueos, actualizado: serverTimestamp() });
    registrar({ personajeId: elegida, personajeNombre: p.nombre, jugadorUid: p.jugadorUid, autor: "DJ", texto: bloqueo ? `Bloqueado: ${nombre} (${bloqueo.motivo})` : `Vuelve a tener: ${nombre}` });
    cerrarDialogo();
  } catch { errorEnCapa("No se ha podido guardar."); }
}

function pedirMotivo(clave) {
  const c = cosas(fichas[elegida]).find((x) => x.clave === clave);
  abrirDialogo(`<h2>Bloquear ${escapar(clave === "manos" ? "las manos" : c.nombre)}</h2>
    <label class="mj-campo">Motivo, hasta ${PALABRAS} palabras<input id="mj-motivo" maxlength="40" value="${MOTIVOS[clave === "manos" ? "manos" : "otro"][0]}" autocomplete="off"></label><p class="mj-error-mini" id="mj-motivo-aviso" role="alert"></p>
    <div class="mj-fila-botones">${MOTIVOS[clave === "manos" ? "manos" : "otro"].map((m) => `<button type="button" class="mj-boton-fino" data-accion="motivo" data-motivo="${m}">${m}</button>`).join("")}</div>
    <fieldset class="mj-colores"><legend>Color de la tira</legend>${COLORES.map(([v, t], i) => `<label><input type="radio" name="mj-color" value="${v}" ${i ? "" : "checked"}><span class="mj-tira" data-color="${v}">${t}</span></label>`).join("")}</fieldset>
    <div class="mj-fila dos"><button type="button" class="mj-boton-fino si" data-accion="confirmar-bloqueo" data-clave="${escapar(clave)}">Bloquear</button><button type="button" class="mj-boton-fino" data-cerrar-dialogo>Cancelar</button></div>`);
  document.getElementById("mj-motivo")?.select();
}

export function elegirJugador(id) { elegida = id; }

registrarCapa("jugadoresDJ", {
  pintar,
  alAbrir: async () => {
    if (!dejar) dejar = onSnapshot(collection(db, "personajes"), (s) => { fichas = {}; s.forEach((d) => { fichas[d.id] = d.data(); }); refrescarCapa(); }, () => {});
    if (!bib) {
      const s = await getDocs(collection(db, "biblioteca")).catch(() => null);
      bib = {}; s?.forEach((d) => { bib[d.id] = d.data(); });
      refrescarCapa();
    }
  },
  acciones: {
    "ver-jugador": (b) => { elegida = b.dataset.id; refrescarCapa(); },
    "cambio-cartas": (b, ctx) => updateDoc(doc(db, "mesa", "estado"), { cambioCartas: !ctx.mesa?.cambioCartas }).catch(() => errorEnCapa("No se ha podido cambiar.")),
    bloquear: (b) => pedirMotivo(b.dataset.clave),
    motivo: (b) => { document.getElementById("mj-motivo").value = b.dataset.motivo; },
    desbloquear: (b) => guardar(b.dataset.clave, null),
    "confirmar-bloqueo": (b) => {
      const motivo = document.getElementById("mj-motivo").value.trim().replace(/\s+/g, " ");
      if (motivo.split(" ").length > PALABRAS) { document.getElementById("mj-motivo-aviso").textContent = `Son más de ${PALABRAS} palabras: acórtalo un poco.`; return; }
      guardar(b.dataset.clave, { motivo: motivo || "Bloqueado", color: document.querySelector('[name="mj-color"]:checked')?.value || "rojo" });
    }
  }
});

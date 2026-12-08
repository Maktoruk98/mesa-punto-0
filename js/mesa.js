// La Mesa compartida (mesa.html): el escenario de la partida, igual para todos.
// - Jugador: entra y sale, ve a los demás, tira dados y decide su Armadura (reutiliza mesa-jugador.js).
// - DJ: ve exactamente lo que ven los jugadores, sin nada secreto (sus tiradas ocultas no salen aquí),
//   y solo añade los botones del Miedo y el «Modo grabación». Lo demás se maneja desde la vista del DJ.
import { auth, db, DJ_UID } from "./firebase.js";
import {
  LATIDO_MS, MIEDO_MAX, pintarRejillaCartas, crearRastreador, fechaMs, htmlAdversarioPublico, htmlMiedo
} from "./mesa-comun.js";
import { iniciarMesaJugador, actualizarPersonajeMesa } from "./mesa-jugador.js";
import { iniciarVisor } from "./visor-tiradas.js";
import { vigilarVersion } from "./version.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc, collection, onSnapshot, setDoc, updateDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);

$("salir").addEventListener("click", async () => {
  await signOut(auth);
  window.location.replace("index.html");
});

function avisar(texto) { $("m-aviso").textContent = texto || ""; }

/* ---------- Jugador ---------- */

function iniciarJugador(uid) {
  document.querySelectorAll(".solo-dj").forEach((el) => el.classList.add("oculto"));
  iniciarMesaJugador(uid);

  let bib = {};
  let personaje = null;
  let personajeId = null;
  let usuario = "";
  let dejarFicha = null;
  const avisarMesa = () => actualizarPersonajeMesa({ personajeId, personaje, bib, usuario });

  onSnapshot(collection(db, "biblioteca"), (s) => {
    bib = {};
    s.forEach((d) => { bib[d.id] = d.data(); });
    avisarMesa();
  }, () => {});

  onSnapshot(doc(db, "usuarios", uid), (d) => {
    if (!d.exists()) return avisar("Tu usuario todavía no está preparado. Avisa a tu DJ.");
    const datos = d.data();
    usuario = datos.usuario || "";
    if (dejarFicha) { dejarFicha(); dejarFicha = null; }
    if (!datos.personajeActivo) {
      personaje = null; personajeId = null;
      avisarMesa();
      return avisar("Tu DJ todavía no te ha asignado personaje. Podrás entrar en cuanto lo haga.");
    }
    personajeId = datos.personajeActivo;
    dejarFicha = onSnapshot(doc(db, "personajes", personajeId), (f) => {
      if (!f.exists()) { personaje = null; avisarMesa(); return avisar("No se encuentra tu ficha. Avisa a tu DJ."); }
      personaje = f.data();
      avisar("");
      avisarMesa();
    }, () => avisar("No se ha podido cargar tu ficha. Avisa a tu DJ."));
  }, () => avisar("No se ha podido cargar tu información. Recarga la página."));
}

/* ---------- DJ ---------- */

function iniciarDJ() {
  document.body.classList.add("es-dj");
  $("jm-boton").classList.add("oculto");
  $("jm-tirar").classList.add("oculto");
  document.querySelectorAll(".solo-dj").forEach((el) => el.classList.remove("oculto"));
  const volver = $("m-volver");
  volver.href = "dj-nueva.html";
  volver.textContent = "Vista del DJ";

  let mesa = null;
  let presencias = {};
  let escena = {};
  let latido = null;
  const rastreador = crearRastreador();

  const presentes = () => Object.entries(presencias)
    .filter(([id, pr]) => pr.enMesa && rastreador.presente(id))
    .sort(([, a], [, b]) => fechaMs(a.entrada) - fechaMs(b.entrada));

  function pintar() {
    if (mesa === null) return;
    const abierta = !!mesa.abierta;
    const lista = abierta ? presentes() : [];
    $("jm-luz").classList.toggle("abierta", abierta);
    $("jm-titulo").textContent = abierta ? "La mesa está abierta" : "La mesa está cerrada";
    $("jm-sub").textContent = abierta
      ? `${lista.length} ${lista.length === 1 ? "jugador" : "jugadores"} · Ves lo mismo que ellos`
      : "Ábrela desde la vista del DJ, en Partida.";

    pintarRejillaCartas($("jm-rejilla"), lista.map(([id, pr]) => ({
      clave: id,
      carta: pr.carta || { nombre: pr.usuario || "?", recursos: {}, max: {} },
      propia: false
    })));

    const advs = abierta ? Object.entries(escena).map(([id, a]) => ({ id, ...a })).sort((a, b) => (a.orden || 0) - (b.orden || 0)) : [];
    $("jm-escena").classList.toggle("oculto", !advs.length);
    pintarRejillaCartas($("jm-adv"), advs.map((a) => ({ clave: a.id, adv: a, nombre: a.etiqueta || a.nombre })), {
      clase: "adv-mesa",
      html: htmlAdversarioPublico,
      medida: (e) => Math.round((1 - Number(e.adv.restante ?? 1)) * 1000),
      estado: (e) => (e.adv.derrotado ? "derrotado" : "activo")
    });

    $("jm-juego").classList.toggle("oculto", !abierta);
    $("jm-vacia").classList.toggle("oculto", abierta && lista.length > 0);
    $("jm-vacia").textContent = abierta
      ? "Todavía no ha entrado ningún jugador."
      : "La mesa está cerrada. Cuando la abras desde la vista del DJ, aquí verás la partida tal como la ven tus jugadores.";
    $("jm-miedo").classList.remove("oculto");
    $("jm-miedo").innerHTML = htmlMiedo(mesa.miedo);
  }

  // Si el DJ tiene la Mesa abierta, los jugadores le ven conectado.
  const latir = () => { if (mesa?.abierta) updateDoc(doc(db, "mesa", "estado"), { djLatido: serverTimestamp() }).catch(() => {}); };

  async function cambiarMiedo(delta) {
    const actual = Number(mesa?.miedo) || 0;
    const nuevo = Math.max(0, Math.min(MIEDO_MAX, actual + delta));
    if (nuevo === actual) return;
    try {
      await updateDoc(doc(db, "mesa", "estado"), { miedo: nuevo });
    } catch (e) {
      await setDoc(doc(db, "mesa", "estado"), { abierta: !!mesa?.abierta, miedo: nuevo }).catch(() => {});
    }
  }
  $("m-miedo-menos").addEventListener("click", () => cambiarMiedo(-1));
  $("m-miedo-mas").addEventListener("click", () => cambiarMiedo(1));

  // Modo grabación: esconde los botones del DJ para que OBS grabe solo la Mesa.
  $("m-grabar").addEventListener("click", (e) => {
    const activo = document.body.classList.toggle("grabando");
    e.currentTarget.setAttribute("aria-pressed", String(activo));
    e.currentTarget.textContent = activo ? "Salir del modo grabación" : "Modo grabación";
  });

  onSnapshot(doc(db, "mesa", "estado"), (d) => {
    mesa = d.exists() ? d.data({ serverTimestamps: "estimate" }) : { abierta: false };
    if (mesa.abierta && !latido) { latido = setInterval(latir, LATIDO_MS); latir(); }
    if (!mesa.abierta && latido) { clearInterval(latido); latido = null; }
    pintar();
  }, () => avisar("Firebase ha bloqueado el acceso a la mesa. Revisa las reglas."));

  onSnapshot(collection(db, "presencia"), (s) => {
    presencias = {};
    s.forEach((d) => {
      presencias[d.id] = d.data({ serverTimestamps: "estimate" });
      rastreador.anotar(d.id, presencias[d.id].latido);
    });
    pintar();
  }, () => {});

  onSnapshot(collection(db, "escena"), (s) => {
    escena = {};
    s.forEach((d) => { escena[d.id] = d.data(); });
    pintar();
  }, () => {});

  // Solo las tiradas públicas: las ocultas del DJ nunca salen en la Mesa.
  iniciarVisor({ esDJ: false, registro: "jm-registro" });
  setInterval(pintar, 10000);
}

let iniciado = false;
onAuthStateChanged(auth, (u) => {
  if (!u) return window.location.replace("index.html");
  if (iniciado) return;
  iniciado = true;
  if (u.uid === DJ_UID) iniciarDJ(); else iniciarJugador(u.uid);
});

vigilarVersion();

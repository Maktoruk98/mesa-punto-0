import {
  auth, db, firebaseConfig, DJ_UID,
  normalizarUsuario, usuarioAEmail, usuarioValido, escapar
} from "./firebase.js";
import { iniciarBiblioteca } from "./biblioteca.js";
import { iniciarAdversarios } from "./adversarios.js";
import { iniciarFichas } from "./fichas.js";
import { iniciarMesa } from "./mesa-dj.js";
import { vigilarVersion } from "./version.js";
import { iniciarEscena } from "./escena-dj.js";
import { iniciarTiradasDJ } from "./tirar-dj.js";
import { iniciarResolutor } from "./resolver-dj.js";
import { iniciarPuente } from "./puente.js";
import { iniciarMundo } from "./mundo.js";
import { iniciarMapa } from "./mapa.js";
import { iniciarVisor } from "./visor-tiradas.js";
import { iniciarEditores } from "./editor.js";
import { iniciarBuscador } from "./buscador.js";
import { iniciarEventos } from "./eventos.js";
import { iniciarNavegacion } from "./navegacion.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signOut, createUserWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, onSnapshot, setDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

iniciarEditores();

// Una segunda conexión a Firebase, solo para crear usuarios.
// Si se crearan con la conexión principal, el DJ perdería su sesión.
const appSecundaria = initializeApp(firebaseConfig, "creacion-usuarios");
const authSecundaria = getAuth(appSecundaria);

const lista = document.getElementById("lista");
const estado = document.getElementById("estado");
const formulario = document.getElementById("crear");
const campoUsuario = document.getElementById("nuevo-usuario");
const campoContrasena = document.getElementById("nueva-contrasena");
const errorCrear = document.getElementById("error-crear");
const avisoCrear = document.getElementById("aviso-crear");
const botonCrear = document.getElementById("boton-crear");

let usuarios = {};      // uid -> datos de usuarios/{uid}
let credenciales = {};  // uid -> datos de credenciales/{uid}
const visibles = new Set();

document.getElementById("salir").addEventListener("click", async () => {
  await signOut(auth);
  window.location.replace("../index.html");
});

// Pestañas del panel.
document.querySelector(".pestanas").addEventListener("click", (evento) => {
  const seccion = evento.target.closest("button")?.dataset.seccion;
  if (!seccion) return;
  document.querySelectorAll(".pestanas [data-seccion]").forEach((b) => {
    b.setAttribute("aria-selected", String(b.dataset.seccion === seccion));
  });
  document.querySelectorAll("[id^='seccion-']").forEach((s) => {
    s.classList.toggle("oculto", s.id !== `seccion-${seccion}`);
  });
});

let iniciado = false;
onAuthStateChanged(auth, (usuario) => {
  if (!usuario) return window.location.replace("../index.html");
  if (usuario.uid !== DJ_UID) return window.location.replace("../jugador.html");
  if (iniciado) return;
  iniciado = true;
  escuchar();
  iniciarPuente();
  iniciarMundo();
  iniciarMapa();
  iniciarBuscador();
  iniciarBiblioteca();
  iniciarAdversarios();
  iniciarFichas();
  iniciarMesa();
  iniciarEscena();
  iniciarEventos();
  iniciarTiradasDJ();
  iniciarResolutor();
  iniciarVisor({ esDJ: true, registro: "dj-registro" });
  iniciarNavegacion();
});

function avisoPermisos(e) {
  if (e.code === "permission-denied") {
    estado.textContent = "Firebase ha bloqueado el acceso. Comprueba que las reglas de firestore.rules están pegadas en la consola.";
  } else {
    estado.textContent = "No se han podido cargar los datos. Recarga la página.";
  }
}

function escuchar() {
  onSnapshot(collection(db, "usuarios"), (instantanea) => {
    usuarios = {};
    instantanea.forEach((d) => { usuarios[d.id] = d.data(); });
    pintar();
  }, avisoPermisos);
  onSnapshot(collection(db, "credenciales"), (instantanea) => {
    credenciales = {};
    instantanea.forEach((d) => { credenciales[d.id] = d.data(); });
    pintar();
  }, avisoPermisos);
}

function pintar() {
  const filas = Object.entries(usuarios)
    .filter(([uid]) => uid !== DJ_UID)
    .sort(([, a], [, b]) => (a.usuario || "").localeCompare(b.usuario || ""));
  if (!filas.length) {
    lista.innerHTML = '<tr><td colspan="5" class="suave">Todavía no hay jugadores. Crea el primero con el formulario.</td></tr>';
    return;
  }
  lista.innerHTML = filas.map(([uid, u]) => {
    const contrasena = credenciales[uid]?.contrasena ?? "—";
    const ver = visibles.has(uid);
    const archivados = (u.archivados || []).length;
    return `<tr>
      <td class="mono">${escapar(u.usuario)}</td>
      <td class="mono">${ver ? escapar(contrasena) : "••••••••"}</td>
      <td>${u.personajeActivo ? escapar(u.personajeActivoNombre || "Asignado") : '<span class="suave">Sin asignar</span>'}</td>
      <td class="suave">${archivados ? archivados : "—"}</td>
      <td><button class="pequeno fantasma" data-ver="${escapar(uid)}">${ver ? "Ocultar" : "Ver contraseña"}</button></td>
    </tr>`;
  }).join("");
}

lista.addEventListener("click", (evento) => {
  const uid = evento.target.closest("button")?.dataset.ver;
  if (!uid) return;
  if (visibles.has(uid)) visibles.delete(uid); else visibles.add(uid);
  pintar();
});

formulario.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  errorCrear.textContent = "";
  avisoCrear.textContent = "";
  const nombre = normalizarUsuario(campoUsuario.value);
  const contrasena = campoContrasena.value;

  if (!usuarioValido(nombre)) {
    errorCrear.textContent = "El usuario debe tener de 3 a 30 caracteres: letras sin tildes, números, punto, guion o guion bajo.";
    return;
  }
  if (contrasena.length < 6) {
    errorCrear.textContent = "La contraseña necesita al menos 6 caracteres.";
    return;
  }
  if (Object.values(usuarios).some((u) => u.usuario === nombre)) {
    errorCrear.textContent = "Ya existe un usuario con ese nombre.";
    return;
  }

  botonCrear.disabled = true;
  botonCrear.textContent = "Creando…";
  let uid;
  try {
    const credencial = await createUserWithEmailAndPassword(authSecundaria, usuarioAEmail(nombre), contrasena);
    uid = credencial.user.uid;
    await signOut(authSecundaria);
  } catch (e) {
    errorCrear.textContent = e.code === "auth/email-already-in-use"
      ? "Ya existe un usuario con ese nombre."
      : "No se ha podido crear el usuario. Inténtalo de nuevo.";
    botonCrear.disabled = false;
    botonCrear.textContent = "Crear usuario";
    return;
  }

  try {
    await setDoc(doc(db, "usuarios", uid), {
      usuario: nombre,
      rol: "jugador",
      personajeActivo: null,
      archivados: [],
      creado: serverTimestamp()
    });
    await setDoc(doc(db, "credenciales", uid), { usuario: nombre, contrasena });
    avisoCrear.textContent = `Usuario «${nombre}» creado. Pásale sus credenciales por privado.`;
    formulario.reset();
  } catch (e) {
    errorCrear.textContent = `El acceso de «${nombre}» se ha creado, pero no se han podido guardar sus datos. Revisa las reglas de Firestore y avísame.`;
  }
  botonCrear.disabled = false;
  botonCrear.textContent = "Crear usuario";
});

vigilarVersion();

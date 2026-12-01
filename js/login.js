import { auth, DJ_UID, usuarioAEmail } from "./firebase.js";
import {
  signInWithEmailAndPassword,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const formulario = document.getElementById("formulario");
const campoUsuario = document.getElementById("usuario");
const campoContrasena = document.getElementById("contrasena");
const error = document.getElementById("error");
const boton = document.getElementById("entrar");

function irSegunRol(usuario) {
  window.location.replace(usuario.uid === DJ_UID ? "dj.html" : "jugador.html");
}

// Si ya hay sesión abierta, entra directamente.
onAuthStateChanged(auth, (usuario) => {
  if (usuario) irSegunRol(usuario);
});

const MENSAJES = {
  "auth/invalid-credential": "Usuario o contraseña incorrectos.",
  "auth/invalid-login-credentials": "Usuario o contraseña incorrectos.",
  "auth/user-not-found": "Usuario o contraseña incorrectos.",
  "auth/wrong-password": "Usuario o contraseña incorrectos.",
  "auth/invalid-email": "Ese nombre de usuario no es válido.",
  "auth/too-many-requests": "Demasiados intentos. Espera un momento y vuelve a probar.",
  "auth/network-request-failed": "No hay conexión. Revisa tu internet."
};

formulario.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  error.textContent = "";
  const usuario = campoUsuario.value;
  const contrasena = campoContrasena.value;
  if (!usuario.trim() || !contrasena) {
    error.textContent = "Escribe tu usuario y tu contraseña.";
    return;
  }
  boton.disabled = true;
  boton.textContent = "Entrando…";
  try {
    const credencial = await signInWithEmailAndPassword(auth, usuarioAEmail(usuario), contrasena);
    irSegunRol(credencial.user);
  } catch (e) {
    error.textContent = MENSAJES[e.code] || "No se ha podido entrar. Inténtalo de nuevo.";
    boton.disabled = false;
    boton.textContent = "Entrar";
  }
});

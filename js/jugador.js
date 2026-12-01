import { auth, db, DJ_UID } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const saludo = document.getElementById("saludo");
const mensaje = document.getElementById("mensaje");

document.getElementById("salir").addEventListener("click", async () => {
  await signOut(auth);
  window.location.replace("index.html");
});

onAuthStateChanged(auth, (usuario) => {
  if (!usuario) return window.location.replace("index.html");
  if (usuario.uid === DJ_UID) return window.location.replace("dj.html");

  onSnapshot(doc(db, "usuarios", usuario.uid), (d) => {
    if (!d.exists()) {
      mensaje.textContent = "Tu usuario todavía no está preparado. Avisa a tu DJ.";
      return;
    }
    const datos = d.data();
    saludo.textContent = `Hola, ${datos.usuario}`;
    mensaje.textContent = datos.personajeActivo
      ? "Tu ficha estará aquí muy pronto."
      : "Tu DJ todavía no te ha asignado personaje. Aparecerá aquí en cuanto lo haga.";
  }, () => {
    mensaje.textContent = "No se ha podido cargar tu información. Recarga la página.";
  });
});

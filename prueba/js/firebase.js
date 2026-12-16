// Configuración común de Firebase para toda la Mesa Punto 0.
// Esta configuración no es secreta: la seguridad está en firestore.rules.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyBi9-fq2u_zlLNClbJlM4m0Zh10zWDuXO0",
  authDomain: "mesa-punto-0.firebaseapp.com",
  projectId: "mesa-punto-0",
  storageBucket: "mesa-punto-0.firebasestorage.app",
  messagingSenderId: "1095557551853",
  appId: "1:1095557551853:web:66dfcd76725337a6dedee4"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Cuenta del director de juego (Larry). Tiene que coincidir con firestore.rules.
export const DJ_UID = "vPECVhrTVFPxtmeDVfYb56vqzWx2";

// Firebase pide un correo; la plataforma añade este dominio por detrás.
// example.com está reservado para ejemplos: nunca se envía correo a nadie.
export const DOMINIO = "punto0.example.com";

export function normalizarUsuario(usuario) {
  return usuario.trim().toLowerCase();
}

export function usuarioAEmail(usuario) {
  const u = normalizarUsuario(usuario);
  return u.includes("@") ? u : `${u}@${DOMINIO}`;
}

// Letras, números, punto, guion y guion bajo; de 3 a 30 caracteres.
export function usuarioValido(usuario) {
  return /^[a-z0-9._-]{3,30}$/.test(usuario);
}

// Convierte el texto de una carta en HTML seguro.
// Admite **negrita**, _cursiva_ y líneas que empiezan por "- " como lista.
export function formatearTexto(texto) {
  const lineas = escapar(texto).split("\n");
  let html = "";
  let enLista = false;
  for (const linea of lineas) {
    const conFormato = linea
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[\s(])_(.+?)_(?=[\s.,;:)]|$)/g, "$1<em>$2</em>");
    const img = linea.trim().match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/);
    if (img) {
      if (enLista) { html += "</ul>"; enLista = false; }
      html += `<img class="img-texto" src="${img[2]}" alt="${img[1]}" loading="lazy">`;
      continue;
    }
    const titulo = linea.match(/^(#{2,3})\s+(.+)$/);
    if (titulo) {
      if (enLista) { html += "</ul>"; enLista = false; }
      html += titulo[1].length === 2 ? `<h4>${conFormato.replace(/^#{2}\s+/, "")}</h4>` : `<h5>${conFormato.replace(/^#{3}\s+/, "")}</h5>`;
      continue;
    }
    if (/^\s*-\s+/.test(linea)) {
      if (!enLista) { html += "<ul>"; enLista = true; }
      html += `<li>${conFormato.replace(/^\s*-\s+/, "")}</li>`;
    } else {
      if (enLista) { html += "</ul>"; enLista = false; }
      if (conFormato.trim()) html += `<p>${conFormato}</p>`;
    }
  }
  if (enLista) html += "</ul>";
  return html;
}

export function escapar(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

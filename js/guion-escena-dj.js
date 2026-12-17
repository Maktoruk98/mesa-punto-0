// Vista del DJ › Mesa: el Guion de la escena (dj/guion, solo el DJ) y la Escena que ven los jugadores
// (mesa/estado.escena y .ambiente). Son los mismos datos que las herramientas Guion y Escena de la Cabina.
import { auth, db, DJ_UID, escapar } from "./firebase.js";
import { htmlFoto } from "./foto-enemigo.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, onSnapshot, setDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const nuevoId = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let guion = [], mesa = {}, avisoGuion = "", avisoEscena = "", sucio = false;

const guardarGuion = () => setDoc(doc(db, "dj", "guion"), { pasos: guion }).catch(() => { avisoGuion = "No se ha podido guardar el guion."; pintarGuion(); });

function pintarGuion() {
  const z = $("dj-guion"); if (!z) return;
  const sig = guion.findIndex((p) => !p.hecho);
  z.innerHTML = `${guion.length ? `<ol style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px">${guion.map((p, i) => `
      <li style="display:flex;gap:8px;align-items:center;${p.hecho ? "opacity:.5;text-decoration:line-through" : ""}${i === sig ? "font-weight:700" : ""}">
        <input type="checkbox" data-marcar="${i}" ${p.hecho ? "checked" : ""} aria-label="Hecho: ${escapar(p.texto)}">
        <span style="flex:1">${i === sig ? "▶ " : ""}${escapar(p.texto)}</span>
        <button type="button" class="pequeno fantasma" data-quitar-paso="${i}" aria-label="Quitar ${escapar(p.texto)}">×</button></li>`).join("")}</ol>`
    : '<p class="suave" style="margin:0">Apunta lo que tiene que pasar en esta escena. Solo lo ves tú; en la Cabina el siguiente paso sale sobre la mesa.</p>'}
    <form data-form="paso" style="display:flex;gap:6px"><input name="texto" placeholder="Qué tiene que pasar…" aria-label="Nuevo paso" autocomplete="off" style="flex:1"><button type="submit" class="principal pequeno">Añadir</button></form>
    ${guion.length ? '<button type="button" class="pequeno fantasma" data-vaciar-guion>Empezar de cero</button>' : ""}
    ${avisoGuion ? `<p class="error" role="alert">${escapar(avisoGuion)}</p>` : ""}`;
}

function pintarEscena() {
  const z = $("dj-escena-form"); if (!z || sucio || z.contains(document.activeElement)) return;
  const esc = mesa.escena || {};
  z.innerHTML = `
    <label>Título<input name="titulo" value="${escapar(esc.titulo || "")}" placeholder="Callejón de Vía Hierro"></label>
    <label>Subtítulo<input name="sub" value="${escapar(esc.sub || "")}" placeholder="Escena 3 · Persecución"></label>
    <label>Ambiente (separado por comas)<input name="ambiente" value="${escapar((mesa.ambiente || []).join(", "))}" placeholder="Noche, Tensión alta"></label>
    ${htmlFoto('name="imagen"', esc.imagen || "", "Imagen de fondo", 1280)}
    <label>Lo que narras<textarea name="texto" rows="3" placeholder="Dos matones os cierran el paso…">${escapar(esc.texto || "")}</textarea></label>
    <div><button type="submit" class="principal pequeno">Mostrar en la Mesa</button> <span class="suave" role="status" style="font-size:13px">${escapar(avisoEscena)}</span></div>`;
}

function enlazar() {
  const g = $("dj-guion");
  g.addEventListener("change", (e) => { const i = e.target.dataset.marcar; if (i !== undefined) { guion[Number(i)].hecho = e.target.checked; pintarGuion(); guardarGuion(); } });
  g.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.quitarPaso !== undefined) { guion.splice(Number(b.dataset.quitarPaso), 1); pintarGuion(); guardarGuion(); }
    else if (b.hasAttribute("data-vaciar-guion")) {
      if (b.dataset.seguro) { guion = []; pintarGuion(); guardarGuion(); } else { b.dataset.seguro = "1"; b.textContent = "¿Seguro? Se borra entero"; }
    }
  });
  g.addEventListener("submit", (e) => {
    e.preventDefault();
    const t = e.target.elements.texto.value.trim(); if (!t) return;
    guion.push({ id: nuevoId(), texto: t, hecho: false }); avisoGuion = ""; pintarGuion(); guardarGuion();
    $("dj-guion").querySelector('[name="texto"]')?.focus();
  });
  $("dj-escena-form").addEventListener("input", () => { sucio = true; });
  $("dj-escena-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await setDoc(doc(db, "mesa", "estado"), {
        escena: { titulo: String(f.get("titulo")).trim(), sub: String(f.get("sub")).trim(), imagen: String(f.get("imagen") || "").trim(), texto: String(f.get("texto")).trim() },
        ambiente: String(f.get("ambiente")).split(",").map((x) => x.trim()).filter(Boolean)
      }, { merge: true });
      avisoEscena = "Ya la ven los jugadores.";
    } catch { avisoEscena = "No se ha podido guardar."; }
    sucio = false; document.activeElement?.blur(); pintarEscena();
  });
}

let iniciado = false;
onAuthStateChanged(auth, (u) => {
  if (!u || u.uid !== DJ_UID || iniciado || !$("dj-guion")) return;
  iniciado = true;
  enlazar();
  onSnapshot(doc(db, "dj", "guion"), (s) => { if (s.metadata.hasPendingWrites) return; guion = (s.exists() && s.data().pasos) || []; if (!$("dj-guion").contains(document.activeElement) || document.activeElement.type === "checkbox") pintarGuion(); }, () => {});
  onSnapshot(doc(db, "mesa", "estado"), (s) => { mesa = s.exists() ? s.data() : {}; pintarEscena(); }, () => {});
  pintarGuion(); pintarEscena();
});

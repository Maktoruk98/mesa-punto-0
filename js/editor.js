// Barra de formato para las cajas de texto largas.
// Cualquier <textarea data-formato> recibe encima una barra con Negrita, Cursiva, Lista,
// Imagen y Vista previa. El texto se guarda con marcas sencillas (**negrita**, _cursiva_,
// "- " para listas, ![descripción](enlace) para imágenes) que luego pinta formatearTexto.
import { formatearTexto } from "./firebase.js";

const BARRA = `
  <div class="barra-formato" role="toolbar" aria-label="Formato del texto">
    <button type="button" class="pequeno" data-fmt="negrita" title="Negrita (Ctrl+B)"><strong>N</strong></button>
    <button type="button" class="pequeno" data-fmt="cursiva" title="Cursiva (Ctrl+I)"><em>K</em></button>
    <button type="button" class="pequeno" data-fmt="lista" title="Lista con viñetas">• Lista</button>
    <button type="button" class="pequeno" data-fmt="imagen" title="Imagen desde un enlace">Imagen</button>
    <button type="button" class="pequeno" data-fmt="vista" aria-pressed="false" title="Ver cómo quedará">Vista previa</button>
  </div>`;

function avisar(t) {
  t.dispatchEvent(new Event("input", { bubbles: true }));
  const previa = t.closest(".editor")?.querySelector(".vista-previa");
  if (previa && !previa.classList.contains("oculto")) previa.innerHTML = formatearTexto(t.value) || '<p class="suave">Sin texto.</p>';
}

// Envuelve la selección con una marca (** o _). Sin selección, deja el cursor en medio.
function envolver(t, marca) {
  let { selectionStart: a, selectionEnd: b, value: v } = t;
  while (a < b && /\s/.test(v[a])) a++;
  while (b > a && /\s/.test(v[b - 1])) b--;
  const sel = v.slice(a, b);
  if (sel.startsWith(marca) && sel.endsWith(marca) && sel.length >= marca.length * 2) {
    t.setRangeText(sel.slice(marca.length, sel.length - marca.length), a, b, "select");
  } else {
    t.setRangeText(`${marca}${sel}${marca}`, a, b, "end");
    if (!sel) t.setSelectionRange(a + marca.length, a + marca.length);
    else t.setSelectionRange(a, a + sel.length + marca.length * 2);
  }
}

// Pone o quita "- " al principio de cada línea seleccionada.
function lista(t) {
  const v = t.value;
  const a = v.lastIndexOf("\n", t.selectionStart - 1) + 1;
  let b = v.indexOf("\n", Math.max(t.selectionEnd - (t.selectionEnd > t.selectionStart && v[t.selectionEnd - 1] === "\n" ? 1 : 0), t.selectionStart));
  if (b === -1) b = v.length;
  const lineas = v.slice(a, b).split("\n");
  const todas = lineas.every((l) => /^\s*-\s+/.test(l) || !l.trim());
  const nuevas = lineas.map((l) => (!l.trim() ? l : todas ? l.replace(/^\s*-\s+/, "") : `- ${l}`)).join("\n");
  t.setRangeText(nuevas, a, b, "end");
}

function imagen(t) {
  const v = t.value;
  const p = t.selectionEnd;
  const antes = p > 0 && v[p - 1] !== "\n" ? "\n" : "";
  const despues = p < v.length && v[p] !== "\n" ? "\n" : "";
  const marca = "pega aquí el enlace";
  const texto = `${antes}![imagen](${marca})${despues}`;
  t.setRangeText(texto, p, p, "end");
  const i = t.value.indexOf(marca, p);
  t.setSelectionRange(i, i + marca.length);
}

function aplicar(t, accion) {
  t.focus();
  if (accion === "negrita") envolver(t, "**");
  else if (accion === "cursiva") envolver(t, "_");
  else if (accion === "lista") lista(t);
  else if (accion === "imagen") imagen(t);
  avisar(t);
}

function preparar(raiz) {
  raiz.querySelectorAll?.("textarea[data-formato]:not([data-con-barra])").forEach((t) => {
    t.dataset.conBarra = "1";
    const caja = document.createElement("div");
    caja.className = "editor";
    t.replaceWith(caja);
    caja.insertAdjacentHTML("afterbegin", BARRA);
    caja.append(t);
    caja.insertAdjacentHTML("beforeend", '<div class="vista-carta vista-previa oculto" aria-live="polite"></div>');
    requestAnimationFrame(() => crecer(t));
  });
}

// La caja crece con el texto para que se vea entero.
function crecer(t) {
  if (!t.isConnected) return;
  t.style.height = "auto";
  if (!t.offsetParent) { t.style.height = ""; return; } // oculto: se mide al enseñarlo (crecerVisibles)
  t.style.height = `${t.scrollHeight + 2}px`;
}

// Al enseñar una parte que estaba oculta.
export function crecerVisibles(raiz) { raiz.querySelectorAll("textarea[data-con-barra]").forEach(crecer); }

let iniciado = false;
export function iniciarEditores() {
  if (iniciado) return;
  iniciado = true;
  preparar(document);
  new MutationObserver((cambios) => {
    for (const c of cambios) for (const n of c.addedNodes) if (n.nodeType === 1) preparar(n.matches?.("textarea") ? n.parentNode : n);
  }).observe(document.body, { childList: true, subtree: true });

  document.addEventListener("mousedown", (e) => { if (e.target.closest("[data-fmt]")) e.preventDefault(); });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-fmt]");
    if (!b) return;
    e.preventDefault();
    const caja = b.closest(".editor");
    const t = caja.querySelector("textarea");
    if (b.dataset.fmt === "vista") {
      const previa = caja.querySelector(".vista-previa");
      const ver = previa.classList.toggle("oculto") === false;
      b.setAttribute("aria-pressed", String(ver));
      if (ver) previa.innerHTML = formatearTexto(t.value) || '<p class="suave">Sin texto.</p>';
      return;
    }
    aplicar(t, b.dataset.fmt);
  });
  document.addEventListener("keydown", (e) => {
    const t = e.target;
    if (!(e.ctrlKey || e.metaKey) || !t.matches?.("textarea[data-con-barra]")) return;
    const k = e.key.toLowerCase();
    if (k === "b") { e.preventDefault(); aplicar(t, "negrita"); }
    else if (k === "i") { e.preventDefault(); aplicar(t, "cursiva"); }
  });
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (!t.matches?.("textarea[data-con-barra]")) return;
    crecer(t);
    const previa = t.closest(".editor")?.querySelector(".vista-previa");
    if (previa && !previa.classList.contains("oculto")) previa.innerHTML = formatearTexto(t.value) || '<p class="suave">Sin texto.</p>';
  });
}

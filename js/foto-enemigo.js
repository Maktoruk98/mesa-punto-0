// Foto de un enemigo (o de un objeto del botín): el DJ elige una imagen de su ordenador, se reduce y se guarda
// dentro de la propia ficha (en Firestore), así sale en la Mesa sin subir nada a mano.
import { escapar } from "./firebase.js";

const LADO = 400;      // píxeles del lado más largo
const CALIDAD = 0.8;

// attr: 'id="a-retrato"' o 'name="retrato"', según cómo lea el formulario el valor.
export function htmlFoto(attr, valor, etiqueta = "Foto para la Mesa", lado = LADO) {
  return `<div class="foto-enemigo" data-lado="${lado}" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
    <img data-foto-vista src="${escapar(valor || "")}" alt="" style="width:72px;height:72px;object-fit:contain;border-radius:10px;background:#0003;${valor ? "" : "display:none"}">
    <input type="hidden" ${attr} value="${escapar(valor || "")}">
    <label class="pequeno" style="cursor:pointer">${etiqueta}<input type="file" accept="image/*" data-foto-archivo style="display:block"></label>
    <button type="button" class="pequeno fantasma" data-foto-borrar ${valor ? "" : "hidden"}>Quitar foto</button>
    <span class="suave" data-foto-aviso style="font-size:12px"></span>
  </div>`;
}

async function reducir(archivo, lado = LADO) {
  const img = await createImageBitmap(archivo);
  const k = Math.min(1, lado / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  let url = c.toDataURL("image/webp", CALIDAD);
  if (!url.startsWith("data:image/webp")) url = c.toDataURL("image/png");
  return url;
}

function poner(caja, url) {
  const oculto = caja.querySelector('input[type="hidden"]');
  oculto.value = url;
  oculto.dispatchEvent(new Event("input", { bubbles: true }));
  const v = caja.querySelector("[data-foto-vista]");
  v.src = url; v.style.display = url ? "" : "none";
  caja.querySelector("[data-foto-borrar]").hidden = !url;
}

document.addEventListener("change", async (e) => {
  const i = e.target.closest("[data-foto-archivo]");
  if (!i || !i.files[0]) return;
  const caja = i.closest(".foto-enemigo");
  const aviso = caja.querySelector("[data-foto-aviso]");
  aviso.textContent = "Preparando la foto…";
  try { poner(caja, await reducir(i.files[0], Number(caja.dataset.lado) || LADO)); aviso.textContent = caja.dataset.solo ? "" : "Lista. Pulsa Guardar para quedártela."; }
  catch { aviso.textContent = "No se ha podido leer esa imagen."; }
  i.value = "";
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-foto-borrar]");
  if (!b) return;
  const caja = b.closest(".foto-enemigo");
  poner(caja, "");
  caja.querySelector("[data-foto-aviso]").textContent = "Pulsa Guardar para quitarla.";
});

// Aviso de versión nueva. GitHub Pages guarda los archivos en caché unos minutos:
// si la web se ha actualizado y este navegador aún tiene la versión anterior, se avisa
// para recargar (Ctrl+F5), así nadie juega con un código viejo.
export const VERSION = "2026-12-18.10";

let avisado = false;

async function comprobar() {
  if (avisado) return;
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return;
    const { version } = await r.json();
    if (version && version !== VERSION) mostrarAviso();
  } catch (e) { /* sin conexión: ya se comprobará luego */ }
}

function mostrarAviso() {
  avisado = true;
  const caja = document.createElement("div");
  caja.className = "aviso-version";
  caja.setAttribute("role", "status");
  caja.innerHTML = `<span>Hay una versión nueva de la web. Pulsa <strong>Ctrl+F5</strong> para actualizarla.</span>
    <button type="button" class="pequeno principal">Recargar</button>`;
  caja.querySelector("button").addEventListener("click", () => window.location.reload());
  document.body.append(caja);
}

export function vigilarVersion() {
  comprobar();
  setInterval(comprobar, 3 * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") comprobar(); });
}

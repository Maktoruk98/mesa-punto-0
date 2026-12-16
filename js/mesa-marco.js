// Las dos piezas dibujadas de La Mesa: el aro de Vida de los medallones y el marco de tu personaje.

const PI2 = Math.PI * 2;
const punto = (r, a) => `${(50 + r * Math.sin(a)).toFixed(2)} ${(50 - r * Math.cos(a)).toFixed(2)}`;
const arco = (r, de, a) => `M${punto(r, de)}A${r} ${r} 0 ${a - de > Math.PI ? 1 : 0} 1 ${punto(r, a)}`;

// Un tramo encendido lleva encima un filamento más claro, como un tubo de luz.
const luz = (d, encendido) => (encendido ? `<path class="lleno" d="${d}"/><path class="nucleo" d="${d}"/>` : `<path d="${d}"/>`);

// Aro de Vida. Con `max`, un tramo por casilla (lo que queda, encendido).
// Sin `max`, un arco continuo con la parte que queda de 0 a 1, para no dar números.
export function aroVida(valor, max) {
  const r = 44.5; // el centro del canal del aro de metal
  const parte = max ? valor / max : valor;
  const nivel = parte <= 0 ? "nada" : parte <= 1 / 3 ? "baja" : parte <= 2 / 3 ? "media" : "alta";
  let trazos = "";
  if (max) {
    const paso = PI2 / max, hueco = Math.min(0.14, paso * 0.22);
    for (let i = 0; i < max; i++) trazos += luz(arco(r, i * paso + hueco / 2, (i + 1) * paso - hueco / 2), i < valor);
  } else {
    trazos = `<circle cx="50" cy="50" r="${r}"/>`;
    if (parte >= 0.999) trazos += `<circle class="lleno" cx="50" cy="50" r="${r}"/><circle class="nucleo" cx="50" cy="50" r="${r}"/>`;
    else if (parte > 0) trazos += luz(arco(r, 0, PI2 * parte), true);
  }
  return `<svg class="mj-aro ${nivel}" viewBox="0 0 100 100" aria-hidden="true">${trazos}</svg>`;
}

// Marco de tu personaje: rodea el retrato, sigue recto sobre los recursos y baja en curva hasta la
// barra de herramientas. Va como una línea de metro, con una parada en cada cambio de tramo.
// Se calcula con las medidas reales, así que se adapta a cualquier ancho.
export function dibujarMarco(hud) {
  const svg = hud.querySelector(".mj-marco");
  const yo = hud.querySelector(".mj-yo .mj-medalla");
  const recursos = hud.querySelector(".mj-recursos");
  const barra = hud.querySelector(".mj-herramientas");
  if (!svg || !yo || !recursos || !hud.offsetWidth || getComputedStyle(svg).display === "none") return;
  const caja = hud.getBoundingClientRect();
  const rel = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - caja.left, y: r.top - caja.top, w: r.width, h: r.height }; };
  const W = caja.width, H = caja.height;
  const m = rel(yo), re = rel(recursos), b = rel(barra);
  const clave = [W, H, m.x, m.y, m.w, re.x, re.y, re.w, b.x, b.y].map(Math.round).join();
  if (svg.dataset.clave === clave) return;
  svg.dataset.clave = clave;

  const cx = m.x + m.w / 2, cy = m.y + m.h / 2, R = m.w / 2 + 10;
  const yAlto = Math.max(re.y - 12, cy - R + 14);       // sobre los recursos
  const yBajo = b.y - 12;                               // sobre las herramientas
  const xFin = re.x + re.w + 14;                        // donde empieza a bajar
  const caida = Math.max(40, Math.min(72, b.x - xFin + 10));
  const xCirc = cx + Math.sqrt(Math.max(0, R * R - (yAlto - cy) ** 2));
  const yIzq = cy + R * 0.5, xIzq = cx - Math.sqrt(R * R - (yIzq - cy) ** 2);
  const borde = `M0 ${yIzq + 18}L${xIzq} ${yIzq}A${R} ${R} 0 0 1 ${xCirc} ${yAlto}H${xFin}C${xFin + caida * 0.55} ${yAlto} ${xFin + caida * 0.45} ${yBajo} ${xFin + caida} ${yBajo}H${W}`;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.querySelector(".relleno").setAttribute("d", `${borde}V${H}H0Z`);
  svg.querySelectorAll(".linea, .sombra, .canto, .filo, .halo").forEach((x) => x.setAttribute("d", borde));
  const cristal = hud.querySelector(".mj-hud-cristal");
  if (cristal) cristal.style.clipPath = `path("${borde}V${H}H0Z")`;
  svg.querySelector(".paradas").innerHTML = [[xCirc, yAlto], [xFin, yAlto], [xFin + caida, yBajo]]
    .map(([x, y]) => `<image href="img/mesa/remache.webp" x="${x - 11}" y="${y - 11}" width="22" height="22"/>`).join("");
  hud.style.setProperty("--borde-barra", `${H - yBajo}px`);
}

// Manual de Punto 0: «Lo esencial» (fichas ilustradas con juguetes) y «El libro» (las guías completas, con índice y buscador).
// Se usa en la Vista del DJ (secciones #seccion-manual y #seccion-libro) y en la Cabina (capa «Manual», ver cabina-manual.js).
// Todo se maneja con atributos data-man y un único escuchador en document, así funciona igual en las dos páginas.

import { VERSION } from "./version.js";
import {
  FICHAS, TEMAS, IMG, ficha, TIPOS_ENEMIGO, PASOS_CREAR, PUNTOS_HOJA, MOVIMIENTOS_DJ, ALCANCES, RASGOS_DIF, NIVELES_DIF
} from "./manual-fichas.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sinTildes = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const quitarHtml = (s) => String(s || "").replace(/<[^>]+>/g, " ");
const azar = (n) => 1 + Math.floor(Math.random() * n);
const quieto = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/* ---------- estado (uno por sitio: "vista" o "cabina") ---------- */
const estados = {};
const est = (raiz) => (estados[raiz] ||= { vista: "portada", carta: "", tema: "todos", q: "" });
// Juguetes: compartidos, así lo que tocas en la Vista sigue igual en la Cabina.
const J = {
  dados: { rasgo: 1, exp: false, ventaja: 0, dif: 12, tirando: false, r: null },
  dano: { mayor: 7, severo: 14, dano: 10, armadura: false },
  alcance: 2,
  cuenta: { tipo: "normal", inicio: 6, valor: 6, ultimo: "" },
  combate: { pj: 4, aj: {}, n: {} },
  dif: { rasgo: "agilidad", nivel: 15 },
  d20: { atk: 1, evasion: 10, ventaja: 0, tirando: false, r: null },
  mov: { tipo: "", i: -1 },
  muerte: { abierta: "", tirando: false, r: null },
  crear: 0,
  hoja: 0,
  tipo: 0
};

/* ---------- El libro (se carga la primera vez) ---------- */
let libro = null, cargando = null;
function cargarLibro() {
  if (libro || cargando) return cargando;
  cargando = fetch(`datos/manual-libro.json?v=${VERSION}`).then((r) => r.json()).then((d) => {
    libro = d;
    // Lista plana de subapartados para buscar.
    libro.planos = [];
    for (const c of d.capitulos) for (const a of c.apartados) a.subs.forEach((s, i) => {
      const texto = s.bloques.map((b) => b.t === "tabla" ? b.filas.flat().join(" ") : `${b.k || ""} ${b.x || ""}`).join(" ");
      libro.planos.push({ cap: c, ap: a, i, titulo: s.titulo || a.titulo, buscable: sinTildes(`${a.titulo} ${s.titulo} ${texto}`) });
    });
    repintarTodo();
  }).catch(() => { cargando = null; });
  return cargando;
}

/* ===================================================================== */
/*                               LO ESENCIAL                             */
/* ===================================================================== */

export function htmlManual(raiz = "vista") {
  cargarLibro();
  return `<div class="man man-${raiz}" data-man-raiz="${raiz}">
    <div class="man-barra">
      <label class="man-buscar"><span aria-hidden="true">🔎</span><input type="search" data-man="buscar" placeholder="¿Qué quieres saber? (daño, miedo, descanso…)" value="${esc(est(raiz).q)}" aria-label="Buscar en el manual"></label>
      <div class="man-temas" role="group" aria-label="Temas">${[["todos", "Todo"], ...Object.entries(TEMAS).map(([k, t]) => [k, t.t])].map(([k, t]) =>
        `<button type="button" data-man="tema" data-v="${k}" aria-pressed="${est(raiz).tema === k}">${t}</button>`).join("")}</div>
    </div>
    <div class="man-cuerpo" data-man-cuerpo>${htmlCuerpo(raiz)}</div>
  </div>`;
}

function htmlCuerpo(raiz) {
  const e = est(raiz);
  if (e.q.trim()) return htmlBusqueda(raiz);
  if (e.vista === "carta") return htmlCarta(raiz, FICHAS.find((f) => f.id === e.carta) || FICHAS[0]);
  if (e.vista === "libro-sub") return htmlSubSuelto(raiz);
  return htmlPortada(raiz);
}

function htmlPortada(raiz) {
  const e = est(raiz);
  const temas = Object.entries(TEMAS).filter(([k]) => e.tema === "todos" || e.tema === k);
  return `${raiz === "vista" && e.tema === "todos" ? `<div class="man-hola">
      <div class="man-hola-fichas">${ficha("esperanza", "flota")}${ficha("vida", "flota d2")}${ficha("estres", "flota d3")}${ficha("armadura", "flota d4")}<img class="man-tok flota d5 miedo" src="${IMG.miedo}" alt=""></div>
      <div><h2>El manual, fácil</h2><p>Cada tarjeta explica una regla en un minuto. Muchas traen un juguete para probarla: dados, calculadoras, dibujos… Si quieres todo el detalle, está en <a href="#libro" class="man-enlace">El libro</a>.</p></div>
    </div>` : ""}
    ${temas.map(([k, t]) => `<section class="man-tema" style="--c1:${t.c1};--c2:${t.c2}">
      <header><h3>${t.t}</h3><p>${t.sub}</p></header>
      <div class="man-tarjetas">${FICHAS.filter((f) => f.tema === k).map((f, i) => `
        <button type="button" class="man-tarjeta" data-man="abrir" data-v="${f.id}" style="--d:${i * 40}ms">
          <span class="man-tarjeta-ico">${f.icono}</span>
          <span class="man-tarjeta-t">${esc(f.titulo)}</span>
          <span class="man-tarjeta-f">${esc(f.frase)}</span>
          ${f.juguete ? '<span class="man-tarjeta-jug">Con juguete ✦</span>' : ""}
        </button>`).join("")}</div>
    </section>`).join("")}`;
}

function htmlCarta(raiz, f) {
  const lista = FICHAS;
  const i = lista.indexOf(f);
  const t = TEMAS[f.tema];
  const ant = lista[i - 1], sig = lista[i + 1];
  return `<article class="man-carta" style="--c1:${t.c1};--c2:${t.c2}">
    <nav class="man-carta-nav">
      <button type="button" class="pequeno" data-man="portada">← Todas las tarjetas</button>
      <span class="man-carta-tema">${t.t}</span>
      <span style="flex:1"></span>
      <button type="button" class="pequeno" data-man="abrir" data-v="${ant?.id || ""}" ${ant ? "" : "disabled"} aria-label="Tarjeta anterior">‹ ${ant ? esc(ant.titulo) : ""}</button>
      <button type="button" class="pequeno" data-man="abrir" data-v="${sig?.id || ""}" ${sig ? "" : "disabled"} aria-label="Tarjeta siguiente">${sig ? esc(sig.titulo) : ""} ›</button>
    </nav>
    <header class="man-carta-cab">
      <span class="man-carta-ico">${f.icono}</span>
      <div><h2>${esc(f.titulo)}</h2><p class="man-frase">${esc(f.frase)}</p></div>
    </header>
    <div class="man-carta-cuerpo${f.juguete && f.cuerpo ? " con-juguete" : ""}">
      ${f.cuerpo ? `<div class="man-texto">${f.cuerpo}</div>` : ""}
      ${f.juguete ? `<div class="man-juguete" data-man-juguete="${f.juguete}">${htmlJuguete(f.juguete)}</div>` : ""}
    </div>
    ${f.libro ? `<p class="man-mas"><button type="button" class="man-enlace" data-man="al-libro" data-v="${esc(f.libro)}">📖 Leer todo el detalle en El libro</button></p>` : ""}
  </article>`;
}

/* ---------- búsqueda: tarjetas + libro ---------- */
function htmlBusqueda(raiz) {
  const q = sinTildes(est(raiz).q.trim());
  const palabras = q.split(/\s+/).filter(Boolean);
  const cumple = (t) => palabras.every((p) => t.includes(p));
  const tarjetas = FICHAS.filter((f) => cumple(sinTildes(`${f.titulo} ${f.frase} ${quitarHtml(f.cuerpo)}`)));
  const subs = libro ? libro.planos.filter((p) => cumple(p.buscable)).slice(0, 30) : [];
  return `${tarjetas.length ? `<p class="man-sub">Tarjetas</p><div class="man-tarjetas">${tarjetas.map((f) => `
      <button type="button" class="man-tarjeta" data-man="abrir" data-v="${f.id}" style="--c1:${TEMAS[f.tema].c1};--c2:${TEMAS[f.tema].c2}">
        <span class="man-tarjeta-ico">${f.icono}</span><span class="man-tarjeta-t">${esc(f.titulo)}</span><span class="man-tarjeta-f">${esc(f.frase)}</span></button>`).join("")}</div>` : ""}
    <p class="man-sub">En El libro</p>
    ${!libro ? '<p class="suave">Cargando el libro…</p>' : subs.length ? `<ul class="man-resultados-libro">${subs.map((p) => `
      <li><button type="button" data-man="sub" data-v="${esc(p.ap.id)}" data-i="${p.i}"><b>${esc(p.titulo)}</b><small>${esc(p.cap.titulo)} › ${esc(p.ap.titulo)}</small><span>${trozo(p, palabras)}</span></button></li>`).join("")}</ul>`
      : '<p class="suave">Nada en el libro con esas palabras.</p>'}`;
}
function trozo(p, palabras) {
  const s = p.ap.subs[p.i];
  const texto = s.bloques.map((b) => b.t === "tabla" ? b.filas.flat().join(" · ") : `${b.k ? `${b.k}: ` : ""}${b.x}`).join(" ");
  const pos = sinTildes(texto).indexOf(palabras[0] || "");
  const ini = Math.max(0, pos - 60);
  return marcar(`${ini ? "…" : ""}${texto.slice(ini, ini + 180)}…`, palabras);
}
function marcar(texto, palabras) {
  let h = esc(texto);
  for (const p of palabras) {
    if (p.length < 2) continue;
    const norm = sinTildes(h);
    let out = "", i = 0, j;
    while ((j = norm.indexOf(p, i)) >= 0) { out += h.slice(i, j) + `<mark>${h.slice(j, j + p.length)}</mark>`; i = j + p.length; }
    h = out + h.slice(i);
  }
  return h;
}
// En la Cabina, un subapartado del libro se abre ahí mismo.
function htmlSubSuelto(raiz) {
  const e = est(raiz);
  const ap = libro?.capitulos.flatMap((c) => c.apartados).find((a) => a.id === e.ap);
  if (!ap) return htmlPortada(raiz);
  return `<article class="man-carta"><nav class="man-carta-nav"><button type="button" class="pequeno" data-man="portada">← Volver</button></nav>
    <div class="man-libro-texto">${htmlSub(ap.subs[e.i] || ap.subs[0], ap.titulo)}</div></article>`;
}

/* ===================================================================== */
/*                                JUGUETES                               */
/* ===================================================================== */

function htmlJuguete(id) {
  const f = { dados: jDados, dano: jDano, alcances: jAlcances, cuenta: jCuenta, combate: jCombate, dificultad: jDificultad, d20: jD20,
    movimientos: jMovimientos, muerte: jMuerte, crear: jCrear, hoja: jHoja, tipos: jTipos, "ficha-enemigo": jFichaEnemigo }[id];
  return f ? f() : "";
}

/* --- dados de Dualidad --- */
const caraD12 = (n, cls, rodando) => `<span class="man-dado d12 ${cls}${rodando ? " rodando" : " cae"}"><svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="50,3 93,28 93,72 50,97 7,72 7,28"/></svg><b>${n}</b></span>`;
const caraD6 = (n, cls, rodando) => `<span class="man-dado d6 ${cls}${rodando ? " rodando" : " cae"}"><svg viewBox="0 0 100 100" aria-hidden="true"><rect x="8" y="8" width="84" height="84" rx="18"/></svg><b>${n}</b></span>`;
const RESULTADOS = {
  critico: ["¡Crítico!", "«Sí, y además…»", "Éxito pase lo que pase. +1 Esperanza, quitas 1 Estrés y, si era un ataque, daño extra.", "esperanza"],
  "exito-esp": ["Éxito con Esperanza", "«Sí, y…»", "Lo consigues y ganas 1 Esperanza.", "esperanza"],
  "exito-mie": ["Éxito con Miedo", "«Sí, pero…»", "Lo consigues, pero hay un coste. El DJ gana 1 Miedo.", "miedo"],
  "fallo-esp": ["Fallo con Esperanza", "«No, pero…»", "No sale como querías, pero ganas 1 Esperanza.", "esperanza"],
  "fallo-mie": ["Fallo con Miedo", "«No, y encima…»", "Sale mal de verdad. El DJ gana 1 Miedo y hace un movimiento duro.", "miedo"]
};
function jDados() {
  const d = J.dados;
  const r = d.r;
  const rod = d.tirando;
  const n = (v) => (rod ? azar(12) : v ?? "?");
  return `<div class="man-j-dados">
    <div class="man-controles">
      <label>Rasgo<select data-man="dados-rasgo">${[-1, 0, 1, 2, 3, 4].map((v) => `<option value="${v}" ${v === d.rasgo ? "selected" : ""}>${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}</option>`).join("")}</select></label>
      <label>Dificultad<input type="number" min="1" max="40" value="${d.dif}" data-man="dados-dif"></label>
      <label class="man-check"><input type="checkbox" data-man="dados-exp" ${d.exp ? "checked" : ""}> Experiencia +2 ${ficha("esperanza")}</label>
      <div class="man-seg" role="group" aria-label="Ventaja">${[[-1, "Desventaja"], [0, "Normal"], [1, "Ventaja"]].map(([v, t]) => `<button type="button" data-man="dados-ventaja" data-v="${v}" aria-pressed="${d.ventaja === v}">${t}</button>`).join("")}</div>
    </div>
    <div class="man-mesa-dados">
      <div class="man-dado-col">${caraD12(n(r?.esp), "esp", rod)}<small>Esperanza</small></div>
      <div class="man-dado-col">${caraD12(n(r?.mie), "mie", rod)}<small>Miedo</small></div>
      ${d.ventaja ? `<div class="man-dado-col">${caraD6(rod ? azar(6) : r?.d6 ?? "?", d.ventaja > 0 ? "ven" : "des", rod)}<small>${d.ventaja > 0 ? "+ ventaja" : "− desventaja"}</small></div>` : ""}
    </div>
    <button type="button" class="principal man-tirar" data-man="dados-tirar" ${rod ? "disabled" : ""}>🎲 ¡Tirar!</button>
    ${r && !rod ? `<div class="man-resultado r-${r.tipo}" role="status">
        <div class="man-suma">${r.esp} + ${r.mie}${d.ventaja ? ` ${d.ventaja > 0 ? "+" : "−"} ${r.d6}` : ""} ${r.mod >= 0 ? "+" : "−"} ${Math.abs(r.mod)} = <b>${r.total}</b> <span>contra ${r.dif}</span></div>
        <strong>${RESULTADOS[r.tipo][0]}</strong> <em>${RESULTADOS[r.tipo][1]}</em>
        <p>${RESULTADOS[r.tipo][2]}</p>
        <span class="man-gana">${r.tipo === "critico" || r.tipo.endsWith("esp") ? ficha("esperanza", "sube") : `<img class="man-tok sube miedo" src="${IMG.miedo}" alt="">`}</span>
      </div>` : `<p class="man-nota">Elige el rasgo, la Dificultad y pulsa Tirar. Prueba la ventaja para ver el d6.</p>`}
  </div>`;
}
function tirarDados(raices) {
  const d = J.dados;
  d.tirando = true; d.r = null;
  repintarJuguete("dados", raices);
  const rodar = setInterval(() => repintarJuguete("dados", raices), 90);
  setTimeout(() => {
    clearInterval(rodar);
    const esp = azar(12), mie = azar(12), d6 = d.ventaja ? azar(6) : 0;
    const mod = d.rasgo + (d.exp ? 2 : 0);
    const total = esp + mie + d.ventaja * d6 + mod;
    const exito = total >= d.dif;
    const tipo = esp === mie ? "critico" : `${exito ? "exito" : "fallo"}-${esp > mie ? "esp" : "mie"}`;
    d.r = { esp, mie, d6, mod, total, dif: d.dif, tipo };
    d.tirando = false;
    repintarJuguete("dados", raices);
  }, quieto() ? 50 : 750);
}

/* --- daño --- */
// Los controles no se repintan al mover el deslizador (si no, se perdería el arrastre): solo el resultado.
function jDano() {
  const d = J.dano;
  return `<div class="man-j-dano">
    <div class="man-controles">
      <label>Umbral Mayor<input type="number" min="1" max="60" value="${d.mayor}" data-man="dano-mayor"></label>
      <label>Umbral Severo<input type="number" min="2" max="80" value="${d.severo}" data-man="dano-severo"></label>
    </div>
    <label class="man-deslizador">Daño recibido: <b data-man-dano-n>${d.dano}</b><input type="range" min="0" max="40" value="${d.dano}" data-man="dano-valor"></label>
    <label class="man-check"><input type="checkbox" data-man="dano-armadura" ${d.armadura ? "checked" : ""}> Marcar 1 hueco de armadura ${ficha("armadura")}</label>
    <div data-man-dano-res>${jDanoRes()}</div>
  </div>`;
}
function jDanoRes() {
  const d = J.dano;
  const nivelDe = (x) => (x <= 0 ? 0 : x >= d.severo ? 3 : x >= d.mayor ? 2 : 1);
  const base = nivelDe(d.dano);
  const fin = Math.max(0, base - (d.armadura && base > 0 ? 1 : 0));
  const nombre = ["Nada", "Menor", "Mayor", "Severo"];
  return `<div class="man-escalones">${[1, 2, 3].map((n) => `<div class="man-escalon${base === n ? " base" : ""}${fin === n ? " activo" : ""}"><b>${nombre[n]}</b><small>${n === 1 ? `menos de ${d.mayor}` : n === 2 ? `${d.mayor} a ${d.severo - 1}` : `${d.severo} o más`}</small><span>${n} ${ficha("vida")}</span></div>`).join("")}</div>
    <div class="man-corazones" role="status" aria-label="Puntos de Vida tachados: ${fin}">${Array.from({ length: 6 }, (_, i) => `<span class="man-corazon${i < fin ? " tachado" : ""}" style="--d:${i * 90}ms">${ficha("vida")}</span>`).join("")}</div>
    <p class="man-explica">${d.dano <= 0 ? "Sin daño, no tachas nada." : `${d.dano} es <b>${nombre[base]}</b>${d.armadura && base ? `; con la armadura baja a <b>${nombre[fin]}</b>` : ""}. Tachas <b>${fin}</b> ${fin === 1 ? "punto" : "puntos"} de Vida.`}</p>`;
}
function repintarDanoRes() {
  document.querySelectorAll("[data-man-dano-res]").forEach((x) => { x.innerHTML = jDanoRes(); });
  document.querySelectorAll("[data-man-dano-n]").forEach((x) => { x.textContent = J.dano.dano; });
}

/* --- alcances --- */
function jAlcances() {
  const sel = J.alcance;
  const radios = [46, 92, 140, 190, 240];
  const cx = 260, cy = 262;
  const arco = (r0, r1) => `M ${cx - r1} ${cy} A ${r1} ${r1} 0 0 1 ${cx + r1} ${cy} L ${cx + r0} ${cy} A ${r0} ${r0} 0 0 0 ${cx - r0} ${cy} Z`;
  const a = ALCANCES[sel];
  return `<div class="man-j-alcances">
    <svg viewBox="0 0 520 280" class="man-anillos" role="group" aria-label="Bandas de alcance">
      <rect x="0" y="0" width="520" height="280" rx="14" class="man-anillo-fuera${sel === 5 ? " sel" : ""}" data-man="alcance" data-v="5"/>
      ${radios.map((r, i) => `<path d="${arco(i ? radios[i - 1] : 0, r)}" class="man-anillo a${i}${sel === i ? " sel" : ""}" data-man="alcance" data-v="${i}"/>`).reverse().join("")}
      ${radios.map((r, i) => `<text x="${cx}" y="${cy - (i ? (radios[i - 1] + r) / 2 : r / 2) + 5}" class="man-anillo-t" data-man="alcance" data-v="${i}">${ALCANCES[i].t}</text>`).join("")}
      <text x="18" y="30" class="man-anillo-t izq" data-man="alcance" data-v="5">Fuera de alcance</text>
      <g class="man-yo" transform="translate(${cx} ${cy - 6})"><circle r="11"/><text y="4">Tú</text></g>
    </svg>
    <div class="man-alcance-info" role="status"><b>${a.t}</b> <span class="man-pill">${a.m}</span><p>${a.x}</p></div>
  </div>`;
}

/* --- cuenta atrás --- */
const AVANCE = {
  progreso: { "fallo-mie": 0, "fallo-esp": 0, "exito-mie": 1, "exito-esp": 2, critico: 3 },
  consecuencia: { "fallo-mie": 3, "fallo-esp": 2, "exito-mie": 1, "exito-esp": 0, critico: 0 }
};
function jCuenta() {
  const c = J.cuenta;
  const pct = c.inicio ? (c.valor / c.inicio) : 0;
  const R = 54, L = 2 * Math.PI * R;
  return `<div class="man-j-cuenta">
    <div class="man-controles">
      <div class="man-seg" role="group" aria-label="Tipo de cuenta atrás">${[["normal", "Normal"], ["progreso", "De progreso"], ["consecuencia", "De consecuencia"]].map(([v, t]) => `<button type="button" data-man="cuenta-tipo" data-v="${v}" aria-pressed="${c.tipo === v}">${t}</button>`).join("")}</div>
      <label>Empieza en<select data-man="cuenta-inicio">${[2, 3, 4, 5, 6, 8, 10, 12].map((v) => `<option ${v === c.inicio ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    </div>
    <div class="man-reloj${c.valor === 0 ? " boom" : ""}">
      <svg viewBox="0 0 140 140" aria-hidden="true"><circle cx="70" cy="70" r="${R}" class="fondo"/><circle cx="70" cy="70" r="${R}" class="arco" style="stroke-dasharray:${L};stroke-dashoffset:${L * (1 - pct)}"/></svg>
      <b key="${c.valor}">${c.valor}</b>
    </div>
    ${c.valor === 0 ? '<p class="man-boom" role="status">💥 ¡Ha llegado a 0! Pasa lo que tenías preparado.</p>' : c.ultimo ? `<p class="man-explica" role="status">${c.ultimo}</p>` : ""}
    <div class="man-botones-cuenta">${c.tipo === "normal"
      ? '<button type="button" data-man="cuenta-paso" data-v="tirada">Un personaje tira (baja 1)</button>'
      : Object.keys(AVANCE[c.tipo]).map((k) => `<button type="button" class="r-${k}" data-man="cuenta-paso" data-v="${k}">${RESULTADOS[k][0]} <small>${AVANCE[c.tipo][k] ? `−${AVANCE[c.tipo][k]}` : "no baja"}</small></button>`).join("")}
      <button type="button" class="fantasma" data-man="cuenta-reiniciar">Reiniciar</button></div>
    ${c.tipo !== "normal" ? `<p class="man-nota">${c.tipo === "progreso" ? "Lo que quieren conseguir: avanza más cuanto mejor tiran." : "Lo que quieren evitar: avanza más cuanto peor tiran."}</p>` : ""}
  </div>`;
}

/* --- combate (puntos de batalla) --- */
const COSTES = [["Esbirro", 1, "grupo"], ["Social", 1], ["Apoyo", 1], ["Horda", 2], ["A distancia", 2], ["Acechador", 2], ["Estándar", 2], ["Líder", 3], ["Bruto", 4], ["Solitario", 5]];
const AJUSTES = [["facil", -1, "Pelea más corta o fácil"], ["dano", -2, "+1d4 (o +2) al daño de todos los enemigos"], ["tier", 1, "Uso un enemigo de un tier inferior"], ["dura", 2, "Pelea más peligrosa o más larga"]];
function jCombate() {
  const c = J.combate;
  const base = 3 * c.pj + 2;
  const n = (t) => c.n[t] || 0;
  const auto = [];
  if (n("Solitario") >= 2) auto.push(["−2", "Hay 2 o más Solitarios", -2]);
  if (!n("Bruto") && !n("Horda") && !n("Líder") && !n("Solitario")) auto.push(["+1", "Sin Bruto, Horda, Líder ni Solitario", 1]);
  const total = base + AJUSTES.reduce((s, [k, v]) => s + (c.aj[k] ? v : 0), 0) + auto.reduce((s, a) => s + a[2], 0);
  const gastado = COSTES.reduce((s, [t, v]) => s + n(t) * v, 0);
  const queda = total - gastado;
  const pct = Math.min(100, total ? (gastado / total) * 100 : 0);
  return `<div class="man-j-combate">
    <div class="man-controles">
      <label>Personajes en la pelea<select data-man="combate-pj">${[1, 2, 3, 4, 5, 6].map((v) => `<option ${v === c.pj ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <span class="man-pill grande">Base: 3 × ${c.pj} + 2 = <b>${base}</b></span>
    </div>
    <div class="man-ajustes">${AJUSTES.map(([k, v, t]) => `<label class="man-check"><input type="checkbox" data-man="combate-aj" data-v="${k}" ${c.aj[k] ? "checked" : ""}> <b>${v > 0 ? "+" : "−"}${Math.abs(v)}</b> ${t}</label>`).join("")}
      ${auto.map(([v, t]) => `<span class="man-auto"><b>${v}</b> ${t} <small>(automático)</small></span>`).join("")}</div>
    <div class="man-presupuesto${queda < 0 ? " pasado" : queda === 0 ? " justo" : ""}">
      <div class="man-presupuesto-barra"><i style="width:${pct}%"></i></div>
      <p role="status">${queda > 0 ? `Llevas <b>${gastado}</b> de <b>${total}</b>. Te quedan <b>${queda}</b> puntos.` : queda === 0 ? `¡Justo! <b>${gastado}</b> de <b>${total}</b>. Pelea equilibrada.` : `Te has pasado <b>${-queda}</b> ${-queda === 1 ? "punto" : "puntos"}: será más dura de lo normal.`}</p>
    </div>
    <div class="man-compra">${COSTES.map(([t, v, g]) => `<div class="man-compra-fila"><span><b>${t}</b><small>${v} ${v === 1 ? "punto" : "puntos"}${g ? ` por grupo de ${c.pj}` : ""}</small></span>
      <button type="button" class="pequeno" data-man="combate-menos" data-v="${t}" ${n(t) ? "" : "disabled"} aria-label="Quitar ${t}">−</button><b class="man-compra-n">${n(t)}</b><button type="button" class="pequeno" data-man="combate-mas" data-v="${t}" aria-label="Añadir ${t}">+</button></div>`).join("")}</div>
    <button type="button" class="fantasma pequeno" data-man="combate-vaciar">Empezar de cero</button>
  </div>`;
}

/* --- dificultad --- */
function jDificultad() {
  const d = J.dif;
  const r = RASGOS_DIF.find((x) => x[0] === d.rasgo) || RASGOS_DIF[0];
  let fila = null;
  if (libro) {
    const sub = libro.capitulos.flatMap((c) => c.apartados).flatMap((a) => a.subs).find((s) => s.titulo.startsWith(r[2]));
    const tabla = sub?.bloques.find((b) => b.t === "tabla");
    fila = tabla?.filas.find((f) => String(f[0]).trim() === String(d.nivel));
  }
  return `<div class="man-j-dif">
    <div class="man-escala">${NIVELES_DIF.map(([v, t], i) => `<button type="button" data-man="dif-nivel" data-v="${v}" aria-pressed="${d.nivel === v}" style="--i:${i}"><b>${v}</b><small>${t}</small></button>`).join("")}</div>
    <div class="man-seg man-seg-rasgos" role="group" aria-label="Rasgo">${RASGOS_DIF.map(([k, t]) => `<button type="button" data-man="dif-rasgo" data-v="${k}" aria-pressed="${d.rasgo === k}">${t}</button>`).join("")}</div>
    <div class="man-ejemplos" role="status">${!libro ? '<p class="suave">Cargando ejemplos…</p>' : fila ? r[3].map((v, i) => `<div class="man-ejemplo-dif" style="--d:${i * 80}ms"><b>${v}</b><p>${esc(fila[i + 1] || "")}</p></div>`).join("") : '<p class="suave">Sin ejemplos para esta combinación.</p>'}</div>
    <p class="man-nota">Ejemplos de fantasía del libro. En Punto 0 cámbialos por su versión de ciudad: una viga es una cornisa; un carro, una moto.</p>
  </div>`;
}

/* --- d20 del DJ --- */
function jD20() {
  const d = J.d20, r = d.r, rod = d.tirando;
  const cara = (v, extra = "") => `<span class="man-dado d20 ${extra}${rod ? " rodando" : " cae"}"><svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="50,2 95,27 95,73 50,98 5,73 5,27"/><polygon points="50,20 78,66 22,66" class="cara"/></svg><b>${rod ? azar(20) : v ?? "?"}</b></span>`;
  return `<div class="man-j-dados">
    <div class="man-controles">
      <label>ATK del enemigo<select data-man="d20-atk">${[-2, -1, 0, 1, 2, 3, 4, 5, 6].map((v) => `<option value="${v}" ${v === d.atk ? "selected" : ""}>${v >= 0 ? "+" : "−"}${Math.abs(v)}</option>`).join("")}</select></label>
      <label>Evasión del personaje<input type="number" min="1" max="30" value="${d.evasion}" data-man="d20-ev"></label>
      <div class="man-seg" role="group" aria-label="Ventaja">${[[-1, "Desventaja"], [0, "Normal"], [1, "Ventaja"]].map(([v, t]) => `<button type="button" data-man="d20-ventaja" data-v="${v}" aria-pressed="${d.ventaja === v}">${t}</button>`).join("")}</div>
    </div>
    <div class="man-mesa-dados">${cara(r?.a, r && d.ventaja && r.usado !== 0 ? "apagado" : "")}${d.ventaja ? cara(r?.b, r && r.usado !== 1 ? "apagado" : "") : ""}</div>
    <button type="button" class="principal man-tirar" data-man="d20-tirar" ${rod ? "disabled" : ""}>🎲 Tirar el d20</button>
    ${r && !rod ? `<div class="man-resultado ${r.critico ? "r-critico" : r.acierta ? "r-exito-mie" : "r-fallo-esp"}" role="status">
      <div class="man-suma">${r.dado} ${d.atk >= 0 ? "+" : "−"} ${Math.abs(d.atk)} = <b>${r.total}</b> <span>contra Evasión ${d.evasion}</span></div>
      <strong>${r.critico ? "¡20 natural! Crítico" : r.acierta ? "¡Le da!" : "Falla"}</strong>
      <p>${r.critico ? "Acierta siempre. Daño: el máximo de los dados más una tirada normal." : r.acierta ? "Haz el daño de la ficha del enemigo." : "Invita al jugador a contar cómo lo esquiva."}</p></div>` : ""}
  </div>`;
}
function tirarD20(raices) {
  const d = J.d20;
  d.tirando = true; d.r = null;
  repintarJuguete("d20", raices);
  const rodar = setInterval(() => repintarJuguete("d20", raices), 90);
  setTimeout(() => {
    clearInterval(rodar);
    const a = azar(20), b = d.ventaja ? azar(20) : 0;
    let usado = 0, dado = a;
    if (d.ventaja > 0 && b > a) { usado = 1; dado = b; }
    if (d.ventaja < 0 && b < a) { usado = 1; dado = b; }
    const total = dado + d.atk;
    d.r = { a, b, usado, dado, total, critico: dado === 20, acierta: dado === 20 || total >= d.evasion };
    d.tirando = false;
    repintarJuguete("d20", raices);
  }, quieto() ? 50 : 750);
}

/* --- movimientos del DJ --- */
function jMovimientos() {
  const m = J.mov;
  const lista = m.tipo ? MOVIMIENTOS_DJ[m.tipo] : null;
  return `<div class="man-j-mov">
    <div class="man-escalera">${[...MOVIMIENTOS_DJ.suaves.map((x) => ["s", x]), ...MOVIMIENTOS_DJ.duros.map((x) => ["d", x])].map(([t, x], i, a) =>
      `<div class="man-peldano ${t}" style="--p:${i / (a.length - 1)}">${esc(x)}</div>`).join("")}</div>
    <div class="man-escalera-leyenda"><span>Más suave</span><span>Más duro</span></div>
    <p class="man-sub">¿Te has quedado en blanco?</p>
    <div class="man-botones-cuenta">
      <button type="button" class="r-fallo-esp" data-man="mov-idea" data-v="suaves">Falló con Esperanza: idea suave</button>
      <button type="button" class="r-fallo-mie" data-man="mov-idea" data-v="duros">Tiró con Miedo: idea dura</button>
    </div>
    ${lista ? `<div class="man-idea" role="status" key="${m.i}"><span>💡</span>${esc(lista[m.i])}</div>` : ""}
  </div>`;
}

/* --- muerte --- */
const PUERTAS = [
  ["gloria", "🔥", "Morir con gloria", "Aceptas la muerte y haces una última acción que sale con <b>éxito crítico</b> seguro. Después, cruzas el velo."],
  ["evitar", "😵", "Evitar la muerte", "Caes inconsciente y la situación empeora. No puedes actuar ni te pueden atacar. Despiertas cuando alguien te cura 1 de Vida o tras un descanso largo. Luego tiras el dado de Esperanza: si sale <b>igual o menos que tu nivel</b>, te queda una cicatriz."],
  ["arriesgar", "🎲", "Arriesgarlo todo", "Tiras los dados de Dualidad. <b>Gana Esperanza</b>: sigues en pie y curas Vida o Estrés por lo que salió en ese dado. <b>Gana Miedo</b>: cruzas el velo. <b>Iguales</b>: te levantas y lo curas todo."]
];
function jMuerte() {
  const m = J.muerte, r = m.r, rod = m.tirando;
  return `<div class="man-puertas">${PUERTAS.map(([k, e, t, x]) => `<div class="man-puerta${m.abierta === k ? " abierta" : ""}">
      <button type="button" class="man-puerta-hoja" data-man="muerte-abrir" data-v="${k}" aria-expanded="${m.abierta === k}"><span>${e}</span><b>${t}</b><small>${m.abierta === k ? "Cerrar" : "Abrir la puerta"}</small></button>
      <div class="man-puerta-dentro"><p>${x}</p>
        ${k === "arriesgar" ? `<div class="man-mesa-dados peque">${caraD12(rod ? azar(12) : r?.esp ?? "?", "esp", rod)}${caraD12(rod ? azar(12) : r?.mie ?? "?", "mie", rod)}</div>
          <button type="button" class="principal pequeno" data-man="muerte-tirar" ${rod ? "disabled" : ""}>Arriesgarlo todo</button>
          ${r && !rod ? `<p class="man-explica" role="status">${r.esp === r.mie ? "🌟 ¡Iguales! Te levantas y curas toda la Vida y el Estrés." : r.esp > r.mie ? `💛 Gana la Esperanza: sigues en pie y curas ${r.esp} entre Vida y Estrés.` : "💀 Gana el Miedo: cruzas el velo."}</p>` : ""}` : ""}
      </div></div>`).join("")}</div>`;
}
function tirarMuerte(raices) {
  const m = J.muerte;
  m.tirando = true; m.r = null;
  const rodar = setInterval(() => repintarJuguete("muerte", raices), 90);
  setTimeout(() => { clearInterval(rodar); m.r = { esp: azar(12), mie: azar(12) }; m.tirando = false; repintarJuguete("muerte", raices); }, quieto() ? 50 : 750);
}

/* --- crear personaje (paso a paso) --- */
function jCrear() {
  const i = J.crear, p = PASOS_CREAR[i];
  return `<div class="man-j-crear">
    <div class="man-retratos">${["alex", "clank", "jon", "leopol", "nyx"].map((n, k) => `<img src="img/retratos/${n}.webp" alt="" style="--k:${k}">`).join("")}</div>
    <div class="man-progreso-pasos">${PASOS_CREAR.map((x, k) => `<button type="button" data-man="crear-ir" data-v="${k}" aria-current="${k === i}" class="${k < i ? "hecho" : ""}" title="${esc(x.t)}">${k + 1}</button>`).join("")}</div>
    <div class="man-paso" key="${i}">
      <span class="man-paso-n">Paso ${i + 1} de ${PASOS_CREAR.length}</span>
      <h3>${esc(p.t)}</h3><p>${p.x}</p><p class="man-tip">💡 ${p.tip}</p>
    </div>
    <div class="man-paso-nav"><button type="button" data-man="crear-ir" data-v="${i - 1}" ${i ? "" : "disabled"}>‹ Anterior</button><button type="button" class="principal" data-man="crear-ir" data-v="${i + 1}" ${i < PASOS_CREAR.length - 1 ? "" : "disabled"}>Siguiente ›</button></div>
  </div>`;
}

/* --- hoja de personaje --- */
function jHoja() {
  const i = J.hoja, p = PUNTOS_HOJA[i];
  return `<div class="man-j-hoja">
    <div class="man-hoja-img"><img src="img/manual/hoja.webp" alt="Hoja de personaje en español">
      ${PUNTOS_HOJA.map((x, k) => `<button type="button" class="man-punto${k === i ? " sel" : ""}" style="left:${x.x}%;top:${x.y}%" data-man="hoja" data-v="${k}" aria-label="${esc(x.t)}">${k + 1}</button>`).join("")}
    </div>
    <div class="man-hoja-info" role="status" key="${i}"><span class="man-paso-n">${i + 1} de ${PUNTOS_HOJA.length}</span><h3>${esc(p.t)}</h3><p>${esc(p.d)}</p>
      <div class="man-paso-nav"><button type="button" data-man="hoja" data-v="${i - 1}" ${i ? "" : "disabled"}>‹</button><button type="button" data-man="hoja" data-v="${i + 1}" ${i < PUNTOS_HOJA.length - 1 ? "" : "disabled"}>›</button></div></div>
  </div>`;
}

/* --- tipos de enemigo --- */
function jTipos() {
  const i = J.tipo, t = TIPOS_ENEMIGO[i];
  return `<div class="man-j-tipos">
    <div class="man-tipos">${TIPOS_ENEMIGO.map((x, k) => `<button type="button" data-man="tipo" data-v="${k}" aria-pressed="${k === i}">
      <span class="man-tipo-foto">${x.img ? `<img src="${x.img}" alt="">` : `<span>${x.t[0]}</span>`}</span><b>${x.t}</b><small>${x.c} ${x.c === 1 ? "punto" : "puntos"}${x.n ? ` ${x.n}` : ""}</small></button>`).join("")}</div>
    <div class="man-tipo-info" role="status" key="${i}">${t.img ? `<img src="${t.img}" alt="">` : ""}<div><h3>${t.t} <span class="man-pill">${t.c} ${t.c === 1 ? "punto" : "puntos"}${t.n ? ` ${t.n}` : ""}</span></h3><p>${t.x}</p><p class="man-tip">💡 ${t.tip}</p></div></div>
  </div>`;
}

/* --- ficha de enemigo anotada --- */
function jFichaEnemigo() {
  const n = (k) => `<span class="man-num">${k}</span>`;
  return `<div class="man-j-fe">
    <div class="man-fe-ficha">
      <h4>${n(1)} Bandido de la navaja</h4>
      <p class="man-fe-sub">${n(2)} Tier 1 · Estándar</p>
      <p class="man-fe-desc">Un criminal astuto con la navaja típica de su banda.</p>
      <p>${n(3)} <b>Motivos y tácticas:</b> escapar, sacar provecho, robar, tirar humo.</p>
      <div class="man-fe-stats"><span>${n(4)} Dificultad <b>12</b></span><span>${n(5)} Umbrales <b>8/14</b></span><span>Vida <b>5</b></span><span>Estrés <b>3</b></span></div>
      <p>${n(6)} <b>ATK +1</b> · Navajas: Cuerpo a cuerpo · 1d8+1 físico</p>
      <p>${n(7)} <b>Experiencia:</b> Ladrón +2</p>
      <p>${n(8)} <b>Trepador (Pasivo):</b> trepa igual de fácil que corre.</p>
    </div>
    <ol class="man-fe-claves">
      <li><b>Nombre.</b> Un rasgo que diga «enemigos con este nombre» afecta a todos los que usan esta ficha.</li>
      <li><b>Tier y tipo.</b> Para qué nivel está pensado y qué papel tiene en la pelea.</li>
      <li><b>Motivos.</b> Lo que quiere. Son ideas, no reglas: te dicen qué haría si dudas.</li>
      <li><b>Dificultad.</b> Los enemigos no tienen Evasión: cualquier tirada contra él usa este número.</li>
      <li><b>Umbrales, Vida y Estrés.</b> «8/14» = Mayor 8, Severo 14. Igual que un personaje.</li>
      <li><b>Ataque.</b> Lo que sumas al d20, su alcance y su daño.</li>
      <li><b>Experiencia.</b> Pagas 1 Miedo para sumarla en un momento dramático.</li>
      <li><b>Rasgos.</b> Pasivos, acciones, reacciones y rasgos de Miedo (abajo tienes qué significa cada uno).</li>
    </ol>
  </div>`;
}

/* ===================================================================== */
/*                                 EL LIBRO                              */
/* ===================================================================== */

const L = { ap: "", q: "", irA: null };
export function htmlLibro() {
  cargarLibro();
  if (!libro) return '<p class="suave">Cargando el libro…</p>';
  const ap = apActual();
  return `<div class="man man-libro" data-man-raiz="libro">
    <aside class="man-indice" aria-label="Índice del libro">
      <label class="man-buscar"><span aria-hidden="true">🔎</span><input type="search" data-man="libro-buscar" placeholder="Buscar en el libro…" value="${esc(L.q)}" aria-label="Buscar en el libro"></label>
      <nav>${libro.capitulos.map((c) => `<div class="man-indice-cap"><b>${esc(c.titulo)}</b>${c.apartados.map((a) => `<button type="button" data-man="libro-ap" data-v="${a.id}" aria-current="${a === ap && !L.q}">${esc(a.titulo)}</button>`).join("")}</div>`).join("")}</nav>
    </aside>
    <div class="man-libro-texto" data-man-libro-texto>${htmlLibroTexto(ap)}</div>
  </div>`;
}
const apActual = () => { const aps = libro.capitulos.flatMap((c) => c.apartados); return aps.find((a) => a.id === L.ap) || aps[0]; };
function htmlLibroTexto(ap) {
  if (L.q.trim()) {
    const palabras = sinTildes(L.q.trim()).split(/\s+/).filter(Boolean);
    const subs = libro.planos.filter((p) => palabras.every((w) => p.buscable.includes(w)));
    return `<h2>Resultados para «${esc(L.q)}»</h2>${subs.length ? `<ul class="man-resultados-libro">${subs.map((p) => `<li><button type="button" data-man="libro-sub" data-v="${p.ap.id}" data-i="${p.i}"><b>${esc(p.titulo)}</b><small>${esc(p.cap.titulo)} › ${esc(p.ap.titulo)}</small><span>${trozo(p, palabras)}</span></button></li>`).join("")}</ul>` : '<p class="suave">Nada con esas palabras.</p>'}`;
  }
  const cap = libro.capitulos.find((c) => c.apartados.includes(ap));
  return `<p class="man-miga">${esc(cap.titulo)}</p><h2>${esc(ap.titulo)}</h2>
    ${ap.subs.map((s, i) => `<section id="libro-${ap.id}-${i}">${htmlSub(s)}</section>`).join("")}
    <p class="man-fuente">${esc(libro.fuente)}</p>`;
}
function htmlSub(s, titulo = "") {
  const t = s.titulo || titulo;
  let html = t ? `<h3>${esc(t)}</h3>` : "", lista = [];
  const cerrar = () => { if (lista.length) { html += `<ul>${lista.join("")}</ul>`; lista = []; } };
  for (const b of s.bloques) {
    if (b.t === "punto") { lista.push(`<li>${esc(b.x)}</li>`); continue; }
    cerrar();
    if (b.t === "def") html += `<p class="man-def"><b>${esc(b.k)}.</b> ${esc(b.x)}</p>`;
    else if (b.t === "tabla") html += `<div class="man-tabla"><table>${b.filas.map((f, i) => `<tr>${f.map((c) => i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`).join("")}</tr>`).join("")}</table></div>`;
    else html += `<p>${esc(b.x)}</p>`;
  }
  cerrar();
  return html;
}
function irAlLibro(apId, i) {
  L.ap = apId; L.q = "";
  const caja = document.getElementById("manual-libro");
  if (caja) {
    document.querySelector('#secciones [data-seccion="libro"]')?.click();
    caja.innerHTML = htmlLibro();
    requestAnimationFrame(() => {
      const s = document.getElementById(`libro-${apId}-${i}`);
      if (s) { s.scrollIntoView({ block: "start" }); s.classList.add("man-destacado"); setTimeout(() => s.classList.remove("man-destacado"), 1800); }
    });
    return true;
  }
  return false;
}
function buscarEnLibro(texto) {
  if (!libro) return null;
  const q = sinTildes(texto);
  return libro.planos.find((p) => sinTildes(p.titulo).includes(q)) || libro.planos.find((p) => p.buscable.includes(q));
}

/* ===================================================================== */
/*                         Repintar y escuchar                           */
/* ===================================================================== */

const raicesDe = (raiz) => (raiz ? [raiz] : [...document.querySelectorAll("[data-man-raiz]")].map((r) => r.dataset.manRaiz));
function repintarCuerpo(raiz) {
  document.querySelectorAll(`[data-man-raiz="${raiz}"]`).forEach((r) => {
    const c = r.querySelector("[data-man-cuerpo]");
    if (c) c.innerHTML = htmlCuerpo(raiz);
    r.querySelectorAll('[data-man="tema"]').forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === est(raiz).tema)));
  });
}
function repintarJuguete(id) {
  document.querySelectorAll(`[data-man-juguete="${id}"]`).forEach((j) => { j.innerHTML = htmlJuguete(id); });
}
function repintarTodo() {
  document.querySelectorAll("[data-man-raiz]").forEach((r) => {
    if (r.dataset.manRaiz === "libro") { const t = r.parentElement; if (t) t.innerHTML = htmlLibro(); }
    else repintarCuerpo(r.dataset.manRaiz);
  });
  const caja = document.getElementById("manual-libro");
  if (caja && !caja.querySelector("[data-man-raiz]")) caja.innerHTML = htmlLibro();
}
const arriba = (el) => el?.scrollIntoView?.({ block: "start", behavior: quieto() ? "auto" : "smooth" });

document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-man]");
  if (!b || !b.closest("[data-man-raiz]")) {
    // Enlaces del manual a otras secciones (#libro).
    const a = ev.target.closest(".man-enlace[href^='#']");
    if (a) { ev.preventDefault(); document.querySelector(`#secciones [data-seccion="${a.getAttribute("href").slice(1)}"]`)?.click(); }
    return;
  }
  const raiz = b.closest("[data-man-raiz]").dataset.manRaiz;
  const e = est(raiz), v = b.dataset.v, k = b.dataset.man;
  const num = Number(v);
  switch (k) {
    case "tema": e.tema = v; e.vista = "portada"; e.q = ""; b.closest("[data-man-raiz]").querySelector('[data-man="buscar"]').value = ""; repintarCuerpo(raiz); return;
    case "abrir": {
      if (!v) return;
      const r = b.closest("[data-man-raiz]");
      e.vista = "carta"; e.carta = v; e.q = "";
      const i = r.querySelector('[data-man="buscar"]'); if (i) i.value = "";
      repintarCuerpo(raiz); arriba(r); return;
    }
    case "portada": e.vista = "portada"; repintarCuerpo(raiz); return;
    case "al-libro": {
      const p = buscarEnLibro(v);
      if (!p) return;
      if (!irAlLibro(p.ap.id, p.i)) { e.vista = "libro-sub"; e.ap = p.ap.id; e.i = p.i; repintarCuerpo(raiz); }
      return;
    }
    case "sub":
      if (!irAlLibro(v, Number(b.dataset.i))) { e.vista = "libro-sub"; e.ap = v; e.i = Number(b.dataset.i); e.q = ""; repintarCuerpo(raiz); }
      return;
    case "libro-ap": { L.ap = v; L.q = ""; const c = document.getElementById("manual-libro"); c.innerHTML = htmlLibro(); c.scrollIntoView({ block: "start" }); return; }
    case "libro-sub": irAlLibro(v, Number(b.dataset.i)); return;
    // juguetes
    case "dados-ventaja": J.dados.ventaja = num; J.dados.r = null; return repintarJuguete("dados");
    case "dados-tirar": return tirarDados();
    case "alcance": J.alcance = num; return repintarJuguete("alcances");
    case "cuenta-tipo": Object.assign(J.cuenta, { tipo: v, valor: J.cuenta.inicio, ultimo: "" }); return repintarJuguete("cuenta");
    case "cuenta-reiniciar": Object.assign(J.cuenta, { valor: J.cuenta.inicio, ultimo: "" }); return repintarJuguete("cuenta");
    case "cuenta-paso": {
      const c = J.cuenta;
      if (c.valor === 0) return;
      const baja = c.tipo === "normal" ? 1 : AVANCE[c.tipo][v];
      c.valor = Math.max(0, c.valor - baja);
      c.ultimo = c.tipo === "normal" ? "Un personaje ha tirado: baja 1." : baja ? `${RESULTADOS[v][0]}: baja ${baja}.` : `${RESULTADOS[v][0]}: no se mueve.`;
      return repintarJuguete("cuenta");
    }
    case "combate-mas": J.combate.n[v] = (J.combate.n[v] || 0) + 1; return repintarJuguete("combate");
    case "combate-menos": J.combate.n[v] = Math.max(0, (J.combate.n[v] || 0) - 1); return repintarJuguete("combate");
    case "combate-vaciar": J.combate.n = {}; J.combate.aj = {}; return repintarJuguete("combate");
    case "dif-nivel": J.dif.nivel = num; return repintarJuguete("dificultad");
    case "dif-rasgo": J.dif.rasgo = v; return repintarJuguete("dificultad");
    case "d20-ventaja": J.d20.ventaja = num; J.d20.r = null; return repintarJuguete("d20");
    case "d20-tirar": return tirarD20();
    case "mov-idea": { const l = MOVIMIENTOS_DJ[v]; let i; do { i = Math.floor(Math.random() * l.length); } while (l.length > 1 && J.mov.tipo === v && i === J.mov.i); J.mov = { tipo: v, i }; return repintarJuguete("movimientos"); }
    case "muerte-abrir": J.muerte.abierta = J.muerte.abierta === v ? "" : v; return repintarJuguete("muerte");
    case "muerte-tirar": return tirarMuerte();
    case "crear-ir": if (num >= 0 && num < PASOS_CREAR.length) { J.crear = num; repintarJuguete("crear"); } return;
    case "hoja": if (num >= 0 && num < PUNTOS_HOJA.length) { J.hoja = num; repintarJuguete("hoja"); } return;
    case "tipo": J.tipo = num; return repintarJuguete("tipos");
    default:
  }
});

document.addEventListener("input", (ev) => {
  const t = ev.target.closest?.("[data-man]");
  if (!t || !t.closest("[data-man-raiz]")) return;
  const raiz = t.closest("[data-man-raiz]").dataset.manRaiz;
  const v = t.type === "checkbox" ? t.checked : t.value;
  switch (t.dataset.man) {
    case "buscar": est(raiz).q = v; repintarCuerpo(raiz); return;
    case "libro-buscar": L.q = v; document.querySelector("[data-man-libro-texto]").innerHTML = htmlLibroTexto(apActual()); document.querySelectorAll('[data-man="libro-ap"]').forEach((b) => b.setAttribute("aria-current", "false")); return;
    case "dados-rasgo": J.dados.rasgo = Number(v); return;
    case "dados-dif": J.dados.dif = Math.max(1, Number(v) || 1); return;
    case "dados-exp": J.dados.exp = v; return;
    case "dano-mayor": J.dano.mayor = Math.max(1, Number(v) || 1); if (J.dano.severo <= J.dano.mayor) J.dano.severo = J.dano.mayor + 1; return repintarDanoRes();
    case "dano-severo": J.dano.severo = Math.max(J.dano.mayor + 1, Number(v) || 0); return repintarDanoRes();
    case "dano-valor": J.dano.dano = Number(v); return repintarDanoRes();
    case "dano-armadura": J.dano.armadura = v; return repintarDanoRes();
    case "cuenta-inicio": Object.assign(J.cuenta, { inicio: Number(v), valor: Number(v), ultimo: "" }); return repintarJuguete("cuenta");
    case "combate-pj": J.combate.pj = Number(v); return repintarJuguete("combate");
    case "combate-aj": J.combate.aj[t.dataset.v] = v; return repintarJuguete("combate");
    case "d20-atk": J.d20.atk = Number(v); return;
    case "d20-ev": J.d20.evasion = Math.max(1, Number(v) || 1); return;
    default:
  }
});
/* ---------- Vista del DJ: pintar al abrir ---------- */
function montarVista() {
  const a = document.getElementById("manual-esencial");
  if (a && !a.firstElementChild) a.innerHTML = htmlManual("vista");
  const b = document.getElementById("manual-libro");
  if (b && !b.firstElementChild) b.innerHTML = htmlLibro();
}
if (document.getElementById("manual-esencial")) {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montarVista); else montarVista();
}

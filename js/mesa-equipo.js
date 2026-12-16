// La Mesa › Equipo: los cinco huecos (principal, secundaria, dos guardadas y armadura), lo incorporado,
// el oro y los objetos. Cada jugador pasa sus armas de la mano a guardadas cuando quiere, salvo que el DJ
// le haya atado las manos. En combate, cambiar de arma cuesta 1 de Estrés: la pantalla lo dice y él lo marca.
import { db, escapar } from "./firebase.js";
import { registrar } from "./comun.js";
import { equipoDe, empunar, guardar, claveArma, manosDe, armaLista, bloqueoDe, textoMod, MAX_GUARDADAS } from "./equipo.js";
import { registrarCapa, cabeza, anunciarEnMesa, errorEnCapa, prepararGuardado } from "./mesa-capas.js";
import { doc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const enCombate = (ctx) => (ctx.escena || []).some((a) => !a.derrotado);

export function htmlDatosArma(a) {
  const mod = textoMod(a.mod);
  return `<span class="mj-hueco-dano">${escapar(a.dano || "Sin daño")}</span><span>${escapar([a.rasgo, a.alcance, a.carga].filter(Boolean).join(" · "))}</span>${mod ? `<span>${mod}</span>` : ""}`;
}

function htmlHueco({ titulo, arma, vacio, boton = "", nota = "", tira = null, clase = "" }) {
  return `<div class="mj-hueco ${arma ? "" : "vacio"} ${tira ? "bloqueado" : ""} ${clase}">
    <span class="mj-hueco-titulo">${titulo}</span>
    ${arma ? `<strong>${escapar(arma.nombre)}</strong><div class="mj-hueco-datos">${arma.umbralMayor !== undefined && !arma.dano
      ? `<span class="mj-hueco-dano">${escapar(arma.puntuacion ?? 0)} de Armadura</span><span>Umbrales ${escapar(arma.umbralMayor ?? "—")} y ${escapar(arma.umbralGrave ?? "—")}</span>` : htmlDatosArma(arma)}</div>` : `<span class="mj-suave">${vacio}</span>`}
    ${nota ? `<span class="mj-hueco-nota">${escapar(nota)}</span>` : ""}${tira ? `<span class="mj-tira" data-color="${escapar(tira.color || "rojo")}">${escapar(tira.motivo || "Bloqueada")}</span>` : ""}${boton}
  </div>`;
}

// Los cinco huecos. `accion` añade el botón de cada arma (en el botín no hay).
export function htmlHuecos(p, { botones = true, coste = "" } = {}) {
  const eq = equipoDe(p);
  const b = (a, accion, texto) => (botones && !eq.atado ? `<button type="button" class="mj-boton-fino" data-accion="${accion}" data-clave="${escapar(claveArma(a))}">${texto}</button>` : "");
  const dosManos = eq.enMano.find((a) => manosDe(a) === 2);
  const enMano = (a) => ({ arma: a, boton: b(a, "guardar-arma", "Guardar") });
  const guardadas = Array.from({ length: Math.max(MAX_GUARDADAS, eq.guardadas.length) }, (_, i) => eq.guardadas[i]);
  return `<div class="mj-huecos">
    <div class="mj-huecos-grupo manos"><h3>En las manos</h3><div>
      ${htmlHueco({ titulo: "Principal", vacio: dosManos && dosManos !== eq.principal ? "Ocupada por la otra" : "Vacío", ...(eq.principal ? enMano(eq.principal) : {}) })}
      ${htmlHueco({ titulo: "Secundaria", vacio: dosManos && dosManos !== eq.secundaria ? `Las dos manos en ${escapar(dosManos.nombre)}` : "Vacío", ...(eq.secundaria ? enMano(eq.secundaria) : {}) })}
    </div></div>
    <div class="mj-huecos-grupo"><h3>Guardadas</h3><div>
      ${guardadas.map((a) => htmlHueco({ titulo: a?.tipo === "secundaria" ? "Secundaria" : "Guardada", arma: a, vacio: "Vacío", boton: a ? b(a, "empunar-arma", `Empuñar${coste}`) : "" })).join("")}
    </div></div>
    <div class="mj-huecos-grupo una"><h3>Puesta</h3><div>
      ${htmlHueco({ titulo: "Armadura", arma: eq.armadura, vacio: "Sin armadura", tira: bloqueoDe(p, "armadura") })}
    </div></div>
  </div>`;
}

function htmlZona(ctx) {
  const p = ctx.personaje;
  const eq = equipoDe(p);
  const combate = enCombate(ctx);
  return `${eq.atado ? `<p class="mj-tira ancha" data-color="${escapar(eq.atado.color || "rojo")}">${escapar(eq.atado.motivo || "No puedes usar las manos")}</p>` : ""}
    ${htmlHuecos(p, { botones: !ctx.soyDJ, coste: combate ? ", 1 de Estrés" : "" })}
    <p class="mj-suave mj-hueco-pie ${ctx.soyDJ ? "oculto" : ""}">${eq.atado ? "Mientras sigas así no puedes cambiar de arma." : combate ? "Estáis en combate: sacar un arma guardada cuesta 1 de Estrés, y te lo marcas tú." : "Con calma, cambiar de arma no cuesta nada."}</p>
    <p class="mj-error-mini" data-error role="alert"></p>
    ${eq.incorporadas.length ? `<h3>Incorporado</h3><div class="mj-incorporado">${eq.incorporadas.map((a) => {
      const l = armaLista(p, a);
      return htmlHueco({ titulo: "No ocupa hueco", arma: a, nota: l.ok ? "Tienes mano libre para usarla" : l.motivo });
    }).join("")}</div>` : ""}
    ${eq.confiscadas.length ? `<h3>No lo tienes</h3><div class="mj-incorporado">${eq.confiscadas.map((a) => htmlHueco({ titulo: "Fuera de tu alcance", arma: a, tira: bloqueoDe(p, `arma:${claveArma(a)}`) })).join("")}</div>` : ""}`;
}

function pintar(ctx) {
  const p = ctx.personaje;
  return `${cabeza(`Equipo de ${p.nombre || ""}`)}
    <div class="mj-equipo-hoja">
      <div id="mj-huecos">${htmlZona(ctx)}</div>
      <div class="mj-encima">
        <div><label class="mj-etq" for="mj-inventario">Objetos</label>
          <textarea id="mj-inventario" data-campo="inventario" placeholder="Lo que llevas encima: un objeto por línea.">${escapar(p.inventario || "")}</textarea></div>
        <div><label class="mj-etq" for="mj-oro">Oro</label>
          <input id="mj-oro" data-campo="oro" value="${escapar(p.oro || "")}" placeholder="Puñados, bolsas, cofres…" autocomplete="off">
          <span class="mj-estado-guardado" aria-live="polite">Se guarda solo.</span></div>
      </div>
    </div>`;
}

async function cambiar(ctx, r, texto) {
  if (!r.ok) return errorEnCapa(`${r.motivo}.`);
  try {
    await updateDoc(doc(db, "personajes", ctx.personajeId), { enMano: r.enMano, actualizado: serverTimestamp() });
    registrar({ personajeId: ctx.personajeId, personajeNombre: ctx.personaje?.nombre, jugadorUid: ctx.uid, autor: ctx.usuario, texto });
    anunciarEnMesa(ctx, texto.charAt(0).toLowerCase() + texto.slice(1));
  } catch (e) {
    errorEnCapa(e?.code === "permission-denied" ? "Tu DJ tiene que actualizar las reglas de Firebase." : "No se ha podido cambiar. Inténtalo de nuevo.");
  }
}
const nombreDe = (p, clave) => (p.armas || []).find((a) => claveArma(a) === clave)?.nombre || "un arma";

registrarCapa("inventario", {
  pintar,
  alAbrir: () => prepararGuardado(["oro", "inventario"]),
  // Al cambiar la ficha solo se repintan los huecos: los textos que se están escribiendo no se tocan.
  refrescar: (ctx, raiz) => {
    const zona = raiz.querySelector("#mj-huecos");
    const html = htmlZona(ctx);
    if (zona && zona._html !== html) { zona.innerHTML = html; zona._html = html; }
    for (const campo of ["inventario", "oro"]) {
      const el = raiz.querySelector(`[data-campo="${campo}"]`);
      if (el && el !== document.activeElement && el.value !== (ctx.personaje[campo] || "")) el.value = ctx.personaje[campo] || "";
    }
  },
  acciones: {
    "empunar-arma": (b, ctx) => {
      const r = empunar(ctx.personaje, b.dataset.clave);
      const sale = r.guarda?.length ? ` y guarda ${r.guarda.map((a) => a.nombre).join(" y ")}` : "";
      cambiar(ctx, r, `Saca ${nombreDe(ctx.personaje, b.dataset.clave)}${sale}${enCombate(ctx) ? " (1 de Estrés)" : ""}`);
    },
    "guardar-arma": (b, ctx) => cambiar(ctx, guardar(ctx.personaje, b.dataset.clave), `Guarda ${nombreDe(ctx.personaje, b.dataset.clave)}`)
  }
});

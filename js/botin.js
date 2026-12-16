// El botín: lo que el DJ pone sobre la mesa y cada jugador reclama. Aquí, las cuentas (sin pantalla).
// Datos:
//   botines/{id}       — los que prepara el DJ: { nombre, nota, objetos: [objeto] }. Solo los ve él.
//   mesa/botin         — el que está a la vista: lo mismo más { abierto, unidades: ["<objeto>__<n>"] }.
//   reclamos/{unidad}  — quién se queda cada unidad: { uid, personajeId, objetoId, de, suelta }.
//                        Crear uno que ya existe falla: así, si dos van a la vez a por lo último, gana el primero.
// Objeto: { id, clase: "arma" | "armadura" | "objeto", cantidad, nombre, especial } más los campos de cada clase.
// Al cambiar un arma por otra, la que se deja (`suelta`) vuelve al botín con la unidad "suelto__<unidad>".
// Nada pasa a las fichas hasta que el DJ cierra el reparto.
import { equipoDe, caben, colocar, claveArma, bloqueoDe, calcularValores } from "./equipo.js";

export const MAX_UNIDADES = 12;
export const CLASES = { arma: "Arma", armadura: "Armadura", objeto: "Objeto" };
export const unidadesDe = (objetos) => objetos.flatMap((o) => Array.from({ length: Math.max(1, Math.min(MAX_UNIDADES, Number(o.cantidad) || 1)) }, (_, i) => `${o.id}__${i}`));

const CAMPOS_ARMA = ["rasgo", "alcance", "dano", "carga", "tipo", "especial", "habilidades", "mod"];
const CAMPOS_ARMADURA = ["umbralMayor", "umbralGrave", "puntuacion", "especial", "habilidades"];
const copiar = (o, campos) => Object.fromEntries(campos.filter((k) => o[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));

// Lo que se ve: los objetos del DJ y, detrás, lo que han ido dejando los jugadores.
export function listaBotin(botin, reclamos) {
  const propios = (botin?.objetos || []).map((o) => ({ ...o, unidades: unidadesDe([o]) }));
  const sueltos = Object.entries(reclamos).filter(([, r]) => r.suelta).map(([id, r]) => ({
    ...r.suelta.datos, id: `suelto__${id}`, clase: r.suelta.clase, nombre: r.suelta.nombre, de: id, deUid: r.uid, unidades: [`suelto__${id}`]
  }));
  return [...propios, ...sueltos].map((o) => ({ ...o, libres: o.unidades.filter((u) => !reclamos[u]) }));
}

const misReclamos = (reclamos, uid) => Object.entries(reclamos).filter(([, r]) => r.uid === uid).map(([unidad, r]) => ({ unidad, ...r }));

// La ficha tal como quedaría con sus reclamos. La usan el jugador (para verlo antes) y el DJ (para repartir).
export function aplicarReclamos(p, reclamos, uid, lista) {
  const objeto = (id) => lista.find((o) => o.id === id);
  const mios = misReclamos(reclamos, uid);
  const dejadas = new Set(mios.filter((r) => r.suelta?.clase === "arma").map((r) => r.suelta.clave));
  let armadura = p.armadura || null;
  const nuevas = [], cosas = [];
  for (const r of mios) {
    const o = objeto(r.objetoId);
    if (!o) continue;
    if (o.clase === "arma") nuevas.push({ id: r.unidad, nombre: o.nombre, ...copiar(o, CAMPOS_ARMA) });
    else if (o.clase === "armadura") armadura = { nombre: o.nombre, umbralMayor: 0, umbralGrave: 0, puntuacion: 0, especial: "", ...copiar(o, CAMPOS_ARMADURA) };
    else cosas.push(o);
  }
  const armas = [...(p.armas || []).filter((a) => !dejadas.has(claveArma(a))), ...nuevas];
  return { armas, armadura, nuevas, cosas, mios, enMano: colocar(p, armas, nuevas), cambiaArmadura: armadura !== (p.armadura || null) };
}

// ¿Puede reclamar esto? { ok } o { ok: false, motivo, dejar: [{ clase, clave, nombre, datos }] } si puede a cambio de algo suyo.
export function planReclamo(p, reclamos, uid, lista, o) {
  if (!o) return { ok: false, motivo: "" };
  if (!o.libres.length) return { ok: false, motivo: "Ya no quedan" };
  if (o.deUid === uid) return { ok: false, motivo: "Lo has dejado tú: devuelve lo que cogiste a cambio" };
  const atado = bloqueoDe(p, "manos");
  if (atado) return { ok: false, motivo: atado.motivo || "No puedes usar las manos" };
  const r = aplicarReclamos(p, reclamos, uid, lista);
  if (o.clase === "objeto") return { ok: true };
  if (o.clase === "armadura") {
    if (r.cambiaArmadura) return { ok: false, motivo: "Ya has cogido otra armadura: devuélvela antes" };
    if (!p.armadura?.nombre || bloqueoDe(p, "armadura")) return { ok: true };
    return { ok: false, motivo: "Solo puedes llevar una armadura", dejar: [{ clase: "armadura", clave: "armadura", nombre: p.armadura.nombre, datos: copiar(p.armadura, CAMPOS_ARMADURA) }] };
  }
  const armas = equipoDe({ ...p, armas: r.armas }).armas;
  if (caben([...armas, o])) return { ok: true };
  const dejar = armas.filter((a) => !r.nuevas.includes(a) && caben([...armas.filter((x) => x !== a), o]))
    .map((a) => ({ clase: "arma", clave: claveArma(a), nombre: a.nombre, datos: copiar(a, CAMPOS_ARMA) }));
  return { ok: false, motivo: dejar.length ? "No te queda hueco" : "No te queda hueco: devuelve antes algo de lo que has cogido", dejar };
}

// Lo que se escribe en cada ficha al cerrar. `fichas` = { personajeId: ficha }.
export function repartir(botin, reclamos, fichas, bib) {
  const bruta = listaBotin(botin, reclamos);
  // Lo que dejó un jugador se toma de su ficha de verdad, no de lo que dijo su navegador.
  const lista = bruta.map((o) => {
    if (!o.de) return o;
    const r = reclamos[o.de];
    const p = fichas[r.personajeId];
    const real = r.suelta.clase === "armadura" ? p?.armadura : (p?.armas || []).find((a) => claveArma(a) === r.suelta.clave);
    return real ? { ...o, ...real, id: o.id } : o;
  });
  const uids = [...new Set(Object.values(reclamos).map((r) => r.uid))];
  const cambios = [];
  for (const uid of uids) {
    const id = Object.values(reclamos).find((r) => r.uid === uid).personajeId;
    const p = fichas[id];
    if (!p) continue;
    const r = aplicarReclamos(p, reclamos, uid, lista);
    const datos = { armas: r.armas, enMano: r.enMano };
    const avisos = [];
    if (r.cambiaArmadura) {
      datos.armadura = r.armadura;
      datos.armaduraAnterior = p.armadura || null;
      const auto = calcularValores({ ...p, armadura: r.armadura }, bib);
      datos.valores = { ...(p.valores || {}) };
      const manual = p.manual || [];
      for (const k of ["umbralMayor", "umbralGrave", "armaduraMax"]) if (!manual.includes(k)) datos.valores[k] = auto[k];
      datos.recursos = { ...(p.recursos || {}), armadura: Math.min(Number(p.recursos?.armadura) || 0, Number(datos.valores.armaduraMax) || 0) };
      if (p.bloqueos?.armadura) { const { armadura: _, ...resto } = p.bloqueos; datos.bloqueos = resto; }
      const aMano = manual.filter((k) => ["evasion", "umbralMayor", "umbralGrave", "armaduraMax"].includes(k));
      if (aMano.length) avisos.push(`${p.nombre} cambia de armadura y tiene valores puestos a mano: revísalos en su ficha.`);
    }
    if (r.cosas.length) datos.inventario = [String(p.inventario || "").trimEnd(), ...r.cosas.map((o) => `- ${o.nombre}${o.especial ? `: ${String(o.especial).split("\n")[0]}` : ""}`)].filter(Boolean).join("\n");
    const gana = [...r.nuevas.map((a) => a.nombre), ...(r.cambiaArmadura ? [r.armadura.nombre] : []), ...r.cosas.map((o) => o.nombre)];
    const deja = r.mios.filter((m) => m.suelta).map((m) => m.suelta.nombre);
    cambios.push({ id, uid, nombre: p.nombre, datos, gana, deja, avisos });
  }
  return cambios;
}

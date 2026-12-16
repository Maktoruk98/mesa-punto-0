// Los huecos del equipo: un arma principal y una secundaria en las manos, dos armas guardadas y una
// armadura puesta. Los escudos son armas secundarias. Aquí solo hay cuentas: ni pantalla ni Firebase.
// Campos de un arma que usa este archivo:
//   id            — solo en lo que sale de un botín; en las demás, la clave es el nombre.
//   tipo          — "principal" (si no dice nada) o "secundaria".
//   carga         — "Una mano" o "Dos manos".
//   incorporada   — va en el cuerpo: no ocupa hueco ni se suelta, pero pide mano libre para usarla.
//   mod           — { armadura, evasion }: lo que suma mientras está en la mano (escudos).
// Campos de la ficha:
//   enMano        — claves de las armas que lleva en las manos (lo cambia el propio jugador).
//   bloqueos      — { "manos" | "armadura" | "arma:<clave>" | "carta:<id>": { motivo, color } } (solo el DJ).

export const MAX_GUARDADAS = 2;
export const MANOS = 2;

export const claveArma = (a) => a?.id || a?.nombre || "";
export const esSecundaria = (a) => a?.tipo === "secundaria";
export const manosDe = (a) => (/dos/i.test(a?.carga || "") ? 2 : 1);
export const bloqueoDe = (p, clave) => p?.bloqueos?.[clave] || null;
export const bloqueoArma = (p, a) => bloqueoDe(p, `arma:${claveArma(a)}`);

export function resumenArma(a) {
  return [a.rasgo, a.alcance, a.dano, a.carga].filter(Boolean).join(" · ");
}
export function textoMod(mod = {}) {
  const s = (n) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
  return [mod.armadura ? `${s(Number(mod.armadura))} a la Armadura` : "", mod.evasion ? `${s(Number(mod.evasion))} a la Evasión` : ""].filter(Boolean).join(", ");
}

const sonCompatibles = (a, b) => esSecundaria(a) !== esSecundaria(b) && manosDe(a) + manosDe(b) <= MANOS;

// Qué armas van en la mano: las que diga la ficha si son posibles; si no dice nada, las primeras que quepan.
function elegirEnMano(p, armas) {
  const elegidas = [];
  const probar = (a) => { if (a && !elegidas.includes(a) && (!elegidas.length || (elegidas.length === 1 && sonCompatibles(elegidas[0], a)))) elegidas.push(a); };
  if (Array.isArray(p?.enMano)) p.enMano.forEach((c) => probar(armas.find((a) => claveArma(a) === c)));
  else { probar(armas.find((a) => !esSecundaria(a)) || armas[0]); armas.forEach(probar); }
  return elegidas;
}

// El equipo repartido en sus huecos. Lo confiscado sale aparte: ni ocupa hueco ni se puede usar.
export function equipoDe(p) {
  const todas = (p?.armas || []).filter((a) => a?.nombre);
  const incorporadas = todas.filter((a) => a.incorporada);
  const sueltas = todas.filter((a) => !a.incorporada);
  const confiscadas = sueltas.filter((a) => bloqueoArma(p, a));
  const armas = sueltas.filter((a) => !confiscadas.includes(a));
  const enMano = elegirEnMano(p, armas);
  const manos = enMano.reduce((n, a) => n + manosDe(a), 0);
  return {
    armas, incorporadas, confiscadas, enMano,
    principal: enMano.find((a) => !esSecundaria(a)) || null,
    secundaria: enMano.find(esSecundaria) || null,
    guardadas: armas.filter((a) => !enMano.includes(a)),
    armadura: p?.armadura?.nombre ? p.armadura : null,
    manosLibres: Math.max(0, MANOS - manos),
    atado: bloqueoDe(p, "manos")
  };
}

// ¿Puede atacar ahora con esta arma?
export function armaLista(p, a) {
  const eq = equipoDe(p);
  const b = bloqueoArma(p, a);
  if (b) return { ok: false, motivo: b.motivo || "Bloqueada" };
  if (eq.atado) return { ok: false, motivo: eq.atado.motivo || "No puedes usar las manos" };
  if (a.incorporada) {
    const pide = manosDe(a);
    return eq.manosLibres >= pide ? { ok: true, motivo: "" } : { ok: false, motivo: pide > 1 ? "Necesitas las dos manos libres" : "Necesitas una mano libre" };
  }
  return eq.enMano.includes(a) ? { ok: true, motivo: "" } : { ok: false, motivo: "La llevas guardada" };
}

// Pasar un arma guardada a la mano. Devuelve cómo quedarían las manos y qué se guarda a cambio.
export function empunar(p, clave) {
  const eq = equipoDe(p);
  if (eq.atado) return { ok: false, motivo: eq.atado.motivo };
  const a = eq.guardadas.find((x) => claveArma(x) === clave);
  if (!a) return { ok: false, motivo: "Esa arma no está guardada" };
  const quedan = eq.enMano.filter((x) => sonCompatibles(x, a));
  const guarda = eq.enMano.filter((x) => !quedan.includes(x));
  if (eq.guardadas.length - 1 + guarda.length > MAX_GUARDADAS) return { ok: false, motivo: `No te caben guardadas: ${guarda.map((x) => x.nombre).join(" y ")}` };
  return { ok: true, enMano: [...quedan, a].map(claveArma), guarda };
}

export function guardar(p, clave) {
  const eq = equipoDe(p);
  if (eq.atado) return { ok: false, motivo: eq.atado.motivo };
  if (eq.guardadas.length >= MAX_GUARDADAS) return { ok: false, motivo: "Ya llevas dos armas guardadas" };
  return { ok: true, enMano: eq.enMano.filter((x) => claveArma(x) !== clave).map(claveArma) };
}

// ¿Caben estas armas en los cuatro huecos? En las manos van dos solo si hay principal y secundaria a una mano.
export function caben(armas) {
  const pareja = armas.some((a) => !esSecundaria(a) && manosDe(a) === 1) && armas.some((a) => esSecundaria(a) && manosDe(a) === 1);
  return armas.length - (pareja ? 2 : Math.min(1, armas.length)) <= MAX_GUARDADAS;
}

// Coloca las armas después de un botín: lo que ya llevaba en la mano se queda y lo nuevo entra si cabe.
export function colocar(p, armas, nuevas = []) {
  const antes = equipoDe(p).enMano.map(claveArma);
  const orden = [...antes.filter((c) => armas.some((a) => claveArma(a) === c)), ...nuevas.map(claveArma)];
  const enMano = equipoDe({ ...p, armas, enMano: orden }).enMano;
  if (armas.filter((a) => !a.incorporada && !bloqueoArma(p, a)).length - enMano.length > MAX_GUARDADAS) {
    const buena = armas.filter((a) => !a.incorporada && manosDe(a) === 1);
    const par = [buena.find((a) => !esSecundaria(a)), buena.find(esSecundaria)].filter(Boolean);
    if (par.length === 2) return par.map(claveArma);
  }
  return enMano.map(claveArma);
}

// Los valores de la ficha más lo que suma lo que lleva en la mano (un escudo, por ejemplo).
export function valoresDe(p) {
  const v = { ...(p?.valores || {}) };
  if (bloqueoDe(p, "armadura")) {
    const nivel = Number(p.nivel) || 1;
    Object.assign(v, { armaduraMax: 0, umbralMayor: nivel, umbralGrave: nivel * 2 });
  }
  for (const a of equipoDe(p).enMano) {
    if (Number(a.mod?.armadura)) v.armaduraMax = (Number(v.armaduraMax) || 0) + Number(a.mod.armadura);
    if (Number(a.mod?.evasion)) v.evasion = (Number(v.evasion) || 0) + Number(a.mod.evasion);
  }
  return v;
}

// Valores automáticos a partir de clase, subclase, ascendencia, nivel y armadura.
export function calcularValores(b, bib = {}) {
  const clase = bib[b.claseId];
  const nivel = Number(b.nivel) || 1;
  const comp = Number(b.competencia) || 1;
  const arm = b.armadura || {};
  const tiene = (asc, nombre) => (b.rasgosAscendencia || []).some((r) => r.asc === asc && r.nombre === nombre);
  const conArmadura = !!(arm.nombre || Number(arm.puntuacion));
  let mayor = conArmadura ? Number(arm.umbralMayor || 0) + nivel : nivel;
  let grave = conArmadura ? Number(arm.umbralGrave || 0) + nivel : nivel * 2;
  let evasion = Number(clase?.evasion ?? 10);
  let vida = Number(clase?.vida ?? 6);
  let estres = 6;
  if (tiene("asc-simiah", "Ágil")) evasion += 1;
  if (tiene("asc-giant", "Resistencia")) vida += 1;
  if (tiene("asc-human", "Gran aguante")) estres += 1;
  if (tiene("asc-galapa", "Caparazón")) { mayor += comp; grave += comp; }
  if (b.subclaseId === "sub-school-of-war") vida += 1;
  if (b.subclaseId === "sub-vengeance") estres += 1;
  if (b.subclaseId === "sub-stalwart") { mayor += 1; grave += 1; }
  return { evasion, vidaMax: vida, estresMax: estres, armaduraMax: Number(arm.puntuacion || 0), umbralMayor: mayor, umbralGrave: grave };
}

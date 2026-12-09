// El narrador de la Mesa: las frases que grabó el DJ (audio/narrador/*.mp3) suenan solas cuando
// pasa algo en la mesa. Cada pantalla las detecta y las reproduce por su cuenta, así que todos las
// oyen a la vez sin que nadie pulse nada.
// - Vida: suma lo que un personaje marca en un par de segundos (los jugadores marcan a mano, casilla
//   a casilla) y dice Daño menor (1), Daño mayor (2) o Daño severo (3 o más). Si llega al máximo: Muerte.
// - Estrés al máximo: «Estrés al límite». Armadura toda marcada: «Armadura rota».
// - Miedo que sube: «El miedo crece». Condición nueva en un adversario: su nombre («Vulnerable»…).
// - Tirada crítica: «Crítico». Al entrar en la mesa: «Bienvenida».
// Las demás frases (descansos, tirada en equipo, Esperanza doble o triple, cicatriz…) quedan para la
// botonera del DJ: decir(clave) las reproduce igual.

export const FRASES = {
  "bienvenida": "Bienvenida",
  "dano-menor": "Daño menor", "dano-mayor": "Daño mayor", "dano-severo": "Daño severo",
  "muerte": "Muerte", "estres-al-limite": "Estrés al límite", "armadura-rota": "Armadura rota",
  "el-miedo-crece": "El miedo crece", "critico": "Crítico",
  "doble-esperanza": "Doble esperanza", "triple-esperanza": "Triple esperanza", "tirada-en-equipo": "Tirada en equipo",
  "descanso-corto": "Descanso corto", "descanso-largo": "Descanso largo", "cicatriz": "Cicatriz",
  "aturdido": "Aturdido", "camuflado": "Camuflado", "cautivado": "Cautivado", "cegado": "Cegado", "corroido": "Corroído",
  "desorientado": "Desorientado", "dormido": "Dormido", "envenenado": "Envenenado", "horrorizado": "Horrorizado",
  "inconsciente": "Inconsciente", "inmovilizado": "Inmovilizado", "marcado": "Marcado", "oculto": "Oculto",
  "silenciado": "Silenciado", "vulnerable": "Vulnerable"
};

const VENTANA_MS = 2200;   // tiempo para juntar las casillas que se marcan seguidas
const clave = (texto) => String(texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/\s+/g, "-");

export function crearNarrador({ volumen = () => 70, activo = () => true } = {}) {
  const cola = [];
  let sonando = null;
  let ultimo = { clave: "", en: 0 };
  const audios = {};

  function audio(k) {
    if (!audios[k]) { audios[k] = new Audio(`audio/narrador/${k}.mp3`); audios[k].preload = "auto"; }
    return audios[k];
  }
  function siguiente() {
    if (sonando || !cola.length) return;
    const k = cola.shift();
    const a = audio(k);
    sonando = a;
    a.volume = Math.max(0, Math.min(1, volumen() / 100));
    a.currentTime = 0;
    const fin = () => { a.removeEventListener("ended", fin); a.removeEventListener("error", fin); sonando = null; siguiente(); };
    a.addEventListener("ended", fin);
    a.addEventListener("error", fin);
    a.play().catch(fin); // el navegador puede bloquearlo si aún no se ha pulsado nada en la página
  }
  // Reproduce una frase; la misma frase repetida en menos de 1,5 s no se dice dos veces.
  function decir(k, { forzar = false } = {}) {
    if (!FRASES[k] || (!forzar && !activo())) return;
    const ahora = Date.now();
    if (ultimo.clave === k && ahora - ultimo.en < 1500) return;
    ultimo = { clave: k, en: ahora };
    if (cola.length > 3) cola.shift();
    cola.push(k);
    siguiente();
  }
  // Precarga las frases que saltan solas, para que no haya retraso la primera vez.
  ["dano-menor", "dano-mayor", "dano-severo", "muerte", "el-miedo-crece", "critico"].forEach(audio);

  // ---- personajes: { id: { recursos: {vida, estres, armadura}, max: {vida, estres, armadura} } } ----
  const previos = {};
  const golpes = {};   // id -> { suma, temporizador }
  function observarCartas(cartas) {
    for (const [id, c] of Object.entries(cartas)) {
      const r = c?.recursos || {}, m = c?.max || {};
      const vida = Number(r.vida) || 0, estres = Number(r.estres) || 0, armadura = Number(r.armadura) || 0;
      const p = previos[id];
      previos[id] = { vida, estres, armadura };
      if (!p) continue; // primera vez que lo vemos: no hay cambio que narrar
      if (vida > p.vida) {
        const g = golpes[id] || (golpes[id] = { suma: 0, temporizador: null });
        g.suma += vida - p.vida;
        clearTimeout(g.temporizador);
        const muere = Number(m.vida) > 0 && vida >= Number(m.vida);
        g.temporizador = setTimeout(() => {
          decir(muere ? "muerte" : g.suma >= 3 ? "dano-severo" : g.suma === 2 ? "dano-mayor" : "dano-menor");
          g.suma = 0;
        }, muere ? 400 : VENTANA_MS);
      } else if (vida < p.vida && golpes[id]) {
        // Ha desmarcado (se había equivocado): se descuenta.
        golpes[id].suma = Math.max(0, golpes[id].suma - (p.vida - vida));
      }
      if (estres > p.estres && Number(m.estres) > 0 && estres >= Number(m.estres)) decir("estres-al-limite");
      if (armadura > p.armadura && Number(m.armadura) > 0 && armadura >= Number(m.armadura)) decir("armadura-rota");
    }
  }

  let miedoPrevio = null, miedoTemporizador = null;
  function observarMiedo(valor) {
    const v = Number(valor) || 0;
    if (miedoPrevio !== null && v > miedoPrevio) {
      clearTimeout(miedoTemporizador);
      miedoTemporizador = setTimeout(() => decir("el-miedo-crece"), 1200);
    }
    miedoPrevio = v;
  }

  const condicionesPrevias = {};
  let escenaVista = false;
  function observarEscena(adversarios) {
    for (const a of adversarios) {
      const ahora = new Set((a.condiciones || []).map(clave));
      const antes = condicionesPrevias[a.id];
      condicionesPrevias[a.id] = ahora;
      if (!escenaVista || !antes) continue;
      for (const k of ahora) if (!antes.has(k) && FRASES[k]) decir(k);
    }
    escenaVista = true;
  }

  return { decir, observarCartas, observarMiedo, observarEscena };
}

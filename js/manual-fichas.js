// Contenido de «Lo esencial» del Manual: fichas cortas, explicadas fácil, con su juguete.
// Resumen propio en español de las reglas de Daggerheart (guías de los capítulos 1 a 4 hechas para Larry).
// Cada ficha: { id, tema, titulo, frase, icono, cuerpo (html), juguete?, libro? (texto a buscar en «El libro») }

export const IMG = {
  esperanza: "img/mesa/r-esperanza.webp", vida: "img/mesa/r-vida.webp", estres: "img/mesa/r-estres.webp",
  armadura: "img/mesa/r-armadura.webp", miedo: "img/dj/miedo.webp"
};
export const ficha = (k, extra = "") => `<img class="man-tok ${extra}" src="${IMG[k]}" alt="" aria-hidden="true">`;

export const TEMAS = {
  jugar: { t: "Jugar", sub: "Lo que pasa en la mesa", c1: "#8f74ff", c2: "#3b2a8a" },
  dirigir: { t: "Dirigir", sub: "Tus herramientas de DJ", c1: "#e8a33d", c2: "#7a4a10" },
  personajes: { t: "Personajes", sub: "Crear, leer la hoja y subir de nivel", c1: "#3cc9b0", c2: "#0f5a4f" }
};

// Iconos de trazo (24×24). Los que son fichas usan las imágenes de la mesa.
const S = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICONOS = {
  dados: S('<path d="M12 2l8.5 5v10L12 22l-8.5-5V7z"/><path d="M12 2v6M3.5 7L12 12l8.5-5M12 12v10"/>'),
  d6: S('<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/>'),
  regla: S('<circle cx="12" cy="20" r="2"/><path d="M6 20a6 6 0 0 1 12 0M2 20a10 10 0 0 1 20 0"/>'),
  etiqueta: S('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="7.5" r="1.5"/>'),
  equipo: S('<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M2 20c0-3 3-5 6-5s6 2 6 5M12 20c0-3 2-5 4-5s6 2 6 5"/>'),
  tienda: S('<path d="M3 20L12 4l9 16zM12 4v16M8 20l4-6 4 6"/>'),
  calavera: S('<path d="M12 3a7 7 0 0 0-7 7c0 2.5 1.3 4.4 3 5.5V19h8v-3.5c1.7-1.1 3-3 3-5.5a7 7 0 0 0-7-7z"/><circle cx="9.5" cy="10.5" r="1.4"/><circle cx="14.5" cy="10.5" r="1.4"/><path d="M10 19v2M14 19v2"/>'),
  foco: S('<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.5 2.5M16.5 16.5L19 19M5 19l2.5-2.5M16.5 7.5L19 5"/>'),
  moneda: S('<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>'),
  claqueta: S('<path d="M4 9h16v10H4zM4 9l3-5h3l-3 5M10 4h3l-3 5M16 4h3l-3 5"/>'),
  diana: S('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>'),
  d20: S('<path d="M12 2l9 5.5v9L12 22l-9-5.5v-9z"/><path d="M12 2L7 11h10zM7 11l5 11 5-11M3 7.5L7 11M21 7.5L17 11M3 16.5L7 11M21 16.5L17 11"/>'),
  reloj: S('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>'),
  espadas: S('<path d="M4 4l10 10M14 14l2 2-2 2-2-2M4 4h3l9 9M20 4l-10 10M10 14l-2 2 2 2 2-2M20 4h-3l-9 9"/>'),
  monstruo: S('<path d="M5 20v-8a7 7 0 0 1 14 0v8l-2-2-2 2-2-2-2 2-2-2-2 2z"/><circle cx="9.5" cy="11" r="1.3"/><circle cx="14.5" cy="11" r="1.3"/>'),
  ficha: S('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 11h6M9 15h4"/>'),
  estrella: S('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
  persona: S('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'),
  flecha: S('<path d="M4 20L20 4M20 4h-7M20 4v7"/>'),
  libro: S('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 5v16M8 7h7M8 11h7"/>')
};

const L = (xs) => `<ul class="man-lista">${xs.map((x) => `<li>${x}</li>`).join("")}</ul>`;
const caja = (cls, t, x) => `<div class="man-caja ${cls}"><strong>${t}</strong><div>${x}</div></div>`;
const ejemplo = (x) => `<p class="man-ejemplo"><span>Ejemplo</span>${x}</p>`;

export const FICHAS = [
  /* ===================== JUGAR ===================== */
  {
    id: "dualidad", tema: "jugar", icono: ICONOS.dados, titulo: "La tirada de Dualidad",
    frase: "Dos dados de 12: uno de Esperanza y otro de Miedo. Los sumas y miras cuál ha salido más alto.",
    juguete: "dados", libro: "Tiradas de acción",
    cuerpo: `
      <ol class="man-pasos">
        <li><b>El DJ dice qué rasgo usas</b> (Agilidad, Fuerza…) y la <b>Dificultad</b>: el número que hay que igualar o superar.</li>
        <li><b>Tiras los dos d12</b> y sumas: dado de Esperanza + dado de Miedo + tu rasgo. Si una Experiencia encaja, pagas ${ficha("esperanza")} 1 Esperanza y sumas su bonificador (+2 al empezar).</li>
        <li><b>¿Llegas a la Dificultad?</b> Éxito. ¿No llegas? Fallo.</li>
        <li><b>Mira qué dado ha sacado más.</b> Ese dado «manda» y dice si la cosa va con Esperanza o con Miedo.</li>
      </ol>
      <div class="man-resultados">
        ${caja("r-critico", "Los dos iguales: ¡crítico!", `«Sí, y además…». Éxito siempre, aunque no llegues. ${ficha("esperanza")} +1 Esperanza, ${ficha("estres")} quitas 1 Estrés y, si atacabas, haces daño extra.`)}
        ${caja("r-exito-esp", "Éxito con Esperanza", `«Sí, y…». Consigues lo que querías y ${ficha("esperanza")} ganas 1 Esperanza.`)}
        ${caja("r-exito-mie", "Éxito con Miedo", `«Sí, pero…». Lo consigues, con un coste. ${ficha("miedo")} El DJ gana 1 Miedo.`)}
        ${caja("r-fallo-esp", "Fallo con Esperanza", `«No, pero…». No sale y hay consecuencias, aunque ${ficha("esperanza")} ganas 1 Esperanza.`)}
        ${caja("r-fallo-mie", "Fallo con Miedo", `«No, y encima…». Sale mal de verdad. ${ficha("miedo")} El DJ gana 1 Miedo.`)}
      </div>
      <p class="man-nota">Si algo es fácil o imposible, no se tira: ya se sabe lo que pasa. Solo se tira cuando el resultado es dudoso e interesante.</p>`
  },
  {
    id: "ventaja", tema: "jugar", icono: ICONOS.d6, titulo: "Ventaja y desventaja",
    frase: "Un d6 extra: con ventaja lo sumas, con desventaja lo restas.",
    juguete: "dados", libro: "Ventaja y desventaja",
    cuerpo: `
      ${L([
        "<b>Ventaja</b>: tiras un d6 más y lo <b>sumas</b>.",
        "<b>Desventaja</b>: tiras un d6 más y lo <b>restas</b>.",
        "Se anulan una a una: dos ventajas y una desventaja dejan <b>una ventaja</b>.",
        "Se decide <b>antes</b> de tirar, nunca después de ver los dados.",
        `<b>Ayudar a un aliado</b>: gastas ${ficha("esperanza")} 1 Esperanza, cuentas cómo ayudas y tu compañero suma un d6 de ventaja.`,
        "<b>Los enemigos</b> no usan d6: el DJ tira un segundo d20 y se queda con el mejor (ventaja) o el peor (desventaja)."
      ])}
      <p class="man-nota">No es lo mismo que la Dificultad: la Dificultad dice lo difícil que es la tarea; la ventaja, si las circunstancias te echan una mano o te la ponen difícil.</p>`
  },
  {
    id: "esperanza-miedo", tema: "jugar", icono: `<img src="${IMG.esperanza}" alt="">`, titulo: "Esperanza y Miedo",
    frase: "Las fichas de la suerte: la Esperanza es de los jugadores; el Miedo, del DJ.",
    libro: "Dualidad, Esperanza y Miedo",
    cuerpo: `
      <div class="man-dos">
        <div class="man-col man-col-esp">
          <h4>${ficha("esperanza", "grande")} Esperanza</h4>
          <p>Empiezas con <b>2</b>. Máximo <b>6</b>.</p>
          <p class="man-sub">Cómo se gana</p>
          ${L(["Tirando con Esperanza (aunque falles).", "Con un crítico.", "Preparándote en un descanso (2 si lo haces con compañeros)."])}
          <p class="man-sub">En qué se gasta</p>
          ${L(["<b>1</b>: usar una Experiencia (+2).", "<b>1</b>: ayudar a un aliado (le das un d6 de ventaja).", "<b>3</b>: el rasgo de Esperanza de tu clase.", "<b>3</b>: una tirada en equipo (una vez por sesión)."])}
        </div>
        <div class="man-col man-col-mie">
          <h4>${ficha("miedo", "grande")} Miedo</h4>
          <p>El DJ empieza con <b>uno por jugador</b>. Máximo <b>12</b>.</p>
          <p class="man-sub">Cómo se gana</p>
          ${L(["1 cada vez que alguien tira con Miedo.", "Descanso corto: 1d4.", "Descanso largo: 1d4 + número de personajes."])}
          <p class="man-sub">En qué se gasta</p>
          ${L(["Interrumpir a los jugadores y hacer un movimiento.", "Hacer un movimiento extra en tu turno, como dar el foco a otro enemigo.", "Los rasgos de Miedo de enemigos y entornos.", "Sumar la Experiencia de un enemigo a su tirada."])}
        </div>
      </div>`
  },
  {
    id: "dano", tema: "jugar", icono: `<img src="${IMG.vida}" alt="">`, titulo: "Daño y umbrales",
    frase: "Cuanto más fuerte el golpe, más corazones tachas: 1, 2 o 3.",
    juguete: "dano", libro: "Evasión, puntos de Vida",
    cuerpo: `
      ${L([
        "Compara el daño con tus <b>umbrales</b> (en la hoja ya llevan tu nivel sumado).",
        `Por debajo del umbral Mayor: ${ficha("vida")} tachas <b>1</b> punto de Vida.`,
        `Igual o más que el Mayor: ${ficha("vida")}${ficha("vida")} tachas <b>2</b>.`,
        `Igual o más que el Severo: ${ficha("vida")}${ficha("vida")}${ficha("vida")} tachas <b>3</b>.`,
        `<b>Armadura</b>: antes de tachar, puedes marcar ${ficha("armadura")} 1 hueco de armadura (uno por ataque) para bajar un escalón: Severo → Mayor → Menor → nada.`,
        "Si tachas el <b>último</b> punto de Vida, toca elegir un movimiento de muerte."
      ])}
      ${ejemplo("Tus umbrales son 7 y 14. Te dan un golpe de 10: es Mayor, tachas 2. Si marcas un hueco de armadura, baja a Menor y tachas solo 1.")}
      <p class="man-nota"><b>Daño en un crítico</b>: el máximo de los dados más una tirada normal. <b>Resistencia</b>: el daño se queda en la mitad. <b>Inmunidad</b>: no te hace nada.</p>`
  },
  {
    id: "estres", tema: "jugar", icono: `<img src="${IMG.estres}" alt="">`, titulo: "El Estrés",
    frase: "La barra del cansancio: algunas cosas cuestan Estrés.",
    libro: "Evasión, puntos de Vida",
    cuerpo: `
      ${L([
        `Todos empiezan con ${ficha("estres")} <b>6</b> huecos (como mucho 12 al subir de nivel).`,
        "Se marca para usar algunos rasgos, o cuando el DJ te ofrece «lo consigues, pero marca 1 Estrés».",
        "Si marcas el <b>último</b>, quedas <b>Vulnerable</b> (todo contra ti con ventaja) hasta que cures al menos 1.",
        `Si tienes que marcar Estrés y ya no te quedan huecos, tachas ${ficha("vida")} 1 punto de Vida en su lugar.`,
        "Se cura descansando, con un crítico o con algún rasgo."
      ])}`
  },
  {
    id: "alcances", tema: "jugar", icono: ICONOS.regla, titulo: "¿A qué distancia está?",
    frase: "Seis bandas, desde «lo toco» hasta «no lo alcanzo».",
    juguete: "alcances", libro: "Mapas, alcance y movimiento",
    cuerpo: `
      ${L([
        "No se mide en metros exactos: se usan bandas. Toca cada anillo del dibujo para verlo.",
        "El alcance de un arma es su <b>máximo</b>: también vale para más cerca.",
        "Para dar a un <b>grupo</b>, tienen que estar juntos (Muy cerca de un punto). Se tira un ataque y un daño para todos.",
        "<b>Moverse con prisas</b> (más allá de Cerca o como acción principal) pide una tirada de Agilidad.",
        "Un enemigo con el foco se mueve hasta Cerca <b>gratis</b> y actúa. Ir más lejos le gasta la acción."
      ])}
      <p class="man-nota">Con cuadrícula (opcional): Cuerpo a cuerpo 1 casilla, Muy cerca 3, Cerca 6, Lejos 12, Muy lejos 13 o más.</p>`
  },
  {
    id: "condiciones", tema: "jugar", icono: ICONOS.etiqueta, titulo: "Condiciones",
    frase: "Tres pegatinas que cambian cómo te atacan o cómo te mueves.",
    libro: "Condiciones",
    cuerpo: `
      <div class="man-tres">
        <div class="man-cond c-oculto"><span class="man-cond-ico">👁️‍🗨️</span><strong>Oculto</strong><p>Nadie te ve ni sabe dónde estás. Todo lo que te tiren tiene <b>desventaja</b>.</p><small>Se pierde al dejarte ver, al acercarse alguien que te ve o al atacar.</small></div>
        <div class="man-cond c-restringido"><span class="man-cond-ico">⛓️</span><strong>Restringido</strong><p><b>No puedes moverte</b>, pero sí actuar desde donde estás.</p><small>Atado, atrapado, enganchado…</small></div>
        <div class="man-cond c-vulnerable"><span class="man-cond-ico">🎯</span><strong>Vulnerable</strong><p>Estás en mala posición. Todo lo que te tiren tiene <b>ventaja</b>.</p><small>Derribado, sorprendido, sin Estrés libre…</small></div>
      </div>
      ${L(["La misma condición no se acumula dos veces.", "Las <b>temporales</b> se quitan con una tirada (la Dificultad la pone el DJ). Un enemigo puede usar su foco para soltarse.", "Las <b>especiales</b> solo se quitan haciendo lo que diga su texto."])}`
  },
  {
    id: "especiales", tema: "jugar", icono: ICONOS.equipo, titulo: "Tiradas especiales",
    frase: "Reacción, grupo, en equipo, ataque… variantes de la misma tirada.",
    libro: "Tipos especiales de tirada",
    cuerpo: `
      <div class="man-mini-cartas">
        ${caja("", "Reacción", "Para esquivar o aguantar algo. El DJ dice el rasgo. No da Esperanza ni Miedo y nadie te puede ayudar. Con un crítico te libras del todo.")}
        ${caja("", "De grupo", "Varios hacen algo juntos. Uno es el líder y tira. Los demás hacen una reacción: +1 al líder por cada acierto y −1 por cada fallo.")}
        ${caja("", "En equipo", `Una vez por sesión, gastas ${ficha("esperanza")} 3 Esperanza. Los dos tiráis y elegís un resultado para ambos. Si atacáis, el daño se suma. Con Esperanza ganáis 1 cada uno; con Miedo, el DJ gana 1 por cada uno.`)}
        ${caja("", "De ataque", "Contra la Dificultad del enemigo. Si aciertas: tantos dados de daño como tu Competencia, más el número fijo del arma (por ejemplo, 1d8+1).")}
        ${caja("", "Sin arma", "Puñetazo o patada con Fuerza o Destreza: un d4 de daño por cada punto de Competencia.")}
        ${caja("", "De Lanzamiento", "Para la magia de tus cartas. Usa el rasgo de Lanzamiento de tu subclase. Si hace daño, cuenta también como ataque.")}
      </div>`
  },
  {
    id: "foco", tema: "jugar", icono: ICONOS.foco, titulo: "El foco y el combate",
    frase: "No hay turnos: el foco va de un jugador a otro hasta que algo sale mal.",
    libro: "El flujo del juego",
    cuerpo: `
      <div class="man-ciclo">${["El DJ describe la escena", "Todos preguntan", "Se responde", "Alguien actúa (y se tira si hace falta)", "La escena cambia… y vuelta a empezar"].map((x, i) => `<div><span>${i + 1}</span>${x}</div>`).join("")}</div>
      ${L([
        "En combate no hay iniciativa ni rondas. Los jugadores se pasan el foco haciendo cosas…",
        `…hasta que alguien <b>falla</b> o <b>tira con Miedo</b>, o el DJ gasta ${ficha("miedo")} 1 Miedo para interrumpir.`,
        "Entonces el foco pasa al DJ, que da protagonismo a un enemigo (y, pagando Miedo, a más).",
        "Un enemigo con el foco suele: acercarse hasta Cerca y atacar, usar una acción suya, quitarse una condición o correr hasta Lejos."
      ])}`
  },
  {
    id: "descansos", tema: "jugar", icono: ICONOS.tienda, titulo: "Descansos",
    frase: "Parar para curarse. Cada personaje elige dos cosas que hacer.",
    libro: "Descanso corto",
    cuerpo: `
      <div class="man-dos">
        <div class="man-col"><h4>☕ Corto <small>(una hora)</small></h4>
          ${L([`${ficha("vida")} Curar heridas: 1d4 + tu tier.`, `${ficha("armadura")} Reparar armadura: 1d4 + tu tier.`, `${ficha("estres")} Quitar Estrés: 1d4 + tu tier.`, `${ficha("esperanza")} Prepararte: +1 Esperanza (2 si es con compañeros).`])}
          <p class="man-dj">${ficha("miedo")} El DJ gana 1d4 Miedo.</p></div>
        <div class="man-col"><h4>🌙 Largo <small>(unas horas)</small></h4>
          ${L([`${ficha("vida")} Curar <b>toda</b> la Vida.`, `${ficha("estres")} Quitar <b>todo</b> el Estrés.`, `${ficha("armadura")} Reparar <b>toda</b> la armadura.`, `${ficha("esperanza")} Prepararte: +1 Esperanza (2 con compañeros).`, "Avanzar en un proyecto largo."])}
          <p class="man-dj">${ficha("miedo")} El DJ gana 1d4 + número de personajes, y puede avanzar una cuenta atrás larga.</p></div>
      </div>
      ${L(["Se puede repetir la misma opción dos veces.", "En cualquier descanso se cambian libremente las cartas entre la mano y la reserva.", "Como mucho, 3 descansos cortos seguidos; el siguiente tiene que ser largo.", "Si interrumpen un corto, no cuenta. Si interrumpen un largo, cuenta como corto."])}`
  },
  {
    id: "muerte", tema: "jugar", icono: ICONOS.calavera, titulo: "El último corazón",
    frase: "Al tachar tu último punto de Vida, eliges una de tres puertas.",
    juguete: "muerte", libro: "Muerte",
    cuerpo: `<p>Toca cada puerta para ver qué hay detrás. En «Arriesgarlo todo» puedes tirar los dados de verdad.</p>
      <p class="man-nota"><b>Cicatrices</b>: si al evitar la muerte sacas una, tachas para siempre un hueco de Esperanza. Si tachas el último, toca despedirse del personaje.</p>`
  },
  {
    id: "oro", tema: "jugar", icono: ICONOS.moneda, titulo: "El oro",
    frase: "Puñados, bolsas y cofres. Diez de uno hacen uno del siguiente.",
    libro: "Oro",
    cuerpo: `
      <div class="man-oro"><div><span class="man-oro-ico">🪙</span><b>10 puñados</b></div><span>=</span><div><span class="man-oro-ico">💰</span><b>1 bolsa</b></div><span>·</span><div><span class="man-oro-ico">💰×10</span><b>10 bolsas</b></div><span>=</span><div><span class="man-oro-ico">🧰</span><b>1 cofre</b></div></div>
      ${L(["Al llenar una fila, marcas una de la siguiente y borras las anteriores.", "El libro no pone precios: el DJ decide cuánto cuesta cada cosa en su partida."])}`
  },

  /* ===================== DIRIGIR ===================== */
  {
    id: "turno-dj", tema: "dirigir", icono: ICONOS.claqueta, titulo: "Tu turno de DJ",
    frase: "Cuando alguien falla o tira con Miedo, te toca mover a ti.",
    juguete: "movimientos", libro: "Hacer movimientos",
    cuerpo: `
      <p class="man-sub">¿Cuándo haces un movimiento?</p>
      <div class="man-chips-gr">${["Alguien tira con Miedo", "Alguien falla", "Hacen algo que trae consecuencias sí o sí", "Te dejan una ocasión de oro", "Te miran esperando qué pasa"].map((x) => `<span>${x}</span>`).join("")}</div>
      ${L([
        "<b>Suave</b> (fallo con Esperanza): das información nueva y les dejas reaccionar.",
        "<b>Duro</b> (cualquier tirada con Miedo): la cosa pasa sin darles opción.",
        "Puedes empezar la sesión suave e ir apretando hacia el final.",
        "En un éxito con Miedo, no estropees su éxito: el coste viene por otro lado (un enemigo que llega, un obstáculo nuevo)."
      ])}`
  },
  {
    id: "gastar-miedo", tema: "dirigir", icono: `<img src="${IMG.miedo}" alt="">`, titulo: "Gastar el Miedo",
    frase: "Tu bolsa de sustos. Gástala para crear tensión, nunca para fastidiar.",
    libro: "Gastar Miedo",
    cuerpo: `
      <p class="man-sub">Cuánto gastar según la escena</p>
      <div class="man-barras">${[["Pasajera", "Charlar, informarse, comprar", 1, "0–1"], ["Menor", "Un trayecto, una pelea pequeña", 3, "1–3"], ["Normal", "Una buena pelea, un viaje peligroso", 4, "2–4"], ["Importante", "Contra un Líder o un Solitario", 8, "4–8"], ["El clímax", "El jefe final del arco", 12, "6–12"]]
        .map(([t, x, n, r]) => `<div class="man-barra-fila"><span class="man-barra-t"><b>${t}</b><small>${x}</small></span><span class="man-barra"><i style="--n:${n}"></i></span><b class="man-barra-n">${r}</b></div>`).join("")}</div>
      <p class="man-sub">Si llegas a una pelea con mucho Miedo (más de 10)</p>
      ${L(["<b>Empieza tú</b>: interrumpe y da el foco a un enemigo para abrir el combate.", "<b>Ritmo constante</b>: un movimiento por turno más uno pagado con Miedo.", "<b>Entrada fuerte</b>: da el foco a casi todos los enemigos en tu primer turno.", "<b>Hasta que alguien acierte</b>: si un ataque falla, paga Miedo y da el foco a otro."])}
      <p class="man-nota">Acumular Miedo sin gastarlo es un error típico. Si no tiene rasgo de Miedo, puedes inventarle uno: paga 1 y haz algo grande.</p>`
  },
  {
    id: "dificultad", tema: "dirigir", icono: ICONOS.diana, titulo: "Poner la Dificultad",
    frase: "Pregúntate solo: ¿cómo de difícil es esto ahora mismo?",
    juguete: "dificultad", libro: "Fijar la Dificultad",
    cuerpo: `
      ${L(["No tiene que ser múltiplo de 5, y puede salirse de 5–30 si la historia lo pide.", "Puedes decirla en voz alta o guardarla en secreto: las dos formas funcionan.", "<b>Contra un enemigo</b>, la Dificultad es la de su ficha.", "<b>Grados</b>: cuanto más lejos del número, más (o menos) información les das.", "<b>Sin ficha</b>: haz que el PNJ tire un d20 + su Experiencia y eso es la Dificultad."])}`
  },
  {
    id: "tiradas-dj", tema: "dirigir", icono: ICONOS.d20, titulo: "Tus tiradas: el d20",
    frase: "Tú no usas los d12: tiras un d20 y sumas el ataque del enemigo.",
    juguete: "d20", libro: "Tiradas de ataque de un adversario",
    cuerpo: `
      <ol class="man-pasos">
        <li>Tira <b>1d20</b> (dos si hay ventaja o desventaja, y te quedas con el mejor o el peor).</li>
        <li>Suma el <b>ATK</b> de la ficha. Si pagas ${ficha("miedo")} 1 Miedo, suma también una Experiencia del enemigo.</li>
        <li>Compara con la <b>Evasión</b> del personaje. Si la igualas o la superas, le das y haces el daño de la ficha.</li>
        <li>Un <b>20 natural</b> siempre acierta y es crítico: máximo de los dados de daño + una tirada normal.</li>
      </ol>
      ${L(["Si fallas, invita al jugador a contar cómo lo esquiva.", "Los enemigos casi nunca hacen tiradas de acción: mejor pide a los personajes una reacción.", "Si un rasgo obliga a un enemigo a reaccionar: d20 contra la Dificultad que diga el rasgo."])}`
  },
  {
    id: "cuenta-atras", tema: "dirigir", icono: ICONOS.reloj, titulo: "Cuentas atrás",
    frase: "Un dado que va bajando. Cuando llega a 0, pasa lo que tenías preparado.",
    juguete: "cuenta", libro: "Cuentas atrás (para el DJ)",
    cuerpo: `
      ${L(["Piensa tres cosas: <b>qué la pone en marcha</b>, <b>qué la hace bajar</b> y <b>qué pasa al llegar a 0</b>.", "<b>Normal</b>: baja 1 cada vez que un personaje tira, salga bien o mal. Cortas (2–4) para algo que va a pasar sí o sí; largas (5 o más) para tensión de toda la escena.", "<b>De progreso</b>: lo que quieren los jugadores. Baja más cuanto mejor tiran.", "<b>De consecuencia</b>: lo que temen. Baja más cuanto peor tiran.", "<b>Persecución</b>: dos cuentas, una para cada bando; el que huye empieza más bajo según la ventaja que lleve.", "<b>Larga</b> (varias sesiones): una fila de casillas que baja en cada descanso largo."])}`
  },
  {
    id: "combate", tema: "dirigir", icono: ICONOS.espadas, titulo: "Montar un combate",
    frase: "Tienes unos puntos para «comprar» enemigos. Así no te pasas ni te quedas corto.",
    juguete: "combate", libro: "Guía de batalla",
    cuerpo: `
      <p>Puntos de partida: <b>(3 × número de personajes) + 2</b>. Con 4 personajes, 14 puntos.</p>
      ${L(["Prueba la calculadora: elige cuántos son, marca los ajustes y añade enemigos.", "Los enemigos que aparecen invocados por un rasgo no cuentan.", "Ajusta la fórmula según veas lo fuerte que es tu grupo."])}`
  },
  {
    id: "tipos-enemigo", tema: "dirigir", icono: ICONOS.monstruo, titulo: "Los 10 tipos de enemigo",
    frase: "Cada tipo tiene su papel en la pelea. Toca uno para ver cómo usarlo.",
    juguete: "tipos", libro: "Los diez tipos de adversario",
    cuerpo: ""
  },
  {
    id: "ficha-enemigo", tema: "dirigir", icono: ICONOS.ficha, titulo: "Leer la ficha de un enemigo",
    frase: "Qué es cada número de la ficha y para qué sirve.",
    juguete: "ficha-enemigo", libro: "Anatomía de una ficha",
    cuerpo: `
      <p class="man-sub">Palabras que verás en los rasgos</p>
      <div class="man-mini-cartas">
        ${caja("", "Pasivo", "Funciona siempre, sin hacer nada.")}
        ${caja("", "Acción", "Se usa en lugar del ataque cuando le das el foco.")}
        ${caja("", "Reacción", "Salta sola cuando pasa algo (recibe daño, acierta…). No hace falta pagar Miedo para interrumpir.")}
        ${caja("", "Rasgo de Miedo", `Algo gordo que cuesta ${ficha("miedo")} Miedo. Cambia la escena.`)}
        ${caja("", "Horda (X)", "Cuando ha perdido la mitad de su Vida, su ataque pasa a hacer X.")}
        ${caja("", "Esbirro (X)", "Cae con cualquier daño. Por cada X de daño, cae otro esbirro al que también le hubieras dado.")}
        ${caja("", "Implacable (X)", "Puede tener el foco hasta X veces en tu turno.")}
        ${caja("", "Lento", "La primera vez que le das el foco solo se prepara (pon una ficha). La siguiente, actúa.")}
      </div>`
  },
  {
    id: "consejos", tema: "dirigir", icono: ICONOS.estrella, titulo: "Consejos de oro para dirigir",
    frase: "Las ideas que te guían cuando dudas.",
    libro: "Principios del DJ",
    cuerpo: `
      <div class="man-dos">
        <div class="man-col man-col-esp"><h4>✨ Haz esto</h4>${L(["<b>Empieza y acaba en la historia</b>: la ficción decide cuándo se tira y qué pasa.", "<b>Colabora</b>: los jugadores son tu equipo. Sé fan de sus personajes.", "<b>Llena el mundo</b> de vida, maravilla y peligro.", "<b>Pregunta</b> y usa las respuestas: «¿cómo es el mercado de tu barrio?».", "<b>Que cada tirada importe</b>: tira solo cuando hay algo en juego.", "<b>Juega para descubrir</b> qué pasa; no lleves la trama atada.", "<b>Falla hacia delante</b>: aunque fallen, la historia avanza."])}</div>
        <div class="man-col man-col-mie"><h4>⚠️ Evita esto</h4>${L(["Hacer quedar mal a los héroes: si fallan, que sea porque el rival es bueno.", "Decir siempre qué rasgo usar: deja que lo propongan.", "Alargar escenas que ya no dan más de sí.", "Tener una sola solución para cada problema.", "Planificarlo todo al milímetro.", "Guardar el Miedo sin gastarlo."])}</div>
      </div>`
  },

  /* ===================== PERSONAJES ===================== */
  {
    id: "crear", tema: "personajes", icono: ICONOS.persona, titulo: "Crear un personaje en 9 pasos",
    frase: "De la clase a las conexiones con el grupo, paso a paso.",
    juguete: "crear", libro: "Creación de personajes",
    cuerpo: ""
  },
  {
    id: "rasgos", tema: "personajes", icono: ICONOS.estrella, titulo: "Los 6 rasgos",
    frase: "Seis números que dicen en qué es bueno tu personaje.",
    libro: "Paso 3",
    cuerpo: `
      <div class="man-rasgos">${[["Agilidad", "Esprintar · Saltar · Maniobrar", "🏃"], ["Fuerza", "Levantar · Golpear · Agarrar", "💪"], ["Destreza", "Controlar · Esconder · Manipular", "🎯"], ["Instinto", "Percibir · Sentir · Navegar", "👂"], ["Presencia", "Encantar · Actuar · Engañar", "🎭"], ["Conocimiento", "Recordar · Analizar · Comprender", "📚"]]
        .map(([t, v, e]) => `<div class="man-rasgo"><span>${e}</span><strong>${t}</strong><small>${v}</small></div>`).join("")}</div>
      <p>Al crear el personaje repartes estos números entre los seis, como quieras:</p>
      <div class="man-reparto">${["+2", "+1", "+1", "0", "0", "−1"].map((x) => `<span>${x}</span>`).join("")}</div>
      <p class="man-nota">Los verbos son ejemplos, no límites. Al subir de nivel, los rasgos que mejoras se marcan y no se pueden volver a subir hasta el siguiente tier.</p>`
  },
  {
    id: "hoja", tema: "personajes", icono: ICONOS.ficha, titulo: "La hoja de personaje",
    frase: "Toca los puntos de la hoja para saber qué va en cada sitio.",
    juguete: "hoja", libro: "Paso 4",
    cuerpo: ""
  },
  {
    id: "subir", tema: "personajes", icono: ICONOS.flecha, titulo: "Subir de nivel",
    frase: "Todo el grupo sube a la vez, más o menos cada tres sesiones.",
    libro: "Subida de nivel",
    cuerpo: `
      <div class="man-tiers">${[["Tier 1", "Nivel 1", 1], ["Tier 2", "Niveles 2–4", 3], ["Tier 3", "Niveles 5–7", 3], ["Tier 4", "Niveles 8–10", 3]].map(([t, n, w]) => `<div style="flex:${w}"><b>${t}</b><small>${n}</small></div>`).join("")}</div>
      <p class="man-sub">Cada vez que subes</p>
      ${L(["Apuntas el nivel nuevo y sumas <b>+1 a tus umbrales</b>.", "Coges <b>una carta de dominio</b> nueva de tu nivel o menos.", "Eliges <b>dos mejoras</b> de la lista."])}
      <p class="man-sub">Al llegar a los niveles 2, 5 y 8 (antes de elegir)</p>
      ${L(["Una <b>Experiencia nueva</b> a +2.", "<b>+1 a la Competencia</b> (un dado de daño más).", "En 5 y 8, además, se borran las marcas de los rasgos."])}
      <p class="man-sub">Las mejoras para elegir</p>
      ${L(["+1 a dos rasgos sin marcar.", `+1 hueco de ${ficha("vida")} Vida.`, `+1 hueco de ${ficha("estres")} Estrés.`, "+1 a dos Experiencias.", "Una carta de dominio más.", "+1 a la Evasión.", "<i>Desde el tier 3</i>: la siguiente carta de subclase, +1 a la Competencia o multiclase (una sola vez)."])}`
  }
];

// Los 10 tipos de enemigo para su juguete.
export const TIPOS_ENEMIGO = [
  { t: "Estándar", c: 2, img: "img/enemigos/agente-patrulla.webp", x: "La columna de cualquier pelea. Hacen de muro entre los héroes y los que disparan o apoyan, o llegan como refuerzos de un Líder.", tip: "Casi todo en la media de su tier; brillan por sus rasgos." },
  { t: "Esbirro", c: 1, n: "por grupo", x: "Montones de enemigos que caen de un golpe. Cada uno tiene 1 de Vida. Un grupo del tamaño del de los jugadores cuesta 1 punto.", tip: "Ataque en grupo: paga 1 Miedo y atacan todos juntos a un objetivo." },
  { t: "Bruto", c: 4, img: "img/enemigos/antidisturbios.webp", x: "Encaja golpes tremendos y los devuelve. Va a por el que tenga más cerca mientras otros atacan de lejos.", tip: "Mucha Vida, umbrales altos y daño Mayor o Severo." },
  { t: "Acechador", c: 2, x: "Golpea y se esconde. No quiere quedarse cuerpo a cuerpo.", tip: "Si es listo, ignora a los tanques y va a por los más débiles." },
  { t: "A distancia", c: 2, img: "img/enemigos/tirador.webp", x: "Pega fuerte desde lejos y divide la atención del grupo.", tip: "Ponlos separados, con otros enemigos en medio. Si los alcanzan, caen rápido." },
  { t: "Apoyo", c: 1, x: "Ayuda a los suyos, pone condiciones o frena a los héroes.", tip: "No pongas muchos. Protégelos con Estándar y distrae con un Bruto." },
  { t: "Social", c: 1, x: "Un duelo de ingenio, no de espadas. Piensa qué quiere y qué le haría ceder.", tip: "Dale una manía memorable." },
  { t: "Líder", c: 3, img: "img/enemigos/sargento.webp", x: "Da el foco a varios aliados a la vez, los potencia o llama refuerzos.", tip: "Sin aliados se queda corto: acompáñalo de enemigos que aprovechen sus rasgos." },
  { t: "Solitario", c: 5, x: "Un gran enemigo que protagoniza la pelea él solo.", tip: "Suele tener Implacable para actuar varias veces por turno." },
  { t: "Horda", c: 2, x: "Un grupo numeroso tratado como un solo enemigo. Pega fuerte al principio y la mitad cuando pierde la mitad de su Vida.", tip: "«2/PV» quiere decir que cada punto de Vida son dos miembros." }
];

export const PASOS_CREAR = [
  { t: "Clase y subclase", x: "La clase dice qué sabe hacer tu personaje toda la campaña; la subclase lo afina. Hay 9 clases con 2 subclases cada una.", tip: "Las tienes todas en Manual › Cartas y clases." },
  { t: "Herencia", x: "La <b>ascendencia</b> es su linaje (cómo es por fuera) y da dos rasgos. La <b>comunidad</b> es dónde creció y da uno.", tip: "Se supone que todos comparten un idioma común." },
  { t: "Rasgos", x: "Reparte <b>+2, +1, +1, 0, 0 y −1</b> entre Agilidad, Fuerza, Destreza, Instinto, Presencia y Conocimiento.", tip: "La guía de cada clase sugiere un reparto, pero puedes cambiarlo." },
  { t: "Números de la hoja", x: `Copia la <b>Evasión</b> y la <b>Vida</b> de tu clase. Todos empiezan con ${ficha("estres")} <b>6 de Estrés</b> y ${ficha("esperanza")} <b>2 de Esperanza</b>.`, tip: "La Evasión es lo que tiene que sacar el DJ para darte." },
  { t: "Equipo", x: `Un arma a dos manos, o una a una mano más una secundaria. Una armadura: apunta sus umbrales <b>sumando tu nivel</b> y tus ${ficha("armadura")} huecos de armadura. Más: antorcha, cuerda, provisiones, un puñado de oro y una poción (de Vida o de Estrés).`, tip: "Al nivel 1, la Competencia es 1: un dado de daño por ataque." },
  { t: "Trasfondo", x: "Contesta unas preguntas sobre su pasado y su forma de ser. También puedes dejarlo abierto y descubrirlo jugando.", tip: "Cuéntale al DJ lo que quieras que salga en la partida." },
  { t: "Experiencias", x: "Dos frases cortas sobre lo que sabe hacer o ha vivido, a <b>+2</b>. Concretas: «Contrabandista del puerto» mejor que «Habilidoso».", tip: "No pueden dar poderes: «Asesino» sí, «Mata de un golpe» no." },
  { t: "Cartas de dominio", x: "Tu clase tiene dos dominios. Elige <b>dos cartas de nivel 1</b> de entre ellos (una de cada o las dos del mismo).", tip: "Si dos jugadores comparten dominio, mejor que elijan cartas distintas." },
  { t: "Conexiones", x: "Presentad los personajes y cada uno responde una pregunta de otro jugador sobre su relación.", tip: "Se puede rechazar una pregunta que no encaje." }
];

// Puntos de la hoja de personaje (en % sobre la imagen).
export const PUNTOS_HOJA = [
  { x: 3, y: 8, t: "Quién es", d: "Nombre, pronombres, herencia (ascendencia + comunidad), clase, subclase y nivel." },
  { x: 3, y: 16.5, t: "Los 6 rasgos", d: "Aquí van los +2, +1, +1, 0, 0 y −1. Debajo de cada uno, verbos de ejemplo de lo que cubre." },
  { x: 3, y: 26, t: "Evasión y armadura", d: "La Evasión es lo que tiene que sacar un enemigo para darte. Los cuadraditos son los huecos de armadura: marca uno para bajar un escalón el daño." },
  { x: 3, y: 36.5, t: "Daño y salud", d: "Los umbrales Menor, Mayor y Severo (ya con tu nivel sumado). Debajo, los puntos de Vida y el Estrés que vas tachando." },
  { x: 3, y: 54, t: "Esperanza", d: "Hasta 6 fichas. Debajo, el rasgo de Esperanza de tu clase (cuesta 3)." },
  { x: 3, y: 64.5, t: "Experiencias", d: "Tus frases a +2. Pagas 1 Esperanza para sumar una a una tirada." },
  { x: 3, y: 78, t: "Oro", d: "Puñados, bolsas y cofre. Diez de uno hacen uno del siguiente." },
  { x: 3, y: 87.5, t: "Rasgo de clase", d: "Lo que hace única a tu clase." },
  { x: 50, y: 25.5, t: "Armas activas", d: "Primaria y secundaria: nombre, rasgo con el que se ataca, alcance y dado de daño. Los cuadraditos de Competencia dicen cuántos dados tiras." },
  { x: 50, y: 50, t: "Armadura activa", d: "Sus umbrales base, su puntuación (cuántos huecos te da) y su rasgo." },
  { x: 50, y: 61, t: "Inventario", d: "Lo que llevas encima: cuerda, pociones, objetos…" },
  { x: 50, y: 73, t: "Armas de inventario", d: "Hasta dos armas de repuesto. En peligro, cambiar de arma cuesta 1 Estrés; con calma o en un descanso, es gratis." }
];

export const MOVIMIENTOS_DJ = {
  suaves: ["Muestra cómo reacciona el mundo a lo que han hecho.", "Hazles una pregunta y construye con la respuesta.", "Un PNJ actúa según lo que quiere.", "Tira de los objetivos de un personaje para empujarlo a actuar.", "Señala una amenaza que se acerca fuera de escena.", "Revela una verdad incómoda o un peligro que no esperaban.", "Haz que marquen 1 Estrés como consecuencia."],
  duros: ["Sepáralos: que el grupo tenga que dividirse.", "Haz algo que los personajes no ven venir.", "Enséñales el daño colateral de lo que ha pasado.", "Quítale a un enemigo una condición o un efecto.", "Cambia el entorno: algo se derrumba, se incendia, se cierra.", "Da el foco a un enemigo y que actúe.", "Captura a alguien o algo importante.", "Usa el pasado de un personaje en su contra.", "Quítales una oportunidad para siempre."]
};

export const ALCANCES = [
  { t: "Cuerpo a cuerpo", m: "Lo tocas", x: "A unos pocos pasos como mucho. Para puñetazos, porras y cuchillos." },
  { t: "Muy cerca", m: "1,5–3 m", x: "Ves los detalles finos. Si hay peligro, puedes ponerte cuerpo a cuerpo como parte de tu acción." },
  { t: "Cerca", m: "3–9 m", x: "Como al otro lado de una sala. También puedes llegar cuerpo a cuerpo como parte de tu acción." },
  { t: "Lejos", m: "9–30 m", x: "Ves la silueta, no los detalles. Como una plaza pequeña. Acercarse con seguridad puede pedir Agilidad." },
  { t: "Muy lejos", m: "30–90 m", x: "Apenas distingues una forma. Todo lo de la escena que esté más allá de Lejos." },
  { t: "Fuera de alcance", m: "Más allá", x: "No se puede elegir como objetivo." }
];

export const RASGOS_DIF = [
  ["agilidad", "Agilidad", "AGILITY", ["Esprintar", "Saltar", "Maniobrar"]],
  ["fuerza", "Fuerza", "STRENGTH", ["Levantar", "Golpear", "Agarrar"]],
  ["destreza", "Destreza", "FINESSE", ["Controlar", "Esconder", "Manipular"]],
  ["instinto", "Instinto", "INSTINCT", ["Percibir", "Sentir", "Navegar"]],
  ["presencia", "Presencia", "PRESENCE", ["Encantar", "Actuar", "Engañar"]],
  ["conocimiento", "Conocimiento", "KNOWLEDGE", ["Recordar", "Analizar", "Comprender"]]
];
export const NIVELES_DIF = [[5, "Muy fácil"], [10, "Fácil"], [15, "Normal"], [20, "Difícil"], [25, "Muy difícil"], [30, "Casi imposible"]];

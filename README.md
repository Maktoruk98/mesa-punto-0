# Mesa Punto 0

Mesa de juego online para la campaña de Daggerheart **Punto 0**: fichas vivas, foco, tiradas y herramientas del DJ, todo en español.

## Cómo está hecha

- Web estática en GitHub Pages, sin paso de compilación: HTML, CSS y JavaScript con módulos.
- Firebase (proyecto `mesa-punto-0`): Authentication con usuario y contraseña, y Firestore como base de datos.
- Los usuarios los crea el DJ. Internamente se guardan como `usuario@punto0.example.com`; el jugador solo escribe su usuario.

## Las pantallas

- **La Mesa** (`mesa.html`): la partida compartida. Los jugadores entran aquí (sala de espera y juego); el DJ la abre en otra pantalla para verla como ellos y grabarla.
- **Mi ficha** (`jugador.html`): la ficha completa del jugador fuera de la partida, solicitudes de cambio e historial.
- **Vista del DJ** (`dj.html`): preparar y gestionar todo lo de la campaña.
- **Cabina** (`cabina.html`): La Mesa vista desde la silla del DJ, en violeta. Aquí sale lo secreto: para grabar o proyectar se usa `mesa.html`.

## Archivos

| Archivo | Qué hace |
| --- | --- |
| `index.html` | Pantalla de acceso. El DJ va a la Vista del DJ (`dj.html`); los jugadores, a La Mesa (`mesa.html`) |
| `dj.html` | Vista del DJ: preparar y gestionar (Partida, Fichas, Solicitudes, Historial, Sonidos, Multimedia, Chats, Objetos, Biblioteca, Mundo, Mapa, Puente, Usuarios, Progreso, Notas). Desde aquí se abren la Cabina y La Mesa |
| `dj-nueva.html` | Dirección antigua: redirige a `dj.html` |
| `mesa.html` | La Mesa: sala de espera (quién está, prueba de sonido, entrar o abrir la mesa) y partida. La escena llena la pantalla (imagen, plano de calles, mapa o imagen del DJ); encima, medallones con aro de Vida (compañeros a la izquierda, adversarios a la derecha, sin números) y abajo tu personaje: casillas a mano y herramientas (Acciones, Ficha, Equipo, Mapa, Notas, y Botín cuando hay uno) y foco. Las cinemáticas lo tapan todo. El DJ ve lo mismo sin nada secreto y añade Miedo, Escena, Cuenta atrás, «Botín», «Abrir cambio de cartas» (`mesa/estado.cambioCartas`), «Bloquear equipo», «Mapa a todos» (`mesa/estado.vista`) y «Modo grabación» |
| `js/mesa.js` | La Mesa: presencia (sala y mesa), foco (`presencia.foco`), pintado de la pantalla y controles del DJ (`mesa/estado.escena`, `ambiente`, `cuentaAtras`) |
| `js/equipo.js` | Los huecos, solo cuentas: principal y secundaria en las manos (los escudos son secundarias), dos armas guardadas y una armadura; lo incorporado no ocupa pero pide mano libre; lo que suma un escudo y los bloqueos del DJ |
| `js/habilidades.js` | Todo lo que sabe hacer un personaje, por origen y con su uso (activa, reacción o pasiva). Se corrige en la ficha, en «Cómo se usa cada cosa» (`personajes.clasificacion`) |
| `js/mesa-ficha.js`, `js/mesa-equipo.js` | Las herramientas Ficha (consulta por origen, reserva de cartas) y Equipo (cinco huecos, oro y objetos; `personajes.enMano`) |
| `js/botin.js`, `js/mesa-botin.js`, `js/botines-dj.js` | El botín: las cuentas, el reparto en directo en La Mesa (`mesa/botin`, `reclamos/{unidad}`) y su preparación en la Vista del DJ, en Objetos (`botines/{id}`). Nada llega a las fichas hasta que el DJ cierra. Ejemplo: `datos/botin-mossos.json`. El arsenal (armas, protecciones y equipo de URBANHEART, con su imagen en `img/objetos/`) está en `datos/arsenal.json` y se añade a cualquier botín con «Añadir del arsenal» |
| `js/mesa-jugadores.js` | El DJ bloquea manos, armas, armadura o cartas con un motivo y un color (`personajes.bloqueos`) |
| `css/mesa-acabado.css`, `img/mesa/` | El acabado de La Mesa (metal, cristal, luz, fondo de ciudad) sobre la distribución de `mesa-juego.css`. Las piezas se generan con Blender: `herramientas/render/` (`pip install bpy`) |
| `js/mesa-marco.js` | Lo dibujado de La Mesa: el aro de Vida de los medallones (un tramo por casilla, o continuo para los adversarios) y el marco de tu personaje, calculado con las medidas reales |
| `js/narrador.js`, `audio/narrador/` | El narrador: las frases grabadas por el DJ suenan solas en la Mesa (daño menor/mayor/severo según las casillas de Vida que se marcan de golpe, muerte, estrés al límite, armadura rota, el Miedo crece, condiciones nuevas, crítico, bienvenida). Los audios van con la web, sin Firebase Storage |
| `js/ambiente-dj.js` | Vista del DJ: secciones Sonidos (narrador, efectos, música en bucle y ambiente de la Mesa: hora, tensión, flashback y duración del cambio) y Multimedia (vídeos de YouTube o archivo e imágenes a pantalla completa). La botonera se abre también en miniatura, en otra ventana o flotante encima de todo. Biblioteca en `ambiente/biblioteca`; lo que suena va por `mesa/sonido`, `mesa/musica`, `mesa/tema` y `mesa/multimedia` |
| `js/mesa-ambiente.js` | La Mesa reproduce lo anterior: efectos, música con fundido (baja durante los vídeos), tinte y viñeta según hora y tensión, flashback en sepia, y vídeos o imágenes a pantalla completa |
| `js/mensajes-dj.js` | Vista del DJ: Chats (mensajes privados con cada jugador o para todos, en `mensajes`) y Objetos (catálogo en `dj/objetos`; al dar uno se apunta en el inventario de la ficha y el jugador recibe un aviso, opcionalmente visible para toda la mesa) |
| `js/mesa-mensajes.js` | La Mesa del jugador: avisos al llegar un mensaje u objeto, y la conversación con el DJ (puede responderle en privado) |
| `js/notas-dj.js` | Vista del DJ: Notas (carpetas anidadas y notas con formato e imágenes, en `notasDJ`) y Progreso (objetivos por partes con su estado, en `dj/progreso`). Solo para el DJ |
| `css/vista-acabado.css` | El acabado de la Vista del DJ (metal, cristal y violeta, como la Cabina). Quitándolo se vuelve al aspecto plano de `vista-dj.css` |
| `js/ficha-piezas.js` | Las piezas del editor de fichas: cabecera con medallón, números con − y +, huecos del equipo, cartas y habilidades con su texto. Guarda y escucha `js/fichas.js`: solo escribe lo que has cambiado y conserva lo que dejas a medias al cambiar de ficha |
| `cabina.html`, `js/cabina.js`, `css/cabina-dj.css` | Cabina del DJ, con la composición y el acabado de La Mesa: jugadores a la izquierda (al tocarlos, sus casillas, foco, ficha, equipo, bloquear y sacar), enemigos a la derecha (al tocarlos pasan a la consola), el Miedo en el medallón y la consola del enemigo elegido (Vida, Estrés, daño por nivel o por número, estados, que lo vean o no). Sobre la mesa, el siguiente paso del guion (`dj/guion`). Atajos: Q/W Miedo, A/S cuenta atrás, ←/→ enemigo, 1/2/3 daño, D escribir daño, T tirar, F ficha, G guion |
| `js/cabina-tirar.js`, `js/ataques-dj.js` | Tirar desde la Cabina: el ataque del enemigo elegido contra un personaje, su daño y cualquier fórmula, a la vista de todos (`tiradas`) o solo del DJ (`tiradasDJ`). Si el enemigo está oculto a los jugadores, su tirada pública sale como «Alguien». `ataques-dj.js` es la parte sin pantalla y la comparte la Vista del DJ |
| `js/cabina-voces.js`, `js/voz-audio.js`, `datos/voz-simon.json` | Cabina › Voz Simón: buscador de palabras grabadas por el DJ. «Grabar» lee una lista seguida, la corta por los silencios y guarda cada palabra en `voces` (solo DJ); «Decir» monta la frase escrita, deja cambiar orden y toma, y la hace sonar en la pantalla de Jon (o de quien se elija) con efecto de otra dimensión. Viaja en `mensajes` con `tipo: "voz"`, así solo la recibe su destinatario, y se borra a los 45 s |
| `js/cabina-capas.js` | Lo que abren sus herramientas: enemigos (biblioteca y encuentros preparados), ficha del enemigo, guion, sonido y ambiente, mensajes, pantallas, atajos y cerrar la mesa. Jugadores, Botín, Escena, Cuenta atrás y Mapa son las mismas capas de La Mesa |
| `cabina-bloque.html`, `js/cabina-bloque.js`, `css/cabina.css` | Un solo bloque en otra ventana: `?solo=enemigos`, `jugadores`, `miedo`, `cuenta` o `guion` |
| `js/mesa-ultimo.js` | El último lance, en la cabecera de La Mesa y de la Cabina |
| `img/dj/*.webp` | Iconos violetas de la Cabina y el cristal del Miedo (`herramientas/render/iconosdj.py`) |
| `js/rutas.js` | Rutas por las calles del mapa base (grafo de calles y A*), tramos en línea recta o por una línea de transporte, y el viaje del grupo: cada pantalla calcula dónde va a partir de la hora de salida y la duración |
| `js/mesa-capas.js` | Lo que abren las herramientas de la Mesa, sobre la escena: Acciones en cartas (arma → golpe o carta → objetivo → resumen, y lo anuncia en `tiradas` como `tipo: "anuncio"`), Cartas, Rasgos, Mapa (lee `mapaPublico/capas`, vista Nocturna), Inventario y Notas (se guardan en la ficha) y los formularios del DJ |
| `css/mesa-juego.css` | Estilo de la Mesa |
| `css/mesa-pro.css`, `img/grano.png`, `img/calles.png` | Estilo común de la Vista del DJ y la Cabina: degradados, grano y plano de calles (las imágenes también las usa la Mesa) |
| `jugador.html` | Mi ficha (jugador): ficha completa, solicitudes de cambio e historial, con un botón para entrar en La Mesa |
| `js/escenas-dj.js`, `css/escenas.css` | Mis escenas › Escenas: el creador de escenas (siete cajones: Visual, Audio, Guion, Personajes, Objetos y botín, Del mundo, Recursos; cada cosa marca si entra con «Lanzar todo»), guardado en `escenasDJ/{id}`, y las notas de partida (`notasPartida`) |
| `js/cabina-escenas.js` | Cabina: herramientas Escenas (lanza las escenas preparadas: «Sacar» cada cosa o «Lanzar todo»; Del mundo y Recursos se abren en ventanas) y Notas (notas de partida en `notasPartida`). La antigua herramienta Escena ahora se llama Narrar |
| `js/mensajes-dj.js` (Objetos) | Objetos en cuadrícula: catálogo propio (objetos y NPCs, en `dj/objetos`) y arsenal (`datos/arsenal.json`) con foto, filtros Armas, Armaduras, Objetos y NPCs, y ficha al pinchar (cambiar foto, dar a un jugador, meter en un botín) |
| `js/navegacion.js`, `css/vista-dj.css` | Vista del DJ: Inicio con cinco cuadros y seis espacios (Inicio, Mis escenas, Personajes, Objetos, Mundo, Multimedia) con sus pestañas, más la campana (chats y puente), teclas 1 a 6, dirección por sección (`dj.html#mapa`, con Atrás y Adelante), lo último abierto y el aspecto propio de esta pantalla |
| `js/firebase.js` | Configuración común y utilidades |
| `js/config.js` | Interruptores generales. `JUGADORES_A_MANO = true`: los jugadores marcan sus recursos a mano y tiran con sus dados; quedan apagados su panel de tiradas, el aviso de Armadura y el daño automático del DJ a personajes |
| `js/fichas.js` | Creador de fichas del DJ, en cuatro partes (Quién es, Rasgos y valores, Equipo, Cartas y habilidades); se guarda todo a la vez |
| `js/biblioteca.js` | Biblioteca de cartas del DJ: crear, editar, borrar e importar |
| `js/editor.js` | Barra de formato de las cajas de texto (negrita, cursiva, listas, imágenes) |
| `js/adversarios.js` | Biblioteca de adversarios del DJ: cuadrícula, ficha completa, edición e importación |
| `js/mesa-comun.js` | La mesa como lobby: cartas de la mesa, estados (malherido, caído), golpe/curación y detección de presencia |
| `js/mesa-dj.js` | Pestañas del DJ La mesa (abrir/cerrar, quién está, recursos, sacar), Solicitudes e Historial |
| `js/escena-dj.js` | Adversarios en escena: meterlos desde la biblioteca, Vida/Estrés, daño por umbrales, esbirros, estados y visibilidad |
| `js/dados3d.js` | Dados en 3D (d4, d6, d8, d10, d12, d20) con caída, botes y sonido sintetizado |
| `js/tiradas.js` | Reglas de las tiradas: Dualidad, ventaja/desventaja, fórmulas, daño de arma, d20 y crítico |
| `js/visor-tiradas.js` | Visor compartido: todos ven caer los dados a la vez, con cartel y registro de tiradas |
| `js/tirar-dj.js` | Tiradas del DJ (ataque contra Evasión, daño con umbrales y Armadura, d20, libre; públicas u ocultas) y Miedo |
| `js/puente.js` | Puente entre el chat con Claude y la plataforma: bandeja, cambios con «Aplicar», sugerencias, recordatorios y bocadillos |
| `js/buscador.js` | Buscador general del DJ (cabecera, atajo «/» o Ctrl+K): lleva a cualquier sección, lanza la Cabina o la botonera, enseña lo último abierto y busca a la vez en Mundo, Fichas, Mapa, Cartas, Adversarios y lo pendiente del Puente, sin tildes ni mayúsculas, y abre el resultado en su sección |
| `js/eventos.js` | Eventos: carpetas de adversarios preparados para cada encuentro (Biblioteca › Eventos), con copias editables; en La mesa, el botón «Adversarios» abre la Biblioteca y los eventos para meterlos en escena |
| `js/mundo.js` | Mundo: enciclopedia de Punto 0 con capa pública y capa solo para el DJ |
| `js/mapa.js` | Mapa del DJ: nombres de islas, ciudades y distritos, puntos (edificios y negocios), líneas de transporte, carreteras y caminos (con la opción «Oculto a los jugadores»), reparto aleatorio y deshacer. Se guarda en `mapa/capas`, y una copia sin lo oculto en `mapaPublico/capas` para los jugadores. El punto «El grupo (estáis aquí)» marca dónde está el grupo |
| `js/mapa-vistas.js` | Vistas del mapa: topográfica (curvas cada 50 m y relieve sombreado) y contaminación del aire calculada con el viento elegido |
| `js/mapa-dibujo.js` | Dibujo del mapa al estilo Google Maps sobre canvas: capas, zoom por niveles, etiquetas sin solaparse, arrastre y rueda |
| `js/efectos.js` | Motor de habilidades automatizadas (campo `auto`): modificadores, ventajas, tras impacto, Desplazamiento, Escamas, usos por descanso |
| `js/resolver-dj.js` | Resolución automática: éxito contra la Dificultad, daño a adversarios por umbrales y daño a personajes con elección de Armadura |
| `datos/oficial-nivel1.json` | Contenido oficial de nivel 1 traducido al español, listo para importar |
| `datos/mapa-relieve.json`, `datos/mapa-topo.png` | Relieve para la vista topográfica: curvas de nivel, rejilla de alturas e imagen sombreada (salen del mismo generador) |
| `datos/mapa-base.json` | Mapa base fijo: dos islas (tres ciudades en la mayor y dos en la menor), relieve, ríos, calles, edificios y distritos generados según la forma de cada ciudad |
| `firestore.rules` | Reglas de seguridad; se pegan a mano en la consola de Firebase |

## Estado

Fase 1 en construcción. Hecho: acceso, usuarios, biblioteca de cartas, creador de fichas, fichas vivas (recursos en tiempo real), solicitudes de cambio e historial. Siguiente: objetos y carpeta de pistas, notas del DJ y próxima sesión.

## Licencia del contenido de juego

Este proyecto incluye material del Daggerheart System Reference Document 1.0, © Critical Role, LLC, bajo la Darrington Press Community Gaming License (DPCGL): https://darringtonpress.com/license. La traducción al español es no oficial. Daggerheart y sus marcas pertenecen a Critical Role, LLC. Proyecto no afiliado a Critical Role ni a Darrington Press.

- **Manual** (espacio 7 y cuadro en Inicio): la biblioteca de cartas de dominio y personales, clases, subclases, ascendencias y comunidades (`#seccion-biblioteca`, js/biblioteca.js). Los enemigos viven aparte, en Personajes › Enemigos (`#seccion-enemigos`, js/adversarios.js).
- **Creador de escenas › Personajes**: enemigos y NPCs en casillas con foto, filtros y buscador; añadir un enemigo que ya está suma uno a la cantidad.
- **Manual › Lo esencial** (js/manual.js + js/manual-fichas.js, css/manual.css): 25 tarjetas fáciles en tres temas (Jugar, Dirigir, Personajes) con juguetes: dados de Dualidad, daño y umbrales, alcances, cuenta atrás, calculadora de combate, Dificultad con ejemplos, d20 del DJ, ideas de movimientos, puertas de la muerte, creación paso a paso, hoja de personaje con puntos y los 10 tipos de enemigo. Buscador que mira tarjetas y libro.
- **Manual › El libro** (datos/manual-libro.json): las guías de los capítulos 1–4 con índice y buscador, con los términos de la plataforma (Esperanza, Miedo, PV, Dificultad, DJ…).
- **Cabina › Manual** (js/cabina-manual.js): las mismas tarjetas y juguetes dentro de la Cabina.

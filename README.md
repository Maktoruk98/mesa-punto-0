# Mesa Punto 0

Mesa de juego online para la campaña de Daggerheart **Punto 0**: fichas vivas, foco, tiradas y herramientas del DJ, todo en español.

## Cómo está hecha

- Web estática en GitHub Pages, sin paso de compilación: HTML, CSS y JavaScript con módulos.
- Firebase (proyecto `mesa-punto-0`): Authentication con usuario y contraseña, y Firestore como base de datos.
- Los usuarios los crea el DJ. Internamente se guardan como `usuario@punto0.example.com`; el jugador solo escribe su usuario.

## Archivos

| Archivo | Qué hace |
| --- | --- |
| `index.html` | Pantalla de acceso |
| `dj.html` | Panel del DJ |
| `jugador.html` | Pantalla del jugador |
| `js/firebase.js` | Configuración común y utilidades |
| `firestore.rules` | Reglas de seguridad; se pegan a mano en la consola de Firebase |

## Estado

Fase 1 en construcción. Hecho: acceso y gestión de usuarios. Siguiente: biblioteca de cartas y creador de fichas.

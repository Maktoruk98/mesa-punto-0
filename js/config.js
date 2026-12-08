// Interruptores generales de la Mesa Punto 0.

// Los jugadores llevan sus cuentas a mano (decisión de Larry, 8 dic. 2026):
// marcan Vida, Estrés, Esperanza y Armadura en su ficha y tiran con sus propios dados.
// Con esto en `true` quedan apagados, sin borrarse:
// - el panel de tiradas del jugador (con sus efectos automáticos en Esperanza y Estrés),
// - el aviso de «¿gastas Armadura?» de 20 segundos,
// - el daño automático del DJ a los personajes (sus tiradas de daño salen como número público).
// Poniéndolo en `false` vuelve todo a funcionar como antes.
export const JUGADORES_A_MANO = true;

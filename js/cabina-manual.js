// Capa «Manual» de la Cabina: las tarjetas fáciles con sus juguetes, para consultar sin salir del modo juego.
// No se repinta con los datos de la partida (refrescar vacío), así los juguetes no se reinician solos.
import { registrarCapa, cabeza } from "./mesa-capas.js";
import { htmlManual } from "./manual.js";

registrarCapa("manualDJ", {
  pintar: () => `${cabeza("Manual", "reglas fáciles")}${htmlManual("cabina")}`,
  refrescar: () => {}
});

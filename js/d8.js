// El d8 virtual oficial de la Mesa Punto 0.
// Para cada cara: [abajo, izquierda, derecha], siempre respecto al número
// que se lee en la cara de arriba. Las caras opuestas suman 9.
export const VECINOS_D8 = {
  1: { abajo: 4, izquierda: 3, derecha: 2 },
  2: { abajo: 6, izquierda: 5, derecha: 1 },
  3: { abajo: 7, izquierda: 1, derecha: 5 },
  4: { abajo: 1, izquierda: 7, derecha: 6 },
  5: { abajo: 8, izquierda: 2, derecha: 3 },
  6: { abajo: 2, izquierda: 8, derecha: 4 },
  7: { abajo: 3, izquierda: 4, derecha: 8 },
  8: { abajo: 5, izquierda: 6, derecha: 7 }
};

// Regla de Desplazamiento: qué hace cada resultado del d8 de dirección.
export function direccionDesplazamiento(tirada) {
  if (tirada <= 2) return { direccion: "izquierda", eliges: false };
  if (tirada <= 4) return { direccion: "derecha", eliges: false };
  if (tirada <= 6) return { direccion: "abajo", eliges: false };
  return { direccion: "abajo", eliges: true };
}

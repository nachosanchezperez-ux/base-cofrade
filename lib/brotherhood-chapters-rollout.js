// Ficha por capítulos (modo aplicación en móvil) para todas las Hermandades.
// El piloto (diciembre de 2026: San Benito, El Baratillo, El Amparo, Reina de
// Todos los Santos, el Postigo, la Pastora de San Antonio, San Esteban y el
// Prado) se extiende a todas. Si una ficha concreta no se ve bien por
// capítulos, se excluye aquí por su ID de entidad (un cambio de slug no la
// altera) y vuelve a la versión de lectura.
export const BROTHERHOOD_CHAPTERS_EXCLUDED = Object.freeze([]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function usesBrotherhoodChapters(entityId) {
  const id = String(entityId || '');
  return UUID.test(id) && !BROTHERHOOD_CHAPTERS_EXCLUDED.includes(id);
}

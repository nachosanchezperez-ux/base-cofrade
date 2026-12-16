// Lecturas `.in()` por tandas. PostgREST recibe los filtros en la URL: con
// cientos de identificadores (p. ej. 600 uuid ≈ 22 KB) la petición supera el
// límite y Supabase responde «Bad Request». Cada tanda va en paralelo.
export const IN_BATCH_SIZE = 100

export function inBatches(values = [], size = IN_BATCH_SIZE) {
  const unique = [...new Set(values.filter(Boolean))]
  return Array.from({ length: Math.ceil(unique.length / size) }, (_, index) => unique.slice(index * size, (index + 1) * size))
}

// build(batch) devuelve la consulta de una tanda; check(result) valida y
// devuelve sus filas (por ejemplo, assertRows con su etiqueta).
export async function selectInBatches(values, build, check, size = IN_BATCH_SIZE) {
  const batches = inBatches(values, size)
  if (!batches.length) return []
  const parts = await Promise.all(batches.map(async (batch) => check(await build(batch))))
  return parts.flat()
}

// Ganchos de resolución para ejecutar módulos del servidor de Next fuera de Next
// (piloto y pruebas de HC-INGEST-01A):
//   * «server-only» → módulo vacío (solo protege frente a importarlo en el cliente);
//   * «@/…»         → raíz del repositorio, añadiendo «.js» si falta.
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'server-only') return { url: 'data:text/javascript,export {}', shortCircuit: true }
  if (specifier.startsWith('@/')) {
    let file = path.join(ROOT, specifier.slice(2))
    if (!path.extname(file) || !existsSync(file)) {
      for (const candidate of [`${file}.js`, `${file}.mjs`, path.join(file, 'index.js')]) {
        if (existsSync(candidate)) { file = candidate; break }
      }
    }
    return { url: pathToFileURL(file).href, shortCircuit: true }
  }
  return nextResolve(specifier, context)
}

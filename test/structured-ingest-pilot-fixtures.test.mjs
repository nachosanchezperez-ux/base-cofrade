// HC-INGEST-01A · Los once documentos reales del piloto se interpretan sin errores.
// (El cruce con producción lo hace .github/workflows/structured-ingest-pilot.yml.)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { parseStructuredIngest } from '../lib/ingest/structured/contract.js'

const DIR = new URL('./fixtures/hc-ingest-01a/', import.meta.url)
const EXPECTED = {
  '01-pasacalles-inmaculada-consejo-bandas.json.txt': { format: 'json', kinds: { concierto: 7 } },
  '02-besamanos-inmaculada-artesacro.txt': { format: 'texto', kinds: { culto: 8 } },
  '03-cambio-musical-san-blas-carmona.json': { format: 'json', kinds: { cambio_musical: 1 } },
  '04-cambio-musical-resurreccion-rinconada.txt': { format: 'texto', kinds: { cambio_musical: 1 } },
  '05-cambios-musicales-padre-pio.json': { format: 'json', kinds: { cambio_musical: 2 } },
  '06-cambios-musicales-2027-varios.json': { format: 'json', kinds: { cambio_musical: 2 } },
  '07-igualas-diciembre-provincia.txt': { format: 'texto', kinds: { iguala: 3 } },
  '08-igualas-la-linea-fuera-de-ambito.json': { format: 'json', kinds: { iguala: 2 } },
  '09-procesiones-inmaculada.txt': { format: 'texto', kinds: { procesion: 4 } },
  '10-cultos-esperanza-diciembre.json': { format: 'json', kinds: { culto: 4 } },
  '11-conciertos-navidad-sevilla.json': { format: 'json', kinds: { concierto: 3 } },
}

test('hay once documentos reales (al menos diez) y cubren los cinco tipos del piloto', () => {
  const files = readdirSync(DIR).filter((file) => !file.endsWith('.mjs'))
  assert.deepEqual(files.sort(), Object.keys(EXPECTED).sort())
  const kinds = new Set(Object.values(EXPECTED).flatMap((item) => Object.keys(item.kinds)))
  assert.deepEqual([...kinds].sort(), ['cambio_musical', 'concierto', 'culto', 'iguala', 'procesion'])
})

for (const [file, expected] of Object.entries(EXPECTED)) {
  test(`${file}: se interpreta completo, con fuente y sin errores`, () => {
    const parsed = parseStructuredIngest(readFileSync(new URL(file, DIR), 'utf8'))
    assert.equal(parsed.format, expected.format)
    assert.deepEqual(parsed.errors, [])
    assert.equal(parsed.ok, true)
    const counts = {}
    for (const record of parsed.records) {
      counts[record.kind] = (counts[record.kind] || 0) + 1
      assert.deepEqual(record.errors, [], `registro ${record.index + 1}`)
      assert.match(record.sourceUrl, /^https:\/\//)
      assert.ok(record.evidence, `registro ${record.index + 1} sin evidencia`)
    }
    assert.deepEqual(counts, expected.kinds)
  })
}

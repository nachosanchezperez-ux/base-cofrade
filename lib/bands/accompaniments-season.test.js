import assert from 'node:assert/strict'
import test from 'node:test'

import { partitionAccompanimentsBySeason } from './accompaniments.js'

test('mantiene en la temporada las relaciones históricas que seguían vigentes ese año', () => {
  const current = [
    { brotherhoodName: 'Milagrosa', yearFrom: 2026, yearTo: null },
    { brotherhoodName: 'Futura', yearFrom: 2027, yearTo: null },
  ]
  const historical = [
    { brotherhoodName: 'Humildad', yearFrom: 2022, yearTo: 2026 },
    { brotherhoodName: 'Las Viñas', yearFrom: 2024, yearTo: 2026 },
    { brotherhoodName: 'San Esteban · etapa anterior', yearFrom: 2003, yearTo: 2009 },
  ]

  const season2026 = partitionAccompanimentsBySeason(current, historical, 2026)

  assert.deepEqual(
    season2026.current.map((item) => item.brotherhoodName),
    ['Milagrosa', 'Humildad', 'Las Viñas'],
  )
  assert.deepEqual(season2026.upcoming.map((item) => item.brotherhoodName), ['Futura'])
  assert.deepEqual(
    season2026.historical.map((item) => item.brotherhoodName),
    ['San Esteban · etapa anterior'],
  )

  const season2027 = partitionAccompanimentsBySeason(current, historical, 2027)
  assert.deepEqual(season2027.current.map((item) => item.brotherhoodName), ['Milagrosa', 'Futura'])
  assert.deepEqual(
    season2027.historical.map((item) => item.brotherhoodName),
    ['Humildad', 'Las Viñas', 'San Esteban · etapa anterior'],
  )
})

test('un contrato futuro no marcado como vigente va a próximos, no al histórico (Bollullos · Arahal 2027–2028)', () => {
  const current = [{ brotherhoodName: 'Vigente', yearFrom: 2020, yearTo: null }]
  const historical = [
    { brotherhoodName: 'Esperanza de Arahal', yearFrom: 2027, yearTo: 2028 },
    { brotherhoodName: 'Pilar de Montequinto', yearFrom: 2027, yearTo: null },
    { brotherhoodName: 'Etapa cerrada', yearFrom: 2024, yearTo: 2025 },
  ]

  const season2026 = partitionAccompanimentsBySeason(current, historical, 2026)
  assert.deepEqual(season2026.upcoming.map((item) => item.brotherhoodName), ['Esperanza de Arahal', 'Pilar de Montequinto'])
  assert.deepEqual(season2026.historical.map((item) => item.brotherhoodName), ['Etapa cerrada'])
  assert.deepEqual(season2026.current.map((item) => item.brotherhoodName), ['Vigente'])

  // Llegada la temporada, entra en vigor y deja de ser «próximo».
  const season2027 = partitionAccompanimentsBySeason(current, historical, 2027)
  assert.deepEqual(season2027.upcoming, [])
  assert.deepEqual(season2027.current.map((item) => item.brotherhoodName), ['Vigente', 'Esperanza de Arahal'])
  assert.ok(!season2027.historical.some((item) => item.brotherhoodName === 'Esperanza de Arahal'))
})

test('una salida genérica de Semana Santa es el mismo momento que su día concreto (sin duplicar en Próximos)', async () => {
  const { sameAccompanimentMoment } = await import('./accompaniments.js')
  assert.equal(sameAccompanimentMoment('Martes Santo', 'Martes Santo'), true)
  assert.equal(sameAccompanimentMoment('Martes Santo', 'Estación de Penitencia'), true)
  assert.equal(sameAccompanimentMoment('Semana Santa', 'Martes Santo'), true)
  assert.equal(sameAccompanimentMoment('', 'Viernes Santo'), true)
  // Dos días distintos, o Gloria frente a Semana Santa, no son el mismo.
  assert.equal(sameAccompanimentMoment('Martes Santo', 'Viernes Santo'), false)
  assert.equal(sameAccompanimentMoment('Gloria', 'Estación de Penitencia'), false)
})

test('la salida del Programa no repite un contrato futuro no vigente (Bollullos · Expiración de Carmona 2027)', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../supabase/bands.js', import.meta.url), 'utf8')
  assert.match(source, /futureHistorical\.some\(\(existing\) => sameAccompaniment\(existing, candidate, \{ explicitRange: true \}\)\)/)
  assert.match(source, /sameAccompanimentMoment\(existing\.outingType, candidate\.outingType\)/)
  assert.match(source, /public-band-detail-v7-proximos-sin-duplicados/)
})

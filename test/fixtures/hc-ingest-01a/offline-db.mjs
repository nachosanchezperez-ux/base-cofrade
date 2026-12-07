// Base de datos mínima y documento del circuito sin red de HC-INGEST-01A.
// (Módulo de datos: no contiene pruebas.)
const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const OLD = '2026-10-01T10:00:00Z'
const entity = (id, entity_type, name, status = 'published', slug = '') => ({ id, entity_type, name, slug: slug || `e-${id.slice(-4)}`, status, summary: null, created_at: OLD, updated_at: OLD })

export const M = { sevilla: ID(901), dosHermanas: ID(902), utrera: ID(903) }
export const B = { humildad: ID(1), silencio: ID(2), trinidad: ID(3), trinidadUtrera: ID(4), montemayor: ID(5) }
export const S = { misterio: ID(11), palio: ID(12) }
export const BAND = { gerena: ID(21) }
export const EXISTING_EVENT = ID(31)

export function database() {
  return {
    municipalities: [
      { id: M.sevilla, name: 'Sevilla', slug: 'sevilla', province: 'Sevilla' },
      { id: M.dosHermanas, name: 'Dos Hermanas', slug: 'dos-hermanas', province: 'Sevilla' },
      { id: M.utrera, name: 'Utrera', slug: 'utrera', province: 'Sevilla' },
    ],
    entities: [
      entity(B.humildad, 'brotherhood', 'Humildad y Pilar de Montequinto'),
      entity(B.silencio, 'brotherhood', 'Hermandad del Silencio'),
      entity(B.trinidad, 'brotherhood', 'Hermandad de la Trinidad'),
      entity(B.trinidadUtrera, 'brotherhood', 'Trinidad de Utrera'),
      entity(B.montemayor, 'brotherhood', 'Hermandad de Nuestra Señora de Montemayor de Sevilla'),
      entity(S.misterio, 'step', 'Paso de misterio de la Humildad en Getsemaní'),
      entity(S.palio, 'step', 'Paso de palio de Nuestra Señora del Pilar'),
      entity(BAND.gerena, 'band', 'Banda Municipal de Música de Gerena'),
      entity(EXISTING_EVENT, 'event', 'Igualá de Nuestro Padre Jesús de la Humildad en Getsemaní'),
    ],
    brotherhoods: [
      { entity_id: B.humildad, popular_name: 'Humildad y Pilar', official_name: 'Hermandad de la Humildad en Getsemaní y Pilar', municipality_id: M.dosHermanas, crest_path: null },
      { entity_id: B.silencio, popular_name: 'El Silencio', official_name: 'Primitiva Hermandad de los Nazarenos (El Silencio)', municipality_id: M.sevilla, crest_path: null },
      { entity_id: B.trinidad, popular_name: 'La Trinidad', official_name: 'Hermandad de la Trinidad de Sevilla', municipality_id: M.sevilla, crest_path: null },
      { entity_id: B.trinidadUtrera, popular_name: 'Trinidad', official_name: 'Hermandad de la Trinidad de Utrera', municipality_id: M.utrera, crest_path: null },
      { entity_id: B.montemayor, popular_name: null, official_name: 'Hermandad de Nuestra Señora de Montemayor', municipality_id: M.sevilla, crest_path: null },
    ],
    brotherhood_steps: [
      { id: ID(41), brotherhood_entity_id: B.humildad, step_entity_id: S.misterio, relation_type: 'processional_step', status: 'published', date_to: null, created_at: OLD },
      { id: ID(42), brotherhood_entity_id: B.humildad, step_entity_id: S.palio, relation_type: 'processional_step', status: 'published', date_to: null, created_at: OLD },
    ],
    events: [
      { entity_id: EXISTING_EVENT, event_category: 'crew_call', event_type: 'iguala', event_date: '2026-12-12', event_date_text: null, start_time: '10:00:00', end_time: null, event_status: 'announced', brotherhood_entity_id: B.humildad, municipality_id: M.dosHermanas, created_at: OLD, updated_at: OLD },
    ],
    crew_event_steps: [{ id: ID(51), event_entity_id: EXISTING_EVENT, step_entity_id: S.misterio, is_primary: true, sort_order: 0, status: 'published', created_at: OLD, updated_at: OLD }],
    bands: [{ entity_id: BAND.gerena, municipality_id: null, band_type: 'Banda de música' }],
  }
}

export const DOCUMENT = `CONTRATO: hilo-cofrade/ingesta v1
ORIGEN: chatgpt
FUENTE: https://www.instagram.com/humildad_y_pilar/
TITULO: Convocatorias

TIPO: iguala
HERMANDAD: Humildad y Pilar
LOCALIDAD: Dos Hermanas
PASO: Paso de misterio de la Humildad en Getsemaní
FECHA: 12/12/2026
HORA: 10:00
EVIDENCIA: igualá del misterio el sábado 12
---
TIPO: iguala
HERMANDAD: Humildad y Pilar
LOCALIDAD: Dos Hermanas
PASO: Paso de palio
FECHA: 13/12/2026
HORA: 10:00
EVIDENCIA: igualá del palio el domingo 13
---
TIPO: iguala
HERMANDAD: Hermandad del Silencio
LOCALIDAD: La Línea de la Concepción
FECHA: 21/12/2026
HORA: 21:00
FUENTE_URL: https://www.lalineacofrade.com/silencio-igualas/
---
TIPO: cambio_musical
HERMANDAD: Trinidad
LOCALIDAD: Utrera
BANDA: Banda Municipal de Música de Gerena
POSICION: Tras el paso de palio
JORNADA: Domingo de Ramos
DESDE: 2027
EVIDENCIA: Gerena acompañará al palio en 2027
---
TIPO: culto
CULTO: Besamanos
HERMANDAD: La Trinidad
LOCALIDAD: Sevilla
FECHA: 08/12/2026
HORARIO: 10:00–14:00
EVIDENCIA: besamanos el día 8
---
TIPO: culto
CULTO: Besamanos
HERMANDAD: Montemayor
LOCALIDAD: Sevilla
FECHA: 08/12/2026
HORARIO: 10:00–13:30 y 17:00–21:00
EVIDENCIA: Montemayor, Virgen, día 8`


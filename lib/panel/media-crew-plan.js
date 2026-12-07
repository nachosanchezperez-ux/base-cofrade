import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { loadTableRows } from '@/lib/integrity/snapshot'
import { CERTIFIER_TABLES } from '@/lib/integrity/certifier/tables'
import { buildMediaCrewPlan, serializeMediaCrewPlan } from '@/lib/integrity/certifier/media-crews'
import { madridToday } from '@/lib/integrity/model'

// HC-MEDIA-AUTO-01 · lectura del Panel «Datos → Fotos y cuadrillas».
//
// Mismas tablas y columnas que el certificador editorial (sin duplicar
// consultas propias), con el cliente del Panel: ve también borradores, así que
// las propuestas cuentan con todo lo que existe. Solo SELECT.
export const MEDIA_CREW_TABLES = [
  'entities',
  'events',
  'crew_event_steps',
  'crew_event_agents',
  'step_personnel_periods',
  'brotherhood_steps',
  'brotherhood_images',
  'image_steps',
  'entity_media',
  'media_assets',
  'brotherhoods',
  'outings',
]

const ORDER_COLUMNS = { brotherhoods: 'entity_id', events: 'entity_id' }

export async function loadMediaCrewSnapshot(client) {
  const supabase = client || await createClient()
  const entries = await Promise.all(MEDIA_CREW_TABLES.map(async (table) => [
    table,
    await loadTableRows(supabase, table, CERTIFIER_TABLES[table], { orderBy: ORDER_COLUMNS[table] || 'id' }),
  ]))
  return Object.fromEntries(entries)
}

export async function getMediaCrewPlan({ today = madridToday() } = {}) {
  const snapshot = await loadMediaCrewSnapshot()
  return serializeMediaCrewPlan(buildMediaCrewPlan(snapshot, { today }))
}

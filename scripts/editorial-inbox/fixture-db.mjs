// HC-EDITORIAL-INBOX-01 · Base en memoria para el dry-run de la Bandeja.
//
// Une las exportaciones de solo lectura (lotes, filas actuales y contexto del
// certificador) en las tablas que lee la Bandeja. Si una fila llega completa y
// parcial (p. ej. un acompañamiento), se queda la completa.
import { readFileSync } from 'node:fs'
import path from 'node:path'

function mergeBy(key, ...lists) {
  const map = new Map()
  for (const list of lists) {
    for (const row of list || []) {
      const id = row?.[key]
      if (!id) continue
      map.set(id, { ...(map.get(id) || {}), ...row })
    }
  }
  return [...map.values()]
}

export function loadFixtureDatabase(dir) {
  const read = (name) => JSON.parse(readFileSync(path.join(dir, name), 'utf8'))
  const batches = read('batches.json')
  const existing = read('existing.json')
  const context = read('context.json')
  const list = (value) => (Array.isArray(value) ? value : [])

  return {
    bulk_imports: list(batches.bulk_imports),
    bulk_import_items: list(batches.bulk_import_items),
    audit_log: [],
    entities: list(context.entities),
    brotherhoods: list(context.brotherhoods),
    bands: mergeBy('entity_id', list(context.bands_all), list(existing.bands)),
    municipalities: list(context.municipalities),
    music_accompaniment_periods: mergeBy('id', list(context.periods_ctx), list(existing.music_accompaniment_periods)),
    outings: mergeBy('id', list(context.outings_ctx), list(existing.outings)),
    brotherhood_steps: list(context.brotherhood_steps),
    brotherhood_images: list(context.brotherhood_images),
    image_steps: list(context.image_steps),
    events: list(context.events),
    cults: list(context.cults),
    crew_event_steps: list(context.crew_event_steps),
    crew_event_agents: list(context.crew_event_agents),
    step_personnel_periods: list(context.step_personnel_periods),
    outing_entities: list(context.outing_entities),
    entity_media: [],
    media_assets: [],
    sources: list(existing.sources),
    source_links: list(existing.source_links),
    outing_music_positions: list(existing.outing_music_positions),
    outing_music_assignments: list(existing.outing_music_assignments),
    band_release_tracks: list(existing.band_release_tracks),
    band_releases: list(existing.band_releases),
    band_premieres: list(existing.band_premieres),
    marches: list(existing.marches),
    march_authors: list(existing.march_authors),
    agents: list(existing.agents),
    band_agents: list(existing.band_agents),
    band_names: list(existing.band_names),
    document_imports: [],
  }
}

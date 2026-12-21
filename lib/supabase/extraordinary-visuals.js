import 'server-only'

import { createPublicClient } from '@/lib/supabase/public'
import { getPublishedEntityCoverMediaMap } from '@/lib/supabase/entity-media'
import { loadPublicRowsInBatches } from '@/lib/supabase/public-query-batches'
import { resolveBrotherhoodPalette } from '@/lib/brotherhood-palette'
import { pickExtraordinaryPhoto } from '@/lib/extraordinary-visual'

// Calendario visual de /extraordinarias (#extraordinarias-visual, 17/12/2026),
// en la línea de Vírgenes Coronadas: cada cita con su foto (o el escudo sobre
// los colores de su hermandad) y las bandas enlazadas a su ficha.
// Tres lecturas por lotes para todo el calendario, nunca una por tarjeta:
//   - colores de las hermandades,
//   - portadas publicables de las imágenes y de las hermandades,
//   - bandas publicadas (para enlazar su ficha).
// Si algo falla, lanza: quien llama vuelve al calendario sin estos extras y
// nunca se guarda en caché un calendario sin fotos por un error pasajero.
export async function withExtraordinaryVisuals(outings = []) {
  if (!outings.length) return outings
  const supabase = createPublicClient()

  const brotherhoodIds = [...new Set(outings.map((item) => item.brotherhoodId).filter(Boolean))]
  const imageIds = [...new Set(outings.flatMap((item) => (item.images || []).map((image) => image.id)).filter(Boolean))]
  const bandIds = [...new Set(outings.flatMap((item) => (item.allMusic || []).map((band) => band.bandId)).filter(Boolean))]

  const [colorRows, covers, bandRows] = await Promise.all([
    loadPublicRowsInBatches(brotherhoodIds, (ids) => supabase
      .from('brotherhood_colors')
      .select('id, brotherhood_entity_id, color_name, hex_value, color_role, sort_order, status')
      .in('brotherhood_entity_id', ids),
    'No se pudieron consultar los colores de las hermandades de las extraordinarias'),
    getPublishedEntityCoverMediaMap([...imageIds, ...brotherhoodIds], {
      entityTypesById: new Map([
        ...imageIds.map((id) => [id, 'image']),
        ...brotherhoodIds.map((id) => [id, 'brotherhood']),
      ]),
      throwOnError: true,
    }),
    loadPublicRowsInBatches(bandIds, (ids) => supabase
      .from('entities')
      .select('id, slug, status')
      .in('id', ids)
      .eq('status', 'published'),
    'No se pudieron consultar las bandas de las extraordinarias'),
  ])

  const colorsByBrotherhood = new Map()
  for (const color of colorRows) {
    const list = colorsByBrotherhood.get(color.brotherhood_entity_id) || []
    list.push(color)
    colorsByBrotherhood.set(color.brotherhood_entity_id, list)
  }
  const paletteByBrotherhood = new Map()
  for (const [id, colors] of colorsByBrotherhood) {
    const palette = resolveBrotherhoodPalette(colors)
    paletteByBrotherhood.set(id, { primario: palette.primario, oscuro: palette.oscuro })
  }
  const bandHref = new Map(bandRows.filter((row) => row.slug).map((row) => [row.id, `/bandas/${row.slug}`]))
  const linkBand = (band) => ({ ...band, href: band.bandId ? bandHref.get(band.bandId) || '' : '' })

  return outings.map((item) => {
    const imageCover = (item.images || []).map((image) => image.id && covers.get(image.id)).find(Boolean) || null
    return {
      ...item,
      palette: paletteByBrotherhood.get(item.brotherhoodId) || null,
      photo: pickExtraordinaryPhoto({
        item,
        imageCover,
        brotherhoodCover: item.brotherhoodId ? covers.get(item.brotherhoodId) || null : null,
      }),
      music: (item.music || []).map(linkBand),
      allMusic: (item.allMusic || []).map(linkBand),
    }
  })
}

import 'server-only'

import Link from 'next/link'
import { madridNow } from '@/lib/agenda-clock'
import { nextCultForImage } from '@/lib/publication/connections'
import { getAgendaCofradeSources } from '@/lib/supabase/agenda-cofrade'

// HC-PUBLISH-AUTO-01: el próximo culto dedicado a la Imagen (besamanos, triduo…),
// de la misma lectura en caché que la Agenda y la portada (sin consultas nuevas).
// Si la lectura falla, la ficha sigue sin este dato.
export default async function ImageNextCult({ imageId }) {
  if (!imageId) return null
  let cult = null
  try {
    const { devotions } = await getAgendaCofradeSources()
    cult = nextCultForImage(devotions, imageId, madridNow().today)
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo cargar el próximo culto de la Imagen', {
      imageId,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
  if (!cult) return null

  return (
    <article>
      <small>{cult.ongoing ? 'Culto en curso' : 'Próximo culto'}</small>
      <strong>{cult.label} · {cult.dateLabel}{cult.time ? ` · ${cult.time}` : ''}</strong>
      <Link className="publication-next-link" href={cult.href} prefetch={false}>Ver cultos{cult.more > 0 ? ` (+${cult.more})` : ''} →</Link>
    </article>
  )
}

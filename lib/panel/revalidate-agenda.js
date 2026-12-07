import 'server-only'

import { revalidatePath, revalidateTag } from 'next/cache'

// Las fotos de la Agenda (#agenda-fotos) salen de salidas, cultos, conciertos y
// titulares. Al cambiar cualquiera, se invalidan la Agenda completa, sus
// páginas de periodo (hoy, mañana, fin de semana…) y la portada.
export function revalidateAgendaPhotos() {
  revalidatePath('/agenda-cofrade', 'layout')
  // HC-PUBLISH-AUTO-01: la lectura de la Agenda la reutilizan portada, fichas y guías.
  revalidateTag('public-agenda', { expire: 0 })
  revalidateTag('home-public', { expire: 0 })
}

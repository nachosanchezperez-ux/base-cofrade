// Qué se puede cambiar de un acto desde el lápiz de la Agenda
// (HC-AGENDA-LAPIZ-02). Módulo puro, sin Supabase ni alias.
//
//   1. Foto o cartel del propio acto: culto (cult_media), concierto
//      (entity_media del acto) o salida (outings.hero_image_*). Manda sobre la
//      foto de la imagen titular (lib/agenda-event-photo.js).
//   2. Foto de la imagen titular, la misma de su ficha (HC-AGENDA-LAPIZ-01).
//   3. Escudo de la Hermandad, para los actos que salen sin foto.
//   4. Datos del acto: título, fechas, horario, lugar, estado y descripción.

import { titularEntityId } from './agenda-event-photo.js'

const OUTINGS = new Set(['processions', 'transfers', 'rosaries', 'romeries'])
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function agendaActEditType(item = {}) {
  if (item.category === 'devotions') return 'cult'
  if (item.category === 'concerts') return 'concert'
  if (OUTINGS.has(item.category)) return 'outing'
  return ''
}

export function agendaFrontEditOptions(item = {}) {
  const options = []
  const type = agendaActEditType(item)
  const source = item?.photo?.source || item?.imageSource || ''
  const ownPhoto = source === 'event'
  const id = String(item.id || '')

  if (type === 'cult' && UUID.test(String(item.cultId || ''))) {
    options.push({ key: 'act-photo', sheet: 'photo', kind: 'cult', targetId: item.cultId, targetName: item.title, label: ownPhoto ? 'Cambiar foto o cartel del culto' : 'Añadir foto o cartel del culto', hint: 'Se ve en grande, por delante de la foto de la imagen' })
  } else if (type === 'concert' && UUID.test(id)) {
    options.push({ key: 'act-photo', sheet: 'photo', kind: 'event', targetId: id, targetName: item.title, label: ownPhoto ? 'Cambiar foto o cartel del acto' : 'Añadir foto o cartel del acto', hint: 'Foto o cartel del concierto' })
  } else if (type === 'outing' && UUID.test(id)) {
    options.push({ key: 'act-photo', sheet: 'photo', kind: 'outing', targetId: id, targetName: item.title, label: ownPhoto ? 'Cambiar foto o cartel de la salida' : 'Añadir foto o cartel de la salida', hint: 'La misma de la portada y su ficha' })
  }

  const titular = titularEntityId(item)
  if (titular && UUID.test(String(titular.id))) {
    options.push({ key: 'titular-photo', sheet: 'photo', kind: 'image', targetId: titular.id, targetName: titular.name || item.title, label: `${source === 'titular' ? 'Cambiar' : 'Añadir'} foto de ${titular.name || 'la imagen titular'}`, hint: ownPhoto ? 'La de su ficha; aquí manda la foto del acto' : 'La de su ficha y las rutas de besamanos' })
  }

  if (UUID.test(String(item.brotherhoodId || '')) && type !== 'concert') {
    options.push({ key: 'crest', sheet: 'photo', kind: 'crest', targetId: item.brotherhoodId, targetName: item.organizer || item.title, label: `${item.crestPath ? 'Cambiar' : 'Añadir'} escudo${item.organizer ? ` de ${item.organizer}` : ''}`, hint: 'Sale cuando el acto no tiene foto' })
  }

  if (type && UUID.test(id)) {
    options.push({ key: 'data', sheet: 'data', type, targetId: id, label: 'Editar datos del acto', hint: 'Título, fechas, horario, lugar y estado' })
  }
  return options
}

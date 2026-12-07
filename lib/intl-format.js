// Formateadores de fecha reutilizables (#rendimiento-portada, 07/12/2026).
//
// Crear un Intl.DateTimeFormat cuesta ~0,1 ms; usarlo, ~0,001 ms. La Agenda
// normaliza ~750 actos en cada petición y cada uno creaba hasta ocho
// formateadores: ~220 ms por visita a la portada y a /agenda-cofrade.
// Un formateador no guarda estado entre llamadas, así que compartirlo no cambia
// ningún resultado; la hora sigue saliendo del `now` de cada petición.
const formatters = new Map()

export function dateTimeFormat(locale, options = {}) {
  const key = `${locale}|${JSON.stringify(options)}`
  let formatter = formatters.get(key)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options)
    formatters.set(key, formatter)
  }
  return formatter
}

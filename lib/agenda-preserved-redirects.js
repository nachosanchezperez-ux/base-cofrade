// URL conservadas de la Agenda (lib/agenda-preserved-event-paths.js) que su ruta
// ya no puede servir y que se redirigen con 308 al contenido equivalente.
//
// Las rutas de detalle solo leen su familia (rosarios → tipo «Rosario…»): si la
// salida es de otro tipo, la URL daría 404. La URL sigue en el manifiesto
// congelado (no se retira sin inventario); aquí se declara a dónde va, y el
// control de integridad comprueba que el destino resuelva.
//
// Lo usan next.config.mjs (redirects) y lib/integrity (agenda.preserved-url-unresolved).

export const preservedAgendaEventRedirects = [
  {
    // Salida extraordinaria (tipo «Procesión»), no un rosario: su ficha conservada
    // está en /extraordinarias. Detectado por el certificador editorial (07/12/2026).
    source: '/agenda-cofrade/rosarios/marchena-madre-dios-merced-extraordinaria-2026',
    destination: '/extraordinarias/marchena-madre-dios-merced-extraordinaria-2026',
  },
  {
    // Traslado ordinario: no tiene página propia; la ficha de la Hermandad muestra
    // la salida con su horario y recorrido (decisión del 15/11/2026).
    source: '/agenda-cofrade/rosarios/utrera-fatima-traslado-san-jose-2026',
    destination: '/hermandades/rosario-de-fatima-y-san-antonio-de-padua-de-utrera-utrera',
  },
]

export function preservedAgendaRedirectRules() {
  return preservedAgendaEventRedirects.map(({ source, destination }) => ({ source, destination, permanent: true }))
}

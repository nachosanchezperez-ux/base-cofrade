import { mapsRouteUrl } from './inmaculada-route.js'
import { withAgendaTemporalDay } from './agenda-temporal-display.js'
import { groupHomePasacalles } from './agenda-day-groups.js'

const plan = (title, caption, stops) => ({ title, caption, stops })
const stop = (pattern, time, note = '') => ({ pattern, time, note })
const INMACULADA = {
  '2026-12-07': [
    plan('Centro y Postigo', 'Una tarde de besamanos y la Pura y Limpia al caer la noche.', [
      stop(/besamanos.*socorro/i, '16:30'), stop(/besamanos.*425 aniversario/i, '17:30'),
      stop(/besamanos.*salud/i, '18:15', 'Santo Ángel'), stop(/besamanos.*soledad/i, '19:00', 'San Buenaventura'),
      stop(/vigilia diocesana.*inmaculada/i, '20:00'), stop(/procesión.*pura y limpia/i, '21:30'),
    ]),
    plan('San Pedro, Santiago y la Trinidad', 'Una alternativa por el sector oriental del centro.', [
      stop(/besamanos.*madre de dios de la palma/i, '16:30'), stop(/besamanos.*rocío coronada/i, '17:00'),
      stop(/besamanos.*ángeles coronada/i, '17:30'), stop(/besamanos.*concepción/i, '18:15', 'Trinidad'),
    ]),
  ],
  '2026-12-08': [
    plan('Mañana de besamanos y música', 'Del centro al pasacalles de la Inmaculada.', [
      stop(/besamanos.*425 aniversario/i, '10:00'), stop(/besamanos.*penas/i, '10:30'),
      stop(/besamanos.*socorro/i, '11:00'), stop(/besamanos.*salud/i, '11:30', 'Santo Ángel'),
      stop(/^pasacalles de la inmaculada$/i, '12:30'),
    ]),
    plan('Los clarines del Sol', 'Dos tradiciones musicales de la Inmaculada, distintas del pasacalles.', [
      stop(/^gozos de la inmaculada$/i, ''), stop(/^laudes a la pura y limpia/i, '13:15'),
    ]),
    plan('Tarde entre San Pedro y la Trinidad', 'Cuatro templos y capillas en un recorrido a pie.', [
      stop(/besamanos.*madre de dios de la palma/i, '16:00'), stop(/besamanos.*rocío coronada/i, '16:30'),
      stop(/besamanos.*ángeles coronada/i, '17:00'), stop(/besamanos.*concepción/i, '17:45', 'Trinidad'),
    ]),
    plan('Tarde musical en el centro', 'Tres formaciones en el pasacalles; elige la que quieras escuchar.', [
      stop(/^pasacalles de la inmaculada$/i, '17:00', 'Tanda de tarde'),
      stop(/besamanos.*socorro/i, '17:30'), stop(/besamanos.*pura y limpia/i, '18:15'),
    ]),
  ],
}

function madridTime(now) {
  return new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now)
}
function key(item) { return item.temporalDate || item.date || '' }
function timeText(item) {return item.timeText || String(item.startTime || '').slice(0,5)}
function minutes(hhmm) { const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1])*60+Number(m[2]) : null }
function timeFits(item,time) {
  if (!time) return Boolean(timeText(item))
  if (item.jointProgramme?.length) return item.jointProgramme.some(part => part.time === time)
  const text = String(timeText(item) || '').replace(/\s/g,'')
  const target = minutes(time)
  const ranges = [...text.matchAll(/(\d{1,2}:\d{2})[–—-](\d{1,2}:\d{2})/g)]
  if (ranges.length) return ranges.some(m => target >= minutes(m[1]) && target < minutes(m[2]))
  return minutes(item.startTime || text) === target
}
function findStop(items,spec) {
  return items.find(item => spec.pattern.test(item.title || '') &&
    (!spec.note || spec.note === 'Tanda de tarde' || (item.organizer + ' ' + item.place).toLowerCase().includes(spec.note.toLowerCase()) ||
      (spec.note === 'San Buenaventura' && /buenaventura/i.test(item.place))) &&
    timeFits(item,spec.time))
}

export function buildEditorialRoutes(landing, now = new Date()) {
  if (!landing || !['today','tomorrow','advent'].includes(landing.period)) return []
  const items = groupHomePasacalles((landing.items || []).filter(item => item.scope === 'capital' && !item.isCancelled && !item.isPostponed))
  const today = landing.today
  const clock = madridTime(now)
  const days = [...new Set([...items.map(key), ...(landing.period==='advent' && today.slice(5) <= '12-18' ? [today.slice(0,4)+'-12-18'] : [])])].sort()
  const result = []
  for (const date of days) {
    if (date < today) continue
    const day = items.filter(item => key(item) === date)
    if (landing.period !== 'advent') for (const route of INMACULADA[date] || []) {
      const stops = route.stops.filter(spec => date !== today || (spec.time && spec.time >= clock)).flatMap(spec => {
        const item = findStop(day,spec)
        if (!item) return []
        return [{ id:item.key || item.id, title:item.title, place:item.place || '', municipality:item.municipality, time:spec.time,
          publishedTime:item.jointProgramme?.length ? item.jointProgramme.filter(p=>p.time>=spec.time).map(p=>p.time+' '+p.name).join(' · ') : timeText(item),
          href:item.jointProgramme?.length ? item.href : item.eventHref || item.href || item.organizerHref || '/agenda-cofrade' }]
      })
      if (stops.length >= 2) result.push({date,title:route.title,caption:route.caption,stops,mapsUrl:mapsRouteUrl([...new Map(stops.filter(s=>s.place).map(s=>[s.place,s])).values()])})
    }
    // El día de la Esperanza: solo paradas anunciadas. Sin proponer horas hasta
    // que estén documentadas en las convocatorias del año en curso.
    if (date.endsWith('-12-18')) {
      const candidates = landing.period==='advent' ? items.filter(item => item.date <= date && (item.endDate || item.date) >= date).map(item => withAgendaTemporalDay(item,date)) : day
      const unique = [...new Map(candidates.map(item=>[item.key||item.id,item])).values()]
      const stops=unique.filter(item=>item.category==='devotions' && /besamanos/i.test(item.categoryLabel || item.title) && /esperanza/i.test(item.title) && item.place)
        .map(item=>({id:item.key||item.id,title:item.title,place:item.place,municipality:item.municipality,publishedTime:timeText(item),href:item.eventHref||item.href||item.organizerHref}))
      if(stops.length>=2) result.push({date,title:'Ruta de la Esperanza',caption:'Elige las visitas según los horarios que anuncie cada hermandad. Orden orientativo; no es una ruta horaria cerrada.',stops,mapsUrl:'',pending:true})
    }
  }
  return result
}

import Link from 'next/link'
import agendaStyles from './HomeAgendaNow.module.css'
import styles from './HomeCrewCalls.module.css'

// Igualás y ensayos en la portada (portada v2, paso 3): calendario de dos
// semanas con la intensidad de cada día y tarjetas con el color de la hermandad,
// el paso, la hora en grande y el lugar. Componente de servidor, sin JS.
const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

function CrewCalendar({ days = [] }) {
  if (!days.length) return null
  const busy = days.filter((day) => day.count).length
  return (
    <div className={styles.calendar}>
      <div className={styles.calendarGrid} aria-hidden="true">
        {WEEK.map((label) => <span key={label} className={styles.weekday}>{label}</span>)}
        {days.map((day) => (
          <span
            key={day.date}
            className={styles.day}
            data-level={day.count > 1 ? '2' : day.count ? '1' : '0'}
            data-today={day.isToday ? 'true' : undefined}
            data-past={day.isPast ? 'true' : undefined}
          >{day.day}</span>
        ))}
      </div>
      <p className={styles.calendarNote}>{busy ? `${busy} ${busy === 1 ? 'día' : 'días'} con convocatoria en estas dos semanas` : 'Sin convocatorias en estas dos semanas'}</p>
    </div>
  )
}

function CrewCard({ card }) {
  const { day, weekday, month } = card.dateParts || {}
  const time = card.time || {}
  const color = card.color || { bg: '#112339', fg: '#FFFFFF' }
  return (
    <li>
      <Link href={card.href} className={styles.card} style={{ '--c': color.bg, '--f': color.fg }}>
        <span className={styles.cardTop}>
          <time dateTime={card.date} className={styles.when} data-soon={card.urgency === 'Hoy' || card.urgency === 'Mañana' ? 'true' : undefined}>
            {card.urgency || `${weekday} ${day} ${month}`}
          </time>
          {card.step ? <span className={styles.step}>{card.step}</span> : null}
        </span>
        <strong className={styles.time}>{time.main || time.detail || 'Hora por confirmar'}</strong>
        <span className={styles.who}>{card.organizer || card.title}</span>
        <span className={styles.meta}>{card.type}{card.municipality ? ` · ${card.municipality}` : ''}</span>
        {card.place ? <span className={styles.place}>{card.place}</span> : null}
        {card.agent ? <span className={styles.agent}>{card.agent}</span> : null}
        {card.isPostponed ? <b className={styles.postponed}>Aplazada</b> : null}
      </Link>
    </li>
  )
}

export default function HomeCrewCalls({ calls, embedded = false }) {
  if (!calls?.cards?.length) return null
  const link = (
    <Link className={agendaStyles.headLink} href={calls.href}>
      {calls.total > calls.cards.length ? `Ver las ${calls.total}` : 'Calendario completo'}
    </Link>
  )
  const list = (
    <>
      <CrewCalendar days={calls.calendar} />
      <ul className={styles.rail}>
        {calls.cards.map((card) => <CrewCard card={card} key={card.key} />)}
      </ul>
    </>
  )

  // Portada de 5 bloques: apartado dentro de «Agenda cofrade».
  if (embedded) {
    return (
      <div className={styles.embedded} id="igualas" role="group" aria-labelledby="home-igualas-title">
        <div className={styles.embeddedHead}>
          <h3 id="home-igualas-title">Igualás y ensayos</h3>
          {link}
        </div>
        {list}
      </div>
    )
  }

  return (
    <section className={`${agendaStyles.section} ${styles.section}`} id="igualas" aria-labelledby="home-igualas-title">
      <div className="shell">
        <div className={agendaStyles.head}>
          <h2 id="home-igualas-title">Igualás y ensayos</h2>
          {link}
        </div>
        {list}
      </div>
    </section>
  )
}

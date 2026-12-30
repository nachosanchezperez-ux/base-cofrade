import Link from 'next/link'
import AgendaBoardExplorer from '@/components/AgendaBoardExplorer'
import { explorerDays } from '@/lib/agenda-board-days'
import { agendaBoardItem } from '@/lib/agenda-board-item'
import styles from './ContextAgendaSection.module.css'

// Próximas citas de una guía local o de una Banda (HC-AGENDA-DIA-06): los
// actos de la Agenda van con el tablero del día; las convocatorias de
// cuadrilla, que no son de la Agenda, en una lista corta debajo.

function itemTime(item) {
  return item.timeText || item.startTime || 'Hora por confirmar'
}

function madridToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
}

function isAgendaAct(item) {
  return Boolean(item?.category) && !String(item.key || '').startsWith('crew:')
}

export default function ContextAgendaSection({
  id = 'agenda',
  eyebrow = 'Agenda',
  title = 'Próximas citas',
  description = '',
  items = [],
  links = [],
  maxItems = 8,
}) {
  const list = Array.isArray(items) ? items : []
  if (!list.length) return null
  const today = madridToday()
  const acts = list.filter(isAgendaAct)
  const others = list.filter((item) => !isAgendaAct(item)).slice(0, maxItems)
  const days = explorerDays(acts, { from: today })

  return (
    <section className={styles.section} id={id}>
      <div className="shell">
        <header className={styles.header}>
          <div>
            <span>{eyebrow}</span>
            <h2>{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          <strong>{list.length} {list.length === 1 ? 'cita' : 'citas'}</strong>
        </header>

        {acts.length ? (
          <AgendaBoardExplorer
            items={acts.map(agendaBoardItem)}
            days={days}
            today={today}
            nowIso={new Date().toISOString()}
            long={days.length > 2}
            daysPerPage={Math.max(3, Math.min(6, Math.ceil(maxItems / 2)))}
          />
        ) : null}

        {others.length ? (
          <ul className={styles.rows} aria-label="Convocatorias">
            {others.map((item) => (
              <li key={item.key || item.href || item.id}>
                <time dateTime={item.date || undefined}><strong>{item.dateInfo?.day || '—'}</strong><span>{item.dateInfo?.month || ''}</span></time>
                <div>
                  <small>{item.categoryLabel || item.calendarLabel || 'Convocatoria'} · {itemTime(item)}</small>
                  {item.href ? <Link href={item.href}>{item.title}</Link> : <strong>{item.title}</strong>}
                  {item.place || item.municipality ? <span>{[item.place, item.municipality].filter(Boolean).join(' · ')}</span> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        {links.length ? (
          <nav className={styles.links} aria-label="Seguir explorando">
            <span>Seguir explorando</span>
            {links.map((link) => <Link href={link.href} key={link.href}>{link.label}</Link>)}
          </nav>
        ) : null}
      </div>
    </section>
  )
}

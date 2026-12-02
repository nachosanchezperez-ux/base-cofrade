import Link from 'next/link'
import { plural } from '@/lib/plural'
import styles from './HomeInmaculada.module.css'

// Destacado de la Inmaculada (02/12/2026): del 25 de noviembre al 13 de
// diciembre, todo lo de la Inmaculada en Sevilla y su provincia en un bloque
// propio: procesiones, rosarios y cultos del día 8 y la ruta de besamanos.
// Componente de servidor, sin JS.
// En «El día 8» todas son del mismo día: a la izquierda va la hora.
function Row({ entry, byTime = false }) {
  const clock = /^\d{2}:\d{2}$/.test(entry.time) ? entry.time : ''
  return (
    <li>
      <Link className={styles.row} href={entry.href}>
        {byTime ? (
          <time className={styles.rowDate} dateTime={entry.date}>
            <small>{clock ? 'Hora' : 'Día 8'}</small>
            <b className={styles.rowClock}>{clock || '—'}</b>
          </time>
        ) : (
          <time className={styles.rowDate} dateTime={entry.date}>
            <small>{entry.weekday.slice(0, 3)}</small>
            <b>{entry.day}</b>
          </time>
        )}
        <span className={styles.rowBody}>
          <strong>{entry.title}</strong>
          <span>{[byTime ? (clock ? '' : entry.time) : entry.time, entry.municipality].filter(Boolean).join(' · ')}</span>
        </span>
      </Link>
    </li>
  )
}

export default function HomeInmaculada({ data = null }) {
  if (!data) return null
  const { counts } = data
  const countdown = data.isFeastToday ? 'Hoy' : data.daysToFeast > 0 ? `Faltan ${plural(data.daysToFeast, 'día', 'días')}` : 'Octava'
  const chips = [
    counts.processions ? { label: plural(counts.processions, 'procesión', 'procesiones'), href: '#inmaculada-procesiones' } : null,
    counts.kissing ? { label: plural(counts.kissing, 'besamanos y besapiés', 'besamanos y besapiés'), href: data.routeHref } : null,
    counts.rosaries ? { label: plural(counts.rosaries, 'rosario de la aurora', 'rosarios de la aurora'), href: '/agenda-cofrade/rosarios' } : null,
    counts.cults ? { label: plural(counts.cults, 'culto a la Inmaculada', 'cultos a la Inmaculada'), href: '/agenda-cofrade/adviento' } : null,
  ].filter(Boolean)

  return (
    <section className={styles.section} id="inmaculada" aria-labelledby="inmaculada-title">
      <div className="shell">
        <div className={styles.card}>
          <div className={styles.intro}>
            <p className={styles.eyebrow}>Puente de la Inmaculada · del 4 al 13 de diciembre</p>
            <div className={styles.titleRow}>
              <span className={styles.feast} aria-hidden="true"><b>8</b>DIC</span>
              <div>
                <h2 id="inmaculada-title" className={styles.title}>La Inmaculada en Sevilla y su provincia</h2>
                <p className={styles.countdown}>{countdown}</p>
              </div>
            </div>
            {chips.length ? (
              <ul className={styles.chips}>
                {chips.map((chip) => <li key={chip.label}><Link href={chip.href}>{chip.label}</Link></li>)}
              </ul>
            ) : null}
            <div className={styles.actions}>
              {counts.kissing ? <Link className={styles.primary} href={data.routeHref}>Ruta de besamanos <span aria-hidden="true">→</span></Link> : null}
              <Link className={styles.secondary} href="/agenda-cofrade/adviento">Agenda de Adviento <span aria-hidden="true">→</span></Link>
            </div>
          </div>

          <div className={styles.lists}>
            {data.processions.length ? (
              <div id="inmaculada-procesiones">
                <h3 className={styles.listTitle}>Procesiones</h3>
                <ul className={styles.rows}>{data.processions.map((entry) => <Row entry={entry} key={entry.id} />)}</ul>
              </div>
            ) : null}
            {data.feast.length ? (
              <div>
                <h3 className={styles.listTitle}>El día 8</h3>
                <ul className={styles.rows}>{data.feast.map((entry) => <Row entry={entry} key={entry.id} byTime />)}</ul>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}

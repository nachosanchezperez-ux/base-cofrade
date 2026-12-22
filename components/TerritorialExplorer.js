import Link from 'next/link'
import { activeLocalities, evergreenLocalities } from '@/lib/territorial-navigation'
import { pluralWord } from '@/lib/plural'
import styles from './TerritorialExplorer.module.css'

// «Explora la Agenda»: calendarios por tipo y guías por localidad (rescatado de la
// PR #1487, 22/12/2026).
// Componente de servidor: todos los enlaces a las guías municipales van en el
// HTML inicial, sin depender de filtros ni de JavaScript. Modelo y reglas:
// lib/territorial-navigation.js.

const DAY = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })

function nextLabel(date = '') {
  const [year, month, day] = String(date).split('-').map(Number)
  if (!year || !month || !day) return ''
  return DAY.format(new Date(Date.UTC(year, month - 1, day))).replace(/\./g, '')
}

function ActiveCard({ place }) {
  return (
    <Link href={place.href} prefetch={false} className={styles.card}>
      <strong>{place.label}</strong>
      <span className={styles.count}>{place.upcoming} {pluralWord(place.upcoming, 'cita', 'citas')}</span>
      {place.nextDate ? <span className={styles.next}>Próxima: {nextLabel(place.nextDate)}</span> : null}
    </Link>
  )
}

export default function TerritorialExplorer({ places = [], types = [], headingId = 'explora-localidades' }) {
  const active = activeLocalities(places, 8)
  const all = evergreenLocalities(places)
  if (!active.length && !all.length && !types.length) return null

  return (
    <section className={styles.section} id="localidades" aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.title}>Explora la Agenda</h2>
      {types.length ? (
        <>
          <h3 className={styles.subhead}>Por tipo de acto</h3>
          <ul className={styles.types}>
            {types.map((type) => <li key={type.href}><Link href={type.href} prefetch={false}>{type.label}</Link></li>)}
          </ul>
        </>
      ) : null}
      {active.length ? (
        <>
          <h3 className={styles.subhead}>Localidades con citas en 14 días</h3>
          <div className={styles.cards}>
            {active.map((place) => <ActiveCard key={place.slug} place={place} />)}
          </div>
        </>
      ) : null}
      {all.length ? (
        <details className={styles.all}>
          <summary>Todas las localidades <span>({all.length})</span></summary>
          <ul className={styles.list}>
            {all.map((place) => (
              <li key={place.slug}>
                <Link href={place.href} prefetch={false}>{place.label}</Link>
                <small>{place.brotherhoods} {pluralWord(place.brotherhoods, 'Hermandad', 'Hermandades')}</small>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  )
}

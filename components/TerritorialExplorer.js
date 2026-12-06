import Link from 'next/link'
import { activeLocalities, evergreenLocalities } from '@/lib/territorial-navigation'
import { pluralWord } from '@/lib/plural'
import styles from './TerritorialExplorer.module.css'

// «Explora por localidades» (navegación territorial, 06/12/2026).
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

export default function TerritorialExplorer({ places = [], variant = 'agenda', headingId = 'explora-localidades' }) {
  const active = activeLocalities(places, variant === 'home' ? 6 : 8)
  const all = evergreenLocalities(places)
  if (!active.length && !all.length) return null

  if (variant === 'home') {
    // Portada: compacto. Las de actividad próxima o, si no hay, las de más Hermandades.
    const featured = active.length ? active : all.slice().sort((a, b) => b.brotherhoods - a.brotherhoods).slice(0, 6)
    return (
      <section className={`${styles.section} ${styles.home}`} aria-labelledby={headingId}>
        <div className="shell">
          <div className={styles.head}>
            <h2 id={headingId} className={styles.title}>Explora por localidades</h2>
            <Link href="/agenda-cofrade#localidades" prefetch={false} className={styles.more}>
              Todas ({all.length}) <span aria-hidden="true">→</span>
            </Link>
          </div>
          <p className={styles.lead}>{active.length ? 'Con citas en los próximos 14 días.' : 'Guías cofrades por municipio.'}</p>
          <div className={styles.cards}>
            {featured.map((place) => (active.length
              ? <ActiveCard key={place.slug} place={place} />
              : (
                <Link key={place.slug} href={place.href} prefetch={false} className={styles.card}>
                  <strong>{place.label}</strong>
                  <span className={styles.count}>{place.brotherhoods} {pluralWord(place.brotherhoods, 'Hermandad', 'Hermandades')}</span>
                </Link>
              )))}
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className={styles.section} id="localidades" aria-labelledby={headingId}>
      <div className={styles.head}>
        <h2 id={headingId} className={styles.title}>Explora por localidades</h2>
      </div>
      <p className={styles.lead}>La guía cofrade de cada municipio: sus próximas citas, su Semana Santa, Hermandades y Bandas.</p>
      {active.length ? (
        <>
          <h3 className={styles.subhead}>Con citas en los próximos 14 días</h3>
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

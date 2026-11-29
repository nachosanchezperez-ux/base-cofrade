import Link from 'next/link'
import styles from './HomeInmaculadaRoute.module.css'

// Acceso de temporada a la Ruta de besamanos de la Inmaculada (29/11/2026):
// visible del 25 de noviembre al 13 de diciembre, justo antes de la Agenda.
export default function HomeInmaculadaRoute({ route = null }) {
  if (!route) return null
  return (
    <section className={styles.strip} aria-labelledby="ruta-inmaculada-title">
      <div className="shell">
        <Link className={styles.card} href={route.href}>
          <span className={styles.date} aria-hidden="true"><b>8</b>DIC</span>
          <span className={styles.copy}>
            <span className={styles.eyebrow}>{route.isFeastToday ? 'Hoy, la Inmaculada' : 'Puente de la Inmaculada'}</span>
            <strong id="ruta-inmaculada-title" className={styles.title}>Ruta de besamanos de la Inmaculada</strong>
            <span className={styles.lead}>
              {route.total} besamanos y besapiés en Sevilla y su provincia{route.feastCount ? `, ${route.feastCount} el día 8` : ''}. Haz tu ruta en Google Maps.
            </span>
          </span>
          <span className={styles.arrow} aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  )
}

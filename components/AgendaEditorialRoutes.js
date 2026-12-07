import Link from 'next/link'
import { buildEditorialRoutes } from '@/lib/agenda-editorial-routes'
import styles from './AgendaEditorialRoutes.module.css'

export default function AgendaEditorialRoutes({landing}) {
  const routes=buildEditorialRoutes(landing)
  if (!routes.length) return null
  return <section className={styles.section} aria-labelledby="rutas-editoriales">
    <div className="shell">
      <header><span>Hilo Cofrade te propone</span><h2 id="rutas-editoriales">Rutas recomendadas</h2><p>Elige un plan a pie por Sevilla. Las horas de visita son orientativas; consulta la convocatoria y deja margen para colas y desplazamientos.</p></header>
      <div className={styles.grid}>
        {routes.map(route=><article key={route.date+route.title} className={styles.card}>
          <h3>{route.title}</h3><p>{route.caption}</p>
          <ol>{route.stops.map(s=><li key={s.id}>
            <span className={styles.hour}>{s.time || '—'}</span><div>
              {s.href ? <Link href={s.href}>{s.title}</Link> : <strong>{s.title}</strong>}
              {s.place ? <small>{s.place}</small> : null}
              <small>{s.publishedTime ? 'Horario anunciado: '+s.publishedTime : 'Horario por confirmar'}</small>
            </div>
          </li>)}</ol>
          {route.mapsUrl ? <a className={styles.maps} href={route.mapsUrl} target="_blank" rel="noopener noreferrer">Abrir paradas en Google Maps →</a> : null}
        </article>)}
      </div>
    </div>
  </section>
}

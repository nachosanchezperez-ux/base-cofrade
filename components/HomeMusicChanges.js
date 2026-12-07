import Link from 'next/link'
import agendaStyles from './HomeAgendaNow.module.css'
import styles from './HomeDynamic.module.css'

// «Cambios musicales 2027» en la portada (Tarea 2 · fase 2): los últimos
// cambios de banda anunciados, en filas que se leen de un vistazo
// (Hermandad · paso → banda nueva). Componente de servidor, sin JavaScript.
export default function HomeMusicChanges({ changes = [], total = 0 }) {
  if (!changes.length) return null
  return (
    <section className={`${agendaStyles.section} ${styles.compact}`} id="cambios-musicales" aria-labelledby="home-cambios-title">
      <div className="shell">
        <div className={agendaStyles.head}>
          <h2 id="home-cambios-title">Cambios musicales 2027</h2>
          <Link className={agendaStyles.headLink} href="/semana-santa/2027/cambios-musicales">
            {total > changes.length ? `Ver los ${total}` : 'Ver todos'}
          </Link>
        </div>
        <ul className={styles.changes}>
          {changes.map((change) => (
            <li key={change.id} className={styles.change}>
              <span className={styles.changeWho}>
                {change.brotherhoodHref ? <Link href={change.brotherhoodHref}>{change.brotherhood}</Link> : change.brotherhood}
                {change.where ? <span className={styles.changeWhere}> · {change.where}</span> : null}
              </span>
              <span className={styles.changeBand}>
                <span aria-hidden="true">♪ </span>
                {change.bandHref ? <Link href={change.bandHref}>{change.band}</Link> : change.band}
              </span>
              {change.previous ? <span className={styles.changeBefore}>Antes: {change.previous}</span> : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

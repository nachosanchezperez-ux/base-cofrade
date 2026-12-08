import Link from 'next/link'
import { esperanzaWindow, ESPERANZA_ROUTE_PATH } from '@/lib/esperanza-route'
import { plural } from '@/lib/plural'
import { esperanzaAnchorSvg } from '@/lib/esperanza-anchor'
import { ESPERANZA_EMBLEM_PATH, ESPERANZA_EMBLEM_SIZE } from '@/lib/esperanza-emblem'
import styles from './HomeInmaculada.module.css'

// Destacado de la Inmaculada (02/12/2026): del 25 de noviembre al 13 de
// diciembre, todo lo de la Inmaculada en Sevilla y su provincia en un bloque
// propio: salidas (procesiones y rosarios) y besamanos, sin misas ni cultos.
// Componente de servidor, sin JS.
//
// La tarjeta de la Esperanza va en verde y oro, igual que la cabecera de su
// especial (08/12/2026): en escritorio, el ancla con la mariquilla; en móvil,
// el ancla lisa como marca de agua.
const ESPERANZA_ANCHOR = esperanzaAnchorSvg({ width: 120, height: 160 })
function Row({ entry }) {
  return (
    <li>
      <Link className={styles.row} href={entry.href}>
        <time className={styles.rowDate} dateTime={entry.date}>
          <small>{entry.weekday.slice(0, 3)}</small>
          <b>{entry.day}</b>
        </time>
        <span className={styles.rowBody}>
          <strong>{entry.title}</strong>
          <span>{[entry.time, entry.municipality].filter(Boolean).join(' · ')}</span>
        </span>
      </Link>
    </li>
  )
}

export default function HomeInmaculada({ data = null }) {
  const dateKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
  const esperanzaVisible = esperanzaWindow(dateKey)?.homeVisible
  if (!data && !esperanzaVisible) return null
  const counts = data?.counts || {}
  const countdown = data?.isFeastToday ? 'Hoy' : data?.daysToFeast > 0 ? `Faltan ${plural(data.daysToFeast, 'día', 'días')}` : 'Octava'
  const chips = [
    counts.processions ? { label: plural(counts.processions, 'procesión', 'procesiones'), href: '#inmaculada-salidas' } : null,
    counts.rosaries ? { label: plural(counts.rosaries, 'rosario de la aurora', 'rosarios de la aurora'), href: '/agenda-cofrade/rosarios' } : null,
    counts.kissing ? { label: plural(counts.kissing, 'besamanos y besapiés', 'besamanos y besapiés'), href: data.routeHref } : null,
  ].filter(Boolean)

  return (
    <section className={styles.section} id="inmaculada" aria-labelledby={data ? "inmaculada-title" : "esperanza-title"}>
      <div className="shell">
        {data ? <div className={styles.card}>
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
            {data.outings.length ? (
              <div id="inmaculada-salidas">
                <h3 className={styles.listTitle}>Salidas</h3>
                <ul className={styles.rows}>{data.outings.map((entry) => <Row entry={entry} key={entry.id} />)}</ul>
              </div>
            ) : null}
            {data.kissing.length ? (
              <div>
                <h3 className={styles.listTitle}>Besamanos de la Inmaculada</h3>
                <ul className={styles.rows}>{data.kissing.map((entry) => <Row entry={entry} key={entry.id} />)}</ul>
                {counts.kissing > data.kissing.length ? <Link className={styles.more} href={data.routeHref}>Ver los {counts.kissing} besamanos y besapiés de la ruta <span aria-hidden="true">→</span></Link> : null}
              </div>
            ) : null}
          </div>
        </div> : null}
        {esperanzaVisible ? (
          <div className={`${styles.card} ${styles.esperanza}`}>
            <div className={styles.intro}>
              <p className={styles.eyebrow}>Festividad de la Expectación</p>
              <div className={styles.titleRow}>
                <span className={styles.feast} aria-hidden="true"><b>18</b>DIC</span>
                <div><h2 id="esperanza-title" className={styles.title}>Besamanos de la Esperanza</h2><p className={styles.subtitle}>Las Esperanzas, La O y el Sol · Horarios y ruta de visitas</p></div>
              </div>
              <div className={styles.actions}><Link className={styles.primary} href={ESPERANZA_ROUTE_PATH}>Ver especial y preparar mi ruta <span aria-hidden="true">→</span></Link></div>
            </div>
            <span className={styles.anchor} aria-hidden="true" dangerouslySetInnerHTML={{ __html: ESPERANZA_ANCHOR }} />
            <img className={styles.jewel} src={ESPERANZA_EMBLEM_PATH} alt="" width={ESPERANZA_EMBLEM_SIZE.width} height={ESPERANZA_EMBLEM_SIZE.height} loading="lazy" decoding="async" />
          </div>
        ) : null}
      </div>
    </section>
  )
}

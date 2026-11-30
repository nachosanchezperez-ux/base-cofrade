import Image from 'next/image'
import Link from 'next/link'
import OpenUpdatesButton from './OpenUpdatesButton'
import styles from './HomeRecentUploads.module.css'

// «Recién subido a la central» (portada v2, paso 4): lo último que ha entrado en
// Hilo Cofrade, en tarjetas que se pasan con el dedo, dentro de «Novedades».
// Cada tarjeta enlaza a su ficha: una ficha nueva recibe enlace desde la
// portada el mismo día. Mismo modelo que antes (lib/home-latest-threads.js).

function initials(text = '') {
  const words = String(text).replace(/^(Hermandad|Banda|Agrupación)( de| Musical)?\s+/i, '').split(/\s+/).filter((word) => word.length > 2)
  return (words[0]?.[0] || text[0] || '·').toLocaleUpperCase('es')
}

function Visual({ item }) {
  const visual = item.visual || item.visuals?.[0]
  if (visual?.path) {
    const identity = visual.kind !== 'photo'
    return (
      <span className={styles.visual} data-kind={identity ? 'identity' : 'photo'} aria-hidden="true">
        <Image src={visual.path} alt="" fill sizes="44px" unoptimized={/\.svg(?:$|\?)/i.test(visual.path)} style={{ objectFit: identity ? 'contain' : 'cover' }} />
      </span>
    )
  }
  return <span className={styles.initial} aria-hidden="true">{item.grouped ? item.count : initials(item.title)}</span>
}

function Top({ item }) {
  return (
    <span className={styles.top}>
      <Visual item={item} />
      {item.dateLabel ? <time className={styles.when} dateTime={item.dayKey} data-today={item.dateLabel === 'Hoy' ? 'true' : undefined}>{item.dateLabel}</time> : null}
    </span>
  )
}

function Card({ item }) {
  if (item.grouped) {
    return (
      <div className={styles.card} data-new={item.isNew || undefined}>
        <Top item={item} />
        <span className={styles.tag}>{item.tag}</span>
        <ul className={styles.names}>
          {item.links.slice(0, 2).map((link) => <li key={link.id}><Link href={link.href} prefetch={false}>{link.label}</Link></li>)}
        </ul>
        {item.links.length > 2 ? <span className={styles.detail}>y {item.links.length - 2} más</span> : null}
        <span className={styles.detail}>{item.detail}</span>
      </div>
    )
  }
  return (
    <Link className={styles.card} href={item.href} prefetch={false} data-new={item.isNew || undefined} data-analytics-destination-name={item.title}>
      <Top item={item} />
      <span className={styles.tag}>{item.tag}</span>
      <strong className={styles.title}>{item.title}</strong>
      {item.detail ? <span className={styles.detail}>{item.detail}</span> : null}
    </Link>
  )
}

export default function HomeRecentUploads({ threads = [] }) {
  if (!threads.length) return null
  return (
    <div className={styles.block} id="ultimos-hilos" data-analytics-related-section="ultimos_hilos">
      <div className={styles.head}>
        <h3>Recién subido a la central</h3>
        <OpenUpdatesButton className={styles.all} />
      </div>
      <ul className={styles.rail}>
        {threads.map((item) => <li key={item.id}><Card item={item} /></li>)}
      </ul>
    </div>
  )
}

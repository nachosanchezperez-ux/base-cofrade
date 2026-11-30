import Image from 'next/image'
import Link from 'next/link'
import HomeMarchPlayer from '@/components/HomeMarchPlayer'
import styles from './HomeMarchOfDay.module.css'

// Marcha del día (portada v2, paso 5): bloque propio y protagonista. Botón grande
// de reproducir (el reproductor externo solo se carga al pulsar), onda decorativa,
// quién la interpreta con su escudo y enlaces a la marcha, su autor y la banda.
// Servidor salvo el botón (HomeMarchPlayer). Modelo: lib/supabase/home-v2.js.

// Onda fija por marcha (misma forma cada día para la misma marcha, sin JS).
function waveHeights(seed = '') {
  let hash = 0
  for (const char of String(seed)) hash = ((hash * 31) + char.charCodeAt(0)) >>> 0
  return Array.from({ length: 36 }, (_, index) => {
    hash = ((hash * 1103515245) + 12345 + index) >>> 0
    return 28 + (hash % 72)
  })
}

export default function HomeMarchOfDay({ march }) {
  if (!march?.title) return null
  const canListen = Boolean(march.videoId || march.listenUrl)
  const bandLogo = march.bandLogoPath || ''
  return (
    <section className={styles.section} id="marcha-del-dia" aria-labelledby="marcha-del-dia-title">
      <div className="shell">
        <h2 id="marcha-del-dia-title" className={styles.heading}>Marcha del día</h2>
        <article className={styles.card}>
          <div className={styles.top}>
            {canListen ? <HomeMarchPlayer videoId={march.videoId} listenUrl={march.listenUrl} title={march.title} variant="hero" /> : null}
            <div className={styles.titles}>
              <h3 className={styles.title}>{march.href ? <Link href={march.href}>{march.title}</Link> : march.title}</h3>
              <p className={styles.byline}>
                {march.composer ? (march.composerHref ? <Link href={march.composerHref}>{march.composer}</Link> : <span>{march.composer}</span>) : null}
                {march.year ? <span>{march.composer ? ' · ' : ''}{march.year}</span> : null}
              </p>
            </div>
          </div>

          <span className={styles.wave} aria-hidden="true">
            {waveHeights(march.id || march.title).map((height, index) => <i key={index} style={{ height: `${height}%` }} />)}
          </span>

          {march.performedBy ? (
            <p className={styles.band}>
              {bandLogo ? (
                <span className={styles.bandLogo} aria-hidden="true">
                  <Image src={bandLogo} alt="" width={30} height={30} unoptimized={/\.svg(?:$|\?)/i.test(bandLogo)} />
                </span>
              ) : null}
              <span>La interpreta {march.bandHref ? <Link href={march.bandHref}>{march.performedBy}</Link> : <strong>{march.performedBy}</strong>}</span>
            </p>
          ) : null}
          {march.dedicatee ? <p className={styles.note}>Dedicada a <strong>{march.dedicatee}</strong></p> : null}
          {march.whyToday ? <p className={styles.note}>{march.whyToday}</p> : null}

          <nav className={styles.links} aria-label="Más sobre la marcha del día">
            {march.href ? <Link href={march.href} data-primary="true">Ficha de la marcha</Link> : null}
            {march.composerHref ? <Link href={march.composerHref}>Más de {march.composer}</Link> : null}
            {march.releaseHref ? <Link href={march.releaseHref}>Discografía</Link> : null}
            <Link href="/crucetas-musicales">Crucetas</Link>
          </nav>
        </article>
      </div>
    </section>
  )
}

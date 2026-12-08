import Image from 'next/image'
import Link from 'next/link'
import agendaStyles from './HomeAgendaNow.module.css'
import styles from './HomeDynamic.module.css'

// «Estrenos» en la portada (Tarea 2 · fase 2): lo último que las Hermandades
// han anunciado que pondrán en la calle. Con foto si la pieza la tiene; si no,
// el color de la Hermandad (sin huecos vacíos). Componente de servidor.
export default function HomeReleases({ releases = [] }) {
  if (!releases.length) return null
  return (
    <section className={`${agendaStyles.section} ${styles.compact}`} id="estrenos" aria-labelledby="home-estrenos-title">
      <div className="shell">
        <div className={agendaStyles.head}>
          <h2 id="home-estrenos-title">Estrenos</h2>
        </div>
        <ul className={styles.releases}>
          {releases.map((release) => (
            <li key={release.id}>
              <Link href={release.href} className={styles.release} style={{ '--c': release.color }}>
                {release.photo ? (
                  <span className={styles.releasePhoto}>
                    <Image src={release.photo.src} alt={release.photo.alt || ''} fill sizes="(max-width: 767px) 70vw, 240px" />
                  </span>
                ) : null}
                <span className={styles.releaseBody}>
                  {release.year ? <span className={styles.releaseYear}>{release.year}</span> : null}
                  <strong className={styles.releaseTitle}>{release.title}</strong>
                  <span className={styles.releaseWho}>{release.brotherhood}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

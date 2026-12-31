import Link from 'next/link'
import YoutubeFrame from './YoutubeFrame'
import styles from './MarchMainVideo.module.css'

const dateFormat = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' })

// Vídeo principal de la Marcha, con su pie: banda, canal, fecha y enlace a YouTube.
export default function MarchMainVideo({ video, marchName }) {
  return (
    <figure className={styles.video}>
      <YoutubeFrame className={styles.frame} src={video.embedUrl} title={`Vídeo de ${marchName}: ${video.name}`} />
      <figcaption>
        <span>{video.name}</span>
        <small>
          {video.band?.href ? <><Link href={video.band.href}>{video.band.name}</Link> · </> : null}
          {video.channel !== video.band?.name ? `Canal ${video.channel} · ` : ''}Publicado el {dateFormat.format(new Date(video.uploadDate))} ·{' '}
          <a
            href={video.watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-hilo-event="march_listen_click"
            data-hilo-provider="youtube"
          >Ver en YouTube <span aria-hidden="true">↗</span></a>
        </small>
      </figcaption>
    </figure>
  )
}

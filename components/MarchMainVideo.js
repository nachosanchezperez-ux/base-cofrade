'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  ANALYTICS_CONSENT_EVENT,
  ANALYTICS_CONSENT_KEY,
  getStoredAnalyticsConsent,
} from '@/lib/analytics/client'
import styles from './MarchMainVideo.module.css'

// Vídeo principal de la Marcha. El reproductor va en el HTML, a su tamaño real,
// porque Google no ve los vídeos que hay que pulsar para cargar. Nunca se
// reproduce solo.
//
// Quien rechazó las cookies no conecta con YouTube hasta que lo pide. El iframe
// nace sin dirección (data-src) y el script en línea se la pone al leer la
// página, salvo rechazo. Ponerla y quitarla después no basta: hay navegadores que
// no aplazan los iframes «lazy» y empiezan a cargarlos al momento.
const LOAD_SCRIPT = `(function(f){var c=null;try{c=localStorage.getItem('${ANALYTICS_CONSENT_KEY}')}catch(e){}if(c!=='denied')f.src=f.dataset.src})(document.currentScript.parentElement.querySelector('iframe'))`

// Se ejecuta solo en el HTML del servidor; al navegar dentro de la web manda React.
function InlineScript({ html }) {
  return (
    <script
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

function subscribe(notify) {
  window.addEventListener(ANALYTICS_CONSENT_EVENT, notify)
  window.addEventListener('storage', notify)
  return () => {
    window.removeEventListener(ANALYTICS_CONSENT_EVENT, notify)
    window.removeEventListener('storage', notify)
  }
}

const readChoice = () => getStoredAnalyticsConsent() || 'undecided'
const serverChoice = () => 'server'

const dateFormat = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' })

export default function MarchMainVideo({ video, marchName }) {
  const choice = useSyncExternalStore(subscribe, readChoice, serverChoice)
  // El permiso vale solo para este vídeo.
  const [requested, setRequested] = useState('')
  const iframeRef = useRef(null)
  const blocked = choice === 'denied' && requested !== video.embedUrl

  // Al navegar dentro de la web o al dar permiso no hay script en línea.
  useEffect(() => {
    const iframe = iframeRef.current
    if (choice !== 'server' && iframe && !iframe.hasAttribute('src')) iframe.src = iframe.dataset.src
  }, [choice, blocked, video.embedUrl])

  return (
    <figure className={styles.video}>
      <div className={styles.frame}>
        {blocked ? (
          <div className={styles.blocked}>
            <p>Has rechazado las cookies. Este vídeo se carga desde YouTube, que puede recibir datos técnicos de tu visita.</p>
            <button type="button" onClick={() => setRequested(video.embedUrl)}>Cargar el vídeo</button>
          </div>
        ) : (
          <iframe
            key={video.embedUrl}
            ref={iframeRef}
            data-src={video.embedUrl}
            title={`Vídeo de ${marchName}: ${video.name}`}
            width="1280"
            height="720"
            loading="lazy"
            allow="encrypted-media; fullscreen; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            suppressHydrationWarning
          />
        )}
        <InlineScript html={LOAD_SCRIPT} />
      </div>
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

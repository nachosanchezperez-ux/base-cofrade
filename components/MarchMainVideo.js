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
// Quien rechazó las cookies no conecta con YouTube hasta que lo pide. Antes de
// hidratar lo aplican dos scripts en línea: el primero marca el marco (el CSS
// saca el iframe de la vista y, al ser «lazy», no se descarga) y el segundo le
// quita la dirección. No vale display:none: Chrome descarga esos iframes.
const MARK_SCRIPT = `try{if(localStorage.getItem('${ANALYTICS_CONSENT_KEY}')==='denied')document.currentScript.parentElement.dataset.consent='denied'}catch(e){}`
const STRIP_SCRIPT = `(function(p){if(p.dataset.consent==='denied')p.querySelector('iframe').removeAttribute('src')})(document.currentScript.parentElement)`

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
  const [requested, setRequested] = useState(false)
  const frameRef = useRef(null)
  const blocked = choice === 'denied' && !requested

  // React ya manda: se retira la marca del script en línea.
  useEffect(() => {
    if (choice !== 'server') delete frameRef.current?.dataset.consent
  }, [choice, requested])

  return (
    <figure className={styles.video}>
      <div className={styles.frame} ref={frameRef} suppressHydrationWarning>
        <InlineScript html={MARK_SCRIPT} />
        {blocked ? (
          <div className={styles.blocked}>
            <p>Has rechazado las cookies. Este vídeo se carga desde YouTube, que puede recibir datos técnicos de tu visita.</p>
            <button type="button" onClick={() => setRequested(true)}>Cargar el vídeo</button>
          </div>
        ) : (
          <iframe
            src={video.embedUrl}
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
        <InlineScript html={STRIP_SCRIPT} />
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

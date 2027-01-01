'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  ANALYTICS_CONSENT_EVENT,
  ANALYTICS_CONSENT_KEY,
  getStoredAnalyticsConsent,
} from '@/lib/analytics/client'
import styles from './YoutubeFrame.module.css'

// Marco común de los vídeos de YouTube. El reproductor se carga a su tamaño real
// y sin pulsar, porque Google no ve los vídeos que hay que pulsar. Nunca se
// reproduce solo. La forma (proporción, esquinas) la pone quien lo usa.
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

export default function YoutubeFrame({ src, title, className = '' }) {
  const choice = useSyncExternalStore(subscribe, readChoice, serverChoice)
  // El permiso vale solo para este vídeo.
  const [requested, setRequested] = useState('')
  const iframeRef = useRef(null)
  const blocked = choice === 'denied' && requested !== src

  // Al navegar dentro de la web o al dar permiso no hay script en línea.
  useEffect(() => {
    const iframe = iframeRef.current
    if (choice !== 'server' && iframe && !iframe.hasAttribute('src')) iframe.src = iframe.dataset.src
  }, [choice, blocked, src])

  return (
    <div className={`${styles.frame} ${className}`}>
      {blocked ? (
        <div className={styles.blocked}>
          <p>Has rechazado las cookies. Este vídeo se carga desde YouTube, que puede recibir datos técnicos de tu visita.</p>
          <button type="button" onClick={() => setRequested(src)}>Cargar el vídeo</button>
        </div>
      ) : (
        <iframe
          key={src}
          ref={iframeRef}
          data-src={src}
          title={title}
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
  )
}

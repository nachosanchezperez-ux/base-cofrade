'use client'

import { Suspense, lazy, useEffect, useState } from 'react'
import { hasPanelSessionCookie } from '@/lib/panel-session-cookie'
import styles from './CrewEventDirectory.module.css'

// Lápiz sobre la foto de cada tarjeta del calendario de igualás, solo para
// quien tiene abierta la sesión del Panel (#igualas-foto-front). Como en
// PanelEditLink, se decide en el navegador: la página sigue saliendo de caché y
// el público no descarga nada más. La hoja de edición (la misma del Panel) se
// carga solo al tocar el lápiz; el servidor vuelve a comprobar sesión y perfil.

const CrewEventPhotoSheet = lazy(() => import('@/components/panel/CrewEventPhotoSheet'))

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="m13.5 6.5 4 4" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

export default function CrewPhotoFrontEdit({ eventId, eventName, hasPhoto = false, onSaved }) {
  const [visible, setVisible] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setVisible(hasPanelSessionCookie(document.cookie))
  }, [])

  if (!visible || !eventId) return null

  return (
    <>
      <button
        type="button"
        className={styles.photoEdit}
        onClick={() => setOpen(true)}
        aria-label={`${hasPhoto ? 'Cambiar' : 'Añadir'} foto: ${eventName}`}
        data-analytics-skip-entity="true"
      >
        <PencilIcon />
      </button>
      {open ? (
        <Suspense fallback={null}>
          <CrewEventPhotoSheet
            eventId={eventId}
            eventName={eventName}
            onClose={() => setOpen(false)}
            onSaved={(photo) => onSaved?.(photo)}
          />
        </Suspense>
      ) : null}
    </>
  )
}

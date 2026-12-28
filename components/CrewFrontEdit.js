'use client'

import { Suspense, lazy, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { hasPanelSessionCookie } from '@/lib/panel-session-cookie'
import styles from './CrewEventDirectory.module.css'

// Edición de una igualá desde la web, solo para quien tiene abierta la sesión
// del Panel (#igualas-foto-front, #igualas-edicion-rapida). Como en
// PanelEditLink, se decide en el navegador: la página sigue saliendo de caché y
// el público no ve ni descarga nada más. Cada hoja (la misma del Panel) se
// carga solo al tocar su botón; el servidor vuelve a comprobar sesión y perfil.
//   kind="photo" → lápiz sobre la foto · kind="data" → «Editar datos».

const CrewEventPhotoSheet = lazy(() => import('@/components/panel/CrewEventPhotoSheet'))
const CrewEventQuickSheet = lazy(() => import('@/components/panel/CrewEventQuickSheet'))

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="m13.5 6.5 4 4" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

export default function CrewFrontEdit({ kind = 'photo', eventId, eventName, hasPhoto = false, onSaved, className = '' }) {
  const router = useRouter()
  const [visible, setVisible] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setVisible(hasPanelSessionCookie(document.cookie))
  }, [])

  if (!visible || !eventId) return null

  const isPhoto = kind === 'photo'
  const label = isPhoto ? `${hasPhoto ? 'Cambiar' : 'Añadir'} foto: ${eventName}` : `Editar datos: ${eventName}`

  return (
    <>
      <button
        type="button"
        className={`${isPhoto ? styles.photoEdit : styles.dataEdit} ${className}`.trim()}
        onClick={() => setOpen(true)}
        aria-label={label}
        data-analytics-skip-entity="true"
      >
        <PencilIcon />
        {isPhoto ? null : <span>Editar datos</span>}
      </button>
      {open ? (
        <Suspense fallback={null}>
          {isPhoto ? (
            <CrewEventPhotoSheet
              eventId={eventId}
              eventName={eventName}
              onClose={() => setOpen(false)}
              onSaved={(photo, alsoEventIds = []) => {
                onSaved?.(photo, alsoEventIds)
                // Otras convocatorias del mismo Paso o con la misma foto
                // (#igualas-foto-replica): llegan con la página nueva.
                router.refresh()
                window.setTimeout(() => router.refresh(), 6000)
              }}
            />
          ) : (
            <CrewEventQuickSheet
              eventId={eventId}
              eventName={eventName}
              onClose={() => setOpen(false)}
              // La acción ya revalidó la página, pero la cacheada se regenera en
              // segundo plano: se pide ahora y otra vez pasados unos segundos.
              onSaved={() => { router.refresh(); window.setTimeout(() => router.refresh(), 6000) }}
            />
          )}
        </Suspense>
      ) : null}
    </>
  )
}

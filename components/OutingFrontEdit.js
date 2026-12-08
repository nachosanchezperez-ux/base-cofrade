'use client'

import { Suspense, lazy, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { hasPanelSessionCookie } from '@/lib/panel-session-cookie'
import styles from './OutingFrontEdit.module.css'

// Lápiz sobre la foto de una salida en la web (portada: destacados, salidas
// procesionales y rosarios), solo con la sesión del Panel abierta
// (#salidas-foto-front). Como PanelEditLink, se decide en el navegador: la
// página sigue saliendo de caché y el público no ve ni descarga nada más; la
// hoja se carga al tocar el lápiz y el servidor vuelve a comprobar el perfil.

const OutingPhotoSheet = lazy(() => import('@/components/panel/OutingPhotoSheet'))

export default function OutingFrontEdit({ outingId, outingName = '', hasPhoto = false, placement = 'card' }) {
  const router = useRouter()
  const [visible, setVisible] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setVisible(hasPanelSessionCookie(document.cookie))
  }, [])

  if (!visible || !outingId) return null

  return (
    <>
      <button
        type="button"
        className={styles.pencil}
        data-placement={placement}
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); setOpen(true) }}
        aria-label={`${hasPhoto ? 'Cambiar' : 'Añadir'} foto: ${outingName}`}
        data-analytics-skip-entity="true"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
          <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          <path d="m13.5 6.5 4 4" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
      {open ? (
        <Suspense fallback={null}>
          <OutingPhotoSheet
            outingId={outingId}
            outingName={outingName}
            onClose={() => setOpen(false)}
            // La acción ya revalidó portada y Agenda: se pide la versión nueva.
            onSaved={() => router.refresh()}
          />
        </Suspense>
      ) : null}
    </>
  )
}

'use client'

import { Suspense, lazy, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { hasPanelSessionCookie } from '@/lib/panel-session-cookie'
import styles from './FrontPhotoEdit.module.css'

// Lápiz para cambiar una foto desde la web, solo con la sesión del Panel
// abierta. Como PanelEditLink, se decide en el navegador: la página sigue
// saliendo de caché y el público no ve ni descarga nada más; la hoja se carga
// al tocar el lápiz y el servidor vuelve a comprobar el perfil.
//   kind="outing" → salidas y rosarios de la portada (#salidas-foto-front)
//   kind="habit"  → túnica de nazareno en la ficha (#habitos-foto-front)
// placement="empty" pinta un botón «Añadir…» que ocupa el hueco sin imagen.

const FrontPhotoSheet = lazy(() => import('@/components/panel/FrontPhotoSheet'))

const EMPTY_LABELS = { outing: 'Añadir foto', habit: 'Añadir dibujo o foto' }

export default function FrontPhotoEdit({ kind = 'outing', targetId, targetName = '', hasPhoto = false, placement = 'card' }) {
  const router = useRouter()
  const [visible, setVisible] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setVisible(hasPanelSessionCookie(document.cookie))
  }, [])

  if (!visible || !targetId) return null

  return (
    <>
      <button
        type="button"
        className={placement === 'empty' ? styles.empty : styles.pencil}
        data-placement={placement}
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); setOpen(true) }}
        aria-label={`${hasPhoto ? 'Cambiar' : 'Añadir'} ${kind === 'habit' ? 'imagen de la túnica' : 'foto'}: ${targetName}`}
        data-analytics-skip-entity="true"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
          <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          <path d="m13.5 6.5 4 4" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        {placement === 'empty' ? <span>{EMPTY_LABELS[kind] || 'Añadir foto'}</span> : null}
      </button>
      {open ? (
        <Suspense fallback={null}>
          <FrontPhotoSheet
            kind={kind}
            targetId={targetId}
            targetName={targetName}
            onClose={() => setOpen(false)}
            // La acción ya revalidó la página: se pide la versión nueva.
            onSaved={() => router.refresh()}
          />
        </Suspense>
      ) : null}
    </>
  )
}

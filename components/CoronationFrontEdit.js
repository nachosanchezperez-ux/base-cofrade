'use client'

import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { hasPanelSessionCookie } from '@/lib/panel-session-cookie'
import styles from './CoronadasExplorer.module.css'

// Lápiz de cada acto de Vírgenes Coronadas (#coronadas-lapiz). Como el resto de
// lápices de la web, solo aparece con la sesión del Panel abierta (se decide en
// el navegador: la página sigue en caché) y la hoja se descarga al tocarlo.
//   mode="edit" → lápiz del acto · mode="announce" → «Anunciar la coronación»
//   en una imagen en trámite (crea el acto nuevo y conserva el expediente).

const CoronationQuickSheet = lazy(() => import('@/components/panel/CoronationQuickSheet'))
const SECOND_REFRESH_MS = 6000

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="m13.5 6.5 4 4" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

export default function CoronationFrontEdit({ eventId, eventName = '', mode = 'edit' }) {
  const router = useRouter()
  const timer = useRef(null)
  const [visible, setVisible] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setVisible(hasPanelSessionCookie(document.cookie))
    return () => window.clearTimeout(timer.current)
  }, [])

  if (!visible || !eventId) return null

  function handleSaved() {
    // La acción ya invalidó la caché; la página se regenera en segundo plano.
    router.refresh()
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => router.refresh(), SECOND_REFRESH_MS)
  }

  const announce = mode === 'announce'

  return (
    <>
      {announce ? (
        <button type="button" className={styles.announce} onClick={() => setOpen(true)} data-analytics-skip-entity="true">
          <span aria-hidden="true">+</span> Anunciar la coronación
        </button>
      ) : (
        <button
          type="button"
          className={styles.pencil}
          onClick={() => setOpen(true)}
          aria-label={`Editar: ${eventName}`}
          title="Editar"
          data-analytics-skip-entity="true"
        >
          <span><PencilIcon /></span>
        </button>
      )}
      {open ? (
        <Suspense fallback={null}>
          <CoronationQuickSheet eventId={eventId} eventName={eventName} mode={mode} onClose={() => setOpen(false)} onSaved={handleSaved} />
        </Suspense>
      ) : null}
    </>
  )
}

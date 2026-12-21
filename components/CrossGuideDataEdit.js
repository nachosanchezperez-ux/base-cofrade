'use client'

import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { hasPanelSessionCookie } from '@/lib/panel-session-cookie'
import styles from './FrontPhotoEdit.module.css'

// «Editar datos» de la Cruz de Guía en el cortejo (HC-CRUZ-GUIA-02). Como el
// lápiz de la foto, solo aparece con la sesión del Panel abierta (se decide en
// el navegador: la página sigue en caché) y la hoja se carga al tocarlo.

const CrossGuideDataSheet = lazy(() => import('@/components/panel/CrossGuideDataSheet'))
const SECOND_REFRESH_MS = 6000

export default function CrossGuideDataEdit({ brotherhoodId, brotherhoodName = '' }) {
  const router = useRouter()
  const timer = useRef(null)
  const [visible, setVisible] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setVisible(hasPanelSessionCookie(document.cookie))
    return () => window.clearTimeout(timer.current)
  }, [])

  if (!visible || !brotherhoodId) return null

  function handleSaved() {
    // La página cacheada se regenera en segundo plano: se pide ahora y otra vez.
    router.refresh()
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => router.refresh(), SECOND_REFRESH_MS)
  }

  return (
    <>
      <button
        type="button"
        className={styles.dataEdit}
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); setOpen(true) }}
        aria-label={`Editar datos de la Cruz de Guía${brotherhoodName ? `: ${brotherhoodName}` : ''}`}
        data-analytics-skip-entity="true"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
          <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          <path d="m13.5 6.5 4 4" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        <span>Editar datos</span>
      </button>
      {open ? (
        <Suspense fallback={null}>
          <CrossGuideDataSheet brotherhoodId={brotherhoodId} brotherhoodName={brotherhoodName} onClose={() => setOpen(false)} onSaved={handleSaved} />
        </Suspense>
      ) : null}
    </>
  )
}

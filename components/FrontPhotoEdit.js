'use client'

import { Suspense, lazy, useEffect, useRef, useState } from 'react'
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
//
// Al guardar, la foto se ve al momento (#foto-front-al-momento): la página
// cacheada se regenera en segundo plano y la primera recarga aún trae la
// versión anterior. Por eso se cambia la imagen en pantalla y se pide la
// página otra vez pasados unos segundos, cuando ya está regenerada.

const FrontPhotoSheet = lazy(() => import('@/components/panel/FrontPhotoSheet'))

const EMPTY_LABELS = { outing: 'Añadir foto', habit: 'Añadir dibujo o foto' }
const SECOND_REFRESH_MS = 6000

// Sustituye la imagen ya pintada por el servidor (next/image: src y srcset).
// Solo cuando la tarjeta tenía foto: sin ella, la primera imagen del bloque
// podría ser otra (un escudo o el logo de una banda).
export function swapRenderedImage(anchor, photo) {
  const image = anchor?.parentElement?.querySelector('img')
  if (!image || !photo?.path) return false
  image.removeAttribute('srcset')
  image.removeAttribute('sizes')
  image.src = photo.path
  if (photo.alt) image.alt = photo.alt
  return true
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="m13.5 6.5 4 4" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

export default function FrontPhotoEdit({ kind = 'outing', targetId, targetName = '', hasPhoto = false, placement = 'card' }) {
  const router = useRouter()
  const buttonRef = useRef(null)
  const timer = useRef(null)
  const [visible, setVisible] = useState(false)
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState(null)

  useEffect(() => {
    setVisible(hasPanelSessionCookie(document.cookie))
    return () => window.clearTimeout(timer.current)
  }, [])

  if (!visible || !targetId) return null

  function handleSaved(photo) {
    if (photo?.path) {
      // Con imagen previa se cambia en su sitio; sin ella, este bloque la pinta.
      if (!(hasPhoto && swapRenderedImage(buttonRef.current, photo))) setSaved(photo)
    }
    router.refresh()
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => router.refresh(), SECOND_REFRESH_MS)
  }

  // Hueco sin imagen ya rellenado: se pinta la nueva con su lápiz encima.
  const showSaved = Boolean(saved?.path) && placement === 'empty'
  const label = `${hasPhoto || saved ? 'Cambiar' : 'Añadir'} ${kind === 'habit' ? 'imagen de la túnica' : 'foto'}: ${targetName}`

  const button = (
    <button
      ref={buttonRef}
      type="button"
      className={placement === 'empty' && !showSaved ? styles.empty : styles.pencil}
      data-placement={showSaved ? 'saved' : placement}
      onClick={(event) => { event.preventDefault(); event.stopPropagation(); setOpen(true) }}
      aria-label={label}
      data-analytics-skip-entity="true"
    >
      <PencilIcon />
      {placement === 'empty' && !showSaved ? <span>{EMPTY_LABELS[kind] || 'Añadir foto'}</span> : null}
    </button>
  )
  const sheet = open ? (
    <Suspense fallback={null}>
      <FrontPhotoSheet kind={kind} targetId={targetId} targetName={targetName} onClose={() => setOpen(false)} onSaved={handleSaved} />
    </Suspense>
  ) : null

  // La hoja va siempre en la misma posición: si se moviera al pintar la imagen
  // nueva, React la montaría otra vez y se volvería a abrir.
  return (
    <>
      {showSaved ? (
        <figure className={styles.savedFigure}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={saved.path} alt={saved.alt || ''} />
          {button}
        </figure>
      ) : button}
      {/* Tarjeta que no tenía foto: aviso hasta que llegue la página nueva. */}
      {saved?.path && !showSaved ? <span className={styles.savedNote} role="status">Foto guardada</span> : null}
      {sheet}
    </>
  )
}

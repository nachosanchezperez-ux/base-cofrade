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
//   kind="crossGuide" → Cruz de Guía del cortejo; targetId es la Hermandad
//                        (HC-CRUZ-GUIA-01)
//   kind="step" / "piece" → portada de un paso o de una insignia del cortejo
//                        (HC-CORTEJO-VISUAL-01); targetId es su entidad
// placement="empty" pinta un botón «Añadir…» que ocupa el hueco sin imagen;
// placement="inline", un botón «Añadir foto» pequeño dentro del texto;
// placement="thumb", el lápiz más pequeño, sobre una miniatura.
//   kind="crest" → escudo en la cabecera de la ficha (#escudos-front); targetId
//                  es la Hermandad. Con escudo, placement="crest" (lápiz en su
//                  esquina); sin él, placement="crestEmpty" (botón «Añadir
//                  escudo» claro sobre la cabecera oscura). En el directorio de
//                  Hermandades, placement="directory": lápiz pequeño en la banda
//                  del escudo de cada tarjeta, con escudo o sin él.
//   kind="image" → foto de una imagen titular en las tarjetas de la Agenda y
//                  de las rutas de besamanos (HC-AGENDA-LAPIZ-01); targetId es
//                  la Imagen. placement="agenda": lápiz pequeño abajo a la
//                  derecha de la miniatura; sin foto, la nueva llena el hueco.
//   kind="bandLogo" / "bandPhoto" → logotipo y foto principal de una Banda
//                  (#bandas-lapiz); targetId es su slug. placement="bandLogo",
//                  lápiz en el logotipo de la cabecera; placement="bandCard",
//                  lápiz en la tarjeta del directorio de Bandas.
//   placement="cover" → foto que llena su hueco (Vírgenes Coronadas): sin foto,
//                  la recién subida tapa el escudo o el hilo al momento.
//
// Al guardar, la foto se ve al momento (#foto-front-al-momento): la página
// cacheada se regenera en segundo plano y la primera recarga aún trae la
// versión anterior. Por eso se cambia la imagen en pantalla y se pide la
// página otra vez pasados unos segundos, cuando ya está regenerada.

const FrontPhotoSheet = lazy(() => import('@/components/panel/FrontPhotoSheet'))

const EMPTY_LABELS = { outing: 'Añadir foto', habit: 'Añadir dibujo o foto', crossGuide: 'Añadir foto', step: 'Añadir foto', piece: 'Añadir foto', image: 'Añadir foto', crest: 'Añadir escudo', bandLogo: 'Añadir logotipo', bandPhoto: 'Añadir foto' }
const TARGET_LABELS = { outing: 'foto', habit: 'imagen de la túnica', crossGuide: 'foto de la Cruz de Guía', step: 'foto del paso', piece: 'foto de la pieza', image: 'foto de la imagen', crest: 'escudo', bandLogo: 'logotipo', bandPhoto: 'foto de la Banda' }
const SECOND_REFRESH_MS = 6000
// Imagen recién subida en un hueco que no la tenía, según dónde va el lápiz.
const SAVED_CLASSES = {
  crestEmpty: styles.savedCrest,
  directory: styles.savedDirectory,
  bandLogo: styles.savedBandLogo,
  bandCard: styles.savedBandCard,
  agenda: styles.savedAgenda,
  cover: styles.savedCover,
}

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
  if (photo.focusPosition) image.style.objectPosition = photo.focusPosition
  return true
}

// Encuadre nuevo de la foto que ya está (#pasos-encuadre): se mueve al momento.
export function refocusRenderedImage(anchor, focusPosition) {
  const image = anchor?.parentElement?.querySelector('img')
  if (!image || !focusPosition) return false
  image.style.objectPosition = focusPosition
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

// Tarjeta del directorio de Bandas sin logotipo: el recién subido se pinta
// encima del hueco de las iniciales, medido en ese momento.
function mediaBox(anchor) {
  const slot = anchor?.parentElement
  const media = slot?.querySelector('[data-card-media]')
  if (!slot || !media) return null
  const outer = slot.getBoundingClientRect()
  const inner = media.getBoundingClientRect()
  return { top: inner.top - outer.top, left: inner.left - outer.left, width: inner.width, height: inner.height }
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
    // Solo cambió el crédito o el encuadre: la foto sigue en su sitio.
    if (photo?.creditOnly && photo.focusPosition && hasPhoto) refocusRenderedImage(buttonRef.current, photo.focusPosition)
    if (photo?.path && !photo.creditOnly) {
      // Con imagen previa se cambia en su sitio; sin ella, este bloque la pinta.
      if (!(hasPhoto && swapRenderedImage(buttonRef.current, photo))) {
        setSaved(placement === 'bandCard' ? { ...photo, box: mediaBox(buttonRef.current) } : photo)
      }
    }
    router.refresh()
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => router.refresh(), SECOND_REFRESH_MS)
  }

  // Hueco sin imagen ya rellenado: se pinta la nueva con su lápiz encima.
  const addsInGap = placement === 'empty' || placement === 'crestEmpty'
  const fillsGap = addsInGap || placement === 'directory' || placement === 'bandLogo' || placement === 'agenda' || placement === 'cover' || (placement === 'bandCard' && Boolean(saved?.box))
  const showSaved = Boolean(saved?.path) && fillsGap
  const label = `${hasPhoto || saved ? 'Cambiar' : 'Añadir'} ${TARGET_LABELS[kind] || 'foto'}: ${targetName}`
  const addButton = (addsInGap && !showSaved) || (placement === 'inline' && !saved)
  const buttonClass = placement === 'inline' && !saved
    ? styles.inline
    : placement === 'crestEmpty' && addButton ? styles.crestAdd : addButton ? styles.empty : styles.pencil

  const button = (
    <button
      ref={buttonRef}
      type="button"
      className={buttonClass}
      data-placement={showSaved && placement !== 'bandCard' ? 'saved' : placement}
      onClick={(event) => { event.preventDefault(); event.stopPropagation(); setOpen(true) }}
      aria-label={label}
      data-analytics-skip-entity="true"
    >
      <PencilIcon />
      {addButton ? <span>{EMPTY_LABELS[kind] || 'Añadir foto'}</span> : null}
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
      {showSaved && placement === 'bandCard' ? (
        // Directorio de Bandas: la imagen va sobre el hueco del logotipo y el
        // lápiz se queda en su esquina de la tarjeta.
        <>
          <figure className={styles.savedBandCard} data-crest-saved style={saved.box}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={saved.path} alt={saved.alt || ''} />
          </figure>
          {button}
        </>
      ) : showSaved ? (
        <figure className={SAVED_CLASSES[placement] || styles.savedFigure} data-crest-saved={SAVED_CLASSES[placement] ? true : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={saved.path} alt={saved.alt || ''} />
          {button}
        </figure>
      ) : button}
      {/* Tarjeta que no tenía foto: aviso hasta que llegue la página nueva. */}
      {saved?.path && !showSaved ? <span className={placement === 'inline' ? styles.savedInline : styles.savedNote} role="status">Foto guardada</span> : null}
      {sheet}
    </>
  )
}

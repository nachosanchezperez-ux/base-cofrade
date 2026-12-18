'use client'

import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { hasPanelSessionCookie } from '@/lib/panel-session-cookie'
import { agendaFrontEditOptions } from '@/lib/agenda-front-edit'
import styles from './AgendaFrontEdit.module.css'

// Lápiz de cada acto en el tablero del día de la Agenda (HC-AGENDA-LAPIZ-02):
// un solo botón que abre un menú con lo que se puede cambiar de ese acto —su
// foto o cartel, la foto de su imagen titular, el escudo de la Hermandad y sus
// datos—. Como PanelEditLink y FrontPhotoEdit, solo se pinta con la sesión del
// Panel abierta y se decide en el navegador: la página sigue saliendo de caché
// y el público no ve ni descarga nada más. Cada hoja se carga al elegirla y el
// servidor vuelve a comprobar el perfil.

const FrontPhotoSheet = lazy(() => import('@/components/panel/FrontPhotoSheet'))
const AgendaActQuickSheet = lazy(() => import('@/components/panel/AgendaActQuickSheet'))

// La página cacheada se regenera en segundo plano: se pide ahora y otra vez
// pasados unos segundos, cuando ya está regenerada (#foto-front-al-momento).
const SECOND_REFRESH_MS = 6000

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="m13.5 6.5 4 4" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

export default function AgendaFrontEdit({ item, placement = 'card' }) {
  const router = useRouter()
  const menuRef = useRef(null)
  const timer = useRef(null)
  const [visible, setVisible] = useState(false)
  const [open, setOpen] = useState(null)
  const [note, setNote] = useState('')

  useEffect(() => {
    setVisible(hasPanelSessionCookie(document.cookie))
    return () => window.clearTimeout(timer.current)
  }, [])

  const options = visible ? agendaFrontEditOptions(item) : []
  if (!options.length) return null

  function choose(option) {
    menuRef.current?.close()
    setOpen(option)
  }

  function handleSaved() {
    setNote(open?.sheet === 'data' ? 'Datos guardados' : 'Foto guardada')
    router.refresh()
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => router.refresh(), SECOND_REFRESH_MS)
  }

  return (
    <>
      <button
        type="button"
        className={styles.pencil}
        data-placement={placement}
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); menuRef.current?.showModal() }}
        aria-label={`Editar: ${item.title}`}
        aria-haspopup="dialog"
        data-analytics-skip-entity="true"
      >
        <PencilIcon />
      </button>
      {note ? <span className={styles.note} role="status">{note}</span> : null}

      <dialog ref={menuRef} className={styles.menu} aria-label={`Editar ${item.title}`} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
        <header>
          <small>Editar desde la Agenda</small>
          <strong>{item.title}</strong>
        </header>
        <ul>
          {options.map((option) => (
            <li key={option.key}>
              <button type="button" onClick={() => choose(option)}>
                <span>{option.label}</span>
                {option.hint ? <small>{option.hint}</small> : null}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className={styles.cancel} onClick={() => menuRef.current?.close()}>Cancelar</button>
      </dialog>

      {open ? (
        <Suspense fallback={null}>
          {open.sheet === 'data' ? (
            <AgendaActQuickSheet type={open.type} actId={open.targetId} actName={item.title} onClose={() => setOpen(null)} onSaved={handleSaved} />
          ) : (
            <FrontPhotoSheet kind={open.kind} targetId={open.targetId} targetName={open.targetName} onClose={() => setOpen(null)} onSaved={handleSaved} />
          )}
        </Suspense>
      ) : null}
    </>
  )
}

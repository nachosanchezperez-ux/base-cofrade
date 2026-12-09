'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import CrewEventPhotoSheet from './CrewEventPhotoSheet'
import { PencilIcon, SOURCE_LABELS, Thumb } from './photo-sheet-helpers'
import styles from './CrewEventPhotoEditor.module.css'

// Lápiz sobre la foto de cada convocatoria del listado del Panel
// (#igualas-foto-movil). La hoja de edición vive en CrewEventPhotoSheet.

export default function CrewEventPhotoEditor({ eventId, eventName, photo = null, crestPath = '', canEdit = false }) {
  const router = useRouter()
  const [current, setCurrent] = useState(photo)
  const [open, setOpen] = useState(false)
  const [, startRefresh] = useTransition()

  useEffect(() => { setCurrent(photo) }, [photo])

  const visual = current?.path ? (
    <Thumb src={current.path} alt="" width={96} height={72} className={styles.thumbImage} style={{ objectFit: current.fit === 'contain' ? 'contain' : 'cover', objectPosition: current.mobilePosition || current.position }} />
  ) : crestPath ? (
    <Thumb src={crestPath} alt="" width={96} height={72} className={styles.thumbCrest} />
  ) : <span className={styles.thumbEmpty} aria-hidden="true">I/E</span>

  if (!canEdit) return <span className={styles.thumb} data-kind={current?.path ? 'photo' : 'crest'}>{visual}</span>

  return (
    <>
      <button
        type="button"
        className={styles.thumb}
        data-kind={current?.path ? 'photo' : 'crest'}
        onClick={() => setOpen(true)}
        aria-label={`${current?.path ? 'Cambiar' : 'Añadir'} foto: ${eventName}`}
        title={current?.path ? SOURCE_LABELS[current.source] : 'Sin foto: se ve el escudo'}
      >
        {visual}
        <span className={styles.pencil} aria-hidden="true"><PencilIcon /></span>
      </button>
      {open ? (
        <CrewEventPhotoSheet
          eventId={eventId}
          eventName={eventName}
          onClose={() => setOpen(false)}
          onSaved={(next) => {
            setCurrent(next)
            // Las demás convocatorias del mismo Paso heredan la foto.
            startRefresh(() => router.refresh())
          }}
        />
      ) : null}
    </>
  )
}

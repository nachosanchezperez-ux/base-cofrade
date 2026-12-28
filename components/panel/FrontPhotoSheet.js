'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import {
  loadOutingPhotoAction,
  prepareOutingPhotoUploadAction,
  saveOutingPhotoAction,
} from '@/app/panel/(protected)/agenda/foto-salida-actions'
import {
  loadHabitPhotoAction,
  prepareHabitPhotoUploadAction,
  saveHabitPhotoAction,
} from '@/app/panel/(protected)/hermandades/foto-habito-actions'
import {
  loadCrossGuidePhotoAction,
  prepareCrossGuidePhotoUploadAction,
  saveCrossGuideCreditAction,
  saveCrossGuidePhotoAction,
} from '@/app/panel/(protected)/hermandades/foto-cruz-guia-actions'
import {
  loadEntityCoverPhotoAction,
  prepareEntityCoverPhotoUploadAction,
  saveEntityCoverCreditAction,
  saveEntityCoverFocusAction,
  saveEntityCoverPhotoAction,
} from '@/app/panel/(protected)/hermandades/foto-portada-actions'
import {
  loadCrestPhotoAction,
  prepareCrestPhotoUploadAction,
  saveCrestPhotoAction,
} from '@/app/panel/(protected)/hermandades/foto-escudo-actions'
import {
  loadBandLogoAction,
  loadBandPhotoAction,
  prepareBandLogoUploadAction,
  prepareBandPhotoUploadAction,
  saveBandLogoAction,
  saveBandPhotoAction,
  saveBandPhotoCreditAction,
} from '@/app/panel/(protected)/bandas/foto-banda-actions'
import {
  loadCultPhotoAction,
  prepareCultPhotoUploadAction,
  saveCultPhotoAction,
  saveCultPhotoCreditAction,
} from '@/app/panel/(protected)/agenda/foto-culto-actions'
import { BAND_LOGO_TYPES } from '@/lib/band-photo-upload'
import { CREST_TYPES, crestSizeAdvice } from '@/lib/brotherhood-crest-upload'
import { DEFAULT_FOCUS, focusFromPoint, focusPosition, nudgeFocus, sameFocus } from '@/lib/photo-focus'
import { createClient as createBrowserSupabaseClient } from '@/lib/supabase/client'
import { ACCEPTED, MAX_BYTES, Thumb, prepareFile, readImageSize } from './photo-sheet-helpers'
import styles from './CrewEventPhotoEditor.module.css'

// Foto de una ficha cambiada desde la web con la sesión del Panel abierta:
//   outing → foto o cartel de una salida (#salidas-foto-front)
//   habit  → dibujo o foto de la túnica de nazareno (#habitos-foto-front)
//   crossGuide → foto de la Cruz de Guía en el cortejo (HC-CRUZ-GUIA-01);
//                su crédito también se cambia sin volver a subir la foto.
//   step / piece → portada de un paso o de una insignia en el cortejo
//                  (HC-CORTEJO-VISUAL-01); la misma que usan su ficha y Patrimonio.
//   image → portada de una imagen titular desde la Agenda y las rutas de
//           besamanos (HC-AGENDA-LAPIZ-01); la misma que su ficha.
//   cult / event → foto o cartel propio de un culto (cult_media) o de un
//           concierto (entity_media) desde la Agenda (HC-AGENDA-LAPIZ-02): va por
//           delante de la foto de la imagen titular.
//   crest → escudo de la Hermandad en la cabecera de su ficha (#escudos-front):
//           PNG, WEBP o SVG tal cual, sin recomprimir, para no perder la
//           transparencia.
// Subir desde la galería del móvil y guardar sin salir de la página. Misma
// estética que la hoja de las igualás.

const PRESENTATIONS = { cover: 'Foto', contain: 'Cartel' }

const KINDS = {
  outing: {
    label: 'Foto de la salida',
    uploadLabel: 'Subir foto',
    changeLabel: 'Cambiar foto',
    idField: 'outing_id',
    load: loadOutingPhotoAction,
    prepare: prepareOutingPhotoUploadAction,
    save: saveOutingPhotoAction,
    presentations: true,
    credit: true,
    aspect: (fit) => (fit === 'contain' ? '3 / 4' : '4 / 3'),
    empty: 'Sin foto. Hoy se muestra la del titular o el color de la Hermandad.',
    reach: (fit) => (fit === 'contain' ? 'El cartel se ve entero, sin recortar.' : 'Se usa en la portada, la Agenda y la ficha de la salida.'),
  },
  habit: {
    label: 'Dibujo o foto de la túnica',
    uploadLabel: 'Subir dibujo o foto',
    changeLabel: 'Cambiar imagen',
    idField: 'habit_id',
    load: loadHabitPhotoAction,
    prepare: prepareHabitPhotoUploadAction,
    save: saveHabitPhotoAction,
    presentations: false,
    credit: false,
    aspect: () => '2 / 3',
    empty: 'Sin imagen. La tarjeta muestra solo las prendas.',
    reach: () => 'Se ve entera en la tarjeta de la túnica. Mejor un dibujo con fondo transparente (PNG).',
  },
  crossGuide: {
    label: 'Foto de la Cruz de Guía',
    uploadLabel: 'Subir foto',
    changeLabel: 'Cambiar foto',
    idField: 'brotherhood_id',
    load: loadCrossGuidePhotoAction,
    prepare: prepareCrossGuidePhotoUploadAction,
    save: saveCrossGuidePhotoAction,
    saveCredit: saveCrossGuideCreditAction,
    presentations: false,
    credit: true,
    aspect: () => '2 / 3',
    empty: 'Sin foto. El cortejo muestra el símbolo de la cruz sobre el hilo.',
    reach: () => 'Se ve entera, sin recortar, abriendo el cortejo. Mejor la cruz recortada sobre fondo blanco o PNG transparente.',
  },
  step: {
    label: 'Foto del paso',
    uploadLabel: 'Subir foto',
    changeLabel: 'Cambiar foto',
    idField: 'entity_id',
    load: loadEntityCoverPhotoAction,
    prepare: prepareEntityCoverPhotoUploadAction,
    save: saveEntityCoverPhotoAction,
    saveCredit: saveEntityCoverCreditAction,
    // Punto de encuadre (#pasos-encuadre): qué parte queda a la vista cuando el
    // hueco recorta la foto. Las vistas previas imitan el cortejo y las tarjetas.
    focus: {
      save: saveEntityCoverFocusAction,
      frames: [{ label: 'Cortejo', aspect: '4 / 5' }, { label: 'Tarjetas', aspect: '4 / 3' }],
    },
    presentations: false,
    credit: true,
    aspect: () => '4 / 3',
    empty: 'Sin foto. El cortejo muestra el número del paso sobre el hilo.',
    reach: () => 'Es la portada del paso: su ficha, el cortejo, el Programa de Mano y las igualás.',
  },
  image: {
    label: 'Foto de la imagen',
    uploadLabel: 'Subir foto',
    changeLabel: 'Cambiar foto',
    idField: 'entity_id',
    load: loadEntityCoverPhotoAction,
    prepare: prepareEntityCoverPhotoUploadAction,
    save: saveEntityCoverPhotoAction,
    saveCredit: saveEntityCoverCreditAction,
    // Encuadre (#coronadas-lapiz-foto): Vírgenes Coronadas la ve en 4:5 y la
    // Agenda, cuadrada.
    focus: {
      save: saveEntityCoverFocusAction,
      frames: [{ label: 'Coronadas', aspect: '4 / 5' }, { label: 'Agenda', aspect: '1 / 1' }],
    },
    presentations: false,
    credit: true,
    aspect: () => '1 / 1',
    empty: 'Sin foto. La Agenda muestra el escudo de la Hermandad o la inicial.',
    reach: () => 'Es la foto de la imagen: su ficha, Vírgenes Coronadas, la Agenda (en sus cultos sin foto propia) y las rutas de besamanos. Toca el rostro para que siempre quede a la vista.',
  },
  cult: {
    label: 'Foto o cartel del culto',
    uploadLabel: 'Subir foto o cartel',
    changeLabel: 'Cambiar foto o cartel',
    idField: 'cult_id',
    load: loadCultPhotoAction,
    prepare: prepareCultPhotoUploadAction,
    save: saveCultPhotoAction,
    saveCredit: saveCultPhotoCreditAction,
    presentations: true,
    credit: true,
    aspect: (fit) => (fit === 'contain' ? '3 / 4' : '4 / 5'),
    empty: 'Sin foto propia. La Agenda muestra la de la imagen titular o el escudo.',
    reach: (fit) => (fit === 'contain' ? 'El cartel se ve entero, sin recortar, en la Agenda.' : 'Es la foto del culto en la Agenda y en la portada, por delante de la de la imagen.'),
  },
  event: {
    label: 'Foto o cartel del acto',
    uploadLabel: 'Subir foto o cartel',
    changeLabel: 'Cambiar foto o cartel',
    idField: 'entity_id',
    load: loadEntityCoverPhotoAction,
    prepare: prepareEntityCoverPhotoUploadAction,
    save: saveEntityCoverPhotoAction,
    saveCredit: saveEntityCoverCreditAction,
    presentations: true,
    credit: true,
    aspect: (fit) => (fit === 'contain' ? '3 / 4' : '4 / 5'),
    empty: 'Sin foto propia. La Agenda muestra el escudo o el logotipo.',
    reach: (fit) => (fit === 'contain' ? 'El cartel se ve entero, sin recortar, en la Agenda.' : 'Es la foto del acto en la Agenda y en la portada.'),
  },
  piece: {
    label: 'Foto de la pieza',
    uploadLabel: 'Subir foto',
    changeLabel: 'Cambiar foto',
    idField: 'entity_id',
    load: loadEntityCoverPhotoAction,
    prepare: prepareEntityCoverPhotoUploadAction,
    save: saveEntityCoverPhotoAction,
    saveCredit: saveEntityCoverCreditAction,
    presentations: false,
    credit: true,
    aspect: () => '2 / 3',
    empty: 'Sin foto.',
    reach: () => 'Se ve entera en el cortejo y en Patrimonio. Mejor recortada sobre fondo blanco o PNG transparente.',
  },
  crest: {
    label: 'Escudo de la Hermandad',
    uploadLabel: 'Subir escudo',
    changeLabel: 'Cambiar escudo',
    idField: 'brotherhood_id',
    load: loadCrestPhotoAction,
    prepare: prepareCrestPhotoUploadAction,
    save: saveCrestPhotoAction,
    presentations: false,
    credit: false,
    accepted: [...CREST_TYPES.keys()],
    formatError: 'El escudo debe ser PNG, WEBP o SVG.',
    keepOriginal: true,
    advice: crestSizeAdvice,
    aspect: () => '8 / 9',
    empty: 'Sin escudo. La ficha muestra solo el color de la Hermandad.',
    reach: () => 'Sale en la cabecera de la ficha, el directorio, la Agenda y las igualás. Mejor PNG o SVG con fondo transparente y sin aire alrededor.',
  },
  // Bandas (#bandas-lapiz): targetId es el slug de la Banda.
  bandLogo: {
    label: 'Logotipo de la Banda',
    uploadLabel: 'Subir logotipo',
    changeLabel: 'Cambiar logotipo',
    idField: 'band_slug',
    load: loadBandLogoAction,
    prepare: prepareBandLogoUploadAction,
    save: saveBandLogoAction,
    presentations: false,
    credit: false,
    accepted: [...BAND_LOGO_TYPES.keys()],
    formatError: 'El logotipo debe ser PNG, WEBP, JPG o SVG.',
    keepOriginal: true,
    advice: crestSizeAdvice,
    aspect: () => '1 / 1',
    empty: 'Sin logotipo. La ficha muestra las iniciales de la Banda.',
    reach: () => 'Sale en la cabecera de la ficha, el directorio de Bandas, la Agenda y los acompañamientos. Mejor PNG o SVG con fondo transparente.',
  },
  bandPhoto: {
    label: 'Foto de la Banda',
    uploadLabel: 'Subir foto',
    changeLabel: 'Cambiar foto',
    idField: 'band_slug',
    load: loadBandPhotoAction,
    prepare: prepareBandPhotoUploadAction,
    save: saveBandPhotoAction,
    saveCredit: saveBandPhotoCreditAction,
    presentations: false,
    credit: true,
    aspect: () => '4 / 5',
    empty: 'Sin foto. La ficha muestra solo el texto de presentación.',
    reach: () => 'Es la foto principal de la ficha («de un vistazo») y la que se comparte en redes. Mejor la formación completa, en vertical.',
  },
}

// Fichas con imagen vertical y entera (fondo claro en la vista previa).
const CONTAINED_KINDS = ['habit', 'crossGuide', 'piece', 'crest', 'bandLogo']

export default function FrontPhotoSheet({ kind = 'outing', targetId, targetName, onClose, onSaved }) {
  const config = KINDS[kind] || KINDS.outing
  const accepted = config.accepted || ACCEPTED
  const dialogRef = useRef(null)
  const [context, setContext] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [needsLogin, setNeedsLogin] = useState(false)
  const [upload, setUpload] = useState(null)
  const [presentation, setPresentation] = useState('cover')
  const [credit, setCredit] = useState('')
  const [alt, setAlt] = useState('')
  const [focus, setFocus] = useState(DEFAULT_FOCUS)
  const dragging = useRef(false)
  const [phase, setPhase] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    dialogRef.current?.showModal()
    let alive = true
    // Fuera de /panel la sesión no se renueva sola: se renueva antes de llamar.
    Promise.resolve()
      .then(() => createBrowserSupabaseClient().auth.getSession())
      .catch(() => null)
      .then(() => config.load(targetId))
      .then((result) => {
        if (!alive) return
        if (result?.error || !result?.context) {
          setLoadError(result?.error || 'No se pudo abrir la ficha.')
          setNeedsLogin(Boolean(result?.needsLogin))
          return
        }
        setContext(result.context)
        setPresentation(result.context.hero?.fit === 'contain' ? 'contain' : 'cover')
        if (config.saveCredit) setCredit(result.context.hero?.credit || '')
        if (config.focus) setFocus(result.context.hero?.focus || DEFAULT_FOCUS)
      })
    return () => { alive = false }
  }, [targetId, config])

  useEffect(() => () => { if (upload?.url) URL.revokeObjectURL(upload.url) }, [upload])

  async function handleFile(event) {
    const original = event.target.files?.[0]
    event.target.value = ''
    setError('')
    setNotice('')
    if (!original) return
    if (!accepted.includes(original.type)) { setError(config.formatError || 'Formato no admitido. Usa JPG, PNG, WEBP, GIF o AVIF.'); return }
    setPhase('Preparando la foto…')
    const prepared = config.keepOriginal ? { file: original, ...(await readImageSize(original)) } : await prepareFile(original)
    setPhase('')
    if (prepared.file.size > MAX_BYTES) { setError(kind === 'crest' ? 'El escudo no puede superar 10 MB.' : kind === 'bandLogo' ? 'El logotipo no puede superar 10 MB.' : 'La foto no puede superar 10 MB.'); return }
    setUpload({ ...prepared, url: URL.createObjectURL(prepared.file) })
    // Foto nueva, crédito nuevo: no se arrastra el de la foto anterior.
    if (config.saveCredit) setCredit('')
    // Y encuadre nuevo: empieza en el centro.
    if (config.focus) setFocus(DEFAULT_FOCUS)
    // Un cartel suele ser vertical: se propone como cartel, sin imponerlo.
    if (config.presentations && prepared.width && prepared.height) setPresentation(prepared.height > prepared.width * 1.25 ? 'contain' : 'cover')
  }

  function save() {
    if (!upload || pending || !context?.canEdit) return
    const formData = new FormData()
    formData.set(config.idField, targetId)
    formData.set('file_name', upload.file.name)
    formData.set('file_type', upload.file.type)
    formData.set('file_size', String(upload.file.size))
    formData.set('presentation', presentation)
    formData.set('credit', credit.trim())
    formData.set('alt_text', alt.trim())
    if (upload.width) formData.set('width', String(upload.width))
    if (upload.height) formData.set('height', String(upload.height))
    if (config.focus) {
      formData.set('focus_x', String(focus.x))
      formData.set('focus_y', String(focus.y))
    }
    setError('')
    startTransition(async () => {
      try {
        setPhase('Preparando…')
        const prepared = await config.prepare(formData)
        if (prepared?.error) throw new Error(prepared.error)
        setPhase('Subiendo la foto…')
        const sent = await createBrowserSupabaseClient().storage.from('hilo-media').uploadToSignedUrl(prepared.upload.path, prepared.upload.token, upload.file, { cacheControl: '3600', contentType: upload.file.type })
        if (sent.error) throw new Error(`No se pudo subir la foto: ${sent.error.message}`)
        formData.set('storage_path', prepared.upload.path)
        setPhase('Guardando…')
        const result = await config.save(formData)
        if (result?.error) throw new Error(result.error)
        setPhase('')
        setNotice(result.message || 'Foto guardada.')
        onSaved?.(result.photo)
        window.setTimeout(() => dialogRef.current?.close(), 900)
      } catch (nextError) {
        setPhase('')
        setError(nextError instanceof Error ? nextError.message : 'No se ha podido guardar la foto.')
      }
    })
  }

  // Solo el crédito y/o el encuadre de la foto actual (sin subir otra).
  const currentCredit = context?.hero?.credit || ''
  const creditOnly = Boolean(config.saveCredit && !upload && context?.hero && context?.creditEditable)
  const creditChanged = creditOnly && credit.trim() !== currentCredit
  const focusEditable = Boolean(config.focus && context?.hero)
  const focusChanged = Boolean(focusEditable && !upload && !sameFocus(focus, context.hero.focus || DEFAULT_FOCUS))
  const detailsOnly = !upload && (creditChanged || focusChanged)

  function saveDetails() {
    if (!detailsOnly || pending || !context?.canEdit) return
    setError('')
    startTransition(async () => {
      try {
        setPhase('Guardando…')
        let savedCredit = currentCredit
        let savedFocus = ''
        if (focusChanged) {
          const formData = new FormData()
          formData.set(config.idField, targetId)
          formData.set('focus_x', String(focus.x))
          formData.set('focus_y', String(focus.y))
          const result = await config.focus.save(formData)
          if (result?.error) throw new Error(result.error)
          savedFocus = result.focusPosition || focusPosition(focus)
        }
        if (creditChanged) {
          const formData = new FormData()
          formData.set(config.idField, targetId)
          formData.set('credit', credit.trim())
          const result = await config.saveCredit(formData)
          if (result?.error) throw new Error(result.error)
          savedCredit = result.credit ?? credit.trim()
        }
        setPhase('')
        setNotice(focusChanged && creditChanged ? 'Encuadre y crédito guardados.' : focusChanged ? 'Encuadre guardado.' : 'Crédito guardado.')
        onSaved?.({ ...context.hero, credit: savedCredit, creditOnly: true, ...(savedFocus ? { focusPosition: savedFocus } : {}) })
        window.setTimeout(() => dialogRef.current?.close(), 900)
      } catch (nextError) {
        setPhase('')
        setError(nextError instanceof Error ? nextError.message : 'No se ha podido guardar.')
      }
    })
  }

  // Tocar o arrastrar sobre la foto fija el punto que siempre debe verse.
  function pointFocus(event) {
    if (pending || !context?.canEdit) return
    setFocus(focusFromPoint(event, event.currentTarget.getBoundingClientRect()))
  }
  function keyFocus(event) {
    const next = nudgeFocus(focus, event.key, event.shiftKey)
    if (!next) return
    event.preventDefault()
    setFocus(next)
  }

  const previewSrc = upload?.url || context?.hero?.path || ''
  const sizeAdvice = upload ? config.advice?.({ fileType: upload.file.type, width: upload.width, height: upload.height }) || '' : ''
  const fit = !config.presentations || presentation === 'contain' ? 'contain' : 'cover'

  return (
    <dialog ref={dialogRef} className={styles.sheet} onClose={onClose} aria-labelledby={`foto-${kind}-${targetId}`}>
      <header className={styles.sheetHead}>
        <div><small>{config.label}</small><strong id={`foto-${kind}-${targetId}`}>{targetName}</strong></div>
        <button type="button" className={styles.close} onClick={() => dialogRef.current?.close()} aria-label="Cerrar">×</button>
      </header>

      {!context && !loadError ? <p className={styles.loading} role="status">Cargando…</p> : null}
      {loadError ? <p className={styles.error} role="alert">{loadError}{needsLogin ? <> <a href="/panel/login" target="_blank" rel="noreferrer">Iniciar sesión</a></> : null}</p> : null}

      {context ? (
        <div className={styles.sheetBody}>
          {!context.canEdit ? <p className={styles.error} role="status">Tu perfil del Panel es de consulta: puede ver la foto, pero no cambiarla.</p> : null}
          {kind === 'habit' && context.target?.status !== 'published' ? <p className={styles.current}>Este hábito aún no está publicado. Puedes guardar su imagen sin publicarlo. {context.target?.panelHref ? <a href={context.target.panelHref}>Editar descripción y estado en el panel →</a> : null}</p> : null}
          <div className={styles.sources} hidden={!context.canEdit}>
            <label className={styles.sourceButton}>
              <input type="file" accept={accepted.join(',')} onChange={handleFile} disabled={pending} />
              <span aria-hidden="true">＋</span> {context.hero || upload ? config.changeLabel : config.uploadLabel}
            </label>
          </div>

          {previewSrc && config.focus ? (
            <div className={styles.editorArea}>
              <div
                className={styles.focusFrame}
                onPointerDown={(event) => { dragging.current = true; event.currentTarget.setPointerCapture?.(event.pointerId); pointFocus(event) }}
                onPointerMove={(event) => { if (dragging.current) pointFocus(event) }}
                onPointerUp={() => { dragging.current = false }}
                onPointerCancel={() => { dragging.current = false }}
                onKeyDown={keyFocus}
                tabIndex={context.canEdit ? 0 : -1}
                role="application"
                aria-label="Encuadre: toca la foto en el punto que siempre debe verse. Flechas para moverlo."
              >
                <Thumb src={previewSrc} alt="" width={900} height={900} className={styles.focusImage} />
                <span className={styles.focusDot} style={{ left: `${focus.x}%`, top: `${focus.y}%` }} aria-hidden="true" />
              </div>
              <div className={styles.previews} aria-hidden="true">
                {config.focus.frames.map((frame) => (
                  <figure key={frame.label}>
                    <span className={styles.mobileFrame} style={{ width: 'auto', height: 120, aspectRatio: frame.aspect }}>
                      <Thumb src={previewSrc} width={400} height={400} style={{ objectFit: 'cover', objectPosition: focusPosition(focus) }} />
                    </span>
                    <figcaption>{frame.label}</figcaption>
                  </figure>
                ))}
              </div>
              <small className={styles.hint}>{upload ? 'Nueva. ' : ''}Toca la foto en el punto que siempre debe verse (la cabeza de la imagen, por ejemplo).</small>
            </div>
          ) : previewSrc ? (
            <div className={styles.editorArea}>
              <div className={styles.previews} aria-hidden="true">
                <figure>
                  <span className={styles.mobileFrame} style={{ width: CONTAINED_KINDS.includes(kind) ? 'min(70%, 240px)' : 'min(100%, 320px)', aspectRatio: config.aspect(fit), background: CONTAINED_KINDS.includes(kind) ? '#f4f6f9' : undefined }}>
                    <Thumb src={previewSrc} width={640} height={480} style={{ objectFit: fit }} />
                  </span>
                  <figcaption>{upload ? 'Nueva' : 'Actual'}</figcaption>
                </figure>
              </div>
            </div>
          ) : <p className={styles.empty}>{config.empty}</p>}

          {upload ? (
            <>
              {config.presentations ? <fieldset className={styles.choice}>
                <legend>¿Qué es?</legend>
                <div className={styles.segments}>
                  {Object.entries(PRESENTATIONS).map(([key, label]) => (
                    <label key={key} data-active={presentation === key || undefined}>
                      <input type="radio" name={`presentacion-${kind}-${targetId}`} value={key} checked={presentation === key} onChange={() => setPresentation(key)} disabled={pending} />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset> : null}
              <p className={styles.reach}>{config.reach(fit)}</p>
              {/* Aviso suave, no bloquea (escudo pequeño: #escudos-front). */}
              {sizeAdvice ? <p className={styles.current} role="note">{sizeAdvice}</p> : null}
              <details className={styles.more} open>
                <summary>{config.credit ? 'Crédito' : 'Descripción'}</summary>
                {config.credit ? <label><span>Autor de la foto</span><input value={credit} onChange={(event) => setCredit(event.target.value)} placeholder="Nombre del fotógrafo" disabled={pending} /></label> : null}
                <label><span>Texto alternativo</span><input value={alt} onChange={(event) => setAlt(event.target.value)} placeholder="Se rellena solo si lo dejas vacío" disabled={pending} /></label>
              </details>
            </>
          ) : creditOnly && context.canEdit ? (
            <details className={styles.more} open>
              <summary>Crédito</summary>
              <label><span>Autor de la foto</span><input value={credit} onChange={(event) => setCredit(event.target.value)} placeholder="Nombre del fotógrafo" disabled={pending} /></label>
            </details>
          ) : context.hero?.credit ? <p className={styles.current}>Fotografía · {context.hero.credit}</p> : null}
          {kind === 'crossGuide' && context.target?.piece ? <p className={styles.current}>También es la foto de la pieza «{context.target.piece.name}» en Patrimonio.</p> : null}

          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
        </div>
      ) : null}

      <footer className={styles.sheetFoot}>
        <small aria-live="polite">{phase}</small>
        <button type="button" className={styles.save} onClick={upload ? save : saveDetails} disabled={(upload ? false : !detailsOnly) || pending || !context?.canEdit} hidden={context ? !context.canEdit : false}>{pending ? 'Guardando…' : 'Guardar'}</button>
      </footer>
    </dialog>
  )
}

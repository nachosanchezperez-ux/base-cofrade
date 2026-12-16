'use client'

import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Script from 'next/script'
import { CONTRIBUTION_CATEGORIES, CONTRIBUTOR_PROFILES, contributionCategory } from '@/lib/contributions/categories'
import { colaboraOrigin, colaboraStep } from '@/lib/contributions/analytics'
import { trackEvent } from '@/lib/analytics/client'
import { submitContributionAction } from './actions'
import EntitySearchField from './EntitySearchField'
import { prepareAttachments } from './prepareAttachments'
import styles from './page.module.css'

const INITIAL_STATE = { status: 'idle', message: '' }

function madridToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

function CategoryField({ definition, disabled, today }) {
  const label = (
    <span>{definition.label}{definition.required ? ' *' : ''}{definition.hint ? <small className={styles.inlineHint}> ({definition.hint})</small> : null}</span>
  )
  const wide = ['textarea'].includes(definition.kind) || definition.name === 'place' || definition.name === 'piece'
  const common = { name: definition.name, required: Boolean(definition.required), disabled }
  if (definition.kind === 'select') {
    return (
      <label className={wide ? styles.fieldWide : undefined}>
        {label}
        <select {...common} defaultValue="">
          <option value="">Elige…</option>
          {definition.options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>
    )
  }
  if (definition.kind === 'textarea') {
    return (
      <label className={styles.fieldWide}>
        {label}
        <textarea {...common} rows={4} maxLength={definition.max} placeholder={definition.placeholder} />
      </label>
    )
  }
  const type = { date: 'date', time: 'time' }[definition.kind] || 'text'
  return (
    <label className={wide ? styles.fieldWide : undefined}>
      {label}
      <input
        {...common}
        type={type}
        maxLength={type === 'text' ? definition.max : undefined}
        min={definition.future ? today : undefined}
        placeholder={definition.placeholder}
        autoComplete="off"
      />
    </label>
  )
}

export default function ContributionForm({ enabled, formTicket, turnstileSiteKey, prefill = null }) {
  const [state, formAction, pending] = useActionState(submitContributionAction, INITIAL_STATE)
  const [categoryKey, setCategoryKey] = useState(prefill?.category || '')
  const [hasPhotos, setHasPhotos] = useState(false)
  const [fileMessage, setFileMessage] = useState('')
  const [clientError, setClientError] = useState('')
  const [preparing, setPreparing] = useState(false)
  const today = madridToday()
  const [profile, setProfile] = useState('')
  const category = contributionCategory(categoryKey)
  const busy = pending || preparing
  // Analítica (con consentimiento): solo categoría, perfil y origen. Nunca
  // textos, archivos, fichas concretas ni datos de contacto.
  const funnel = useRef({ started: false, submitted: false, step: 'categoria', category: '' })

  useEffect(() => {
    trackEvent('colabora_open', { origin: colaboraOrigin(prefill), category: prefill?.category || '' })
    const leave = () => {
      const current = funnel.current
      if (current.started && !current.submitted) trackEvent('colabora_abandon', { category: current.category, last_step: current.step })
    }
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [prefill])

  useEffect(() => {
    if (state.status === 'error') window.turnstile?.reset?.()
    if (state.status === 'success' && !funnel.current.submitted) {
      funnel.current.submitted = true
      trackEvent('colabora_submit', { category: funnel.current.category, profile, with_files: funnel.current.withFiles ? 'si' : 'no', origin: colaboraOrigin(prefill) })
    }
  }, [state, profile, prefill])

  function chooseCategory(key) {
    setCategoryKey(key)
    setClientError('')
    funnel.current.category = key
    funnel.current.step = 'campos'
    if (!funnel.current.started) {
      funnel.current.started = true
      trackEvent('colabora_start', { category: key, profile, origin: colaboraOrigin(prefill) })
    }
  }

  function noteStep(event) {
    const step = colaboraStep(event.target?.name)
    if (step) funnel.current.step = step
  }

  function checkFiles(event) {
    const files = [...(event.target.files || [])]
    setHasPhotos(files.some((file) => file.type.startsWith('image/')))
    setFileMessage(files.length ? `${files.length} archivo${files.length === 1 ? '' : 's'} listo${files.length === 1 ? '' : 's'}. Las fotos se reducen antes de enviarlas.` : '')
  }

  // Sin `action` en el <form>: React vaciaría todos los campos también cuando
  // el servidor devuelve un error. Así se conservan para corregirlos.
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setClientError('')
    const data = new FormData(event.currentTarget)
    if (category?.entity?.required && !data.get('entity_id') && !String(data.get('entity_text') || '').trim()) {
      setClientError(`Elige la ${category.entity.label.toLowerCase()} en el buscador${category.entity.allowNew ? ' o escribe su nombre' : ''}.`)
      return
    }
    setPreparing(true)
    const prepared = await prepareAttachments(data.getAll('attachments'))
    setPreparing(false)
    if (prepared.error) {
      setClientError(prepared.error)
      return
    }
    data.delete('attachments')
    for (const file of prepared.files) data.append('attachments', file)
    funnel.current.withFiles = prepared.files.length > 0
    funnel.current.step = 'envio'
    startTransition(() => formAction(data))
  }

  if (state.status === 'success') {
    return (
      <section className={styles.successCard} aria-live="polite">
        <span className={styles.successMark} aria-hidden="true">✓</span>
        <span className={styles.eyebrow}>Aportación recibida</span>
        <h2>Gracias por ayudar a documentar Hilo Cofrade</h2>
        <p>La revisamos antes de publicar nada. Su referencia es <strong>{state.reference}</strong>.</p>
        <button type="button" onClick={() => window.location.reload()}>Enviar otra aportación</button>
      </section>
    )
  }

  const evidenceRequired = Boolean(category?.needsEvidence)
  const error = clientError || (state.status === 'error' ? state.message : '')

  return (
    <section className={styles.formCard} aria-labelledby="titulo-formulario">
      {turnstileSiteKey ? (
        <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="afterInteractive" />
      ) : null}
      <div className={styles.formHeading}>
        <span className={styles.eyebrow}>Aporta información</span>
        <h2 id="titulo-formulario">¿Qué quieres aportar?</h2>
        <p>Lo revisamos antes de publicarlo. Los campos con * son obligatorios.</p>
      </div>

      {!enabled ? (
        <div className={styles.pendingNotice} role="status">
          <strong>Vista previa segura</strong>
          <span>El formulario está diseñado, pero los envíos seguirán bloqueados hasta activar la protección antirobot y la política de privacidad actualizada.</span>
        </div>
      ) : null}

      <form onSubmit={submit} onFocusCapture={noteStep} className={styles.form} aria-busy={busy} id="aportacion">
        <input type="hidden" name="form_ticket" value={formTicket} />
        <input type="hidden" name="contribution_type" value={category?.type || ''} />
        <label className={styles.trap} aria-hidden="true">
          No rellenar este campo
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>

        <fieldset className={styles.typeFieldset}>
          <legend className={styles.srOnly}>Qué quieres aportar *</legend>
          <div className={styles.categoryGrid}>
            {CONTRIBUTION_CATEGORIES.map((item) => (
              <label key={item.key} className={categoryKey === item.key ? styles.categoryActive : ''}>
                <input
                  type="radio"
                  name="category"
                  value={item.key}
                  checked={categoryKey === item.key}
                  onChange={() => chooseCategory(item.key)}
                  disabled={busy}
                  required
                />
                <strong>{item.label}</strong>
                <small>{item.copy}</small>
              </label>
            ))}
          </div>
        </fieldset>

        {category ? (
          <>
            <div className={styles.fieldGrid} key={category.key}>
              <label>
                <span>¿Quién eres? <small className={styles.inlineHint}>(opcional)</small></span>
                <select name="contributor_profile" value={profile} onChange={(event) => setProfile(event.target.value)} disabled={busy}>
                  <option value="">Prefiero no decirlo</option>
                  {CONTRIBUTOR_PROFILES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              {category.entity ? (
                <EntitySearchField
                  prefix="entity"
                  kinds={category.entity.kinds}
                  label={category.entity.label}
                  required={category.entity.required}
                  allowNew={category.entity.allowNew}
                  initial={prefill?.entity || null}
                  disabled={busy}
                />
              ) : null}
              {category.band ? (
                <EntitySearchField prefix="band" kinds={['band']} label={category.band.label} hint={category.band.hint} disabled={busy} />
              ) : null}
              {category.fields.map((definition) => (
                <CategoryField key={definition.name} definition={definition} disabled={busy} today={today} />
              ))}
            </div>

            {category.key !== 'sugerencia' ? (
              <fieldset className={styles.photoFieldset}>
                <legend>{evidenceRequired ? 'Fuente o documentación *' : 'Fuente o documentación'}</legend>
                <p className={styles.fieldsetHelp}>
                  {evidenceRequired
                    ? 'Añade el enlace al anuncio o a la fuente, o adjunta el cartel, una foto o un PDF. Así podemos contrastarlo.'
                    : 'Si tienes un enlace o un documento que lo confirme, nos ayuda a revisarlo antes.'}
                </p>
                <div className={styles.fieldGrid}>
                  <label className={styles.fieldWide}>
                    <span>Enlaces</span>
                    <textarea name="sources" rows={2} disabled={busy} placeholder={'https://web-de-la-hermandad.es/…\nhttps://instagram.com/p/…'} />
                    <small>Uno por línea, hasta 8. Web oficial, redes de la entidad, prensa o archivo.</small>
                  </label>
                  <label className={styles.fieldWide}>
                    <span>Fotos o PDF</span>
                    <input name="attachments" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.pdf" multiple onChange={checkFiles} disabled={busy} />
                    <small>Hasta 3 archivos y 4 MB en total. Desde el móvil puedes elegir de la galería o hacer la foto.</small>
                    {fileMessage ? <em className={styles.fileMessage}>{fileMessage}</em> : null}
                  </label>
                  {hasPhotos ? (
                    <>
                      <label>
                        <span>Autor de las fotos *</span>
                        <input name="photo_credit" required maxLength={180} disabled={busy} placeholder="Nombre de quien las hizo" />
                      </label>
                      <label>
                        <span>Qué se ve</span>
                        <input name="photo_alt_text" maxLength={300} disabled={busy} placeholder="Ej. Paso de palio en la Campana" />
                      </label>
                    </>
                  ) : null}
                </div>
                {hasPhotos ? (
                  <label className={styles.checkRow}>
                    <input name="rights_confirmed" type="checkbox" required disabled={busy} />
                    <span>Soy el autor de las fotos o tengo permiso para cederlas a Hilo Cofrade, que podrá publicarlas citando la autoría.</span>
                  </label>
                ) : null}
                <p className={styles.quarantineNote}>Los archivos quedan en una cuarentena privada; solo el equipo editorial los ve durante la revisión.</p>
              </fieldset>
            ) : null}

            <fieldset className={styles.contactFieldset}>
              <legend>Contacto (opcional)</legend>
              <p>Solo para aclarar la aportación si hace falta. Nunca se publica.</p>
              <div className={styles.fieldGrid}>
                <label>
                  <span>Nombre o entidad</span>
                  <input name="contact_name" maxLength={120} autoComplete="name" disabled={busy} />
                </label>
                <label>
                  <span>Correo</span>
                  <input name="contact_email" type="email" maxLength={254} autoComplete="email" inputMode="email" disabled={busy} />
                </label>
              </div>
            </fieldset>

            <div className={styles.consentBox}>
              <label className={styles.checkRow}>
                <input name="privacy_consent" type="checkbox" required disabled={busy} />
                <span>
                  He leído la <Link href="/privacidad" target="_blank">Política de privacidad</Link> y acepto el tratamiento de la aportación y, si los facilito, mis datos de contacto para revisarla. *
                </span>
              </label>
              <p>Conservamos la aportación como máximo 12 meses, menos si se resuelve antes. Puedes pedir que borremos tus datos.</p>
            </div>

            {enabled && turnstileSiteKey ? (
              <div
                className={`cf-turnstile ${styles.turnstile}`}
                data-sitekey={turnstileSiteKey}
                data-action="public_contribution"
                data-theme="light"
                data-language="es"
              />
            ) : null}

            {error ? <div className={styles.errorNotice} role="alert">{error}</div> : null}

            <div className={styles.submitRow}>
              <small>Nada se publica sin revisión editorial.</small>
              <button type="submit" disabled={!enabled || busy}>
                {preparing ? 'Preparando archivos…' : pending ? 'Verificando y enviando…' : enabled ? 'Enviar para revisión' : 'Envíos todavía bloqueados'}
              </button>
            </div>
          </>
        ) : (
          <p className={styles.chooseHint}>Elige una opción para ver solo los campos que necesitas.</p>
        )}
      </form>
    </section>
  )
}

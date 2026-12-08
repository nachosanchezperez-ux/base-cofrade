'use client'

import { useMemo, useState } from 'react'
import { saveTempleHoursAction } from '@/app/panel/(protected)/datos/lugares/horario-actions'
import {
  DAY_KEYS,
  DAY_LABELS,
  DAY_SHORT,
  EXCEPTION_KINDS,
  EXCEPTION_LABELS,
  HOUR_KINDS,
  HOUR_KIND_LABELS,
  displaySeasons,
  formatSlot,
  kindsWithSlots,
  normalizeOpeningHours,
  weeklyRows,
} from '@/lib/temple-hours'
import panel from '@/app/panel/panel.module.css'
import styles from './TempleHoursEditor.module.css'

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const NEEDS_END = new Set(['visit', 'museum', 'office'])

let counter = 0
const key = () => `k${Date.now().toString(36)}${(counter += 1)}`

function toEditable(hours) {
  return {
    validFrom: hours?.validFrom || '',
    validTo: hours?.validTo || '',
    seasons: (hours?.seasons || []).map((season) => ({ key: key(), id: season.id, label: season.label, from: season.from, to: season.to })),
    slots: (hours?.slots || []).map((slot) => ({ key: key(), kind: slot.kind, days: [...(slot.days || [])], start: slot.start || '', end: slot.end || '', season: slot.season || '', note: slot.note || '' })),
    exceptions: (hours?.exceptions || []).map((item) => ({
      key: key(),
      kind: item.kind,
      from: item.from,
      to: item.to || item.from,
      label: item.label || '',
      appliesTo: item.appliesTo || ['visit', 'museum'],
      note: item.note || '',
      slots: (item.slots || []).map((slot) => ({ key: key(), kind: slot.kind, start: slot.start || '', end: slot.end || '', note: slot.note || '' })),
    })),
    source: { label: hours?.source?.label || '', url: hours?.source?.url || '' },
    notes: hours?.notes || '',
  }
}

function toPayload(state) {
  return {
    validFrom: state.validFrom || undefined,
    validTo: state.validTo || undefined,
    seasons: state.seasons.map(({ id, label, from, to }) => ({ id, label, from, to })),
    slots: state.slots.map(({ kind, days, start, end, season, note }) => ({ kind, days, start, end: end || undefined, season: season || undefined, note })),
    exceptions: state.exceptions.map(({ kind, from, to, label, appliesTo, note, slots }) => ({
      kind, from, to: to || from, label, note,
      appliesTo: kind === 'closed' ? appliesTo : undefined,
      slots: kind === 'closed' ? [] : slots.map(({ kind: slotKind, start, end, note: slotNote }) => ({ kind: slotKind, start, end: end || undefined, note: slotNote })),
    })),
    source: state.source.label || state.source.url ? state.source : undefined,
    notes: state.notes,
  }
}

function MonthDayInput({ value, onChange, label }) {
  const [month, day] = value ? value.split('-') : ['', '']
  const update = (nextMonth, nextDay) => {
    if (!nextMonth || !nextDay) return onChange(nextMonth || nextDay ? `${nextMonth || '01'}-${nextDay || '01'}` : '')
    onChange(`${nextMonth}-${String(nextDay).padStart(2, '0')}`)
  }
  return (
    <span className={styles.monthDay} role="group" aria-label={label}>
      <input inputMode="numeric" pattern="[0-9]*" maxLength={2} placeholder="Día" value={day ? String(Number(day)) : ''}
        onChange={(event) => update(month, event.target.value.replace(/\D/g, '').slice(0, 2))} aria-label={`${label}: día`} />
      <select value={month} onChange={(event) => update(event.target.value, day)} aria-label={`${label}: mes`}>
        <option value="">Mes</option>
        {MONTHS.map((name, index) => <option key={name} value={String(index + 1).padStart(2, '0')}>{name}</option>)}
      </select>
    </span>
  )
}

function DayChips({ value, onChange, allowHoliday = true }) {
  const toggle = (day) => onChange(value.includes(day) ? value.filter((item) => item !== day) : DAY_KEYS.filter((item) => item === day || value.includes(item)))
  return (
    <div className={styles.dayChips} role="group" aria-label="Días">
      {DAY_KEYS.filter((day) => allowHoliday || day !== 'hol').map((day) => (
        <button type="button" key={day} aria-pressed={value.includes(day)} title={DAY_LABELS[day]} onClick={() => toggle(day)}>
          {DAY_SHORT[day]}
        </button>
      ))}
      <span className={styles.quickDays}>
        <button type="button" onClick={() => onChange(['mon', 'tue', 'wed', 'thu', 'fri'])}>L–V</button>
        <button type="button" onClick={() => onChange(['mon', 'tue', 'wed', 'thu', 'fri', 'sat'])}>L–S</button>
        <button type="button" onClick={() => onChange(['sun', 'hol'])}>D y F</button>
      </span>
    </div>
  )
}

function Preview({ hours }) {
  if (!hours?.slots?.length) return <p className={styles.previewEmpty}>Sin franjas: la ficha mostrará el texto publicado.</p>
  const seasons = displaySeasons(hours, new Date().toISOString().slice(0, 10))
  return (
    <div className={styles.preview}>
      {seasons.map((season) => (
        <div key={season.id || 'general'}>
          {season.id || seasons.length > 1 ? <strong className={styles.previewSeason}>{season.label}</strong> : null}
          {kindsWithSlots(hours).map((kind) => {
            const rows = weeklyRows(hours, kind, season.id)
            if (!rows.length) return null
            return (
              <div key={kind} className={styles.previewKind}>
                <b>{HOUR_KIND_LABELS[kind]}</b>
                {rows.map((row) => (
                  <p key={row.days.join('-')}><span>{row.label}</span> {row.closed ? 'Cerrado' : row.slots.map(formatSlot).join(' · ')}</p>
                ))}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

export default function TempleHoursEditor({ placeId, initialHours, initialText, initialVerifiedAt, schemaReady, canEdit, holidayYears }) {
  const [state, setState] = useState(() => toEditable(initialHours))
  const [text, setText] = useState(initialText)
  const [verifiedAt, setVerifiedAt] = useState(initialVerifiedAt)
  const [activeKind, setActiveKind] = useState('visit')
  const [submitting, setSubmitting] = useState(false)

  const payload = useMemo(() => toPayload(state), [state])
  const { value: normalized, errors } = useMemo(() => normalizeOpeningHours(payload), [payload])
  const missingDate = Boolean(normalized?.slots?.length) && !verifiedAt
  const allErrors = schemaReady ? [...errors, ...(missingDate ? ['Indica la fecha en que comprobaste el horario.'] : [])] : []
  const disabled = !canEdit

  const patch = (changes) => setState((current) => ({ ...current, ...changes }))
  const updateItem = (list, itemKey, changes) => patch({ [list]: state[list].map((item) => (item.key === itemKey ? { ...item, ...changes } : item)) })
  const removeItem = (list, itemKey) => patch({ [list]: state[list].filter((item) => item.key !== itemKey) })

  const addSlot = (kind) => {
    const last = [...state.slots].reverse().find((slot) => slot.kind === kind)
    patch({ slots: [...state.slots, { key: key(), kind, days: last ? [...last.days] : [], start: '', end: '', season: last?.season || '', note: '' }] })
  }
  const duplicateSlot = (slot) => {
    const index = state.slots.findIndex((item) => item.key === slot.key)
    const copy = { ...slot, key: key(), days: [...slot.days], start: '', end: '' }
    patch({ slots: [...state.slots.slice(0, index + 1), copy, ...state.slots.slice(index + 1)] })
  }
  const addSeason = () => {
    const id = `temporada-${state.seasons.length + 1}-${Date.now().toString(36).slice(-3)}`
    patch({ seasons: [...state.seasons, { key: key(), id, label: '', from: '', to: '' }] })
  }
  const removeSeason = (season) => patch({
    seasons: state.seasons.filter((item) => item.key !== season.key),
    slots: state.slots.map((slot) => (slot.season === season.id ? { ...slot, season: '' } : slot)),
  })
  const addException = () => {
    const today = new Date().toISOString().slice(0, 10)
    patch({ exceptions: [...state.exceptions, { key: key(), kind: 'closed', from: today, to: today, label: '', appliesTo: ['visit', 'museum'], note: '', slots: [] }] })
  }
  const kindSlots = state.slots.filter((slot) => slot.kind === activeKind)

  return (
    <form
      action={saveTempleHoursAction}
      className={`${panel.editorForm} ${styles.editor}`}
      onSubmit={(event) => {
        if (allErrors.length || disabled) { event.preventDefault(); return }
        setSubmitting(true)
      }}
    >
      <input type="hidden" name="place_id" value={placeId} />
      <input type="hidden" name="structured_enabled" value={schemaReady ? '1' : '0'} />
      <input type="hidden" name="opening_hours_json" value={schemaReady ? JSON.stringify(payload) : ''} />

      <fieldset className={styles.card} disabled={disabled}>
        <legend>Comprobación y fuente</legend>
        <div className={styles.row2}>
          <label>
            <span>Comprobado el</span>
            <span className={styles.inline}>
              <input type="date" name="opening_hours_verified_at" value={verifiedAt} onChange={(event) => setVerifiedAt(event.target.value)} />
              <button type="button" className={panel.smallButton} onClick={() => setVerifiedAt(new Date().toISOString().slice(0, 10))}>Hoy</button>
            </span>
            <small>Se muestra en la ficha. Pasados 6 meses no se calcula «Abierto ahora».</small>
          </label>
          {schemaReady ? (
            <>
              <label>
                <span>Fuente</span>
                <input value={state.source.label} onChange={(event) => patch({ source: { ...state.source, label: event.target.value } })} placeholder="Web oficial de la Hermandad, cartel del curso…" />
              </label>
              <label>
                <span>Enlace de la fuente (opcional)</span>
                <input type="url" inputMode="url" value={state.source.url} onChange={(event) => patch({ source: { ...state.source, url: event.target.value } })} placeholder="https://" />
              </label>
            </>
          ) : null}
        </div>
      </fieldset>

      {schemaReady ? (
        <>
          <fieldset className={styles.card} disabled={disabled}>
            <legend>Temporadas <small>(opcional)</small></legend>
            <p className={styles.help}>Solo si el horario cambia en verano, en agosto, etc. Una franja sin temporada vale todo el año.</p>
            {state.seasons.map((season) => (
              <div className={styles.seasonRow} key={season.key}>
                <label><span>Nombre</span><input value={season.label} onChange={(event) => updateItem('seasons', season.key, { label: event.target.value })} placeholder="Invierno" /></label>
                <label><span>Desde</span><MonthDayInput label="Desde" value={season.from} onChange={(from) => updateItem('seasons', season.key, { from })} /></label>
                <label><span>Hasta</span><MonthDayInput label="Hasta" value={season.to} onChange={(to) => updateItem('seasons', season.key, { to })} /></label>
                <button type="button" className={styles.remove} onClick={() => removeSeason(season)} aria-label={`Quitar temporada ${season.label}`}>Quitar</button>
              </div>
            ))}
            <button type="button" className={panel.smallButton} onClick={addSeason}>+ Temporada</button>
          </fieldset>

          <fieldset className={styles.card} disabled={disabled}>
            <legend>Franjas semanales</legend>
            <div className={styles.kindTabs} role="tablist" aria-label="Tipo de horario">
              {HOUR_KINDS.map((kind) => {
                const count = state.slots.filter((slot) => slot.kind === kind).length
                return (
                  <button type="button" role="tab" key={kind} aria-selected={activeKind === kind} onClick={() => setActiveKind(kind)}>
                    {HOUR_KIND_LABELS[kind]}{count ? <b>{count}</b> : null}
                  </button>
                )
              })}
            </div>
            <p className={styles.help}>
              {NEEDS_END.has(activeKind) ? 'Apertura y cierre de cada franja. Varias franjas el mismo día = mañana y tarde.' : 'Una franja por hora de inicio. La hora de fin es opcional.'}
              {' '}«F» = festivos (si no se marca, en festivos no se afirma nada).
            </p>
            {kindSlots.map((slot) => (
              <div className={styles.slot} key={slot.key}>
                <DayChips value={slot.days} onChange={(days) => updateItem('slots', slot.key, { days })} />
                <div className={styles.times}>
                  <label><span>{NEEDS_END.has(slot.kind) ? 'Abre' : 'Hora'}</span><input type="time" value={slot.start} onChange={(event) => updateItem('slots', slot.key, { start: event.target.value })} /></label>
                  <label><span>{NEEDS_END.has(slot.kind) ? 'Cierra' : 'Termina (opcional)'}</span><input type="time" value={slot.end} onChange={(event) => updateItem('slots', slot.key, { end: event.target.value })} /></label>
                  {state.seasons.length ? (
                    <label>
                      <span>Temporada</span>
                      <select value={slot.season} onChange={(event) => updateItem('slots', slot.key, { season: event.target.value })}>
                        <option value="">Todo el año</option>
                        {state.seasons.map((season) => <option key={season.key} value={season.id}>{season.label || 'Sin nombre'}</option>)}
                      </select>
                    </label>
                  ) : null}
                </div>
                <label className={styles.note}><span>Nota (opcional)</span><input value={slot.note} onChange={(event) => updateItem('slots', slot.key, { note: event.target.value })} placeholder={slot.kind === 'cult' ? 'Exposición del Santísimo' : ''} /></label>
                <div className={styles.slotActions}>
                  <button type="button" className={panel.smallButton} onClick={() => duplicateSlot(slot)}>Duplicar</button>
                  <button type="button" className={styles.remove} onClick={() => removeItem('slots', slot.key)}>Eliminar</button>
                </div>
              </div>
            ))}
            <button type="button" className={panel.secondaryButton} onClick={() => addSlot(activeKind)}>+ Franja de {HOUR_KIND_LABELS[activeKind].toLowerCase()}</button>
          </fieldset>

          <fieldset className={styles.card} disabled={disabled}>
            <legend>Excepciones y cultos extraordinarios</legend>
            <p className={styles.help}>Días concretos: cierre por obras o Navidad, horario especial, besamanos, quinario… Tienen prioridad sobre el horario semanal.</p>
            {state.exceptions.map((item) => (
              <div className={styles.slot} key={item.key}>
                <div className={styles.times}>
                  <label>
                    <span>Tipo</span>
                    <select value={item.kind} onChange={(event) => updateItem('exceptions', item.key, { kind: event.target.value })}>
                      {EXCEPTION_KINDS.map((kind) => <option key={kind} value={kind}>{EXCEPTION_LABELS[kind]}</option>)}
                    </select>
                  </label>
                  <label><span>Desde</span><input type="date" value={item.from} onChange={(event) => updateItem('exceptions', item.key, { from: event.target.value, to: item.to < event.target.value ? event.target.value : item.to })} /></label>
                  <label><span>Hasta</span><input type="date" value={item.to} min={item.from} onChange={(event) => updateItem('exceptions', item.key, { to: event.target.value })} /></label>
                </div>
                <label className={styles.note}><span>Motivo</span><input value={item.label} onChange={(event) => updateItem('exceptions', item.key, { label: event.target.value })} placeholder="Besamanos, Nochebuena, obras…" /></label>
                {item.kind === 'closed' ? (
                  <div className={styles.checks} role="group" aria-label="Qué queda cerrado">
                    {HOUR_KINDS.map((kind) => (
                      <label key={kind}>
                        <input type="checkbox" checked={item.appliesTo.includes(kind)} onChange={(event) => updateItem('exceptions', item.key, { appliesTo: event.target.checked ? [...item.appliesTo, kind] : item.appliesTo.filter((value) => value !== kind) })} />
                        {HOUR_KIND_LABELS[kind]}
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className={styles.exceptionSlots}>
                    {item.slots.map((slot) => (
                      <div className={styles.times} key={slot.key}>
                        <label>
                          <span>Para</span>
                          <select value={slot.kind} onChange={(event) => updateItem('exceptions', item.key, { slots: item.slots.map((value) => (value.key === slot.key ? { ...value, kind: event.target.value } : value)) })}>
                            {HOUR_KINDS.map((kind) => <option key={kind} value={kind}>{HOUR_KIND_LABELS[kind]}</option>)}
                          </select>
                        </label>
                        <label><span>Desde</span><input type="time" value={slot.start} onChange={(event) => updateItem('exceptions', item.key, { slots: item.slots.map((value) => (value.key === slot.key ? { ...value, start: event.target.value } : value)) })} /></label>
                        <label><span>Hasta</span><input type="time" value={slot.end} onChange={(event) => updateItem('exceptions', item.key, { slots: item.slots.map((value) => (value.key === slot.key ? { ...value, end: event.target.value } : value)) })} /></label>
                        <button type="button" className={styles.remove} onClick={() => updateItem('exceptions', item.key, { slots: item.slots.filter((value) => value.key !== slot.key) })}>Quitar</button>
                      </div>
                    ))}
                    <button type="button" className={panel.smallButton} onClick={() => updateItem('exceptions', item.key, { slots: [...item.slots, { key: key(), kind: item.kind === 'cult' ? 'cult' : 'visit', start: '', end: '', note: '' }] })}>+ Franja</button>
                  </div>
                )}
                <div className={styles.slotActions}>
                  <button type="button" className={styles.remove} onClick={() => removeItem('exceptions', item.key)}>Eliminar excepción</button>
                </div>
              </div>
            ))}
            <button type="button" className={panel.secondaryButton} onClick={addException}>+ Excepción</button>
          </fieldset>

          <fieldset className={styles.card} disabled={disabled}>
            <legend>Vigencia y notas</legend>
            <div className={styles.row2}>
              <label><span>Vigente desde (opcional)</span><input type="date" value={state.validFrom} onChange={(event) => patch({ validFrom: event.target.value })} /></label>
              <label><span>Vigente hasta (opcional)</span><input type="date" value={state.validTo} onChange={(event) => patch({ validTo: event.target.value })} /></label>
            </div>
            <label><span>Notas públicas</span><textarea rows={3} value={state.notes} onChange={(event) => patch({ notes: event.target.value })} placeholder="Cultos mensuales, cita previa, confesiones…" /></label>
            <p className={styles.help}>
              Festivos cargados{holidayYears?.municipality ? ` para ${holidayYears.municipality}` : ''}:{' '}
              {holidayYears ? `autonómicos ${holidayYears.regional.join(', ') || 'ninguno'} · locales ${holidayYears.local.join(', ') || 'ninguno'}` : 'calendario pendiente'}.
              Sin el calendario del año no se calcula «Abierto ahora».
            </p>
          </fieldset>
        </>
      ) : null}

      <details className={styles.card} open={!normalized?.slots?.length}>
        <summary>Texto publicado <small>(se conserva tal cual)</small></summary>
        <label>
          <span className={styles.srOnly}>Texto publicado del horario</span>
          <textarea name="opening_hours_text" rows={8} value={text} onChange={(event) => setText(event.target.value)} disabled={disabled} />
        </label>
        <p className={styles.help}>Es el horario tal como lo publica el templo. Se muestra en la ficha si no hay franjas y sirve de referencia para comprobarlas.</p>
      </details>

      {schemaReady ? (
        <section className={styles.card} aria-label="Vista previa">
          <h2 className={styles.previewTitle}>Así se verá el horario semanal</h2>
          <Preview hours={normalized} />
        </section>
      ) : null}

      <div className={styles.saveBar}>
        {allErrors.length ? (
          <ul className={styles.errors} role="alert">
            {allErrors.slice(0, 4).map((error) => <li key={error}>{error}</li>)}
            {allErrors.length > 4 ? <li>…y {allErrors.length - 4} más.</li> : null}
          </ul>
        ) : (
          <small>{normalized?.slots?.length ? `${normalized.slots.length} franjas · ${normalized.exceptions.length} excepciones` : 'Solo texto publicado'}</small>
        )}
        {canEdit ? (
          <button className={panel.primaryButton} type="submit" disabled={Boolean(allErrors.length) || submitting}>
            {submitting ? 'Guardando…' : 'Guardar horario'}
          </button>
        ) : null}
      </div>
    </form>
  )
}

'use client'

import { useEffect, useId, useRef, useState } from 'react'
import styles from './page.module.css'

// Elegir la ficha a la que se refiere la aportación (Hermandad, banda, paso o
// imagen) con el buscador de Hilo Cofrade, o escribir su nombre si todavía no
// existe. Envía {prefix}_id/_kind/_name (ficha elegida) o {prefix}_text.
export default function EntitySearchField({
  prefix = 'entity',
  kinds,
  label,
  hint = '',
  required = false,
  allowNew = true,
  initial = null,
  disabled = false,
}) {
  const listId = useId()
  const usable = initial && kinds.includes(initial.kind) ? initial : null
  const [selected, setSelected] = useState(usable)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [status, setStatus] = useState('idle')
  const [manual, setManual] = useState(false)
  const [manualText, setManualText] = useState('')
  const controller = useRef(null)
  const kindKey = kinds.join(',')

  useEffect(() => {
    const term = query.trim()
    if (selected || manual || term.length < 2) {
      setResults([])
      setStatus('idle')
      return undefined
    }
    const timer = setTimeout(async () => {
      controller.current?.abort()
      controller.current = new AbortController()
      setStatus('loading')
      try {
        const response = await fetch(`/api/colabora/fichas?q=${encodeURIComponent(term)}&tipos=${encodeURIComponent(kindKey)}`, {
          signal: controller.current.signal,
        })
        const data = await response.json()
        setResults(Array.isArray(data.items) ? data.items : [])
        setStatus(data.unavailable ? 'error' : 'ready')
      } catch (error) {
        if (error?.name !== 'AbortError') setStatus('error')
      }
    }, 220)
    return () => clearTimeout(timer)
  }, [query, selected, manual, kindKey])

  function choose(item) {
    setSelected(item)
    setResults([])
    setQuery('')
  }

  function startManual() {
    setManual(true)
    setManualText(query.trim())
    setResults([])
  }

  const fieldLabel = (
    <span>{label}{required ? ' *' : ''}{hint ? <small className={styles.inlineHint}> ({hint})</small> : null}</span>
  )

  if (selected) {
    return (
      <div className={`${styles.fieldWide} ${styles.entityField}`}>
        {fieldLabel}
        <div className={styles.entityChosen}>
          <div>
            <small>{selected.label}</small>
            <strong>{selected.name}</strong>
            {selected.context ? <em>{selected.context}</em> : null}
          </div>
          <button type="button" onClick={() => setSelected(null)} disabled={disabled}>Cambiar</button>
        </div>
        <input type="hidden" name={`${prefix}_id`} value={selected.id} />
        <input type="hidden" name={`${prefix}_kind`} value={selected.kind} />
        <input type="hidden" name={`${prefix}_name`} value={selected.name} />
      </div>
    )
  }

  if (manual) {
    return (
      <label className={`${styles.fieldWide} ${styles.entityField}`}>
        {fieldLabel}
        <input
          name={`${prefix}_text`}
          value={manualText}
          onChange={(event) => setManualText(event.target.value)}
          required={required}
          minLength={3}
          maxLength={160}
          disabled={disabled}
          placeholder="Nombre completo, como lo escribe la propia entidad"
          autoComplete="off"
        />
        <small>
          Aún no está en Hilo Cofrade: la daremos de alta al revisar.{' '}
          <button type="button" className={styles.linkButton} onClick={() => setManual(false)}>Volver al buscador</button>
        </small>
      </label>
    )
  }

  const open = query.trim().length >= 2
  return (
    <div className={`${styles.fieldWide} ${styles.entityField}`}>
      <label htmlFor={`${listId}-input`}>{fieldLabel}</label>
      <input
        id={`${listId}-input`}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Escribe al menos dos letras…"
        autoComplete="off"
        enterKeyHint="search"
        disabled={disabled}
        aria-controls={listId}
        aria-expanded={open && results.length > 0}
        role="combobox"
        aria-autocomplete="list"
      />
      {/* Sin elegir nada, el envío no lleva ficha: el servidor lo exige si es obligatorio. */}
      {open ? (
        <ul id={listId} className={styles.entityResults} role="listbox" aria-label={`Resultados para ${label}`}>
          {results.map((item) => (
            <li key={item.id} role="option" aria-selected="false">
              <button type="button" onClick={() => choose(item)}>
                <small>{item.label}</small>
                <strong>{item.name}</strong>
                {item.context ? <em>{item.context}</em> : null}
              </button>
            </li>
          ))}
          {status === 'loading' && !results.length ? <li className={styles.entityStatus}>Buscando…</li> : null}
          {status === 'ready' && !results.length ? <li className={styles.entityStatus}>No aparece en Hilo Cofrade.</li> : null}
          {status === 'error' ? <li className={styles.entityStatus}>El buscador no responde ahora.</li> : null}
          {allowNew ? (
            <li>
              <button type="button" className={styles.entityNew} onClick={startManual}>
                <strong>No está: escribir «{query.trim().slice(0, 60)}»</strong>
              </button>
            </li>
          ) : null}
        </ul>
      ) : (
        <small>Busca por nombre popular, oficial o localidad.{allowNew ? ' Si no aparece, podrás escribirla.' : ''}</small>
      )}
    </div>
  )
}

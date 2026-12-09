import TempleVisitToday from '@/components/TempleVisitToday'
import {
  HOUR_KIND_LABELS,
  displaySeasons,
  formatExceptionDates,
  formatIsoDate,
  formatMonthDay,
  formatSlot,
  holidayInfo,
  kindsWithSlots,
  madridParts,
  todayReliability,
  upcomingExceptions,
  verificationState,
  weeklyRows,
  EXCEPTION_LABELS,
} from '@/lib/temple-hours'
import scheduleStyles from './BrotherhoodOverviewSchedule.module.css'
import styles from './TempleVisit.module.css'

// ── Texto publicado (templos sin horario estructurado) ────────────────────────
function scheduleKind(value = '') {
  const line = String(value).toLocaleLowerCase('es')
  if (/misa|eucarist/.test(line)) return 'mass'
  if (/despacho|secretar|mayordom|oficina/.test(line)) return 'office'
  if (/exposici|adoraci|rosario|culto/.test(line)) return 'devotion'
  if (/apertura|visita/.test(line)) return 'opening'
  return 'note'
}

function scheduleEntries(value = '') {
  return String(value)
    .split(/\.\s+(?=[A-ZÁÉÍÓÚÑ])/)
    .map((entry) => entry.trim().replace(/\.$/, ''))
    .filter(Boolean)
    .map((entry, index) => {
      const labelledEntry = entry.match(/^([^:]{1,52}):\s+(.+)$/)
      return {
        id: `${index}-${entry}`,
        days: labelledEntry ? labelledEntry[1].trim() : '',
        detail: labelledEntry ? labelledEntry[2].trim() : entry,
      }
    })
}

function scheduleLineParts(line = '') {
  const parts = String(line).split(/\s+·\s+/).map((part) => part.trim()).filter(Boolean)
  if (parts.length < 2) return { label: '', value: line }

  const hasSeasonAfterMass = /^(misa|misas|eucarist)/i.test(parts[0]) && /^(invierno|verano|estival|curso)/i.test(parts[1])
  const labelLength = hasSeasonAfterMass ? 2 : 1
  const label = parts.slice(0, labelLength).join(' · ')
  let value = parts.slice(labelLength).join(' · ')
  const repeatedSeparator = value.indexOf(':')

  if (repeatedSeparator > 0) {
    const repeatedLabel = value.slice(0, repeatedSeparator).trim()
    const labelRoot = label.split(/\s+·\s+/)[0]
    const matchesFullLabel = repeatedLabel.localeCompare(label, 'es', { sensitivity: 'base' }) === 0
    const matchesLabelRoot = repeatedLabel.localeCompare(labelRoot, 'es', { sensitivity: 'base' }) === 0
    if (matchesFullLabel || matchesLabelRoot) value = value.slice(repeatedSeparator + 1).trim()
  }

  return { label, value }
}

function scheduleLines(value = '') {
  return String(value)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const parsed = scheduleLineParts(line)
      return { id: `${index}-${line}`, kind: scheduleKind(line), label: parsed.label, value: parsed.value, entries: scheduleEntries(parsed.value) }
    })
}

function highlightedSchedule(value = '') {
  return String(value)
    .split(/(\b\d{1,2}:\d{2}(?:[–-]\d{1,2}:\d{2})?\b|\bcerrad[oa]s?\b)/gi)
    .filter(Boolean)
    .map((part, index) => {
      if (/^\d{1,2}:\d{2}(?:[–-]\d{1,2}:\d{2})?$/.test(part)) {
        return <strong className={scheduleStyles.time} key={`${index}-${part}`}>{part}</strong>
      }
      if (/^cerrad[oa]s?$/i.test(part)) {
        return <strong className={scheduleStyles.closed} key={`${index}-${part}`}>{part}</strong>
      }
      return part
    })
}

function fallbackScheduleLabel(kind) {
  if (kind === 'mass') return 'Misas'
  if (kind === 'office') return 'Despacho'
  if (kind === 'devotion') return 'Cultos'
  if (kind === 'opening') return 'Apertura'
  return 'Horario'
}

function PublishedText({ text }) {
  return (
    <div className={scheduleStyles.list}>
      {scheduleLines(text).map((item) => (
        <div className={`${scheduleStyles.row} ${item.kind === 'note' ? scheduleStyles.noteRow : ''}`} key={item.id}>
          <b className={`${scheduleStyles.label} ${item.label ? '' : scheduleStyles.labelMuted}`}>
            {item.label || fallbackScheduleLabel(item.kind)}
          </b>
          <div className={scheduleStyles.entries}>
            {item.entries.map((entry) => (
              <div className={`${scheduleStyles.entry} ${entry.days ? '' : scheduleStyles.entryNoDays}`} key={entry.id}>
                {entry.days ? <span className={scheduleStyles.days}>{entry.days}</span> : null}
                <span className={scheduleStyles.detail}>{highlightedSchedule(entry.detail)}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Horario estructurado ─────────────────────────────────────────────────────
function joinTimes(slots, kind) {
  return slots.map((slot) => formatSlot(slot)).join(kind === 'mass' || kind === 'cult' ? ' · ' : ' y ')
}

function WeeklySchedule({ hours, isoDate }) {
  const seasons = displaySeasons(hours, isoDate)
  const kinds = kindsWithSlots(hours)
  const multiple = seasons.length > 1

  return (
    <div className={styles.weekBody}>
      {seasons.map((season) => (
        <section className={styles.season} key={season.id || 'general'} aria-label={season.label || 'Horario semanal'}>
          {multiple || season.id ? (
            <header className={styles.seasonHeader}>
              <strong>{season.label || 'Todo el año'}</strong>
              {season.from ? <span>{formatMonthDay(season.from)} – {formatMonthDay(season.to)}</span> : null}
              {season.id && season.active ? <em>Vigente</em> : null}
            </header>
          ) : null}
          {kinds.map((kind) => {
            const rows = weeklyRows(hours, kind, season.id)
            if (!rows.length) return null
            return (
              <div className={styles.kindBlock} key={kind}>
                <h4>{HOUR_KIND_LABELS[kind]}</h4>
                <dl>
                  {rows.map((row) => (
                    <div className={styles.weekRow} key={row.days.join('-')}>
                      <dt>{row.label}</dt>
                      <dd>
                        {row.closed ? <span className={styles.closedText}>Cerrado</span> : (
                          <>
                            <span className={styles.times}>{joinTimes(row.slots, kind)}</span>
                            {[...new Set(row.slots.map((slot) => slot.note).filter(Boolean))].map((note) => (
                              <small key={note}>{note}</small>
                            ))}
                          </>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )
          })}
        </section>
      ))}
    </div>
  )
}

function exceptionSlotsText(slots = []) {
  // «Misas 09:30 · 11:00 · Visita 10:00–12:00»: el tipo se dice una vez.
  const groups = []
  for (const slot of slots) {
    const group = groups.find((item) => item.kind === slot.kind)
    if (group) group.slots.push(slot)
    else groups.push({ kind: slot.kind, slots: [slot] })
  }
  return groups.map((group) => `${HOUR_KIND_LABELS[group.kind]} ${group.slots.map(formatSlot).join(' · ')}`).join(' · ')
}

function UpcomingExceptions({ hours, isoDate, skipToday = false }) {
  // Si «Hoy» ya muestra la excepción del día, aquí solo van las siguientes.
  const items = upcomingExceptions(hours, isoDate).filter((item) => !(skipToday && item.to === isoDate))
  if (!items.length) return null
  return (
    <div className={styles.exceptions}>
      <h4>Días con horario distinto</h4>
      <ul>
        {items.map((item) => (
          <li key={`${item.from}-${item.label}`} className={item.kind === 'closed' ? styles.exceptionClosed : ''}>
            <span className={styles.exceptionDate}>{formatExceptionDates(item)}</span>
            <span>
              <b>{item.label}</b>
              {' · '}
              {item.kind === 'closed'
                ? `${EXCEPTION_LABELS.closed}${item.appliesTo?.length ? ` (${item.appliesTo.map((kind) => HOUR_KIND_LABELS[kind].toLowerCase()).join(', ')})` : ''}`
                : exceptionSlotsText(item.slots)}
              {item.note ? <small>{item.note}</small> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  )
}

/**
 * Bloque «Visita el templo» de la ficha de Hermandad (HC-TEMPLOS-01).
 * El horario vive en el templo (`places`) y se comparte entre todas sus Hermandades.
 */
export default function TempleVisit({ seat }) {
  const hours = seat?.horario || null
  const text = seat?.horarioApertura || ''
  if (!hours?.slots?.length && !hours?.exceptions?.length && !text) return null

  const renderedAt = new Date().toISOString()
  const { isoDate } = madridParts(new Date(renderedAt))
  const verification = verificationState(seat.horarioVerificadoEn, isoDate)
  const structured = Boolean(hours?.slots?.length)
  const holiday = holidayInfo(seat.festivos, isoDate)
  const reliable = structured && todayReliability(hours, { verifiedAt: seat.horarioVerificadoEn, isoDate, holiday }).reliable
  const source = hours?.source || null

  return (
    <section className={styles.visit} id="visita-el-templo" aria-labelledby="visita-el-templo-titulo">
      <header className={styles.hero}>
        <span className={styles.clock} aria-hidden="true"><ClockIcon /></span>
        <div className={styles.heroCopy}>
          <small>Sede · Horario del templo</small>
          <h3 id="visita-el-templo-titulo">Visita el templo</h3>
        </div>
      </header>

      {structured ? (
        <>
          <TempleVisitToday
            hours={hours}
            holidays={seat.festivos || null}
            verifiedAt={seat.horarioVerificadoEn || ''}
            renderedAt={renderedAt}
          />
          <details className={styles.week} open={!reliable}>
            <summary>
              <span>Horario semanal</span>
              <b aria-hidden="true" />
            </summary>
            <WeeklySchedule hours={hours} isoDate={isoDate} />
          </details>
          <UpcomingExceptions hours={hours} isoDate={isoDate} skipToday={reliable} />
          {hours.notes ? <p className={styles.notes}>{hours.notes}</p> : null}
        </>
      ) : (
        <>
          {text ? <PublishedText text={text} /> : null}
          {hours ? <UpcomingExceptions hours={hours} isoDate={isoDate} /> : null}
        </>
      )}

      <footer className={styles.footer}>
        <p>
          {verification.valid ? (
            <span className={verification.stale ? styles.stale : ''}>
              {verification.stale ? 'Comprobado hace más de seis meses · ' : 'Comprobado el '}
              <time dateTime={verification.date}>{formatIsoDate(verification.date)}</time>
            </span>
          ) : <span className={styles.stale}>Sin fecha de comprobación</span>}
          {source ? (
            <>
              {' · Fuente: '}
              {source.url ? <a href={source.url} target="_blank" rel="noreferrer">{source.label} <span aria-hidden="true">↗</span></a> : source.label}
            </>
          ) : null}
        </p>
        <p>
          {structured
            ? 'Los cultos extraordinarios pueden cambiar el horario. Si vas expresamente, confírmalo antes.'
            : 'Horario tal como lo publica el templo. En festivos y cultos extraordinarios puede variar.'}
        </p>
      </footer>
    </section>
  )
}

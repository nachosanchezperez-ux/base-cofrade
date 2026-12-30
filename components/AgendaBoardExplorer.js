'use client'

import { useCallback, useMemo, useState } from 'react'
import { AgendaDayBoardSection, AgendaKindTabs } from '@/components/AgendaDayBoard'
import { AgendaActDialog, AgendaActSheet, sameKindOthers } from '@/components/AgendaActSheet'
import { trackAgendaEventOpen } from '@/components/AgendaActDetailParts'
import useFollowedBrotherhoods from '@/components/useFollowedBrotherhoods'
import { agendaItemBrotherhoodSlugs } from '@/lib/followed-brotherhoods'
import { withAgendaTemporalDay } from '@/lib/agenda-temporal-display'
import { buildAgendaDayBoard } from '@/lib/agenda-day-board'
import styles from './AgendaDayBoard.module.css'

// Tablero del día fuera de la portada de la Agenda (HC-AGENDA-DIA-06): las
// páginas por fecha y temporada, las guías locales y los especiales pintan sus
// actos con las mismas tarjetas, filas y ficha. Un tablero por día; en los
// periodos largos, menos tarjetas por día y los días por tandas.

export const AGENDA_KIND_OPTIONS = [
  ['processions', 'Procesiones'],
  ['transfers', 'Traslados'],
  ['rosaries', 'Rosarios públicos'],
  ['romeries', 'Romerías'],
  ['devotions', 'Cultos y besamanos'],
  ['concerts', 'Conciertos'],
]

function dayTitle(day, today) {
  const label = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' })
    .format(new Date(`${day}T12:00:00Z`))
  const nice = label.charAt(0).toUpperCase() + label.slice(1)
  return day === today ? `Hoy · ${nice}` : nice
}

export function agendaItemOnDay(item, day) {
  return Boolean(item?.date) && item.date <= day && (item.endDate || item.date) >= day
}

// Días del periodo con algún acto, en orden.
export function explorerDays(items = [], { from = '', to = '' } = {}) {
  const days = new Set()
  for (const item of items) {
    if (item.temporalDate) { days.add(item.temporalDate); continue }
    // Varios días sin día de periodo: desde el primero que queda por delante.
    if (item.date) days.add(from && item.date < from && (item.endDate || item.date) >= from ? from : item.date)
  }
  return [...days].filter((day) => (!from || day >= from) && (!to || day <= to)).sort()
}

export default function AgendaBoardExplorer({
  items = [],
  days = [],
  today = '',
  nowIso = '',
  long = false,
  daysPerPage = 7,
  tabs = true,
  emptyTitle = 'No hay actos en esta selección',
  emptyText = 'Prueba con otro tipo de acto.',
}) {
  const now = useMemo(() => (nowIso ? new Date(nowIso) : new Date()), [nowIso])
  const [category, setCategory] = useState('all')
  const [visibleDays, setVisibleDays] = useState(long ? daysPerPage : days.length)
  const [detail, setDetail] = useState(null)
  const { followed } = useFollowedBrotherhoods()
  const followedSlugs = useMemo(() => new Set(followed.map((entry) => entry.slug)), [followed])
  const isMine = useCallback((item) => agendaItemBrotherhoodSlugs(item).some((slug) => followedSlugs.has(slug)), [followedSlugs])

  // Un acto de varios días aparece una vez por día (las páginas de periodo lo
  // repiten con displayKey); aquí se parte del acto y se coloca en cada día.
  const unique = useMemo(() => [...new Map(items.map((item) => [item.key || item.displayKey, item])).values()], [items])
  const counts = useMemo(() => unique.reduce((total, item) => ({ ...total, [item.category]: (total[item.category] || 0) + 1 }), {}), [unique])
  const filtered = useMemo(() => (category === 'all' ? unique : unique.filter((item) => item.category === category)), [category, unique])

  const boards = useMemo(() => days.slice(0, visibleDays).map((day, index) => ({
    day,
    board: buildAgendaDayBoard(
      filtered.filter((item) => agendaItemOnDay(item, day)).map((item) => withAgendaTemporalDay(item, day)),
      { day, now, withFeatured: index === 0, maxCards: long ? 2 : undefined }
    ),
  })).filter(({ board }) => board.total), [days, filtered, long, now, visibleDays])

  const open = useCallback((item) => {
    setDetail(item)
    trackAgendaEventOpen(item)
  }, [])

  const detailDay = detail?.temporalDate || today
  const detailBoard = boards.find((entry) => entry.day === detailDay)?.board
  const hidden = Math.max(0, days.length - visibleDays)

  return (
    <div className={styles.explorer}>
      {tabs && Object.keys(counts).length > 1 ? <AgendaKindTabs options={AGENDA_KIND_OPTIONS} category={category} counts={counts} onCategory={setCategory} /> : null}
      {boards.length ? (
        <div className={styles.explorerDays}>
          {boards.map(({ day, board }) => (
            <AgendaDayBoardSection
              key={day}
              board={board}
              title={days.length > 1 ? dayTitle(day, today) : ''}
              titleId={`agenda-dia-${day}`}
              onOpen={open}
              isMine={isMine}
            />
          ))}
        </div>
      ) : (
        <div className={styles.explorerEmpty}>
          <strong>{emptyTitle}</strong>
          <p>{emptyText}</p>
        </div>
      )}
      {hidden > 0 ? (
        <button type="button" className={styles.explorerMore} onClick={() => setVisibleDays((current) => current + daysPerPage)}>
          Ver {Math.min(daysPerPage, hidden)} días más
        </button>
      ) : null}
      <AgendaActDialog item={detail} onClose={() => setDetail(null)}>
        {detail ? <AgendaActSheet item={detail} day={detailDay} today={today} now={now} others={sameKindOthers(detailBoard, detail)} onOpen={setDetail} mine={isMine(detail)} /> : null}
      </AgendaActDialog>
    </div>
  )
}

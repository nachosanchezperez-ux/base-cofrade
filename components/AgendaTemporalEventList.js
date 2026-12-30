import AgendaClockRefresh from '@/components/AgendaClockRefresh'
import Link from 'next/link'
import ShareActions from '@/components/ShareActions'
import AgendaFollowedInPeriod from '@/components/AgendaFollowedInPeriod'
import AgendaBoardExplorer from '@/components/AgendaBoardExplorer'
import { explorerDays } from '@/lib/agenda-board-days'
import { agendaItemBrotherhoodSlugs } from '@/lib/followed-brotherhoods'
import { agendaPeriodShare } from '@/lib/share'
import { scheduleTimeHint } from '@/lib/agenda-event-presentation'
import { agendaBoardItem } from '@/lib/agenda-board-item'
import { contributionReadiness } from '@/lib/contributions/security'
import styles from './AgendaTemporalEventList.module.css'

function itemTime(item) {
  if (item.timeText) return item.timeText
  if (item.startTime && item.endTime) return `${item.startTime}–${item.endTime}`
  return item.startTime || scheduleTimeHint(item.schedule) || 'Hora por confirmar'
}

const SHORT_PERIODS = new Set(['today', 'tomorrow', 'weekend'])

export default function AgendaTemporalEventList({ landing }) {
  // Actos distintos: el de varios días se lista en cada uno de sus días.
  const count = landing.count ?? landing.items.length
  const periodShare = agendaPeriodShare(landing)

  return (
    <section className={styles.section} id="agenda-del-periodo" aria-labelledby="agenda-periodo-title">
      <div className="shell">
        <AgendaClockRefresh />
        <header className={styles.header}>
          <div>
            <span>{landing.shortLabel || (landing.period === 'cuaresma' ? 'Cuaresma' : landing.period === 'advent' ? 'Adviento' : landing.period === 'today' ? 'Hoy' : landing.period === 'tomorrow' ? 'Mañana' : 'Fin de semana')}</span>
            <h2 id="agenda-periodo-title">{landing.listHeading || 'Todos los actos cofrades'}</h2>
          </div>
          <strong>{count} {count === 1 ? 'acto' : 'actos'}</strong>
        </header>
        {/* Toda la agenda del periodo en un mensaje, para grupos de WhatsApp. */}
        {periodShare ? (
          <div className={styles.periodShare}>
            <span>{landing.period === 'cuaresma' ? 'Pásala a tu grupo: la agenda de Cuaresma' : landing.period === 'advent' ? 'Pásala a tu grupo: la agenda de Adviento' : landing.shortLabel ? `Pásala a tu grupo: los próximos ${landing.shortLabel.toLocaleLowerCase('es')}` : landing.period === 'weekend' ? 'Pásala a tu grupo: la agenda del fin de semana' : landing.period === 'tomorrow' ? 'Pásala a tu grupo: la agenda de mañana' : 'Pásala a tu grupo: la agenda de hoy'}</span>
            <ShareActions className={styles.periodShareFull} share={periodShare} contentType="agenda_period" analytics={{ agenda_period: landing.period, items_count: count }} />
            <ShareActions className={styles.periodShareIcons} compact iconsOnly share={periodShare} contentType="agenda_period" analytics={{ agenda_period: landing.period, items_count: count }} />
          </div>
        ) : null}

        <AgendaFollowedInPeriod
          periodLabel={landing.period === 'cuaresma' ? 'esta Cuaresma' : landing.period === 'advent' ? 'este Adviento' : landing.period === 'weekend' ? 'este fin de semana' : landing.period === 'tomorrow' ? 'mañana' : 'hoy'}
          items={[...new Map(landing.items.map((item) => [item.key || item.displayKey, {
            key: item.displayKey || item.key,
            title: item.title,
            time: itemTime(item) === 'Hora por confirmar' ? '' : itemTime(item),
            eventHref: item.eventHref || '',
            slugs: agendaItemBrotherhoodSlugs(item),
          }])).values()].filter((item) => item.slugs.length)}
        />

        {/* Los actos del periodo con el tablero del día (HC-AGENDA-DIA-06): cada
            tarjeta enlaza a su acto y, al tocarla, abre la ficha. */}
        <AgendaBoardExplorer
          items={landing.items.map(agendaBoardItem)}
          days={explorerDays(landing.items, { from: landing.today || '' })}
          today={landing.today || ''}
          nowIso={landing.nowIso || ''}
          long={!SHORT_PERIODS.has(landing.period)}
          daysPerPage={landing.keyDays?.length ? 400 : 10}
        />

        <nav className={styles.footer} aria-label="Seguir explorando la Agenda Cofrade">
          <span>Seguir explorando</span>
          <Link href="/agenda-cofrade">Agenda completa</Link>
          <Link href="/procesiones-de-gloria">Glorias</Link>
          <Link href="/extraordinarias">Extraordinarias</Link>
          <Link href="/igualas-y-ensayos">Igualás y ensayos</Link>
          {/* Solo con los envíos públicos abiertos (#agenda-envia). */}
          {contributionReadiness().enabled ? <Link href="/colabora/acto">¿Falta un acto? Envíalo</Link> : null}
        </nav>
      </div>
    </section>
  )
}

import Link from 'next/link'
import HolyWeekProgramme from '@/components/HolyWeekProgramme'
import ProgrammeOfflineSave from '@/components/ProgrammeOfflineSave'
import SiteBreadcrumb from '@/components/SiteBreadcrumb'
import { PROGRAMME_DAYS, PROGRAMME_PATH, PROGRAMME_SOURCES, programmeOrderSources, dateLabel } from '@/lib/holy-week-programme'
import { clientProgrammeDays } from '@/lib/holy-week-programme-app'
import styles from './page.module.css'

export function programmeDateLabels() {
  return Object.fromEntries(PROGRAMME_DAYS.map((day) => {
    const long = day.dateLabel || dateLabel(day.date)
    const short = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' })
      .format(new Date(`${day.date}T12:00:00Z`))
      .replace('.', '')
    return [day.id, { long, short }]
  }))
}

export default function ProgrammeShell({ days, activeDayId, mode, breadcrumb, eyebrow, heading, lead }) {
  const day = days.find((item) => item.id === activeDayId)
  const orderSources = programmeOrderSources(mode === 'day' ? day : null)
  return <div className={styles.page}>
    <header className={styles.hero}>
      <div className={`shell ${styles.heroInner}`}>
        <SiteBreadcrumb items={breadcrumb} tone="dark" showAccent={false} />
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1>{heading}</h1>
        <p className={styles.lead}>{lead}</p>
      </div>
    </header>

    <div className={`shell ${styles.content}`}>
      <ProgrammeOfflineSave />
      {/* Solo la jornada de la página viaja completa al navegador. */}
      <HolyWeekProgramme key={activeDayId} days={clientProgrammeDays(days, activeDayId)} activeDayId={activeDayId} dateLabels={programmeDateLabels()} mode={mode} />

      <nav className={styles.related} aria-label="Más sobre la Semana Santa 2027">
        {mode === 'day' ? <Link href={PROGRAMME_PATH}>Programa de mano completo de 2027 <span aria-hidden="true">›</span></Link> : null}
        <Link href="/semana-santa/2027/cambios-musicales">Cambios musicales de 2027 <span aria-hidden="true">›</span></Link>
        <Link href="/agenda-cofrade">Agenda de la Cuaresma <span aria-hidden="true">›</span></Link>
      </nav>

      <footer className={styles.sources}>
        <p>
          {mode === 'day' && day?.status !== 'approved' ? 'Orden de paso de referencia 2026: ' : 'Fuentes del orden de paso: '}{orderSources.map((source, index) => <span key={source.url}>{index ? ' · ' : ''}<a href={source.url} rel="noopener noreferrer" target="_blank">{source.label}</a></span>)}.
          Horarios de vísperas: <a href={PROGRAMME_SOURCES.consejoPrevias2026.url} rel="noopener noreferrer" target="_blank">nómina de 2026 del Consejo</a>.
          Nazarenos de la capital en 2026: recuento del Consejo recopilado por <a href={PROGRAMME_SOURCES.nazarenos2026.url} rel="noopener noreferrer" target="_blank">Semana Santa Open Data</a>.
          Cortejo, bandas, horarios y recorridos de referencia: Hilo Cofrade.
          Provincia: la salida de Semana Santa de cada Hermandad en Hilo Cofrade.
        </p>
        <p>El Consejo ha convocado el <a href={PROGRAMME_SOURCES.consejoTomaHoras2027.url} rel="noopener noreferrer" target="_blank">Cabildo de Toma de Horas para el 7 de marzo de 2027</a> (08:30, Capilla Real). Cuando una Hermandad publica sus horarios o itinerarios de 2027, aparecen marcados como «Oficial 2027»; mientras tanto se muestran los de 2026 como referencia.</p>
      </footer>
    </div>
  </div>
}

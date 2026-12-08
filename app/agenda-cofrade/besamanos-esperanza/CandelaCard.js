import Image from 'next/image'
import Link from 'next/link'
import ShareActions from '@/components/ShareActions'
import { agendaDirectionsHref, agendaEventAnchor } from '@/lib/agenda-event-presentation'
import { agendaItemShare, agendaItemSharePath } from '@/lib/share'
import styles from './candela.module.css'

// Tarjeta visual de la Candelá de la O (08/12/2026), en «Música y tradición» del
// especial de la Esperanza. Los datos son los del acto en la Agenda (fecha,
// hora, lugar, banda, Hermandad y descripción) y la imagen es el escudo de la
// Hermandad, el mismo de su ficha. Sin escudo no queda hueco. Calendario y
// compartir reutilizan ShareActions, como en la Agenda.

function dayLabel(date = '') {
  const day = Number(date.slice(8, 10))
  return day ? `${day} de diciembre` : ''
}

export default function CandelaCard({ item }) {
  const time = item.startTime || item.timeText || 'Hora por confirmar'
  const place = [item.place, item.municipality].filter(Boolean).join(' · ')
  const directions = agendaDirectionsHref(item.place, item.municipality)
  const isEve = item.date?.endsWith('-12-17')
  const bands = (item.bands || []).filter((band) => band?.name)
  const crest = item.relatedBrotherhoodCrestPath || ''
  return (
    <article className={`${styles.card} ${crest ? '' : styles.noArt}`} id={`candela-${agendaEventAnchor(item)}`}>
      {crest ? (
        <div className={styles.art}>
          <span className={styles.medallion}>
            <Image src={crest} alt={`Escudo de ${item.relatedBrotherhoodName || 'la Hermandad'}`} width={132} height={132} className={styles.crest} />
          </span>
        </div>
      ) : null}
      <div className={styles.body}>
        <p className={styles.kicker}>
          <time dateTime={item.date}>{dayLabel(item.date)}</time>
          {isEve ? ' · Víspera de la Expectación' : ''}
        </p>
        <h3 className={styles.title}><Link href={agendaItemSharePath(item)}>{item.title}</Link></h3>
        {item.summary ? <p className={styles.summary}>{item.summary}</p> : null}
        <dl className={styles.facts}>
          <div>
            <dt>Hora</dt>
            <dd>{time}</dd>
          </div>
          {place ? (
            <div>
              <dt>Lugar</dt>
              <dd>{place}</dd>
            </div>
          ) : null}
          {bands.length ? (
            <div>
              <dt>Música</dt>
              <dd className={styles.bands}>
                {bands.map((band) => {
                  const content = (
                    <>
                      {band.logoPath ? <Image src={band.logoPath} alt="" width={28} height={28} className={styles.logo} /> : null}
                      <span>{band.name}</span>
                    </>
                  )
                  return band.href
                    ? <Link key={band.id || band.name} href={band.href} className={styles.band}>{content}</Link>
                    : <span key={band.id || band.name} className={styles.band}>{content}</span>
                })}
              </dd>
            </div>
          ) : null}
          {item.relatedBrotherhoodName ? (
            <div>
              <dt>Hermandad</dt>
              <dd>{item.relatedBrotherhoodHref ? <Link href={item.relatedBrotherhoodHref}>{item.relatedBrotherhoodName}</Link> : item.relatedBrotherhoodName}</dd>
            </div>
          ) : null}
        </dl>
        <div className={styles.actions}>
          {directions ? <a className={styles.directions} href={directions} target="_blank" rel="noreferrer">Cómo llegar <span aria-hidden="true">↗</span></a> : null}
          <ShareActions compact calendarFirst share={agendaItemShare(item)} contentType="agenda" analytics={{ event_type: item.category, municipality: item.municipality }} calendarHref={item.date ? `/calendario/acto/${agendaEventAnchor(item)}.ics` : ''} />
        </div>
      </div>
    </article>
  )
}

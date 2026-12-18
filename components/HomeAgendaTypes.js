import Image from 'next/image'
import Link from 'next/link'
import FrontPhotoEdit from '@/components/FrontPhotoEdit'
import styles from './HomeAgendaTypes.module.css'

// Agenda de la portada por tipo de acto (portada v2, 29/11/2026). Componente de
// servidor, sin JavaScript en el navegador: todo es HTML enlazado que Google lee.
// Modelo: lib/home-agenda-types.js.
// Única isla de navegador: el lápiz de foto de cada salida, que solo aparece
// con la sesión del Panel abierta (#salidas-foto-front) y va fuera del enlace.

// Portada dinámica (07/12/2026): en el móvil, «Próximos actos» pesa menos que
// «Hoy». Las salidas del día, los besamanos y el programa de un concierto conjunto muestran sus
// primeras filas y un enlace al resto; en ordenador se ve todo.
const MOBILE_OUTING_ROWS = 4
const MOBILE_KISSING_ROWS = 4
const MOBILE_PROGRAMME_PARTS = 3

function tone(card) {
  return { '--c': card.color.bg, '--f': card.color.fg }
}

// Banda: su escudo y el nombre, sin burbuja; sin escudo, una nota musical.
function Bands({ bands = [] }) {
  if (!bands.length) return null
  return (
    <span className={styles.bands}>
      {bands.map((band) => (
        <span key={band.name} className={styles.band}>
          {band.logoPath ? (
            <span className={styles.bandLogo} style={band.logoBackground ? { background: band.logoBackground } : undefined} aria-hidden="true">
              <Image src={band.logoPath} alt="" width={30} height={30} unoptimized={/\.svg(?:$|\?)/i.test(band.logoPath)} />
            </span>
          ) : <i aria-hidden="true">♪</i>}
          <span>{band.name}</span>
        </span>
      ))}
    </span>
  )
}

// Foto del acto o de su imagen titular (no se carga hasta acercarse: lazy).
function Photo({ photo }) {
  if (!photo?.path) return null
  return (
    <span className={styles.photo} data-fit={photo.fit}>
      <Image src={photo.path} alt={photo.alt} fill sizes="(max-width: 767px) 78vw, 300px" style={{ objectFit: photo.fit }} />
    </span>
  )
}

function OutingCard({ day, card }) {
  return (
    <div className={styles.editable}>
    <Link href={card.href} className={styles.outing} style={tone(card)}>
      <Photo photo={card.photo} />
      <span className={styles.outingTop}>
        <span>{day.label}{card.isExtraordinary ? ' · Extraordinaria' : ''}</span>
        {card.isLive ? <b className={styles.live}><i aria-hidden="true" />En la calle</b> : null}
      </span>
      <span className={styles.outingTitle}>{card.title}</span>
      <span className={styles.outingMeta}>{[card.organizer, card.municipality].filter(Boolean).join(' · ')}</span>
      {card.start ? (
        <span className={styles.span}>
          <span className={styles.spanTimes}><span>Salida {card.start}</span>{card.end ? <span>Entrada {card.end}</span> : null}</span>
          <span className={styles.spanBar} data-open={card.end ? undefined : 'true'} aria-hidden="true"><i /><i /></span>
        </span>
      ) : <span className={styles.outingMeta}>{card.timeText || 'Hora por confirmar'}</span>}
      <Bands bands={card.bands} />
    </Link>
    <FrontPhotoEdit kind="outing" targetId={card.id} targetName={card.title} hasPhoto={Boolean(card.photo)} />
    </div>
  )
}

function OutingGrid({ day }) {
  return (
    <div className={styles.grid}>
      <div className={styles.gridHead}>
        <span>
          <small>{day.label}</small>
          <strong>{day.total} salidas</strong>
        </span>
        {day.liveCount ? <b className={styles.livePill}><i aria-hidden="true" />{day.liveCount} en la calle</b> : null}
      </div>
      <div className={styles.gridBody} style={day.nowLine !== null ? { '--now': day.nowLine / 100 } : undefined}>
        <div className={styles.hours} aria-hidden="true">{day.hours.map((hour) => <span key={hour}>{hour}</span>)}</div>
        {day.nowLine !== null ? <i className={styles.nowLine} aria-hidden="true" /> : null}
        <ul>
          {day.cards.map((card, index) => (
            <li key={card.key} data-extra={index >= MOBILE_OUTING_ROWS ? 'true' : undefined}>
              <Link href={card.href} className={styles.row}>
                <span className={styles.rowName}>
                  <strong>{card.municipality || card.organizer}</strong>
                  <small>{card.title}</small>
                </span>
                {card.bar ? (
                  <span className={styles.track}>
                    <span
                      className={styles.bar}
                      data-open={card.bar.open ? 'true' : undefined}
                      style={{ ...tone(card), left: `${card.bar.left}%`, width: `${card.bar.width}%` }}
                    >
                      {card.start}{card.end ? `–${card.end}` : ''}
                    </span>
                  </span>
                ) : <span className={styles.trackEmpty}>Hora por confirmar</span>}
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {/* En el móvil se ven MOBILE_OUTING_ROWS filas: su enlace cuenta las que faltan. */}
      {day.more ? <Link className={`${styles.more} ${day.cards.length > MOBILE_OUTING_ROWS ? styles.desktopOnly : ''}`} href={day.href}>Ver el día completo · {day.more} más</Link> : null}
      {day.cards.length > MOBILE_OUTING_ROWS ? (
        <Link className={`${styles.more} ${styles.mobileMore}`} href={day.href}>Ver el día completo · {(day.total || day.cards.length) - MOBILE_OUTING_ROWS} más</Link>
      ) : null}
    </div>
  )
}

function Kissing({ kissing }) {
  const columns = { gridTemplateColumns: `repeat(${kissing.days.length}, minmax(0, 1fr))` }
  return (
    <div className={styles.kissing}>
      <div className={styles.kissDays} style={columns} aria-hidden="true">
        {kissing.days.map((day) => <span key={day.date} data-feast={day.isFeast ? 'true' : undefined}>{day.label}</span>)}
      </div>
      <ul>
        {kissing.rows.map((row, index) => (
          <li key={row.key} data-extra={index >= MOBILE_KISSING_ROWS ? 'true' : undefined}>
            <Link href={row.href} className={styles.kissRow}>
              <span className={styles.kissName}><strong>{row.label}</strong>{row.organizer ? <small>{row.organizer}</small> : null}</span>
              <span className={styles.kissTrack} style={columns}>
                <span className={styles.kissBar} style={{ ...tone(row), gridColumn: `${row.from} / ${row.to + 1}` }}>
                  {row.tag || row.dateLabel.split(' ').slice(0, 2).join(' ')}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className={styles.kissFoot}>
        {kissing.routeHref ? <Link href={kissing.routeHref}>Ruta de besamanos de la Inmaculada →</Link> : null}
        {kissing.rows.length > MOBILE_KISSING_ROWS ? (
          <Link className={styles.mobileMore} href="/agenda-cofrade/besamanos">{kissing.rows.length - MOBILE_KISSING_ROWS} besamanos más →</Link>
        ) : null}
        <Link href="/agenda-cofrade/besamanos">Todos los besamanos →</Link>
      </div>
    </div>
  )
}

export default function HomeAgendaTypes({ types }) {
  if (!types) return null
  const { outings, rosaries, kissing, concerts, links } = types
  return (
    <section className={styles.section} aria-labelledby="agenda-tipos-title">
      <div className="shell">
        <h2 id="agenda-tipos-title" className={styles.title}>Salidas, besamanos, rosarios y traslados</h2>
        <nav className={styles.links} aria-label="Agenda por tipo de acto">
          {links.map((link) => <Link key={link.key} href={link.href} data-kind={link.key}><i aria-hidden="true" />{link.label}</Link>)}
        </nav>

        <div className={styles.columns}>
        <div className={styles.column}>
        {outings.length ? (
          <div className={styles.block}>
            <div className={styles.blockHead}><h3>Salidas procesionales</h3><Link href="/procesiones-de-gloria">Glorias →</Link></div>
            {/* Carrusel horizontal, como los rosarios (18/12/2026): una tarjeta por
                día; los días con varias salidas conservan su cuadro horario. */}
            <ul className={`${styles.rail} ${styles.outingRail}`}>
              {outings.map((day) => (
                <li key={day.date} data-mode={day.mode}>
                  {day.mode === 'card' ? <OutingCard day={day} card={day.cards[0]} /> : <OutingGrid day={day} />}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {rosaries.length ? (
          <div className={styles.block}>
            <div className={styles.blockHead}><h3>Rosarios y traslados</h3><Link href="/agenda-cofrade/rosarios">Todos →</Link></div>
            <ul className={styles.rail}>
              {rosaries.map((card) => (
                <li key={card.key} className={styles.editable}>
                  <Link href={card.href} className={styles.rosary} data-mood={card.mood} style={card.mood === 'evening' ? tone(card) : undefined}>
                    <Photo photo={card.photo} />
                    <small>{card.moodLabel} · {card.dateLabel}</small>
                    <strong className={styles.bigTime}>{card.start || card.timeText || 'Hora por confirmar'}{card.end ? <span> → {card.end}</span> : null}</strong>
                    <span className={styles.rosaryTitle}>{card.title}</span>
                    <span className={styles.rosaryMeta}>{[card.organizer, card.municipality].filter(Boolean).join(' · ')}</span>
                    <Bands bands={card.bands} />
                  </Link>
                  <FrontPhotoEdit kind="outing" targetId={card.id} targetName={card.title} hasPhoto={Boolean(card.photo)} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        </div>
        <div className={styles.column}>
        {kissing ? (
          <div className={styles.block}>
            <div className={styles.blockHead}><h3>Besamanos</h3><Link href="/agenda-cofrade/besamanos">Todos →</Link></div>
            <Kissing kissing={kissing} />
          </div>
        ) : null}

        {concerts.length ? (
          <div className={styles.block}>
            <div className={`${styles.blockHead} ${styles.concertsHead}`}>
              <h3><span aria-hidden="true">♪</span> Conciertos</h3>
              <Link href="/agenda-cofrade?categoria=concerts#agenda">Todos →</Link>
            </div>
            {concerts.map((card) => {
              const band = card.bands?.[0]
              if (card.jointProgramme?.length) return (
                <article key={card.key} className={styles.concert}>
                  <span className={styles.concertIcon} aria-hidden="true">♪</span>
                  <span><small>{card.dateLabel} · {card.jointProgramme.length} bandas</small>
                    <strong><Link href={card.href}>{card.title}</Link></strong>
                    {card.jointProgramme.map((part, index) => <span key={part.key} style={{display: 'block'}} data-extra={index >= MOBILE_PROGRAMME_PARTS ? 'true' : undefined}>{part.time} · {part.href ? <Link href={part.href}>{part.name}</Link> : part.name}</span>)}
                    {card.jointProgramme.length > MOBILE_PROGRAMME_PARTS ? <Link className={styles.mobileMore} href={card.href}>y {card.jointProgramme.length - MOBILE_PROGRAMME_PARTS} bandas más →</Link> : null}
                  </span>
                </article>
              )
              return (
                <Link key={card.key} href={card.href} className={styles.concert}>
                  {band?.logoPath ? (
                    <span className={styles.concertLogo} style={band.logoBackground ? { background: band.logoBackground } : undefined} aria-hidden="true">
                      <Image src={band.logoPath} alt="" width={52} height={52} unoptimized={/\.svg(?:$|\?)/i.test(band.logoPath)} />
                    </span>
                  ) : <span className={styles.concertIcon} aria-hidden="true">♪</span>}
                  <span>
                    <small>{card.dateLabel}{card.start ? ` · ${card.start}` : ''}</small>
                    <strong>{card.title}</strong>
                    <span>{[card.place, card.municipality].filter(Boolean).join(' · ')}</span>
                  </span>
                </Link>
              )
            })}
          </div>
        ) : null}
        </div>
        </div>
      </div>
    </section>
  )
}

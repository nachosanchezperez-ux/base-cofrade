import { connection } from 'next/server'
import { sectionSocialImageMeta } from '@/lib/section-social-copy'
import Link from 'next/link'
import ExtraordinaryDirectory from '@/components/ExtraordinaryDirectory'
import AgendaCofradeNav from '@/components/AgendaCofradeNav'
import styles from '@/components/ExtraordinaryDirectory.module.css'
import seoStyles from '@/components/ExtraordinarySeo.module.css'
import introStyles from '@/components/CalendarIntro.module.css'
import JsonLd from '@/components/JsonLd'
import { getExtraordinaryCalendar, getExtraordinaryDirectory } from '@/lib/supabase/public-directory-cache'
import { breadcrumbJsonLd, collectionPageJsonLd, pageTitle } from '@/lib/seo'
import { isStandaloneExtraordinaryPath } from '@/lib/agenda-event-url-policy'
import { extraordinarySeoCopy, madridYear } from '@/lib/seo-calendar'
import { plural, pluralWord } from '@/lib/plural'
import { agendaEventListJsonLd, extraordinaryEventOrganizer } from '@/lib/agenda-event-jsonld'
import { extraordinaryCalendarYear } from '@/lib/extraordinary-andalucia'
import { daysUntil, madridDateKey } from '@/lib/relative-day'

export const revalidate = 300

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
}

function groupUpcomingByMonth(items) {
  const groups = []
  const index = new Map()

  for (const item of items) {
    if (!item.monthKey || !item.monthLabel || !item.slug) continue
    if (!index.has(item.monthKey)) {
      const group = { key: item.monthKey, label: item.monthLabel, items: [] }
      index.set(item.monthKey, group)
      groups.push(group)
    }
    index.get(item.monthKey).items.push(item)
  }

  return groups
}

function isCoronation(item) {
  return normalizeText([item.title, item.reason, item.outingType].filter(Boolean).join(' ')).includes('coron')
}

// Año de la temporada: desde diciembre, el siguiente (madridYear() en enero-noviembre).
function calendarYear() {
  return Math.max(madridYear(), extraordinaryCalendarYear())
}

// Próximas con fecha exacta como Event de schema.org (sin horas inventadas).
function upcomingEventsJsonLd(items, name) {
  return agendaEventListJsonLd(items
    .filter((item) => item.datePrecision === 'day')
    .map((item) => ({
      key: item.id,
      title: item.title,
      date: item.date,
      endDate: item.returnDate || '',
      startTime: item.confirmation === 'pending' ? '' : item.departureTime,
      endTime: item.confirmation === 'pending' ? '' : item.returnTime,
      eventHref: item.detailHref,
      municipality: item.municipality,
      region: item.province,
      place: item.origin,
      schemaOrganizer: extraordinaryEventOrganizer(item),
      summary: item.reason || item.description,
      eventStatus: item.eventStatus,
      scheduleChange: item.scheduleChange,
      isUpcoming: item.confirmation !== 'pending' && item.isUpcoming,
      isPast: !item.isUpcoming,
    })), { name, url: '/extraordinarias', limit: 40 })
}

export function generateMetadata() {
  const { title, description } = extraordinarySeoCopy(calendarYear())
  return {
    title,
    description,
    alternates: { canonical: '/extraordinarias' },
    openGraph: { title: pageTitle(title), description, url: '/extraordinarias', images: [sectionSocialImageMeta('extraordinarias')] },
    twitter: { card: 'summary_large_image', title: pageTitle(title), description, images: [sectionSocialImageMeta('extraordinarias').url] },
  }
}

export default async function ExtraordinariasPage() {
  await connection()
  const currentYear = calendarYear()
  const { title, description } = extraordinarySeoCopy(currentYear)
  // Calendario visual (foto, colores y bandas enlazadas); si sus extras fallan,
  // el mismo calendario sin ellos.
  const today = madridDateKey()
  const outings = (await getExtraordinaryCalendar()
    .catch((error) => {
      console.error('[Hilo Cofrade] Calendario visual de extraordinarias no disponible', {
        error: error instanceof Error ? error.message : String(error),
      })
      return getExtraordinaryDirectory({ region: 'andalucia' })
    }))
    .map((item) => ({
      ...item,
      daysLeft: item.isUpcoming && item.datePrecision === 'day' ? daysUntil(item.date, today) : null,
    }))
  const visibleOutings = outings.filter((item) => !item.isCancelled)
  const upcomingOutings = visibleOutings.filter((item) => item.isUpcoming)
  const upcomingCount = upcomingOutings.length
  // Mismas cifras que los botones «Próximas» y «Celebradas» del directorio.
  const celebratedCount = visibleOutings.filter((item) => item.isCelebrated || item.isPast).length
  const capitalCount = upcomingOutings.filter((item) => item.territory === 'capital').length
  const provinceCount = upcomingOutings.filter((item) => item.territory === 'province').length
  const regionCount = upcomingOutings.filter((item) => item.territory === 'andalucia').length
  const sevillaCount = capitalCount + provinceCount
  const eventsJsonLd = upcomingEventsJsonLd(upcomingOutings, `Próximas salidas extraordinarias en Andalucía`)
  const monthGroups = groupUpcomingByMonth(upcomingOutings)
  const coronations = upcomingOutings.filter(isCoronation)
  const directoryJsonLd = collectionPageJsonLd({
    path: '/extraordinarias',
    name: title,
    description,
    // Solo fichas propias: sin anclas ni URL que redirigen a la Agenda.
    items: visibleOutings
      .filter((outing) => isStandaloneExtraordinaryPath(outing.detailHref))
      .map((outing) => ({
        name: `${outing.title} · ${outing.municipality}`,
        path: outing.detailHref,
      })),
  })

  return (
    <section className={`section page-top ${styles.page} ${introStyles.compactPage}`}>
      <JsonLd data={breadcrumbJsonLd([
        { name: 'Inicio', path: '/' },
        { name: 'Extraordinarias', path: '/extraordinarias' },
      ])} />
      <JsonLd data={directoryJsonLd} />
      {eventsJsonLd ? <JsonLd data={eventsJsonLd} /> : null}

      <div className="shell">
        <header className={`${styles.pageIntro} ${introStyles.compactIntro}`}>
          <div>
            <span className="eyebrow">Sevilla y Andalucía</span>
            <h1>Salidas extraordinarias {currentYear} en Sevilla y Andalucía</h1>
          </div>
          <div className={styles.introCopy}>
            <p>El calendario de procesiones y salidas extraordinarias de Andalucía, con Sevilla capital y provincia al detalle: fechas, horarios, recorridos y música confirmados.</p>
            <span
              className={styles.introMeta}
              aria-label={`${plural(upcomingCount, 'próxima', 'próximas')}: ${capitalCount} en Sevilla capital, ${provinceCount} en la provincia de Sevilla y ${regionCount} en el resto de Andalucía. ${plural(celebratedCount, 'celebrada', 'celebradas')} en el archivo.`}
            >
              <strong>{upcomingCount}</strong> {pluralWord(upcomingCount, 'próxima', 'próximas')} · {sevillaCount} en Sevilla{regionCount ? ` · ${regionCount} en el resto de Andalucía` : ''} · {plural(celebratedCount, 'celebrada', 'celebradas')}
            </span>
          </div>
        </header>
      </div>

      <AgendaCofradeNav activeSection="extraordinary" />

      <div className="shell">
        <ExtraordinaryDirectory outings={outings} />

        {monthGroups.length ? (
          <section className={seoStyles.temporal} aria-labelledby="proximas-extraordinarias-meses">
            <header>
              <span className="eyebrow">Accesos rápidos</span>
              <h2 id="proximas-extraordinarias-meses">Próximas extraordinarias por meses</h2>
              <p>Abre solo el mes que te interese para consultar sus guías.</p>
            </header>
            <div className={seoStyles.monthGrid}>
              {monthGroups.map((group) => (
                <details key={group.key} className={seoStyles.monthCard}>
                  <summary className={seoStyles.monthHead}>
                    <h3>{group.label}</h3>
                    <span>{group.items.length}</span>
                  </summary>
                  <div className={seoStyles.monthLinks}>
                    {group.items.map((outing) => (
                      <Link href={outing.detailHref} key={outing.id}>
                        <span>{outing.datePrecision === 'day' && outing.dateParts?.day ? `${outing.dateParts.day} · ` : ''}{outing.title}</span>
                        <small>{[outing.municipality, outing.territory === 'andalucia' ? outing.province : ''].filter(Boolean).join(' · ')}</small>
                      </Link>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          </section>
        ) : null}

        {coronations.length ? (
          <section className={seoStyles.coronations} aria-labelledby="coronaciones-extraordinarias-sevilla">
            <header>
              <span className="eyebrow">Citas destacadas</span>
              <h2 id="coronaciones-extraordinarias-sevilla">Próximas coronaciones</h2>
            </header>
            <div className={seoStyles.coronationLinks}>
              {coronations.map((outing) => (
                <Link href={outing.detailHref} key={outing.id}>
                  <strong>{outing.title}</strong>
                  <span>{outing.datePrecision === 'day' ? (outing.dateParts?.label || outing.monthLabel) : outing.monthLabel} · {[outing.municipality, outing.territory === 'andalucia' ? outing.province : ''].filter(Boolean).join(' · ')}</span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <section className={seoStyles.guide} aria-labelledby="guia-extraordinarias-sevilla">
          <span className="eyebrow">Cómo leer la agenda</span>
          <h2 id="guia-extraordinarias-sevilla">Qué encontrarás en el calendario</h2>
          <p>Las próximas citas aparecen primero y las ya celebradas pasan al archivo. Sevilla capital y provincia son el núcleo documental de Hilo Cofrade; el calendario recoge también las salidas extraordinarias del resto de Andalucía, aunque su hermandad no tenga todavía ficha.</p>
          <p>Cada cita reúne solo datos confirmados: motivo, imagen, horarios, itinerario y música. La fecha y el horario se confirman por separado: una salida con fecha anunciada puede mostrar «Horario por confirmar» hasta que se publique la hora. Si la fecha es provisional, se indica «Fecha por confirmar». Cada tarjeta tiene su propio enlace para compartirla.</p>
        </section>
      </div>
    </section>
  )
}

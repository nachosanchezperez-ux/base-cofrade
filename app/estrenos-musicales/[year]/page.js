import Link from 'next/link'
import { connection } from 'next/server'
import { notFound } from 'next/navigation'
import SiteBreadcrumb from '@/components/SiteBreadcrumb'
import JsonLd from '@/components/JsonLd'
import BandCrestBadge from '@/components/BandCrestBadge'
import { absoluteUrl, breadcrumbJsonLd, socialMetadata } from '@/lib/seo'
import { getPublicPremieres } from '@/lib/supabase/public-premieres'
import { filterPremieres, groupPremieres, premiereFacetOptions, premiereFilters, premiereYears, PREMIERE_PATH } from '@/lib/music-premieres'
import styles from './premieres.module.css'

export const revalidate = 300

const labels = {
  provincia: 'Provincia de la banda', localidad: 'Localidad de la banda', banda: 'Banda', autor: 'Autor',
  dedicatoria: 'Dedicatoria', formacion: 'Tipo de formación', tipo: 'Tipo de novedad',
}
const titleFor = (year) => 'Estrenos musicales ' + year + ' en Andalucía'
const descriptionFor = (year) => 'Archivo de estrenos musicales cofrades de ' + year + ' en Andalucía: marchas, autores, bandas, dedicatorias, fechas, fuentes y vídeos.'
const dateFormat = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' })
const monthFormat = new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'UTC' })
const yearPath = (year) => PREMIERE_PATH + '/' + year

export async function generateMetadata({ params, searchParams }) {
  const { year } = await params
  const filters = premiereFilters(await searchParams)
  const title = titleFor(year)
  const description = descriptionFor(year)
  return {
    title, description, ...socialMetadata({ title, description, path: yearPath(year) }),
    ...(Object.values(filters).some(Boolean) ? { robots: { index: false, follow: true } } : {}),
  }
}

function RelatedNames({ items, role = false }) {
  return items.map((item, index) => <span key={item.name + ':' + index}>
    {index > 0 ? ' · ' : null}
    {item.href ? <Link href={item.href}>{item.name}</Link> : item.name}
    {role && item.role === 'adapter' ? ' (adaptación)' : ''}
  </span>)
}

function PremiereCard({ item }) {
  return <article className={styles.card}>
    <div className={styles.band}>
      <BandCrestBadge logoPath={item.logoPath} background={item.logoBackground} size={44} />
      <div><Link href={item.bandHref}>{item.bandName}</Link><span>{item.type}{item.municipality ? ' · ' + item.municipality : ''}{item.province !== item.municipality ? ' · ' + item.province : ''}</span></div>
    </div>
    <div className={styles.cardBody}>
      <div className={styles.badges}>
        <span>{item.novelty}</span>
        {item.workType && item.workType !== item.novelty ? <span>{item.workType}</span> : null}
      </div>
      <h3>{item.marchHref ? <Link href={item.marchHref}>{item.title}</Link> : item.title}</h3>
      <p className={styles.authors}>{item.credits.length ? <RelatedNames items={item.credits} role /> : 'Autoría por documentar'}</p>
      {item.dedications.length ? <p className={styles.details}><strong>Dedicatoria:</strong> <RelatedNames items={item.dedications} /></p> : null}
      <p className={styles.details}>
        {item.date ? <time dateTime={item.date}>{dateFormat.format(new Date(item.date + 'T00:00:00Z'))}</time> : 'Fecha exacta por documentar'}
        {' · '}{[item.premiereMunicipality, item.venue].filter(Boolean).join(' · ') || 'Lugar del estreno por documentar'}
      </p>
    </div>
    <footer className={styles.cardFoot}>
      {item.videoUrl ? <a className={styles.video} href={item.videoUrl} target="_blank" rel="noopener noreferrer">Ver interpretación <span aria-hidden="true">↗</span></a> : null}
      {item.sourceUrl ? <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" title={item.sourceName}>Fuente <span aria-hidden="true">↗</span></a> : item.sourceName ? <span>Fuente: {item.sourceName}</span> : null}
    </footer>
  </article>
}

export default async function PremiereYearPage({ params, searchParams }) {
  await connection()
  const { year: rawYear } = await params
  if (!/^\d{4}$/.test(rawYear)) notFound()
  const year = Number(rawYear)
  const archive = await getPublicPremieres()
  const years = premiereYears(archive)
  const items = archive.filter((item) => item.year === year)
  if (!items.length && (years.length || year !== new Date().getFullYear())) notFound()
  const filters = premiereFilters(await searchParams)
  const options = premiereFacetOptions(items)
  const filtered = filterPremieres(items, filters)
  const groups = groupPremieres(filtered)
  const hasFilters = Object.values(filters).some(Boolean)
  const path = yearPath(year)
  const bands = new Set(items.map((item) => item.bandId)).size
  const provinces = new Set(items.map((item) => item.province).filter(Boolean)).size
  const breadcrumbs = [{ label: 'Inicio', href: '/' }, { label: 'Estrenos musicales', href: PREMIERE_PATH }, { label: String(year) }]
  return <div className={styles.page}>
    <JsonLd data={breadcrumbJsonLd(breadcrumbs.map((item) => ({ name: item.label, path: item.href || path })))} />
    <JsonLd data={{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: titleFor(year), description: descriptionFor(year), url: absoluteUrl(path), inLanguage: 'es', mainEntity: { '@type': 'ItemList', numberOfItems: items.length } }} />
    <header className={styles.hero}>
      <div className={'shell ' + styles.heroInner}>
        <SiteBreadcrumb items={breadcrumbs} tone="dark" showAccent={false} />
        <p className={styles.kicker}>Música · Andalucía</p>
        <h1>Estrenos musicales {year}</h1>
        <p>Las novedades de las formaciones musicales de las ocho provincias andaluzas, con sus autores y dedicatorias.</p>
        <dl className={styles.metrics}>
          <div><dd>{items.length}</dd><dt>Estrenos y novedades</dt></div>
          <div><dd>{bands}</dd><dt>Formaciones</dt></div>
          <div><dd>{provinces}/8</dd><dt>Provincias documentadas</dt></div>
        </dl>
      </div>
    </header>
    <section className={'shell ' + styles.directory} aria-label="Archivo anual de estrenos">
      <nav className={styles.years} aria-label="Seleccionar año">
        {(years.length ? years : [year]).map((value) => <Link key={value} href={yearPath(value)} aria-current={value === year ? 'page' : undefined}>{value}</Link>)}
      </nav>
      <form key={JSON.stringify(filters)} className={styles.finder} action={path} method="get" aria-label="Buscar y filtrar estrenos">
        <label className={styles.search}><span>Buscar</span><input type="search" name="q" defaultValue={filters.q} placeholder="Marcha, banda, autor, dedicatoria…" maxLength={250}/></label>
        {Object.entries(labels).map(([key, label]) => <label key={key}><span>{label}</span>
          <select name={key} defaultValue={filters[key]}>
            <option value="">Todas</option>
            {filters[key] && !options[key].includes(filters[key]) ? <option value={filters[key]}>{filters[key]}</option> : null}
            {options[key].map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>)}
        <div className={styles.actions}><button type="submit">Aplicar filtros</button>{hasFilters ? <Link href={path}>Limpiar filtros</Link> : null}</div>
      </form>
      <p className={styles.resultCount} role="status">{filtered.length} {filtered.length === 1 ? 'registro' : 'registros'}{hasFilters ? ' de ' + items.length : ''}</p>
      {!filtered.length ? <div className={styles.empty}><h2>No hay estrenos documentados con estos filtros</h2><p>Prueba otra provincia, banda o autor. El archivo se amplía con cada incorporación verificada.</p>{hasFilters ? <Link href={path}>Ver todo el año</Link> : null}</div> : null}
      {groups.map((group) => <section key={group.key} className={styles.month}>
        <h2>{group.key === 'undated' ? 'Sin fecha exacta documentada' : monthFormat.format(new Date(group.key + '-01T00:00:00Z'))}</h2>
        <div className={styles.cards}>{group.items.map((item) => <PremiereCard key={item.id} item={item}/>)}</div>
      </section>)}
      <p className={styles.note}>Archivo en crecimiento. La provincia y localidad corresponden a la sede documentada de la banda. El lugar del estreno se indica por separado, incluso cuando se celebra fuera de Andalucía.</p>
      <nav className={styles.related} aria-label="Más música"><Link href="/bandas">Bandas</Link><Link href="/marchas">Marchas</Link><Link href="/crucetas-musicales">Crucetas musicales</Link></nav>
    </section>
  </div>
}

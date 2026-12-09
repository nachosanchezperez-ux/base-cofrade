import Image from 'next/image'
import Link from 'next/link'
import { groupBrotherhoodOutingArchive } from '@/lib/brotherhood-outing-archive'
import { characterLabel, guideHref, outingCategory } from './BrotherhoodOutingsSection'
import styles from './BrotherhoodOutingsArchive.module.css'

// Archivo de salidas en la ficha por capítulos (08/12/2026): una fila por
// edición, en la línea de la vista aplicación (fondo claro, fecha y horas a la
// vista, recorrido plegado). Sustituye dentro de los capítulos al bloque oscuro
// de la ficha clásica, que traía una inicial decorativa cuando no hay foto.
// Mismos datos; sin foto no hay hueco.

function latestEdition(outing) {
  const editions = Array.isArray(outing?.ediciones) ? outing.ediciones : []
  return [...editions].sort((a, b) => Number(b.ano || 0) - Number(a.ano || 0))[0] || null
}

function yearOf(outing, edition) {
  if (edition?.ano) return String(edition.ano)
  return String(`${outing?.momento || ''} ${outing?.nombre || ''}`).match(/\b(?:19|20)\d{2}\b/)?.[0] || ''
}

function ArchiveEdition({ outing, grouped = false }) {
        const edition = latestEdition(outing)
        const year = yearOf(outing, edition)
        const href = guideHref(outing)
        const character = characterLabel(outing)
        // El año va en la pastilla: el título no lo repite («Edición 2027»).
        const penitence = outingCategory(outing) === 'penitence'
        const title = penitence ? (outing.tipo || outing.nombre) : outing.nombre
        const kind = penitence ? character : [outing.tipo, character].filter(Boolean).join(' · ')
        const photo = outing.imagen?.src ? outing.imagen : null
        return (
          <div className={grouped ? undefined : styles.item}>
            <div className={styles.head}>
              {year ? <span className={styles.year}>{year}</span> : null}
              <div className={styles.text}>
                {!grouped && kind ? <span className={styles.kind}>{kind}</span> : null}
                {!grouped ? <h4 className={styles.title}>{title}</h4> : null}
                {outing.momento ? <span className={styles.when}>{outing.momento}</span> : null}
                {outing.titulares ? <span className={styles.when}>{outing.titulares}</span> : null}
              </div>
              {photo ? (
                <span className={styles.photo}>
                  <Image src={photo.src} alt={photo.alt || `Fotografía de ${outing.nombre}`} fill sizes="72px" />
                </span>
              ) : null}
            </div>
            {edition?.salida || edition?.entrada ? (
              <p className={styles.times}>
                {edition.salida ? <span><small>Salida</small><strong>{edition.salida}</strong></span> : null}
                {edition.entrada ? <span><small>Entrada</small><strong>{edition.entrada}</strong></span> : null}
              </p>
            ) : null}
            {/* Un recorrido largo (calle a calle) va plegado; un destino corto, a la vista. */}
            {outing.destino && !edition?.recorrido?.length ? (
              outing.destino.length > 80
                ? <details className={styles.route}><summary>Recorrido</summary><p>{outing.destino}</p></details>
                : <p className={styles.destination}>{outing.destino}</p>
            ) : null}
            {edition?.recorrido?.length ? (
              <details className={styles.route}>
                <summary>Recorrido {edition.ano ? `de ${edition.ano}` : ''} <small>{edition.recorrido.length} puntos</small></summary>
                <p>{edition.recorrido.join(' · ')}</p>
              </details>
            ) : null}
            {href || outing.video?.url ? (
              <p className={styles.links}>
                {href ? <Link href={href}>Guía de la salida →</Link> : null}
                {outing.video?.url ? <a href={outing.video.url} target="_blank" rel="noreferrer">Vídeo ↗</a> : null}
              </p>
            ) : null}
          </div>
        )
}

export default function BrotherhoodOutingsArchive({ outings = [] }) {
  const groups = groupBrotherhoodOutingArchive(outings)
  if (!groups.length) return null
  return <ol className={styles.list}>
    {groups.map((group) => {
      const [current, ...history] = group.entries
      return <li key={current.id} className={group.penitence ? styles.item : undefined}>
        {group.penitence ? <>
          <h4 className={styles.title}>Estación de Penitencia{group.day ? ` · ${group.day}` : ''}</h4>
          <ArchiveEdition outing={current} grouped />
          {!latestEdition(current)?.salida && history.some(outing => latestEdition(outing)?.salida || outing.momento) ? <p className={styles.when}>Consulta las ediciones anteriores como referencia. No son horarios confirmados de la próxima salida.</p> : null}
          {history.length ? <details className={styles.route}><summary>Ediciones anteriores ({history.length})</summary>{history.map(outing => <div key={outing.id} className={styles.item}><ArchiveEdition outing={outing} grouped /></div>)}</details> : null}
        </> : <ArchiveEdition outing={current} />}
      </li>
    })}
  </ol>
}

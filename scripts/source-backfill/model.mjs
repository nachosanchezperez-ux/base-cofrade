import { createHash } from 'node:crypto'
import { normalizeSourceUrl } from '../../lib/sources/source-url.js'

export const quotas = {
  brotherhood_image: 20,
  brotherhood_step: 15,
  image_step: 10,
  image_authorship: 5,
}
export const sha = (value) => createHash('sha256').update(value).digest('hex')
export const words = (text) =>
  String(text ?? '')
    .replace(/\s+/gu, ' ')
    .trim()
export function urlKey(url) {
  try {
    return normalizeSourceUrl(url)
  } catch {
    return null
  }
}
export function published(r) {
  return [r.status, r.left.status, r.right.status].every(
    (value) => value === 'published',
  )
}
export function protectedRow(r) {
  return [r.left.slug, r.right.slug, ...r.owners.map((o) => o.slug)].some((s) =>
    /(^|-)calvario-sevilla($|-)/.test(s),
  )
}
export function eligible(r) {
  return (
    published(r) && !protectedRow(r) && !r.linked.length && r.shared.length > 0
  )
}
export function selectBatch(
  rows,
  sources,
  size,
  exclude = [],
  today = new Date(),
) {
  if (![50, 100, 200].includes(size))
    throw Error('Tamaño válido: 50, 100 o 200.')
  const omitted = new Set(exclude)
  const horizon = new Date(today)
  horizon.setUTCDate(horizon.getUTCDate() + 120)
  const horizonDate = horizon.toISOString().slice(0, 10)
  const score = (r) =>
    Number(r.owners.some((o) => o.province === 'Sevilla')) * 8 +
    Number(r.owners.some((o) => o.types?.includes('Penitencia'))) * 4 +
    Number(
      r.shared.some((id) =>
        /oficial|consejo|archidi[oó]cesis|parroquia/i.test(
          [
            sources.get(id)?.type,
            sources.get(id)?.name,
            sources.get(id)?.publisher,
          ].join(' '),
        ),
      ),
    ) *
      4 +
    Number(Boolean(r.upcoming && r.upcoming <= horizonDate)) * 3
  const pool = rows
    .filter((r) => eligible(r) && !omitted.has(r.id))
    .sort(
      (a, b) =>
        score(b) - score(a) ||
        (a.upcoming ?? '9999').localeCompare(b.upcoming ?? '9999') ||
        a.id.localeCompare(b.id),
    )
  const first = Object.entries(quotas).flatMap(([kind, n]) =>
    pool.filter((r) => r.kind === kind).slice(0, (n * size) / 50),
  )
  return [...new Set([...first, ...pool])].slice(0, size).map((r) => r.id)
}
export function inventoryAudit(rows, sources) {
  const groups = new Map()
  for (const s of sources) {
    const key = urlKey(s.url)
    if (key) groups.set(key, [...(groups.get(key) || []), s.id])
  }
  const byKind = Object.fromEntries(
    Object.keys(quotas).map((kind) => {
      const all = rows.filter((r) => r.kind === kind),
        missing = all.filter((r) => !r.linked.length)
      const candidates = missing.filter((r) => r.shared.length)
      return [
        kind,
        {
          rows: all.length,
          missing: missing.length,
          missingWithEndpoints: missing.filter((r) => r.left.id && r.right.id)
            .length,
          candidates: candidates.length,
          published: candidates.filter(published).length,
        },
      ]
    }),
  )
  const reusable = new Map()
  for (const r of rows.filter(eligible))
    for (const id of r.shared) {
      if (!reusable.has(id)) reusable.set(id, [])
      reusable.get(id).push(r.id)
    }
  return {
    sources: sources.length,
    byKind,
    potentialReusableSources: sources
      .filter(
        (s) =>
          (reusable.get(s.id)?.length || 0) > 1 &&
          /oficial|consejo|archidi[oó]cesis|parroquia/i.test(
            [s.type, s.name, s.publisher].join(' '),
          ),
      )
      .map((s) => ({
        id: s.id,
        name: s.name,
        url: s.url,
        relationIds: reusable.get(s.id),
      })),
    withoutUrl: sources.filter((s) => !urlKey(s.url)).map((s) => s.id),
    withoutPublisher: sources.filter((s) => !words(s.publisher)).length,
    withoutDirect: sources.filter((s) => !s.uses.includes('source_links'))
      .length,
    orphanIds: sources.filter((s) => s.uses.length === 0).map((s) => s.id),
    duplicateUrls: Object.fromEntries(
      [...groups].filter(([, ids]) => ids.length > 1),
    ),
  }
}
// A closed grammar for complete assertions. Qualified records always need editorial review.
function explicitAssertion(r, observations) {
  const structures = {
    brotherhood_image: [
      'titular',
      r.right.name,
      ' es titular de ',
      r.left.name,
    ],
    image_authorship: ['author', r.left.name, ' es obra de ', r.right.name],
  }
  const rule = structures[r.kind]
  if (
    !rule ||
    r.role !== rule[0] ||
    Object.entries(r.details).some(
      ([k, v]) => v && /^date_|^certainty$|^role_name$/.test(k),
    )
  )
    return null
  if (
    observations.some((o) => !o.document) ||
    new Set(observations.map((o) => o.document.contentSha256)).size !== 1
  )
    return null
  const heading =
    r.kind === 'brotherhood_image'
      ? 'Titularidad vigente'
      : 'Autoría documentada'
  const phrase = words(rule.slice(1).join(''))
  for (const o of observations) {
    if (!o.official || !o.document || o.document.truncated) continue
    // Exact standalone line, deliberately rejects questions, quotations and qualifications.
    // Unknown preceding/following narrative is not an authoritative structured field.
    const lines = o.document.text.split('\n').map(words).filter(Boolean)
    const statement = lines.find(
      (line, i) => line === phrase + '.' && lines[i - 1] === heading,
    )
    if (
      statement &&
      words(o.document.title)
        .toLowerCase()
        .includes(words(r.left.name).toLowerCase())
    ) {
      return {
        sourceId: o.sourceId,
        hash: o.document.contentSha256,
        relationHash: relationFingerprint(r),
        reviewedAt: o.document.fetchedAt,
        status: 'CONFIRMED',
        quote: statement,
        reason:
          'La ficha oficial identifica el sujeto en su título y declara la relación en una frase completa.',
        origin: 'exact_statement',
      }
    }
  }
  return null
}
// Only independently inspected, version-bound evidence can yield a positive proposal.
export function classify(r, observations, review, parallel = false) {
  const result = (status, reason, extra = {}) => ({ status, reason, ...extra })
  if (r.linked.length)
    return result(
      'ALREADY_LINKED',
      'La relación ya dispone de fuente específica.',
      { existing: r.linked },
    )
  if (!eligible(r))
    return result(
      'REVIEW_REQUIRED',
      'La relación o sus extremos han cambiado de estado o de alcance.',
    )
  if (r.other_edges.length || parallel)
    return result(
      'REVIEW_REQUIRED',
      'Existe otra arista con los mismos extremos. Cotejar rol, periodo y fuente.',
    )
  const readable = observations.filter((o) => o.document)
  if (!readable.length)
    return result(
      'SOURCE_UNAVAILABLE',
      'Ningún original compartido pudo recuperarse en formato legible.',
    )
  review ??= explicitAssertion(r, observations)
  if (review) {
    const o = readable.find(
      (o) =>
        o.sourceId === review.sourceId &&
        o.document.contentSha256 === review.hash,
    )
    const quote = words(review.quote)
    const fingerprint = relationFingerprint(r)
    if (
      !o ||
      !quote ||
      !words(o.document.text).includes(quote) ||
      fingerprint !== review.relationHash ||
      !words(review.reason)
    )
      return result(
        'REVIEW_REQUIRED',
        'La versión de la relación, de la fuente o del pasaje difiere de la revisión.',
      )
    const evidence = {
      sourceId: o.sourceId,
      requestedUrl: o.requestedUrl,
      url: o.document.url,
      hash: review.hash,
      quote,
      method: review.origin || 'editorial_reading',
      relationHash: fingerprint,
      fetchedAt: o.document.fetchedAt,
      reviewedAt: review.reviewedAt,
    }
    if (
      !['CONFIRMED', 'REVIEW_REQUIRED', 'INSUFFICIENT_EVIDENCE'].includes(
        review.status,
      ) ||
      !review.reviewedAt
    )
      throw Error('Revisión documental incompleta.')
    if (
      review.status === 'INSUFFICIENT_EVIDENCE' &&
      (observations.some((x) => !x.document || x.document.truncated) ||
        new Set(readable.map((x) => x.document.contentSha256)).size > 1)
    )
      return result(
        'REVIEW_REQUIRED',
        'Quedan originales o pasajes por valorar.',
        { evidence },
      )
    return result(review.status, review.reason, {
      evidence,
      ...(review.status === 'CONFIRMED'
        ? {
            proposal: {
              source_id: o.sourceId,
              [r.kind + '_id']: r.id,
              scope: 'relation',
              notes: review.reason + ' — ' + quote,
            },
          }
        : {}),
    })
  }
  return result(
    'REVIEW_REQUIRED',
    'Original recuperado. Verificar el rol y sus calificadores en contexto.',
  )
}
export function relationFingerprint(r) {
  // jsonb key order may differ between drivers.
  const sorted = Object.fromEntries(
    Object.entries(r.details).sort(([a], [b]) => a.localeCompare(b)),
  )
  return sha(
    JSON.stringify([r.kind, r.role, r.left, r.right, sorted], (_, value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort())
        : value,
    ),
  )
}

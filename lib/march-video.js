import { MARCH_VIDEOS } from './march-video-registry.js'

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
const YOUTUBE_HOSTS = new Set(['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'])
// Fecha con hora y zona, como la da YouTube. Una fecha suelta se rechaza: es lo
// que se obtendría al copiar la del estreno.
const DATE_TIME_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/

export function normalizeYoutubeId(value) {
  const text = String(value || '').trim()
  if (VIDEO_ID.test(text)) return text
  let url
  try {
    url = new URL(text)
  } catch {
    return ''
  }
  const host = url.hostname.replace(/^www\./, '')
  let id = ''
  if (host === 'youtu.be') id = url.pathname.split('/')[1]
  else if (YOUTUBE_HOSTS.has(host)) {
    id = url.searchParams.get('v') || url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1]
  }
  return VIDEO_ID.test(id || '') ? id : ''
}

// Campos que faltan o no son fiables. Vacío = apto.
export function marchVideoIssues(entry = {}) {
  const issues = []
  for (const field of ['marchId', 'name', 'description', 'channel', 'verifiedOn']) {
    if (!String(entry[field] || '').trim()) issues.push(field)
  }
  if (!VIDEO_ID.test(entry.videoId || '')) issues.push('videoId')
  if (!String(entry.thumbnailUrl || '').startsWith(`https://i.ytimg.com/vi/${entry.videoId}/`)) issues.push('thumbnailUrl')
  if (!DATE_TIME_WITH_ZONE.test(entry.uploadDate || '') || Number.isNaN(Date.parse(entry.uploadDate))) issues.push('uploadDate')
  if (!Number.isInteger(entry.durationSeconds) || entry.durationSeconds < 1) issues.push('durationSeconds')
  return issues
}

export function activeMarchVideoEntry(marchId, registry = MARCH_VIDEOS) {
  const entry = registry.find((item) => item.marchId === marchId)
  return entry?.active && marchVideoIssues(entry).length === 0 ? entry : null
}

// Parte de la clave de caché: cambia al activar o sustituir el vídeo de una ficha.
export function activeMarchVideoKey(slug, registry = MARCH_VIDEOS) {
  const marchId = registry.find((item) => item.slug === slug)?.marchId
  return (marchId && activeMarchVideoEntry(marchId, registry)?.videoId) || ''
}

// candidates: vídeos publicados hoy en la base para ESA marcha.
export function resolveMainMarchVideo(entry, candidates = []) {
  if (!entry) return null
  const match = candidates.find((item) => item.videoId === entry.videoId)
  if (!match) return null
  return {
    videoId: entry.videoId,
    bandId: candidates.find((item) => item.videoId === entry.videoId && item.bandId)?.bandId || '',
    name: entry.name,
    description: entry.description,
    thumbnailUrl: entry.thumbnailUrl,
    uploadDate: entry.uploadDate,
    durationSeconds: entry.durationSeconds,
    channel: entry.channel,
    embedUrl: `https://www.youtube-nocookie.com/embed/${entry.videoId}?rel=0`,
    watchUrl: `https://www.youtube.com/watch?v=${entry.videoId}`,
  }
}

export function listeningsWithoutMainVideo(listenings, video) {
  if (!video) return listenings
  return listenings.filter((item) => normalizeYoutubeId(item.url) !== video.videoId)
}

function isoDuration(seconds) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  return `PT${hours ? `${hours}H` : ''}${minutes ? `${minutes}M` : ''}${rest ? `${rest}S` : ''}`
}

export function marchVideoJsonLd(video, pageUrl) {
  return {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    '@id': `${pageUrl}#video`,
    name: video.name,
    description: video.description,
    thumbnailUrl: [video.thumbnailUrl],
    uploadDate: video.uploadDate,
    duration: isoDuration(video.durationSeconds),
    embedUrl: video.embedUrl,
    url: pageUrl,
    about: { '@id': `${pageUrl}#composition` },
  }
}

export function marchVideoSitemapEntry(video, pageUrl) {
  return {
    url: pageUrl,
    video: {
      thumbnailUrl: video.thumbnailUrl,
      title: video.name,
      description: video.description,
      playerUrl: video.embedUrl,
      durationSeconds: video.durationSeconds,
      publicationDate: video.uploadDate,
    },
  }
}

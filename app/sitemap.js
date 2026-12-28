import { allowAgendaSitemapUrl } from '@/lib/agenda-event-url-policy';
import { hasCrewEventPage } from '@/lib/crew-event-url-policy';
import {
  brotherhoodDirectoryLocalities,
  brotherhoodDirectoryRoutes,
  filterIndexableBrotherhoods,
} from '@/lib/brotherhood-public-index';
import { unstable_cache } from 'next/cache';
import { connection } from 'next/server';
import { PUBLIC_SITEMAP_SEGMENTS, sitemapEntriesForSegment } from '@/lib/seo-sitemap-segments';
import { getBandsDirectory } from '@/lib/supabase/bands';
import { absoluteUrl } from '@/lib/seo';
import { PROGRAMME_DAYS, dayPath } from '@/lib/holy-week-programme';
import { bandDirectoryFacets } from '@/lib/band-directory';
import { agendaMunicipalityRouteSlug } from '@/lib/agenda-cofrade-location';
import { heritageDirectoryLocalities, heritageDirectoryTypes } from '@/lib/heritage-directory';
import { getPublicBandsDirectory } from '@/lib/supabase/bands-directory-public';
import { getHermandadesDirectory } from '@/lib/supabase/brotherhood-directory';
import { getExtraordinaryDirectory } from '@/lib/supabase/extraordinary-directory';
import { getGloryDirectory } from '@/lib/supabase/glory-directory';
import { getGloryOutingsWithOwnPage } from '@/lib/supabase/glory-sitemap';
import { getCrewEventDirectory } from '@/lib/supabase/crew-events';
import { getPublicIndexableEntityEntries } from '@/lib/supabase/public-indexability';
import { getMusicalRepertoires } from '@/lib/supabase/musical-repertoires';
import { getPublicPremiereSitemapEntries } from '@/lib/supabase/public-premieres';
import { getPublicMarchSitemapEntries } from '@/lib/supabase/public-marches';
import { getPublicAgentSitemapEntries } from '@/lib/supabase/public-agents';
import { getRosaryOutings } from '@/lib/supabase/rosary-outings';
import { getImagesDirectory, getStepsDirectory } from '@/lib/supabase/directories';
import { getIndexableBrotherhoodDirectory } from '@/lib/supabase/indexable-brotherhood-directory';
import { getPublicHiloMovements } from '@/lib/supabase/hilo-movements';

export const revalidate = 3600;

const staticEntries = [
  { url: absoluteUrl('/el-hilo-se-mueve'), changeFrequency: 'daily', priority: 0.85 },
  { url: absoluteUrl('/juegos/el-hilo-escondido'), changeFrequency: 'daily', priority: 0.7 },
  { url: absoluteUrl('/via-crucis-sevilla'), changeFrequency: 'yearly', priority: 0.85 },
  {
    url: absoluteUrl('/'),
    changeFrequency: 'daily',
    priority: 1,
  },
  {
    url: absoluteUrl('/directorio'),
    changeFrequency: 'daily',
    priority: 0.95,
  },
  {
    url: absoluteUrl('/hermandades'),
    changeFrequency: 'weekly',
    priority: 0.9,
  },
  {
    url: absoluteUrl('/hermandades/semana-santa'),
    changeFrequency: 'weekly',
    priority: 0.85,
  },
  {
    url: absoluteUrl('/hermandades/gloria'),
    changeFrequency: 'weekly',
    priority: 0.85,
  },
  {
    url: absoluteUrl('/hermandades/sacramentales'),
    changeFrequency: 'weekly',
    priority: 0.85,
  },
  {
    url: absoluteUrl('/hermandades/agrupaciones-parroquiales'),
    changeFrequency: 'weekly',
    priority: 0.85,
  },
  {
    url: absoluteUrl('/imagenes'),
    changeFrequency: 'weekly',
    priority: 0.9,
  },
  {
    url: absoluteUrl('/pasos'),
    changeFrequency: 'weekly',
    priority: 0.9,
  },
  {
    url: absoluteUrl('/bandas'),
    changeFrequency: 'weekly',
    priority: 0.9,
  },
  {
    url: absoluteUrl('/acompanamientos-musicales'),
    changeFrequency: 'daily',
    priority: 0.86,
  },
  {
    url: absoluteUrl('/semana-santa-sevilla-2027'),
    changeFrequency: 'daily',
    priority: 0.95,
  },
  // Una URL por jornada del programa de mano, cada una con su canonical.
  ...PROGRAMME_DAYS.map((day) => ({
    url: absoluteUrl(dayPath(day.id)),
    changeFrequency: 'daily',
    priority: 0.9,
  })),
  {
    url: absoluteUrl('/semana-santa/2027/cambios-musicales'),
    changeFrequency: 'daily',
    priority: 0.9,
  },
  {
    url: absoluteUrl('/crucetas-musicales'),
    changeFrequency: 'weekly',
    priority: 0.86,
  },
  {
    url: absoluteUrl('/marchas'),
    changeFrequency: 'weekly',
    priority: 0.88,
  },
  {
    url: absoluteUrl('/autores'),
    changeFrequency: 'weekly',
    priority: 0.84,
  },
  {
    url: absoluteUrl('/agenda-cofrade'),
    changeFrequency: 'daily',
    priority: 0.92,
  },
  {
    url: absoluteUrl('/agenda-cofrade/hoy'),
    changeFrequency: 'daily',
    priority: 0.91,
  },
  {
    url: absoluteUrl('/agenda-cofrade/manana'),
    changeFrequency: 'daily',
    priority: 0.9,
  },
  {
    url: absoluteUrl('/agenda-cofrade/fin-de-semana'),
    changeFrequency: 'daily',
    priority: 0.9,
  },
  {
    // Especial anual de Adviento y Navidad (24/11/2026).
    url: absoluteUrl('/agenda-cofrade/adviento'),
    changeFrequency: 'daily',
    priority: 0.88,
  },
  {
    url: absoluteUrl('/agenda-cofrade/cuaresma'),
    changeFrequency: 'daily',
    priority: 0.9,
  },
  {
    // Vía crucis de la provincia (#1607): sección de la Agenda enlazada desde Cuaresma.
    url: absoluteUrl('/agenda-cofrade/via-crucis'),
    changeFrequency: 'daily',
    priority: 0.85,
  },
  {
    // Páginas por tipo de acto (29/11/2026): padre de las fichas de rosarios.
    url: absoluteUrl('/agenda-cofrade/rosarios'),
    changeFrequency: 'daily',
    priority: 0.86,
  },
  {
    url: absoluteUrl('/agenda-cofrade/besamanos'),
    changeFrequency: 'daily',
    priority: 0.86,
  },
  {
    // Ruta anual de besamanos de la Inmaculada (29/11/2026).
    url: absoluteUrl('/agenda-cofrade/besamanos-inmaculada'),
    changeFrequency: 'daily',
    priority: 0.86,
  },
  {
    url: absoluteUrl('/agenda-cofrade/besamanos-esperanza'),
    changeFrequency: 'daily',
    priority: 0.86,
  },
  {
    url: absoluteUrl('/extraordinarias'),
    changeFrequency: 'daily',
    priority: 0.9,
  },
  {
    url: absoluteUrl('/igualas-y-ensayos'),
    changeFrequency: 'daily',
    priority: 0.9,
  },
  {
    url: absoluteUrl('/procesiones-de-gloria'),
    changeFrequency: 'daily',
    priority: 0.88,
  },
  {
    url: absoluteUrl('/pregon-de-las-glorias'),
    changeFrequency: 'monthly',
    priority: 0.72,
  },
  {
    url: absoluteUrl('/virgenes-coronadas'),
    changeFrequency: 'monthly',
    priority: 0.78,
  },
  {
    url: absoluteUrl('/pregunta'),
    changeFrequency: 'monthly',
    priority: 0.7,
  },
  {
    url: absoluteUrl('/aviso-legal'),
    changeFrequency: 'yearly',
    priority: 0.2,
  },
  {
    url: absoluteUrl('/privacidad'),
    changeFrequency: 'yearly',
    priority: 0.2,
  },
  {
    url: absoluteUrl('/cookies'),
    changeFrequency: 'yearly',
    priority: 0.2,
  },
];

const entitySitemapConfig = {
  brotherhood: { segment: 'hermandades', changeFrequency: 'weekly', priority: 0.8 },
  band: { segment: 'bandas', changeFrequency: 'weekly', priority: 0.8 },
  image: { segment: 'imagenes', changeFrequency: 'monthly', priority: 0.7 },
  step: { segment: 'pasos', changeFrequency: 'monthly', priority: 0.7 },
};

const segmentHubPaths = {
  hermandades: '/hermandades',
  bandas: '/bandas',
  imagenes: '/imagenes',
  pasos: '/pasos',
  marchas: '/marchas',
  autores: '/autores',
  crucetas: '/crucetas-musicales',
  agenda: '/agenda-cofrade',
};

function latestEntryModified(entries = []) {
  return entries.reduce((latest, entry) => {
    const current = validLastModified(entry.lastModified);
    if (!current) return latest;
    return !latest || current > latest ? current : latest;
  }, null);
}

function refreshSegmentHubLastModified(entries, segment) {
  const hubPath = segmentHubPaths[segment];
  if (!hubPath) return entries;

  const hubUrl = absoluteUrl(hubPath);
  const latest = latestEntryModified(entries.filter((entry) => entry.url !== hubUrl));
  if (!latest) return entries;

  return entries.map((entry) => (
    entry.url === hubUrl
      ? { ...entry, lastModified: latest }
      : entry
  ));
}

function validLastModified(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function entityEntries(items) {
  return items.flatMap((item) => {
    const config = entitySitemapConfig[item.entityType];
    if (!config || !item.slug) return [];
    const lastModified = validLastModified(item.updatedAt);
    return [{
      url: absoluteUrl(`/${config.segment}/${item.slug}`),
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: config.changeFrequency,
      priority: config.priority,
    }];
  });
}

function directoryEntries(brotherhoods) {
  return brotherhoodDirectoryRoutes(brotherhoods).map((route) => ({
    url: absoluteUrl(route.href),
    changeFrequency: 'weekly',
    priority: 0.72,
  }));
}

function brotherhoodLocalityEntries(brotherhoods) {
  return brotherhoodDirectoryLocalities(brotherhoods).map((locality) => ({
    url: absoluteUrl(locality.href),
    changeFrequency: 'weekly',
    priority: 0.76,
  }));
}

function bandDirectoryEntries(bands) {
  const facets = bandDirectoryFacets(bands);
  return [...facets.types, ...facets.municipalities].map((facet) => ({
    url: absoluteUrl(facet.href),
    changeFrequency: 'weekly',
    priority: 0.72,
  }));
}

function heritageDirectoryEntries(images, steps) {
  return [
    ...heritageDirectoryTypes(images, 'imagenes'),
    ...heritageDirectoryTypes(steps, 'pasos'),
    ...heritageDirectoryLocalities(images, 'imagenes'),
    ...heritageDirectoryLocalities(steps, 'pasos'),
  ].map((facet) => ({
    url: absoluteUrl(facet.href),
    changeFrequency: 'monthly',
    priority: 0.7,
  }));
}

function extraordinaryEntries(outings) {
  return outings
    .filter((outing) => Boolean(outing.slug))
    .map((outing) => ({
      url: absoluteUrl(`/extraordinarias/${outing.slug}`),
      changeFrequency: outing.isUpcoming ? 'daily' : 'monthly',
      priority: outing.isUpcoming ? 0.82 : 0.68,
    }));
}

function gloryEntries(outings) {
  return outings
    .filter((outing) => Boolean(outing.detailHref))
    .map((outing) => ({
      url: absoluteUrl(outing.detailHref),
      changeFrequency: outing.isUpcoming ? 'daily' : 'monthly',
      priority: outing.isUpcoming ? 0.8 : 0.66,
    }));
}

function agendaMunicipalityEntries(groups = []) {
  const slugs = new Set()
  for (const items of groups) {
    for (const item of items || []) {
      const slug = agendaMunicipalityRouteSlug(item.municipality || item.municipality_name || item.localidad || '')
      if (slug) slugs.add(slug)
    }
  }
  return [...slugs].map((slug) => ({
    url: absoluteUrl(`/agenda-cofrade/localidad/${slug}`),
    changeFrequency: 'daily',
    priority: 0.78,
  }))
}

function crewEventEntries(events) {
  return events
    // New convocatorias live as cards in the calendar (#anchor), not as pages.
    .filter((event) => hasCrewEventPage(event.detailHref))
    .map((event) => ({
      url: absoluteUrl(event.detailHref),
      ...(validLastModified(event.updatedAt) ? { lastModified: validLastModified(event.updatedAt) } : {}),
      changeFrequency: event.isUpcoming ? 'daily' : 'monthly',
      priority: event.isUpcoming ? 0.82 : 0.66,
    }));
}

function musicalRepertoireEntries(repertoires) {
  return repertoires.flatMap((repertoire) => [
    {
      url: absoluteUrl(repertoire.href),
      changeFrequency: 'monthly',
      priority: 0.72,
    },
    ...repertoire.entries
      .filter((entry) => entry.marchHref)
      .map((entry) => ({
        url: absoluteUrl(entry.marchHref),
        changeFrequency: 'monthly',
        priority: 0.66,
      })),
  ]);
}

function marchEntries(marches) {
  return marches.map((march) => {
    const lastModified = validLastModified(march.updatedAt);
    return {
      url: absoluteUrl(`/marchas/${march.slug}`),
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: 'monthly',
      priority: 0.66,
    };
  });
}

function authorEntries(authors) {
  return authors.map((author) => {
    const lastModified = validLastModified(author.updatedAt);
    return {
      url: absoluteUrl(`/autores/${author.slug}`),
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: 'monthly',
      priority: 0.64,
    };
  });
}

function rosaryEntries(outings) {
  return outings
    .filter((outing) => Boolean(outing.detailHref))
    .map((outing) => ({
      url: absoluteUrl(outing.detailHref),
      ...(validLastModified(outing.updatedAt) ? { lastModified: validLastModified(outing.updatedAt) } : {}),
      changeFrequency: outing.isUpcoming ? 'daily' : 'monthly',
      priority: outing.isUpcoming ? 0.82 : 0.64,
    }));
}

// Each cache entry owns one family. Do not load the full graph before filtering.
async function buildPublicSitemapSegmentEntries(segment) {
  const strict = { throwOnError: true };
  const entries = [...sitemapEntriesForSegment(staticEntries, segment)];

  if (segment === 'hermandades') {
    const brotherhoodDirectory = await getHermandadesDirectory(strict);
    // Child sources are part of the existing brotherhood indexability contract.
    const imageDirectory = await getImagesDirectory(strict);
    const stepDirectory = await getStepsDirectory(strict);
    const indexableEntities = await getPublicIndexableEntityEntries({
      brotherhoods: brotherhoodDirectory, bandDirectory: [],
      images: imageDirectory, steps: stepDirectory,
    });
    const indexableBrotherhoods = filterIndexableBrotherhoods(brotherhoodDirectory, indexableEntities);
    entries.push(...entityEntries(indexableEntities),
      ...directoryEntries(indexableBrotherhoods), ...brotherhoodLocalityEntries(indexableBrotherhoods));
  } else if (segment === 'bandas') {
    const bandDirectory = await getPublicBandsDirectory(strict);
    const bands = await getBandsDirectory(strict);
    const indexableEntities = await getPublicIndexableEntityEntries({
      bandDirectory: bands, images: [], steps: [],
    });
    entries.push(...entityEntries(indexableEntities), ...bandDirectoryEntries(bandDirectory));
  } else if (segment === 'imagenes' || segment === 'pasos') {
    const imageDirectory = segment === 'imagenes' ? await getImagesDirectory(strict) : [];
    const stepDirectory = segment === 'pasos' ? await getStepsDirectory(strict) : [];
    const indexableEntities = await getPublicIndexableEntityEntries({
      bandDirectory: [], images: imageDirectory, steps: stepDirectory,
    });
    entries.push(...entityEntries(indexableEntities), ...heritageDirectoryEntries(imageDirectory, stepDirectory));
  } else if (segment === 'agenda') {
    // Sequence the source groups to avoid multiplying their internal fan-out.
    const extraordinaryOutings = await getExtraordinaryDirectory(strict);
    const gloryOutings = await getGloryOutingsWithOwnPage(await getGloryDirectory(strict));
    const crewEvents = await getCrewEventDirectory(strict);
    const rosaryOutings = await getRosaryOutings(strict);

    // Municipality hubs are evergreen territorial pages: they remain useful even
    // when a locality has no active event this week. Reuse the same indexable
    // brotherhood contract as /hermandades/localidad/[localidad] so the sitemap
    // never manufactures thin or non-public municipal hubs.
    const indexableBrotherhoods = await getIndexableBrotherhoodDirectory();

    entries.push(...extraordinaryEntries(extraordinaryOutings), ...gloryEntries(gloryOutings),
      ...crewEventEntries(crewEvents), ...rosaryEntries(rosaryOutings),
      // Only localities anchored by an indexable Hermandad: a hub that exists
      // just because of dated events (past or upcoming) is not evergreen and
      // answers 404 once those events are gone.
      ...agendaMunicipalityEntries([indexableBrotherhoods]));
  } else if (segment === 'crucetas') {
    const musicalRepertoires = await getMusicalRepertoires(strict);
    entries.push(...musicalRepertoireEntries(musicalRepertoires));
  } else if (segment === 'estrenos') {
    const years = await getPublicPremiereSitemapEntries();
    entries.push(...years.map(({ year, updatedAt }) => ({
      url: absoluteUrl('/estrenos-musicales/' + year),
      ...(validLastModified(updatedAt) ? { lastModified: validLastModified(updatedAt) } : {}),
      changeFrequency: 'weekly', priority: 0.8,
    })));
  } else if (segment === 'marchas') {
    const marches = await getPublicMarchSitemapEntries();
    // The paginated canonical reader covers every published march, including
    // those referenced by a repertoire, without loading repertoire relations.
    entries.push(...marchEntries(marches));
  } else if (segment === 'autores') {
    const authors = await getPublicAgentSitemapEntries();
    entries.push(...authorEntries(authors));
  }

  const uniqueEntries = [...new Map(sitemapEntriesForSegment(entries, segment)
    .filter((entry) => allowAgendaSitemapUrl(entry.url))
    .map((entry) => [entry.url, entry])).values()];

  return refreshSegmentHubLastModified(uniqueEntries, segment);
}

// 15 minutos, como /sitemaps/[family] (revalidate 900): con una hora, una ficha
// recién publicada tardaba hasta 60 minutos en aparecer en su sitemap de familia
// (Hermandad del Prado, 14/10/2026) aunque la ruta se regenerase cada 15.
const getCachedPublicSitemapSegmentEntries = unstable_cache(
  buildPublicSitemapSegmentEntries,
  ['hilo-cofrade-public-sitemap-family-v4'],
  { revalidate: 900, tags: ['seo-sitemap'] }
);

// Noticias de El Hilo se mueve (una página por noticia). Si la lectura falla, el
// sitemap general sigue saliendo con sus hubs estáticos.
async function hiloArticleEntries() {
  try {
    const items = await getPublicHiloMovements();
    return items.map((item) => ({
      url: absoluteUrl(item.href),
      ...(validLastModified(item.documentedOn) ? { lastModified: validLastModified(item.documentedOn) } : {}),
      changeFrequency: 'monthly',
      priority: 0.7,
    }));
  } catch (error) {
    console.error('[Hilo Cofrade] Noticias fuera del sitemap temporalmente', error instanceof Error ? error.message : String(error));
    return [];
  }
}

// Coalesce simultaneous requests in the same process; failures are never kept.
const pendingSegments = new Map();
export async function getPublicSitemapSegmentEntries(segment) {
  if (!PUBLIC_SITEMAP_SEGMENTS.includes(segment)) return null;
  // Static hubs have no database cost and must reflect new releases immediately.
  // Do not reuse the persistent v3 cache for these URLs: a deployment can keep
  // serving an older /sitemaps/general.xml after a new hub has gone live.
  if (segment === 'general') {
    return [...new Map([...sitemapEntriesForSegment(staticEntries, segment), ...await hiloArticleEntries()]
      .filter((entry) => allowAgendaSitemapUrl(entry.url))
      .map((entry) => [entry.url, entry])).values()];
  }
  if (!pendingSegments.has(segment)) {
    const pending = getCachedPublicSitemapSegmentEntries(segment)
      .finally(() => pendingSegments.delete(segment));
    pendingSegments.set(segment, pending);
  }
  return pendingSegments.get(segment);
}

export async function getPublicSitemapEntries() {
  const entries = [];
  for (const segment of PUBLIC_SITEMAP_SEGMENTS) {
    entries.push(...await getPublicSitemapSegmentEntries(segment));
  }
  return [...new Map(entries.map((entry) => [entry.url, entry])).values()];
}

async function sitemap() {
  // Production data must not determine whether the application can build.
  await connection();
  return getPublicSitemapEntries();
}

export default sitemap;

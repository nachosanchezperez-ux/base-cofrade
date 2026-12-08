import { unifiedAuthorRedirects } from './lib/unified-author-redirects.mjs'
import { preservedAgendaRedirectRules } from './lib/agenda-preserved-redirects.js'

/** @type {import('next').NextConfig} */
const nextConfig = {
  // La imagen para estados de una salida se genera bajo demanda y lee las
  // tipografías de assets/og-fonts.
  outputFileTracingIncludes: {
    '/salidas/[id]/estado': ['./assets/og-fonts/*.ttf'],
    // Tarjeta del especial de la Esperanza: se regenera cada hora (ISR).
    '/agenda-cofrade/besamanos-esperanza/opengraph-image': ['./assets/og-fonts/*.ttf'],
    '/agenda-cofrade/besamanos-esperanza/twitter-image': ['./assets/og-fonts/*.ttf'],
  },
  experimental: {
    staticGenerationRetryCount: 1,
    staticGenerationMaxConcurrency: 1,
    staticGenerationMinPagesPerWorker: 50,
    serverActions: {
      bodySizeLimit: '12mb',
    },
  },
  async redirects() {
    return [
      {
        // Duplicate brotherhood created with the October 2026 rosary.
        // Keep the established ficha and preserve the old URL.
        source: '/hermandades/hermandad-de-la-milagrosa-sevilla',
        destination: '/hermandades/la-milagrosa-sevilla',
        permanent: true,
      },
      {
        // Duplicate record of the same march (Pablo Ojeda), merged on 13/10/2026:
        // its only repertoire entry now points to the canonical ficha.
        source: '/marchas/tu-eres-orgullo-nuestro-pueblo-pablo-ojeda',
        destination: '/marchas/tu-eres-el-orgullo-de-nuestro-pueblo-pablo-ojeda',
        permanent: true,
      },
      {
        // Legacy facet slug; bands-directory-public already folds it into
        // «Cornetas y Tambores», whose public facet is /bandas/tipo/cornetas-y-tambores.
        source: '/bandas/tipo/banda-de-cornetas-y-tambores',
        destination: '/bandas/tipo/cornetas-y-tambores',
        permanent: true,
      },
      {
        source: '/bandas/escolania-salesiana-capilla-musical-maria-auxiliadora',
        destination: '/bandas/escolania-salesiana-maria-auxiliadora-sevilla',
        permanent: true,
      },
      {
        source: '/bandas/banda-musica-maria-santisima-victoria-cigarreras',
        destination: '/bandas/banda-musica-maria-santisima-victoria-las-cigarreras',
        permanent: true,
      },
      {
        source: '/extraordinarias/padre-pio-divina-gracia-salida-extraordinaria-2026-10-11',
        destination: '/extraordinarias/sevilla-divina-gracia-2026',
        permanent: true,
      },
      {
        source: '/hermandades/hermandad-san-esteban-sevilla',
        destination: '/hermandades/san-esteban',
        permanent: true,
      },
      {
        source: '/hermandades/hermandad-de-san-benito',
        destination: '/hermandades/san-benito',
        permanent: true,
      },
      {
        source: '/imagenes/nuestra-senora-santa-maria-aguas-santas-coronada-villaverde',
        destination: '/imagenes/nuestra-senora-aguas-santas-villaverde-del-rio',
        permanent: true,
      },
      ...unifiedAuthorRedirects(),
      // URL conservadas de la Agenda que su ruta ya no sirve (lib/agenda-preserved-redirects.js).
      ...preservedAgendaRedirectRules(),
    ]
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
      {
        protocol: 'https',
        hostname: 'upload.wikimedia.org',
        pathname: '/wikipedia/commons/**',
      },
      {
        protocol: 'https',
        hostname: 'www.amencarnacion.com',
        pathname: '/wp-content/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'www.hermandadlosnegritos.org',
        pathname: '/prueba/wp-content/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'hermandaddesanbenito.net',
        pathname: '/wp-content/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'noticiasdoloresdelcerro.wordpress.com',
        pathname: '/wp-content/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'pasionporlamusicacofrade.wordpress.com',
        pathname: '/wp-content/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'cdn.palbincdn.com',
        pathname: '/users/**',
      },
      {
        protocol: 'https',
        hostname: 'lascigarreras.net',
        pathname: '/wp-content/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'www.virgendelosreyes.es',
        pathname: '/wp-content/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'www.bandacruzroja.es',
        pathname: '/wp-content/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'municipaldemairena.com',
        pathname: '/wp-content/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'presentaciondoshermanas.com',
        pathname: '/wp-content/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'm.media-amazon.com',
        pathname: '/images/**',
      },
      {
        protocol: 'https',
        hostname: 'coverartarchive.org',
        pathname: '/release/**',
      },
      {
        protocol: 'https',
        hostname: 'image-cdn-ak.spotifycdn.com',
        pathname: '/image/**',
      },
      {
        protocol: 'https',
        hostname: 'image-cdn-fa.spotifycdn.com',
        pathname: '/image/**',
      },
      {
        protocol: 'https',
        hostname: 'i.scdn.co',
        pathname: '/image/**',
      },
      {
        protocol: 'https',
        hostname: 'is1-ssl.mzstatic.com',
        pathname: '/image/thumb/**',
      },
      {
        protocol: 'https',
        hostname: 'i.ibb.co',
        pathname: '/**',
      },
    ],
  },
}

export default nextConfig

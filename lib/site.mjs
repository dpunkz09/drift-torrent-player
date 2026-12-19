import { readPort } from './port.mjs'

// Use a build-time origin, never the request host, search terms or stream IDs.
export function siteConfig(value, production) {
  const raw = value?.trim()
  const origin = new URL(raw || 'http://127.0.0.1:' + readPort(process.env.PORT))
  if (
    !['https:', 'http:'].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  ) {
    throw new Error('SITE_URL must be an HTTP(S) origin with no credentials, query, path or fragment.')
  }
  const host = origin.hostname.replace(/\.$/, '')
  const local =
    !host.includes('.') ||
    /(^|\.)(localhost|local|internal)$/.test(host) ||
    /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
    host.startsWith('[')
  return { origin, indexable: Boolean(raw && production && !local) }
}

export const { origin, indexable } = siteConfig(
  process.env.SITE_URL,
  process.env.NODE_ENV === 'production',
)
export const absolute = (path) => new URL(path, origin).href

export const pages = {
  home: {
    path: '/',
    title: 'Drift – Torrent Video Player for Magnet Links',
    description:
      'Watch and download torrent videos with Drift. Paste a magnet link or search by title, choose a video, add subtitles and save a copy for offline viewing.',
  },
  guide: {
    path: '/guide',
    title: 'How to Watch and Download Videos | Drift Player Guide',
    description:
      'Learn to find a video, open a magnet link, save a video for offline viewing, use subtitles and fix common playback issues in Drift.',
  },
}

export function metadataFor(key) {
  const { path, title, description } = pages[key]
  const url = absolute(path)
  const images = [
    {
      url: absolute('/opengraph-image'),
      width: 1200,
      height: 630,
      alt: 'Drift torrent video player over a mountain sunset',
      type: 'image/png',
    },
  ]
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName: 'Drift', url, locale: 'en_US', title, description, images },
    twitter: { card: 'summary_large_image', title, description, images },
  }
}

export function structuredData(key) {
  const { path, title, description } = pages[key]
  const url = absolute(path)
  const site = absolute('/#website')
  const app = absolute('/#player')
  const crumbs = absolute(path + '#breadcrumbs')
  const graph = [
    { '@type': 'WebSite', '@id': site, name: 'Drift', url: absolute('/'), inLanguage: 'en' },
    {
      '@type': 'WebPage',
      '@id': url,
      name: title,
      description,
      url,
      inLanguage: 'en',
      isPartOf: { '@id': site },
      ...(key === 'home' ? { mainEntity: { '@id': app } } : { breadcrumb: { '@id': crumbs } }),
    },
    key === 'home'
      ? {
          '@type': 'WebApplication',
          '@id': app,
          name: 'Drift',
          url,
          description,
          applicationCategory: 'MultimediaApplication',
          operatingSystem: 'Windows, macOS, Linux',
          image: absolute('/opengraph-image'),
          featureList: [
            'Magnet link playback',
            'Video torrent search',
            'WebVTT subtitles',
            'Playback speed controls',
            'Background downloads',
            'Pause and resume downloads',
          ],
        }
      : {
          '@type': 'BreadcrumbList',
          '@id': crumbs,
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Drift', item: absolute('/') },
            { '@type': 'ListItem', position: 2, name: 'Player guide', item: url },
          ],
        },
  ]
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')
}

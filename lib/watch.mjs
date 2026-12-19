import { detailById } from './apibay.mjs'
import { magnetFor } from './magnet.mjs'
import { absolute } from './site.mjs'

// Only recognize direct HTTPS images on known artwork hosts. We never fetch
// uploader-supplied resources in the Next.js process.
const posterHosts = new Set([
  'zupimages.net',
  'www.zupimages.net',
  'i.ibb.co',
  'i.imgur.com',
  'image.tmdb.org',
  'i.postimg.cc',
  'm.media-amazon.com',
  'imgpile.com',
])

function artwork(text) {
  for (const link of text.match(/https:\/\/[^\s<>"'\[\]]{1,2048}/gi) || []) {
    if (!URL.canParse(link)) continue
    const url = new URL(link)
    if (url.username || url.password || url.port || !posterHosts.has(url.hostname)) continue
    if (!/\.(?:jpg|jpeg|png|webp)$/i.test(url.pathname)) continue
    if (/(?:preview|screens?(?:hots?)?|thumbs?|contact[-_.]?sheet)/i.test(url.pathname)) continue
    url.hash = ''
    return url.href
  }
  return ''
}

function plain(text) {
  return text
    .replace(/<[^>\n]{0,512}>|\[\/?(?:url|img|b|i|quote|color|size|center)(?:=[^\]\n]{0,512})?\]/gi, ' ')
    .replace(/(?:https?:\/\/|www\.|magnet:\?)[^\s]+/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#(?:39|x27);/gi, "'")
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function shorten(text, length) {
  if (text.length <= length) return text
  const cut = text.slice(0, length - 1).toWellFormed()
  const space = cut.lastIndexOf(' ')
  return (space > length * 0.7 ? cut.slice(0, space) : cut).trimEnd() + '…'
}

function release(name) {
  const label = plain(name)
    .replace(/[._]+/g, ' ')
    .replace(/^\[[^\]]{1,48}\]\s*/, '')
    .trim()
  const quality = /\b(2160p|1440p|1080[pi]|720p|576p|480p|4k)\b/i.exec(label)
  const codec = /\b(hevc|av1|x26[45]|h[ .]?26[45]|avc)\b/i.exec(label)
  const tags =
    /\b(?:2160p|1440p|1080[pi]|720p|576p|480p|4k|web[ -]?(?:dl|rip)|blu[ -]?ray|b[rd]rip|hdtv|dvd(?:rip)?|hevc|x26[45]|h[ .]?26[45]|av1|aac|remux|mkv|mp4)\b/i
  const core = label.split(tags)[0].trim()
  // Keep a numeric title such as "1917" and strip only a trailing release year.
  const yearMatch = [...core.matchAll(/\b(?:19|20)\d{2}\b/g)]
    .reverse()
    .find((m) => /[\p{L}\p{N}]/u.test(core.slice(0, m.index)))
  const year = yearMatch?.[0] || ''
  const title = (year ? core.slice(0, yearMatch.index) : core).replace(/[\s|([{\-–:]+$/g, '').trim()
  return {
    title: shorten(title || core || label || 'Untitled video', 120),
    year,
    quality: quality?.[0].toLowerCase().replace('4k', '4K') || '',
    codec: codec?.[0].toUpperCase() || '',
    episode: /\bS\d{1,3}E\d{1,4}\b/i.test(label),
  }
}

function synopsis(text, name, title) {
  const candidates = []
  let nextIsPlot = false
  for (const raw of text.split(/\r?\n/)) {
    const line = plain(raw)
    if (!line || line === name || line === title) continue
    const marked =
      /^(?:plot(?: summary)?|description|storyline|synopsis|overview|summary)\b\s*[:.\-–]*\s*/i
    const value = line.replace(marked, '')
    if (!value) {
      nextIsPlot = true
      continue
    }
    if (
      /^(?:codec|audio|video|format|frame rate|image size|duration|bitrate|total duration|average bit|aspect ratio|subtitle|encoded|language|resolution|file size|color |pixel format|screenshots?|imdb|source|uploaded|release date|genre|director|cast)\b/i.test(
        value,
      )
    )
      continue
    if (
      /^[^\p{L}]+$/u.test(value) ||
      /(?:\burn:btih:|\b[0-9a-f]{40}\b|\b(?:1080p|720p|2160p|x265|x264)\b)/i.test(value)
    )
      continue
    if (nextIsPlot || value !== line) return shorten(value, 1000)
    if (value.length >= 18 && !/^[^:]{1,28}:\s/.test(value)) candidates.push(value)
  }
  return shorten(candidates.sort((a, b) => b.length - a.length)[0] || '', 1000)
}

export function watchInfo(entry) {
  const fields = release(entry.name)
  const movie = fields.title + (fields.year ? ' (' + fields.year + ')' : '')
  const description =
    synopsis(entry.descr, entry.name, fields.title) ||
    'Watch ' +
      movie +
      (fields.quality ? ' in ' + fields.quality : '') +
      ' with Drift. Choose a file, add subtitles or download the video to watch offline.'
  return {
    ...fields,
    id: entry.id,
    movie,
    description,
    poster: artwork(entry.descr),
    release: entry.name,
    imdb: entry.imdb,
    seeders: entry.seeders,
    leechers: entry.leechers,
    size: entry.size,
    files: entry.num_files,
    magnet: magnetFor(entry),
  }
}

export async function loadWatch(id, fetcher = fetch) {
  const response = await detailById(id, fetcher)
  const data = await response.json()
  if (!response.ok) return { status: response.status, error: data.error, watch: null }
  return { status: 200, error: '', watch: watchInfo(data.entry) }
}

export function watchMetadata(watch) {
  const title = 'Watch ' + watch.movie + (watch.quality ? ' in ' + watch.quality : '') + ' | Drift'
  const description = shorten(watch.description, 165)
  const url = absolute('/watch/' + watch.id)
  const images = watch.poster
    ? [{ url: watch.poster, alt: watch.movie + ' poster' }]
    : [{ url: absolute('/opengraph-image'), width: 1200, height: 630, alt: 'Drift video player' }]
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: watch.episode ? 'video.episode' : 'video.movie',
      title,
      description,
      url,
      siteName: 'Drift',
      images,
    },
    twitter: { card: 'summary_large_image', title, description, images },
  }
}

export function watchSchema(watch) {
  const url = absolute('/watch/' + watch.id)
  const film = url + '#video'
  const image = watch.poster || absolute('/opengraph-image')
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: watch.movie,
        description: watch.description,
        isPartOf: {
          '@type': 'WebSite',
          '@id': absolute('/#website'),
          name: 'Drift',
          url: absolute('/'),
        },
        mainEntity: { '@id': film },
        image,
      },
      {
        '@type': watch.episode ? 'TVEpisode' : 'Movie',
        '@id': film,
        name: watch.title,
        description: watch.description,
        image,
        ...(watch.imdb && { sameAs: 'https://www.imdb.com/title/' + watch.imdb + '/' }),
      },
    ],
  }).replace(/</g, '\\u003c')
}

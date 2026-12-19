import assert from 'node:assert/strict'
import { test } from 'node:test'
import { absolute } from '../lib/site.mjs'
import { readPort } from '../lib/port.mjs'
import { loadWatch, watchInfo, watchMetadata, watchSchema } from '../lib/watch.mjs'

const poster = 'https://www.zupimages.net/up/26/46/dzmt.jpg'
const plot = 'Two friends return to an old mountain cabin and discover an unfinished map of the valley.'
const row = {
  id: '85006293',
  name: 'No One Leaves 2026 1080p WEB-DL HEVC x265 BONE',
  info_hash: 'c4'.repeat(20),
  imdb: 'tt47629847',
  category: 207,
  size: 1051492861,
  num_files: 1,
  seeders: 42,
  leechers: 7,
  descr: [
    poster,
    '',
    'No One Leaves 2026 1080p WEB-DL HEVC x265 BONE',
    '==========',
    'Video',
    'Codec 4CC:\t HEVC',
    'Image Size: 1920 x 1080',
    'Audio (1 active track)',
    'Channels: Stereo',
    'https://www.imdb.com/title/tt47629847/',
    '',
    plot,
    '',
    'https://i.ibb.co/xS822r8h/video-preview.jpg',
  ].join('\r\n'),
}

test('a watch ID uses the details endpoint and produces a validated magnet and movie', async () => {
  let calls = 0
  const { watch, status } = await loadWatch(row.id, (url, options) => {
    calls++
    assert.equal(url, 'https://apibay.org/t.php?id=85006293')
    assert.equal(options.headers.Referer, 'https://thepiratebay.org/')
    return Response.json({ ...row, id: Number(row.id) })
  })
  assert.equal(calls, 1)
  assert.equal(status, 200)
  assert.equal(watch.movie, 'No One Leaves (2026)')
  assert.equal(watch.description, plot)
  assert.equal(watch.poster, poster)
  assert.equal(watch.quality, '1080p')
  assert.equal(watch.codec, 'HEVC')
  assert.equal(new URL(watch.magnet).searchParams.get('xt'), 'urn:btih:' + row.info_hash.toUpperCase())
})

test('watch metadata, schema and poster all identify the same movie and URL', () => {
  const info = watchInfo(row)
  const meta = watchMetadata(info)
  assert.equal(meta.title, 'Watch No One Leaves (2026) in 1080p | Drift')
  assert.equal(meta.description, plot)
  assert.equal(meta.alternates.canonical, absolute('/watch/' + row.id))
  assert.equal(meta.openGraph.url, meta.alternates.canonical)
  assert.equal(meta.openGraph.images[0].url, poster)
  assert.deepEqual(meta.twitter.images, meta.openGraph.images)
  const [page, film] = JSON.parse(watchSchema(info))['@graph']
  assert.equal(page.url, meta.alternates.canonical)
  assert.equal(page.mainEntity['@id'], film['@id'])
  assert.equal(film['@type'], 'Movie')
  assert.equal(film.image, poster)
  assert.equal(film.description, plot)
  assert.equal(film.sameAs, 'https://www.imdb.com/title/tt47629847/')
  assert(!JSON.stringify(meta).includes(row.info_hash))
  assert(!watchSchema(info).includes('magnet:'))
})

test('invalid IDs do not request data and errors never yield a playable record', async () => {
  let calls = 0
  for (const id of ['0', '01', '-42', '4&name=x', 'fake', '1234567890123456']) {
    const result = await loadWatch(id, () => {
      calls++
      return Response.json(row)
    })
    assert.equal(result.status, 400)
    assert.equal(result.watch, null)
  }
  assert.equal(calls, 0)
  for (const record of [
    { ...row, id: 10 },
    { ...row, info_hash: '0'.repeat(40) },
  ]) {
    assert.equal((await loadWatch(row.id, () => Response.json(record))).status, 404)
  }
  const failed = await loadWatch(row.id, () => new Response('', { status: 429 }))
  assert.equal(failed.status, 429)
  assert.equal(failed.watch, null)
})

test('video descriptions skip previews and untrusted poster URLs', () => {
  for (const value of [
    'http://i.ibb.co/poster.png',
    'https://127.0.0.1/banner.jpg',
    'https://i.imgur.com.example.org/cover.jpg',
    'https://abc:password@i.imgur.com/cover.jpg',
    'https://i.imgur.com/poster.svg',
    'https://i.ibb.co/preview.jpg',
    '',
  ]) {
    const info = watchInfo({ ...row, descr: value })
    assert.equal(info.poster, '')
    assert.match(info.description, /Watch No One Leaves/)
    assert.equal(watchMetadata(info).openGraph.images[0].url, absolute('/opengraph-image'))
  }
  const image = 'https://image.tmdb.org/t/p/original/abc.webp'
  assert.equal(watchInfo({ ...row, descr: '[img]' + image + '[/img]\nOverview: ' + plot }).poster, image)
})

test('numeric titles, plot labels and episode names survive release cleanup', () => {
  const info = watchInfo({ ...row, name: '1917.2019.2160p.BluRay.x265', descr: 'Plot:\n' + plot })
  assert.equal(info.movie, '1917 (2019)')
  assert.equal(info.description, plot)
  const ep = watchInfo({
    ...row,
    name: 'Night.Shift.S01E02.720p.WEBRip',
    descr: 'Synopsis: A long night.',
  })
  assert.equal(ep.title, 'Night Shift S01E02')
  assert.equal(ep.description, 'A long night.')
  assert.equal(watchMetadata(ep).openGraph.type, 'video.episode')
})

test('description length is bounded and JSON-LD cannot close the script tag', () => {
  const info = watchInfo({ ...row, descr: 'Overview: ' + plot.repeat(30) })
  assert(watchMetadata(info).description.length <= 165)
  const schema = watchSchema({ ...info, title: 'X</script><script>Y' })
  assert(!schema.includes('<'))
  assert.equal(JSON.parse(schema)['@graph'][1].name, 'X</script><script>Y')
})

test('ports default to 3000 and must be base-ten integers in the TCP port range', () => {
  assert.equal(readPort(undefined), 3000)
  assert.equal(readPort(' 4192 '), 4192)
  assert.equal(readPort('65535'), 65535)
  for (const port of ['0', '-4', '81.2', '65536', '8000x', '0x40'])
    assert.throws(() => readPort(port), /PORT/)
})

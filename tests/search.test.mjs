import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET } from '../app/api/search/route.ts'
import { catalog } from '../lib/apibay.mjs'
import { magnetFor, parseMagnet } from '../lib/magnet.mjs'
import { listingId } from '../lib/search-input.mjs'

const row = {
  id: '85006293',
  name: 'Sample film & credits (2026) + 1080p',
  info_hash: 'aa02'.repeat(10),
  leechers: '7',
  seeders: '42',
  size: '1051492861',
  num_files: '1',
  username: 'Example',
  added: '1794341678',
  status: 'vip',
  category: '207',
  imdb: 'tt1234567',
}
const req = (search, headers = {}) =>
  new Request('http://localhost:3000/api/search?' + search, {
    headers: { host: 'localhost:3000', ...headers },
  })

test('uses the video endpoint, percent encoding and the requested Referer', async () => {
  let sent
  const response = await catalog(req('q=Summer+%26+winter%2B+2026'), (url, options) => {
    sent = { url, options }
    return Response.json([row, { ...row, id: '2345' }, { id: '0', name: 'No results returned' }])
  })
  assert.equal(sent.url, 'https://apibay.org/q.php?q=Summer%20%26%20winter%2B%202026&cat=200')
  assert.equal(sent.options.headers.Referer, 'https://thepiratebay.org/')
  assert.equal(sent.options.redirect, 'error')
  const { results } = await response.json()
  assert.equal(results.length, 1)
  assert.deepEqual(results[0], {
    ...row,
    category: 207,
    leechers: 7,
    seeders: 42,
    size: 1051492861,
    num_files: 1,
    added: 1794341678,
    info_hash: row.info_hash.toUpperCase(),
  })
  const magnet = magnetFor(results[0])
  assert.equal(parseMagnet(magnet).hash, row.info_hash.toUpperCase())
  assert.equal(parseMagnet(magnet).name, row.name)
})

test('detail requests accept the numeric ID and nullable language fields', async () => {
  let sent
  const description = 'Video\r\nCodec 4CC: HEVC\r\n<img src="https://example.org/test.jpg">'
  const response = await catalog(req('id=' + row.id), (url, options) => {
    sent = { url, options }
    return Response.json({
      ...row,
      id: 85006293,
      category: 207,
      seeders: 42,
      num_files: 1,
      language: null,
      textlanguage: null,
      descr: description,
    })
  })
  assert.equal(sent.url, 'https://apibay.org/t.php?id=85006293')
  assert.equal(sent.options.headers.Referer, 'https://thepiratebay.org/')
  const { entry } = await response.json()
  assert.equal(entry.descr, description)
  assert.equal(entry.id, row.id)
  assert.equal(entry.language, '')
  assert.equal(entry.textlanguage, '')
  assert.equal(entry.seeders, 42)
  assert.equal((await catalog(req('id=9999'), () => Response.json(row))).status, 404)
})

test('only supported details links or explicit id: queries resolve to IDs', () => {
  assert.equal(listingId(' https://apibay.org/t.php?id=85006293 '), row.id)
  assert.equal(listingId('id: 85006293'), row.id)
  for (const input of [
    'https://example.org/t.php?id=1',
    'id:0',
    '2026',
    'https://apibay.org/t.php?id=1&extra=2',
    'id:abc',
  ]) {
    assert.equal(listingId(input), null)
  }
})

test('the local route rejects cross-origin access, magnets and invalid parameters', async () => {
  assert.equal((await GET(req('q=test', { origin: 'https://example.com' }))).status, 403)
  for (const query of [
    'q=%20',
    'q=magnet%3A%3Fxt%3Durn%3Abtih%3A123',
    'id=-2',
    'id=0',
    'id=1&q=movie',
    'q=' + 'a'.repeat(201),
  ]) {
    assert.equal((await GET(req(query))).status, 400)
  }
})

test('filters placeholder results and does not use unverified info hashes', async () => {
  for (const body of [
    [],
    [{ ...row, id: '0', name: 'No results returned', info_hash: '0'.repeat(40) }],
  ]) {
    const response = await catalog(req('q=test'), () => Response.json(body))
    assert.deepEqual(await response.json(), { results: [] })
  }
  assert.equal(
    (await catalog(req('q=test'), () => Response.json([{ ...row, info_hash: 'bad' }]))).status,
    502,
  )
  assert.throws(() => magnetFor({ ...row, info_hash: '0'.repeat(40) }))
  const trick = magnetFor({
    ...row,
    name: 'Test &tr=https://tracker.example.com/&xs=https://example.test',
  })
  assert.deepEqual([...new URL(trick).searchParams.keys()], ['xt', 'dn'])
})

test('returns usable errors for a timeout, rate limit or invalid upstream data', async () => {
  for (const [fn, status] of [
    [
      () => {
        throw new DOMException('timed out', 'TimeoutError')
      },
      504,
    ],
    [() => new Response('limit', { status: 429 }), 429],
    [() => new Response('error', { status: 503 }), 502],
    [() => new Response('<html>error</html>'), 502],
    [() => Response.json({ error: 'bad data' }), 502],
    [() => new Response('[]', { headers: { 'content-length': 5000000 } }), 502],
  ]) {
    const r = await catalog(req('q=sample'), fn)
    assert.equal(r.status, status)
    assert.ok((await r.json()).error)
  }
})

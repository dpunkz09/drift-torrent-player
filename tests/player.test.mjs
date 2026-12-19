import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import WebTorrent from 'webtorrent'
import { createSession, describe, getSession, closeSession } from '../lib/engine.mjs'
import { magnetFor, parseMagnet } from '../lib/magnet.mjs'
import { createQueue } from '../lib/transfers.mjs'
import { catalog } from '../lib/apibay.mjs'
import { byteRange, streamVideo, videos } from '../lib/media.mjs'

test('accepts v1 and hybrid magnets and rebuilds a restricted URI', () => {
  const hash = '9c'.repeat(20)
  const tracker = encodeURIComponent('udp://tracker.example.com:6969/announce')
  const base = 'magnet:?xt=urn:btih:' + hash
  const link =
    base + '&xt=urn:btmh:1220' + '2'.repeat(64) + '&dn=My+Movie&tr=' + tracker + '&tr=' + tracker
  const parsed = parseMagnet(
    ' ' + link + '&ws=https://example.org/&xs=test&x.pe=localhost:1&tr=http://127.0.0.1/a ',
  )
  assert.equal(parsed.name, 'My Movie')
  assert.equal(
    parsed.magnet,
    'magnet:?xt=urn:btih:' + hash.toUpperCase() + '&dn=My%20Movie&tr=' + tracker,
  )
  assert.equal(parseMagnet('magnet:?xt=urn:btih:' + 'a'.repeat(32)).hash, 'A'.repeat(32))
})

test('rejects URLs, filesystem paths, missing hashes, and v2-only magnets', () => {
  for (const value of [
    null,
    {},
    '/tmp/a.torrent',
    'https://example.org/',
    'magnet:?xt=urn:btih:ABC',
    'magnet:?xt=urn:btmh:1220' + '0'.repeat(64),
    'magnet:?xt=urn:btih:' + '0'.repeat(32),
  ]) {
    assert.equal(parseMagnet(value), null)
  }
})

test('handles HTTP ranges, including suffixes, single bytes and invalid requests', () => {
  for (const [range, start, end] of [
    [null, 0, 99],
    ['bytes=0-0', 0, 0],
    ['bytes=50-', 50, 99],
    ['bytes=-8', 92, 99],
    ['bytes=9-22', 9, 22],
    ['bytes=80-150', 80, 99],
    ['bytes=-250', 0, 99],
  ]) {
    assert.deepEqual(byteRange(range, 100), { start, end })
  }
  for (const invalid of [
    '',
    'bytes=-',
    'bytes=-0',
    'bytes=20-10',
    'bytes=100-',
    'bytes=1-2,3-4',
    'x=2-3',
  ]) {
    assert.equal(byteRange(invalid, 100), null)
  }
})

test('lists non-empty videos with the original torrent indexes', () => {
  const files = ['readme.txt', 'first.MP4', 'film.webm', 'subtitle.srt', 'empty.mp4'].map((name, i) => ({
    name,
    length: 4 - i,
  }))
  assert.deepEqual(
    videos(files).map((v) => [v.index, v.type]),
    [
      [1, 'video/mp4'],
      [2, 'video/webm'],
    ],
  )
})

async function ready(session) {
  for (let i = 0; i < 250 && !session.error && !session.files.length; i++) await sleep(40)
  assert.equal(session.error, null)
  assert.equal(describe(session, null).state, 'ready')
}

function request(session, index, range, method = 'GET') {
  const req = new Request('http://localhost/api/torrent', { method, headers: range ? { range } : {} })
  return streamVideo(req, session, String(index))
}

test(
  'real sample magnet supports seeking before completion, playback and cleanup',
  { timeout: 20000 },
  async (t) => {
    const data = await readFile('public/Afterglow.mp4')
    const s = createSession('sample')
    t.after(() => closeSession(s.id))
    await ready(s)
    assert.equal(getSession(s.id), s)
    assert.equal(s.files[0].length, data.length)
    assert.equal(describe(s, '0').progress, 0)
    assert.equal(request(s, 1).status, 404)
    const head = request(s, 0, null, 'HEAD')
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('accept-ranges'), 'bytes')
    assert.equal(head.body, null)
    const bad = request(s, 0, 'bytes=' + data.length + '-')
    assert.equal(bad.status, 416)
    assert.equal(bad.headers.get('content-range'), 'bytes */' + data.length)
    const tail = request(s, 0, 'bytes=-4589')
    assert.equal(tail.status, 206)
    assert.equal(
      tail.headers.get('content-range'),
      'bytes ' + (data.length - 4589) + '-' + (data.length - 1) + '/' + data.length,
    )
    assert.deepEqual(Buffer.from(await tail.arrayBuffer()), data.subarray(-4589))
    assert.ok(describe(s, '0').progress < 1)
    const probe = request(s, 0, 'bytes=0-0')
    assert.deepEqual(Buffer.from(await probe.arrayBuffer()), data.subarray(0, 1))
    const partial = request(s, 0, 'bytes=22000-').body.getReader()
    await partial.read()
    await partial.cancel()
    assert.equal(s.readers.size, 0)
    const full = request(s, 0)
    assert.equal(full.status, 200)
    assert.deepEqual(Buffer.from(await full.arrayBuffer()), data)
    assert.equal(describe(s, '0').progress, 1)
    assert.equal(s.readers.size, 0)
    const replay = request(s, 0, 'bytes=111-17000')
    assert.deepEqual(Buffer.from(await replay.arrayBuffer()), data.subarray(111, 17001))
    closeSession(s.id)
    assert.equal(getSession(s.id), undefined)
    for (let i = 0; i < 100 && existsSync(s.dir); i++) await sleep(30)
    assert.equal(existsSync(s.dir), false)
  },
)

test(
  'a search result streams a selected file via a local tracker and seeder',
  { timeout: 25000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'drift-fixture-'))
    const data = await readFile('public/Afterglow.mp4')
    const seeder = new WebTorrent({
      tracker: false,
      dht: false,
      lsd: false,
      natPmp: false,
      natUpnp: false,
      utp: false,
    })
    const tracker = createServer((_req, res) => {
      // A compact BitTorrent tracker response with one IPv4 loopback peer.
      const peer = Buffer.from([127, 0, 0, 1, 0, 0])
      peer.writeUInt16BE(seeder.torrentPort, 4)
      res.end(Buffer.concat([Buffer.from('d8:intervali60e5:peers6:'), peer, Buffer.from('e')]))
    })
    let session
    t.after(async () => {
      if (session) closeSession(session.id)
      await new Promise((resolve) => seeder.destroy(resolve))
      tracker.closeAllConnections()
      tracker.close()
      await rm(dir, { recursive: true, force: true, maxRetries: 5 })
    })
    await writeFile(join(dir, '01-notes.txt'), 'torrent metadata test')
    await writeFile(join(dir, '02-first.mp4'), data)
    await writeFile(join(dir, '03-second.mp4'), data)
    const seeded = seeder.seed(dir, { announce: [] })
    await once(seeded, 'seed')
    tracker.listen(0, '127.0.0.1')
    await once(tracker, 'listening')
    // Use the real local torrent hash in an API Bay-shaped search response.
    const responseFromCatalog = await catalog(
      new Request('http://localhost/api/search?q=Afterglow'),
      () =>
        Response.json([
          {
            id: '42',
            name: 'Afterglow & bonus clip',
            info_hash: seeded.infoHash,
            category: '207',
            num_files: '3',
          },
        ]),
    )
    const { results } = await responseFromCatalog.json()
    const magnet = parseMagnet(magnetFor(results[0]))
    assert.equal(magnet.hash, parseMagnet(seeded.magnetURI).hash)
    // Supply the test tracker directly on the server. The UI rejects local tracker URLs.
    session = createSession(magnet, {
      dht: false,
      tracker: { announce: ['http://127.0.0.1:' + tracker.address().port + '/announce'] },
    })
    await ready(session)
    assert.deepEqual(
      session.files.map((f) => f.index),
      [1, 2],
    )
    assert.equal(request(session, 0).status, 404)
    const response = request(session, 2, 'bytes=8-19555')
    assert.equal(response.headers.get('content-type'), 'video/mp4')
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), data.subarray(8, 19556))
    assert.ok(describe(session, '1').progress < 0.05)
    const save = new Request('http://localhost/api/torrent?download=1')
    assert.equal(streamVideo(save, session, '0', true).status, 404)
    const other = streamVideo(save, session, '1', true)
    assert.match(other.headers.get('content-disposition'), /02-first\.mp4/)
    assert.deepEqual(Buffer.from(await other.arrayBuffer()), data)
    assert.equal(session.readers.size, 0)

    // The second file waits for a slot, then reconnects after the original
    // player has been closed. Both videos must survive that transition.
    const destination = join(dir, 'downloads')
    const queue = createQueue(destination, 1)
    try {
      const first = queue.add({ session: session.id, file: 1 })
      const second = queue.add({ session: session.id, file: 2 })
      assert.equal(first.status, 'connecting')
      assert.equal(second.status, 'queued')
      closeSession(session.id)
      for (let i = 0; i < 300 && queue.list().items.some((item) => item.status !== 'complete'); i++)
        await sleep(30)
      assert.deepEqual(
        queue.list().items.map((item) => item.status),
        ['complete', 'complete'],
      )
      for (const name of ['02-first.mp4', '03-second.mp4'])
        assert.deepEqual(await readFile(join(destination, name)), data)
    } finally {
      for (const job of queue.list().items)
        if (job.status !== 'complete') await queue.control(job.id, 'cancel')
    }
  },
)

test(
  'aborting a request releases a stream even when its next piece never arrives',
  { timeout: 1500 },
  async () => {
    let returned = false
    const file = {
      length: 100,
      index: 0,
      type: 'video/mp4',
      [Symbol.asyncIterator]() {
        return {
          next: () => new Promise(() => {}),
          async return() {
            returned = true
            return { done: true }
          },
        }
      },
    }
    const session = { files: [file], torrent: { ready: true, files: [file] }, readers: new Set() }
    const abort = new AbortController()
    const response = streamVideo(
      new Request('http://localhost/', { signal: abort.signal }),
      session,
      '0',
    )
    const reading = response.body.getReader().read()
    await sleep(15)
    abort.abort()
    assert.equal((await reading).done, true)
    assert.equal(returned, true)
    assert.equal(session.readers.size, 0)
  },
)

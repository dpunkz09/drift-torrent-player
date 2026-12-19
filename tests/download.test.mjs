import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { GET as playbackRequest } from '../app/api/torrent/route.ts'
import { downloadResponse as GET } from '../pages/api/download.ts'
import { createSession, closeSession } from '../lib/engine.mjs'
import { attachment } from '../lib/download.mjs'
import { streamVideo, videos } from '../lib/media.mjs'

function req(path, options = {}) {
  const { method = 'GET', headers, signal } = options
  return new Request('http://localhost:3000/api/download' + path, {
    method,
    headers: { host: 'localhost:3000', ...headers },
    signal,
  })
}

test('downloads send clean Unicode filenames with an ASCII fallback and video extension', () => {
  const header = attachment('folder\\clips/Una – Niño (2026).mp4')
  assert.match(header, /^attachment; filename="Una _ Ni_o \(2026\).mp4"; filename\*=UTF-8''/)
  assert.equal(decodeURIComponent(header.split("''").pop()), 'Una – Niño (2026).mp4')
  assert.equal(new Headers({ 'Content-Disposition': header }).get('Content-Disposition'), header)
  assert.match(attachment('NUL.mkv'), /filename="_NUL.mkv"/)
  assert(!attachment('../x\r\nv"test\u202e.mp4').match(/[\r\n\u202e/]/))
  const long = decodeURIComponent(
    attachment('宝'.repeat(250) + '.webm')
      .split("''")
      .pop(),
  )
  assert(long.endsWith('.webm') && Buffer.byteLength(long) <= 230)
  assert.deepEqual(
    videos(['mp4', 'film.mp4.exe', 'text.txt', 'ok.mp4'].map((name) => ({ name, length: 10 }))).map(
      (f) => f.index,
    ),
    [3],
  )
})

test(
  'native downloads are byte-identical to the source and can run alongside playback',
  { timeout: 20000 },
  async (t) => {
    const data = await readFile('public/Afterglow.mp4')
    const session = createSession('sample')
    t.after(() => closeSession(session.id))
    for (let i = 0; i < 160 && !session.files.length && !session.error; i++) await sleep(60)
    assert.equal(session.error, null)
    assert.equal(session.files.length, 1)
    const path = '?id=' + session.id + '&file=0'
    const save = path
    assert.equal(GET(req(save, { method: 'POST' })).status, 405)
    const header = await GET(req(save, { method: 'HEAD' }))
    assert.equal(header.status, 200)
    assert.equal(header.headers.get('content-length'), String(data.length))
    assert.equal(header.headers.get('content-type'), 'video/mp4')
    assert.equal(header.headers.get('content-disposition'), attachment('Afterglow.mp4'))
    assert.equal(header.body, null)
    assert.equal(session.readers.size, 0)
    const playback = await playbackRequest(req(path, { headers: { range: 'bytes=1-65536' } }))
    const download = await GET(req(save))
    assert.equal(playback.headers.get('content-disposition'), null)
    assert.equal(download.status, 200)
    assert.equal(download.headers.get('content-disposition'), attachment('Afterglow.mp4'))
    const [part, full] = await Promise.all([playback.arrayBuffer(), download.arrayBuffer()])
    assert.deepEqual(Buffer.from(part), data.subarray(1, 65537))
    assert.deepEqual(Buffer.from(full), data)
    assert.equal(session.readers.size, 0)
    const resumed = await GET(req(save, { headers: { range: 'bytes=512-' } }))
    assert.equal(resumed.status, 206)
    assert.equal(resumed.headers.get('content-disposition'), attachment('Afterglow.mp4'))
    assert.deepEqual(Buffer.from(await resumed.arrayBuffer()), data.subarray(512))
    const reader = (await GET(req(save))).body.getReader()
    await reader.read()
    await reader.cancel()
    assert.equal(session.readers.size, 0)
    assert.equal((await GET(req(save, { headers: { range: 'bytes=99999999-' } }))).status, 416)
    assert.equal((await GET(req(save, { headers: { 'sec-fetch-site': 'cross-site' } }))).status, 403)
    assert.equal((await GET(req('?id=' + session.id))).status, 400)
    assert.equal((await GET(req('?id=' + session.id + '&file=9'))).status, 404)
    closeSession(session.id)
    assert.equal((await GET(req(save))).status, 404)
  },
)

test('disconnecting during a stalled download never reports the partial file as complete', async () => {
  const file = {
    name: 'movie.mp4',
    index: 0,
    type: 'video/mp4',
    length: 100,
    [Symbol.asyncIterator]() {
      let first = true
      return {
        next() {
          if (!first) return new Promise(() => {})
          first = false
          return Promise.resolve({ value: Buffer.from('first'), done: false })
        },
        async return() {
          return { done: true }
        },
      }
    },
  }
  const session = { files: [file], torrent: { ready: true, files: [file] }, readers: new Set() }
  const reader = streamVideo(req(''), session, '0', true).body.getReader()
  assert.equal((await reader.read()).value.toString(), 'first')
  const pending = reader.read()
  for (const stop of session.readers) stop()
  await assert.rejects(pending, /Download interrupted/)
  assert.equal(session.readers.size, 0)
})

import { POST } from '../app/api/downloads/route.ts'
import { encode } from '@thaunknown/thirty-two'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import WebTorrent from 'webtorrent'
import { register } from '../instrumentation.ts'
import { storage } from '../lib/download-files.mjs'
import { createQueue, downloads } from '../lib/transfers.mjs'
import { downloadResponse } from '../pages/api/download.ts'

const original = await readFile('public/Afterglow.mp4')

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'drift-saved-'))
  const env = { DRIFT_DOWNLOAD_DIR: root, NEXT_RUNTIME: 'nodejs', NEXT_PHASE: 'phase-production-server' }
  for (const [key, value] of Object.entries(env)) {
    const before = process.env[key]
    process.env[key] = value
    t.after(() => {
      if (before === undefined) delete process.env[key]
      else process.env[key] = before
    })
  }
  t.after(async () => {
    const queue = globalThis.__driftQueues?.get(root)
    for (const job of queue?.list().items || []) {
      if (job.status !== 'complete') await queue.control(job.id, 'cancel')
    }
    globalThis.__driftQueues?.delete(root)
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  })
  // Leave a queued request with a partial file just as a process exit would.
  const queue = createQueue(root, 0)
  const { id } = queue.add({ sample: true })
  const disk = storage(root)
  const count = 91_783
  await writeFile(disk.partial(id), original.subarray(0, count))
  const record = join(root, '.drift', id + '.json')
  return { root, queue, disk, id, count, record }
}

function play(id, headers = {}, method = 'GET') {
  return downloadResponse(
    new Request('http://localhost/api/download?job=' + id + '&play=1', {
      method,
      headers: { host: 'localhost', ...headers },
    }),
  )
}

test('server startup resumes an unfinished file once before any browser request', async (t) => {
  const { root, id, count } = await fixture(t)
  process.env.NEXT_PHASE = 'phase-production-build'
  await register()
  assert.equal(globalThis.__driftQueues?.has(root) ?? false, false)
  process.env.NEXT_PHASE = 'phase-production-server'
  await register()
  const queue = globalThis.__driftQueues.get(root)
  assert.ok(queue)
  const job = queue.list().items[0]
  assert.equal(job.id, id)
  assert.equal(job.bytes, count)
  assert.equal(job.status, 'connecting')
  await register()
  assert.equal(downloads(), queue)
  const path = join(root, 'Afterglow.mp4')
  for (let i = 0; i < 250 && queue.list().items[0].status !== 'complete'; i++) await sleep(30)
  assert.equal(queue.list().items[0].status, 'complete')
  assert.deepEqual(await readFile(path), original)
})

test('a queued manual pause survives restarts until Resume clears it', async (t) => {
  const { root, queue, id, record } = await fixture(t)
  await queue.control(id, 'pause')
  const peer = t.mock.method(WebTorrent.prototype, 'add', () => {
    throw Error('Unexpected peer connection')
  })
  await register()
  assert.equal(downloads().list().items[0].status, 'paused')
  assert.equal(peer.mock.callCount(), 0)
  const restarted = createQueue(root, 0)
  await restarted.control(id, 'resume')
  assert.equal(JSON.parse(await readFile(record, 'utf8')).manuallyPaused, false)
  assert.equal(createQueue(root, 0).list().items[0].status, 'queued')
})

test('older unfinished records with unknown pause intent wait for an explicit resume', async (t) => {
  const { root, id, record } = await fixture(t)
  const legacy = JSON.parse(await readFile(record, 'utf8'))
  delete legacy.manuallyPaused
  await writeFile(record, JSON.stringify(legacy))
  const queue = createQueue(root, 0)
  assert.equal(queue.list().items[0].status, 'paused')
  await queue.control(id, 'resume')
  assert.equal(createQueue(root, 0).list().items[0].status, 'queued')
})

test('Play streams completed files locally without creating a torrent or changing Save a copy', async (t) => {
  const { root, id, disk } = await fixture(t)
  const peer = t.mock.method(WebTorrent.prototype, 'add', () => {
    throw Error('Unexpected peer connection')
  })
  assert.equal(play(id).status, 404)
  await writeFile(disk.partial(id), original)
  disk.finish(disk.load(id))
  await register()
  assert.equal(downloads().list().items[0].status, 'complete')
  const head = play(id, {}, 'HEAD')
  assert.equal(head.body, null)
  assert.equal(head.headers.get('content-type'), 'video/mp4')
  assert.equal(head.headers.get('content-length'), String(original.length))
  assert.equal(head.headers.get('content-disposition'), 'inline')
  const seek = play(id, { range: 'bytes=1999-65000' })
  assert.equal(seek.status, 206)
  assert.equal(seek.headers.get('content-range'), 'bytes 1999-65000/' + original.length)
  assert.deepEqual(Buffer.from(await seek.arrayBuffer()), original.subarray(1999, 65001))
  assert.deepEqual(Buffer.from(await play(id).arrayBuffer()), original)
  assert.equal(play(id, { range: 'bytes=99999999-' }).status, 416)
  assert.equal(play(id, { 'sec-fetch-site': 'cross-site' }).status, 403)
  assert.equal(play('not-a-job').status, 404)
  const copy = downloadResponse(
    new Request('http://localhost/api/download?job=' + id, {
      method: 'HEAD',
      headers: { host: 'localhost' },
    }),
  )
  assert.match(copy.headers.get('content-disposition'), /^attachment;/)
  await rm(join(root, 'Afterglow.mp4'))
  assert.equal(play(id).status, 404)
  assert.equal(downloads().list().items.length, 0)
  assert.equal(peer.mock.callCount(), 0)
})

test('watch lookup finds only the exact completed torrent and shares its Downloads position ID', async (t) => {
  const { id, disk, queue, root } = await fixture(t)
  await queue.control(id, 'pause')
  const hash = 'ab01'.repeat(10)
  const encoded = Buffer.from(encode(Buffer.from(hash, 'hex'))).toString()
  const job = { ...disk.load(id), index: 7, key: encoded + ':7' }
  disk.save(job, true)
  const peer = t.mock.method(WebTorrent.prototype, 'add', () => {
    throw Error('Unexpected torrent')
  })
  assert.deepEqual(createQueue(root).lookup(hash).files, [])
  await writeFile(disk.partial(id), original)
  disk.finish(job)
  function lookup(value, host = 'localhost') {
    return POST(
      new Request('http://localhost/api/downloads', {
        method: 'POST',
        headers: { host, 'content-type': 'application/json' },
        body: JSON.stringify({ lookup: value }),
      }),
    )
  }
  assert.equal((await lookup(hash, 'other.example')).status, 403)
  assert.equal((await lookup('bad')).status, 400)
  assert.equal((await lookup('sample')).status, 400)
  const result = await (await lookup(hash)).json()
  assert.deepEqual(result, await (await lookup(encoded)).json())
  assert.equal(result.files.length, 1)
  assert.equal(result.files[0].index, 7)
  assert.equal(result.files[0].savedId, id)
  assert.equal(result.group + ':7', downloads().list().items[0].positionId)
  assert.equal(JSON.stringify(result).includes(hash), false)
  assert.deepEqual((await (await lookup('ef'.repeat(20))).json()).files, [])
  await writeFile(join(root, job.filename), 'short')
  assert.deepEqual((await (await lookup(hash)).json()).files, [])
  assert.equal(peer.mock.callCount(), 0)
})

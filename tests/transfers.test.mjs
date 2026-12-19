import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createQueue } from '../lib/transfers.mjs'
import { createSession, closeSession, getSession } from '../lib/engine.mjs'
import { streamVideo } from '../lib/media.mjs'
import { storage, savedResponse } from '../lib/download-files.mjs'
import { GET, POST, PATCH } from '../app/api/downloads/route.ts'

const sample = await readFile('public/Afterglow.mp4')
const find = (queue, id) => queue.list().items.find((item) => item.id === id)

async function until(check) {
  for (let n = 0; n < 600; n++) {
    if (check()) return
    await sleep(15)
  }
  assert.fail('Timed out waiting for ' + check)
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'drift-test-downloads-'))
  const queue = createQueue(root)
  const player = createSession('sample')
  t.after(async () => {
    closeSession(player.id)
    for (const job of queue.list().items)
      if (job.status !== 'complete') await queue.control(job.id, 'cancel')
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  })
  await until(() => player.files.length)
  // Keep real loopback reads slow enough to reliably observe a partially saved file.
  const file = player.torrent.files[0]
  const read = file[Symbol.asyncIterator].bind(file)
  file[Symbol.asyncIterator] = (opts) => {
    const iterator = read(opts)
    return {
      async next() {
        await sleep(5)
        return iterator.next()
      },
      async return() {
        return iterator.return?.()
      },
    }
  }
  return { root, player, queue, input: { session: player.id, file: 0 } }
}

test('the player closes during an active download and the full file remains available', async (t) => {
  const { root, player, queue, input } = await fixture(t)
  const playback = streamVideo(new Request('http://localhost/'), player, '0').body.getReader()
  await playback.read()
  const { id } = queue.add(input)
  assert.equal(queue.add(input).id, id)
  await until(() => find(queue, id).bytes > 0)
  assert.equal(find(queue, id).status, 'downloading')
  closeSession(player.id)
  assert.equal(getSession(player.id), undefined)
  assert.equal(player.readers.size, 0)
  assert.equal(player.closed, false)
  assert.equal(player.transfers, 1)
  const replacement = createSession('sample')
  t.after(() => closeSession(replacement.id))
  await until(() => find(queue, id).status === 'complete')
  assert.equal(player.closed, true)
  assert.equal(player.transferReaders.size, 0)
  assert.equal(player.transfers, 0)
  assert.deepEqual(await readFile(join(root, 'Afterglow.mp4')), sample)
  const saved = createQueue(root)
  assert.equal(find(saved, id).bytes, sample.length)
  const copy = (init) => savedResponse(new Request('http://localhost/', init), id, root)
  assert.equal(copy({ method: 'HEAD' }).headers.get('content-length'), String(sample.length))
  const res = copy({ headers: { range: 'bytes=60-280' } })
  assert.equal(res.status, 206)
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), sample.subarray(60, 281))
  assert.equal(copy({ headers: { range: 'bytes=999999999-' } }).status, 416)
  await assert.rejects(saved.control(id, 'cancel'), { status: 409 })
  await saved.control(id, 'remove')
  assert.equal(copy().status, 404)
  assert.equal(saved.list().items.length, 0)
  assert.deepEqual(await readFile(join(root, 'Afterglow.mp4')), sample)
})

test('pause retains bytes, restart restores paused work and resume respects existing files', async (t) => {
  const { root, player, queue, input } = await fixture(t)
  await writeFile(join(root, 'Afterglow.mp4'), 'keep')
  const { id } = queue.add(input)
  await until(() => find(queue, id).bytes > 0)
  await queue.control(id, 'pause')
  const paused = find(queue, id)
  assert.equal(paused.status, 'paused')
  assert.ok(paused.bytes > 0 && paused.bytes < sample.length)
  assert.equal(player.closed, false)
  assert.equal(player.transfers, 0)
  await sleep(80)
  assert.deepEqual(find(queue, id), paused)
  assert.deepEqual(await readFile(storage(root).partial(id)), sample.subarray(0, paused.bytes))
  assert.equal(savedResponse(new Request('http://localhost/'), id, root).status, 404)
  closeSession(player.id)
  const restored = createQueue(root)
  assert.deepEqual(find(restored, id), paused)
  await restored.control(id, 'resume')
  await until(() => find(restored, id).status === 'complete')
  assert.deepEqual(await readFile(join(root, 'Afterglow (1).mp4')), sample)
  assert.equal(await readFile(join(root, 'Afterglow.mp4'), 'utf8'), 'keep')
  assert.deepEqual(await readdir(join(root, '.drift')), [id + '.json'])
  const record = JSON.parse(await readFile(join(root, '.drift', id + '.json'), 'utf8'))
  assert.equal(record.source, undefined)
})

test('cancel removes partial bytes and stops an orphaned peer connection', async (t) => {
  const { root, player, queue, input } = await fixture(t)
  const { id } = queue.add(input)
  closeSession(player.id)
  await until(() => find(queue, id).bytes > 0)
  await queue.control(id, 'cancel')
  assert.equal(player.closed, true)
  assert.deepEqual(queue.list().items, [])
  assert.deepEqual(await readdir(join(root, '.drift')), [])
  assert.deepEqual(await readdir(root), ['.drift'])
  await assert.rejects(queue.control(id, 'resume'), { status: 404 })
})

test('a download request arriving after the player closes can still start', async (t) => {
  const { root, player, queue, input } = await fixture(t)
  closeSession(player.id)
  const { id } = queue.add(input)
  await until(() => find(queue, id).status === 'complete')
  assert.deepEqual(await readFile(join(root, 'Afterglow.mp4')), sample)
})

test('the local queue API lists only display data and supports pause, resume and cancel', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'drift-test-api-'))
  const old = process.env.DRIFT_DOWNLOAD_DIR
  process.env.DRIFT_DOWNLOAD_DIR = root
  t.after(async () => {
    if (old === undefined) delete process.env.DRIFT_DOWNLOAD_DIR
    else process.env.DRIFT_DOWNLOAD_DIR = old
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  })
  function request(method, body, host = 'localhost:3000') {
    return new Request('http://localhost:3000/api/downloads', {
      method,
      headers: { host, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  }
  assert.equal((await GET(request('GET', undefined, 'remote.example'))).status, 403)
  assert.equal((await POST(request('POST', { session: 'unknown', file: 0 }))).status, 404)
  const res = await POST(request('POST', { sample: true }))
  assert.equal(res.status, 202)
  const { item } = await res.json()
  const update = async (action) => (await PATCH(request('PATCH', { id: item.id, action }))).json()
  assert.equal((await update('pause')).items[0].status, 'paused')
  const listing = await GET(request('GET'))
  assert.match(listing.headers.get('cache-control'), /no-store/)
  assert.deepEqual(Object.keys((await listing.json()).items[0]).sort(), [
    'bytes',
    'created',
    'error',
    'id',
    'name',
    'size',
    'speed',
    'status',
  ])
  assert.equal((await update('resume')).items[0].status, 'connecting')
  assert.deepEqual((await update('cancel')).items, [])
  assert.deepEqual(await readdir(join(root, '.drift')), [])
})

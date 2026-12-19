import { decode } from '@thaunknown/thirty-two'
import { createHash, randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join, basename } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createSession, retainTransfer } from './engine.mjs'
import { sessions, sourceForTransfer } from './sessions.mjs'
import { streamVideo } from './media.mjs'
import { parseMagnet } from './magnet.mjs'
import { storage, downloadRoot } from './download-files.mjs'

class TransferError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.name = 'TransferError'
    this.status = status
  }
}

// The startup hook and route are bundled separately, so their local
// TransferError constructors can differ even when they use the same queue.
/** @returns {error is TransferError} */
export function isTransferError(error) {
  return (
    error instanceof Error && error.name === 'TransferError' && [400, 404, 409].includes(error.status)
  )
}

// A magnet can express the same info hash in hex or base32. Use one opaque
// browser ID for both forms without storing a magnet in playback preferences.
function playbackGroup(hash) {
  if (hash === 'sample') return 'sample'
  if (typeof hash !== 'string' || !/^(?:[a-f0-9]{40}|[a-z2-7]{32})$/i.test(hash)) return null
  const bytes = hash.length === 40 ? Buffer.from(hash, 'hex') : decode(hash.toUpperCase())
  return createHash('sha256').update(bytes).digest('hex')
}

function jobGroup(job) {
  if (typeof job.key !== 'string') return null
  const [hash, index] = job.key.split(':')
  return String(job.index) === index ? playbackGroup(hash) : null
}

function summary(job) {
  const speed = job.status === 'downloading' && Date.now() - job.updated < 3500 ? job.speed : 0
  return {
    id: job.id,
    name: job.filename || job.name,
    size: job.size,
    bytes: job.bytes,
    speed: speed || 0,
    status: job.status,
    error: job.error || '',
    created: job.created,
    ...(job.status === 'complete' && { positionId: jobGroup(job) + ':' + job.index }),
  }
}

function sourceKey(source, index) {
  return (source === 'sample' ? 'sample' : source.hash) + ':' + index
}

function selected(input) {
  if (input.sample === true)
    return {
      source: 'sample',
      file: {
        name: 'Afterglow.mp4',
        index: 0,
        length: statSync(join(process.cwd(), 'public', 'Afterglow.mp4')).size,
      },
    }
  const session = sourceForTransfer(input.session)
  if (!session || session.error)
    throw new TransferError('Open the video again to start this download.', 404)
  const file = session.files.find((f) => f.index === input.file)
  if (!file) throw new TransferError('Choose an available video.', 404)
  return { file, source: session.source, discovery: session.discovery, sessionId: session.id }
}

// Keep the torrent only while something is actually reading it. A paused job
// can resume from its own on-disk offset even if the original player is gone.
async function transfer(job, disk, signal) {
  if (job.bytes === job.size) return
  const source = job.source === 'sample' ? 'sample' : parseMagnet(job.source)
  if (!source || job.key !== sourceKey(source, job.index)) throw new Error('Missing source')
  const existing = sessions.get(job.sessionId)
  const session = existing && !existing.closed ? existing : createSession(source, job.discovery, true)
  const release = retainTransfer(session)
  let handle
  let reader
  try {
    const deadline = Date.now() + 120_000
    while (!session.files.length && !session.closed && Date.now() < deadline)
      await sleep(150, undefined, { signal })
    signal.throwIfAborted()
    const file = session.files.find((f) => f.index === job.index)
    if (session.closed || file?.length !== job.size || file?.name !== job.name)
      throw new Error('Unavailable')
    handle = await open(disk.partial(job.id), 'a', 0o600)
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size > job.size) throw new Error('Invalid partial file')
    job.bytes = stat.size
    if (job.bytes === job.size) return
    signal.throwIfAborted()
    job.status = 'downloading'
    job.updated = Date.now()
    let tick = job.updated
    let start = job.bytes
    const request = new Request('http://localhost/', {
      signal,
      headers: { range: 'bytes=' + job.bytes + '-' },
    })
    const response = streamVideo(request, session, String(job.index), true, session.transferReaders)
    if (response.status !== 206) throw new Error('Cannot read video')
    reader = response.body.getReader()
    while (job.bytes < job.size) {
      signal.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) throw new Error('Incomplete video')
      signal.throwIfAborted()
      await handle.writeFile(value)
      job.bytes += value.byteLength
      job.updated = Date.now()
      if (job.updated - tick >= 500) {
        job.speed = Math.round(((job.bytes - start) * 1000) / (job.updated - tick))
        start = job.bytes
        tick = job.updated
      }
    }
    await handle.sync()
  } finally {
    release()
    await reader?.cancel().catch(() => {})
    await handle?.close()
  }
}

export function createQueue(root, limit = 2) {
  const disk = storage(root)
  const jobs = new Map(disk.all().map((job) => [job.id, job]))
  function pump() {
    let count = [...jobs.values()].filter((job) => job.task).length
    for (const job of jobs.values()) {
      if (count >= limit) break
      if (job.status !== 'queued' || job.task) continue
      count++
      job.status = 'connecting'
      job.error = ''
      job.speed = 0
      const controller = new AbortController()
      job.controller = controller
      job.task = transfer(job, disk, controller.signal)
        .then(() => {
          if (controller.signal.aborted) return
          disk.finish(job)
          job.status = 'complete'
          job.source = undefined
          job.discovery = undefined
          job.sessionId = undefined
        })
        .catch((error) => {
          if (controller.signal.aborted) return
          job.status = 'failed'
          job.error =
            error.code === 'ENOSPC'
              ? 'Free up storage space, then retry.'
              : 'Download interrupted. Check your connection, available space and seeders, then retry.'
        })
        .finally(() => {
          job.task = null
          job.controller = null
          if (controller.signal.aborted) job.status = 'paused'
          pump()
        })
    }
  }
  function list() {
    for (const job of jobs.values()) {
      if (job.status === 'complete' && !disk.available(job)) jobs.delete(job.id)
    }
    const items = [...jobs.values()].sort((a, b) => b.created - a.created).map(summary)
    return {
      items,
      folder: process.env.DRIFT_DOWNLOAD_DIR?.trim() ? basename(root) : 'Downloads / Drift',
    }
  }
  function lookup(hash) {
    const group = playbackGroup(hash)
    if (!group || group === 'sample') throw new TransferError('This video link is invalid.')
    const files = []
    const seen = new Set()
    for (const job of jobs.values()) {
      if (job.status !== 'complete' || jobGroup(job) !== group || seen.has(job.index)) continue
      // Revalidate the queue record and actual file before offering local playback.
      const saved = disk.load(job.id)
      if (!saved?.filename || jobGroup(saved) !== group || saved.index !== job.index) continue
      seen.add(job.index)
      files.push({
        savedId: job.id,
        index: job.index,
        length: job.size,
        name: saved.filename,
        path: saved.filename,
      })
    }
    return { group, files: files.sort((a, b) => a.index - b.index) }
  }
  function add(input) {
    const { file, source, discovery, sessionId } = selected(input)
    const key = sourceKey(source, file.index)
    const other = [...jobs.values()].find((job) => job.key === key)
    if (other && (other.status !== 'complete' || disk.available(other))) return summary(other)
    if (other) jobs.delete(other.id)
    const job = {
      id: randomUUID(),
      key,
      source: source === 'sample' ? 'sample' : source.magnet,
      index: file.index,
      size: file.length,
      name: file.name,
      bytes: 0,
      status: 'queued',
      created: Date.now(),
      discovery,
      sessionId,
    }
    disk.ensure()
    disk.save(job)
    jobs.set(job.id, job)
    pump()
    return summary(job)
  }
  async function control(id, action) {
    const job = jobs.get(id)
    if (!job) throw new TransferError('This download is no longer in the list.', 404)
    if (job.busy) throw new TransferError('A change is already in progress.', 409)
    job.busy = true
    try {
      if (action === 'remove' && job.status === 'complete') {
        disk.remove(job)
        jobs.delete(id)
        return
      }
      if (job.status === 'complete') throw new TransferError('This download is already complete.', 409)
      if (action === 'resume' && ['paused', 'failed'].includes(job.status)) {
        disk.save(job)
        job.status = 'queued'
        job.error = ''
        pump()
        return
      }
      if (action === 'pause' || action === 'cancel') {
        // Persist user intent before aborting a pending read. A process exit
        // while the reader drains must not undo a manual pause.
        if (action === 'pause') disk.save(job, true)
        if (job.task) {
          job.controller.abort()
          await job.task
        } else job.status = 'paused'
        if (action === 'cancel') {
          disk.remove(job)
          jobs.delete(id)
        }
        return
      }
      throw new TransferError('This action is unavailable.', 409)
    } finally {
      job.busy = false
    }
  }
  pump()
  return { add, list, control, lookup }
}

// A single local Next.js process owns the queue across page requests and tabs.
export function downloads() {
  const root = downloadRoot()
  const queues = (globalThis.__driftQueues ??= new Map())
  if (!queues.has(root)) queues.set(root, createQueue(root))
  return queues.get(root)
}

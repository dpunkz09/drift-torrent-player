import { homedir } from 'node:os'
import { basename, join, resolve, extname } from 'node:path'
import {
  createReadStream,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { Readable } from 'node:stream'
import { safeName, attachment } from './download.mjs'
import { byteRange, videos } from './media.mjs'
import { parseMagnet } from './magnet.mjs'

const validId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
export function downloadRoot() {
  return resolve(
    /* turbopackIgnore: true */ process.env.DRIFT_DOWNLOAD_DIR?.trim() ||
      join(homedir(), 'Downloads', 'Drift'),
  )
}

export function storage(root) {
  const state = join(root, '.drift')
  const partial = (id) => join(state, id + '.part')
  const record = (id) => join(state, id + '.json')
  const ensure = () => mkdirSync(state, { recursive: true, mode: 0o700 })
  function save(job, manuallyPaused = false) {
    const { id, key, name, size, index, created, filename } = job
    const data = {
      id,
      key,
      name,
      size,
      index,
      created,
      filename,
      source: filename ? undefined : job.source,
      manuallyPaused: filename ? undefined : manuallyPaused,
    }
    const temp = record(id) + '.new'
    writeFileSync(temp, JSON.stringify(data), { mode: 0o600 })
    renameSync(temp, record(id))
  }
  function available(job) {
    try {
      const file = lstatSync(join(root, job.filename))
      return file.isFile() && file.size === job.size
    } catch {
      return false
    }
  }
  function load(id) {
    if (!validId.test(id)) return null
    try {
      const data = JSON.parse(readFileSync(record(id), 'utf8'))
      if (
        data.id !== id ||
        typeof data.name !== 'string' ||
        !Number.isSafeInteger(data.index) ||
        data.index < 0 ||
        !Number.isSafeInteger(data.size) ||
        data.size <= 0 ||
        !Number.isFinite(data.created) ||
        !videos([{ name: data.name, length: data.size }]).length
      )
        return null
      if (data.filename) {
        if (
          typeof data.filename !== 'string' ||
          basename(data.filename) !== data.filename ||
          /[\\/]/.test(data.filename) ||
          !videos([{ name: data.filename, length: data.size }]).length
        )
          return null
        if (!available(data)) return null
        return { ...data, bytes: data.size, status: 'complete' }
      }
      if (data.source !== 'sample' && !parseMagnet(data.source)) return null
      const stat = existsSync(partial(id)) ? lstatSync(partial(id)) : null
      if (stat && (!stat.isFile() || stat.size > data.size)) return null
      // Version 1.5 did not record pause intent. Keep its unfinished jobs
      // paused until the first explicit Resume, which writes the new flag.
      const status = data.manuallyPaused === false ? 'queued' : 'paused'
      return { ...data, bytes: stat?.size || 0, status }
    } catch {
      return null
    }
  }
  function all() {
    if (!existsSync(state)) return []
    return readdirSync(state)
      .filter((f) => f.endsWith('.json'))
      .map((f) => load(f.slice(0, -5)))
      .filter(Boolean)
      .sort((a, b) => a.created - b.created)
  }
  function finish(job) {
    const stat = lstatSync(partial(job.id))
    if (!stat.isFile() || stat.size !== job.size) throw new Error('Incomplete download')
    const name = safeName(job.name)
    const ext = extname(name)
    let n = 0
    // Publish only verified, complete files. Linking in the same folder tree
    // is atomic and never overwrites another file, including on name collisions.
    while (true) {
      const filename = n ? name.slice(0, -ext.length) + ' (' + n + ')' + ext : name
      try {
        linkSync(partial(job.id), join(root, filename))
      } catch (error) {
        if (error.code === 'EEXIST') {
          n++
          continue
        }
        throw error
      }
      job.filename = filename
      try {
        save(job)
      } catch (error) {
        job.filename = undefined
        rmSync(join(root, filename), { force: true })
        throw error
      }
      rmSync(partial(job.id), { force: true })
      return
    }
  }
  function remove(job) {
    if (!job.filename) rmSync(partial(job.id), { force: true })
    rmSync(record(job.id), { force: true })
  }
  return { root, ensure, partial, save, all, load, finish, remove, available }
}

// Only a completed, indexed video can be played or copied. No path
// from the URL is used as a filename and the private state directory is not served.
export function savedResponse(req, id, root = downloadRoot()) {
  const job = storage(root).load(id)
  if (!job?.filename) return new Response('This video is not available.', { status: 404 })
  const rangeHeader = req.headers.get('range')
  const range = byteRange(rangeHeader, job.size)
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Accept-Ranges': 'bytes',
  })
  if (!range) {
    headers.set('Content-Range', 'bytes */' + job.size)
    return new Response(null, { status: 416, headers })
  }
  headers.set('Content-Type', videos([{ name: job.filename, length: job.size }])[0].type)
  const inline = new URL(req.url).searchParams.get('play') === '1'
  headers.set('Content-Disposition', inline ? 'inline' : attachment(job.filename))
  headers.set('Content-Length', String(range.end - range.start + 1))
  if (rangeHeader)
    headers.set('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + job.size)
  const body =
    req.method === 'HEAD'
      ? null
      : Readable.toWeb(createReadStream(join(root, job.filename), { ...range, signal: req.signal }), {
          strategy: { highWaterMark: 1 },
        })
  return new Response(body, { headers, status: rangeHeader ? 206 : 200 })
}

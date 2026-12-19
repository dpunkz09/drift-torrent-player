import { randomUUID } from 'node:crypto'
import { mkdtempSync, rm } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import WebTorrent from 'webtorrent'
import FileStore from 'fs-chunk-store'
import { videos } from './media.mjs'
import { sessions, rememberSource } from './sessions.mjs'
export { getSession } from './sessions.mjs'

// Never let torrent filenames determine filesystem paths. Use one sparse
// backing file for the whole torrent under an isolated temporary directory.
class CacheStore extends FileStore {
  constructor(chunkLength, { path, length }) {
    super(chunkLength, { path: join(path, 'pieces'), length })
    this.written = new Set()
  }

  put(index, data, callback) {
    super.put(index, data, (error) => {
      if (!error) this.written.add(index)
      callback(error)
    })
  }

  get(index, options, callback) {
    if (typeof options === 'function') return this.get(index, null, options)
    // Each session starts empty. Skip disk reads for all missing pieces during
    // the initial scan. WebTorrent still verifies each downloaded piece.
    if (!this.written.has(index)) return queueMicrotask(() => callback(new Error('Piece not cached')))
    super.get(index, options, callback)
  }
}

const common = { lsd: false, natPmp: false, natUpnp: false, webSeeds: false, utp: false }
const local = { ...common, dht: false, tracker: false, utPex: false }
const idle = 5 * 60 * 1000
const metadataTimeout = 120_000

function dispose(session) {
  if (session.closed) return
  session.closed = true
  for (const stop of session.readers) stop()
  for (const stop of session.transferReaders) stop()
  if (session.seeder && !session.seeder.destroyed) session.seeder.destroy()
  const clean = () =>
    rm(session.dir, { recursive: true, force: true, maxRetries: 5 }, (err) => {
      if (err) console.warn('Could not remove an expired video cache:', err.code)
    })
  if (session.client && !session.client.destroyed) session.client.destroy(clean)
  else clean()
}

function fail(session, message) {
  if (session.closed) return
  session.error = message
  dispose(session)
}

export function closeSession(id) {
  const session = sessions.get(id)
  if (!session) return
  rememberSource(session)
  sessions.delete(id)
  clearInterval(session.timer)
  // Closing or replacing a player never tears down a transfer. A retained
  // torrent stops accepting player requests and leaves the playback quota.
  session.detached = true
  for (const stop of session.readers) stop()
  if (!session.transfers) dispose(session)
}

export function retainTransfer(session) {
  session.transfers++
  let released = false
  return () => {
    if (released) return
    released = true
    session.transfers--
    if (session.detached && !session.transfers) dispose(session)
  }
}

export function describe(session, selected) {
  const { id, files, error, torrent } = session
  const video = files.find((f) => String(f.index) === selected)
  const file = !error && video && torrent.files[video.index]
  return {
    id,
    files,
    name: session.name,
    error,
    state: error ? 'error' : files.length ? 'ready' : 'connecting',
    peers: !error && torrent ? torrent.numPeers : 0,
    down: !error && torrent ? torrent.downloadSpeed : 0,
    up: !error && torrent ? torrent.uploadSpeed : 0,
    progress: file ? (file.done ? 1 : Math.max(0, Math.min(1, file.progress))) : 0,
  }
}

export function createSession(source, discovery = {}, background = false) {
  if (!background && sessions.size >= 4) return null
  const sample = source === 'sample'
  const session = {
    id: randomUUID(),
    dir: mkdtempSync(join(tmpdir(), 'drift-')),
    touched: Date.now(),
    name: sample ? 'Afterglow' : source.name || 'Torrent',
    files: [],
    readers: new Set(),
    transferReaders: new Set(),
    transfers: 0,
    detached: background,
    source,
    discovery,
    closed: false,
    error: null,
  }
  if (!background) sessions.set(session.id, session)
  const created = Date.now()
  if (!background)
    session.timer = setInterval(() => {
      if (Date.now() - session.touched > idle) closeSession(session.id)
      else if (!session.files.length && Date.now() - created > metadataTimeout) {
        fail(session, 'Could not find the video files. Try a torrent with more seeders.')
      }
    }, 5000)
  session.timer?.unref()

  const onError = () =>
    fail(session, 'Could not open this torrent. Check the link, network and free disk space.')
  function download(magnet, port) {
    if (session.closed) return
    const torrent = session.client.add(magnet, {
      path: session.dir,
      store: CacheStore,
      storeCacheSlots: 4,
      deselect: true,
    })
    session.torrent = torrent
    torrent.on('error', onError)
    if (port) torrent.once('infoHash', () => torrent.addPeer('127.0.0.1:' + port))
    torrent.once('ready', () => {
      session.name = torrent.name || session.name
      session.files = videos(torrent.files)
      if (!session.files.length) fail(session, 'There are no supported videos in this torrent.')
    })
  }

  try {
    session.client = new WebTorrent(sample ? local : { ...common, ...discovery })
    session.client.on('error', onError)
    if (sample) {
      // The sample uses real magnet metadata exchange over loopback. Neither
      // client announces to trackers, the DHT, or local network discovery.
      session.seeder = new WebTorrent(local)
      session.seeder.on('error', onError)
      session.seeder
        .seed(
          join(process.cwd(), 'public', 'Afterglow.mp4'),
          { private: true, announce: [] },
          (torrent) => {
            download('magnet:?xt=urn:btih:' + torrent.infoHash, session.seeder.torrentPort)
          },
        )
        .on('error', onError)
    } else {
      download(source.magnet)
    }
  } catch {
    onError()
  }
  return session
}

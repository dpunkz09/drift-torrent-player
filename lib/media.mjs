import { attachment } from './download.mjs'

const types = new Map(
  Object.entries({
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    webm: 'video/webm',
    ogv: 'video/ogg',
    mov: 'video/quicktime',
    mkv: 'video/x-matroska',
    avi: 'video/x-msvideo',
    mpg: 'video/mpeg',
    mpeg: 'video/mpeg',
    ts: 'video/mp2t',
    m2ts: 'video/mp2t',
  }),
)

export function videos(files) {
  return files.flatMap(({ name, length, path }, index) => {
    const type = name.includes('.') && types.get(name.split('.').pop()?.toLowerCase())
    return type && length > 0 ? [{ index, name, length, type, path }] : []
  })
}

// A video element issues single ranges, including tail probes for MP4 indexes.
export function byteRange(header, size) {
  if (header == null) return { start: 0, end: size - 1 }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim())
  if (!match || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  return start <= end && start < size ? { start, end } : null
}

export function streamVideo(request, session, index, download = false, readers = session.readers) {
  const video = session.files.find((f) => String(f.index) === index)
  if (!video || session.error || !session.torrent?.ready) {
    return new Response('Video unavailable', { status: 404 })
  }
  const file = session.torrent.files[video.index]
  const header = request.headers.get('range')
  const range = byteRange(header, file.length)
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Content-Type': video.type,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  if (!range) {
    headers.set('Content-Range', 'bytes */' + file.length)
    return new Response(null, { status: 416, headers })
  }
  const { start, end } = range
  const expected = end - start + 1
  const options = { status: header ? 206 : 200, headers }
  headers.set('Content-Length', String(expected))
  if (header) headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + file.length)
  if (download) headers.set('Content-Disposition', attachment(video.name))
  if (request.method === 'HEAD') return new Response(null, options)

  // The iterator prioritizes these pieces. Returning it drops the selection
  // on a seek or disconnect. WebTorrent treats end=0 as omitted, so trim
  // single-byte probes explicitly as well.
  const iterator = file[Symbol.asyncIterator](range)
  let remaining = expected
  let stopped = false
  let controller
  function stop() {
    if (stopped) return
    stopped = true
    request.signal.removeEventListener('abort', stop)
    readers.delete(stop)
    // An iterator waiting for an unavailable piece may never resolve next().
    // Close the HTTP response independently when the session ends.
    if (download && remaining > 0) controller?.error(new Error('Download interrupted'))
    else controller?.close()
    void iterator.return?.().catch(() => {})
  }
  const body = new ReadableStream({
    start(target) {
      controller = target
      readers.add(stop)
      request.signal.addEventListener('abort', stop, { once: true })
      if (request.signal.aborted) stop()
    },
    async pull(target) {
      try {
        const { done, value } = await iterator.next()
        if (stopped) return
        if (done) throw new Error('Torrent stream ended early')
        const chunk = value.subarray(0, remaining)
        target.enqueue(chunk)
        session.touched = Date.now()
        remaining -= chunk.length
        if (remaining === 0) stop()
      } catch (error) {
        if (stopped) return
        target.error(error)
        controller = null
        stop()
      }
    },
    cancel() {
      controller = null
      stop()
    },
  })
  return new Response(body, options)
}

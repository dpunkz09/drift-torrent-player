import type { NextApiRequest, NextApiResponse } from 'next'
import { once } from 'node:events'
import { savedResponse } from '../../lib/download-files.mjs'
import { allowed } from '../../lib/local.mjs'
import { getSession } from '../../lib/sessions.mjs'
import { streamVideo } from '../../lib/media.mjs'

export const config = { api: { bodyParser: false, responseLimit: false } }

export function downloadResponse(request: Request) {
  if (!allowed(request)) return new Response('Open Drift on this device to download.', { status: 403 })
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
  const params = new URL(request.url).searchParams
  // Saved playback must never fall back to a live torrent, even for a missing job.
  if (params.has('job') || params.has('play')) return savedResponse(request, params.get('job'))
  const session = getSession(params.get('id'))
  if (!session) return new Response('This stream has ended. Open the video again.', { status: 404 })
  if (!params.has('file')) return new Response('Choose a video to download.', { status: 400 })
  return streamVideo(request, session, params.get('file'), true)
}

// A native Node response preserves Content-Length for the browser's download
// manager. Next's App Router strips this header from streamed responses.
export default async function download(req: NextApiRequest, res: NextApiResponse) {
  const cancel = new AbortController()
  res.once('close', () => cancel.abort())
  const headers = new Headers()
  for (const key of ['host', 'origin', 'sec-fetch-site', 'range']) {
    const value = req.headers[key]
    if (typeof value === 'string') headers.set(key, value)
  }
  const url = new URL('http://localhost/api/download')
  for (const key of ['id', 'file', 'job', 'play']) {
    const value = req.query[key]
    if (typeof value === 'string') url.searchParams.set(key, value)
  }
  if (req.method !== 'HEAD' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, HEAD')
    res.status(405).end()
    return
  }
  const response = downloadResponse(
    new Request(url, { method: req.method, headers, signal: cancel.signal }),
  )
  res.statusCode = response.status
  response.headers.forEach((value, key) => res.setHeader(key, value))
  if (!response.body || req.method === 'HEAD') {
    res.end()
    return
  }
  const reader = response.body.getReader()
  try {
    while (!cancel.signal.aborted) {
      const { done, value } = await reader.read()
      if (done) break
      if (!res.write(value)) await once(res, 'drain', { signal: cancel.signal })
    }
    if (!cancel.signal.aborted) res.end()
  } catch {
    // A client cancellation or incomplete torrent should never look successful.
    cancel.abort()
    res.destroy()
  } finally {
    reader.releaseLock()
  }
}

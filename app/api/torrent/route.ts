import { allowed } from '../../../lib/local.mjs'
import { closeSession, createSession, describe, getSession } from '../../../lib/engine.mjs'
import { parseMagnet } from '../../../lib/magnet.mjs'
import { streamVideo } from '../../../lib/media.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function message(error: string, status: number) {
  return Response.json({ error }, { status })
}

export async function POST(req: Request) {
  if (!allowed(req)) return message('Open Drift on this device to start watching.', 403)
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return message('Could not open this video. Try again.', 415)
  if (Number(req.headers.get('content-length')) > 32768) return message('Magnet too long.', 413)
  const body = await req.json().catch(() => null)
  const source = body?.sample === true ? 'sample' : parseMagnet(body?.magnet)
  if (!source) return message('This magnet link is incomplete or unsupported. Try another link.', 400)
  const session = createSession(source)
  if (!session) return message('Close another stream and try again.', 429)
  return Response.json(describe(session, null), { status: 201 })
}

export async function GET(req: Request) {
  if (!allowed(req)) return message('Open Drift on this device to watch or download.', 403)
  const params = new URL(req.url).searchParams
  const session = getSession(params.get('id'))
  if (!session) return message('This stream has ended. Open the video again.', 404)
  if (params.has('file')) return streamVideo(req, session, params.get('file'))
  return Response.json(describe(session, params.get('selected')), {
    headers: { 'Cache-Control': 'no-store' },
  })
}

export const HEAD = GET

export async function DELETE(req: Request) {
  if (!allowed(req)) return message('Open Drift on this device to stop playback.', 403)
  closeSession(new URL(req.url).searchParams.get('id'))
  return new Response(null, { status: 204 })
}

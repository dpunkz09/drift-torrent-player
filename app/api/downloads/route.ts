import { allowed } from '../../../lib/local.mjs'
import { downloads, isTransferError } from '../../../lib/transfers.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'Cross-Origin-Resource-Policy': 'same-origin' },
  })
}

async function handle(request: Request) {
  if (!allowed(request)) return reply({ error: 'Open Drift on this device to manage downloads.' }, 403)
  try {
    if (request.method === 'GET') return reply(downloads().list())
    if (
      request.headers.get('content-type')?.split(';')[0] !== 'application/json' ||
      Number(request.headers.get('content-length')) > 4096
    )
      return reply({ error: 'Invalid download request.' }, 400)
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') return reply({ error: 'Choose a video to download.' }, 400)
    if (request.method === 'POST' && 'lookup' in body) return reply(downloads().lookup(body.lookup))
    if (request.method === 'POST') return reply({ item: downloads().add(body) }, 202)
    await downloads().control(body.id, body.action)
    return reply(downloads().list())
  } catch (error) {
    if (isTransferError(error)) return reply({ error: error.message }, error.status)
    return reply(
      { error: 'Could not access downloads. Check your available storage and try again.' },
      500,
    )
  }
}
export { handle as GET, handle as POST, handle as PATCH }

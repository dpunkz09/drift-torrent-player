import { catalog } from '../../../lib/apibay.mjs'
import { allowed } from '../../../lib/local.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  if (!allowed(request))
    return Response.json({ error: 'Open Drift on this device to search for videos.' }, { status: 403 })
  return catalog(request)
}

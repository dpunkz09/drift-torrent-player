// These are the only two upstream URLs the local catalog can request.
const base = 'https://apibay.org/'
const headers = { Accept: 'application/json', Referer: 'https://thepiratebay.org/' }
const maxBytes = 4 * 1024 * 1024

function number(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return 0
  const n = Number(value)
  return Number.isSafeInteger(n) && n >= 0 ? n : 0
}

function clean(value, limit = 200) {
  return typeof value === 'string' ? value.trim().slice(0, limit).toWellFormed() : ''
}

function normalize(raw, detail = false) {
  const id = number(raw?.id)
  const hash = clean(raw?.info_hash).toUpperCase()
  const name = clean(raw?.name, 500)
  if (!id || !name || !/^[A-F0-9]{40}$/.test(hash) || /^0+$/.test(hash)) return null
  const imdb = clean(raw.imdb)
  const added = number(raw.added)
  return {
    id: String(id),
    name,
    info_hash: hash,
    category: number(raw.category),
    seeders: number(raw.seeders),
    leechers: number(raw.leechers),
    num_files: number(raw.num_files),
    size: number(raw.size),
    added: added < 1e11 ? added : 0,
    username: clean(raw.username, 100),
    status: clean(raw.status, 40),
    imdb: /^tt\d+$/.test(imdb) ? imdb : '',
    ...(detail
      ? {
          descr: clean(raw.descr, 50000),
          language: clean(raw.language),
          textlanguage: clean(raw.textlanguage),
        }
      : {}),
  }
}

function failure(status, error) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })
}

async function jsonBody(response) {
  if (!response.body || Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel()
    throw new Error('Invalid API Bay response size')
  }
  const parts = []
  let size = 0
  for await (const part of response.body) {
    size += part.byteLength
    if (size > maxBytes) throw new Error('API Bay response too large')
    parts.push(part)
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}

export async function catalog(req, fetcher = fetch) {
  const params = new URL(req.url).searchParams
  const detail = params.has('id')
  const id = params.get('id') ?? ''
  const query = params.get('q')?.trim() ?? ''
  if (detail && params.has('q')) {
    return failure(400, 'Check the video link and try again.')
  }
  if (detail) return detailById(id, fetcher, req.signal)
  if (!query || query.length > 200) return failure(400, 'Enter a title of up to 200 characters.')
  if (/magnet\s*:|urn:btih:/i.test(query))
    return failure(400, 'Paste magnet links in the player instead of search.')

  return requestCatalog('', query, fetcher, req.signal)
}

// Share the validation and upstream request with server-rendered watch pages.
// No round trip through our own HTTP server or request-derived origin.
export async function detailById(id, fetcher = fetch, signal = undefined) {
  if (typeof id !== 'string' || !/^[1-9]\d{0,14}$/.test(id))
    return failure(400, 'Check the video link and try again.')
  return requestCatalog(id, '', fetcher, signal)
}

async function requestCatalog(id, query, fetcher, callerSignal) {
  const detail = !!id
  const path = detail ? 't.php?id=' + id : 'q.php?q=' + encodeURIComponent(query) + '&cat=200'
  const timeout = AbortSignal.timeout(12000)
  const signal = callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout
  try {
    const upstream = await fetcher(base + path, {
      headers,
      signal,
      cache: 'no-store',
      redirect: 'error',
    })
    if (!upstream.ok) {
      await upstream.body?.cancel()
      if (upstream.status === 429)
        return failure(429, 'Too many searches. Please try again in a minute.')
      if (detail && upstream.status === 404) return failure(404, 'This listing is no longer available.')
      return failure(502, 'This service is temporarily unavailable. Try again later.')
    }
    const data = await jsonBody(upstream)
    const settings = { headers: { 'Cache-Control': 'private, no-store' } }
    if (detail) {
      const entry = normalize(data, true)
      if (!entry || entry.id !== id) return failure(404, 'This listing is no longer available.')
      return Response.json({ entry }, settings)
    }
    if (!Array.isArray(data)) return failure(502, 'Could not load search results. Please try again.')
    const seen = new Set()
    const results = []
    for (const row of data) {
      // API Bay sometimes represents an empty response as an id=0 record.
      const entry = normalize(row)
      if (!entry || seen.has(entry.info_hash)) continue
      seen.add(entry.info_hash)
      results.push(entry)
    }
    if (data.length && !results.length && !data.some((row) => String(row?.id) === '0')) {
      return failure(502, 'Could not read the results. Try another search.')
    }
    return Response.json({ results }, settings)
  } catch (err) {
    if (signal.aborted || err?.name === 'TimeoutError')
      return failure(504, 'API Bay took too long to respond. Try again.')
    return failure(502, 'Could not load this listing. Check your connection and try again.')
  }
}

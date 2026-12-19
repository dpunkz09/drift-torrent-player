/** @param {Request} req */
export function allowed(req) {
  const host = (req.headers.get('host') ?? '').toLowerCase()
  const origin = req.headers.get('origin')
  const site = req.headers.get('sec-fetch-site')

  const isLocal =
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)

  const isDomain = host === 'drift.jpaworx.com'

  if (!isLocal && !isDomain) return false

  if (site && site !== 'same-origin' && site !== 'none') {
    return false
  }

  if (origin) {
    return isDomain
      ? origin === 'https://drift.jpaworx.com'
      : origin === 'http://' + host ||
        origin === 'https://' + host
  }

  return true
}
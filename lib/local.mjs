/** @param {Request} req */
export function allowed(req) {
  const host = req.headers.get('host') ?? ''
  const origin = req.headers.get('origin')
  const site = req.headers.get('sec-fetch-site')
  return (
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) &&
    (!site || site === 'same-origin' || site === 'none') &&
    (!origin || origin === 'http://' + host || origin === 'https://' + host)
  )
}

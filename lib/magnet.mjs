// Rebuild an explicit v1 magnet. Never pass arbitrary input (paths, URLs,
// web seeds, peer addresses, or exact-source metadata URLs) to client.add().
export function parseMagnet(raw) {
  if (typeof raw !== 'string' || raw.length > 16384 || !/^magnet:\?/i.test(raw.trim())) return null
  const params = new URLSearchParams(raw.trim().slice(8))
  const topic = params.getAll('xt').find((t) => /^urn:btih:([0-9a-f]{40}|[a-z2-7]{32})$/i.test(t))
  if (!topic) return null

  const hash = topic.slice(9).toUpperCase()
  let magnet = 'magnet:?xt=urn:btih:' + hash
  const name = params.get('dn')?.trim().slice(0, 200)
  if (name) magnet += '&dn=' + encodeURIComponent(name.toWellFormed())
  for (const tracker of new Set(params.getAll('tr').slice(0, 32))) {
    if (!URL.canParse(tracker)) continue
    const url = new URL(tracker)
    if (!['udp:', 'https:', 'http:', 'wss:'].includes(url.protocol) || url.username || url.password)
      continue
    // Use tracker hostnames only. The local app still requires trusted magnets.
    if (
      !/^[\w.-]+\.[a-z]{2,}$/i.test(url.hostname) ||
      /\.(localhost|local|internal)$/i.test(url.hostname)
    )
      continue
    magnet += '&tr=' + encodeURIComponent(tracker)
  }
  return { magnet, hash, name }
}

// API Bay gives us a v1 info hash. Peer discovery uses WebTorrent's DHT.
// Encode the title as a single value so it cannot change magnet parameters.
export function magnetFor(entry) {
  if (!/^[a-f0-9]{40}$/i.test(entry.info_hash) || /^0+$/.test(entry.info_hash)) {
    throw new Error('Missing or invalid torrent info hash.')
  }
  return (
    'magnet:?xt=urn:btih:' +
    entry.info_hash.toUpperCase() +
    '&dn=' +
    encodeURIComponent(entry.name.trim().slice(0, 200).toWellFormed())
  )
}

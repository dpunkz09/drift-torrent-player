// Torrent filenames are supplied by other peers. Preserve the video extension
// and send both a plain ASCII name and an encoded UTF-8 name for browsers.
export function safeName(name) {
  const leaf = String(name).toWellFormed().split(/[\\/]/).pop()
  const suffix = leaf.match(/\.[a-z0-9]{1,5}$/i)?.[0] || ''
  let stem = leaf
    .slice(0, leaf.length - suffix.length)
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>:"|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim()
  if (/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(stem)) stem = '_' + stem
  // Bound common filesystem filenames by bytes, including multi-byte characters.
  stem = stem.slice(0, 180).toWellFormed()
  while (Buffer.byteLength(stem) > 220) stem = stem.slice(0, -1).toWellFormed()
  return (stem.trim() || 'video') + suffix
}

export function attachment(name) {
  const filename = safeName(name)
  const ascii = filename.replace(/[^\x20-\x7e]|[%;]/g, '_')
  const utf8 = encodeURIComponent(filename).replace(
    /['()*]/g,
    (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase(),
  )
  return 'attachment; filename="' + ascii + "\"; filename*=UTF-8''" + utf8
}

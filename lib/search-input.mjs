// A pasted listing URL is treated only as an ID. Never forward a caller's
// URL or a pasted magnet to a third-party search service.
export function listingId(input) {
  return (
    /^(?:id:\s*|https:\/\/apibay\.org\/t\.php\?id=)([1-9]\d{0,14})$/i.exec(input.trim())?.[1] ?? null
  )
}

/** @type {import('next').NextConfig} */
export default {
  devIndicators: false,
  // Resolve watch metadata before sending the head, including to link unfurlers.
  htmlLimitedBots: /.*/,
  async headers() {
    return [
      ...['/watch/:id', '/downloads'].map((source) => ({
        source,
        headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'none'" }],
      })),
      ...['/api/:path*', '/Afterglow.mp4', '/downloads'].map((source) => ({
        source,
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, nosnippet' }],
      })),
    ]
  },
  serverExternalPackages: ['webtorrent', 'fs-chunk-store'],
  outputFileTracingIncludes: {
    '/api/torrent': ['./public/Afterglow.mp4'],
    '/api/downloads': ['./public/Afterglow.mp4'],
  },
}

import { ImageResponse } from 'next/og'
import sharp from 'sharp'
import { join } from 'node:path'

export const alt = 'Drift torrent video player over a mountain sunset'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default async function SocialCard() {
  // The sharing card is pre-rendered from the bundled landscape at build time.
  const background = await sharp(join(process.cwd(), 'public', 'valley.webp'))
    .resize(size.width, size.height, { fit: 'cover' })
    .jpeg({ quality: 92 })
    .toBuffer()
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        position: 'relative',
        color: 'white',
        backgroundColor: '#0b0c0f',
      }}
    >
      <img
        width={size.width}
        height={size.height}
        src={'data:image/jpeg;base64,' + background.toString('base64')}
        alt=""
      />
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          padding: '60px 72px',
          backgroundImage: 'linear-gradient(180deg,rgba(6,7,14,0) 28%,rgba(6,7,14,0.96) 100%)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            fontSize: 102,
            letterSpacing: -5,
            fontWeight: 700,
          }}
        >
          <svg viewBox="0 0 40 40" width="94" height="94" style={{ marginRight: 18 }}>
            <path
              fill="#ff774d"
              d="M5 6.6c0-4 4.3-6.5 7.8-4.5l23 13.4c3.4 2 3.4 7 0 9l-23 13.4c-3.5 2-7.8-.5-7.8-4.5V26l10-5.8v6.3L26.2 20 5 7.7z"
            />
            <path fill="#ff986b" d="m5 12 10.6 6L5 24.2z" />
          </svg>
          Drift
        </div>
        <div style={{ display: 'flex', fontSize: 46, letterSpacing: -1.5, marginTop: 8 }}>
          Torrent video player for magnet links
        </div>
      </div>
    </div>,
    size,
  )
}

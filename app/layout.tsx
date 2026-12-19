import type { Metadata, Viewport } from 'next'
import { indexable, origin } from '../lib/site.mjs'
import '@fontsource-variable/manrope'
import './globals.css'
import './search.css'
import './guide.css'

export const metadata: Metadata = {
  metadataBase: origin,
  applicationName: 'Drift',
  referrer: 'no-referrer',
  robots: indexable
    ? {
        index: true,
        follow: true,
        googleBot: { index: true, follow: true, 'max-image-preview': 'large' },
      }
    : { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: '#0b0c0f',
  colorScheme: 'dark',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}

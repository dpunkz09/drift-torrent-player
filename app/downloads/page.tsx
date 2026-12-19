import { ArrowLeft } from 'lucide-react'
import Brand from '../../components/Brand'
import DownloadManager from '../../components/DownloadManager'
import './downloads.css'

export const metadata = {
  title: 'Downloads | Drift',
  robots: { index: false, follow: false },
}

export default function DownloadsPage() {
  return (
    <>
      <header>
        <div className="wrap header-row">
          <a className="home-link" href="/" aria-label="Drift home">
            <Brand />
          </a>
          <a className="back-player" href="/">
            <ArrowLeft size={17} /> Back to player
          </a>
        </div>
      </header>
      <main className="wrap downloads">
        <h1>Downloads</h1>
        <p className="dl-lead">
          You can close this tab or switch videos. When Drift restarts, downloads resume automatically
          unless you paused them.
        </p>
        <DownloadManager />
        <footer>
          Need help? <a href="/guide#downloads">Read the download guide</a>
        </footer>
      </main>
    </>
  )
}

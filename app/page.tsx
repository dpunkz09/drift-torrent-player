import DriftApp from '../components/DriftApp'
import { metadataFor, structuredData } from '../lib/site.mjs'

export const metadata = metadataFor('home')

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData('home') }} />
      <DriftApp />
      <footer className="wrap about-drift">
        <h2>Watch now or save a video for later</h2>
        <p>
          Paste a magnet link or search by title to start watching. Select <b>Download</b> to save the
          current video, or open <b>Video files</b> to choose another one.
        </p>
      </footer>
    </>
  )
}

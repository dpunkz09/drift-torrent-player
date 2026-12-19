import { BookOpen, Download } from 'lucide-react'
import Brand from '../../components/Brand'
import { metadataFor, structuredData } from '../../lib/site.mjs'

export const metadata = metadataFor('guide')

export default function Guide() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData('guide') }} />
      <header>
        <div className="wrap header-row">
          <a className="home-link" href="/" aria-label="Drift player">
            <Brand />
          </a>
          <span className="guide-name">
            <BookOpen size={18} />
            Player guide
          </span>
        </div>
      </header>
      <main className="wrap guide">
        <article>
          <h1>Watch and download videos</h1>
          <p className="lead">Start watching while a video loads, or save a copy to play offline.</p>
          <h2>Find a video</h2>
          <p>
            Choose <strong>Search torrents</strong> and enter a title. Select a result to read its
            details, then choose <strong>Watch</strong>. If you already have a magnet link, paste it on
            the <a href="/">home page</a> and choose <strong>Stream</strong>.
          </p>
          <p>
            Drift plays a saved copy first. For a new torrent with multiple videos, it starts the largest
            video by default. Open <strong>Video files</strong> to choose another episode or clip. Use{' '}
            <strong>Copy link</strong> on a watch page to save its address for later.
          </p>
          <h2>Continue watching</h2>
          <p>
            Reopen a video on its watch page or in <a href="/downloads">Downloads</a> to continue where
            you stopped. When you see <strong>Saved on device</strong>, the player is using your local
            copy. If you’re offline, open Downloads directly.
          </p>
          <p>
            Each episode has its own place in this browser. Select <strong>Start over</strong> when the
            video resumes to go back to the beginning. Finished videos start at the beginning next time.
            To forget all saved places, open <strong>Settings → Clear playback positions</strong>.
          </p>
          <h2 id="downloads">Save a video for offline viewing</h2>
          <ol>
            <li>
              Select <strong>Download</strong> below the player. On smaller screens, look for the{' '}
              <Download aria-label="download" size={17} className="guide-download" /> icon.
            </li>
            <li>
              To save a different video, open <strong>Video files</strong> and select the download button
              next to its name. Check the file size to make sure you have enough space.
            </li>
            <li>
              Open <a href="/downloads">Downloads</a> to check progress. You can close the player tab or
              switch videos while a download runs. Keep Drift running on your computer.
            </li>
          </ol>
          <h3>Pause, resume or cancel</h3>
          <p>
            Choose <strong>Pause</strong> to keep your progress and <strong>Resume</strong> to continue
            where you left off. When Drift restarts, unfinished downloads resume automatically. Downloads
            you paused stay paused. Choose <strong>Cancel</strong> and confirm to delete the unfinished
            file.
          </p>
          <h3>Play a saved video</h3>
          <p>
            Open <a href="/downloads">Downloads</a>, select <strong>Completed</strong> and choose{' '}
            <strong>Play</strong>. Drift plays the saved file directly, even when you’re offline. You can
            skip ahead, add subtitles or watch in fullscreen. Select × to return to your downloads.
          </p>
          <p>
            Find the original in the folder shown on the Downloads page. Choose{' '}
            <strong>Save a copy</strong> to keep another copy through your browser. Removing an item from
            the list leaves the video on your device.
          </p>
          <h2>Control playback</h2>
          <p>
            If a video starts muted, choose <strong>Sound on</strong>. To start videos yourself, turn off{' '}
            <strong>Autoplay videos</strong> in <strong>Settings</strong>. You can still download a video
            without playing it.
          </p>
          <p>
            Use the captions button to load a subtitle file ending in <strong>.vtt</strong>. Select the
            speed control to slow down or speed up a video. For keyboard controls, choose{' '}
            <strong>How it works</strong> at the top of the player.
          </p>
          <h2>When a video won’t play</h2>
          <h3>Why is the video still loading?</h3>
          <p>
            Drift needs other people sharing the video to be online. Check your internet connection or
            try a result with more seeders. Jumping ahead can also take a moment.
          </p>
          <h3>Why can I hear sound but see no picture?</h3>
          <p>
            Your browser may not support the video format. Try an MP4 marked H.264, or download the video
            and open it in a player such as VLC. For streaming in VLC, choose{' '}
            <strong>Video files → Copy link for VLC</strong> and open it as a network stream on the same
            device. Keep the Drift tab open.
          </p>
          <h2>Disconnect when you’re done</h2>
          <p>
            Other peers can see your IP address and receive parts of the video while you’re connected.
            Only watch and download videos you have permission to share. Select × to stop playback. To
            stop all sharing, also pause or cancel any active downloads in{' '}
            <a href="/downloads">Downloads</a>.
          </p>
          <a className="return-link" href="/">
            Back to the player
          </a>
        </article>
      </main>
    </>
  )
}

'use client'

import Brand from '../components/Brand'

export default function PageError({ retry }: { retry: () => void }) {
  return (
    <>
      <header>
        <div className="wrap header-row">
          <a className="home-link" href="/" aria-label="Drift home">
            <Brand />
          </a>
        </div>
      </header>
      <main className="wrap guide">
        <h1>We couldn’t open this page</h1>
        <p>
          Try again, or go <a href="/">back to the player</a> to choose another video.
        </p>
        <button className="secondary" onClick={retry}>
          Try again
        </button>
      </main>
    </>
  )
}

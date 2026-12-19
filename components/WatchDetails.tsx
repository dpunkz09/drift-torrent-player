import { useState } from 'react'
import { Check, ExternalLink, Film, Link2 } from 'lucide-react'
import { bytes, type WatchInfo } from '../lib/types'

export function WatchHeading({ watch }: { watch: WatchInfo }) {
  const [state, setState] = useState<'ready' | 'copied' | 'manual'>('ready')
  const path = '/watch/' + watch.id
  async function copy() {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href)
      setState('copied')
      setTimeout(() => setState('ready'), 2500)
    } catch {
      setState('manual')
    }
  }
  return (
    <>
      <div className="watch-heading">
        <div>
          <h1>
            {watch.title} {watch.year && <span>({watch.year})</span>}
          </h1>
          <div className="watch-tags">
            {watch.quality && <b>{watch.quality}</b>}
            {watch.codec && <b>{watch.codec}</b>}
            {watch.size > 0 && <span>{bytes(watch.size)}</span>}
            {watch.files > 0 && (
              <span>
                {watch.files} {watch.files === 1 ? 'file' : 'files'}
              </span>
            )}
          </div>
        </div>
        <button
          className="watch-copy"
          onClick={copy}
          aria-label="Copy watch link"
          title="Copy watch link"
        >
          {state === 'copied' ? <Check size={17} /> : <Link2 size={17} />}{' '}
          <span>{state === 'copied' ? 'Copied' : 'Copy link'}</span>
        </button>
      </div>
      {state === 'manual' && (
        <input
          className="manual-magnet"
          aria-label="Watch link to copy"
          readOnly
          value={new URL(path, window.location.origin).href}
          onFocus={(e) => e.target.select()}
        />
      )}
    </>
  )
}

export function WatchDetails({ watch }: { watch: WatchInfo }) {
  const [failed, setFailed] = useState(false)
  return (
    <section className="watch-about" aria-label="About the video">
      <div className="watch-art">
        {watch.poster && !failed ? (
          <img
            src={watch.poster}
            referrerPolicy="no-referrer"
            alt={watch.movie + ' poster'}
            width={136}
            height={204}
            onError={() => setFailed(true)}
          />
        ) : (
          <div className="watch-fallback">
            <Film size={23} />
            <strong>{watch.title}</strong>
          </div>
        )}
      </div>
      <div className="watch-text">
        <h2>Overview</h2>
        <p>{watch.description}</p>
        <div className="watch-source">
          <span className="seeds">
            {watch.seeders} {watch.seeders === 1 ? 'seeder' : 'seeders'}
          </span>
          <span>
            {watch.leechers} {watch.leechers === 1 ? 'leecher' : 'leechers'}
          </span>
          {watch.imdb && (
            <a
              href={'https://www.imdb.com/title/' + watch.imdb + '/'}
              target="_blank"
              rel="noopener noreferrer"
            >
              IMDb <ExternalLink size={13} />
            </a>
          )}
        </div>
        <p className="watch-release">{watch.release}</p>
      </div>
    </section>
  )
}

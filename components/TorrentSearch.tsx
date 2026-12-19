import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  CircleAlert,
  Copy,
  ExternalLink,
  LoaderCircle,
  Play,
  Search,
  X,
} from 'lucide-react'
import { listingId } from '../lib/search-input.mjs'
import { magnetFor } from '../lib/magnet.mjs'
import { bytes, type Details, type Listing } from '../lib/types'
import Dialog from './Dialog'

interface Props {
  visible: boolean
  dismiss: () => void
}

class SearchError extends Error {}

async function getCatalog<T>(query: string, controller: AbortController): Promise<T> {
  const response = await fetch('/api/search?' + query, {
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(16000)]),
    cache: 'no-store',
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data)
    throw new SearchError(data?.error || 'Search is unavailable. Please try again.')
  return data
}

function date(value: number) {
  return value
    ? new Date(value * 1000).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : ''
}

function ListingDetails({ item, initial }: { item: Listing; initial: Details | null }) {
  const [entry, setEntry] = useState<Details | null>(initial)
  const [failure, setFailure] = useState('')
  const [attempt, retry] = useState(0)
  const [copy, setCopy] = useState<'ready' | 'copied' | 'manual'>('ready')
  const magnet = magnetFor(item)

  useEffect(() => {
    if (initial) return
    const controller = new AbortController()
    setFailure('')
    getCatalog<{ entry: Details }>('id=' + encodeURIComponent(item.id), controller)
      .then(({ entry }) => {
        if (controller.signal.aborted) return
        if (entry.info_hash !== item.info_hash)
          throw new SearchError('The listing has changed. Search again to refresh the results.')
        setEntry(entry)
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setFailure(
            e instanceof SearchError ? e.message : 'Could not load details. Check your connection.',
          )
      })
    return () => controller.abort()
  }, [item.id, item.info_hash, attempt, initial])

  async function copyMagnet() {
    try {
      await navigator.clipboard.writeText(magnet)
      setCopy('copied')
    } catch {
      setCopy('manual')
    }
  }

  const record = entry || item
  return (
    <div className="listing-details" id={'listing-' + item.id}>
      <div className="listing-tools">
        <button className="secondary" onClick={copyMagnet}>
          {copy === 'copied' ? <Check size={15} /> : <Copy size={15} />}
          {copy === 'copied' ? 'Copied' : 'Copy magnet'}
        </button>
        {record.imdb && (
          <a
            href={'https://www.imdb.com/title/' + record.imdb + '/'}
            target="_blank"
            rel="noopener noreferrer"
          >
            IMDb <ExternalLink size={14} />
          </a>
        )}
      </div>
      {copy === 'manual' && (
        <input
          className="manual-magnet"
          readOnly
          aria-label="Magnet link to copy"
          value={magnet}
          onFocus={(e) => e.target.select()}
        />
      )}
      <dl>
        {record.username && (
          <div>
            <dt>Uploaded by</dt>
            <dd>
              {record.username}
              {record.status && record.status !== 'member' && (
                <span className="uploader">{record.status}</span>
              )}
            </dd>
          </div>
        )}
        {record.added > 0 && (
          <div>
            <dt>Added</dt>
            <dd>{date(record.added)}</dd>
          </div>
        )}
        {entry?.language && (
          <div>
            <dt>Language</dt>
            <dd>{entry.language}</dd>
          </div>
        )}
        {entry?.textlanguage && (
          <div>
            <dt>Subtitles</dt>
            <dd>{entry.textlanguage}</dd>
          </div>
        )}
      </dl>
      {failure ? (
        <p role="alert">
          {failure}{' '}
          <button className="again" onClick={() => retry((n) => n + 1)}>
            Retry
          </button>
        </p>
      ) : !entry ? (
        <p role="status">Loading description…</p>
      ) : entry.descr ? (
        <pre tabIndex={0} aria-label="Torrent description">
          {entry.descr}
        </pre>
      ) : (
        <p>No description provided.</p>
      )}
    </div>
  )
}

type Sort = 'seeders' | 'added' | 'size'

export default function TorrentSearch({ visible, dismiss }: Props) {
  const field = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | null>(null)
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [results, setResults] = useState<Listing[] | null>(null)
  const [direct, setDirect] = useState<Details | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sort, setSort] = useState<Sort>('seeders')

  useEffect(() => {
    if (visible) field.current?.focus()
    else setBusy(false)
    return () => pending.current?.abort()
  }, [visible])

  if (!visible) return null

  async function search() {
    const text = query.trim()
    const id = listingId(text)
    pending.current?.abort()
    setResults(null)
    setDirect(null)
    setExpanded(null)
    setBusy(false)
    setError('')
    if (!text || /magnet\s*:|urn:btih:/i.test(text)) {
      setError(!text ? 'Enter a video title.' : 'Use the magnet field on the player for magnet links.')
      field.current?.focus()
      return
    }
    if (!id && /^(https?:\/\/|id:)/i.test(text)) {
      setError('Enter a video title or paste a link to an API Bay listing.')
      return
    }
    const controller = new AbortController()
    pending.current = controller
    setSubmitted(text)
    setBusy(true)
    try {
      if (id) {
        const { entry } = await getCatalog<{ entry: Details }>('id=' + id, controller)
        if (!controller.signal.aborted) {
          setDirect(entry)
          setResults([entry])
          setExpanded(entry.id)
        }
        return
      }
      const response = await getCatalog<{ results: Listing[] }>(
        'q=' + encodeURIComponent(text),
        controller,
      )
      if (!controller.signal.aborted) setResults(response.results)
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof SearchError ? e.message : 'Search failed. Check your connection and try again.',
        )
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const sorted = results?.slice().sort((a, b) => b[sort] - a[sort] || b.seeders - a.seeders)
  return (
    <Dialog title="Search torrents" dismiss={dismiss} className="search-dialog">
      <form
        className="search-form"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          void search()
        }}
      >
        <div className="field">
          <Search className="accent" size={21} />
          <input
            type="search"
            ref={field}
            autoComplete="off"
            maxLength={200}
            spellCheck="false"
            aria-label="Video title"
            placeholder="Video title or API Bay link…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setError('')
            }}
          />
          {query && (
            <button
              className="icon"
              type="button"
              aria-label="Clear search"
              onClick={() => {
                pending.current?.abort()
                setQuery('')
                setResults(null)
                setDirect(null)
                setExpanded(null)
                setError('')
                setBusy(false)
                field.current?.focus()
              }}
            >
              <X size={18} />
            </button>
          )}
        </div>
        <button type="submit" className="stream" disabled={busy && query.trim() === submitted}>
          {busy && <LoaderCircle className="spin" size={16} />}Search
        </button>
      </form>
      {busy ? (
        <p className="catalog-message" role="status">
          Searching API Bay for “{submitted}”…
        </p>
      ) : error ? (
        <p className="catalog-message" role="alert">
          <CircleAlert size={18} />
          {error}
        </p>
      ) : !sorted ? (
        <p className="catalog-message">
          Drift searches API Bay for videos. Only watch or download videos you have permission to share.
        </p>
      ) : !sorted.length ? (
        <p className="catalog-message" role="status">
          No video results for “{submitted}”. Try a shorter title.
        </p>
      ) : (
        <>
          <div className="search-summary">
            <span role="status">
              {sorted.length} {sorted.length === 1 ? 'result' : 'results'} for “{submitted}”
            </span>
            {sorted.length > 1 && (
              <label>
                <select
                  value={sort}
                  aria-label="Sort results"
                  onChange={(e) => setSort(e.target.value as Sort)}
                >
                  <option value="seeders">Most seeders</option>
                  <option value="added">Newest first</option>
                  <option value="size">Largest first</option>
                </select>
                <ChevronDown size={15} />
              </label>
            )}
          </div>
          <ul className="result-list">
            {sorted.map((item) => {
              const isOpen = expanded === item.id
              return (
                <li key={item.info_hash}>
                  <div className="listing">
                    <button
                      className="listing-toggle"
                      aria-expanded={isOpen}
                      aria-controls={isOpen ? 'listing-' + item.id : undefined}
                      onClick={() => setExpanded(isOpen ? null : item.id)}
                    >
                      <ChevronDown size={17} />
                      <span className="listing-text">
                        <strong>{item.name}</strong>
                        <span className="listing-meta">
                          <span className="seeds">
                            {item.seeders} {item.seeders === 1 ? 'seeder' : 'seeders'}
                          </span>
                          <span>
                            {item.leechers} {item.leechers === 1 ? 'leecher' : 'leechers'}
                          </span>
                          <span>{bytes(item.size)}</span>
                          <span>
                            {item.num_files} {item.num_files === 1 ? 'file' : 'files'}
                          </span>
                          {item.added > 0 && <span className="listing-date">{date(item.added)}</span>}
                        </span>
                      </span>
                    </button>
                    <a
                      className="play-listing"
                      href={'/watch/' + item.id}
                      aria-label={'Watch ' + item.name}
                      title="Open watch page"
                    >
                      <Play size={15} fill="currentColor" />
                      <span>Watch</span>
                    </a>
                  </div>
                  {isOpen && <ListingDetails item={item} initial={direct} />}
                </li>
              )
            })}
          </ul>
          <small className="catalog-note">
            Select a title for details or choose Watch to play or download a video.
          </small>
        </>
      )}
    </Dialog>
  )
}

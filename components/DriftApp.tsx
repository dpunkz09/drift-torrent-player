'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  ChevronDown,
  CircleHelp,
  Clipboard,
  Download,
  FileVideo2,
  HardDrive,
  History,
  ListVideo,
  LoaderCircle,
  Magnet,
  Play,
  Search,
  Settings,
  Trash2,
  UsersRound,
  X,
} from 'lucide-react'
import Brand from './Brand'
import DownloadLink from './DownloadLink'
import { WatchDetails, WatchHeading } from './WatchDetails'
import TorrentSearch from './TorrentSearch'
import { clearPositions, lastFile } from '../lib/positions.mjs'
import { initialVideo, localChoice } from '../lib/playback.mjs'
import StreamLink from './StreamLink'
import Dialog from './Dialog'
import Player from './Player'
import { parseMagnet } from '../lib/magnet.mjs'
import {
  bytes,
  type Entry,
  type Preferences,
  type Torrent,
  type VideoFile,
  type WatchInfo,
} from '../lib/types'

const api = '/api/torrent'
const historyKey = 'drift.history'
const prefsKey = 'drift.preferences'
const defaults: Preferences = { autoplay: true, remember: false }
const titles = { history: 'History', help: 'How it works', settings: 'Settings', files: 'Video files' }
type SavedSelection = { group: string; files: VideoFile[]; magnet: string }
type Panel = keyof typeof titles | 'search'

function discard(id: string) {
  void fetch(api + '?id=' + id, { method: 'DELETE', keepalive: true }).catch(() => {})
}

class PlaybackError extends Error {}

async function request<T = Torrent>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    cache: 'no-store',
    signal: AbortSignal.timeout(18000),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data)
    throw new PlaybackError(data?.error || 'Could not connect to Drift. Please try again.')
  return data
}

export default function DriftApp({ watch }: { watch?: WatchInfo }) {
  const [input, setInput] = useState('')
  const [feedback, setFeedback] = useState('')
  const [downloadNotice, setDownloadNotice] = useState('')
  const [library, setLibrary] = useState<SavedSelection | null>(null)
  const [cleared, setCleared] = useState('')
  const [active, setActive] = useState<Torrent | null>(null)
  const [previewDismissed, setPreviewDismissed] = useState(false)
  const [starting, setStarting] = useState(false)
  const [selected, setSelected] = useState<VideoFile | null>(null)
  const [sample, setSample] = useState(!watch)
  const [manualStart, setManualStart] = useState(false)
  const openedWatch = useRef(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [history, setHistory] = useState<Entry[]>([])
  const [prefs, setPrefs] = useState<Preferences>(defaults)
  const field = useRef<HTMLInputElement>(null)
  const revision = useRef(0)
  const current = useRef<{ id: string; magnet: string; preferred?: number; browse?: boolean } | null>(
    null,
  )
  const [restored, setRestored] = useState(false)
  const poll = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const playingIndex = useRef<number | undefined>(undefined)
  const loading = starting || active?.state === 'connecting'
  const files = active?.files ?? library?.files ?? []
  const local = !active && !loading && files.length > 0
  const positionId =
    selected && (library || sample) ? (library?.group ?? 'sample') + ':' + selected.index : undefined
  const preview =
    !watch && restored && prefs.autoplay && !previewDismissed && !starting && !active && !local
  const src = preview
    ? '/Afterglow.mp4'
    : selected?.savedId
      ? '/api/download?job=' + selected.savedId + '&play=1'
      : selected && active && !active.error
        ? api + '?id=' + active.id + '&file=' + selected.index
        : undefined

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(prefsKey) || '{}')
      const prefs = { ...defaults, ...saved }
      setPrefs(prefs)
      const storage = prefs.remember ? localStorage : sessionStorage
      const items = JSON.parse(storage.getItem(historyKey) || '[]')
      if (Array.isArray(items)) setHistory(items)
    } catch {
      /* Storage is optional in private browsing. */
    }
    setRestored(true)
    function leave() {
      revision.current++
      clearTimeout(poll.current)
      if (current.current) discard(current.current.id)
      current.current = null
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) {
        setDownloadNotice('')
        setPreviewDismissed(true)
        setActive(null)
        setLibrary(null)
        setStarting(false)
        setSelected(null)
        setSample(!watch)
        setPanel(null)
      }
    }
    function help(event: KeyboardEvent) {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        document.querySelector('dialog[open]')
      )
        return
      if (event.key === '?') setPanel('help')
      if (event.key === '/' && !document.fullscreenElement) {
        event.preventDefault()
        setPanel('search')
      }
    }
    window.addEventListener('keydown', help)
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('keydown', help)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', restore)
      leave()
    }
  }, [])

  useEffect(() => {
    if (!restored) return
    try {
      localStorage.setItem(prefsKey, JSON.stringify(prefs))
      const store = prefs.remember ? localStorage : sessionStorage
      const other = prefs.remember ? sessionStorage : localStorage
      if (history.length) store.setItem(historyKey, JSON.stringify(history))
      else store.removeItem(historyKey)
      other.removeItem(historyKey)
    } catch {
      /* Keep in-memory controls available without storage. */
    }
  }, [history, prefs, restored])

  function saving(message: string) {
    setPanel((panel) => (panel === 'files' ? null : panel))
    setDownloadNotice(message)
  }

  function stop() {
    setDownloadNotice('')
    setManualStart(false)
    setPreviewDismissed(true)
    revision.current++
    clearTimeout(poll.current)
    if (current.current) discard(current.current.id)
    current.current = null
    playingIndex.current = undefined
    setActive(null)
    setLibrary(null)
    setStarting(false)
    setSelected(null)
    setSample(!watch)
    setPanel(null)
  }

  const autoplay = useRef(prefs.autoplay)
  useEffect(() => {
    autoplay.current = prefs.autoplay
  }, [prefs.autoplay])

  function select(video: VideoFile, magnet = current.current?.magnet ?? library?.magnet) {
    setPanel(null)
    playingIndex.current = video.index
    setSelected(video)
    if (magnet) {
      const item = { magnet, name: video.name, index: video.index, time: Date.now(), watchId: watch?.id }
      setHistory((old) =>
        [item, ...old.filter((e) => e.magnet !== magnet || e.index !== video.index)].slice(0, 20),
      )
    }
  }

  function chooseFile(video: VideoFile) {
    const saved = library?.files.find((f) => f.index === video.index)
    if (saved && active && current.current) {
      revision.current++
      clearTimeout(poll.current)
      discard(current.current.id)
      current.current = null
      setActive(null)
    }
    select(saved || video)
  }

  async function pollSession(rev: number) {
    const stream = current.current
    if (!stream || revision.current !== rev) return
    try {
      const data = await request(api + '?id=' + stream.id + '&selected=' + (playingIndex.current ?? ''))
      if (revision.current !== rev) return
      setActive(data)
      if (data.error) return
      if (data.state === 'ready' && playingIndex.current === undefined) {
        const pick = stream.browse
          ? undefined
          : initialVideo(data.files, stream.preferred, autoplay.current)
        if (pick) select(pick)
        else if (stream.preferred !== -1) {
          stream.preferred = -1
          setPanel('files')
        }
      }
      poll.current = setTimeout(() => void pollSession(rev), data.state === 'ready' ? 1400 : 750)
    } catch {
      if (revision.current !== rev) return
      stop()
      setFeedback('The connection was lost. Reopen the video to try again.')
    }
  }

  function startWatch(mode: 'auto' | 'play' | 'files' = 'auto') {
    if (!watch) return
    openedWatch.current = true
    const file = /^#file=([0-9]{1,9})$/.exec(window.location.hash)
    void open(watch.magnet, file ? Number(file[1]) : undefined, mode)
  }

  // Only open a video in a visible browser after the saved preference
  // has loaded. Server rendering, link previews and metadata never start it.
  useEffect(() => {
    if (!watch || !restored || !prefs.autoplay || openedWatch.current) return
    const begin = () => {
      if (!openedWatch.current && document.visibilityState === 'visible') startWatch()
    }
    begin()
    document.addEventListener('visibilitychange', begin)
    return () => document.removeEventListener('visibilitychange', begin)
  }, [watch, restored, prefs.autoplay])

  async function open(
    raw: string | null,
    preferred?: number,
    mode: 'auto' | 'play' | 'files' | 'all' = 'auto',
  ) {
    const parsed = raw === null ? null : parseMagnet(raw)
    if (raw !== null && !parsed) {
      setFeedback('This magnet link is incomplete or unsupported. Copy the full link and try again.')
      field.current?.focus()
      return
    }
    stop()
    setFeedback('')
    setManualStart(mode === 'play')
    const browse = mode === 'files' || mode === 'all'
    if (browse) setPanel('files')
    setSample(!parsed)
    setStarting(true)
    const rev = revision.current
    try {
      if (parsed) {
        // Wait for the disk lookup before creating any torrent session. Stop or
        // navigation can invalidate this result while it is in flight.
        const saved = await request<Pick<SavedSelection, 'group' | 'files'>>('/api/downloads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lookup: parsed.hash }),
        })
        if (rev !== revision.current) return
        setLibrary({ ...saved, magnet: parsed.magnet })
        const choice =
          mode !== 'all' &&
          localChoice(
            saved.files,
            preferred,
            lastFile(saved.group, saved.files),
            autoplay.current,
            browse,
          )
        if (choice) {
          setStarting(false)
          setInput('')
          if (choice.file) select(choice.file, parsed.magnet)
          else setPanel('files')
          return
        }
        preferred ??= lastFile(saved.group)
      }
      const data = await request(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed ? { magnet: parsed.magnet } : { sample: true }),
      })
      if (rev !== revision.current) {
        discard(data.id)
        return
      }
      current.current = {
        id: data.id,
        magnet: parsed?.magnet || '',
        preferred,
        browse,
      }
      setStarting(false)
      setActive(data)
      if (parsed) setInput('')
      void pollSession(rev)
    } catch (e) {
      if (revision.current !== rev) return
      stop()
      setFeedback(
        e instanceof PlaybackError
          ? e.message
          : 'Could not start this video. Check your connection and try again.',
      )
    }
  }

  async function paste() {
    try {
      const text = (await navigator.clipboard.readText()).trim()
      setInput(text)
      setFeedback(text ? '' : 'The clipboard is empty. Copy a magnet link first.')
    } catch {
      setFeedback('Paste the link directly in the field with Ctrl+V or ⌘V.')
    }
    field.current?.focus()
  }

  const status = local
    ? selected
      ? 'Saved on device'
      : 'Choose file'
    : active?.error
      ? 'Error'
      : loading
        ? 'Connecting'
        : active
          ? selected
            ? 'Connected'
            : 'Choose file'
          : 'Ready'
  const progress = active?.progress || 0
  const problem = active?.error ?? null
  return (
    <>
      <header>
        <div className="wrap header-row">
          {watch ? (
            <a href="/" className="home-link wordmark" aria-label="Drift home">
              <Brand /> <span className="product-name">Torrent video player</span>
            </a>
          ) : (
            <h1 className="wordmark">
              <Brand /> <span className="product-name">Torrent video player</span>
            </h1>
          )}
          <nav aria-label="Player tools">
            <button
              className="catalog-opener"
              onClick={() => setPanel('search')}
              aria-label="Search torrents"
              title="Search torrents (/)"
              aria-keyshortcuts="/"
            >
              <Search />
              <span>Search torrents</span>
            </button>
            <a
              className="downloads-nav"
              href="/downloads"
              aria-label="Downloads"
              title="Downloads"
              target="_blank"
              rel="noopener"
            >
              <Download />
              <span>Downloads</span>
            </a>
            {!watch && (
              <button onClick={() => setPanel('history')} aria-label="History" title="History">
                <History />
                <span>History</span>
              </button>
            )}
            <button onClick={() => setPanel('help')} aria-label="How it works" title="How it works">
              <CircleHelp />
              <span>How it works</span>
            </button>
            <span className="line" />
            <button
              onClick={() => {
                setCleared('')
                setPanel('settings')
              }}
              aria-label="Settings"
              title="Settings"
            >
              <Settings />
            </button>
          </nav>
        </div>
      </header>
      <main className={watch ? 'wrap watch-page' : 'wrap'}>
        {watch ? (
          <WatchHeading watch={watch} />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void open(input)
            }}
          >
            <div className="field">
              <Magnet className="magnet" size={23} />
              <input
                type="text"
                aria-label="Magnet link"
                value={input}
                autoComplete="off"
                spellCheck="false"
                autoCapitalize="off"
                ref={field}
                placeholder="Paste a magnet link here…"
                onChange={(e) => {
                  setInput(e.target.value)
                  setFeedback('')
                }}
              />
              {input ? (
                <button
                  className="icon"
                  aria-label="Clear input"
                  type="button"
                  onClick={() => {
                    setInput('')
                    setFeedback('')
                    field.current?.focus()
                  }}
                >
                  <X size={19} />
                </button>
              ) : (
                <button
                  className="paste"
                  onClick={paste}
                  type="button"
                  title="Paste from clipboard"
                  aria-label="Paste from clipboard"
                >
                  <Clipboard size={16} />
                  <span>Paste</span>
                </button>
              )}
            </div>
            <button className="stream" type="submit" disabled={starting}>
              {starting ? (
                <LoaderCircle className="spin" size={19} />
              ) : (
                <Play size={19} fill="currentColor" />
              )}
              Stream
            </button>
          </form>
        )}
        {feedback && (
          <div className="feedback" role="alert">
            {feedback}
            <button aria-label="Dismiss message" className="icon" onClick={() => setFeedback('')}>
              <X size={16} />
            </button>
          </div>
        )}
        <section className="screen" aria-label="Stream">
          <Player
            key={src || 'idle'}
            positionId={positionId}
            saved={!!selected?.savedId}
            preview={preview}
            src={src}
            label={selected?.name || active?.name || watch?.movie || 'Connecting'}
            poster={watch?.poster || (watch ? '/valley.webp' : undefined)}
            sample={sample}
            autoplay={sample || prefs.autoplay || manualStart}
            loading={loading}
            choose={(!!active || local) && !loading && !selected}
            error={problem}
            onStop={stop}
            onStart={() => (watch ? startWatch('play') : void open(null))}
            onFiles={() => setPanel('files')}
          />
          <div className="info">
            <div className={local ? 'metrics saved-metrics' : 'metrics'}>
              <span
                className={'state' + (loading ? ' connecting' : problem ? ' failed' : '')}
                role="status"
              >
                <i />
                {status}
              </span>
              {local ? (
                selected && (
                  <span title="Saved file size">
                    <HardDrive />
                    {bytes(selected.length)}
                  </span>
                )
              ) : (
                <>
                  <span className="divider" />
                  <span title="Connected peers">
                    <UsersRound />
                    <b>{active?.peers ?? 0}</b> {(active?.peers ?? 0) === 1 ? 'peer' : 'peers'}
                  </span>
                  <span title="Download speed">
                    <ArrowDownToLine className="down" />
                    <b>{bytes(active?.down ?? 0)}/s</b>
                  </span>
                  <span title="Upload speed">
                    <ArrowUpFromLine className="up" />
                    <b>{bytes(active?.up ?? 0)}/s</b>
                  </span>
                  {selected && (
                    <span title="Downloaded for this video">
                      <HardDrive />
                      <b>{(100 * progress).toFixed(1)}%</b>
                    </span>
                  )}
                </>
              )}
            </div>
            <div className="file-actions">
              {selected?.savedId ? (
                <a
                  className="download-link"
                  href={'/api/download?job=' + selected.savedId}
                  download
                  title="Save a copy"
                  aria-label="Save a copy"
                >
                  <Download size={18} />
                  <span>Save a copy</span>
                </a>
              ) : preview ? (
                <DownloadLink onSave={saving} />
              ) : selected && active && !problem ? (
                <DownloadLink file={selected} session={active.id} onSave={saving} />
              ) : (watch || loading || files.length > 0) && !problem ? (
                <button
                  className="download-link"
                  disabled={loading}
                  title={loading ? 'Waiting for video files' : 'Choose a video to download'}
                  aria-label="Choose a video to download"
                  onClick={() => (active || local ? setPanel('files') : startWatch('files'))}
                >
                  <Download size={18} aria-hidden="true" />
                  <span>Download</span>
                </button>
              ) : null}
              <button className="files" onClick={() => setPanel('files')}>
                <ListVideo size={20} />
                Video files{files.length > 0 && <span>{files.length}</span>}
                <ChevronDown size={16} />
              </button>
            </div>
          </div>
          {downloadNotice && (
            <div className="download-notice" role="status">
              <span>
                {downloadNotice}{' '}
                <a href="/downloads" target="_blank" rel="noopener">
                  View downloads
                </a>
              </span>
              <button
                className="icon"
                aria-label="Dismiss download reminder"
                onClick={() => setDownloadNotice('')}
              >
                <X size={16} />
              </button>
            </div>
          )}
        </section>
        <div className="hint">
          <span>
            Only watch or download videos you have permission to share.{' '}
            <a href="/guide" target="_blank" rel="noopener">
              Player guide
            </a>
          </span>
          <button onClick={() => setPanel('help')}>
            <span className="key">?</span> Keyboard shortcuts
          </button>
        </div>
        {watch && <WatchDetails watch={watch} />}
      </main>

      <TorrentSearch visible={panel === 'search'} dismiss={() => setPanel(null)} />
      {panel && panel !== 'search' && (
        <Dialog title={titles[panel]} dismiss={() => setPanel(null)}>
          {panel === 'files' && (
            <>
              {loading ? (
                <p>Looking for video files…</p>
              ) : problem ? (
                <p>{problem}</p>
              ) : files.length ? (
                <>
                  {active && files.length > 1 && <p className="truncate">{active.name}</p>}
                  <p>
                    {local
                      ? 'Saved on this device. Choose a video to play it offline.'
                      : 'Choose a video to play, or use its download button to save a copy.'}
                  </p>
                  <ul>
                    {files.map((f) => (
                      <li className="video-entry" key={f.index}>
                        <button onClick={() => chooseFile(f)} className="entry">
                          <FileVideo2 />
                          <span>
                            {f.name}
                            <small>
                              {bytes(f.length)}
                              {f.path !== f.name ? ' · ' + f.path : ''}
                            </small>
                          </span>
                          {f.index === selected?.index ? (
                            <Check className="accent" />
                          ) : (
                            <Play size={17} />
                          )}
                        </button>
                        {f.savedId ? (
                          <a
                            className="download-link compact"
                            href={'/api/download?job=' + f.savedId}
                            download
                            title="Save a copy"
                            aria-label={'Save a copy of ' + f.name}
                          >
                            <Download size={18} />
                          </a>
                        ) : (
                          <DownloadLink file={f} session={active?.id} compact onSave={saving} />
                        )}
                      </li>
                    ))}
                  </ul>
                  {local && library && (!watch?.files || watch.files > files.length) && (
                    <button
                      className="secondary"
                      onClick={() => void open(library.magnet, undefined, 'all')}
                    >
                      <UsersRound size={16} />
                      Connect to peers for other files
                    </button>
                  )}
                  <p>
                    Manage your saved videos and transfers in{' '}
                    <a href="/downloads" target="_blank" rel="noopener" className="downloads-inline">
                      Downloads
                    </a>
                    .
                  </p>
                  {src && <StreamLink key={src} path={src} saved={local} />}
                </>
              ) : watch ? (
                <button className="entry" onClick={() => startWatch('files')}>
                  <FileVideo2 />
                  <span>
                    {watch.movie}
                    <small>Show videos to play or download</small>
                  </span>
                  <Play size={17} />
                </button>
              ) : (
                <>
                  <p>Open a magnet link to see its videos, or try the sample below.</p>
                  <div className="video-entry">
                    <button className="entry" onClick={() => void open(null)}>
                      <FileVideo2 />
                      <span>
                        Afterglow.mp4<small>Sample video · 0:24</small>
                      </span>
                      <Play size={17} />
                    </button>
                    <DownloadLink compact onSave={saving} />
                  </div>
                </>
              )}
            </>
          )}
          {panel === 'history' &&
            (history.length ? (
              <>
                <p>
                  {prefs.remember ? 'Saved in this browser.' : 'History clears when you close this tab.'}
                </p>
                <ul>
                  {history.map((item) => (
                    <li key={item.magnet + item.index}>
                      <button
                        className="entry"
                        onClick={() => {
                          if (item.watchId && /^[1-9]\d{0,14}$/.test(item.watchId))
                            window.location.assign('/watch/' + item.watchId + '#file=' + item.index)
                          else void open(item.magnet, item.index)
                        }}
                      >
                        <FileVideo2 />
                        <span>
                          {item.name}
                          <small>{new Date(item.time).toLocaleString()}</small>
                        </span>
                        <Play size={17} />
                      </button>
                    </li>
                  ))}
                </ul>
                <button className="secondary" onClick={() => setHistory([])}>
                  <Trash2 size={16} />
                  Clear history
                </button>
              </>
            ) : (
              <p>Your recently watched videos will appear here. The sample video is excluded.</p>
            ))}
          {panel === 'settings' && (
            <>
              <label className="setting">
                <span>
                  Autoplay videos
                  <small>
                    Start the sample muted on the home page. Watch pages play a saved copy when available
                    and connect to peers for videos you haven’t downloaded.
                  </small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={prefs.autoplay}
                  onChange={() => setPrefs({ ...prefs, autoplay: !prefs.autoplay })}
                />
              </label>
              <label className="setting">
                <span>
                  Keep history after closing this tab
                  <small>
                    Save up to 20 videos in this browser. Magnet links can contain private information.
                  </small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={prefs.remember}
                  onChange={() => setPrefs({ ...prefs, remember: !prefs.remember })}
                />
              </label>
              <p>Drift remembers where you stopped watching on this browser, separately from history.</p>
              <button
                className="secondary"
                onClick={() =>
                  setCleared(
                    clearPositions() ? 'Playback positions cleared.' : 'Browser storage is unavailable.',
                  )
                }
              >
                <Trash2 size={16} />
                Clear playback positions
              </button>
              {cleared && <p role="status">{cleared}</p>}
            </>
          )}
          {panel === 'help' && (
            <>
              <p>
                Choose <b>Search torrents</b>, enter a title and select <b>Watch</b>. You can also paste
                a magnet link on the home page and select <b>Stream</b>.
              </p>
              <p>
                <b>Download</b> saves the current video. Open <b>Video files</b> to play or save another
                one. In <b>Downloads</b>, check progress or pause, resume and cancel a transfer. You can
                close the player tab or switch videos. When you return, Drift uses the saved copy and
                picks up where you left off.
              </p>
              <p>
                Select <b>Sound on</b> if a video starts muted. Use the captions button to open a
                subtitle file ending in .vtt. You can change autoplay in <b>Settings</b>.
              </p>
              <p>
                Other peers can see your IP address and receive parts of the video while you are
                connected. Select × to stop playback. Background downloads continue until they finish or
                you pause or cancel them.
              </p>
              <h3>Keyboard shortcuts</h3>
              <p>Focus the player to use these controls.</p>
              <div className="shortcuts">
                {[
                  ['Space', 'Play / pause'],
                  ['←  →', 'Seek 10 seconds'],
                  ['↑  ↓', 'Volume'],
                  ['M', 'Mute'],
                  ['F', 'Fullscreen'],
                  ['/', 'Search torrents'],
                  ['?', 'Help'],
                ].map(([k, v]) => (
                  <span key={k}>
                    <kbd>{k}</kbd>
                    {v}
                  </span>
                ))}
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  )
}

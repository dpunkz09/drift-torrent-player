'use client'

import {
  Check,
  CircleAlert,
  Download,
  FileVideo,
  Folder,
  LoaderCircle,
  Pause,
  Play,
  RotateCw,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { bytes } from '../lib/types'
import Player from './Player'

const statusText = {
  queued: 'Queued',
  connecting: 'Finding peers',
  downloading: 'Downloading',
  paused: 'Paused',
  complete: 'Completed',
  failed: 'Interrupted',
}
type Item = {
  id: string
  positionId?: string
  status: keyof typeof statusText
  name: string
  bytes: number
  size: number
  speed: number
  error: string
}
type List = { items: Item[]; folder: string }
type Action = 'pause' | 'resume' | 'cancel' | 'remove'
type Filter = 'All' | 'In progress' | 'Completed'

function remaining(item: Item) {
  const seconds = Math.ceil((item.size - item.bytes) / item.speed)
  if (seconds < 60) return seconds + 's left'
  if (seconds < 3600) return Math.ceil(seconds / 60) + ' min left'
  return Math.floor(seconds / 3600) + 'h ' + Math.floor((seconds % 3600) / 60) + 'm left'
}

function SavedPlayer({ item, close }: { item: Item; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="dl-player"
      aria-label={'Playing saved video ' + item.name}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <Player
        saved
        positionId={item.positionId}
        autoplay
        label={item.name}
        src={'/api/download?job=' + item.id + '&play=1'}
        onStop={close}
      />
    </dialog>
  )
}

function Transfer({
  item,
  busy,
  locked,
  change,
}: {
  item: Item
  busy: boolean
  locked: boolean
  change: (action: Action) => void
}) {
  const [confirm, setConfirm] = useState(false)
  const [playing, setPlaying] = useState(false)
  const complete = item.status === 'complete'
  const paused = item.status === 'paused'
  const failed = item.status === 'failed'
  const percent = complete ? 100 : Math.min(99.9, Math.floor((item.bytes / item.size) * 1000) / 10)
  return (
    <li className={'transfer ' + item.status}>
      <div className="dl-glyph">{complete ? <Check /> : failed ? <CircleAlert /> : <FileVideo />}</div>
      <div className="dl-body">
        <div className="dl-name">
          <h2 title={item.name}>{item.name}</h2>
          <span className="dl-status">{statusText[item.status]}</span>
        </div>
        {!complete && (
          <progress
            max={item.size}
            value={item.bytes}
            aria-label={'Download progress for ' + item.name}
          />
        )}
        <div className="dl-stats">
          {!complete && <b>{percent}%</b>}
          <span>{complete ? bytes(item.size) : bytes(item.bytes) + ' of ' + bytes(item.size)}</span>
          {item.speed > 0 && (
            <>
              <span>{bytes(item.speed)}/s</span>
              <span>{remaining(item)}</span>
            </>
          )}
        </div>
        {failed && <p className="dl-error">{item.error}</p>}
      </div>
      <div className="dl-actions">
        {busy ? (
          <LoaderCircle className="spin" aria-label="Updating" size={20} />
        ) : complete ? (
          <>
            <button
              className="dl-play"
              aria-label={'Play ' + item.name}
              onClick={() => setPlaying(true)}
            >
              <Play fill="currentColor" />
              Play
            </button>
            <a href={'/api/download?job=' + item.id} download>
              <Download />
              Save a copy
            </a>
            <button
              className="dl-clear"
              title="Remove from list. Your saved file stays on disk."
              aria-label={'Remove ' + item.name + ' from list'}
              disabled={locked}
              onClick={() => change('remove')}
            >
              <X />
            </button>
          </>
        ) : (
          <>
            {paused || failed ? (
              <button className="dl-resume" disabled={locked} onClick={() => change('resume')}>
                {failed ? <RotateCw /> : <Play />}
                {failed ? 'Retry' : 'Resume'}
              </button>
            ) : (
              <button disabled={locked} onClick={() => change('pause')}>
                <Pause />
                Pause
              </button>
            )}
            <button className="dl-clear" onClick={() => setConfirm(true)}>
              Cancel
            </button>
          </>
        )}
      </div>
      {playing && complete && <SavedPlayer item={item} close={() => setPlaying(false)} />}
      {confirm && !complete && (
        <div className="dl-confirm" role="group" aria-label="Cancel download">
          <span>Cancel this download and delete the unfinished file?</span>
          <button onClick={() => setConfirm(false)}>Keep</button>
          <button
            className="dl-danger"
            disabled={locked}
            onClick={() => {
              setConfirm(false)
              change('cancel')
            }}
          >
            Cancel download
          </button>
        </div>
      )}
    </li>
  )
}

export default function DownloadManager() {
  const [data, setData] = useState<List | null>(null)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [filter, setFilter] = useState<Filter>('All')
  const [busy, setBusy] = useState('')
  const [refresh, setRefresh] = useState(0)
  const sequence = useRef(0)
  useEffect(() => {
    if (busy) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const version = ++sequence.current
    async function poll() {
      try {
        const response = await fetch('/api/downloads', {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        })
        const body = await response.json()
        if (controller.signal.aborted || version !== sequence.current) return
        if (response.ok) {
          setData(body)
          setError('')
        } else setError(body.error || 'Could not load downloads.')
      } catch {
        if (!controller.signal.aborted && version === sequence.current)
          setError('Could not reach Drift. Trying again…')
      } finally {
        if (!controller.signal.aborted && version === sequence.current)
          timer = setTimeout(poll, document.hidden ? 5000 : 1000)
      }
    }
    function update() {
      if (!document.hidden) setRefresh((n) => n + 1)
    }
    void poll()
    document.addEventListener('visibilitychange', update)
    return () => {
      clearTimeout(timer)
      controller.abort()
      document.removeEventListener('visibilitychange', update)
    }
  }, [busy, refresh])

  async function change(id: string, action: Action) {
    if (busy) return
    sequence.current++
    setBusy(id)
    setActionError('')
    try {
      const response = await fetch('/api/downloads', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action }),
        signal: AbortSignal.timeout(12000),
        keepalive: true,
      })
      const body = await response.json()
      if (response.ok) {
        setData(body)
        setError('')
      } else setActionError(body.error || 'Could not update this download.')
    } catch {
      setActionError('Check your connection and try again.')
    } finally {
      setBusy('')
      setRefresh((n) => n + 1)
    }
  }
  const items = data?.items || []
  const groups = {
    All: items,
    'In progress': items.filter((i) => i.status !== 'complete'),
    Completed: items.filter((i) => i.status === 'complete'),
  }
  return (
    <>
      {data && (
        <div className="dl-folder">
          <Folder size={17} />
          Saved in <strong>{data.folder}</strong>
        </div>
      )}
      <div className="dl-filters" role="group" aria-label="Show downloads">
        {(Object.keys(groups) as Filter[]).map((key) => (
          <button key={key} aria-pressed={key === filter} onClick={() => setFilter(key)}>
            {key} <span>{groups[key].length}</span>
          </button>
        ))}
      </div>
      {(error || actionError) && (
        <div className="dl-problem" role="alert">
          <CircleAlert size={18} />
          {error || actionError}
          <button
            onClick={() => {
              setActionError('')
              setRefresh((n) => n + 1)
            }}
          >
            Refresh
          </button>
        </div>
      )}
      {!data ? (
        !error && <p role="status">Loading downloads…</p>
      ) : groups[filter].length ? (
        <ul className="transfer-list">
          {groups[filter].map((item) => (
            <Transfer
              key={item.id}
              item={item}
              busy={busy === item.id}
              locked={!!busy}
              change={(action) => void change(item.id, action)}
            />
          ))}
        </ul>
      ) : (
        <div className="dl-empty">
          <div className="dl-glyph">
            <Download size={29} />
          </div>
          <h2>
            {filter === 'All'
              ? 'No downloads yet'
              : filter === 'Completed'
                ? 'No completed downloads'
                : 'No downloads in progress'}
          </h2>
          <p>
            {filter === 'Completed'
              ? 'Your saved videos will appear here.'
              : 'Choose Download below a video to save it for offline viewing.'}
          </p>
          {filter === 'Completed' ? (
            <button onClick={() => setFilter('All')}>Show all downloads</button>
          ) : (
            <a href="/">Open player</a>
          )}
        </div>
      )}
    </>
  )
}

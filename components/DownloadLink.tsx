import { useState } from 'react'
import { Download, LoaderCircle } from 'lucide-react'
import { bytes, type VideoFile } from '../lib/types'

type Props = {
  session?: string
  file?: VideoFile
  compact?: boolean
  onSave: (message: string) => void
}

export default function DownloadLink({ session, file, compact, onSave }: Props) {
  const [pending, setPending] = useState(false)
  const sample = !session && !file
  if (!sample && (!session || !file)) return null
  const label = file ? 'Download ' + file.name : 'Download sample video'

  async function start() {
    if (pending) return
    setPending(true)
    try {
      const response = await fetch('/api/downloads', {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sample ? { sample: true } : { session, file: file?.index }),
      })
      const data = await response.json()
      if (!response.ok || !data.item)
        return onSave(data.error || 'Could not start the download. Please try again.')
      const state = data.item.status
      onSave(
        state === 'complete'
          ? 'This video is already saved.'
          : state === 'paused'
            ? 'This download is paused. Resume it in Downloads.'
            : state === 'failed'
              ? 'Retry this download in Downloads.'
              : 'Your download will continue if you close this tab or switch videos.',
      )
    } catch {
      onSave('Could not reach Drift. Check Downloads and try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <button
      type="button"
      className={'download-link' + (compact ? ' compact' : '')}
      disabled={pending}
      aria-label={label}
      title={label + (file ? ' · ' + bytes(file.length) : '')}
      onClick={start}
    >
      {pending ? <LoaderCircle size={18} className="spin" /> : <Download size={18} aria-hidden="true" />}
      {!compact && <span>{pending ? 'Adding…' : sample ? 'Download sample' : 'Download'}</span>}
    </button>
  )
}

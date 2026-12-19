import { useState } from 'react'
import { Copy, Check } from 'lucide-react'

// Browsers may reject a container or codec that a desktop player supports.
export default function StreamLink({ path, saved }: { path: string; saved?: boolean }) {
  const [result, setResult] = useState<'idle' | 'copied' | 'manual'>('idle')
  const url = new URL(path, window.location.origin).href
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setResult('copied')
    } catch {
      setResult('manual')
    }
  }
  return (
    <div className="stream-link">
      <button onClick={copy} className="secondary">
        {result === 'copied' ? <Check size={16} /> : <Copy size={16} />}
        {result === 'copied' ? 'Link copied' : 'Copy link for VLC'}
      </button>
      {result === 'manual' && (
        <input aria-label="Video link for VLC" readOnly value={url} onFocus={(e) => e.target.select()} />
      )}
      <small>
        Open this link in VLC on this device.{' '}
        {saved ? 'Keep Drift running while watching.' : 'Keep this tab open while watching.'}
      </small>
    </div>
  )
}

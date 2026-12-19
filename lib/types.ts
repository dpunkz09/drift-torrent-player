export interface VideoFile {
  savedId?: string
  index: number
  name: string
  path: string
  length: number
  type?: string
}

export interface Torrent {
  id: string
  state: 'connecting' | 'ready' | 'error'
  name: string
  error: string | null
  peers: number
  down: number
  up: number
  progress: number
  files: VideoFile[]
}

export interface Entry {
  watchId?: string
  magnet: string
  name: string
  index: number
  time: number
}

export interface Preferences {
  autoplay: boolean
  remember: boolean
}

export function bytes(amount: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(Math.max(1, amount)) / Math.log(1024)))
  return (amount / 1024 ** i).toFixed(i > 0 ? 1 : 0) + ' ' + units[i]
}

export function clock(s: number) {
  if (!Number.isFinite(s)) return '0:00'
  const hours = Math.floor(s / 3600)
  const minutes = Math.floor(s / 60) % 60
  return (
    (hours ? hours + ':' + String(minutes).padStart(2, '0') : minutes) +
    ':' +
    String(Math.floor(s % 60)).padStart(2, '0')
  )
}

export interface Listing {
  id: string
  name: string
  info_hash: string
  category: number
  seeders: number
  leechers: number
  size: number
  num_files: number
  username: string
  added: number
  status: string
  imdb: string
}

export interface Details extends Listing {
  descr: string
  language: string
  textlanguage: string
}

export type WatchInfo = ReturnType<typeof import('./watch.mjs').watchInfo>

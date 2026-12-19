// Positions are scoped to one browser origin and contain no titles or magnets.
const key = 'drift.positions.v1'
const limit = 100

function read() {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]')
    if (Array.isArray(data))
      return data
        .filter(
          (row) =>
            Array.isArray(row) && typeof row[0] === 'string' && Number.isFinite(row[1]) && row[1] > 0,
        )
        .slice(0, limit)
  } catch {
    /* Browser storage may be disabled. */
  }
  return []
}

export function clearPositions() {
  try {
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}

export function rememberPosition(id, time, duration) {
  if (!id || !Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) return
  const next = read().filter(([other]) => other !== id)
  if (time >= 1 && time < duration) next.unshift([id, time])
  try {
    if (next.length) localStorage.setItem(key, JSON.stringify(next.slice(0, limit)))
    else clearPositions()
  } catch {
    /* Playback also works without storage. */
  }
}

export function resumeTime(id, duration) {
  const time = read().find(([other]) => other === id)?.[1]
  return time && Number.isFinite(duration) && time < duration ? time : 0
}

/** @param {string} group @param {{index: number}[] | null} [files] */
export function lastFile(group, files = null) {
  const prefix = group + ':'
  for (const [id] of read()) {
    if (!id.startsWith(prefix)) continue
    const index = Number(id.slice(prefix.length))
    if (
      Number.isSafeInteger(index) &&
      index >= 0 &&
      (!files || files.some((file) => file.index === index))
    )
      return index
  }
}

// Only a real media event arms writes. A new element loading at zero must
// never overwrite a saved position before the initial seek has completed.
export function trackPosition(video, id, onResume) {
  const doc = video.ownerDocument
  const win = doc.defaultView
  let ready = false
  let lastWrite = 0
  let lastTime = -1
  function restore() {
    if (ready || !Number.isFinite(video.duration) || video.duration <= 0) return
    const start = resumeTime(id, video.duration)
    ready = true
    if (start) {
      lastTime = start
      try {
        video.currentTime = start
        onResume(start)
      } catch {
        /* Some files cannot seek. */
      }
    }
  }
  function save() {
    if (!ready || video.seeking || video.error || !Number.isFinite(video.duration)) return
    const time = video.ended ? 0 : video.currentTime
    if (time === lastTime) return
    lastTime = time
    lastWrite = Date.now()
    rememberPosition(id, time, video.duration)
  }
  function update() {
    if (Date.now() - lastWrite >= 3000) save()
  }
  function hidden() {
    if (doc.hidden) save()
  }
  const events = {
    loadedmetadata: restore,
    durationchange: restore,
    timeupdate: update,
    pause: save,
    seeked: save,
    ended: save,
  }
  for (const [name, fn] of Object.entries(events)) video.addEventListener(name, fn)
  win?.addEventListener('pagehide', save)
  doc.addEventListener('visibilitychange', hidden)
  if (video.readyState >= 1) restore()
  return () => {
    save()
    for (const [name, fn] of Object.entries(events)) video.removeEventListener(name, fn)
    win?.removeEventListener('pagehide', save)
    doc.removeEventListener('visibilitychange', hidden)
  }
}

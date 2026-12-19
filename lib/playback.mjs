// History points to a specific file. For a new multi-file torrent, the
// largest video is generally the main feature instead of a trailer or sample.
export function initialVideo(files, preferred, autoplay) {
  const saved = files.find((file) => file.index === preferred)
  if (saved || files.length < 2) return saved ?? files[0]
  if (!autoplay) return undefined
  return files.reduce((best, file) => (file.length > best.length ? file : best))
}

// Start once per selected source. An interrupted load must never mute or
// restart a newer source that has taken its place on the same element.
export async function startPlayback(video, signal, onMuted) {
  if (signal.aborted || !video.paused || video.ended) return
  try {
    await video.play()
  } catch (error) {
    if (signal.aborted || error.name === 'AbortError') return
    if (error.name !== 'NotAllowedError' || video.muted) throw error
    video.muted = true
    onMuted()
    await video.play()
  }
}

// An explicit episode link must never substitute another saved episode.
// Without a specific link, prefer a previously watched local file.
export function localChoice(files, requested, recent, autoplay, browse) {
  if (!files.length || (requested !== undefined && !files.some((file) => file.index === requested)))
    return null
  return { file: browse ? undefined : initialVideo(files, requested ?? recent, autoplay) }
}

// Both the player and the native download response use the same local process.
export const sessions = (globalThis.__driftSessions ??= new Map())

export function getSession(id) {
  const session = sessions.get(id)
  if (session) session.touched = Date.now()
  return session
}

// A keepalive request to start a transfer can reach the server just after
// pagehide. Retain the validated source briefly, never a client or cache.
const recent = (globalThis.__driftRecent ??= new Map())
export function rememberSource(session) {
  if (!session.files.length || session.error) return
  const { id, files, source, discovery } = session
  recent.set(id, { id, files, source, discovery })
  setTimeout(() => recent.delete(id), 30_000).unref()
}

export function sourceForTransfer(id) {
  return getSession(id) || recent.get(id)
}

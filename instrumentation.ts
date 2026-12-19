// Start the queue with the Node server, even if nobody opens a browser.
// The queue starts transfers asynchronously so peer discovery never blocks startup.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build')
    return
  const { downloads } = await import('./lib/transfers.mjs')
  try {
    downloads()
  } catch (error) {
    // The destination may be temporarily unavailable. The API can retry later.
    console.error('Could not restore the Drift download queue.', error)
  }
}

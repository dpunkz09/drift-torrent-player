import Brand from './Brand'

export function WatchMessage({
  title,
  message,
  retry,
}: {
  title: string
  message: string
  retry?: string
}) {
  return (
    <>
      <header>
        <div className="wrap header-row">
          <a className="home-link" href="/">
            <Brand />
          </a>
        </div>
      </header>
      <main className="wrap guide">
        <h1>{title}</h1>
        <p>{message}</p>
        {retry && (
          <p>
            <a href={retry}>Try again</a>
          </p>
        )}
        <p>
          Already saved this video? <a href="/downloads">Play it from Downloads</a>.
        </p>
        <a href="/">Back to the player</a>
      </main>
    </>
  )
}

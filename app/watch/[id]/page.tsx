import { cache } from 'react'
import { notFound } from 'next/navigation'
import DriftApp from '../../../components/DriftApp'
import { loadWatch, watchMetadata, watchSchema } from '../../../lib/watch.mjs'
import { WatchMessage } from '../../../components/WatchMessage'
import '../watch.css'

type Props = { params: Promise<{ id: string }> }

// One lookup per page request, shared by generateMetadata and the page.
const lookup = cache(async (id: string) => {
  const result = await loadWatch(id)
  if ([400, 404].includes(result.status)) notFound()
  return result
})

export async function generateMetadata({ params }: Props) {
  const { watch } = await lookup((await params).id)
  if (!watch)
    return { title: 'Video temporarily unavailable | Drift', robots: { index: false, follow: false } }
  return watchMetadata(watch)
}

export default async function WatchPage({ params }: Props) {
  const { id } = await params
  const { watch, error } = await lookup(id)
  if (!watch)
    return <WatchMessage title="Couldn’t load this video" message={error} retry={'/watch/' + id} />
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: watchSchema(watch) }} />
      <DriftApp key={id} watch={watch} />
    </>
  )
}

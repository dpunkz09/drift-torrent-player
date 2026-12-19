import { WatchMessage } from '../../../components/WatchMessage'

export default function MissingVideo() {
  return (
    <WatchMessage
      title="Video not found"
      message="This link may be incomplete or the video may have been removed. Check the link or search for another video."
    />
  )
}

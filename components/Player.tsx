import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Captions,
  Check,
  CircleAlert,
  Clapperboard,
  LoaderCircle,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { startPlayback } from '../lib/playback.mjs'
import { trackPosition } from '../lib/positions.mjs'
import { clock } from '../lib/types'

type Props = {
  src?: string
  label: string
  poster?: string
  saved?: boolean
  positionId?: string
  sample?: boolean
  preview?: boolean
  autoplay: boolean
  loading?: boolean
  choose?: boolean
  error?: string | null
  onStart?: () => void
  onFiles?: () => void
  onStop: () => void
}

const speeds = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

export default function Player({
  src,
  label,
  poster,
  saved = false,
  positionId,
  sample = false,
  preview = false,
  autoplay,
  loading,
  choose,
  error,
  onStart,
  onFiles,
  onStop,
}: Props) {
  const box = useRef<HTMLDivElement>(null)
  const media = useRef<HTMLVideoElement>(null)
  const subtitle = useRef<HTMLInputElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [playing, setPlaying] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [volume, setVolume] = useState(0.8)
  const [muted, setMuted] = useState(preview)
  const [quietStart, setQuietStart] = useState(preview)
  const [speed, setSpeed] = useState(1)
  const [speedMenu, setSpeedMenu] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [hide, setHide] = useState(false)
  const [problem, setProblem] = useState('')
  const [pip, setPip] = useState(false)
  const [subtitleUrl, setSubtitleUrl] = useState('')
  const [captions, setCaptions] = useState(false)
  const [notice, setNotice] = useState('')
  const [resumed, setResumed] = useState(0)
  useLayoutEffect(() => {
    if (src && positionId) return trackPosition(media.current!, positionId, setResumed)
  }, [src, positionId])
  useEffect(() => {
    if (!resumed) return
    const timer = setTimeout(() => setResumed(0), 6500)
    return () => clearTimeout(timer)
  }, [resumed])
  const busy = loading || waiting
  const failure = error || problem
  const idle = !src && !choose && !loading && !error
  const total = duration || (sample ? 24 : 0)
  const percent = total ? Math.min(100, (time / total) * 100) : 0
  const level = muted ? 0 : volume

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', sync)
    setPip(Boolean(document.pictureInPictureEnabled))
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      clearTimeout(timer.current)
    }
  }, [])

  useEffect(() => {
    const video = media.current!
    video.volume = volume
    video.muted = muted
    video.playbackRate = speed
  }, [volume, muted, speed, src])

  useEffect(() => {
    setTime(0)
    setDuration(0)
    setPlaying(false)
    setBuffered(0)
    setWaiting(false)
    setHide(false)
    setSpeedMenu(false)
    setSubtitleUrl('')
    setCaptions(false)
    setProblem('')
    setNotice('')
    if (!src) media.current?.load()
  }, [src])

  useEffect(() => {
    if (!src || !autoplay) return
    const controller = new AbortController()
    const video = media.current!
    void startPlayback(video, controller.signal, () => {
      setMuted(true)
      setQuietStart(true)
    }).catch((error) => {
      if (controller.signal.aborted || error.name === 'AbortError') return
      setWaiting(false)
      if (error.name === 'NotAllowedError') setNotice('Press play to start the video.')
    })
    return () => {
      controller.abort()
      if (saved) video.pause()
    }
  }, [src, autoplay, saved])

  useEffect(
    () => () => {
      if (subtitleUrl) URL.revokeObjectURL(subtitleUrl)
    },
    [subtitleUrl],
  )

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(''), 3500)
    return () => clearTimeout(id)
  }, [notice])

  function wake() {
    setHide(false)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setHide(true), 2700)
  }

  function toggle() {
    const video = media.current!
    if (failure || loading) return
    if (choose) return onFiles?.()
    if (idle) return onStart?.()
    if (video.paused) {
      void video.play().catch((e) => {
        if (e.name === 'NotAllowedError') setNotice('Press play to start the video.')
      })
    } else video.pause()
    wake()
  }

  function seek(position: number) {
    if (!src || !duration) return
    media.current!.currentTime = Math.max(0, Math.min(duration, position))
    setTime(media.current!.currentTime)
  }

  function adjust(value: number) {
    setQuietStart(false)
    setVolume(Math.min(1, Math.max(0, value)))
    setMuted(false)
  }

  function mute() {
    setQuietStart(false)
    if (!volume) adjust(0.8)
    else setMuted((v) => !v)
  }

  async function maximize() {
    const video = media.current as HTMLVideoElement & { webkitEnterFullscreen?: () => void }
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (box.current?.requestFullscreen) await box.current.requestFullscreen()
      else if (video.webkitEnterFullscreen && src) video.webkitEnterFullscreen()
      else setNotice('Fullscreen is unavailable in this browser.')
    } catch {
      setNotice('Could not enter fullscreen.')
    }
  }

  function key(e: React.KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.altKey || e.metaKey || e.ctrlKey) return
    if (e.target instanceof HTMLButtonElement && [' ', 'Enter'].includes(e.key)) return
    switch (e.key.toLowerCase()) {
      case ' ':
      case 'k':
        toggle()
        break
      case 'arrowleft':
        seek(time - 10)
        break
      case 'arrowright':
        seek(time + 10)
        break
      case 'arrowup':
        adjust(level + 0.05)
        break
      case 'arrowdown':
        adjust(level - 0.05)
        break
      case 'f':
        void maximize()
        break
      case 'm':
        mute()
        break
      case 'escape':
        setSpeedMenu(false)
        break
      default:
        return
    }
    e.preventDefault()
    wake()
  }

  function updateBuffer() {
    const video = media.current!
    for (let i = 0; i < video.buffered.length; i++) {
      if (video.currentTime >= video.buffered.start(i) && video.currentTime <= video.buffered.end(i)) {
        setBuffered((video.buffered.end(i) / video.duration) * 100 || 0)
        return
      }
    }
    setBuffered(0)
  }

  async function pictureInPicture() {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      else await media.current!.requestPictureInPicture()
    } catch {
      setNotice('Picture-in-picture is unavailable for this video.')
    }
  }

  function changeCaptions() {
    if (!subtitleUrl) return subtitle.current!.click()
    const track = media.current?.textTracks[0]
    if (track) {
      track.mode = captions ? 'disabled' : 'showing'
      setCaptions(!captions)
    }
  }

  const hidden = !preview && playing && hide && !speedMenu && !waiting && !failure
  const stopLabel = saved
    ? onFiles
      ? 'Stop playback'
      : 'Close player'
    : preview
      ? 'Stop preview'
      : 'Stop stream'
  const action = idle && sample ? 'Play sample video' : playing ? 'Pause' : 'Play'
  return (
    <div
      ref={box}
      role="region"
      aria-label="Video player"
      tabIndex={0}
      className={'player' + (hidden ? ' controls-hidden' : '') + (sample ? ' sample' : '')}
      onKeyDown={key}
      onPointerMove={wake}
      onFocus={wake}
      onPointerDown={wake}
    >
      <video
        aria-hidden={!src}
        ref={media}
        src={src}
        className={poster && !src ? 'watch-cover' : undefined}
        poster={sample ? '/valley.webp' : !src ? poster : undefined}
        playsInline
        muted={muted}
        autoPlay={!!src && autoplay}
        preload={src && autoplay ? 'auto' : 'metadata'}
        onPlaying={() => {
          setPlaying(true)
          setWaiting(false)
          wake()
        }}
        onPause={() => {
          setPlaying(false)
          setWaiting(false)
        }}
        onEnded={() => {
          setPlaying(false)
          setWaiting(false)
        }}
        onWaiting={() => setWaiting(true)}
        onCanPlay={() => setWaiting(false)}
        onSeeked={() => setWaiting(false)}
        onTimeUpdate={(e) => {
          setTime(e.currentTarget.currentTime)
          updateBuffer()
        }}
        onDurationChange={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration)
        }}
        onLoadedMetadata={(e) => {
          e.currentTarget.playbackRate = speed
          setDuration(e.currentTarget.duration)
        }}
        onProgress={updateBuffer}
        onError={(e) => {
          if (!src) return
          setWaiting(false)
          if (saved) {
            setProblem(
              'Can’t play this saved video. Check the file in your downloads folder or open it in another player.',
            )
            return
          }
          setProblem(
            e.currentTarget.error?.code === 2
              ? 'Playback was interrupted. Check your connection and try again.'
              : 'This browser can’t play the video. Download it to watch in another player, or choose a different video.',
          )
        }}
        onClick={() => {
          if (speedMenu) setSpeedMenu(false)
          else toggle()
        }}
        onDoubleClick={maximize}
      >
        {subtitleUrl && (
          <track
            key={subtitleUrl}
            kind="subtitles"
            src={subtitleUrl}
            label="Local subtitles"
            default
            onLoad={(e) => {
              e.currentTarget.track.mode = 'showing'
              setCaptions(true)
            }}
            onError={() => {
              setSubtitleUrl('')
              setNotice('Choose a valid WebVTT file.')
            }}
          />
        )}
      </video>
      <div className="shade" />
      <div className="player-top overlay">
        <span className="badge">
          <Clapperboard size={16} />
          <span>{sample ? 'Sample video' : label}</span>
        </span>
        {quietStart && muted && src && !failure && (
          <button type="button" className="badge enable-audio" onClick={mute} aria-label="Turn on sound">
            <Volume2 size={16} />
            Sound on
          </button>
        )}
        {!idle && (
          <button className="end-stream" onClick={onStop} title={stopLabel} aria-label={stopLabel}>
            <X size={18} />
          </button>
        )}
      </div>
      <div className="center">
        {failure ? (
          <div className="player-message" role="alert">
            <CircleAlert size={28} />
            <p>{failure}</p>
            {problem && onFiles ? (
              <button onClick={onFiles}>Video files</button>
            ) : (
              <button onClick={onStop}>{saved ? 'Back to downloads' : 'Dismiss'}</button>
            )}
          </div>
        ) : busy ? (
          <div className="player-message" role="status">
            <LoaderCircle className="spin" size={32} />
            {loading ? 'Looking for video files…' : 'Buffering video…'}
          </div>
        ) : choose ? (
          <button className="choose" onClick={onFiles}>
            Choose a video
          </button>
        ) : (
          !playing && (
            <button className="big-play" onClick={toggle} aria-label={action} title={action}>
              <Play fill="currentColor" strokeWidth={1.4} size={36} />
            </button>
          )
        )}
      </div>
      {resumed > 0 && !notice && !failure && (
        <div className="notice resume-notice" role="status">
          Resumed at {clock(resumed)}
          <button
            onClick={() => {
              seek(0)
              setResumed(0)
            }}
          >
            Start over
          </button>
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      <div className="controls overlay">
        <input
          type="range"
          aria-label="Seek"
          min="0"
          max={total || 1}
          value={Math.min(time, total)}
          step="0.1"
          disabled={!duration || !src}
          className="seek"
          aria-valuetext={clock(time)}
          style={{
            backgroundImage:
              'linear-gradient(to right,var(--accent) ' +
              percent +
              '%, #ffffff85 ' +
              percent +
              '% ' +
              Math.max(percent, buffered) +
              '%, #ffffff42 ' +
              Math.max(percent, buffered) +
              '%)',
          }}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <div className="control-row">
          <button title={action} aria-label={action} disabled={!!failure || loading} onClick={toggle}>
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </button>
          {src && (
            <>
              <button
                className="jump"
                title="Back 10 seconds"
                aria-label="Back 10 seconds"
                onClick={() => seek(time - 10)}
              >
                <RotateCcw />
              </button>
              <button
                className="jump"
                title="Forward 10 seconds"
                aria-label="Forward 10 seconds"
                onClick={() => seek(time + 10)}
              >
                <RotateCw />
              </button>
            </>
          )}
          <div className="loudness">
            <button
              aria-label={level ? 'Mute' : 'Unmute'}
              title={level ? 'Mute' : 'Unmute'}
              onClick={mute}
            >
              {!level ? <VolumeX /> : level < 0.5 ? <Volume1 /> : <Volume2 />}
            </button>
            <input
              type="range"
              aria-label="Volume"
              min="0"
              max="1"
              step="0.01"
              value={level}
              onChange={(e) => adjust(Number(e.target.value))}
              style={{
                backgroundImage:
                  'linear-gradient(to right,#fff ' + level * 100 + '%, #ffffff52 ' + level * 100 + '%)',
              }}
            />
          </div>
          <span className="time">
            {clock(time)} <span>/</span> {clock(total)}
          </span>
          <div className="spacer" />
          <div
            className="speed"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setSpeedMenu(false)
            }}
          >
            <button
              onClick={() => setSpeedMenu((v) => !v)}
              aria-expanded={speedMenu}
              aria-label="Playback speed"
              title="Playback speed"
            >
              {speed}×
            </button>
            {speedMenu && (
              <div className="speed-menu">
                {speeds.map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      setSpeed(s)
                      setSpeedMenu(false)
                    }}
                  >
                    {s}×{speed === s && <Check size={15} />}
                  </button>
                ))}
              </div>
            )}
          </div>
          {src && (
            <>
              <input
                type="file"
                hidden
                ref={subtitle}
                accept=".vtt,text/vtt"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) setSubtitleUrl(URL.createObjectURL(file))
                  e.target.value = ''
                }}
              />
              <button
                title={subtitleUrl ? 'Toggle subtitles' : 'Load subtitles (.vtt)'}
                aria-label="Subtitles"
                aria-pressed={captions}
                onClick={changeCaptions}
              >
                <Captions />
              </button>
            </>
          )}
          {pip && (
            <button
              className="pip"
              title="Picture-in-picture"
              aria-label="Picture-in-picture"
              disabled={!src || !duration}
              onClick={pictureInPicture}
            >
              <PictureInPicture2 />
            </button>
          )}
          <button
            title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            onClick={maximize}
          >
            {fullscreen ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
    </div>
  )
}

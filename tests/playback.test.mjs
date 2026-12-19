import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialVideo, startPlayback } from '../lib/playback.mjs'

const trailer = { index: 0, length: 70 }
const film = { index: 3, length: 9000 }
const extras = { index: 4, length: 120 }
const files = [trailer, film, extras]

test('autoplay chooses the largest video unless a saved selection exists', () => {
  assert.equal(initialVideo(files, undefined, true), film)
  assert.equal(initialVideo(files, 0, true), trailer)
  assert.equal(initialVideo(files, 2, true), film)
  assert.equal(initialVideo([], undefined, true), undefined)
})

test('manual playback keeps a saved or sole file, otherwise the viewer chooses', () => {
  assert.equal(initialVideo(files, undefined, false), undefined)
  assert.equal(initialVideo(files, 4, false), extras)
  assert.equal(initialVideo([film], undefined, false), film)
})

function player(play) {
  return { paused: true, ended: false, muted: false, play }
}

test('a successful start leaves audio alone and never restarts playing or ended media', async () => {
  let calls = 0
  const video = player(async () => {
    calls++
  })
  const { signal } = new AbortController()
  await startPlayback(video, signal, assert.fail)
  video.paused = false
  await startPlayback(video, signal, assert.fail)
  video.paused = true
  video.ended = true
  await startPlayback(video, signal, assert.fail)
  assert.equal(calls, 1)
  assert.equal(video.muted, false)
})

test('when autoplay with sound is denied, notify the UI and retry muted once', async () => {
  const sequence = []
  const video = player(async function () {
    sequence.push(this.muted ? 'silent' : 'audible')
    if (!this.muted) throw new DOMException('Blocked', 'NotAllowedError')
  })
  await startPlayback(video, new AbortController().signal, () => sequence.push('unmute button'))
  assert.deepEqual(sequence, ['audible', 'unmute button', 'silent'])
})

test('if muted playback is also denied, return control to manual play', async () => {
  let attempts = 0
  const video = player(async () => {
    attempts++
    throw new DOMException('Blocked', 'NotAllowedError')
  })
  await assert.rejects(
    startPlayback(video, new AbortController().signal, () => {}),
    { name: 'NotAllowedError' },
  )
  assert.equal(attempts, 2)
  await assert.rejects(startPlayback(video, new AbortController().signal, assert.fail), {
    name: 'NotAllowedError',
  })
  assert.equal(attempts, 3)
})

test('a stale play rejection cannot mute a replacement video', async () => {
  const controller = new AbortController()
  const video = player(async () => {
    controller.abort()
    throw new DOMException('Blocked', 'NotAllowedError')
  })
  await startPlayback(video, controller.signal, assert.fail)
  assert.equal(video.muted, false)
})

test('format errors propagate without a muted retry', async () => {
  const video = player(async () => {
    throw new DOMException('Unsupported codec', 'NotSupportedError')
  })
  await assert.rejects(startPlayback(video, new AbortController().signal, assert.fail), {
    name: 'NotSupportedError',
  })
  assert.equal(video.muted, false)
})

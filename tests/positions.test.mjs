import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  trackPosition,
  resumeTime,
  rememberPosition,
  lastFile,
  clearPositions,
} from '../lib/positions.mjs'
import { localChoice } from '../lib/playback.mjs'

function browser(t, initial = null) {
  const property = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let value = initial
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => value,
      setItem: (_, data) => (value = data),
      removeItem: () => (value = null),
    },
  })
  t.after(() => {
    if (property) Object.defineProperty(globalThis, 'localStorage', property)
    else delete globalThis.localStorage
  })
  return () => value
}

function video() {
  const doc = Object.assign(new EventTarget(), { defaultView: new EventTarget(), hidden: false })
  return Object.assign(new EventTarget(), {
    ownerDocument: doc,
    readyState: 0,
    currentTime: 0,
    duration: NaN,
    ended: false,
  })
}

test('local playback respects explicit episodes, then recent files and size', () => {
  const small = { index: 0, length: 100 }
  const main = { index: 1, length: 500 }
  assert.equal(localChoice([], undefined, undefined, true, false), null)
  assert.equal(localChoice([small], 1, 0, true, false), null)
  assert.equal(localChoice([small, main], 0, 1, true, false).file, small)
  assert.equal(localChoice([small, main], undefined, 0, true, false).file, small)
  assert.equal(localChoice([small, main], undefined, undefined, true, false).file, main)
  assert.equal(localChoice([small, main], undefined, undefined, false, false).file, undefined)
  assert.equal(localChoice([small], 0, 0, true, true).file, undefined)
})

test('a file resumes after metadata arrives, keeps progress on exit and clears at the end', (t) => {
  browser(t)
  rememberPosition('movie:4', 31.6, 90)
  const media = video()
  let resumed = 0
  const stop = trackPosition(media, 'movie:4', (time) => (resumed = time))
  media.dispatchEvent(new Event('pause'))
  assert.equal(resumeTime('movie:4', 90), 31.6)
  media.duration = 90
  media.dispatchEvent(new Event('loadedmetadata'))
  assert.equal(media.currentTime, 31.6)
  assert.equal(resumed, 31.6)
  media.currentTime = 44
  media.dispatchEvent(new Event('durationchange'))
  media.dispatchEvent(new Event('pause'))
  assert.equal(resumeTime('movie:4', 90), 44)
  media.currentTime = 12
  media.dispatchEvent(new Event('seeked'))
  assert.equal(resumeTime('movie:4', 90), 12)
  media.currentTime = 16
  media.ownerDocument.defaultView.dispatchEvent(new Event('pagehide'))
  assert.equal(resumeTime('movie:4', 90), 16)
  media.currentTime = 18
  stop()
  assert.equal(resumeTime('movie:4', 90), 18)
  media.currentTime = 0
  media.dispatchEvent(new Event('pause'))
  assert.equal(resumeTime('movie:4', 90), 18)
  const replay = video()
  replay.duration = 90
  replay.readyState = 1
  const off = trackPosition(replay, 'movie:4', () => {})
  assert.equal(replay.currentTime, 18)
  replay.ended = true
  replay.currentTime = 90
  replay.dispatchEvent(new Event('ended'))
  off()
  assert.equal(resumeTime('movie:4', 90), 0)
})

test('positions are bounded and independent per torrent and episode, including start over', (t) => {
  const data = browser(t, 'corrupt')
  assert.equal(resumeTime('show:0', 120), 0)
  for (let i = 0; i < 130; i++) rememberPosition('show:' + i, 12, 90)
  assert.equal(JSON.parse(data()).length, 100)
  rememberPosition('show:0', 10.6, 90)
  rememberPosition('show:8', 44, 120)
  rememberPosition('other:8', 32, 100)
  assert.equal(lastFile('show'), 8)
  assert.equal(lastFile('show', [{ index: 0 }]), 0)
  assert.equal(resumeTime('show:8', 20), 0)
  assert.equal(resumeTime('show:8', 120), 44)
  rememberPosition('show:8', 0, 120)
  assert.equal(resumeTime('show:8', 120), 0)
  assert.equal(resumeTime('other:8', 100), 32)
  assert.ok(clearPositions())
  assert.equal(data(), null)
})

test('blocked browser storage cannot prevent playback', (t) => {
  browser(t)
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw Error('disabled')
    },
  })
  rememberPosition('show:0', 15, 60)
  assert.equal(resumeTime('show:0', 60), 0)
  assert.equal(clearPositions(), false)
})

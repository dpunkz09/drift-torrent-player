import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import WebTorrent from 'webtorrent'
import fetch from 'cross-fetch-ponyfill'
import ip from 'ip'

test('server loads WebTorrent without native WebRTC or deprecated fetch dependencies', () => {
  const { packages } = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'))
  for (const name of ['node-datachannel', 'prebuild-install', 'node-domexception', 'node-fetch']) {
    assert.equal(Object.keys(packages).some((path) => path.endsWith('node_modules/' + name)), false, name)
  }
  assert.equal(WebTorrent.WEBRTC_SUPPORT, Boolean(globalThis.RTCPeerConnection))
  assert.equal(fetch, globalThis.fetch)
})

test('tracker IPv4 conversion handles unsigned network byte order', () => {
  assert.equal(ip.toString(0x7f000001), '127.0.0.1')
  assert.equal(ip.toString(0xc0000201), '192.0.2.1')
  assert.equal(ip.toString(0xffffffff), '255.255.255.255')
  assert.throws(() => ip.toString(-1), RangeError)
})

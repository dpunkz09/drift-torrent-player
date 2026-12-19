// Node 22.14+ can import route handlers that use erasable TypeScript syntax.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { GET, HEAD, POST, DELETE } from '../app/api/torrent/route.ts'

function call(handler, query = '', options = {}) {
  const method = handler === POST ? 'POST' : handler === DELETE ? 'DELETE' : 'GET'
  const req = new Request('http://localhost:3000/api/torrent' + query, {
    method: options.method || method,
    body: options.body ? JSON.stringify(options.body) : undefined,
    headers: { host: 'localhost:3000', 'content-type': 'application/json', ...options.headers },
  })
  return handler(req)
}

test('the local API rejects invalid input and cross-origin sessions', async () => {
  assert.equal((await call(POST, '', { body: { magnet: 'not a magnet' } })).status, 400)
  assert.equal(
    (await call(POST, '', { headers: { origin: 'https://example.org' }, body: { sample: true } }))
      .status,
    403,
  )
  assert.equal(
    (await call(POST, '', { headers: { host: 'example.org' }, body: { sample: true } })).status,
    403,
  )
  assert.equal(
    (await call(POST, '', { headers: { 'content-type': 'text/plain' }, body: { sample: true } })).status,
    415,
  )
  assert.equal((await call(GET, '?id=missing')).status, 404)
})

test(
  'a session exposes metadata and a seekable media endpoint until DELETE',
  { timeout: 15000 },
  async (t) => {
    const created = await call(POST, '', { body: { sample: true } })
    assert.equal(created.status, 201)
    const { id } = await created.json()
    const query = '?id=' + id
    t.after(() => call(DELETE, query))
    let status
    for (let i = 0; i < 100; i++) {
      status = await (await call(GET, query)).json()
      if (status.state !== 'connecting') break
      await sleep(75)
    }
    assert.equal(status.state, 'ready')
    const url = query + '&file=' + status.files[0].index
    const head = await call(HEAD, url, { method: 'HEAD' })
    assert.equal(head.body, null)
    assert.equal(head.headers.get('content-type'), 'video/mp4')
    const response = await call(GET, url, { headers: { range: 'bytes=4-7' } })
    assert.equal(response.status, 206)
    assert.equal(await response.text(), 'ftyp')
    assert.equal((await call(DELETE, query)).status, 204)
    assert.equal((await call(GET, url)).status, 404)
  },
)

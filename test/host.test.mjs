import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { syncBuiltinESMExports } from 'node:module'
import { after, before, test } from 'node:test'
import { apply } from '../lib/index.js'

// Redirect the plugin's fixed loopback endpoint to an ephemeral fixture.
// These tests never touch a developer's running 9Router instance.
let route, dispose, requestMock
const calls = []
const target = 'http://dsh.internal/api/r9kuota.summary'
const view = 'a'.repeat(32)

const router = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  calls.push(url.pathname)
  const signedIn = req.headers.cookie === 'test_session=demo'
  function reply(data, code = 200) {
    res.writeHead(code, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(data))
  }
  if (url.pathname === '/api/auth/status') {
    return reply({ authenticated: signedIn, requireLogin: true, authMode: 'password' })
  }
  if (url.pathname === '/api/auth/login') {
    let raw = ''
    for await (const part of req) raw += part
    if (req.method !== 'POST' || JSON.parse(raw).password !== 'fixture-only') {
      return reply({}, 401)
    }
    res.setHeader('Set-Cookie', 'test_session=demo; Path=/; HttpOnly')
    return reply({ success: true })
  }
  if (!signedIn) return reply({}, 401)
  if (url.pathname === '/api/providers/client') {
    const page = Number(url.searchParams.get('page'))
    if (url.searchParams.get('provider') !== 'codex') return reply({}, 400)
    return reply({
      connections: [{ provider: 'codex', id: 'sample-' + page, email: 'demo@example.invalid' }],
      pagination: { page, total: 3 },
    })
  }
  if (url.pathname === '/api/usage/sample-1') {
    return reply({ quotas: {
      session: { used: 22, total: 100, resetAt: Math.floor(Date.now() / 1000) + 600 },
      weekly: { remaining: 23, total: 50 },
    } })
  }
  if (url.pathname === '/api/usage/sample-2') {
    return reply({ quotas: {
      session: { remaining: 0, total: 100 },
      weekly: { used: 40, total: 100, resetAt: Date.now() - 1000 },
    } })
  }
  if (url.pathname === '/api/usage/sample-3') return reply({}, 401)
  return reply({}, 404)
})

before(async () => {
  router.listen(0, '127.0.0.1')
  await once(router, 'listening')
  const original = http.request
  requestMock = mockEndpoint(original)
  syncBuiltinESMExports()
  apply({
    effect(register) { dispose = register() },
    connection: { fetch: { register(config) { route = config } } },
  })
})

function mockEndpoint(original) {
  http.request = (options, onResponse) => {
    assert.equal(options.hostname, '127.0.0.1')
    assert.equal(options.port, 20128)
    return original({ ...options, port: router.address().port }, onResponse)
  }
  return () => { http.request = original }
}

after(() => {
  dispose?.()
  requestMock?.()
  syncBuiltinESMExports()
  router.close()
})

async function submit(action, data = {}) {
  const response = await route.fetch(new Request(target, {
    method: 'POST',
    headers: { origin: 'dsh-app://app', 'content-type': 'application/json' },
    body: JSON.stringify({ view, action, page: 1, ...data }),
  }))
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const payload = await response.text()
  assert.doesNotMatch(payload, /test_session|fixture-only|sample-|example\.invalid/)
  return JSON.parse(payload)
}

const connect = () => submit('connect', { password: 'fixture-only' })

test('a local dashboard session belongs to one view and can be disconnected', async () => {
  assert.equal((await submit('summary')).status, 'login')
  const first = await connect()
  assert.equal(first.connected, true)
  assert.equal(first.session.pct, 78)
  assert.equal(first.weekly.pct, 46)
  assert.ok(first.session.reset > Date.now())
  assert.equal((await submit('summary', { view: 'b'.repeat(32) })).status, 'login')
  await submit('disconnect')
  assert.equal((await submit('summary')).status, 'login')
})

test('a zero reading, an expired window and a provider error stay distinct', async () => {
  await connect()
  const second = await submit('summary', { page: 2 })
  assert.equal(second.session.pct, 0)
  assert.equal(second.weekly, null)
  const third = await submit('summary', { page: 3 })
  assert.equal(third.status, 'provider')
  assert.equal(third.connected, true)
  await submit('disconnect')
})

test('cached reads share a result and manual refresh fetches a new one', async () => {
  await connect()
  const count = calls.length
  await submit('summary')
  assert.equal(calls.length, count)
  await submit('summary', { refresh: true })
  assert.equal(calls.length, count + 2)
  await submit('disconnect')
})

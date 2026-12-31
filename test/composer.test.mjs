import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { webcrypto } from 'node:crypto'
import { setImmediate } from 'node:timers/promises'

const client = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')

// Minimal slot harness for state and presentation. No DOM, timers or external traffic.
function mount() {
  const widgets = new Map()
  const jobs = new Map()
  let now = 1000
  let seq = 0
  let calls = 0
  let locked = false
  const react = {
    createElement(type, props, ...children) {
      if (typeof type === 'function') return type({ ...props, children })
      return { type, props, children }
    },
    Fragment: 'fragment',
    useSyncExternalStore: (_, get) => get(),
    useRef: current => ({ current }),
    useId: () => 'test',
    useCallback: callback => callback,
    useState: () => [true, () => {}],
    useEffect() {},
    useLayoutEffect() {},
  }
  const slots = {
    inject(_, register) { register() },
    register(row, component) { widgets.set(row.name, { ...row.inject(), component }) },
  }
  runInNewContext(client, {
    window: {
      crypto: webcrypto,
      location: new URL('dsh-app://app'),
      __ModuleLoader__: { load(entry) { entry.factory(() => react).apply({ slots }) } },
    },
    document: { hidden: false, addEventListener() {}, removeEventListener() {} },
    Date: class extends Date { static now() { return now } },
    AbortController,
    setTimeout(fn, ms) { jobs.set(++seq, { fn, at: now + ms }); return seq },
    clearTimeout(id) { jobs.delete(id) },
    async fetch() {
      calls++
      const account = { provider: 'codex', ref: 'a'.repeat(24) }
      const info = locked ? { status: 'login' } : {
        status: 'ok', ...account, accounts: [account], index: 1, total: 1, at: now,
        quotas: [{ name: 'session', pct: 29 }, { name: 'weekly', pct: 52 }],
      }
      return { status: 200, json: async () => info }
    },
  })
  const prompt = widgets.get('conversation.input.right')
  const sidebar = widgets.get('sidebar.footer.action')
  return {
    prompt, sidebar,
    lock() { locked = true },
    get calls() { return calls },
    get scheduled() { return jobs.size },
    async advance(ms = 0) {
      now += ms
      for (const [id, job] of jobs) {
        if (job.at > now) continue
        jobs.delete(id)
        await job.fn()
      }
      await setImmediate()
    },
  }
}

function text(node) {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(text).join(' ')
  return node?.children ? text(node.children) : ''
}

test('both slots share one poller that survives a hidden sidebar', async () => {
  const ui = mount()
  const { monitor } = ui.prompt
  assert.equal(monitor, ui.sidebar.monitor)
  const closeSidebar = ui.sidebar.monitor.subscribe(() => {})
  const closePrompt = monitor.subscribe(() => {})
  await ui.advance()
  assert.equal(ui.calls, 1)
  closeSidebar()
  await ui.advance(299999)
  assert.equal(ui.calls, 1)
  await ui.advance(1)
  assert.equal(ui.calls, 2)
  monitor.pause()
  await ui.advance(600000)
  assert.equal(ui.calls, 2)
  closePrompt()
  assert.equal(ui.scheduled, 0)
})

test('a locked dashboard offers sign-in and keeps token totals in the details', async () => {
  const ui = mount()
  const { monitor, component } = ui.prompt
  const close = monitor.subscribe(() => {})
  const render = () => component({
    monitor, sessionId: 'example', useDocumentPortal: () => 'portal',
    useProjection() {
      return { uncachedInputTokens: 1250, cacheReadTokens: 200, cacheWriteTokens: 50, outputTokens: 800 }
    },
  }).children
  await ui.advance()
  assert.match(text(render()[1]), /Codex.*29%.*52%/)
  assert.match(text(render()[2]), /1\. Codex · #aaaaaa/)
  ui.lock()
  monitor.refresh()
  await ui.advance()
  const [, chip, panel] = render()
  assert.match(text(chip), /Hubungkan/)
  assert.doesNotMatch(text(chip), /%|tok/)
  assert.match(text(panel), /Masuk 1.500 · Keluar 800/)
  await ui.advance(600000)
  assert.equal(ui.calls, 2)
  close()
})

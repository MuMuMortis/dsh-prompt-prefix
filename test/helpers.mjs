import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { DirectiveStore } from '../store.js'

const here = path.dirname(fileURLToPath(import.meta.url))
export const packageRoot = path.resolve(here, '..')

export function tempStatePath() {
  const dir = fs.mkdtempSync(path.join(process.env.TEMP || process.env.TMPDIR || '.', 'dsh-prompt-prefix-test-'))
  return { dir, file: path.join(dir, 'state.json') }
}

/** Load the browser module outside Electron with a tiny React stub (no rendering here). */
export async function loadClientModule() {
  const fakeReact = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: value => [value, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useRef: value => ({ current: value }),
    useReducer: (reducer, initial) => [initial, () => {}],
    useCallback: fn => fn,
  }
  let definition
  globalThis.window = { __ModuleLoader__: { load(value) { definition = value } } }
  await import(pathToFileURL(path.join(packageRoot, 'client.js')).href + '?test=' + Math.random())
  if (!definition || definition.id !== 'dsh-prompt-prefix') throw new Error('client module did not register')
  return definition.factory(name => {
    if (name === 'react') return fakeReact
    if (name === 'react-dom') return { createPortal: node => node }
    throw new Error('unexpected require: ' + name)
  })
}

export function makeTimers() {
  let nextId = 1
  const pending = new Map()
  return {
    setTimeout(fn, delay) { const id = nextId++; pending.set(id, { fn, delay }); return id },
    clearTimeout(id) { pending.delete(id) },
    pendingCount: () => pending.size,
    delays: () => [...pending.values()].map(item => item.delay),
    runAll() {
      const items = [...pending.values()]
      pending.clear()
      for (const item of items) item.fn()
    },
    runNext() {
      const first = pending.entries().next()
      if (first.done) return false
      pending.delete(first.value[0])
      first.value[1].fn()
      return true
    },
  }
}

export async function settle(rounds = 8) {
  for (let i = 0; i < rounds; i++) await new Promise(resolve => setImmediate(resolve))
}

/** In-memory "Host" using the real store and the same patch view the HTTP route uses. */
export function createMemoryServer(initial) {
  let persisted = initial
  const store = new DirectiveStore('memory', { read: () => persisted, write: next => { persisted = JSON.parse(JSON.stringify(next)) } })
  return {
    store,
    get persisted() { return persisted },
    transport: {
      async read(sessionId) {
        return { settings: store.settings(), session: store.view(sessionId) }
      },
      async write(payload) {
        const { sessionId, ...patch } = payload || {}
        try {
          store.update(patch, sessionId)
          return { settings: store.settings(), session: store.view(sessionId) }
        } catch (error) {
          const failure = new Error(error.message)
          failure.code = error.status === 400 || error.status === 413 ? 'invalid' : 'error'
          throw failure
        }
      },
    },
  }
}

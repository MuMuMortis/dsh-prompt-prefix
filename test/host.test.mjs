import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { apply } from '../index.js'

const ROUTE = '/api/dsh-prompt-prefix/state'
const frame = text => `<附加指令>\n${text}\n</附加指令>`

function createContext(existingAgents = []) {
  const effects = []
  const handlers = new Map()
  const routes = []
  const registry = { list: () => existingAgents }
  const ctx = {
    effect(fn) { const dispose = fn(); effects.push(dispose); return () => {} },
    on(event, fn) { if (!handlers.has(event)) handlers.set(event, []); handlers.get(event).push(fn); return () => {} },
    get(key) { return key === 'agents' ? registry : undefined },
    connection: { fetch: { register(route) { routes.push(route); return () => { const i = routes.indexOf(route); if (i >= 0) routes.splice(i, 1) } } } },
  }
  return {
    ctx, routes, effects,
    emit(event, ...args) { for (const fn of handlers.get(event) || []) fn(...args) },
    async dispose() { for (const take of effects.reverse()) if (typeof take === 'function') await take() },
  }
}

function createAgent(id, origin) {
  const sections = new Map()
  const agent = {
    id,
    session: { header: { origin } },
    ctx: {
      inject(dependencies, callback) {
        if (!dependencies.includes('systemPrompt')) return undefined
        callback({ systemPrompt: { section(definition) { sections.set(definition.name, definition); return () => sections.delete(definition.name) } } })
        return { dispose() { sections.clear(); return Promise.resolve() } }
      },
    },
  }
  return { agent, sections }
}

async function call(route, method, payload, extraHeaders = {}, locale) {
  const headers = { ...extraHeaders }
  let body
  if (method === 'POST') {
    if (!headers['content-type']) headers['content-type'] = 'application/json'
    body = typeof payload === 'string' ? payload : JSON.stringify(payload)
  }
  const query = []
  if (method === 'GET' && payload && payload.sessionId) query.push('sessionId=' + encodeURIComponent(payload.sessionId))
  if (locale) query.push('locale=' + encodeURIComponent(locale))
  const url = 'http://dsh.invalid' + ROUTE + (query.length ? '?' + query.join('&') : '')
  const response = await route.fetch(new Request(url, { method, headers, ...(body === undefined ? {} : { body }) }))
  return { status: response.status, headers: response.headers, body: await response.json() }
}

function withHome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-prompt-prefix-host-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  return {
    dir, file: path.join(dir, 'prompt-prefix', 'state.json'),
    restore() { process.env.DSH_HOME = previous; fs.rmSync(dir, { recursive: true, force: true }) },
  }
}

test('Host exposes one authenticated GET/POST fetch route and never writes on reads', async () => {
  const home = withHome()
  try {
    const env = createContext()
    apply(env.ctx)
    assert.equal(env.routes.length, 1)
    const route = env.routes[0]
    assert.equal(route.path, ROUTE)
    assert.deepEqual(route.methods, ['GET', 'POST'])
    assert.equal(route.requestBody, 'buffered')
    let response = await call(route, 'GET')
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(response.body, { settings: { defaultOn: false, defaultText: '' }, session: { enabled: false, text: '', customized: false, override: {} } })
    response = await call(route, 'GET', { sessionId: 'not-opened-yet' })
    assert.equal(response.status, 200)
    assert.deepEqual(response.body.session, { enabled: false, text: '', customized: false, override: {} })
    assert.equal(fs.existsSync(home.file), false)
    await env.dispose()
    assert.equal(env.routes.length, 0)
  } finally { home.restore() }
})

test('defaults prefill a new chat, edits stay local, and defaults survive changes', async () => {
  const home = withHome()
  try {
    const env = createContext()
    apply(env.ctx)
    const route = env.routes[0]
    let response = await call(route, 'POST', { defaultOn: true, defaultText: '请简单回答问题' })
    assert.equal(response.status, 200)
    assert.deepEqual(response.body.settings, { defaultOn: true, defaultText: '请简单回答问题' })
    response = await call(route, 'GET', { sessionId: 'chat-a' })
    assert.deepEqual(response.body.session, { enabled: true, text: '请简单回答问题', customized: false, override: {} })
    // 编辑本会话内容不改全局默认值
    response = await call(route, 'POST', { sessionId: 'chat-a', text: '用要点回答' })
    assert.equal(response.body.session.text, '用要点回答')
    assert.deepEqual(response.body.settings, { defaultOn: true, defaultText: '请简单回答问题' })
    response = await call(route, 'GET', { sessionId: 'chat-b' })
    assert.deepEqual(response.body.session, { enabled: true, text: '请简单回答问题', customized: false, override: {} })
    // 本会话关闭只影响自己
    response = await call(route, 'POST', { sessionId: 'chat-a', enabled: false })
    assert.equal(response.body.session.enabled, false)
    assert.equal((await call(route, 'GET', { sessionId: 'chat-b' })).body.session.enabled, true)
    // 换默认值：没自定义过的会话立即使用新默认；本会话覆盖保留
    response = await call(route, 'POST', { defaultOn: false, defaultText: '新的默认' })
    assert.deepEqual(response.body.settings, { defaultOn: false, defaultText: '新的默认' })
    assert.deepEqual((await call(route, 'GET', { sessionId: 'chat-b' })).body.session, { enabled: false, text: '新的默认', customized: false, override: {} })
    assert.equal((await call(route, 'GET', { sessionId: 'chat-a' })).body.session.text, '用要点回答')
    // 恢复默认清除覆盖
    response = await call(route, 'POST', { sessionId: 'chat-a', enabled: null, text: null })
    assert.deepEqual(response.body.session, { enabled: false, text: '新的默认', customized: false, override: {} })
    const saved = JSON.parse(fs.readFileSync(home.file, 'utf8'))
    assert.equal(saved.version, 2)
    assert.deepEqual(saved.settings, { defaultOn: false, defaultText: '新的默认' })
    assert.deepEqual(saved.sessions, {})
    await env.dispose()
  } finally { home.restore() }
})

test('manual edits stay pinned even when equal to the default; untouched chats keep following defaults', async () => {
  const home = withHome()
  try {
    const env = createContext()
    apply(env.ctx)
    const route = env.routes[0]
    await call(route, 'POST', { defaultOn: true, defaultText: '1234' })
    // 用户在新会话里手动输入了与默认完全相同的 "1234"：也要作为显式覆盖保存。
    let response = await call(route, 'POST', { sessionId: 'edited', text: '1234' })
    assert.deepEqual(response.body.session, { enabled: true, text: '1234', customized: true, override: { text: '1234' } })
    response = await call(route, 'POST', { sessionId: 'edited', enabled: true })
    assert.deepEqual(response.body.session.override, { enabled: true, text: '1234' })
    // 未在会话中修改过的聊天，改默认后立即跟随。
    await call(route, 'POST', { defaultOn: false, defaultText: '5678' })
    assert.deepEqual((await call(route, 'GET', { sessionId: 'untouched' })).body.session, {
      enabled: false, text: '5678', customized: false, override: {},
    })
    // 手动改过的会话不受默认设置影响，实际发送给模型的也是它自己的内容。
    response = await call(route, 'GET', { sessionId: 'edited' })
    assert.deepEqual(response.body.session, { enabled: true, text: '1234', customized: true, override: { enabled: true, text: '1234' } })
    const agent = createAgent('edited')
    env.emit('agent/created', { agent: agent.agent })
    assert.equal(agent.sections.get('prompt-prefix').text(), frame('1234'))
    // 只有显式 null / 恢复默认才解除覆盖，重新跟随当前默认。
    response = await call(route, 'POST', { sessionId: 'edited', enabled: null, text: null })
    assert.deepEqual(response.body.session, { enabled: false, text: '5678', customized: false, override: {} })
    assert.equal(agent.sections.get('prompt-prefix').text(), '')
    await env.dispose()
  } finally { home.restore() }
})

test('prompt section is per-agent, dynamic, excludes internal sessions and is removed on unload', async () => {
  const home = withHome()
  try {
    const existing = createAgent('existing-chat')
    const env = createContext([existing.agent])
    apply(env.ctx)
    const route = env.routes[0]
    const created = createAgent('new-chat')
    env.emit('agent/created', { agent: created.agent })
    const special = createAgent('child', 'subagent')
    const side = createAgent('side-chat', 'side')
    env.emit('agent/created', { agent: special.agent })
    env.emit('agent/created', { agent: side.agent })
    assert.equal(special.sections.size, 0)
    assert.equal(side.sections.size, 0)
    assert.equal(existing.sections.size, 1)
    assert.equal(created.sections.size, 1)
    const definition = created.sections.get('prompt-prefix')
    assert.equal(definition.name, 'prompt-prefix')
    assert.equal(definition.order, 400)
    assert.equal(definition.interpolate, false)
    assert.equal(typeof definition.text, 'function')
    assert.equal(definition.text(), '')
    await call(route, 'POST', { defaultOn: true, defaultText: '请简单回答问题' })
    assert.equal(existing.sections.get('prompt-prefix').text(), frame('请简单回答问题'))
    assert.equal(created.sections.get('prompt-prefix').text(), frame('请简单回答问题'))
    await call(route, 'POST', { sessionId: 'new-chat', text: '用三点回答' })
    assert.equal(created.sections.get('prompt-prefix').text(), frame('用三点回答'))
    assert.equal(existing.sections.get('prompt-prefix').text(), frame('请简单回答问题'))
    await call(route, 'POST', { sessionId: 'new-chat', enabled: false })
    assert.equal(created.sections.get('prompt-prefix').text(), '')
    assert.equal(existing.sections.get('prompt-prefix').text(), frame('请简单回答问题'))
    await call(route, 'POST', { sessionId: 'new-chat', enabled: true, text: '' })
    assert.equal(created.sections.get('prompt-prefix').text(), frame('请简要回答问题'))
    // 空内容兜底按当前界面语言选择，中文以外的界面语言用英文。
    await call(route, 'GET', null, {}, 'en-US')
    assert.equal(created.sections.get('prompt-prefix').text(), frame('Please answer briefly.'))
    await call(route, 'GET', null, {}, 'zh-CN')
    assert.equal(created.sections.get('prompt-prefix').text(), frame('请简要回答问题'))
    await call(route, 'POST', { sessionId: 'new-chat', text: null })
    assert.equal(created.sections.get('prompt-prefix').text(), frame('请简单回答问题'))
    env.emit('agent/disposed', { agent: created.agent })
    assert.equal(created.sections.size, 0)
    await env.dispose()
    assert.equal(existing.sections.size, 0)
    assert.equal(env.routes.length, 0)
  } finally { home.restore() }
})

test('enabled empty chats use a locale-aware built-in fallback without storing it as default text', async () => {
  const home = withHome()
  try {
    const env = createContext()
    apply(env.ctx)
    const route = env.routes[0]
    const agent = createAgent('empty-chat')
    env.emit('agent/created', { agent: agent.agent })
    const section = agent.sections.get('prompt-prefix')
    await call(route, 'POST', { defaultOn: true, defaultText: '' })
    assert.equal(section.text(), frame('请简要回答问题'))
    await call(route, 'GET', null, {}, 'en-US')
    assert.equal(section.text(), frame('Please answer briefly.'))
    // 本会话手动清空后，开关开启时同样使用兜底；语言同步只存在内存，不写状态文件。
    await call(route, 'POST', { sessionId: 'empty-chat', text: '' }, {}, 'en-US')
    assert.equal(section.text(), frame('Please answer briefly.'))
    const saved = JSON.parse(fs.readFileSync(home.file, 'utf8'))
    assert.deepEqual(saved.settings, { defaultOn: true, defaultText: '' })
    assert.deepEqual(saved.sessions, { 'empty-chat': { text: '' } })
    await call(route, 'GET', null, {}, 'zh')
    assert.equal(section.text(), frame('请简要回答问题'))
    await call(route, 'POST', { sessionId: 'empty-chat', enabled: false })
    assert.equal(section.text(), '')
    await env.dispose()
  } finally { home.restore() }
})

test('state survives plugin reload / host restart', async () => {
  const home = withHome()
  try {
    const first = createContext()
    apply(first.ctx)
    const route = first.routes[0]
    await call(route, 'POST', { defaultOn: true, defaultText: '默认内容' })
    await call(route, 'POST', { sessionId: 'persisted', text: '保留的覆盖' })
    await first.dispose()
    const second = createContext()
    apply(second.ctx)
    const reloaded = second.routes[0]
    assert.deepEqual((await call(reloaded, 'GET', { sessionId: 'persisted' })).body.session, { enabled: true, text: '保留的覆盖', customized: true, override: { text: '保留的覆盖' } })
    assert.deepEqual((await call(reloaded, 'GET', { sessionId: 'fresh' })).body.session, { enabled: true, text: '默认内容', customized: false, override: {} })
    const agent = createAgent('fresh')
    second.emit('agent/created', { agent: agent.agent })
    assert.equal(agent.sections.get('prompt-prefix').text(), frame('默认内容'))
    await second.dispose()
  } finally { home.restore() }
})

test('rejects malformed or invalid requests without changing state', async () => {
  const home = withHome()
  try {
    const env = createContext()
    apply(env.ctx)
    const route = env.routes[0]
    await call(route, 'POST', { defaultOn: true, defaultText: '有效默认' })
    const before = fs.readFileSync(home.file, 'utf8')
    assert.equal((await call(route, 'POST', 'not-json')).status, 400)
    assert.equal((await call(route, 'POST', { defaultOn: 'yes' })).status, 400)
    assert.equal((await call(route, 'POST', { text: 'x' })).status, 400)
    assert.equal((await call(route, 'POST', { sessionId: 's', text: 1 })).status, 400)
    assert.equal((await call(route, 'POST', { sessionId: 's', enabled: 'on' })).status, 400)
    assert.equal((await call(route, 'POST', { defaultOn: true, extra: 'field' })).status, 400)
    assert.equal((await call(route, 'POST', '{"defaultOn":true}', { 'content-type': 'text/plain' })).status, 415)
    assert.equal((await call(route, 'POST', { defaultText: 'x'.repeat(4001) })).status, 413)
    assert.equal((await call(route, 'POST', { defaultText: 'x'.repeat(40 * 1024) })).status, 413)
    assert.equal((await call(route, 'POST', '[]')).status, 400)
    assert.equal((await call(route, 'OPTIONS')).status, 405)
    assert.equal(fs.readFileSync(home.file, 'utf8'), before)
    assert.equal((await call(route, 'GET')).body.settings.defaultText, '有效默认')
    await env.dispose()
  } finally { home.restore() }
})

test('a corrupt state file is set aside instead of being silently overwritten', async () => {
  const home = withHome()
  try {
    fs.mkdirSync(path.dirname(home.file), { recursive: true })
    fs.writeFileSync(home.file, '{ not valid JSON')
    const env = createContext()
    assert.doesNotThrow(() => apply(env.ctx))
    const route = env.routes[0]
    assert.deepEqual((await call(route, 'GET')).body.settings, { defaultOn: false, defaultText: '' })
    const entries = fs.readdirSync(path.dirname(home.file))
    assert.ok(entries.some(name => name.startsWith('state.json.invalid-')))
    const preserved = entries.find(name => name.startsWith('state.json.invalid-'))
    assert.equal(fs.readFileSync(path.join(path.dirname(home.file), preserved), 'utf8'), '{ not valid JSON')
    await env.dispose()
  } finally { home.restore() }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { DirectiveStore, MAX_TEXT, MAX_SESSIONS, applyPatch, effective, migrate } from '../store.js'
import { tempStatePath } from './helpers.mjs'

const frame = text => `<附加指令>\n${text}\n</附加指令>`

test('migrates legacy state without losing defaults or custom session text', () => {
  const legacy = {
    defaultOnNewSession: true,
    defaultPrefix: '请简短回答',
    sessions: {
      equal: { enabled: true, text: '请简短回答', fallback: '请简短回答' },
      custom: { enabled: true, text: '用文言文回答', fallback: '请简短回答' },
      stopped: { enabled: false, text: '', fallback: '请简短回答' },
      padded: { enabled: true, text: '  请简短回答  ' },
    },
  }
  const migrated = migrate(legacy)
  assert.deepEqual(migrated.settings, { defaultOn: true, defaultText: '请简短回答' })
  assert.deepEqual(migrated.sessions, { custom: { text: '用文言文回答' } })
  assert.equal(effective(migrated, 'equal').text, '请简短回答')
  assert.equal(effective(migrated, 'equal').enabled, true)
  assert.equal(effective(migrated, 'stopped').enabled, true)
  assert.equal(effective(migrated, 'custom').text, '用文言文回答')
  assert.equal(effective(migrated, 'brand-new').enabled, true)
  assert.equal(effective(migrated, 'brand-new').text, '请简短回答')
})

test('migrates very old global prefix and empty state', () => {
  assert.deepEqual(migrate({ prefix: '旧全局内容', enabled: true }).settings, { defaultOn: false, defaultText: '旧全局内容' })
  assert.deepEqual(migrate(undefined), { version: 2, settings: { defaultOn: false, defaultText: '' }, sessions: {} })
  assert.deepEqual(migrate(null), { version: 2, settings: { defaultOn: false, defaultText: '' }, sessions: {} })
  assert.deepEqual(migrate({ version: 2, settings: { defaultOn: true }, sessions: { a: { enabled: true, text: '' }, b: { junk: 1 } } }).sessions, { a: { enabled: true, text: '' } })
})

test('new chat is prefilled from defaults; per-chat edits do not change global defaults or other chats', () => {
  const { dir, file } = tempStatePath()
  const store = new DirectiveStore(file, { read: () => undefined, write: state => fs.writeFileSync(file, JSON.stringify(state)) })
  store.update({ defaultOn: true, defaultText: '请简单回答问题' })
  assert.deepEqual(store.view('new-chat'), { enabled: true, text: '请简单回答问题', customized: false, override: {} })
  store.update({ text: '只在这条聊天里用更正式的语气' }, 'new-chat')
  assert.equal(store.view('new-chat').text, '只在这条聊天里用更正式的语气')
  assert.equal(store.view('new-chat').customized, true)
  assert.deepEqual(store.settings(), { defaultOn: true, defaultText: '请简单回答问题' })
  assert.equal(store.view('another-new-chat').text, '请简单回答问题')
  assert.equal(store.view('another-new-chat').customized, false)
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).sessions, { 'new-chat': { text: '只在这条聊天里用更正式的语气' } })
  fs.rmSync(dir, { recursive: true, force: true })
})

test('default changes are live only for untouched fields; explicit overrides stay even when equal to old default', () => {
  const store = new DirectiveStore('unused', { read: () => undefined })
  store.update({ defaultOn: true, defaultText: 'A' })
  store.update({ text: 'B' }, 'custom')
  store.update({ text: 'A' }, 'typed-same-as-default')
  assert.deepEqual(store.settings(), { defaultOn: true, defaultText: 'A' })
  // 用户手动输入了与默认相同的文字：按“已修改”记住，不能被折叠回默认。
  assert.deepEqual(store.override('typed-same-as-default'), { text: 'A' })
  assert.equal(store.view('typed-same-as-default').customized, true)
  store.update({ defaultText: 'A2' })
  assert.equal(store.view('plain').text, 'A2')
  assert.equal(store.view('custom').text, 'B')
  assert.equal(store.view('typed-same-as-default').text, 'A')
  store.update({ defaultOn: false })
  assert.equal(store.view('plain').enabled, false)
  assert.equal(store.view('plain').text, 'A2')
  store.update({ enabled: true }, 'just-for-this-chat')
  assert.equal(store.view('just-for-this-chat').enabled, true)
  assert.equal(store.view('plain').enabled, false)
  // 之后改“新聊天默认开启”也不能覆盖已有会话的显式开关。
  store.update({ defaultOn: true })
  assert.equal(store.view('just-for-this-chat').enabled, true)
  store.update({ defaultOn: false })
  assert.equal(store.view('just-for-this-chat').enabled, true)
  assert.deepEqual(store.settings(), { defaultOn: false, defaultText: 'A2' })
})

test('toggle and text changes are independent; cleared text uses the built-in fallback', () => {
  const store = new DirectiveStore('unused', { read: () => undefined })
  store.update({ defaultOn: true, defaultText: '默认' })
  store.update({ enabled: false }, 's')
  assert.deepEqual(store.override('s'), { enabled: false })
  assert.equal(store.prompt('s'), '')
  store.update({ enabled: true }, 's')
  // 手动切回开启也是显式选择，不会随全局默认再变化。
  assert.deepEqual(store.override('s'), { enabled: true })
  assert.equal(store.prompt('s'), frame('默认'))
  store.update({ text: '' }, 's')
  assert.deepEqual(store.override('s'), { enabled: true, text: '' })
  assert.equal(store.view('s').text, '')
  assert.equal(store.prompt('s'), frame('请简要回答问题'))
  store.update({ enabled: false }, 's')
  assert.equal(store.prompt('s'), '')
  store.update({ enabled: true }, 's')
  assert.equal(store.prompt('s'), frame('请简要回答问题'))
  store.update({ enabled: null, text: null }, 's')
  assert.deepEqual(store.override('s'), {})
  assert.equal(store.prompt('s'), frame('默认'))
})

test('prompt is framed, trimmed, uses a localized fallback when empty, and is never emitted when off', () => {
  const store = new DirectiveStore('unused', { read: () => undefined })
  assert.equal(store.prompt('unknown'), '')
  store.update({ defaultOn: true, defaultText: '  请先给结论  ' })
  assert.equal(store.prompt('unknown'), frame('请先给结论'))
  assert.equal(store.prompt(''), '')
  assert.equal(store.prompt(undefined), '')
  store.update({ defaultText: '   ' })
  assert.equal(store.prompt('unknown'), frame('请简要回答问题'))
  assert.equal(store.prompt('unknown', 'zh-CN'), frame('请简要回答问题'))
  assert.equal(store.prompt('unknown', 'en'), frame('Please answer briefly.'))
  assert.equal(store.prompt('unknown', 'en-US'), frame('Please answer briefly.'))
  assert.equal(store.prompt('unknown', 'ja'), frame('Please answer briefly.'), 'non-Chinese UI falls back to English')
  assert.deepEqual(store.settings().defaultText, '   ', 'whitespace default is stored verbatim, fallback is not written into settings')
  assert.equal(store.override('unknown') && Object.keys(store.override('unknown')).length, 0)
  store.update({ defaultOn: false })
  assert.equal(store.prompt('unknown', 'en-US'), '', 'fallback still respects the per-session switch')
})

test('built-in fallback never overrides real default or custom text and is never stored as state', () => {
  let writes = 0
  const store = new DirectiveStore('unused', { read: () => undefined, write: () => { writes += 1 } })
  store.update({ defaultOn: true, defaultText: '' })
  assert.equal(store.prompt('fallback-chat', 'zh'), frame('请简要回答问题'))
  assert.deepEqual(store.settings(), { defaultOn: true, defaultText: '' })
  assert.deepEqual(store.view('fallback-chat'), { enabled: true, text: '', customized: false, override: {} })
  store.update({ text: '自定义' }, 'custom-chat')
  assert.equal(store.prompt('custom-chat', 'en'), frame('自定义'))
  store.update({ text: '', enabled: false }, 'off-chat')
  assert.equal(store.prompt('off-chat', 'en'), '')
  store.update({ defaultText: '1234' })
  assert.equal(store.prompt('default-chat', 'en'), frame('1234'))
  store.update({ text: '' }, 'cleared-chat')
  assert.equal(store.prompt('cleared-chat', 'en'), frame('Please answer briefly.'), 'cleared text uses fallback even with a non-empty default')
  assert.deepEqual(store.view('cleared-chat').override, { text: '' })
  assert.equal(writes, 5, 'only the five explicit updates wrote state; prompt calculations wrote nothing')
})

test('restore defaults clears only this session overrides', () => {
  const store = new DirectiveStore('unused', { read: () => undefined })
  store.update({ defaultOn: true, defaultText: '默认' })
  store.update({ enabled: false, text: '本会话' }, 's')
  store.update({ enabled: null, text: null }, 's')
  assert.deepEqual(store.view('s'), { enabled: true, text: '默认', customized: false, override: {} })
  assert.deepEqual(store.settings(), { defaultOn: true, defaultText: '默认' })
})

test('explicit override equal to default stays pinned after global defaults change; null explicitly resets', () => {
  const store = new DirectiveStore('unused', { read: () => undefined })
  store.update({ defaultOn: true, defaultText: '1234' })
  store.update({ text: '1234', enabled: true }, 'typed-default')
  assert.deepEqual(store.override('typed-default'), { enabled: true, text: '1234' })
  store.update({ defaultOn: false, defaultText: '5678' })
  assert.deepEqual(store.view('typed-default'), { enabled: true, text: '1234', customized: true, override: { enabled: true, text: '1234' } })
  assert.equal(store.prompt('typed-default'), frame('1234'))
  assert.deepEqual(store.view('untouched'), { enabled: false, text: '5678', customized: false, override: {} })
  store.update({ enabled: null, text: null }, 'typed-default')
  assert.deepEqual(store.view('typed-default'), { enabled: false, text: '5678', customized: false, override: {} })
})

test('validates patches and leaves state untouched on invalid input', () => {
  let writes = 0
  const store = new DirectiveStore('unused', { read: () => undefined, write: () => { writes++ } })
  store.update({ defaultOn: true, defaultText: 'ok' })
  const before = JSON.stringify(store.state)
  const cases = [
    [{ defaultOn: 'yes' }, undefined, 400],
    [{ defaultOn: null }, undefined, 400],
    [{ defaultText: 5 }, undefined, 400],
    [{ enabled: 'on' }, 's', 400],
    [{ text: 3 }, 's', 400],
    [{ enabled: true }, undefined, 400],
    [{ enabled: true }, '', 400],
    [{ text: 'x' }, 'a'.repeat(257), 400],
    [{ unknown: 1 }, undefined, 400],
    [{ defaultText: 'x'.repeat(MAX_TEXT + 1) }, undefined, 413],
    [{ text: 'x'.repeat(MAX_TEXT + 1) }, 's', 413],
  ]
  for (const [patch, sessionId, status] of cases) {
    const count = writes
    assert.throws(() => store.update(patch, sessionId), error => error.status === status, JSON.stringify(patch).slice(0, 80))
    assert.equal(writes, count)
    assert.equal(JSON.stringify(store.state), before)
  }
  assert.doesNotThrow(() => store.update({ defaultText: 'x'.repeat(MAX_TEXT) }))
  assert.throws(() => store.update(null), error => error.status === 400)
  assert.throws(() => store.update([], 's'), error => error.status === 400)
})

test('failed writes never corrupt the in-memory state or the last persisted file', () => {
  const { dir, file } = tempStatePath()
  let failNext = false
  const store = new DirectiveStore(file, {
    read: () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : undefined),
    write: next => { if (failNext) throw new Error('disk full'); fs.writeFileSync(file, JSON.stringify(next)) },
  })
  store.update({ defaultOn: true, defaultText: 'saved' })
  const before = fs.readFileSync(file, 'utf8')
  failNext = true
  assert.throws(() => store.update({ defaultOn: false, defaultText: 'not saved' }), /disk full/)
  assert.equal(store.settings().defaultOn, true)
  assert.equal(store.settings().defaultText, 'saved')
  assert.equal(fs.readFileSync(file, 'utf8'), before)
  failNext = false
  const reloaded = new DirectiveStore(file, { read: () => JSON.parse(fs.readFileSync(file, 'utf8')) })
  assert.deepEqual(reloaded.settings(), { defaultOn: true, defaultText: 'saved' })
  fs.rmSync(dir, { recursive: true, force: true })
})

test('no read/compute creates state; migrations do not write by themselves', () => {
  const { dir, file } = tempStatePath()
  const legacy = { defaultOnNewSession: true, defaultPrefix: 'A', sessions: { old: { enabled: true, text: 'B' } } }
  fs.writeFileSync(file, JSON.stringify(legacy))
  const before = fs.readFileSync(file, 'utf8')
  const store = new DirectiveStore(file, { read: () => JSON.parse(fs.readFileSync(file, 'utf8')), write: state => fs.writeFileSync(file, JSON.stringify(state)) })
  store.view('brand-new')
  store.prompt('brand-new')
  store.settings()
  assert.equal(fs.readFileSync(file, 'utf8'), before)
  assert.equal(store.override('brand-new') && Object.keys(store.override('brand-new')).length, 0)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('a legacy state file upgraded on first explicit edit preserves custom text and defaults', () => {
  const { dir, file } = tempStatePath()
  const legacy = { defaultOnNewSession: true, defaultPrefix: '简短', sessions: { old: { enabled: true, text: '详细解释', fallback: '简短' } } }
  fs.writeFileSync(file, JSON.stringify(legacy))
  const store = new DirectiveStore(file, { read: () => JSON.parse(fs.readFileSync(file, 'utf8')), write: state => fs.writeFileSync(file, JSON.stringify(state)) })
  store.update({ enabled: false }, 'new')
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(saved.version, 2)
  assert.deepEqual(saved.settings, { defaultOn: true, defaultText: '简短' })
  assert.deepEqual(saved.sessions, { old: { text: '详细解释' }, new: { enabled: false } })
  fs.rmSync(dir, { recursive: true, force: true })
})

test('session override map is bounded without touching explicit defaults', () => {
  const store = new DirectiveStore('unused', { read: () => undefined })
  store.update({ defaultOn: true, defaultText: 'd' })
  for (let i = 0; i < MAX_SESSIONS + 5; i++) store.update({ enabled: false }, 's' + i)
  assert.equal(Object.keys(store.state.sessions).length, MAX_SESSIONS)
  assert.equal(store.state.sessions.s0, undefined)
  assert.equal(store.view('s' + (MAX_SESSIONS + 4)).enabled, false)
  assert.deepEqual(store.settings(), { defaultOn: true, defaultText: 'd' })
})

test('applyPatch is pure per call and can be used on a clone', () => {
  const draft = { version: 2, settings: { defaultOn: false, defaultText: '' }, sessions: {} }
  applyPatch(draft, { defaultOn: true, defaultText: 'hello' }, undefined)
  assert.equal(draft.settings.defaultOn, true)
  applyPatch(draft, { text: 'world' }, 'x')
  assert.deepEqual(draft.sessions, { x: { text: 'world' } })
})

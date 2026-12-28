import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { loadClientModule, makeTimers, settle, createMemoryServer } from './helpers.mjs'

const frame = text => `<附加指令>\n${text}\n</附加指令>`

test('zh and en dictionaries carry the same UI keys and the requested labels', async () => {
  const mod = await loadClientModule()
  const zh = mod.__MESSAGES.zh
  const en = mod.__MESSAGES.en
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
  assert.equal(zh.settingsNav, '附加指令')
  assert.equal(zh.settingsIntro, '为当前对话附加一条只发给模型、不写入聊天气泡的补充要求。')
  assert.equal(en.settingsIntro, 'Attach an instruction to the current conversation that is sent only to the model and is never written into chat bubbles.')
  assert.equal(zh.defaultOn, '新聊天默认开启')
  assert.equal(zh.defaultText, '默认内容')
  assert.equal(zh.fallbackInstruction, '请简要回答问题')
  assert.equal(en.fallbackInstruction, 'Please answer briefly.')
  assert.equal(zh.defaultTextPlaceholder, '留空时默认发送：请简要回答问题')
  assert.equal(en.defaultTextPlaceholder, 'When left empty, sends: Please answer briefly.')
  assert.equal(zh.confirm, '确认')
  assert.equal(zh.confirmed, '已确认')
  assert.equal(en.confirm, 'Confirm')
  assert.equal(en.confirmed, 'Confirmed')
  for (const removed of ['statusSaved', 'statusSaving', 'statusLoading', 'emptyHint']) {
    assert.equal(removed in zh, false, `normal status copy must be removed: ${removed}`)
    assert.equal(removed in en, false, `normal status copy must be removed: ${removed}`)
  }
})

test('plugin metadata carries the current localized introduction for the plugin manager', () => {
  const zh = JSON.parse(fs.readFileSync(new URL('../locale/zh.json', import.meta.url), 'utf8'))
  const en = JSON.parse(fs.readFileSync(new URL('../locale/en.json', import.meta.url), 'utf8'))
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const license = fs.readFileSync(new URL('../LICENSE', import.meta.url), 'utf8')
  assert.deepEqual(Object.keys(zh.meta).sort(), Object.keys(en.meta).sort())
  assert.equal(zh.meta.title, '附加指令')
  assert.equal(en.meta.title, 'Message directive')
  assert.match(zh.meta.description, /只发给模型、不写入聊天气泡/)
  assert.match(zh.meta.description, /默认开关与默认内容/)
  assert.match(en.meta.description, /sent only to the model and never written into chat bubbles/)
  assert.match(en.meta.description, /default on\/text/)
  assert.equal(pkg.displayVersion, 'V' + pkg.version.split('.').slice(0, 2).join('.'))
  assert.equal(pkg.engines.dsh, '^0.4.0-rc.1')
  assert.equal(pkg.repository.url, 'https://github.com/MuMuMortis/dsh-prompt-prefix.git')
  assert.ok(pkg.description.startsWith('Attach a per-conversation directive'))
  assert.ok(pkg.description.includes('为当前对话附加一条只发给模型、不写入聊天气泡的补充要求'))
  assert.ok(pkg.description.indexOf('Attach') < pkg.description.indexOf('为当前对话'), 'English description comes before its Chinese translation')
  assert.match(license, /^MIT License\n\nCopyright \(c\) 2026 MuMuMortis\n/)
})

test('default text is rendered as a grey placeholder until the user edits this chat', async () => {
  const mod = await loadClientModule()
  const t = key => mod.__MESSAGES.zh[key]
  const server = createMemoryServer({ version: 2, settings: { defaultOn: true, defaultText: '1234' }, sessions: {} })
  const client = mod.__createClient(server.transport, makeTimers())
  await client.loadSession('A')

  // 未修改过：有效内容仍是默认 1234，但输入框 value 为空、1234 走 placeholder（灰色提示）。
  let state = client.getSession('A')
  assert.equal(state.enabled, true)
  assert.equal(state.text, '1234')
  assert.equal(state.textOverridden, false)
  assert.deepEqual(mod.__directiveField(state, t), { value: '', placeholder: '1234', typedLength: 0, source: 'default' })

  // 改设置里的默认内容：没手动编辑过的会话占位提示跟着变。
  client.editSettings({ defaultText: '5678' }, true)
  await client.flushSettings()
  state = client.getSession('A')
  assert.equal(state.text, '5678')
  assert.deepEqual(mod.__directiveField(state, t), { value: '', placeholder: '5678', typedLength: 0, source: 'default' })

  // 用户手动输入了和默认完全一样的 5678：从此刻起成为真实输入并锁定在本会话。
  client.editSession('A', { text: '5678' }, true)
  await client.flushSession('A')
  state = client.getSession('A')
  assert.equal(state.textOverridden, true)
  assert.deepEqual(mod.__directiveField(state, t), { value: '5678', placeholder: t('placeholder'), typedLength: 4, source: 'custom' })
  assert.deepEqual(server.store.override('A'), { text: '5678' })

  // 再改设置默认内容：手动输入过的会话保持 5678，其他未修改的会话/新会话才用新默认。
  client.editSettings({ defaultText: '9999' }, true)
  await client.flushSettings()
  state = client.getSession('A')
  assert.equal(state.text, '5678')
  assert.deepEqual(mod.__directiveField(state, t), { value: '5678', placeholder: t('placeholder'), typedLength: 4, source: 'custom' })
  assert.equal(state.defaults.defaultText, '9999')
  await client.loadSession('B')
  assert.deepEqual(mod.__directiveField(client.getSession('B'), t), { value: '', placeholder: '9999', typedLength: 0, source: 'default' })
  assert.equal(server.store.override('B') && Object.keys(server.store.override('B')).length, 0)

  // 恢复默认：回到 placeholder 显示，继续跟随设置默认值。
  client.resetSession('A')
  await client.flushSession('A')
  state = client.getSession('A')
  assert.equal(state.textOverridden, false)
  assert.deepEqual(mod.__directiveField(state, t), { value: '', placeholder: '9999', typedLength: 0, source: 'default' })
  assert.deepEqual(server.store.override('A'), {})

  // 手动清空是显式空覆盖；开启时改用内置兜底指令，占位提示也展示实际会发送的兜底。
  client.editSession('A', { text: '' }, true)
  await client.flushSession('A')
  state = client.getSession('A')
  assert.equal(state.textOverridden, true)
  assert.equal(state.text, '')
  assert.deepEqual(mod.__directiveField(state, t), { value: '', placeholder: '请简要回答问题', typedLength: 0, source: 'custom' })
  assert.deepEqual(mod.__directiveField(state, key => mod.__MESSAGES.en[key], 'Please answer briefly.'), { value: '', placeholder: 'Please answer briefly.', typedLength: 0, source: 'custom' })
  assert.equal(server.store.prompt('A'), frame('请简要回答问题'))
  assert.equal(server.store.prompt('A', 'en-US'), frame('Please answer briefly.'))
  assert.deepEqual(server.store.override('A'), { text: '' })
})

test('custom-content accessible state is set only for a non-empty override made in this chat', async () => {
  const mod = await loadClientModule()
  const server = createMemoryServer({ version: 2, settings: { defaultOn: true, defaultText: '1234' }, sessions: {} })
  const client = mod.__createClient(server.transport, makeTimers())
  await client.loadSession('A')
  const shows = () => mod.__hasCustomContent(client.getSession('A'))

  // 只有默认内容：不显示自定义标记。
  assert.equal(shows(), false)
  client.editSettings({ defaultText: '5678' }, true)
  await client.flushSettings()
  assert.equal(shows(), false)
  // 只切换开关、没填文字：仍然没有自定义内容标记。
  client.editSession('A', { enabled: false }, true)
  await client.flushSession('A')
  assert.equal(shows(), false)
  // 用户亲手输入非空内容（即使与默认值相同）：显示标记。
  client.editSession('A', { enabled: true, text: '5678' }, true)
  await client.flushSession('A')
  assert.equal(shows(), true)
  // 只有空白：不算有内容。
  client.editSession('A', { text: '   ' }, true)
  await client.flushSession('A')
  assert.equal(shows(), false)
  // 手动清空：不算有内容。
  client.editSession('A', { text: '' }, true)
  await client.flushSession('A')
  assert.equal(shows(), false)
  // 恢复默认回到只有默认内容：不显示标记。
  client.resetSession('A')
  await client.flushSession('A')
  assert.equal(shows(), false)
  assert.equal(server.store.prompt('A'), frame('5678'))
})

test('collapsed trigger accessibility state appears only after the enabled state is loaded', async () => {
  const mod = await loadClientModule()
  const server = createMemoryServer({ version: 2, settings: { defaultOn: false, defaultText: '默认' }, sessions: {} })
  let loadFails = false
  const transport = {
    async read(sessionId) {
      if (sessionId && loadFails) throw new Error('offline')
      return server.transport.read(sessionId)
    },
    write: server.transport.write,
  }
  const client = mod.__createClient(transport, makeTimers())
  // 未加载：入口不能提前显示“已关闭/已开启”。
  assert.equal(mod.__triggerState(client.getSession('A')), '')
  await client.loadSession('A')
  assert.equal(mod.__triggerState(client.getSession('A')), 'off')
  // 初始默认关闭，但用户在本会话打开后，收起态应立刻显示“已开启”。
  client.editSession('A', { enabled: true }, true)
  assert.equal(mod.__triggerState(client.getSession('A')), 'on')
  await client.flushSession('A')
  assert.equal(mod.__triggerState(client.getSession('A')), 'on')
  // 再关闭时回到“已关闭”。
  client.editSession('A', { enabled: false }, true)
  await client.flushSession('A')
  assert.equal(mod.__triggerState(client.getSession('A')), 'off')
  // 读取失败的会话不显示伪状态。
  loadFails = true
  const failed = mod.__createClient(transport, makeTimers())
  await failed.loadSession('B')
  assert.equal(mod.__triggerState(failed.getSession('B')), '')
})

test('toolbar owns the only directive switch in the composer, with no status-badge markup left', async () => {
  const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  // 两个 Switch 分别是：收起态工具条的直接开关、设置页的“新聊天默认开启”。
  assert.equal((source.match(/\bh\(Switch,/g) || []).length, 2)
  const rootStart = source.indexOf("className: 'dsh-pp-root'")
  const rootEnd = source.indexOf('panel && createPortal', rootStart)
  const root = source.slice(rootStart, rootEnd)
  const panelStart = source.indexOf("className: 'dsh-pp-panel'")
  const panelEnd = source.indexOf(': null', panelStart)
  assert.equal((root.match(/\bh\(Switch,/g) || []).length, 1, 'the collapsed toolbar must contain one switch')
  assert.equal(/\bh\(Switch,/.test(source.slice(panelStart, panelEnd)), false, 'the editor popup must not repeat the switch')
  for (const removed of ['dsh-pp-stateTag', 'dsh-pp-customTag', 'dsh-pp-markDot', 'dsh-pp-headRight']) {
    assert.equal(source.includes(removed), false, `obsolete UI marker still present: ${removed}`)
  }
  assert.match(source, /dsh-pp-settingsIntro[\s\S]*?t\('settingsIntro'\)/, 'the settings header must render the approved introduction')
  for (const removed of ['statusSaved', 'statusSaving', 'statusLoading', 'sessionStatusKey', 'settingsStatusKey', '已自动保存', '正在保存…', '正在读取…', 'Saved automatically', 'Saving…', 'Loading…']) {
    assert.equal(source.includes(removed), false, `normal save/load status must be removed from source: ${removed}`)
  }
  assert.match(source, /dsh-pp-settingsFoot[\s\S]*?disabled: confirmed \|\| !editable[\s\S]*?onClick: onConfirm/, 'settings footer must render the confirm button with confirmed/edit-reset state')
  assert.match(source, /await client\.flushSettings\(\)/, 'confirm must flush pending settings immediately')
  assert.equal((source.match(/role: 'status'/g) || []).length, 0, 'no live saving status region remains')
  assert.match(source, /createHttpTransport\([\s\S]*?activeLocale\)/, 'the transport must receive the active UI locale')
  assert.match(source, /locale\.subscribe\(syncLocale\)/, 'locale changes must resync the Host fallback language')
  assert.match(source, /const syncLocale = \(\) => \{[\s\S]*?transport\.read\(\)/, 'locale sync is a read-only request')
})

test('a manually toggled switch stays pinned in that chat regardless of later defaultOn changes', async () => {
  const mod = await loadClientModule()
  const server = createMemoryServer({ version: 2, settings: { defaultOn: false, defaultText: '默认' }, sessions: {} })
  const client = mod.__createClient(server.transport, makeTimers())
  await client.loadSession('A')
  await client.loadSession('B')
  assert.equal(client.getSession('A').enabled, false)
  assert.equal(client.getSession('A').enabledOverridden, false)
  client.editSession('A', { enabled: true }, true)
  await client.flushSession('A')
  assert.equal(client.getSession('A').enabled, true)
  assert.equal(client.getSession('A').enabledOverridden, true)
  assert.deepEqual(server.store.override('A'), { enabled: true })
  // B 没手动动过：跟随全局默认开启。
  client.editSettings({ defaultOn: true }, true)
  await client.flushSettings()
  assert.equal(client.getSession('A').enabled, true)
  assert.equal(client.getSession('B').enabled, true)
  assert.equal(client.getSession('B').enabledOverridden, false)
  // 再关掉全局默认：未修改的 B 跟随关闭，手动改过的 A 仍是开启。
  client.editSettings({ defaultOn: false }, true)
  await client.flushSettings()
  assert.equal(client.getSession('A').enabled, true)
  assert.equal(client.getSession('A').enabledOverridden, true)
  assert.equal(client.getSession('B').enabled, false)
  assert.equal(server.store.prompt('A'), frame('默认'))
  // 恢复默认后 A 才重新跟随全局关闭。
  client.resetSession('A')
  await client.flushSession('A')
  assert.equal(client.getSession('A').enabled, false)
  assert.equal(client.getSession('A').enabledOverridden, false)
  assert.deepEqual(server.store.override('A'), {})
})

test('undo after restoring defaults brings back only overrides that really existed', async () => {
  const mod = await loadClientModule()
  const t = key => mod.__MESSAGES.zh[key]
  const server = createMemoryServer({ version: 2, settings: { defaultOn: true, defaultText: '1234' }, sessions: {} })
  const client = mod.__createClient(server.transport, makeTimers())
  await client.loadSession('A')

  // 只有文字是显式覆盖时，撤销不能把继承来的 enabled/默认文字一起存成自定义值。
  client.editSession('A', { text: '自己的内容' }, true)
  await client.flushSession('A')
  let state = client.getSession('A')
  const undo = mod.__undoPatch(state)
  assert.deepEqual(undo, { enabled: null, text: '自己的内容' })
  client.resetSession('A')
  await client.flushSession('A')
  assert.deepEqual(server.store.override('A'), {})
  assert.deepEqual(mod.__directiveField(client.getSession('A'), t), { value: '', placeholder: '1234', typedLength: 0, source: 'default' })
  client.editSession('A', undo, true)
  await client.flushSession('A')
  assert.deepEqual(server.store.override('A'), { text: '自己的内容' })
  assert.equal(mod.__directiveField(client.getSession('A'), t).value, '自己的内容')

  // 手动切换过开关但没有文字覆盖时，撤销只恢复开关，不把默认内容钉死。
  client.resetSession('A')
  await client.flushSession('A')
  client.editSession('A', { enabled: false }, true)
  await client.flushSession('A')
  state = client.getSession('A')
  assert.deepEqual(mod.__undoPatch(state), { enabled: false, text: null })
  client.resetSession('A')
  await client.flushSession('A')
  assert.deepEqual(server.store.override('A'), {})
})

test('uncustomized chats follow defaults live and local edits stay isolated', async () => {
  const mod = await loadClientModule()
  const server = createMemoryServer()
  const timers = makeTimers()
  const client = mod.__createClient(server.transport, timers)
  await client.loadSettings()
  assert.deepEqual(client.getSettings().values, { defaultOn: false, defaultText: '' })
  await client.loadSession('A')
  assert.equal(client.getSession('A').enabled, false)
  assert.equal(client.getSession('A').text, '')
  assert.equal(server.persisted, undefined)

  client.editSettings({ defaultOn: true, defaultText: '请简单回答问题' }, true)
  await client.flushSettings()
  assert.deepEqual(server.store.settings(), { defaultOn: true, defaultText: '请简单回答问题' })
  // 已打开的未定制会话立即跟上默认值，无需刷新
  assert.equal(client.getSession('A').enabled, true)
  assert.equal(client.getSession('A').text, '请简单回答问题')
  assert.equal(client.getSession('A').dirty, false)

  await client.loadSession('B')
  assert.equal(client.getSession('B').enabled, true)
  assert.equal(client.getSession('B').text, '请简单回答问题')

  client.editSession('B', { text: '只用两点回答' })
  assert.equal(client.getSession('B').text, '只用两点回答')
  assert.equal(client.getSession('B').dirty, true)
  assert.equal(server.store.override('B').text, undefined, 'debounce: not saved before the timer fires')
  assert.equal(timers.pendingCount(), 1)
  timers.runAll()
  await client.flushSession('B')
  assert.equal(server.store.override('B').text, '只用两点回答')
  assert.equal(client.getSession('B').dirty, false)
  assert.equal(client.getSession('B').text, '只用两点回答')
  assert.deepEqual(server.store.settings(), { defaultOn: true, defaultText: '请简单回答问题' })
  assert.equal(client.getSession('A').text, '请简单回答问题')

  // 改全局默认：未定制的 A 立即使用新默认，已定制的 B 保持
  client.editSettings({ defaultText: '新的默认内容' }, true)
  await client.flushSettings()
  assert.equal(client.getSession('A').text, '新的默认内容')
  assert.equal(client.getSession('B').text, '只用两点回答')
  assert.equal(client.getSession('B').customized, true)

  // 本会话关闭只影响 B，不影响全局默认和 A
  client.editSession('B', { enabled: false }, true)
  await client.flushSession('B')
  assert.equal(client.getSession('B').enabled, false)
  assert.equal(client.getSession('A').enabled, true)
  assert.deepEqual(server.store.settings(), { defaultOn: true, defaultText: '新的默认内容' })

  // 恢复默认清除覆盖（不改变全局默认）
  client.resetSession('B')
  await client.flushSession('B')
  assert.deepEqual(server.store.override('B'), {})
  assert.equal(client.getSession('B').enabled, true)
  assert.equal(client.getSession('B').text, '新的默认内容')
  assert.equal(client.getSession('B').customized, false)
  assert.equal(client.getSession('B').dirty, false)
  assert.deepEqual(server.store.settings(), { defaultOn: true, defaultText: '新的默认内容' })
})

test('cleared text uses the built-in fallback while enabled; reset brings the default back', async () => {
  const mod = await loadClientModule()
  const t = key => mod.__MESSAGES.zh[key]
  const server = createMemoryServer({ version: 2, settings: { defaultOn: true, defaultText: '默认' }, sessions: {} })
  const client = mod.__createClient(server.transport, makeTimers())
  await client.loadSession('A')
  assert.equal(client.getSession('A').text, '默认')
  client.editSession('A', { text: '' }, true)
  await client.flushSession('A')
  assert.deepEqual(server.store.override('A'), { text: '' })
  assert.equal(client.getSession('A').text, '')
  assert.equal(server.store.prompt('A'), frame('请简要回答问题'))
  assert.equal(client.getSession('A').customized, true)
  assert.equal(mod.__sessionHint(client.getSession('A'), false, t), t('clearedHint'))
  client.resetSession('A')
  await client.flushSession('A')
  assert.deepEqual(server.store.override('A'), {})
  assert.equal(client.getSession('A').text, '默认')
  assert.equal(server.store.prompt('A'), frame('默认'))
  assert.equal(mod.__sessionHint(client.getSession('A'), false, t), t('hint'))
})

test('default content set in settings drives untouched chats and the real model prompt', async () => {
  const mod = await loadClientModule()
  const t = key => mod.__MESSAGES.zh[key]
  const server = createMemoryServer({ version: 2, settings: { defaultOn: true, defaultText: '' }, sessions: {} })
  const client = mod.__createClient(server.transport, makeTimers())
  await client.loadSettings()
  await client.loadSession('clean')
  await client.loadSession('edited')
  client.editSession('edited', { text: '自己的要求' }, true)
  await client.flushSession('edited')
  assert.equal(mod.__sessionHint(client.getSession('clean'), false, t), t('hint'))
  assert.deepEqual(mod.__directiveField(client.getSession('clean'), t, t('fallbackInstruction')), { value: '', placeholder: '请简要回答问题', typedLength: 0, source: 'default' })
  assert.equal(server.store.prompt('clean'), frame('请简要回答问题'), 'empty default with switch on uses the built-in fallback')

  // 在设置里填写默认内容 12345：未手动改过的 clean 会话占位提示跟随，且真实送进模型提示词。
  client.editSettings({ defaultText: '12345' }, true)
  await client.flushSettings()
  assert.deepEqual(server.store.settings(), { defaultOn: true, defaultText: '12345' })
  assert.deepEqual(mod.__directiveField(client.getSession('clean'), t), { value: '', placeholder: '12345', typedLength: 0, source: 'default' })
  assert.equal(server.store.prompt('clean'), frame('12345'))
  assert.equal(mod.__sessionHint(client.getSession('clean'), false, t), t('hint'))

  // 已经手动改过的会话保持自己的内容，不会被默认值覆盖。
  assert.equal(client.getSession('edited').text, '自己的要求')
  assert.equal(client.getSession('edited').textOverridden, true)
  assert.equal(server.store.prompt('edited'), frame('自己的要求'))

  // 手动清空后仍使用内置兜底；恢复默认后 12345 重新生效。
  client.editSession('clean', { text: '' }, true)
  await client.flushSession('clean')
  assert.equal(server.store.prompt('clean'), frame('请简要回答问题'))
  assert.deepEqual(mod.__directiveField(client.getSession('clean'), t), { value: '', placeholder: '请简要回答问题', typedLength: 0, source: 'custom' })
  assert.equal(mod.__sessionHint(client.getSession('clean'), false, t), t('clearedHint'))
  client.resetSession('clean')
  await client.flushSession('clean')
  assert.equal(server.store.prompt('clean'), frame('12345'))
})

test('failed saves keep the typed draft and can be retried without data loss', async () => {
  const mod = await loadClientModule()
  const server = createMemoryServer({ version: 2, settings: { defaultOn: true, defaultText: '默认' }, sessions: {} })
  let fail = true
  const flaky = {
    read: server.transport.read,
    async write(payload) { if (fail) throw new Error('network down'); return server.transport.write(payload) },
  }
  const client = mod.__createClient(flaky, makeTimers())
  await client.loadSession('C')
  client.editSession('C', { text: '不能丢的输入' })
  await client.flushSession('C')
  assert.equal(client.getSession('C').error, 'saveFailed')
  assert.equal(client.getSession('C').text, '不能丢的输入')
  assert.equal(client.getSession('C').dirty, true)
  assert.equal(server.store.override('C').text, undefined)
  // 再次编辑仍保留草稿并可重试
  client.editSession('C', { text: '修改后的输入' })
  assert.equal(client.getSession('C').error, '')
  await client.flushSession('C')
  assert.equal(client.getSession('C').error, 'saveFailed')
  assert.equal(client.getSession('C').text, '修改后的输入')
  fail = false
  client.retrySession('C')
  await client.flushSession('C')
  assert.equal(client.getSession('C').error, '')
  assert.equal(client.getSession('C').dirty, false)
  assert.equal(client.getSession('C').text, '修改后的输入')
  assert.deepEqual(server.store.override('C'), { text: '修改后的输入' })
})

test('typing while a request is in flight is serialized and never overwritten', async () => {
  const mod = await loadClientModule()
  const server = createMemoryServer({ version: 2, settings: { defaultOn: true, defaultText: '默认' }, sessions: {} })
  const calls = []
  const transport = {
    read: server.transport.read,
    write(payload) {
      return new Promise((resolve, reject) => {
        calls.push({ payload, fulfill: () => server.transport.write(payload).then(resolve, reject) })
      })
    },
  }
  const client = mod.__createClient(transport, makeTimers())
  await client.loadSession('D')
  client.editSession('D', { text: '第一版' }, true)
  await settle()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].payload.text, '第一版')
  assert.equal(client.getSession('D').busy, true)
  assert.equal(client.getSession('D').text, '第一版')
  // 第一个请求还没回来时继续输入
  client.editSession('D', { text: '第二版', enabled: false })
  assert.equal(client.getSession('D').text, '第二版')
  assert.equal(client.getSession('D').enabled, false)
  calls[0].fulfill()
  await settle(12)
  assert.equal(calls.length, 2)
  assert.equal(calls[1].payload.text, '第二版')
  assert.equal(calls[1].payload.enabled, false)
  calls[1].fulfill()
  await client.flushSession('D')
  assert.equal(client.getSession('D').busy, false)
  assert.equal(client.getSession('D').dirty, false)
  assert.equal(client.getSession('D').text, '第二版')
  assert.equal(client.getSession('D').enabled, false)
  assert.deepEqual(server.store.override('D'), { text: '第二版', enabled: false })
})

test('a debounced settings edit followed by an immediate toggle sends both atomically', async () => {
  const mod = await loadClientModule()
  const server = createMemoryServer()
  const writes = []
  const transport = {
    read: server.transport.read,
    async write(payload) { writes.push(payload); return server.transport.write(payload) },
  }
  const timers = makeTimers()
  const client = mod.__createClient(transport, timers)
  await client.loadSettings()
  client.editSettings({ defaultText: '提前输入但还没到防抖时间' })
  client.editSettings({ defaultOn: true }, true)
  await client.flushSettings()
  assert.equal(writes.length, 1)
  assert.deepEqual(writes[0], { defaultOn: true, defaultText: '提前输入但还没到防抖时间' })
  assert.deepEqual(server.store.settings(), { defaultOn: true, defaultText: '提前输入但还没到防抖时间' })
  assert.equal(client.getSettings().dirty, false)
  assert.equal(timers.pendingCount(), 0)
})

test('over-limit text is kept visible but not sent until shortened', async () => {
  const mod = await loadClientModule()
  const server = createMemoryServer()
  const writes = []
  const transport = { read: server.transport.read, async write(payload) { writes.push(payload); return server.transport.write(payload) } }
  const client = mod.__createClient(transport, makeTimers())
  await client.loadSession('E')
  const tooLong = '长'.repeat(4001)
  client.editSession('E', { text: tooLong }, true)
  await client.flushSession('E')
  assert.equal(writes.length, 0)
  assert.equal(client.getSession('E').text, tooLong)
  assert.equal(client.getSession('E').error, '')
  assert.equal(client.getSession('E').dirty, true)
  client.editSession('E', { text: '长'.repeat(4000) }, true)
  await client.flushSession('E')
  assert.equal(writes.length, 1)
  assert.equal(server.store.override('E').text.length, 4000)
})

test('a successful session read recovers settings after a settings load failure', async () => {
  const mod = await loadClientModule()
  const server = createMemoryServer({ version: 2, settings: { defaultOn: true, defaultText: '默认' }, sessions: {} })
  let failSettings = true
  const transport = {
    async read(sessionId) {
      if (!sessionId && failSettings) throw new Error('offline')
      return server.transport.read(sessionId)
    },
    write: server.transport.write,
  }
  const client = mod.__createClient(transport, makeTimers())
  await client.loadSettings()
  assert.equal(client.getSettings().loaded, false)
  assert.match(client.getSettings().loadError, /offline/)
  failSettings = false
  // 会话响应也包含完整默认值，读取成功后设置页应恢复可用，不能继续残留旧错误。
  await client.loadSession('A')
  const settings = client.getSettings()
  assert.equal(settings.loaded, true)
  assert.equal(settings.loadError, '')
  assert.deepEqual(settings.values, { defaultOn: true, defaultText: '默认' })
})

test('load failures expose a retry path for both settings and session', async () => {
  const mod = await loadClientModule()
  const server = createMemoryServer({ version: 2, settings: { defaultOn: true, defaultText: '默认' }, sessions: {} })
  let failSettings = true
  let failSession = true
  const flaky = {
    async read(sessionId) {
      if (!sessionId && failSettings) throw new Error('offline')
      if (sessionId && failSession) throw new Error('offline')
      return server.transport.read(sessionId)
    },
    write: server.transport.write,
  }
  const client = mod.__createClient(flaky, makeTimers())
  await client.loadSettings()
  assert.equal(client.getSettings().loaded, false)
  assert.match(client.getSettings().loadError, /offline/)
  await client.loadSession('F')
  assert.equal(client.getSession('F').loaded, false)
  assert.match(client.getSession('F').loadError, /offline/)
  failSettings = false
  failSession = false
  client.retrySettings()
  client.retrySession('F')
  await settle(12)
  assert.equal(client.getSettings().loaded, true)
  assert.deepEqual(client.getSettings().values, { defaultOn: true, defaultText: '默认' })
  assert.equal(client.getSession('F').loaded, true)
  assert.equal(client.getSession('F').text, '默认')
  assert.equal(client.getSession('F').enabled, true)
})

test('settings and sessions flush on dispose', async () => {
  const mod = await loadClientModule()
  const server = createMemoryServer()
  const timers = makeTimers()
  const client = mod.__createClient(server.transport, timers)
  await client.loadSettings()
  await client.loadSession('G')
  client.editSettings({ defaultOn: true, defaultText: '待保存默认' })
  client.editSession('G', { text: '待保存覆盖' })
  client.dispose()
  await settle(12)
  assert.deepEqual(server.store.settings(), { defaultOn: true, defaultText: '待保存默认' })
  assert.deepEqual(server.store.override('G'), { text: '待保存覆盖' })
})

test('HTTP transport uses same-origin authenticated JSON requests and surfaces failures', async () => {
  const mod = await loadClientModule()
  const requests = []
  let next = { ok: true, status: 200, json: async () => ({ settings: { defaultOn: true, defaultText: 'x' }, session: { override: {} } }) }
  const transport = mod.__createHttpTransport(async (url, init) => { requests.push({ url, init }); return next })
  const read = await transport.read('a b/c')
  assert.equal(requests[0].url, 'api/dsh-prompt-prefix/state?sessionId=a%20b%2Fc')
  assert.equal(requests[0].init.method, 'GET')
  assert.equal(requests[0].init.credentials, 'same-origin')
  assert.equal(requests[0].init.cache, 'no-store')
  assert.equal(read.settings.defaultOn, true)
  await transport.write({ sessionId: 's', text: 'hello' })
  assert.equal(requests[1].url, 'api/dsh-prompt-prefix/state')
  assert.equal(requests[1].init.method, 'POST')
  assert.equal(requests[1].init.credentials, 'same-origin')
  assert.equal(requests[1].init.headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(requests[1].init.body), { sessionId: 's', text: 'hello' })
  next = { ok: false, status: 500, json: async () => ({ error: 'could not save state' }) }
  await assert.rejects(() => transport.write({ text: 'x' }), error => error.message === 'could not save state' && error.code === undefined)
  next = { ok: false, status: 500, json: async () => { throw new Error('not json') } }
  await assert.rejects(() => transport.read(), /HTTP 500/)

  // 生产传输会带上当前界面语言，供 Host 选择内置兜底指令；不带 getter 时保持原 URL。
  const localized = []
  let locale = 'en-US'
  next = { ok: true, status: 200, json: async () => ({ settings: { defaultOn: true, defaultText: '' }, session: { override: {} } }) }
  const localizedTransport = mod.__createHttpTransport(async (url, init) => { localized.push(url); return next }, () => locale)
  await localizedTransport.read('a b/c')
  assert.equal(localized[0], 'api/dsh-prompt-prefix/state?sessionId=a%20b%2Fc&locale=en-US')
  locale = 'zh-CN'
  await localizedTransport.write({ text: 'x' })
  assert.equal(localized[1], 'api/dsh-prompt-prefix/state?locale=zh-CN')
})

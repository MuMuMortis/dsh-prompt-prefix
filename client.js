window.__ModuleLoader__.load({
  id: 'dsh-prompt-prefix',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    let createPortal = null
    try { createPortal = require('react-dom').createPortal } catch (_) { createPortal = null }

    const NS = 'prompt-prefix'
    // 与 DSH Connection 的浏览器 RPC 一样使用文档相对路径，兼容 Desktop、Web 与子路径部署。
    const ROUTE = 'api/dsh-prompt-prefix/state'
    const MAX = 4000
    const SAVE_DELAY = 450
    const SESSION_KEYS = ['enabled', 'text']
    const SETTING_KEYS = ['defaultOn', 'defaultText']
    const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key)

    const MESSAGES = {
      zh: {
        label: '附加指令',
        openHint: '打开附加指令',
        title: '附加指令',
        done: '完成',
        confirm: '确认',
        confirmed: '已确认',
        switchLabel: '启用附加指令',
        on: '已开启',
        off: '已关闭',
        placeholder: '输入附加指令，例如：请简单回答问题',
        fallbackInstruction: '请简要回答问题',
        hint: '输入后自动保存，仅影响当前对话',
        offHint: '已关闭：不会附加给模型，文字仍会为你保留',
        clearedHint: '本会话文字已清空，开启时会发送内置默认指令；点「恢复默认」可使用默认内容',
        undo: '撤销',
        customized: '已自定义',
        statusFailed: '保存失败，请重试',
        tooLong: '内容过长，最多 4000 个字符',
        retry: '重试',
        reset: '恢复默认',
        count: '{count}/4000',
        loadFailed: '暂时无法读取，请重试',
        settingsNav: '附加指令',
        settingsIntro: '为当前对话附加一条只发给模型、不写入聊天气泡的补充要求。',
        defaultOn: '新聊天默认开启',
        defaultOnHint: '未在聊天里手动切换过的会话会跟随此默认；新会话也按它初始化。',
        defaultText: '默认内容',
        defaultTextHint: '默认开启时，未手动改过的会话会以灰色提示显示这段内容并实际附加给模型；手动修改或清空后不再跟随默认，可在聊天面板点「恢复默认」。',
        defaultTextPlaceholder: '留空时默认发送：请简要回答问题',
        settingsHint: '修改会自动保存，并作用于未手动改过对应字段的会话。',
        settingsLoadFailed: '暂时无法读取设置，请重试。',
      },
      en: {
        label: 'Directive',
        openHint: 'Open message directive',
        title: 'Message directive',
        done: 'Done',
        confirm: 'Confirm',
        confirmed: 'Confirmed',
        switchLabel: 'Enable directive',
        on: 'On',
        off: 'Off',
        placeholder: 'Enter a directive, for example: Answer briefly',
        fallbackInstruction: 'Please answer briefly.',
        hint: 'Saves as you type. Applies only to this conversation.',
        offHint: 'Off: not sent to the model. Your text is kept for later.',
        clearedHint: 'Text is cleared for this chat. When enabled, the built-in default instruction is sent. Use defaults to restore the default text.',
        undo: 'Undo',
        customized: 'Custom',
        statusFailed: 'Could not save. Please retry.',
        tooLong: 'Too long. The limit is 4,000 characters.',
        retry: 'Retry',
        reset: 'Use defaults',
        count: '{count}/4000',
        loadFailed: 'Could not load. Please retry.',
        settingsNav: 'Message directive',
        settingsIntro: 'Attach an instruction to the current conversation that is sent only to the model and is never written into chat bubbles.',
        defaultOn: 'On by default in new chats',
        defaultOnHint: 'Chats whose switch was not changed manually follow this default; new chats start with it too.',
        defaultText: 'Default text',
        defaultTextHint: 'When on by default, untouched chats show this text as a grey hint and attach it to the model. After a manual edit or clear, that chat stops following the default; use defaults there to restore it.',
        defaultTextPlaceholder: 'When left empty, sends: Please answer briefly.',
        settingsHint: 'Changes save automatically and apply to chats where that field has not been edited manually.',
        settingsLoadFailed: 'Could not load settings. Please retry.',
      },
    }

    function fallbackTranslate(key, params) {
      const table = MESSAGES.zh
      return String(key in table ? table[key] : key).replace(/\{(\w+)\}/g, (_, name) => String((params || {})[name] ?? ''))
    }

    /**
     * 附加指令输入框的显示值：
     * - 没有实际文字时，value 为空，placeholder 显示内置兜底指令（灰色，不属于用户输入）。
     * - 本会话手动改过非空内容后，返回真实 value（深色正文），保持到用户「恢复默认」为止。
     */
    function directiveField(state, t, fallbackText = MESSAGES.zh.fallbackInstruction) {
      const customizedText = state.textOverridden === true
      const text = typeof state.text === 'string' ? state.text : ''
      const hasText = text.trim() !== ''
      return {
        value: customizedText && hasText ? text : '',
        placeholder: hasText ? (customizedText ? t('placeholder') : text) : fallbackText,
        typedLength: customizedText ? text.length : 0,
        source: customizedText ? 'custom' : 'default',
      }
    }

    /** 点「恢复默认」前只记住本来确实存在的会话覆盖，撤销时不会把默认值误存成自定义值。 */
    function undoPatch(state) {
      return {
        enabled: state.enabledOverridden ? state.enabled : null,
        text: state.textOverridden ? state.text : null,
      }
    }

    /**
     * 只判断「本会话自己填写过非空内容」：
     * 默认内容仍是 placeholder 时 textOverridden=false；空白或清空的覆盖也不算有内容。
     */
    function hasCustomContent(state) {
      return Boolean(state && state.textOverridden === true && typeof state.text === 'string' && state.text.trim() !== '')
    }

    /** 收起态只显示已确认加载的开关状态，加载中/读取失败时不提前亮起或误报关闭。 */
    function triggerState(state) {
      if (!state || state.loaded !== true || state.loadError) return ''
      return state.enabled === true ? 'on' : 'off'
    }

    /** 会话面板的辅助说明：说明关闭状态与“手动清空后仍会使用内置兜底”。 */
    function sessionHint(state, maxed, t) {
      if (!state || !state.loaded) return ''
      if (maxed) return t('tooLong')
      if (!state.enabled) return t('offHint')
      if (state.textOverridden === true && typeof state.text === 'string' && state.text.trim() === '') return t('clearedHint')
      return t('hint')
    }

    /**
     * 创建 UI 状态客户端。只负责：读状态、维护草稿、串行原子保存。
     * 所有请求按顺序排队，因此设置页与会话面板、或同一面板连续修改不会互相覆盖。
     */
    function createClient(transport, timers) {
      timers = timers || globalThis
      const readSettings = data => ({
        defaultOn: data && data.settings ? data.settings.defaultOn === true : false,
        defaultText: data && data.settings && typeof data.settings.defaultText === 'string' ? data.settings.defaultText : '',
      })
      const readOverride = data => {
        const raw = data && data.session && data.session.override && typeof data.session.override === 'object' ? data.session.override : {}
        return {
          ...(typeof raw.enabled === 'boolean' ? { enabled: raw.enabled } : {}),
          ...(typeof raw.text === 'string' ? { text: raw.text } : {}),
        }
      }

      let settings = { loaded: false, loading: false, sending: false, confirmed: { defaultOn: false, defaultText: '' }, draft: {}, error: '', loadError: '', timer: 0 }
      const sessions = new Map()
      const listeners = new Set()
      let version = 0
      let chain = Promise.resolve()

      const publish = () => {
        version += 1
        for (const listener of [...listeners]) { try { listener() } catch (_) { /* 监听器异常不影响保存 */ } }
      }
      const enqueue = task => {
        const next = chain.then(task, task)
        chain = next.then(() => undefined, () => undefined)
        return next
      }
      const entry = id => {
        let value = sessions.get(id)
        if (!value) {
          value = { loaded: false, loading: false, sending: false, confirmed: {}, draft: {}, error: '', loadError: '', timer: 0 }
          sessions.set(id, value)
        }
        return value
      }
      const hasDraft = (value, keys) => keys.some(key => hasOwn(value.draft, key))

      const settingsValid = () => {
        if (hasOwn(settings.draft, 'defaultOn') && typeof settings.draft.defaultOn !== 'boolean') return false
        if (hasOwn(settings.draft, 'defaultText') && (typeof settings.draft.defaultText !== 'string' || settings.draft.defaultText.length > MAX)) return false
        return true
      }
      const sessionValid = value => {
        if (hasOwn(value.draft, 'enabled') && value.draft.enabled !== null && typeof value.draft.enabled !== 'boolean') return false
        if (hasOwn(value.draft, 'text') && value.draft.text !== null && (typeof value.draft.text !== 'string' || value.draft.text.length > MAX)) return false
        return true
      }
      const resolvedSettings = () => ({
        defaultOn: hasOwn(settings.draft, 'defaultOn') ? settings.draft.defaultOn : settings.confirmed.defaultOn,
        defaultText: hasOwn(settings.draft, 'defaultText') ? settings.draft.defaultText : settings.confirmed.defaultText,
      })
      const resolveSession = value => {
        const defaults = settings.confirmed
        const pick = (key, fallback) => {
          if (hasOwn(value.draft, key)) return value.draft[key] === null ? fallback : value.draft[key]
          return value.confirmed[key] === undefined ? fallback : value.confirmed[key]
        }
        const overridden = key => hasOwn(value.draft, key) ? value.draft[key] !== null : hasOwn(value.confirmed, key)
        return {
          enabled: pick('enabled', defaults.defaultOn) === true,
          text: pick('text', defaults.defaultText),
          enabledOverridden: overridden('enabled'),
          textOverridden: overridden('text'),
          customized: overridden('enabled') || overridden('text'),
        }
      }

      /** 会话保存响应里的全局默认值只在该处没有草稿/请求时吸收。 */
      const absorbSettings = data => {
        if (!data || !data.settings) return
        if (hasDraft(settings, SETTING_KEYS) || settings.sending || settings.loading) return
        settings.confirmed = readSettings(data)
        settings.loaded = true
        settings.loadError = ''
      }

      const scheduleSession = (id, delay) => {
        const value = entry(id)
        if (value.timer) timers.clearTimeout(value.timer)
        value.timer = timers.setTimeout(() => { value.timer = 0; void flushSession(id) }, delay)
      }
      const scheduleSettings = delay => {
        if (settings.timer) timers.clearTimeout(settings.timer)
        settings.timer = timers.setTimeout(() => { settings.timer = 0; void flushSettings() }, delay)
      }

      async function drainSession(id) {
        const value = entry(id)
        if (value.timer) { timers.clearTimeout(value.timer); value.timer = 0 }
        if (!value.loaded || value.sending || value.error || !sessionValid(value)) return
        if (!hasDraft(value, SESSION_KEYS)) return
        value.sending = true
        publish()
        try {
          while (hasDraft(value, SESSION_KEYS) && sessionValid(value) && value.error === '') {
            const sent = {}
            for (const key of SESSION_KEYS) if (hasOwn(value.draft, key)) sent[key] = value.draft[key]
            let data
            try { data = await transport.write({ sessionId: id, ...sent }) } catch {
              value.error = 'saveFailed'
              break
            }
            value.confirmed = readOverride(data)
            for (const key of SESSION_KEYS) {
              if (hasOwn(sent, key) && hasOwn(value.draft, key) && value.draft[key] === sent[key]) delete value.draft[key]
            }
            value.error = ''
            absorbSettings(data)
            publish()
          }
        } finally {
          value.sending = false
          publish()
        }
      }
      async function drainSettings() {
        if (settings.timer) { timers.clearTimeout(settings.timer); settings.timer = 0 }
        if (!settings.loaded || settings.sending || settings.error || !settingsValid()) return
        if (!hasDraft(settings, SETTING_KEYS)) return
        settings.sending = true
        publish()
        try {
          while (hasDraft(settings, SETTING_KEYS) && settingsValid() && settings.error === '') {
            const sent = {}
            for (const key of SETTING_KEYS) if (hasOwn(settings.draft, key)) sent[key] = settings.draft[key]
            let data
            try { data = await transport.write(sent) } catch {
              settings.error = 'saveFailed'
              break
            }
            settings.confirmed = readSettings(data)
            for (const key of SETTING_KEYS) {
              if (hasOwn(sent, key) && hasOwn(settings.draft, key) && settings.draft[key] === sent[key]) delete settings.draft[key]
            }
            settings.error = ''
            publish()
          }
        } finally {
          settings.sending = false
          publish()
        }
      }
      const flushSession = id => enqueue(() => drainSession(id))
      const flushSettings = () => enqueue(() => drainSettings())

      async function loadSession(id) {
        if (!id) return
        const value = entry(id)
        if (value.loaded || value.loading) return
        value.loading = true
        value.loadError = ''
        publish()
        try {
          const data = await transport.read(id)
          value.confirmed = readOverride(data)
          value.loaded = true
          value.loading = false
          absorbSettings(data)
          publish()
          if (hasDraft(value, SESSION_KEYS)) void flushSession(id)
        } catch (error) {
          value.loading = false
          value.loadError = String((error && error.message) || error)
          publish()
        }
      }
      async function loadSettings() {
        if (settings.loaded || settings.loading) return
        settings.loading = true
        settings.loadError = ''
        publish()
        try {
          const data = await transport.read()
          settings.confirmed = readSettings(data)
          settings.loaded = true
          settings.loading = false
          publish()
          if (hasDraft(settings, SETTING_KEYS)) void flushSettings()
        } catch (error) {
          settings.loading = false
          settings.loadError = String((error && error.message) || error)
          publish()
        }
      }

      function editSession(id, patch, immediate) {
        if (!id) return
        const value = entry(id)
        for (const key of SESSION_KEYS) if (hasOwn(patch, key)) value.draft[key] = patch[key]
        value.error = ''
        publish()
        if (!value.loaded) return
        if (immediate) void flushSession(id)
        else scheduleSession(id, SAVE_DELAY)
      }
      function retrySession(id) {
        const value = entry(id)
        if (!value.loaded) { void loadSession(id); return }
        value.error = ''
        publish()
        void flushSession(id)
      }
      function resetSession(id) {
        editSession(id, { enabled: null, text: null }, true)
      }
      function editSettings(patch, immediate) {
        for (const key of SETTING_KEYS) if (hasOwn(patch, key)) settings.draft[key] = patch[key]
        settings.error = ''
        publish()
        if (!settings.loaded) return
        if (immediate) void flushSettings()
        else scheduleSettings(SAVE_DELAY)
      }
      function retrySettings() {
        if (!settings.loaded) { void loadSettings(); return }
        settings.error = ''
        publish()
        void flushSettings()
      }
      function flushAll() {
        for (const [id, value] of sessions) if (hasDraft(value, SESSION_KEYS)) void flushSession(id)
        if (hasDraft(settings, SETTING_KEYS)) void flushSettings()
      }
      function getSettings() {
        return {
          loaded: settings.loaded,
          loading: settings.loading,
          busy: settings.sending,
          error: settings.error,
          loadError: settings.loadError,
          dirty: hasDraft(settings, SETTING_KEYS),
          confirmed: { ...settings.confirmed },
          values: resolvedSettings(),
        }
      }
      function getSession(id) {
        const value = entry(id)
        return {
          ...resolveSession(value),
          loaded: value.loaded,
          loading: value.loading,
          busy: value.sending,
          error: value.error,
          loadError: value.loadError,
          dirty: hasDraft(value, SESSION_KEYS),
          defaults: { ...settings.confirmed },
        }
      }
      return {
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
        getSnapshot() { return version },
        getSettings,
        getSession,
        loadSettings,
        loadSession,
        editSession,
        resetSession,
        retrySession,
        flushSession,
        editSettings,
        retrySettings,
        flushSettings,
        flushAll,
        dispose() {
          flushAll()
          for (const value of sessions.values()) { if (value.timer) timers.clearTimeout(value.timer); value.timer = 0 }
          if (settings.timer) timers.clearTimeout(settings.timer)
          settings.timer = 0
          listeners.clear()
        },
      }
    }

    /** 生产环境的传输：同源 Cookie 认证的普通 HTTP 请求，路径不依赖部署在根路径还是子路径。 */
    function createHttpTransport(doFetch, getLocale) {
      const send = async (method, payload) => {
        let url = ROUTE
        const init = { method, credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } }
        if (method === 'GET') {
          if (payload && payload.sessionId) url += '?sessionId=' + encodeURIComponent(payload.sessionId)
        } else {
          init.headers['Content-Type'] = 'application/json'
          init.body = JSON.stringify(payload || {})
        }
        const activeLocale = typeof getLocale === 'function' ? getLocale() : ''
        if (typeof activeLocale === 'string' && activeLocale !== '') url += (url.includes('?') ? '&' : '?') + 'locale=' + encodeURIComponent(activeLocale)
        const response = await doFetch(url, init)
        let data = null
        try { data = await response.json() } catch (_) { data = null }
        if (!response.ok || !data || typeof data !== 'object') {
          throw new Error((data && data.error) || ('HTTP ' + response.status))
        }
        return data
      }
      return {
        read(sessionId) { return send('GET', sessionId ? { sessionId } : null) },
        write(payload) { return send('POST', payload) },
      }
    }

    const CSS = `
/* 工具条入口：沿用 ModelSelect 触发器与输入条控件的 28px / 13px / radius-sm 规格。 */
.dsh-pp-root{display:inline-flex;align-items:center;gap:4px;height:28px;min-width:0}
.dsh-pp-trigger{box-sizing:border-box;display:inline-flex;align-items:center;gap:4px;height:28px;max-width:360px;min-width:0;padding:0 4px 0 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:13px;line-height:20px;font-weight:400;white-space:nowrap;cursor:pointer}
.dsh-pp-label{min-width:0;overflow:hidden;text-overflow:ellipsis}
.dsh-pp-trigger .dsh-pp-icon{display:none;flex:0 0 auto;align-items:center;justify-content:center;width:16px;height:16px}
.dsh-pp-caret{display:inline-flex;flex:0 0 auto;align-items:center;color:var(--dsw-alias-label-caption);transition:transform 120ms ease}
.dsh-pp-trigger[aria-expanded='true'] .dsh-pp-caret{transform:rotate(180deg)}
[data-model-compact] .dsh-pp-trigger{padding:0 4px}
[data-model-compact] .dsh-pp-trigger .dsh-pp-label{display:none}
[data-model-compact] .dsh-pp-trigger .dsh-pp-icon{display:inline-flex}
@media (hover:hover){.dsh-pp-trigger:hover{background:var(--dsw-alias-interactive-bg-hover)}}
.dsh-pp-trigger:focus-visible{outline:none;box-shadow:0 0 0 var(--dsw-focus-ring-width) var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}

/* 编辑弹层：与 MenuSurface / ModelSelect 菜单相同的半透明材质、圆角和 prominent 阴影。 */
.dsh-pp-panel{box-sizing:border-box;position:fixed;z-index:1100;isolation:isolate;display:flex;flex-direction:column;gap:10px;width:min(352px,calc(100vw - 24px));padding:12px;border:0;border-radius:var(--dsw-radius-lg);color:var(--dsw-alias-label-primary);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent);font-size:13px;line-height:20px}
.dsh-pp-material{position:absolute;inset:0;z-index:-1;border-radius:inherit;background:var(--dsw-menu-surface-fill);backdrop-filter:var(--dsw-menu-backdrop-filter);-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter);pointer-events:none}
.dsh-pp-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:28px}
.dsh-pp-title{margin:0;font-size:14px;line-height:22px;font-weight:500;color:var(--dsw-alias-label-primary)}
.dsh-pp-close{display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;padding:0;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
@media (hover:hover){.dsh-pp-close:hover{background:var(--dsw-alias-interactive-bg-hover)}}
.dsh-pp-close:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}

/* 开关：与宿主 Switch 相同的 36×20 轨道、16px 圆点与 aria-checked 驱动外观。 */
.dsh-pp-switch{box-sizing:border-box;position:relative;display:inline-flex;flex:0 0 auto;width:36px;height:20px;padding:2px;margin:0;border:0;border-radius:999px;corner-shape:round;background:var(--dsw-alias-border-l3);cursor:pointer}
.dsh-pp-switch[aria-checked='true']{background:var(--dsw-alias-brand-primary)}
.dsh-pp-switch:disabled{cursor:default;opacity:.5}
.dsh-pp-switch:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-pp-thumb{display:block;width:16px;height:16px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-label-primary-foreground);transition:transform 120ms ease}
.dsh-pp-switch[aria-checked='false'] .dsh-pp-thumb{background:var(--dsw-alias-switch-thumb)}
.dsh-pp-switch[aria-checked='true'] .dsh-pp-thumb{transform:translateX(16px)}

/* 输入框：沿用设置表单 / ConfigField 的 0.5px border-l4、radius-md 与 bg-layer-3。 */
.dsh-pp-field,.dsh-pp-settingField{box-sizing:border-box;display:block;width:100%;resize:vertical;padding:6px 12px;border:0.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;line-height:20px}
.dsh-pp-field{min-height:96px;max-height:240px}
.dsh-pp-settingField{min-height:88px;max-height:240px}
.dsh-pp-field::placeholder,.dsh-pp-settingField::placeholder{color:var(--dsw-alias-label-tertiary);opacity:1}
.dsh-pp-field:focus-visible,.dsh-pp-settingField:focus-visible{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.dsh-pp-field:disabled,.dsh-pp-settingField:disabled{color:var(--dsw-alias-label-tertiary);cursor:default;opacity:1}

.dsh-pp-meta{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;min-height:18px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.dsh-pp-hint{margin:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.dsh-pp-count{flex:none;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;font-variant-numeric:tabular-nums}
.dsh-pp-error{margin:0;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}
.dsh-pp-link,.dsh-pp-retry{appearance:none;border:none;background:none;padding:0;font:inherit;cursor:pointer}
.dsh-pp-link{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dsh-pp-link:disabled{cursor:default;opacity:.4}
.dsh-pp-retry{color:inherit;font-weight:600}
.dsh-pp-error .dsh-pp-retry{margin-left:4px}
@media (hover:hover){.dsh-pp-link:hover:not(:disabled){color:var(--dsw-alias-label-primary)}}
.dsh-pp-link:focus-visible,.dsh-pp-retry:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-pp-foot{display:flex;align-items:center;justify-content:flex-end;gap:12px;min-height:28px}
.dsh-pp-done{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;height:28px;padding:0 10px;border:none;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);font-family:inherit;font-size:12px;line-height:18px;font-weight:400;cursor:pointer}
@media (hover:hover){.dsh-pp-done:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}}
.dsh-pp-done:disabled{cursor:default;opacity:.55}
.dsh-pp-done:focus-visible{outline:none;box-shadow:0 0 0 var(--dsw-focus-ring-width) var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}

/* 设置页：沿用 GeneralSection 的 18px 标题、28px 间距、圆角设置卡片和 14px 行标题。 */
.dsh-pp-settings{display:flex;flex-direction:column;gap:28px;width:100%;min-width:0;padding:8px 0;color:var(--dsw-alias-label-primary)}
.dsh-pp-settingsHead{display:flex;flex-direction:column;gap:4px;min-width:0}
.dsh-pp-settingsTitle{margin:0;font-size:18px;line-height:28px;font-weight:500}
.dsh-pp-settingsIntro{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dsh-pp-settingsGroup{display:flex;flex-direction:column;gap:10px;min-width:0}
.dsh-pp-settingsCard{min-width:0;padding:0 16px;border:0.5px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-xl);background:var(--dsw-alias-settings-card-fill)}
.dsh-pp-settingsFoot{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:28px;padding:4px 0 16px}
.dsh-pp-row{display:flex;align-items:center;gap:8px;padding:16px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2)}
.dsh-pp-row:last-child{border-bottom:none}
.dsh-pp-rowText{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;padding-right:48px}
.dsh-pp-rowTitle{margin:0;color:var(--dsw-alias-label-primary);font-size:14px;line-height:22px;font-weight:400}
.dsh-pp-rowHint{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.dsh-pp-block{flex-direction:column;align-items:stretch;gap:8px}
.dsh-pp-block .dsh-pp-rowText{padding-right:0}
@media (max-width:767px){.dsh-pp-rowText{padding-right:16px}.dsh-pp-block .dsh-pp-rowText{padding-right:0}}
`

    function useClient(client) {
      const [, force] = React.useReducer(n => n + 1, 0)
      React.useEffect(() => client.subscribe(force), [client])
    }
    function useLocale(locale) {
      const [, force] = React.useReducer(n => n + 1, 0)
      React.useEffect(() => {
        if (!locale || typeof locale.subscribe !== 'function') return undefined
        return locale.subscribe(force)
      }, [locale])
    }

    const Caret = () => h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', 'aria-hidden': 'true' },
      h('path', { d: 'M3 4.75L6 7.75L9 4.75', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    const Bubble = ({ size = 16 }) => h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
      h('path', { d: 'M2.7 3.8a1.8 1.8 0 0 1 1.8-1.8h7a1.8 1.8 0 0 1 1.8 1.8v4.6a1.8 1.8 0 0 1-1.8 1.8H7l-2.6 2.2c-.3.25-.7.05-.7-.33v-1.88h-.4a1.8 1.8 0 0 1-1.8-1.8V3.8Z', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round' }),
      h('path', { d: 'M5 4.9h6M5 7.4h4', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }))
    const CloseIcon = () => h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
      h('path', { d: 'm4 4 8 8M12 4l-8 8', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))

    function Switch({ checked, disabled, label, onChange }) {
      return h('button', {
        type: 'button',
        role: 'switch',
        className: 'dsh-pp-switch',
        'aria-checked': checked === true,
        'aria-label': label,
        disabled: disabled === true,
        onClick: () => onChange(!checked),
      }, h('span', { className: 'dsh-pp-thumb', 'aria-hidden': 'true' }))
    }

    function apply(ctx) {
      const locale = typeof ctx.get === 'function' ? ctx.get('locale') : undefined
      const t = (key, params) => {
        if (locale && typeof locale.bind === 'function') return locale.bind(NS)(key, params)
        return fallbackTranslate(key, params)
      }
      if (locale && typeof locale.register === 'function') {
        ctx.effect(() => locale.register(NS, MESSAGES), 'prompt-prefix: locale dictionaries')
      }
      const activeLocale = () => {
        try { return locale && typeof locale.getSnapshot === 'function' ? String(locale.getSnapshot().active || '') : '' } catch (_) { return '' }
      }
      const transport = createHttpTransport((input, init) => globalThis.fetch(input, init), activeLocale)
      const client = createClient(transport)
      // 进入页面或切换语言时同步一次（只读 GET），让 Host 的内置兜底指令使用当前界面语言。
      ctx.effect(() => {
        const syncLocale = () => { if (activeLocale()) void transport.read().catch(() => {}) }
        syncLocale()
        return locale && typeof locale.subscribe === 'function' ? locale.subscribe(syncLocale) : undefined
      }, 'prompt-prefix: fallback locale sync')
      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.plugin = 'dsh-prompt-prefix'
        style.textContent = CSS
        document.head.append(style)
        const onPageHide = () => client.flushAll()
        window.addEventListener('pagehide', onPageHide)
        return () => {
          window.removeEventListener('pagehide', onPageHide)
          style.remove()
          client.dispose()
        }
      }, 'prompt-prefix: styles and pending saves')

      function PrefixSeat({ sessionId }) {
        useClient(client)
        useLocale(locale)
        const state = sessionId ? client.getSession(sessionId) : null
        const [open, setOpen] = React.useState(false)
        const [pos, setPos] = React.useState(null)
        const [undo, setUndo] = React.useState(null)
        const triggerRef = React.useRef(null)
        const panelRef = React.useRef(null)
        const fieldRef = React.useRef(null)
        const stateRef = React.useRef(state)
        stateRef.current = state

        React.useEffect(() => { if (sessionId) client.loadSession(sessionId) }, [sessionId])
        React.useEffect(() => { setOpen(false); setPos(null); setUndo(null) }, [sessionId])

        const close = React.useCallback((restoreFocus) => {
          setOpen(false)
          setPos(null)
          if (sessionId) client.flushSession(sessionId)
          if (restoreFocus && triggerRef.current) triggerRef.current.focus()
        }, [sessionId])

        React.useEffect(() => {
          if (!open) return undefined
          const onPointerDown = event => {
            const target = event.target
            if (panelRef.current && panelRef.current.contains(target)) return
            if (triggerRef.current && triggerRef.current.contains(target)) return
            close(false)
          }
          const onKeyDown = event => {
            if (event.key === 'Escape') {
              // 中文输入法组字时 Esc 用于取消候选词，不能顺手把整个面板关掉。
              if (event.isComposing || event.keyCode === 229) return
              event.stopPropagation()
              event.preventDefault()
              close(true)
            }
          }
          document.addEventListener('pointerdown', onPointerDown, true)
          document.addEventListener('keydown', onKeyDown, true)
          return () => {
            document.removeEventListener('pointerdown', onPointerDown, true)
            document.removeEventListener('keydown', onKeyDown, true)
          }
        }, [open, close])

        React.useLayoutEffect(() => {
          if (!open) return undefined
          const place = () => {
            const trigger = triggerRef.current
            const panel = panelRef.current
            if (!trigger) return
            const rect = trigger.getBoundingClientRect()
            const margin = 12
            const width = panel ? panel.offsetWidth : Math.min(352, window.innerWidth - 24)
            const height = panel ? panel.offsetHeight : 260
            const left = Math.max(margin, Math.min(rect.right - width, window.innerWidth - width - margin))
            let top = rect.top - 8 - height
            if (top < margin) top = Math.min(rect.bottom + 8, window.innerHeight - height - margin)
            top = Math.max(margin, top)
            setPos(prev => (prev && prev.left === left && prev.top === top ? prev : { left, top }))
          }
          place()
          let observer = null
          if (typeof ResizeObserver === 'function' && panelRef.current) {
            observer = new ResizeObserver(place)
            observer.observe(panelRef.current)
          }
          window.addEventListener('resize', place)
          window.addEventListener('scroll', place, true)
          return () => {
            if (observer) observer.disconnect()
            window.removeEventListener('resize', place)
            window.removeEventListener('scroll', place, true)
          }
        }, [open, state && state.loaded])

        React.useEffect(() => {
          if (!open || !state || !state.loaded) return undefined
          // 在点击触发按钮的默认聚焦之后，再把焦点交给文本域，打开即可输入。
          const frame = requestAnimationFrame(() => { if (fieldRef.current) fieldRef.current.focus({ preventScroll: true }) })
          return () => cancelAnimationFrame(frame)
        }, [open, state && state.loaded])

        if (!sessionId || !state) return null

        const field = directiveField(state, t, t('fallbackInstruction'))
        const maxed = field.typedLength > MAX
        const editable = state.loaded && !state.loadError && !maxed
        const dirty = state.dirty

        const onTrigger = () => {
          if (open) { close(true); return }
          // 首次挂载、加载中或加载失败都立即打开面板：呈现读取状态或「重试」，而不是第一次点击没反应。
          if (!state.loaded && !state.loading && !state.loadError) void client.loadSession(sessionId)
          setOpen(true)
        }
        const onSwitch = next => { setUndo(null); client.editSession(sessionId, { enabled: next }, true) }
        const onText = event => { setUndo(null); client.editSession(sessionId, { text: event.target.value }) }
        const onReset = () => {
          setUndo(undoPatch(state))
          client.resetSession(sessionId)
        }
        const onUndo = () => {
          const previous = undo
          setUndo(null)
          if (previous) client.editSession(sessionId, previous, true)
        }

        const metaHint = sessionHint(state, maxed, t)
        const customContent = hasCustomContent(state)
        const visibleState = triggerState(state)
        const stateLabel = t('label') + (visibleState ? ' · ' + t(visibleState) : '') + (customContent ? ' · ' + t('customized') : '')

        const panel = open
          ? h('div', {
            ref: panelRef,
            className: 'dsh-pp-panel',
            'data-menu-material': 'translucent',
            role: 'dialog',
            'aria-label': t('title'),
            style: { left: pos ? pos.left + 'px' : '0px', top: pos ? pos.top + 'px' : '0px', visibility: pos ? 'visible' : 'hidden' },
          },
            h('div', { className: 'dsh-pp-material', 'aria-hidden': 'true' }),
            h('div', { className: 'dsh-pp-head' },
              h('span', { className: 'dsh-pp-title' }, t('title')),
              h('button', { type: 'button', className: 'dsh-pp-close', 'aria-label': t('done'), title: t('done'), onClick: () => close(true) }, h(CloseIcon))),
            h('textarea', {
              ref: fieldRef,
              className: 'dsh-pp-field',
              'data-source': field.source,
              'aria-label': t('label'),
              value: field.value,
              placeholder: field.placeholder,
              disabled: !editable,
              maxLength: MAX,
              rows: 4,
              spellCheck: false,
              onChange: onText,
              onBlur: () => { if (stateRef.current && stateRef.current.dirty) client.flushSession(sessionId) },
            }),
            h('div', { className: 'dsh-pp-meta' },
              h('span', { className: maxed ? 'dsh-pp-error' : 'dsh-pp-hint', role: maxed ? 'alert' : undefined }, metaHint),
              field.typedLength >= MAX - 1000 ? h('span', { className: 'dsh-pp-count' }, t('count', { count: field.typedLength })) : null),
            (state.loadError || state.error) ? h('div', { className: 'dsh-pp-error', role: 'alert' },
              state.loadError ? t('loadFailed') : t('statusFailed'),
              h('button', { type: 'button', className: 'dsh-pp-retry', onClick: () => client.retrySession(sessionId) }, t('retry'))) : null,
            h('div', { className: 'dsh-pp-foot' },
              undo && editable
                ? h('button', { type: 'button', className: 'dsh-pp-link', onClick: onUndo }, t('undo'))
                : (state.customized || dirty) && editable
                  ? h('button', { type: 'button', className: 'dsh-pp-link', onClick: onReset }, t('reset'))
                  : null,
              h('button', { type: 'button', className: 'dsh-pp-done', onClick: () => close(true) }, t('done'))))
          : null

        return h(React.Fragment, null,
          h('div', { className: 'dsh-pp-root' },
            h('button', {
              ref: triggerRef,
              type: 'button',
              className: 'dsh-pp-trigger',
              'data-on': state.enabled === true,
              'data-custom': customContent,
              'aria-label': stateLabel,
              'aria-expanded': open,
              'aria-haspopup': 'dialog',
              title: stateLabel + ' · ' + t('openHint'),
              onClick: onTrigger,
            },
              h('span', { className: 'dsh-pp-icon' }, h(Bubble, { size: 16 })),
              h('span', { className: 'dsh-pp-label' }, t('label')),
              h('span', { className: 'dsh-pp-caret', 'aria-hidden': 'true' }, h(Caret))),
            h(Switch, { checked: state.enabled, disabled: !editable, label: t('switchLabel'), onChange: onSwitch })),
          panel && createPortal ? createPortal(panel, document.body) : panel)
      }

      function PrefixSettings() {
        useClient(client)
        useLocale(locale)
        React.useEffect(() => { client.loadSettings() }, [])
        const state = client.getSettings()
        const maxed = state.values.defaultText.length > MAX
        const editable = state.loaded && !state.loadError && !maxed
        const fieldId = 'dsh-pp-default-text'
        const [confirmed, setConfirmed] = React.useState(false)
        React.useEffect(() => { setConfirmed(false) }, [state.values.defaultOn, state.values.defaultText])
        const onConfirm = async () => {
          if (!editable) return
          if (client.getSettings().error) client.retrySettings()
          await client.flushSettings()
          const current = client.getSettings()
          if (!current.error && !current.dirty && !current.busy) setConfirmed(true)
        }

        return h('div', { className: 'dsh-pp-settings' },
          h('header', { className: 'dsh-pp-settingsHead' },
            h('h2', { className: 'dsh-pp-settingsTitle' }, t('settingsNav')),
            h('p', { className: 'dsh-pp-settingsIntro' }, t('settingsIntro'))),
          h('div', { className: 'dsh-pp-settingsGroup' },
            h('div', { className: 'dsh-pp-settingsCard' },
              h('div', { className: 'dsh-pp-row' },
                h('div', { className: 'dsh-pp-rowText' },
                  h('div', { className: 'dsh-pp-rowTitle' }, t('defaultOn')),
                  h('div', { className: 'dsh-pp-rowHint' }, t('defaultOnHint'))),
                h(Switch, {
                  checked: state.values.defaultOn === true,
                  disabled: !editable,
                  label: t('defaultOn'),
                  onChange: next => client.editSettings({ defaultOn: next }, true),
                })),
              h('div', { className: 'dsh-pp-row dsh-pp-block' },
                h('div', { className: 'dsh-pp-rowText' },
                  h('label', { className: 'dsh-pp-rowTitle', htmlFor: fieldId }, t('defaultText')),
                  h('div', { className: 'dsh-pp-rowHint' }, t('defaultTextHint'))),
                h('textarea', {
                  id: fieldId,
                  className: 'dsh-pp-settingField',
                  'aria-label': t('defaultText'),
                  value: state.values.defaultText,
                  placeholder: t('defaultTextPlaceholder'),
                  disabled: !editable,
                  maxLength: MAX,
                  rows: 4,
                  spellCheck: false,
                  onChange: event => client.editSettings({ defaultText: event.target.value }),
                  onBlur: () => { if (client.getSettings().dirty) client.flushSettings() },
                }),
                (state.loadError || maxed) ? h('div', { className: 'dsh-pp-meta' },
                  state.loadError
                    ? h('span', { className: 'dsh-pp-error', role: 'alert' }, t('settingsLoadFailed'),
                      h('button', { type: 'button', className: 'dsh-pp-retry', onClick: () => client.retrySettings() }, t('retry')))
                    : h('span', { className: 'dsh-pp-error', role: 'alert' }, t('tooLong'))) : null,
                (state.error && state.loaded) ? h('div', { className: 'dsh-pp-error', role: 'alert' },
                  t('statusFailed'),
                  h('button', { type: 'button', className: 'dsh-pp-retry', onClick: () => client.retrySettings() }, t('retry'))) : null),
              h('div', { className: 'dsh-pp-settingsFoot' },
                h('span', { className: 'dsh-pp-hint' }, t('settingsHint')),
                h('button', {
                  type: 'button',
                  className: 'dsh-pp-done',
                  disabled: confirmed || !editable,
                  onClick: onConfirm,
                }, h('span', { 'aria-live': 'polite' }, t(confirmed ? 'confirmed' : 'confirm')))))))
      }

      const slots = typeof ctx.get === 'function' ? ctx.get('slots') : undefined
      if (!slots) return
      slots.inject('conversation.input.right', () => slots.register({
        name: 'conversation.input.right',
        id: 'prompt-prefix-seat',
        order: 20,
      }, PrefixSeat))
      slots.inject('settings.section', () => slots.register({
        name: 'settings.section',
        id: 'prompt-prefix',
        order: 90,
        label: () => t('settingsNav'),
      }, PrefixSettings))
      slots.inject('settings.section.icon', () => slots.register({
        name: 'settings.section.icon',
        id: 'prompt-prefix',
        order: 90,
        label: () => t('settingsNav'),
      }, () => h('span', { 'aria-hidden': 'true', style: { display: 'inline-flex' } }, h(Bubble, { size: 16 }))))
    }

    return {
      inject: ['slots', 'locale', 'connection'],
      apply,
      __createClient: createClient,
      __createHttpTransport: createHttpTransport,
      __directiveField: directiveField,
      __undoPatch: undoPatch,
      __hasCustomContent: hasCustomContent,
      __triggerState: triggerState,
      __sessionHint: sessionHint,
      __MESSAGES: MESSAGES,
    }
  },
})

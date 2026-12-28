// 附加指令 · 持久化状态模型（无宿主依赖，便于单测）。
//
// 设计：
// - settings 只有两个全局默认值：新聊天默认开启 / 默认内容。
// - sessions 只保存「本会话显式覆盖」（enabled/text），没有覆盖就实时跟随全局默认。
//   是否覆盖按「字段是否被用户改过」判断，而不是按值是否等于默认判断：
//   即使手动输入的内容恰巧与默认相同，也视为该会话的自定义内容，不再随默认值变化。
// - 读取、计算提示词都不会创建会话或写盘；只有显式修改才落盘。

export const STATE_VERSION = 2
export const MAX_TEXT = 4000
export const MAX_SESSIONS = 500
/** 开启附加指令但最终文字为空时使用的内置兜底（不落盘）。 */
export const FALLBACK_TEXTS = Object.freeze({
  zh: '请简要回答问题',
  en: 'Please answer briefly.',
})

/** 中文界面用中文兜底，其余界面语言用英文兜底。 */
export function fallbackText(locale) {
  return typeof locale === 'string' && locale.toLowerCase().startsWith('zh') ? FALLBACK_TEXTS.zh : FALLBACK_TEXTS.en
}

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key)

export function textOf(value) {
  return typeof value === 'string' ? value.slice(0, MAX_TEXT) : ''
}

export function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  return {
    defaultOn: source.defaultOn === true,
    defaultText: textOf(source.defaultText),
  }
}

export function normalizeOverride(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const override = {}
  if (typeof source.enabled === 'boolean') override.enabled = source.enabled
  // 空字符串是有效的本会话覆盖：表示「这个对话明确不附带文字」，即使默认内容非空。
  if (typeof source.text === 'string') override.text = textOf(source.text)
  return override
}

/**
 * 迁移旧版（1.x）状态：
 *   { defaultOnNewSession, defaultPrefix, sessions: { id: { enabled, text, fallback } } }
 * 旧版没有真正记录「是否用过/是否手动修改」，因此：
 * - 全局默认值与默认内容保留；
 * - 旧会话里非空且不同于旧默认值的自定义文本保留为该会话的文本覆盖；
 * - 其余记录视为默认状态（可跟随新默认值），不会把空的“兜底”钉死到会话上。
 */
export function migrate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { version: STATE_VERSION, settings: normalizeSettings(), sessions: {} }
  }
  if (raw.version === STATE_VERSION) {
    const settings = normalizeSettings(raw.settings)
    const sessions = {}
    const source = raw.sessions && typeof raw.sessions === 'object' ? raw.sessions : {}
    for (const [id, value] of Object.entries(source)) {
      if (!id || id.length > 256) continue
      const override = normalizeOverride(value)
      if (Object.keys(override).length) sessions[id] = override
      if (Object.keys(sessions).length >= MAX_SESSIONS) break
    }
    return { version: STATE_VERSION, settings, sessions }
  }
  const legacySettings = raw.settings && typeof raw.settings === 'object' ? raw.settings : raw
  const legacyDefault = textOf(legacySettings.defaultPrefix) || textOf(legacySettings.prefix)
  const settings = {
    defaultOn: legacySettings.defaultOnNewSession === true,
    defaultText: legacyDefault,
  }
  const sessions = {}
  const source = raw.sessions && typeof raw.sessions === 'object' ? raw.sessions : {}
  for (const [id, value] of Object.entries(source)) {
    if (!id || id.length > 256 || !value || typeof value !== 'object') continue
    const text = textOf(value.text)
    // 和旧默认相同（或为空）的文本不算自定义；enabled 在旧版可能是默认快照，不能可靠地区分手动关闭。
    if (text.trim() !== '' && text.trim() !== legacyDefault.trim()) sessions[id] = { text }
    if (Object.keys(sessions).length >= MAX_SESSIONS) break
  }
  return { version: STATE_VERSION, settings, sessions }
}

/** 把一次修改应用到草稿上；抛错表示整次修改无效。 */
export function applyPatch(draft, patch, sessionId) {
  if (!patch || typeof patch !== 'object') throw invalid('expected fields')
  const settings = draft.settings
  if ('defaultOn' in patch) {
    if (typeof patch.defaultOn !== 'boolean') throw invalid('invalid defaultOn')
    settings.defaultOn = patch.defaultOn
  }
  if ('defaultText' in patch) {
    if (typeof patch.defaultText !== 'string') throw invalid('invalid defaultText')
    if (patch.defaultText.length > MAX_TEXT) throw httpError('directive too long', 413)
    settings.defaultText = patch.defaultText
  }
  const touchesSession = 'enabled' in patch || 'text' in patch
  if (!touchesSession) return
  if (typeof sessionId !== 'string' || sessionId === '' || sessionId.length > 256) throw invalid('missing sessionId')
  const current = draft.sessions[sessionId] ? { ...draft.sessions[sessionId] } : {}
  if ('enabled' in patch) {
    const value = patch.enabled
    if (value !== null && typeof value !== 'boolean') throw invalid('invalid enabled')
    // null 才是「清除覆盖」；用户手动切换过就记住显式值，哪怕它碰巧等于当前默认。
    if (value === null) delete current.enabled
    else current.enabled = value
  }
  if ('text' in patch) {
    const value = patch.text
    if (value !== null && typeof value !== 'string') throw invalid('invalid text')
    // null 才是「清除覆盖」；空字符串也是有效的本会话覆盖（表示这个会话不加文字）。
    if (value === null) delete current.text
    else if (value.length > MAX_TEXT) throw httpError('directive too long', 413)
    else current.text = value
  }
  delete draft.sessions[sessionId]
  if (Object.keys(current).length) {
    draft.sessions[sessionId] = current
    // 控制覆盖数量：超限时丢弃最早写入/最久未改的覆盖（只影响偏好，不影响聊天）。
    const ids = Object.keys(draft.sessions)
    for (let i = 0; i < ids.length - MAX_SESSIONS; i += 1) delete draft.sessions[ids[i]]
  }
}

function invalid(message) {
  return Object.assign(new Error(message), { status: 400 })
}
function httpError(message, status) {
  return Object.assign(new Error(message), { status })
}

export function effective(draft, sessionId) {
  const base = draft.settings
  const override = (sessionId && draft.sessions[sessionId]) || {}
  return {
    enabled: override.enabled === undefined ? base.defaultOn : override.enabled,
    text: override.text === undefined ? base.defaultText : override.text,
  }
}

export class DirectiveStore {
  /**
   * @param {string} file 状态文件路径
   * @param {{read?: () => unknown, write?: (state: object) => void}} io 可注入的落盘实现
   */
  constructor(file, io = {}) {
    this.file = file
    this._write = io.write || (() => {})
    this.state = migrate(typeof io.read === 'function' ? io.read() : undefined)
  }

  settings() {
    return { ...this.state.settings }
  }

  override(sessionId) {
    return sessionId && this.state.sessions[sessionId] ? { ...this.state.sessions[sessionId] } : {}
  }

  /** 给 UI 的完整视图：有效值 + 覆盖明细。 */
  view(sessionId) {
    const override = this.override(sessionId)
    return {
      ...effective(this.state, sessionId),
      customized: Object.keys(override).length > 0,
      override,
    }
  }

  /** 一次原子更新：先构建新状态并写盘成功，才替换内存状态。 */
  update(patch, sessionId) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw invalid('expected fields')
    const allowed = new Set(['defaultOn', 'defaultText', 'enabled', 'text'])
    for (const key of Object.keys(patch)) if (!allowed.has(key)) throw invalid(`unexpected field: ${key}`)
    const next = JSON.parse(JSON.stringify(this.state))
    applyPatch(next, patch, sessionId)
    next.version = STATE_VERSION
    this._write(next)
    this.state = next
    return this.view(sessionId)
  }

  /**
   * 在真正装配模型提示词时求值；只读。
   * 开启后内容为空（默认内容留空或本会话清空）时发送内置兜底，不写回状态。
   */
  prompt(sessionId, locale = 'zh') {
    if (typeof sessionId !== 'string' || sessionId === '') return ''
    const { enabled, text } = effective(this.state, sessionId)
    if (!enabled) return ''
    const trimmed = text.trim() || fallbackText(locale)
    return `<附加指令>\n${trimmed}\n</附加指令>`
  }
}

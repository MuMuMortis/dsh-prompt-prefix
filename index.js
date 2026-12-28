/** 附加指令 · Host：状态持久化、受认证的 UI 路由、按会话的提示词 section。 */
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DirectiveStore } from './store.js'

const ROUTE = '/api/dsh-prompt-prefix/state'
const SECTION_NAME = 'prompt-prefix'
/** 排在 deployment persona（0）之后、plan policy（500）之前。 */
const SECTION_ORDER = 400
const MAX_BODY_BYTES = 32 * 1024
const LOCALE_PATTERN = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/

export const inject = ['connection', 'systemPrompt']

export function apply(ctx) {
  const dir = path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'prompt-prefix')
  const file = path.join(dir, 'state.json')
  const store = new DirectiveStore(file, {
    read() {
      try {
        return JSON.parse(readFileSync(file, 'utf8'))
      } catch (error) {
        if (error?.code === 'ENOENT') return undefined
        if (error instanceof SyntaxError) {
          // 不覆盖损坏的文件：移到旁边留作恢复，再从干净状态继续。
          try { renameSync(file, `${file}.invalid-${Date.now()}`) } catch (_) { /* 无法移动时也继续，避免宿主启动被拖垮 */ }
          return undefined
        }
        throw error
      }
    },
    write: state => writeStateFile(file, state),
  })
  // 客户端每次读取/保存都会带上当前界面语言；只在内存记录，不写入偏好文件。
  let promptLocale = 'zh'

  // 认证与主机/来源校验由 DSH Connection 的 /api 路由完成，只允许当前已登录的所有者访问。
  ctx.effect(() => ctx.connection.fetch.register({
    path: ROUTE,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: async request => {
      const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' }
      const send = (status, body) => new Response(JSON.stringify(body), { status, headers })
      try {
        const url = new URL(request.url, 'http://dsh.invalid')
        const requestedLocale = url.searchParams.get('locale')
        if (requestedLocale && requestedLocale.length <= 35 && LOCALE_PATTERN.test(requestedLocale)) promptLocale = requestedLocale
        if (request.method === 'GET') {
          return send(200, { settings: store.settings(), session: store.view(url.searchParams.get('sessionId') || undefined) })
        }
        if (request.method !== 'POST') return send(405, { error: 'method not allowed' })
        if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
          return send(415, { error: 'content-type must be application/json' })
        }
        const declared = Number(request.headers.get('content-length'))
        if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return send(413, { error: 'request too large' })
        const raw = await request.text()
        if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return send(413, { error: 'request too large' })
        let body
        try { body = JSON.parse(raw) } catch (_) { return send(400, { error: 'invalid JSON' }) }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return send(400, { error: 'expected fields' })
        const sessionId = typeof body.sessionId === 'string' ? body.sessionId : (url.searchParams.get('sessionId') || undefined)
        const patch = { ...body }
        delete patch.sessionId
        store.update(patch, sessionId)
        return send(200, { settings: store.settings(), session: store.view(sessionId) })
      } catch (error) {
        const status = Number.isInteger(error?.status) ? error.status : 500
        const message = status === 500 ? 'could not save state' : String(error?.message || 'invalid request')
        return send(status, { error: message })
      }
    },
  }), 'prompt-prefix: authenticated state route')

  /** agent → 它的 section fiber；插件卸载时一并收回。 */
  const attached = new Map()
  const isUserSession = agent => {
    const origin = agent?.session?.header?.origin
    // 内部子代理和 side 会话是宿主内部派生，不继承用户的附加指令。
    return origin !== 'subagent' && origin !== 'side'
  }
  const attach = agent => {
    if (!agent || attached.has(agent) || typeof agent?.ctx?.inject !== 'function' || !isUserSession(agent)) return
    // 每次装配时动态求值，所以修改立即对后续模型请求生效；空文本返回空串，section 不产生内容。
    const fiber = agent.ctx.inject(['systemPrompt'], scope => {
      scope.systemPrompt.section({
        name: SECTION_NAME,
        order: SECTION_ORDER,
        interpolate: false,
        text: () => store.prompt(agent.id, promptLocale),
      })
    })
    attached.set(agent, fiber)
  }
  const detach = agent => {
    const fiber = attached.get(agent)
    if (fiber === undefined) return
    attached.delete(agent)
    try { Promise.resolve(fiber.dispose?.()).catch(() => {}) } catch (_) { /* 已销毁 */ }
  }
  ctx.effect(() => () => { for (const agent of [...attached.keys()]) detach(agent) }, 'prompt-prefix: release sections')
  ctx.on('agent/created', payload => { attach(payload?.agent) })
  ctx.on('agent/disposed', payload => { detach(payload?.agent) })
  // 插件热重载时已有 agent 不会再发 agent/created，补挂一次。
  const registry = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
  if (registry && typeof registry.list === 'function') for (const agent of registry.list()) attach(agent)
}

function writeStateFile(file, state) {
  mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  try {
    writeFileSync(temp, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 })
    try {
      renameSync(temp, file)
    } catch (first) {
      // Windows 目标文件偶尔被短暂占用：备份旧文件后替换，失败就恢复旧文件。
      const backup = `${file}.bak-before-replace`
      let moved = false
      try { renameSync(file, backup); moved = true } catch (_) { /* 首次写入没有旧文件 */ }
      try { renameSync(temp, file) } catch (second) {
        if (moved) { try { renameSync(backup, file) } catch (_) { /* 旧文件仍在备份路径 */ } }
        throw first
      }
      if (moved) { try { unlinkSync(backup) } catch (_) { /* 新文件已成功就位 */ } }
    }
  } finally {
    try { unlinkSync(temp) } catch (_) { /* 已改名或不存在 */ }
  }
}

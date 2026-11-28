/**
 * dsh-session-prefix-supplement — 宿主侧
 *
 * 功能：会话级固定前缀补充（旧版「长期偏好」的替代物）
 *   · 选一本世界书当「偏好库」，书里的条目就是可勾选的补充项（正文仍以世界书为正本）
 *   · 勾选结果按会话绑定：优先存进 DSHT 本局数据（tavern.readGameData / saveGameData，
 *     随回退/分叉一起走）；不是游玩对话时退回本插件 pluginData 的 sessions 表
 *   · 未单独设置过的会话跟随「全局默认」（defaults.on / worldbook / selected）
 *   · 生效内容通过 DSHT 官方插件接口 tavern.promptSection() 固定注入系统提示前缀，
 *     每轮重算；单段上限 8000 字，本插件按 7800 字切成 6 段承载
 *
 * 只读世界书文件（<dataRoot>/resources/worldbooks/*.json），不写、不改造世界书；
 * 条目增删改仍走 DSHT 的「世界书编辑器」。
 *
 * 用到的都是 DSHT 3.5.0 公共插件 API：
 *   ctx.tavern.promptSection / handle / readGameData / saveGameData /
 *   readPluginData / savePluginData
 */

import { readFile, stat, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-session-prefix-supplement'
export const inject = ['tavern']

const PLUGIN = name
/** DSHT 单段提示词段落上限 8000 字；留 200 字余量。 */
const SLOT_LIMIT = 7800
/** 最多几段：7800 × 6 ≈ 4.6 万字。 */
const SLOT_COUNT = 6
/** 单条正文读取上限（防止一本超大书把面板撑爆）。 */
const ENTRY_READ_LIMIT = 200000
/** 面板预览用截断长度。 */
const PREVIEW_LIMIT = 4000
/** 生效内容缓存时长（毫秒）：一轮里 6 段各算一次，靠它只算一遍。 */
const CACHE_MS = 1200

// ─────────────────────────────── 路径 ───────────────────────────────

let cachedRoot = ''

/** 数据根：<DSH_HOME>/profile-data/tavern/data。 */
function dataRoot() {
  if (cachedRoot) return cachedRoot
  const libDir = path.dirname(fileURLToPath(import.meta.url))
  const pluginDir = path.dirname(libDir)
  const candidates = []
  const env = String(process.env.DSH_HOME || '').trim()
  if (env) candidates.push(path.join(env, 'profile-data', 'tavern', 'data'))
  // 安装态：<dataRoot>/plugins/<folder>/lib/index.js → 上溯两级即 dataRoot
  candidates.push(path.resolve(pluginDir, '..', '..'))
  candidates.push(path.join(os.homedir(), '.dsh', 'profile-data', 'tavern', 'data'))
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'resources', 'worldbooks')) || existsSync(path.join(candidate, 'worldbook-files'))) {
      cachedRoot = candidate
      return candidate
    }
  }
  cachedRoot = candidates[1] || candidates[0] || ''
  return cachedRoot
}

function booksDir() {
  return path.join(dataRoot(), 'resources', 'worldbooks')
}

/** 世界书相对路径形如 worldbooks/<文件名>.json，只允许这一层。 */
function normalizeRel(value) {
  const text = String(value || '').trim().replace(/\\/g, '/')
  if (!text) return ''
  if (!text.startsWith('worldbooks/')) throw new Error('世界书路径必须以 worldbooks/ 开头')
  const file = text.slice('worldbooks/'.length)
  if (!file || file.includes('/') || file.includes('..') || file.startsWith('.')) throw new Error('世界书路径不合法：' + text)
  if (!file.toLowerCase().endsWith('.json')) throw new Error('世界书必须是 .json')
  return 'worldbooks/' + file
}

function absoluteOf(rel) {
  const book = normalizeRel(rel)
  const abs = path.join(booksDir(), book.slice('worldbooks/'.length))
  const root = booksDir()
  if (!abs.startsWith(root + path.sep) && abs !== root) throw new Error('世界书路径越界')
  return abs
}

// ─────────────────────────────── 世界书 ───────────────────────────────

const bookCache = new Map()

function stripContent(text) {
  return String(text || '')
    // DSHT/SillyTavern 模板语法：插件段落是纯文本，不该把 <%= %> 原样给模型
    .replace(/<%[\s\S]*?%>/g, '')
    // 空注释宏 {{//}} / {{//说明}}
    .replace(/\{\{\/\/[^}]*\}\}/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim()
}

function normalizeEntries(book) {
  const container = book && book.entries
  const out = []
  const push = (entry, key) => {
    if (!entry || typeof entry !== 'object') return
    const id = String(entry.uid ?? entry.id ?? key ?? '').trim()
    if (!id) return
    const content = typeof entry.content === 'string' ? entry.content : ''
    const title = String(entry.comment || entry.title || entry.name || '').trim() || '条目 ' + id
    out.push({
      id,
      title,
      content: content.slice(0, ENTRY_READ_LIMIT),
      disabled: entry.disable === true || entry.enabled === false,
      constant: entry.constant === true,
      chars: content.length,
    })
  }
  if (Array.isArray(container)) {
    container.forEach((entry, index) => push(entry, entry?.uid ?? entry?.id ?? index))
  } else if (container && typeof container === 'object') {
    for (const [key, entry] of Object.entries(container)) push(entry, key)
  }
  return out
}

async function readBook(rel) {
  const abs = absoluteOf(rel)
  const info = await stat(abs)
  const cached = bookCache.get(abs)
  if (cached && cached.mtimeMs === info.mtimeMs && cached.size === info.size) return cached.data
  const json = JSON.parse(await readFile(abs, 'utf8'))
  const data = {
    path: normalizeRel(rel),
    name: String(json?.name || path.basename(abs, '.json')),
    entries: normalizeEntries(json),
  }
  bookCache.set(abs, { mtimeMs: info.mtimeMs, size: info.size, data })
  if (bookCache.size > 64) bookCache.delete(bookCache.keys().next().value)
  return data
}

async function listBooks() {
  const root = booksDir()
  let names = []
  try {
    names = (await readdir(root, { withFileTypes: true }))
      .filter(item => item.isFile() && item.name.toLowerCase().endsWith('.json') && !item.name.startsWith('.'))
      .map(item => item.name)
      .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
  } catch {
    return []
  }
  const books = []
  for (const fileName of names) {
    const rel = 'worldbooks/' + fileName
    try {
      const book = await readBook(rel)
      books.push({ path: rel, name: book.name, file: fileName, count: book.entries.length })
    } catch {
      books.push({ path: rel, name: fileName.replace(/\.json$/i, ''), file: fileName, count: -1 })
    }
  }
  return books
}

// ─────────────────────────────── 设置 / 会话记录 ───────────────────────────────

function normalizeDefaults(raw) {
  const value = raw && typeof raw === 'object' ? raw : {}
  return {
    // 默认开启：新会话（没有单独设置过）是否自动套用下面的默认世界书与默认勾选
    on: value.on !== false,
    worldbook: typeof value.worldbook === 'string' ? value.worldbook : '',
    selected: Array.isArray(value.selected) ? value.selected.map(String) : [],
  }
}

async function readGlobal(tavern) {
  const raw = await tavern.readPluginData().catch(() => null)
  const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    data,
    defaults: normalizeDefaults(data.defaults),
    sessions: data.sessions && typeof data.sessions === 'object' && !Array.isArray(data.sessions) ? data.sessions : {},
  }
}

async function writeGlobal(tavern, next) {
  await tavern.savePluginData({ data: next })
}

function normalizeRecord(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    worldbook: typeof raw.worldbook === 'string' ? raw.worldbook : '',
    selected: Array.isArray(raw.selected) ? raw.selected.map(String) : [],
    off: raw.off === true,
    updatedAt: Number(raw.updatedAt) || 0,
  }
}

/**
 * 本会话的显式记录。kind='game' 表示存在 DSHT 本局数据（随回退/分叉走），
 * kind='local' 表示落在插件 pluginData.sessions（非游玩对话时的兜底）。
 */
async function readSession(tavern, gameId, global) {
  const globals = global || await readGlobal(tavern)
  let record = null
  let kind = 'none'
  try {
    const data = await tavern.readGameData({ gameId })
    const normalized = normalizeRecord(data)
    if (normalized) { record = normalized; kind = 'game' }
  } catch { /* 不是游玩对话 */ }
  if (!record) {
    const local = normalizeRecord(globals.sessions[gameId])
    if (local) { record = local; kind = 'local' }
  }
  return { record, kind, global: globals }
}

/** 生效选择：本会话显式记录 > 全局默认（defaults.on 时才生效）> 无。 */
function effectiveOf(record, defaults) {
  if (record) {
    if (record.off) return { source: 'off', worldbook: '', selected: [] }
    return { source: 'session', worldbook: record.worldbook, selected: record.selected }
  }
  if (defaults.on && defaults.worldbook && defaults.selected.length) {
    return { source: 'default', worldbook: defaults.worldbook, selected: defaults.selected }
  }
  return { source: 'none', worldbook: '', selected: [] }
}

// ─────────────────────────────── 注入内容 ───────────────────────────────

/** 单条正文最多带这么多字，防止一条把整段撑爆。 */
const ENTRY_BODY_LIMIT = 6200

function formatEntry(entry) {
  let body = stripContent(entry.content)
  if (body.length > ENTRY_BODY_LIMIT) body = body.slice(0, ENTRY_BODY_LIMIT) + '\n（本条过长，已截断）'
  return '<entry>\n' + body + '\n</entry>'
}

/**
 * 按条目打包成若干段，每段自带 <session_prefix_supplement> 包裹，
 * 这样单段被独立注入时也是闭合的 XML。
 */
function chunkText(entries) {
  const wrapperReserve = 80
  const room = SLOT_LIMIT - wrapperReserve
  const blocks = []
  for (const entry of entries) {
    const block = formatEntry(entry)
    if (block.trim()) blocks.push(block)
  }
  const packed = []
  let current = ''
  for (const block of blocks) {
    if (!current) { current = block; continue }
    if (current.length + 2 + block.length > room) {
      packed.push(current)
      current = block
      if (packed.length >= SLOT_COUNT) break
    } else {
      current = current + '\n' + block
    }
  }
  if (current && packed.length < SLOT_COUNT) packed.push(current)
  return packed.map(chunk => '<session_prefix_supplement>\n' + chunk + '\n</session_prefix_supplement>')
}

const chunkCache = new Map()

function invalidate(gameId) {
  if (gameId) chunkCache.delete(gameId)
  else chunkCache.clear()
  bookCache.clear()
}

/**
 * 计算某会话本轮的注入文本（已切段）。缓存 1.2 秒：同一轮 6 段只解析一次。
 */
function chunksFor(tavern, gameId) {
  const key = String(gameId || '')
  if (!key) return Promise.resolve([])
  const hit = chunkCache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise
  const promise = (async () => {
    try {
      const { record, global } = await readSession(tavern, key, null)
      const effective = effectiveOf(record, global.defaults)
      if (!effective.worldbook || !effective.selected.length) return []
      const book = await readBook(effective.worldbook)
      const wanted = new Set(effective.selected)
      const chosen = book.entries.filter(entry => wanted.has(entry.id))
      if (!chosen.length) return []
      return chunkText(chosen)
    } catch (error) {
      console.warn('[会话级固定前缀补充] 组装注入内容失败：' + String(error?.message || error))
      return []
    }
  })()
  chunkCache.set(key, { at: Date.now(), promise })
  if (chunkCache.size > 500) chunkCache.delete(chunkCache.keys().next().value)
  return promise
}

// ─────────────────────────────── 面板接口 ───────────────────────────────

function previewOf(text) {
  const body = stripContent(text)
  return body.length > PREVIEW_LIMIT ? body.slice(0, PREVIEW_LIMIT) + '…' : body
}

function entriesForPanel(book) {
  return book.entries.map(entry => ({
    id: entry.id,
    title: entry.title,
    chars: entry.chars,
    disabled: entry.disabled,
    constant: entry.constant,
    preview: previewOf(entry.content),
  }))
}

async function state(tavern, input) {
  const gameId = String(input?.gameId || '')
  if (!gameId) throw new Error('缺少会话 ID')
  const global = await readGlobal(tavern)
  const { record, kind } = await readSession(tavern, gameId, global)
  const effective = effectiveOf(record, global.defaults)
  const books = await listBooks()

  const focusRel = (record && record.worldbook) || (effective.worldbook) || (global.defaults.worldbook) || ''
  let book = null
  let effectiveEntries = []
  let chars = 0
  const warnings = []

  if (focusRel) {
    try {
      const loaded = await readBook(focusRel)
      book = { path: loaded.path, name: loaded.name, entries: entriesForPanel(loaded) }
      if (effective.worldbook === loaded.path && effective.selected.length) {
        const wanted = new Set(effective.selected)
        effectiveEntries = loaded.entries
          .filter(entry => wanted.has(entry.id))
          .map(entry => ({ id: entry.id, title: entry.title, chars: entry.chars }))
        chars = effectiveEntries.reduce((sum, entry) => sum + entry.chars + entry.title.length + 3, 0)
      }
    } catch (error) {
      warnings.push('世界书读取失败：' + String(error?.message || error))
    }
  }

  const missing = effective.selected.filter(id => book && !book.entries.some(entry => entry.id === id))

  return {
    ok: true,
    plugin: PLUGIN,
    sessionId: gameId,
    kind,
    record: record ? { worldbook: record.worldbook, selected: record.selected, off: record.off, updatedAt: record.updatedAt } : null,
    defaults: global.defaults,
    effective: {
      source: effective.source,
      worldbook: effective.worldbook,
      selected: effective.selected,
      entries: effectiveEntries,
      chars,
      missing,
    },
    books,
    book,
    limits: { slot: SLOT_LIMIT, slots: SLOT_COUNT, total: SLOT_LIMIT * SLOT_COUNT },
    dataRoot: dataRoot(),
    warnings,
    updatedAt: Date.now(),
  }
}

async function bookOnly(tavern, input) {
  const rel = normalizeRel(input?.worldbook)
  if (!rel) throw new Error('缺少世界书')
  const loaded = await readBook(rel)
  return { ok: true, book: { path: loaded.path, name: loaded.name, entries: entriesForPanel(loaded) } }
}

async function saveSession(tavern, input) {
  const gameId = String(input?.gameId || '')
  if (!gameId) throw new Error('缺少会话 ID')
  const off = input?.off === true
  const worldbook = off ? '' : normalizeRel(input?.worldbook)
  const selected = off ? [] : (Array.isArray(input?.selected) ? [...new Set(input.selected.map(String).filter(Boolean))] : [])
  if (!off && worldbook && selected.length) {
    // 校验条目确实在书里（书被改过时不会把不存在的 id 存进去）
    const book = await readBook(worldbook)
    const known = new Set(book.entries.map(entry => entry.id))
    const unknown = selected.filter(id => !known.has(id))
    if (unknown.length === selected.length) throw new Error('勾选的条目都不在这本世界书里，可能书已被改动，请刷新')
  }
  const record = { worldbook, selected, off, updatedAt: Date.now() }
  let stored = 'local'
  try {
    await tavern.saveGameData({ gameId, data: record })
    stored = 'game'
  } catch {
    const global = await readGlobal(tavern)
    const sessions = { ...global.sessions, [gameId]: record }
    await writeGlobal(tavern, { ...global.data, version: 1, sessions, updatedAt: Date.now() })
  }
  invalidate(gameId)
  return { ok: true, stored, state: await state(tavern, { gameId }) }
}

async function clearSession(tavern, input) {
  const gameId = String(input?.gameId || '')
  if (!gameId) throw new Error('缺少会话 ID')
  let cleared = false
  try {
    await tavern.saveGameData({ gameId, data: null })
    cleared = true
  } catch { /* 不是游玩对话 */ }
  const global = await readGlobal(tavern)
  if (Object.hasOwn(global.sessions, gameId)) {
    const sessions = { ...global.sessions }
    delete sessions[gameId]
    await writeGlobal(tavern, { ...global.data, version: 1, sessions, updatedAt: Date.now() })
    cleared = true
  }
  invalidate(gameId)
  return { ok: true, cleared, state: await state(tavern, { gameId }) }
}

async function saveDefaults(tavern, input) {
  const gameId = String(input?.gameId || '')
  const global = await readGlobal(tavern)
  const rawBook = String(input?.worldbook || '').trim()
  const worldbook = rawBook ? normalizeRel(rawBook) : ''
  const selected = Array.isArray(input?.selected) ? [...new Set(input.selected.map(String).filter(Boolean))] : []
  const next = {
    ...global.data,
    version: 1,
    defaults: { on: input?.on !== false, worldbook, selected },
    updatedAt: Date.now(),
  }
  await writeGlobal(tavern, next)
  invalidate()
  return { ok: true, state: gameId ? await state(tavern, { gameId }) : null }
}

// ─────────────────────────────── 注册 ───────────────────────────────

export function apply(ctx) {
  ctx.effect(() => {
    const tavern = ctx.tavern || ctx.get('tavern')
    if (!tavern || typeof tavern.promptSection !== 'function') {
      console.warn('[会话级固定前缀补充] 未取得 tavern 服务，插件未生效')
      return
    }
    const disposers = []

    for (let slot = 1; slot <= SLOT_COUNT; slot += 1) {
      disposers.push(tavern.promptSection({
        name: 'prefix-supplement-' + slot,
        text: async context => {
          const gameId = String(context?.gameId || '')
          if (!gameId) return ''
          const chunks = await chunksFor(tavern, gameId)
          return chunks[slot - 1] || ''
        },
      }))
    }

    disposers.push(tavern.handle(PLUGIN + '.state', input => state(tavern, input)))
    disposers.push(tavern.handle(PLUGIN + '.book', input => bookOnly(tavern, input)))
    disposers.push(tavern.handle(PLUGIN + '.save', input => saveSession(tavern, input)))
    disposers.push(tavern.handle(PLUGIN + '.clear', input => clearSession(tavern, input)))
    disposers.push(tavern.handle(PLUGIN + '.defaults', input => saveDefaults(tavern, input)))

    return () => {
      for (const dispose of disposers) {
        try { if (typeof dispose === 'function') dispose() } catch { /* 已卸载 */ }
      }
    }
  }, 'session-prefix-supplement.register')
}

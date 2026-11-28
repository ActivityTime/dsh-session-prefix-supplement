/**
 * 自测：不启动 DSHT，用假 ctx / 假 tavern 走一遍真实逻辑。
 * 运行：node scripts/selftest.mjs
 * 需要能读到 DSH_HOME 下的世界书（未设置时按默认路径探测）。
 */

import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const entry = path.join(here, '..', 'lib', 'index.js')

let pass = 0
const failures = []
function check(label, condition, detail = '') {
  if (condition) { pass += 1; return }
  failures.push(label + (detail ? ' — ' + detail : ''))
}

const sections = new Map()
const handlers = new Map()
const gameData = new Map()
let pluginData = null

const tavern = {
  promptSection({ name, text }) { sections.set(name, text); return () => sections.delete(name) },
  handle(name, handler) { handlers.set(name, handler); return () => handlers.delete(name) },
  async readPluginData() { return pluginData },
  async savePluginData({ data }) { pluginData = data },
  async readGameData({ gameId }) { return gameData.get(gameId) ?? null },
  async saveGameData({ gameId, data }) {
    if (data === null) gameData.delete(gameId)
    else gameData.set(gameId, data)
  },
}

const ctx = {
  effect(fn) { const disposer = fn(); return disposer },
  get(name) { return name === 'tavern' ? tavern : undefined },
  tavern,
}

const mod = await import(pathToFileURL(entry).href)
check('导出 name', mod.name === 'dsh-session-prefix-supplement', String(mod.name))
check('声明 inject', Array.isArray(mod.inject) && mod.inject.includes('tavern'))
mod.apply(ctx)

check('注册 6 段提示词', sections.size === 6, '实际 ' + sections.size)
for (let slot = 1; slot <= 6; slot += 1) check('存在段落 prefix-supplement-' + slot, sections.has('prefix-supplement-' + slot))
check('注册 5 个处理函数', handlers.size === 5, '实际 ' + handlers.size)
for (const name of ['state', 'book', 'save', 'clear', 'defaults']) {
  check('存在处理函数 ' + name, handlers.has('dsh-session-prefix-supplement.' + name))
}

const state = handlers.get('dsh-session-prefix-supplement.state')
const save = handlers.get('dsh-session-prefix-supplement.save')
const clear = handlers.get('dsh-session-prefix-supplement.clear')
const defaults = handlers.get('dsh-session-prefix-supplement.defaults')
const bookOnly = handlers.get('dsh-session-prefix-supplement.book')

const empty = await state({ gameId: 'test-session' })
check('初始状态返回 ok', empty.ok === true)
check('读到世界书列表', Array.isArray(empty.books) && empty.books.length > 0, 'books=' + (empty.books || []).length)
check('初始来源 none', empty.effective.source === 'none', empty.effective.source)
check('初始无注入段文本', (await sections.get('prefix-supplement-1')({ gameId: 'test-session' })) === '')

if (!empty.books || !empty.books.length) {
  console.log('没有可读世界书，跳过后续用例。')
  report()
}

const target = empty.books.find(book => book.count > 0) || empty.books[0]
const loaded = await bookOnly({ worldbook: target.path })
check('读取世界书条目', Array.isArray(loaded.book.entries) && loaded.book.entries.length > 0)
const pick = loaded.book.entries[0]

// 会话级保存
const saved = await save({ gameId: 'test-session', worldbook: target.path, selected: [pick.id] })
check('保存返回 stored=game', saved.stored === 'game', String(saved.stored))
check('保存后来源 session', saved.state.effective.source === 'session', saved.state.effective.source)
check('保存后生效 1 条', saved.state.effective.selected.length === 1)
check('保存后 kind=game', saved.state.kind === 'game', saved.state.kind)
const text1 = await sections.get('prefix-supplement-1')({ gameId: 'test-session' })
check('注入文本是 XML 包裹', text1.startsWith('<session_prefix_supplement>\n') && text1.trim().endsWith('</session_prefix_supplement>'), text1.slice(0, 120))
check('注入文本带 entry 标签', text1.includes('<entry>') && text1.includes('</entry>'))
check('entry 不带任何属性', !/<entry\s+[^>]/.test(text1))
check('外层不带 part 属性', !/<session_prefix_supplement\s/.test(text1))
check('不再出现中文抬头', !text1.includes('【会话级固定前缀补充】') && !text1.includes('来源：世界书'))
check('注入文本含正文片段', pick.preview ? text1.includes(pick.preview.slice(0, 10)) : true)
check('其余段为空', (await sections.get('prefix-supplement-2')({ gameId: 'test-session' })) === '')

// 换一个不存在的条目 → 保存应报错
let rejected = false
try { await save({ gameId: 'test-session', worldbook: target.path, selected: ['不存在的uid'] }) } catch { rejected = true }
check('拒绝不存在的条目', rejected)

// 本局关闭
const off = await save({ gameId: 'test-session', off: true })
check('关闭后来源 off', off.state.effective.source === 'off', off.state.effective.source)
check('关闭后无注入', (await sections.get('prefix-supplement-1')({ gameId: 'test-session' })) === '')

// 跟随默认
const cleared = await clear({ gameId: 'test-session' })
check('清除后无本局记录', cleared.state.record === null)
check('清除后来源 none', cleared.state.effective.source === 'none', cleared.state.effective.source)

// 全局默认
const toDefaults = await defaults({ gameId: 'test-session', on: true, worldbook: target.path, selected: [pick.id] })
check('默认写入', pluginData && pluginData.defaults && pluginData.defaults.selected.length === 1)
check('默认生效', toDefaults.state.effective.source === 'default', toDefaults.state.effective.source)
check('默认注入内容', (await sections.get('prefix-supplement-1')({ gameId: 'other-session' })).includes(pick.preview.slice(0, 10)))

// 默认关闭
await defaults({ gameId: 'test-session', on: false, worldbook: target.path, selected: [pick.id] })
const afterOff = await state({ gameId: 'another-session' })
check('默认关闭后不生效', afterOff.effective.source === 'none', afterOff.effective.source)
check('默认关闭后无注入', (await sections.get('prefix-supplement-1')({ gameId: 'another-session' })) === '')

// 多条目切段
const many = loaded.book.entries.slice(0, 20)
await defaults({ gameId: 'chunk-session', on: true, worldbook: target.path, selected: many.map(item => item.id) })
const chunks = []
for (let slot = 1; slot <= 6; slot += 1) {
  const text = await sections.get('prefix-supplement-' + slot)({ gameId: 'chunk-session' })
  if (text) chunks.push(text)
}
check('多条目至少一段', chunks.length >= 1, '段数=' + chunks.length)
check('每段不超过 8000 字', chunks.every(text => text.length <= 8000), chunks.map(t => t.length).join(','))
check('每段都是闭合 XML', chunks.every(text => text.startsWith('<session_prefix_supplement>') && text.trim().endsWith('</session_prefix_supplement>')))

// 路径校验
let badPath = 0
for (const bad of ['', 'other/x.json', 'worldbooks/../secret.json', 'worldbooks/a.txt', 'worldbooks/sub/b.json']) {
  try { await bookOnly({ worldbook: bad }) } catch { badPath += 1 }
}
check('非法路径全部拒绝', badPath === 5, '拒绝 ' + badPath + '/5')

report()

function report() {
  if (failures.length === 0) console.log('自测全部通过：' + pass + ' 项断言')
  else {
    console.log('自测失败 ' + failures.length + ' 项（通过 ' + pass + ' 项）：')
    for (const item of failures) console.log('  ✗ ' + item)
    process.exitCode = 1
  }
}

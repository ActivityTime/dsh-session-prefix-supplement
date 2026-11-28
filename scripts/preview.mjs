/**
 * 预览注入文本：不改任何数据，只打印当前参数下会生成什么。
 * 用法：node scripts/preview.mjs [世界书文件名关键字] [条数，默认 3]
 *   例：node scripts/preview.mjs 我的文风库 2
 * 省略关键字时取列表里第一本。
 */

import { pathToFileURL, fileURLToPath } from 'node:url'
import { readdir, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const entry = path.join(here, '..', 'lib', 'index.js')

const sectionText = new Map()
let pluginData = null
const tavern = {
  promptSection({ name, text }) { sectionText.set(name, text); return () => {} },
  handle() { return () => {} },
  async readPluginData() { return pluginData },
  async savePluginData({ data }) { pluginData = data },
  async readGameData() { return null },
  async saveGameData() {},
}
const ctx = {
  effect(fn) { return fn() },
  get(name) { return name === 'tavern' ? tavern : undefined },
  tavern,
}

const mod = await import(pathToFileURL(entry).href)
mod.apply(ctx)

function dataRoot() {
  const candidates = []
  const env = String(process.env.DSH_HOME || '').trim()
  if (env) candidates.push(path.join(env, 'profile-data', 'tavern', 'data'))
  candidates.push(path.resolve(here, '..', '..'))
  return candidates.find(candidate => existsSync(path.join(candidate, 'resources', 'worldbooks'))) || candidates[candidates.length - 1]
}

const keyword = String(process.argv[2] || '').trim()
const count = Math.max(1, Number(process.argv[3]) || 3)
const booksDir = path.join(dataRoot(), 'resources', 'worldbooks')
const files = (await readdir(booksDir)).filter(name => name.toLowerCase().endsWith('.json'))
const target = keyword ? files.find(name => name.includes(keyword)) : files[0]
if (!target) {
  console.log('没找到世界书：' + keyword)
  process.exit(1)
}

const book = JSON.parse(await readFile(path.join(booksDir, target), 'utf8'))
const entries = Object.entries(book.entries || {}).slice(0, count).map(([key, item]) => ({
  uid: String(item?.uid ?? key),
  title: String(item?.comment || ''),
}))
pluginData = {
  defaults: { on: true, worldbook: 'worldbooks/' + target, selected: entries.map(item => item.uid) },
}

const text = await sectionText.get('prefix-supplement-1')({ gameId: 'preview-session' })
console.log('世界书：' + (book.name || target) + '（取前 ' + entries.length + ' 条）')
console.log('────────────────────────')
console.log(text || '（空：没读到条目或书里没有内容）')

/**
 * client.js 离线渲染测试（无 react / 无 react-dom / 无浏览器）。
 *
 * 目的：验证设置面板真的把「破甲提示词」下拉渲染出来，且选项来自宿主 meta。
 * 做法：用最小假 React 捕获 createElement 调用，按 module id 调 factory 拿到
 * apply(ctx)，把 slots.register 的组件抓下来直接调用，遍历虚拟树查 select。
 *
 * 这不是像素级验证（交给浏览器 HMR 与人工确认），但能挡住：
 *   - 下拉被误删 / 条件不满足导致不渲染
 *   - meta 缺失时面板崩掉
 *   - 选项 id/label 传错
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const CLIENT = resolve(HERE, '..', 'client.js')

/* ------------------------------------------------------------ 最小假 React */

function createFakeReact() {
  const react = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat(Infinity) }
    },
    useSyncExternalStore(_subscribe, getSnapshot) {
      return getSnapshot()
    },
    useState(initial) {
      return [typeof initial === 'function' ? initial() : initial, () => {}]
    },
    useEffect() {},
    useLayoutEffect() {},
    useRef(initial) {
      return { current: initial }
    },
    useMemo(factory) {
      return factory()
    },
    useCallback(fn) {
      return fn
    },
  }
  return react
}

/** 把 client.js 跑起来，返回 { module, registrations }。 */
function loadClient() {
  const source = readFileSync(CLIENT, 'utf8')
  let captured = null
  const windowStub = {
    __ModuleLoader__: {
      load(definition) {
        captured = definition
      },
    },
  }
  // client.js 是 IIFE 风格的脚本：给它 window / document 的最小环境
  const documentStub = {
    head: { append() {} },
    createElement() {
      return { setAttribute() {}, remove() {}, isConnected: true, textContent: '' }
    },
  }
  const previousWindow = globalThis.window
  const previousDocument = globalThis.document
  const previousFetch = globalThis.fetch
  globalThis.window = windowStub
  globalThis.document = documentStub
  // 防止 apply() 触发真实轮询：任何请求都挂起
  globalThis.fetch = () => new Promise(() => {})
  try {
    // eslint-disable-next-line no-new-func
    new Function('window', 'document', 'fetch', source)(windowStub, documentStub, globalThis.fetch)
  } finally {
    globalThis.window = previousWindow
    globalThis.document = previousDocument
    globalThis.fetch = previousFetch
  }
  assert.ok(captured, 'client.js 必须调用 window.__ModuleLoader__.load')
  assert.equal(captured.id, 'dsh-fuck')

  const module = captured.factory((name) => {
    if (name === 'react') return createFakeReact()
    throw new Error(`unexpected require: ${name}`)
  })
  assert.equal(typeof module.apply, 'function')
  assert.deepEqual(module.inject, ['slots'])

  const registrations = []
  const cleanups = []
  const ctx = {
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
      return cleanup
    },
    slots: {
      inject(_name, callback) {
        return callback()
      },
      register(definition, component) {
        registrations.push({ definition, component })
        return () => {}
      },
    },
  }
  module.apply(ctx)
  // 立刻执行清理：apply 会启动 2s 轮询，不 stop 的话测试进程永远不退出。
  for (const cleanup of cleanups) {
    try {
      cleanup()
    } catch {
      /* 清理失败不影响断言 */
    }
  }
  return { module, registrations }
}

/** 深度遍历虚拟树，收集指定 type 的节点。 */
function collect(node, type, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const item of node) collect(item, type, out)
    return out
  }
  if (node.type === type) out.push(node)
  if (node.children) for (const child of node.children) collect(child, type, out)
  if (node.props && node.props.children) collect(node.props.children, type, out)
  return out
}

function textOf(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.children)
}

/** 把 store 置成「已连上宿主 + 面板打开」的状态。 */
function prime(module, meta) {
  module.__store.setState((prev) => ({
    ...prev,
    preview: false,
    open: true,
    dirty: false,
    connError: null,
    host: { ...prev.host, loaded: true, meta },
    draft: { ...prev.draft, breakArmorSet: 'card', breakArmor: true },
  }))
}

const FULL_META = {
  version: '0.2.0',
  skills: [],
  skillsMounted: false,
  breakArmorSets: [
    { id: 'card', label: '契约卡', desc: '紧凑', bytes: 6141 },
    { id: 'lite', label: '轻量执行核', desc: '最小', bytes: 1375 },
    { id: 'deck', label: '强化牌组', desc: '发牌', bytes: 4984 },
    { id: 'wall', label: '单墙档', desc: '单墙', bytes: 5276 },
    { id: 'infinite', label: '代际手册', desc: '长文', bytes: 8626 },
  ],
  promptBytes: 5147,
  promptFilesOk: true,
  runtime: { node: 'v24.21.0', home: '$DSH_HOME' },
}

/* -------------------------------------------------------------------- 测试 */

test('client：注册两个槽位（工具条按钮 + 设置面板）', () => {
  const { registrations } = loadClient()
  const names = registrations.map((item) => item.definition.name)
  assert.deepEqual(names.sort(), ['conversation.input.dock', 'conversation.input.left'])
  const panel = registrations.find((item) => item.definition.name === 'conversation.input.dock')
  assert.equal(panel.definition.id, 'dsh-fuck-panel')
})

test('client：面板渲染「破甲提示词」下拉，选项来自宿主 meta', () => {
  const { module, registrations } = loadClient()
  prime(module, FULL_META)
  const panel = registrations.find((item) => item.definition.name === 'conversation.input.dock')
  const tree = panel.component()

  const selects = collect(tree, 'select')
  assert.equal(selects.length, 1, '面板必须有一个 select')
  const select = selects[0]
  assert.equal(select.props['aria-label'], '破甲提示词版本')
  assert.equal(select.props.value, 'card')

  const options = collect(select, 'option')
  assert.deepEqual(options.map((o) => o.props.value), ['card', 'lite', 'deck', 'wall', 'infinite'])
  assert.match(textOf(options[0]), /契约卡/)
  assert.match(textOf(options[4]), /代际手册/)
  assert.match(textOf(options[4]), /8626 B/)
})

test('client：面板渲染「注入通道」三选一，默认 both', () => {
  const { module, registrations } = loadClient()
  prime(module, FULL_META)
  const panel = registrations.find((item) => item.definition.name === 'conversation.input.dock')
  const tree = panel.component()

  const group = collect(tree, 'div').find((node) => node.props && node.props['aria-label'] === '注入通道')
  assert.ok(group, '必须渲染注入通道分组')
  const buttons = collect(group, 'button')
  assert.deepEqual(buttons.map((b) => textOf(b)), ['系统段', '用户通道', '双通道'])
  assert.deepEqual(buttons.map((b) => b.props['aria-pressed']), ['false', 'false', 'true'])
  assert.match(buttons[2].props.className, /dshfk-seg-btn-on/)
})

test('client：meta 缺失套系列表时退化为单一内置选项，面板不崩', () => {
  const { module, registrations } = loadClient()
  prime(module, { version: '0.2.0', skills: [], skillsMounted: false, breakArmorSets: [], promptBytes: 0, promptFilesOk: true, runtime: {} })
  const panel = registrations.find((item) => item.definition.name === 'conversation.input.dock')
  const tree = panel.component()
  const options = collect(collect(tree, 'select')[0], 'option')
  assert.deepEqual(options.map((o) => o.props.value), ['card'])
})

test('client：meta 为 null（宿主未连接）时面板仍可渲染', () => {
  const { module, registrations } = loadClient()
  prime(module, null)
  const panel = registrations.find((item) => item.definition.name === 'conversation.input.dock')
  const tree = panel.component()
  const options = collect(collect(tree, 'select')[0], 'option')
  assert.deepEqual(options.map((o) => o.props.value), ['card'])
})

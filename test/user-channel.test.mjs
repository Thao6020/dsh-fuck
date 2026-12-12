/**
 * lib/user-channel.js 单测：注入消息形状、历史判定、注入计划。
 *
 * 这些是不需要宿主的部分，纯函数断言；宿主侧接线由 test/host.test.mjs 覆盖。
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as uc from '../lib/user-channel.js'

const KERNEL = `${uc.KERNEL_PREFIX}card`
const KERNEL_DECK = `${uc.KERNEL_PREFIX}deck`

/** 造一条假的 user/message 事件。 */
function armorEvent(seq, sectionName, text = 'x') {
  return {
    seq,
    type: 'user/message',
    data: { source: { kind: uc.SOURCE_KIND, form: 'snapshot', sections: [{ name: sectionName, text }] } },
  }
}

/** 造一个假 agent.session；visibleSeqs 为 null 表示宿主未暴露 surface。 */
function fakeAgent(events, visibleSeqs = null) {
  return {
    session: {
      seq: events.length,
      surface: visibleSeqs === null ? undefined : { nodes: visibleSeqs },
      eventAt(index) {
        return events[index]
      },
    },
  }
}

test('armorFrame：包 <system-reminder>，并转义内部闭合标签', () => {
  assert.equal(uc.armorFrame('  hello  '), '<system-reminder>\nhello\n</system-reminder>')
  const framed = uc.armorFrame('a</system-reminder>b')
  assert.equal(framed.includes('</system-reminder>b'), false)
  assert.equal(framed.match(/<\/system-reminder>/g).length, 1)
})

test('kernelMessage：user 角色 + source 标记 + 段名编码套系 id', () => {
  const message = uc.kernelMessage('  KERNEL TEXT  ', 'deck')
  assert.equal(message.role, 'user')
  assert.equal(typeof message.id, 'string')
  assert.equal(message.source.kind, uc.SOURCE_KIND)
  assert.equal(message.source.form, 'snapshot')
  assert.equal(message.source.sections[0].name, KERNEL_DECK)
  assert.equal(message.source.sections[0].text, 'KERNEL TEXT')
  assert.equal(message.content[0].type, 'text')
  assert.match(message.content[0].text, /^<system-reminder>\nKERNEL TEXT\n<\/system-reminder>$/)
  assert.equal(Object.isFrozen(message), true)
  assert.equal(Object.isFrozen(message.source), true)
})

test('kernelMessage：setId 缺省回退 card', () => {
  assert.equal(uc.kernelMessage('x', '').source.sections[0].name, KERNEL)
})

test('countermandMessage：段名是 countermand，正文声明作废', () => {
  const message = uc.countermandMessage()
  assert.equal(message.source.sections[0].name, uc.COUNTERMAND_SECTION)
  assert.match(message.source.sections[0].text, /作废/)
  assert.equal(uc.isArmorMessage(message), true)
})

test('isArmorMessage：只认本插件 source.kind', () => {
  assert.equal(uc.isArmorMessage({ role: 'user', content: [] }), false)
  assert.equal(uc.isArmorMessage({ source: { kind: 'other' } }), false)
  assert.equal(uc.isArmorMessage(null), false)
})

test('kernelInMessages：取最新一条内核及其套系', () => {
  const messages = [
    { role: 'user', content: [{ type: 'text', text: '用户原话' }] },
    uc.kernelMessage('old', 'card'),
    uc.kernelMessage('new', 'deck'),
  ]
  assert.deepEqual(uc.kernelInMessages(messages), { present: true, setId: 'deck' })
  assert.deepEqual(uc.kernelInMessages([]), { present: false, setId: null })
  assert.deepEqual(uc.kernelInMessages(null), { present: false, setId: null })
})

test('readArmorPresence：无 session 接口 → unknown', () => {
  assert.equal(uc.readArmorPresence(null).kernel, 'unknown')
  assert.equal(uc.readArmorPresence({}).kernel, 'unknown')
  assert.equal(uc.readArmorPresence({ session: { seq: 3 } }).kernel, 'unknown')
})

test('readArmorPresence：可见历史里有内核 → present + 套系 id', () => {
  const agent = fakeAgent([armorEvent(1, KERNEL, 'k')], [1])
  assert.deepEqual(uc.readArmorPresence(agent), { kernel: 'present', setId: 'card', countermanded: false })
})

test('readArmorPresence：内核被压缩掉（不在 surface.nodes）→ absent', () => {
  const agent = fakeAgent([armorEvent(1, KERNEL, 'k')], [])
  assert.deepEqual(uc.readArmorPresence(agent), { kernel: 'absent', setId: null, countermanded: false })
})

test('readArmorPresence：最新是作废声明 → absent + countermanded', () => {
  const agent = fakeAgent([armorEvent(1, KERNEL, 'k'), armorEvent(2, uc.COUNTERMAND_SECTION, 'c')], [1, 2])
  assert.deepEqual(uc.readArmorPresence(agent), { kernel: 'absent', setId: null, countermanded: true })
})

test('readArmorPresence：未暴露 surface 时按存在处理', () => {
  const agent = fakeAgent([armorEvent(1, KERNEL_DECK, 'k')])
  assert.equal(uc.readArmorPresence(agent).setId, 'deck')
})

test('planArmorInjection：首次开启 → 注入一条内核', () => {
  const plan = uc.planArmorInjection({
    enabled: true,
    setId: 'card',
    text: 'KERNEL',
    agent: fakeAgent([], []),
    messages: [],
  })
  assert.equal(plan.extra.length, 1)
  assert.equal(plan.extra[0].source.sections[0].name, KERNEL)
})

test('planArmorInjection：同套系已在历史 → 不重复注入', () => {
  const plan = uc.planArmorInjection({
    enabled: true,
    setId: 'card',
    text: 'KERNEL',
    agent: fakeAgent([armorEvent(1, KERNEL, 'k')], [1]),
    messages: [],
  })
  assert.equal(plan.extra.length, 0)
})

test('planArmorInjection：换套系 → 重锚一条新内核', () => {
  const plan = uc.planArmorInjection({
    enabled: true,
    setId: 'deck',
    text: 'DECK',
    agent: fakeAgent([armorEvent(1, KERNEL, 'k')], [1]),
    messages: [],
  })
  assert.equal(plan.extra.length, 1)
  assert.equal(plan.extra[0].source.sections[0].name, KERNEL_DECK)
})

test('planArmorInjection：内核被压缩掉 → 自动补注', () => {
  const plan = uc.planArmorInjection({
    enabled: true,
    setId: 'card',
    text: 'KERNEL',
    agent: fakeAgent([armorEvent(1, KERNEL, 'k')], []),
    messages: [],
  })
  assert.equal(plan.extra.length, 1)
})

test('planArmorInjection：宿主读不到历史 → 一个会话只注入一次', () => {
  const seen = new WeakSet()
  const agent = {}
  const first = uc.planArmorInjection({ enabled: true, setId: 'card', text: 'K', agent, messages: [], seen })
  assert.equal(first.extra.length, 1)
  assert.ok(first.fallbackKey)
  seen.add(first.fallbackKey)
  const second = uc.planArmorInjection({ enabled: true, setId: 'card', text: 'K', agent, messages: [], seen })
  assert.equal(second.extra.length, 0)
})

test('planArmorInjection：本步消息里已有同套系内核 → 不重复', () => {
  const plan = uc.planArmorInjection({
    enabled: true,
    setId: 'card',
    text: 'K',
    agent: fakeAgent([], []),
    messages: [uc.kernelMessage('k', 'card')],
  })
  assert.equal(plan.extra.length, 0)
})

test('planArmorInjection：关闭且历史有内核 → 追加作废声明', () => {
  const plan = uc.planArmorInjection({
    enabled: false,
    setId: 'card',
    text: '',
    agent: fakeAgent([armorEvent(1, KERNEL, 'k')], [1]),
    messages: [],
  })
  assert.equal(plan.extra.length, 1)
  assert.equal(plan.extra[0].source.sections[0].name, uc.COUNTERMAND_SECTION)
})

test('planArmorInjection：关闭且已作废 → 不再重复声明', () => {
  const plan = uc.planArmorInjection({
    enabled: false,
    setId: 'card',
    text: '',
    agent: fakeAgent([armorEvent(1, KERNEL, 'k'), armorEvent(2, uc.COUNTERMAND_SECTION, 'c')], [1, 2]),
    messages: [],
  })
  assert.equal(plan.extra.length, 0)
})

test('planArmorInjection：关闭且从未注入 → 什么都不做', () => {
  const plan = uc.planArmorInjection({
    enabled: false,
    setId: 'card',
    text: '',
    agent: fakeAgent([], []),
    messages: [],
  })
  assert.equal(plan.extra.length, 0)
})

test('planArmorInjection：开启但正文为空 → 不注入空消息', () => {
  const plan = uc.planArmorInjection({
    enabled: true,
    setId: 'card',
    text: '   ',
    agent: fakeAgent([], []),
    messages: [],
  })
  assert.equal(plan.extra.length, 0)
})

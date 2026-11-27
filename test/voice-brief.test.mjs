// Voice brief: the spoken layer must be a human summary, not a compressed
// evidence dump. Numbers and ranking come from explicit tables, never guessed.
import assert from 'node:assert/strict'
import { buildVoiceBrief, speechForReply, tableRankingSpeech } from '../lib/speech.js'

const cases = []
const test = (name, fn) => cases.push({ name, fn })

test('short one-line answer stays intact', () => {
  assert.equal(buildVoiceBrief('已修复，构建通过。'), '已修复，构建通过。')
})

test('empty input stays empty', () => {
  assert.equal(buildVoiceBrief('   '), '')
})

test('explicit brief directive wins', () => {
  const raw = '完整证据在屏幕上。\n\n<!-- dshv-brief: 31版延迟最低，建议先上线31版。 -->'
  assert.equal(buildVoiceBrief(raw), '31版延迟最低，建议先上线31版。')
})

test('statistics table keeps ranking and lower-is-better order', () => {
  const raw = '我统计了一下三个版本的延迟：\n\n| 版本 | 延迟 | 成功率 |\n|---|---|---|\n| 31 | 20ms | 99% |\n| 30 | 180ms | 95% |\n| 29 | 240ms | 90% |\n\n建议先上线31版，30版作为备用。'
  const brief = buildVoiceBrief(raw)
  assert.match(brief, /最好的是31/u)
  assert.match(brief, /前三名是31.*30.*29/u)
  assert.match(brief, /建议先上线31版/u)
  assert.ok(!brief.includes('|'), 'brief leaked table pipes')
})

test('table-only reply still speaks the ranking', () => {
  const raw = '| 版本 | 延迟 |\n|---|---|\n| 31 | 20ms |\n| 30 | 180ms |\n| 29 | 240ms |\n'
  const brief = buildVoiceBrief(raw)
  assert.match(brief, /最好的是31/u)
  assert.match(brief, /前三名是31.*30.*29/u)
})

test('higher-is-better metric ranks descending', () => {
  const raw = '| 版本 | 得分 |\n|---|---|\n| A | 70 |\n| B | 95 |\n| C | 88 |\n'
  const brief = tableRankingSpeech(raw)
  assert.match(brief, /最好的是B/u)
  assert.match(brief, /前三名是B.*C.*A/u)
})

test('long reply drops numeric evidence bullets', () => {
  const raw = '根据目前的测试结果，31版的延迟最低，但30版的成功率更高。\n\n- 31版延迟20ms\n- 30版延迟180ms\n- 29版延迟240ms\n\n建议先上线31版，再观察一周。'
  const brief = buildVoiceBrief(raw)
  assert.match(brief, /31版的延迟最低/u)
  assert.match(brief, /建议先上线31版/u)
  assert.ok(!brief.includes('20ms'), 'numeric bullet leaked into brief')
  assert.ok(!brief.includes('180ms'), 'numeric bullet leaked into brief')
})

test('narrative action bullets are kept, max two', () => {
  const raw = '今天的方案有三个：\n\n- 先备份现有数据\n- 再切换新版本\n- 观察一周再决定\n\n建议今晚执行。'
  const brief = buildVoiceBrief(raw)
  assert.match(brief, /先备份现有数据/u)
  assert.match(brief, /再切换新版本/u)
  assert.ok(!brief.includes('观察一周再决定'), 'third bullet should be cut')
})

test('visual caption and next step are spoken once', () => {
  const raw = '趋势图显示下半年回升。\n\n![趋势图：下半年回升](https://example.com/t.png)\n\n图片说明：趋势图：下半年回升\n\n建议先观察一周。'
  const brief = buildVoiceBrief(raw)
  assert.match(brief, /下半年回升/u)
  assert.match(brief, /建议先观察一周/u)
  const count = (brief.match(/下半年回升/gu) ?? []).length
  assert.equal(count, 1, 'caption repeated: ' + brief)
})

test('brief mode goes through speechForReply; read mode keeps cleaned text', () => {
  const raw = '我统计了一下三个版本的延迟：\n\n| 版本 | 延迟 |\n|---|---|\n| 31 | 20ms |\n| 30 | 180ms |\n'
  assert.match(speechForReply(raw, { clean: true, english: 'read', mode: 'brief' }), /最好的是31/u)
  assert.ok(!speechForReply(raw, { clean: true, english: 'read', mode: 'read' }).includes('最好的是31'))
})

test('ack opener does not become the whole brief', () => {
  const raw = '好，后续表格都纯渲染，不再解读。\n\n你看到的“表格说明：示例版本延迟最低”是测试文本里原本就带着的一行文字，不是额外解读。以后表格后面不额外写解读，表格直接给出来，要说明就写在表格之前，并且只写一句。\n\n要不要我把这条记下来：凡是输出表格，表格后面不写解读？'
  const brief = buildVoiceBrief(raw)
  assert.ok(brief !== '后续表格都纯渲染，不再解读。')
  assert.match(brief, /以后表格后面不额外写解读/u)
})

test('caveat and next action are not lost behind a generic opener', () => {
  const raw = '功能开关现在是开着的，配置也都存在。\n\n不过我只确认了“配置在、开关开着”，还没有真正验证完整流程能不能跑通。前面连续发了多次同样的测试文本，看起来是在验证渲染和朗读，我这边无法听到运行结果。\n\n注意：配置里 `speech.mode: brief` 表示朗读用的是简版模式，可能正是觉得“啰嗦且不准确”的来源之一。\n\n下一步：对着麦克风说一句，看识别准不准、朗读出来顺不顺；把现象告诉我，我对着配置调整。'
  const brief = buildVoiceBrief(raw)
  assert.match(brief, /还没有真正验证/u)
  assert.match(brief, /下一步：/u)
})

test('range tables do not invent a winner; explicit recommendation wins', () => {
  const raw = '优先速度选方案 A，优先成本选方案 B，优先舒适选方案 C。\n\n| 方案 | 时间 | 成本 |\n|---|---|---|\n| A | 35–40 分钟 | 4–6 元 |\n| B | 30–35 分钟 | 0–2 元 |\n| C | 25–45 分钟 | 25–40 元 |\n\n下一步：告诉我实际页面尺寸。'
  assert.equal(tableRankingSpeech(raw), '')
  const brief = buildVoiceBrief(raw)
  assert.match(brief, /优先速度选方案 A/u)
  assert.ok(!brief.includes('最好的是方案 C'), 'range table invented a winner: ' + brief)
})

test('result sentence is kept even when a later caveat scores high', () => {
  const raw = '已改好：设置页里的「示例名称 A」已改为「示例名称 B」。\n\n构建已通过，12 个测试全部通过，并已提交 `deadbee`。\n\n注意：这次提交一并包含了工作区里原有的「示例开关」。\n\n下一步：如果「示例名称 B」只指排版模式，请告诉我，我再改文案。'
  const brief = buildVoiceBrief(raw)
  assert.match(brief, /已改好/u)
  assert.match(brief, /构建已通过/u)
})

test('brief never exceeds 220 characters', () => {
  const raw = '第一句结论。\n\n' + Array.from({ length: 30 }, (_, i) => `- 第${i}步先检查配置`).join('\n') + '\n\n建议先备份。'
  assert.ok([...buildVoiceBrief(raw)].length <= 220)
})

let failed = 0
for (const { name, fn } of cases) {
  try {
    fn()
    console.log('  ok  ' + name)
  } catch (error) {
    failed += 1
    console.error('  FAIL  ' + name + '\n        ' + (error?.message ?? error))
  }
}
if (failed) throw new Error(`${failed} voice-brief test(s) failed`)
console.log('\nALL VOICE BRIEF TESTS PASSED')

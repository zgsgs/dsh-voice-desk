// Speech shaping unit test: Markdown cleanup + long-reply compression.
import { cleanForSpeech, SpeechStreamShaper, speechForReply, tableToSpeech } from '@zgsgs/dsh-speech'

let failures = 0
function assert(cond, label, extra) {
  if (cond) {
    console.log(`  ok  ${label}`)
  } else {
    failures++
    console.error(`FAIL  ${label}${extra ? ' :: ' + extra : ''}`)
  }
}

// 1. inline markdown -> plain words, no syntax characters
{
  const out = cleanForSpeech('**加粗** __下划__ `code` ~~删掉~~ [链接](https://x.com) 结束')
  assert(!out.includes('*') && !out.includes('`') && !out.includes('~~') && !out.includes('https'), 'inline markers stripped', out)
  assert(out.includes('加粗') && out.includes('链接') && out.includes('code'), 'content preserved', out)
}

// 2. code fences are not spoken
{
  const out = cleanForSpeech('看这段：\n```js\nconst a = 1\n```\n就这些')
  assert(!out.includes('const a'), 'fenced code dropped', out)
  assert(out.includes('就这些'), 'text after fence kept', out)
}

// 2b. image title/alt is read only when descriptive
{
  const out = cleanForSpeech('看这张图：![2026 年销量趋势，下半年回升](chart.png "销量趋势：上半年平，下半年回升") 就这些。')
  assert(out.includes('销量趋势：上半年平，下半年回升'), 'image hover title read', out)
  assert(!out.includes('![ ') && !out.includes('chart.png'), 'image markup removed', out)
  const generic = cleanForSpeech('看这张图：![chart](chart.png) 就这些。')
  assert(!generic.includes('chart'), 'generic image alt skipped', generic)
}

// 2b2. HTML image alt/title is read when descriptive
{
  const out = cleanForSpeech('看这张图：<img alt="2026 年销量趋势" title="销量趋势：下半年回升" src="chart.png"> 就这些。')
  assert(out.includes('销量趋势：下半年回升'), 'html image title read', out)
  assert(!out.includes('<img') && !out.includes('chart.png'), 'html image tag removed', out)
}

// 2c. Mermaid / flowchart is skipped, its caption is read
{
  const out = cleanForSpeech('流程如下：\n<!-- dshv: 流程图说明：先解析，再校验，最后写回。 -->\n```mermaid\nflowchart TD\nA-->B\n```\n后面。')
  assert(out.includes('先解析') && out.includes('最后写回'), 'mermaid caption read', out)
  assert(!out.includes('flowchart') && !out.includes('A-->B'), 'mermaid body skipped', out)
}

// 3. bare table is skipped: pipe rows are not spoken at all
{
  const out = cleanForSpeech('结论如下。\n| 年份 | 销量 |\n| --- | --- |\n| 2021 | 120 |\n| 2023 | 300 |\n下一步。')
  assert(!out.includes('|'), 'table pipes removed', out)
  assert(!out.includes('销量') && !out.includes('2023'), 'bare table skipped', out)
  assert(out.includes('结论如下') && out.includes('下一步'), 'surrounding prose kept', out)
}

// 3b. hidden dshv caption replaces the table
{
  const out = cleanForSpeech('前面。\n<!-- dshv: 这张表对比 2021 和 2023 年销量，2023 年更高。 -->\n| 年份 | 销量 |\n| --- | --- |\n| 2021 | 120 |\n| 2023 | 300 |\n后面。')
  assert(out.includes('2023 年更高'), 'hidden table caption read', out)
  assert(!out.includes('|') && !out.includes('120'), 'table body skipped', out)
}

// 3c. visible caption line before a table is the only table text spoken
{
  const out = cleanForSpeech('前面。\n表格说明：这张表对比 2021 和 2023 年销量。\n| 年份 | 销量 |\n| --- | --- |\n| 2021 | 120 |')
  assert(out.includes('这张表对比 2021 和 2023 年销量。') && !out.includes('表格说明'), 'visible table caption kept without label', out)
  assert(!out.includes('120') && !out.includes('|'), 'visible caption table body skipped', out)
}

// 3d. a caption line after the table is not duplicated
{
  const out = cleanForSpeech('| a | b |\n| --- | --- |\n| 1 | 2 |\n表格说明：这是表后说明。\n后面。')
  assert(out === '这是表后说明。\n后面。', 'post-table caption read once', out)
}

// 4. tableToSpeech remains available as an explicit helper
{
  const out = tableToSpeech(['| 项目 | 状态 |', '| --- | --- |', '| 登录 | 完成 |', '| 支付 | 待定 |'])
  assert(out.includes('登录') && out.includes('支付'), 'categorical table lists labels', out)
}

// 5. status emoji becomes words
{
  const out = cleanForSpeech('构建 ✅，测试 ❌，注意 ⚠️ 重跑')
  assert(out.includes('完成') && out.includes('失败') && out.includes('注意'), 'emoji mapped to words', out)
  assert(!/✅|❌|⚠️/.test(out), 'emoji glyphs removed', out)
}

// 6. headings / quotes / hr / task lists lose their markers
{
  const out = cleanForSpeech('## 标题\n> 引用一句\n---\n- [x] 已完成项\n- 普通项\n1. 第一件事')
  assert(!out.includes('#') && !out.includes('>') && !out.includes('---') && !out.includes('[x]'), 'block markers stripped', out)
  assert(out.includes('标题') && out.includes('引用一句') && out.includes('普通项'), 'block content kept', out)
}

// 7. short replies are spoken verbatim after cleaning
{
  const raw = '任务已完成。'
  assert(speechForReply(raw) === '任务已完成。', 'short reply untouched')
}

// 8. long replies are read in full, never compressed
{
  const long = [
    '好的，我来帮你处理一下这个问题。',
    '首先我检查了配置文件，发现路径写错了，已经改正。',
    '最后，任务已完成，所有测试通过，共 12 个用例。',
  ].join('\n')
  const out = speechForReply(long)
  assert(out.includes('好的') && out.includes('最后') && out.includes('12 个用例'), 'full text kept', out)
  assert(out.length >= 60, 'nothing was compressed away', String(out.length))
}

// 9. deprecated mode is ignored
{
  const out = speechForReply('**A** 和 **B**', { mode: 'summary' })
  assert(out === 'A 和 B', 'mode no longer compresses', out)
}

// 10. clean can be disabled
{
  const out = speechForReply('**A**', { clean: false })
  assert(out === '**A**', 'clean=false keeps markdown', out)
}

// 11. links without a scheme, e-mail and local paths are never spoken
{
  const raw = '看 github.com/zgsgs/dsh-voice/issues/3 ，或 www.example.com/a/b?x=1 ，邮件 dev@example.com ，文件 /Users/example/Documents/AI/GitHub/dsh-voice/src/speech.ts 里。'
  const out = cleanForSpeech(raw)
  assert(!out.includes('github.com') && !out.includes('www.') && !out.includes('@example.com'), 'bare url/email stripped', out)
  assert(!out.includes('/Users/') && !out.includes('speech.ts'), 'local path stripped', out)
  assert(out.includes('看') && out.includes('文件'), 'surrounding words kept', out)
}

// 12. mixed replies speak both languages by default (`auto`)
{
  const raw = '已修复。The plugin now cleans Markdown before synthesis. 你重新加载插件就行。'
  const out = speechForReply(raw, { mode: 'stream' })
  assert(out.includes('plugin'), 'english sentence kept in mixed reply', out)
  assert(out.includes('已修复') && out.includes('重新加载'), 'chinese sentences kept', out)
}

// 12b. `english: skip` still drops English sentences
{
  const raw = '已修复。The plugin now cleans Markdown before synthesis. 你重新加载插件就行。'
  const out = speechForReply(raw, { mode: 'stream', english: 'skip' })
  assert(!out.includes('plugin'), 'english dropped when skip', out)
  assert(out.includes('已修复') && out.includes('重新加载'), 'chinese kept when skip', out)
}

// 13. an all-English reply is kept: the English voice reads it
{
  const out = speechForReply('All tests passed. Version 0.8.2 is ready to ship.', { mode: 'stream' })
  assert(out.includes('All tests passed'), 'all-english reply kept', out)
}

// 13b. phone numbers are content, not noise
{
  const out = cleanForSpeech('客服电话 400-800-1234，工作日打。')
  assert(out.includes('400-800-1234'), 'phone number kept', out)
}

// 14. english: 'read' restores the old behaviour
{
  const out = speechForReply('Hi there, this is English.', { mode: 'stream', english: 'read' })
  assert(out.includes('English'), 'english kept when configured', out)
}

// 15. streaming shaper keeps a caption split across deltas, drops table rows
{
  const raw = '先看趋势。\n![2026 年销量趋势](chart.png "销量趋势：下半年回升")\n表格说明：这张表对比 2021 和 2023 年销量。\n| 年份 | 销量 |\n| --- | --- |\n| 2021 | 120 |\n| 2023 | 300 |\n末尾。'
  const shaper = new SpeechStreamShaper()
  let shaped = ''
  // Feed in small pieces: the image and table lines must survive arbitrary
  // token boundaries, exactly like the SSE stream.
  for (let i = 0; i < raw.length; i += 3) shaped += shaper.feed(raw.slice(i, i + 3))
  shaped += shaper.flush()
  assert(shaped.includes('销量趋势：下半年回升'), 'stream image caption kept', shaped)
  assert(!shaped.includes('chart.png') && !shaped.includes('!['), 'stream image markup gone', shaped)
  assert(shaped.includes('这张表对比 2021 和 2023 年销量。') && !shaped.includes('表格说明'), 'stream table caption kept without label', shaped)
  assert(!shaped.includes('| 2021 |') && !shaped.includes('| --- |'), 'stream table rows skipped', shaped)
  assert(shaped.includes('末尾'), 'stream text after table kept', shaped)
}

// 15b. a hidden caption before a table suppresses the visible caption after it
{
  const shaper = new SpeechStreamShaper()
  const shaped = shaper.feed('<!-- dshv: 这张表说明。 -->\n| 年份 | 销量 |\n| --- | --- |\n| 2021 | 120 |\n表格说明：不该重复。\n后面。\n') + shaper.flush()
  assert(shaped.includes('这张表说明。'), 'hidden table caption read', shaped)
  assert(!shaped.includes('不该重复'), 'post-table duplicate caption suppressed', shaped)
  assert(shaped.includes('后面'), 'text after table kept', shaped)
}

// 16. an image explanation may follow the image
{
  const after = cleanForSpeech('![图片](chart.png)\n图片说明：下半年回升。\n后面。')
  assert(after.includes('下半年回升') && !after.includes('图片说明'), 'post-image caption read without prefix', after)
  assert(!after.includes('chart.png'), 'post-image image markup skipped', after)
  assert(after.includes('后面'), 'text after image kept', after)
}

// 16b. image title wins over a following caption; table caption after is read
{
  const title = cleanForSpeech('![趋势](chart.png "销量趋势：下半年回升")\n图片说明：不该重复。')
  assert(title.includes('销量趋势：下半年回升'), 'image title kept', title)
  assert(!title.includes('不该重复'), 'post-image duplicate caption suppressed', title)

  const table = cleanForSpeech('| 年份 | 销量 |\n| --- | --- |\n| 2021 | 120 |\n表格说明：2021 到 2023 年销量上涨。\n')
  assert(table === '2021 到 2023 年销量上涨。', 'post-table caption read', table)
}

// 16c. a caption that arrives as its own block still drops the label
{
  const image = cleanForSpeech('图片说明：这是一张测试用的风景图。')
  assert(image === '这是一张测试用的风景图。', 'standalone image caption label stripped', image)

  const table = cleanForSpeech('表格说明：31 版延迟最低。')
  assert(table === '31 版延迟最低。', 'standalone table caption label stripped', table)

  const chart = cleanForSpeech('图表说明：下半年回升。')
  assert(chart === '下半年回升。', 'standalone chart caption label stripped', chart)
}

// 17. stream shaping and replay agree when explanations follow the visuals
{
  const raw = '![图片](chart.png)\n图片说明：下半年回升。\n| 年份 | 销量 |\n| --- | --- |\n| 2021 | 120 |\n表格说明：2021 到 2023 年销量上涨。\n'
  const shaper = new SpeechStreamShaper()
  let streamed = ''
  for (let i = 0; i < raw.length; i += 2) streamed += shaper.feed(raw.slice(i, i + 2))
  streamed += shaper.flush()
  const replay = cleanForSpeech(raw)
  const normalise = (value) => value.replace(/\s/g, '')
  assert(normalise(streamed) === normalise(replay), 'stream/replay after captions match', `${streamed} || ${replay}`)
}

if (failures > 0) {
  console.error(`\n${failures} speech test(s) failed`)
  process.exit(1)
}
console.log('\nALL SPEECH TESTS PASSED')

// Speech shaping unit test: Markdown cleanup + long-reply compression.
import { cleanForSpeech, speechForReply, tableToSpeech } from '../lib/speech.js'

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

// 3. table becomes a comparison sentence, never pipes
{
  const out = cleanForSpeech('| 年份 | 销量 |\n| --- | --- |\n| 2021 | 120 |\n| 2023 | 300 |')
  assert(!out.includes('|'), 'table pipes removed', out)
  assert(out.includes('销量') && out.includes('2023') && out.includes('300'), 'table reads top row', out)
  assert(!out.includes('2021'), 'non-top rows not enumerated', out)
}

// 4. table without a numeric column lists first-column labels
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
  const raw = '看 github.com/zgsgs/dsh-voice/issues/3 ，或 www.example.com/a/b?x=1 ，邮件 dev@example.com ，文件 /Users/example/Documents/AI/dsh-voice/src/speech.ts 里。'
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

if (failures > 0) {
  console.error(`\n${failures} speech test(s) failed`)
  process.exit(1)
}
console.log('\nALL SPEECH TESTS PASSED')

// Language routing: mixed sentences must be split per script so the queue can
// hand each run to the right voice.
import { splitByLanguage } from '../lib/tts-queue.js'

let failures = 0
function assert(cond, label, extra) {
  if (cond) console.log(`  ok  ${label}`)
  else {
    failures++
    console.error(`FAIL  ${label}${extra ? ' :: ' + extra : ''}`)
  }
}

{
  const runs = splitByLanguage('已经推到 GitHub 上了。')
  assert(runs.length === 3, 'three runs', JSON.stringify(runs))
  assert(runs[0].lang === 'zh' && runs[0].text.includes('已经推到'), 'leading chinese', JSON.stringify(runs))
  assert(runs[1].lang === 'en' && runs[1].text === 'GitHub', 'english word routed', JSON.stringify(runs))
  assert(runs[2].lang === 'zh' && runs[2].text.includes('上了'), 'trailing chinese', JSON.stringify(runs))
}

{
  const runs = splitByLanguage('This is a pure English sentence.')
  assert(runs.length === 1 && runs[0].lang === 'en', 'pure english single run', JSON.stringify(runs))
}

{
  const runs = splitByLanguage('共 12 个用例，全部通过。')
  assert(runs.length === 1 && runs[0].lang === 'zh', 'digits stay with chinese', JSON.stringify(runs))
}

{
  // Short latin tokens (<4 letters) must not trigger a voice switch.
  const runs = splitByLanguage('把 UI 改一下')
  assert(runs.length === 1 && runs[0].lang === 'zh', 'short token stays chinese', JSON.stringify(runs))
}

if (failures > 0) {
  console.error(`\n${failures} mixed-voice test(s) failed`)
  process.exit(1)
}
console.log('\nALL MIXED-VOICE TESTS PASSED')

import { describe, expect, it } from 'vitest'
import { replySummary, SUMMARY_MIN_LENGTH } from './reply-summary.ts'

const long = [
  '已经把朗读按钮的停止逻辑修好了。根因有两个：一是手动播放状态被逐帧匹配覆盖，二是取消请求用了过期的 sessionId。',
  '修复后第二次点击会暂停音频、清空本地队列，并按按钮自己的 sessionId 取消宿主队列。',
  '构建和 74 个测试都通过，新增了 speak → cancel 的回归用例。重载插件就可以验证。',
  '如果你还遇到播放停不下来，把控制台里 /cancel 的返回贴给我。',
].join('\n\n')

describe('replySummary', () => {
  it('returns one clean paragraph for a long reply', () => {
    const result = replySummary(long)
    expect(result.length).toBeGreaterThan(30)
    expect(result.length).toBeLessThanOrEqual(180)
    expect(result).not.toContain('```')
    expect(result.endsWith('。')).toBe(true)
  })

  it('keeps the conclusion and numbers, drops trailing offers', () => {
    const result = replySummary(long)
    expect(result).toContain('修好')
    expect(result).toContain('74')
    expect(result).not.toContain('贴给我')
    expect(result.split('。').filter(Boolean).length).toBeLessThanOrEqual(3)
  })

  it('does not add a card for a short reply', () => {
    expect(replySummary('已修复并推送，测试通过。')).toBe('')
  })

  it('strips links and local paths before summarizing', () => {
    const noisy = `${long}\n\n详见 https://github.com/zgsgs/dsh-voice/issues/13 和 /Users/example/Documents/AI/dsh-voice/src/client.tsx`
    const result = replySummary(noisy)
    expect(result).not.toContain('https://')
    expect(result).not.toContain('/Users/')
  })

  it('returns empty for blank input', () => {
    expect(replySummary('')).toBe('')
    expect(replySummary('   \n\n  ')).toBe('')
  })

  it('uses a lower bound that matches the documented card threshold', () => {
    expect(replySummary('a'.repeat(SUMMARY_MIN_LENGTH - 1))).toBe('')
    expect(replySummary('a'.repeat(SUMMARY_MIN_LENGTH))).not.toBe('')
  })
})

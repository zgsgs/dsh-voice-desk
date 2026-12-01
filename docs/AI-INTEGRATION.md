# 把插件接入 dsh-voice 朗读服务

这份规范是给 **AI 编程工具** 读的：用户在别的插件项目里复制设置页的一句提示，AI 按本文件完成接入。

## 目标

让当前插件在合适的时机调用 `dsh-voice` 朗读，而不是让 `dsh-voice` 去猜插件的模型流。接入后，插件会出现在「设置 → 内置插件 → 语音回复 → 外部插件朗读」，用户可以按插件开关。

## 硬约束

1. 只改接入必需的代码，不重写插件，不新增运行时依赖。
2. 插件必须使用稳定 id：`[A-Za-z0-9][A-Za-z0-9._-]{0,63}`，建议用包名最后一段。
3. 只朗读**给用户看的最终文本**，不要把原始模型 token 流、工具调用参数、日志或内部推理送进来。
4. 同进程插件优先用 `ctx.get('dsh-voice')`；不要自己全局监听 `llm/stream` 来模拟朗读。
5. 插件关闭、卸载或本轮结束时调用 `handle.dispose()`。
6. 接入后必须跑插件自己的测试；至少验证注册成功、自动朗读、单插件开关三项。

## 同进程接入

在 `apply()` 里注册一次：

```ts
export const name = 'dsh-course-desk'
export const inject = ['dsh-voice']

export function apply(ctx: Context) {
  const voice = ctx.get('dsh-voice')
  if (!voice) return

  const handle = voice.register({
    id: 'dsh-course-desk',
    name: '课程台',
    version: '1.2.0',
  })

  // 自动朗读：尊重全局「自动朗读」和设置页单插件开关
  const result = handle.autoSpeak({
    id: `lesson-${lessonId}`,
    text: markdown,
    format: 'markdown',
    dedupeKey: `lesson-${lessonId}`,
    interrupt: true,
  })

  // 用户主动点「朗读」：只尊重单插件开关，不受全局自动朗读影响
  handle.speak({ text: plainText, format: 'plain' })

  // 卸载时注销
  handle.dispose()
}
```

### 什么时候用哪个方法

- `autoSpeak`：插件生成了新的最终结果，希望跟主对话一样自动读。全局关掉自动朗读时它会返回 `reason: 'auto-off'`，不要重试。
- `speak`：用户明确点了「朗读 / 播放」按钮。它不看全局自动朗读，但仍尊重单插件开关。
- `cancel`：插件自己的「停止」按钮只取消自己的来源；全局停止按钮由 `dsh-voice` 提供，插件不用重复实现。

### 返回值和失败处理

```ts
const result = handle.autoSpeak({ text })
if (!result.ok) {
  // disabled / auto-off / empty / too-long / unregistered
  // 不要弹错误打断用户；记录日志或静默即可
}
```

- `disabled`：用户在设置页关掉了这个插件，尊重它，不要绕过。
- `too-long`：文本超过 20,000 字符，先截断或分段。
- `deduped`：5 秒内同一 `dedupeKey` 已经入队，属于正常去重。
- 同一个 `id` 再次提交会替换旧语音；需要保留多条时用不同 `id`。

## 非 DSH 进程

拿不到 Cordis 上下文的外部进程走 HTTP：

```http
POST /dsh-voice-api/register
{ "id": "my-tool", "name": "我的工具", "version": "0.3.0" }
```

然后 `POST /dsh-voice-api/speak` 带 `source`。完整字段、取消和状态接口见 [`VOICE-API.md`](./VOICE-API.md)。

## 不要做

- 不要为了接入去改 `dsh-voice` 的全局监听，或要求它兼容旧的自动 tap。
- 不要把插件 session 改成 `session-*` 来骗过主对话过滤。
- 不要在每次 token 到达时调用 `autoSpeak`；先在插件里组装成最终文本。
- 不要假设设置页一定会显示未注册来源；只有 `register()` 成功后才会出现。

## 验收

1. 插件启动后，`GET /dsh-voice-api/config` 的 `sources` 里能看到新 id。
2. 设置页出现插件名、id、版本和开关。
3. 关掉开关后，`autoSpeak` / `speak` 返回 `disabled`，且没有声音。
4. 插件卸载后，来源从设置页消失，正在读的语音停止。
5. 插件自己的测试全绿；没有新增未使用依赖。

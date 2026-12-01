# dsh-voice 外部插件朗读接口

`dsh-voice` 是一个**显式朗读服务**，不是全局朗读器。它只自动朗读主对话的最终回复；其他插件的模型流不会因为经过 `llm/stream` 就被自动朗读。插件要发声，必须主动注册并请求。

这样做的目的：主动权在插件开发者手里。插件知道自己哪段内容值得读、什么时候该打断、什么时候不该读，`dsh-voice` 只负责把文本变成声音。

## 1. 同进程插件：`ctx.get('dsh-voice')`

在 `apply()` 里拿到服务，然后注册：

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

  // 自动朗读：尊重全局「自动朗读」和设置页的单插件开关
  handle.autoSpeak({
    id: `lesson-${lessonId}`,
    text: markdown,
    format: 'markdown',
    dedupeKey: `lesson-${lessonId}`,
    interrupt: true,
  })

  // 用户主动点「朗读」：只尊重单插件开关，不受全局自动朗读影响
  handle.speak({ text: plainText, format: 'plain' })

  // 插件卸载或本轮结束时
  handle.dispose()
}
```

### 注册字段

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 稳定标识，`[A-Za-z0-9][A-Za-z0-9._-]{0,63}`。建议用插件包名最后一段，如 `dsh-course-desk` |
| `name` | 否 | 设置页显示名，默认回退到 `id` |
| `version` | 否 | 设置页显示的版本号，最长 40 字符 |

注册成功后，插件会立即出现在 **设置 → 内置插件 → 语音回复 → 外部插件朗读**，并带一个独立开关。`dispose()` 会移除运行中的注册项并取消该插件正在播放的语音；设置页里保存的关闭状态不会丢，下次注册仍然生效。

### Handle 方法

| 方法 | 用途 |
| --- | --- |
| `autoSpeak(input)` | 自动朗读，尊重全局 `autoRead` + 单插件开关 |
| `speak(input)` | 用户主动触发，只尊重单插件开关 |
| `cancel({ id?, all? })` | 取消该插件的一条或全部语音 |
| `status()` | 返回全局状态：`autoRead`、队列长度、活跃会话数、已注册来源 |
| `dispose()` | 注销并停止该插件语音 |

### 输入与返回

```ts
interface VoiceSpeakInput {
  id?: string                 // 同一条语音的唯一 id，用于 cancel / 替换
  text: string                // 要读的文本
  format?: 'markdown' | 'plain' // 默认 markdown，会走语音清洗；plain 原样读
  dedupeKey?: string          // 5 秒内防止同一内容被重复派发，默认用 id
  interrupt?: boolean         // 入队前先停掉该插件之前的语音
}

interface VoiceSpeakResult {
  ok: boolean
  id?: string
  queued?: number
  deduped?: boolean
  reason?: 'disabled' | 'auto-off' | 'empty' | 'unregistered' | 'too-long'
}
```

- `markdown` 会去掉表格、代码块、图片说明、链接等不适合朗读的内容；`plain` 按原样断句。
- 文本上限 20,000 字符，超过返回 `too-long`。
- 同一个 `dedupeKey` 在 5 秒内重复到达，返回 `ok: true, deduped: true`，不会重复入队。
- 同一个 `id` 再次提交会替换旧语音，而不是两条都读。
- `interrupt` 只影响当前插件自己的队列，不会打断主对话。

## 2. 设置页的单插件开关

设置页只会列出**当前已注册**的来源。开关关闭后：

- `autoSpeak` 返回 `{ ok: false, reason: 'disabled' }`
- `speak` 同样返回 `{ ok: false, reason: 'disabled' }`

也就是说，关闭不是“只关自动朗读”，而是让该插件在 `dsh-voice` 上整体失效；主对话朗读不受影响。

关闭状态持久化在 `settings.json` 的 `disabledSources: string[]`。未注册的 id 也会保留：插件临时卸载、重启后再注册，仍然是关闭状态。

## 3. 非 DSH 进程：HTTP 兜底

同进程插件优先用 `ctx.get('dsh-voice')`；无法拿到 DSH 上下文的外部进程可以用 HTTP。

### 注册

```http
POST /dsh-voice-api/register
Content-Type: application/json

{ "id": "my-tool", "name": "我的工具", "version": "0.3.0" }
```

成功返回 `{ "ok": true, "source": "my-tool" }`；id 非法返回 400。

### 朗读

```http
POST /dsh-voice-api/speak
Content-Type: application/json

{
  "source": "my-tool",
  "id": "run-42",
  "text": "构建完成，共 37 个文件。",
  "format": "plain",
  "interrupt": true
}
```

未注册的 `source` 返回 409 `{ ok: false, reason: 'unregistered' }`；已注册但被设置页关闭返回 200 `{ ok: false, reason: 'disabled' }`。

### 取消

```http
POST /dsh-voice-api/cancel
Content-Type: application/json

{ "source": "my-tool", "id": "run-42" }
```

也支持 `{ "source": "my-tool", "all": true }` 取消该来源全部语音，`{ "all": true }` 取消全局语音。

### 状态

`GET /dsh-voice-api/config` 的响应里带 `sources`：

```json
{
  "sources": [
    { "id": "my-tool", "name": "我的工具", "version": "0.3.0", "enabled": true }
  ]
}
```

`POST /dsh-voice-api/settings` 接受 `{ "sources": { "my-tool": false } }`，与设置页开关走同一份持久化状态。

## 4. 主对话的边界

`dsh-voice` 只把满足 `/^session(?:-|$)/` 的 session 当作主对话，自动朗读其最终回复。`dsh-course-desk-*`、`dsh-media-desk-*`、`mnemon-*` 这类插件会话不会触发自动朗读。

因此一个插件有两种接入方式：

1. **希望自己的输出被读**：注册，然后调用 `autoSpeak` 或 `speak`。
2. **不希望被读**：什么都不做。它的 `llm/stream` 会被原样透传，`dsh-voice` 不会碰。

不存在“全局 tap 所有模型流、再靠插件声明排除”的兼容层。

## 5. 全局停止

播放时输入框旁会出现「停止朗读」。它调用 `POST /dsh-voice-api/cancel { all: true }`，清空本机队列并广播 SSE `control` 事件；各插件不需要自己实现停止按钮。

插件自己的「停止」只需要取消自己的来源：

```ts
handle.cancel({ all: true })
```

# dsh-voice-desk 使用指南

`dsh-voice-desk` 是 DeepSeek Harness 的非官方桌面分支插件，提供三件事：

1. **语音输入**：把麦克风里的中文/英文转成文字，自动或手动送进对话。
2. **语音回复**：把助手回复按句合成语音，边生成边播放，支持用户开口打断。
3. **给其他插件用的朗读服务**：其他 DSH 插件可以显式注册来源，按自己的节奏请求朗读。

> 服务契约沿用上游：同进程服务名是 `ctx.get('dsh-voice')`，HTTP 前缀默认 `/dsh-voice-api`，设置文件在 `<profile>/data/dsh-voice/settings.json`。插件包名和设置页显示名是 `@zgsgs/dsh-voice-desk` / `voice-desk`。

## 1. 环境要求

- DeepSeek Harness 桌面版，使用 `web` 或桌面 profile。
- Node.js ≥ 22.19 或 ≥ 24（`node:zlib` 的 zstd API）。
- 麦克风权限。
- 首次使用需要联网下载 SenseVoice 模型；模型约数百 MB，之后走本地缓存。
- 如果使用付费/本地 TTS，需要对应的 OpenAI 兼容服务。

## 2. 安装

### 2.1 从 npm 安装（推荐）

```sh
npm install @zgsgs/dsh-voice-desk
```

然后在 profile 的 `package.json` 里确认依赖存在：

```json
{
  "dependencies": {
    "@zgsgs/dsh-voice-desk": "0.10.0-desk.9"
  }
}
```

并把包加入 `dsh.profile.bundles`：

```json
{
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-web-app",
        "@zgsgs/dsh-voice-desk"
      ]
    }
  }
}
```

### 2.2 从 GitHub Release 安装

下载 Release 里的 `.tgz`，然后安装到目标 profile：

```sh
npm install --prefix <profile> ./zgsgs-dsh-voice-desk-<version>.tgz
```

### 2.3 从源码开发

```sh
git clone https://github.com/zgsgs/dsh-voice-desk.git
cd dsh-voice-desk
npm ci
npm run build
npm test
node verify-client.mjs
```

开发时可以把 profile 依赖指向本地目录：

```json
"@zgsgs/dsh-voice-desk": "link:/path/to/dsh-voice-desk"
```

## 3. 接入 profile

在 profile 的 `cordis.patch.yml` 里增加或修改 `voice-desk` 条目。最小配置：

```yaml
- id: voice-desk
  name: '@zgsgs/dsh-voice-desk'
  config:
    enabled: true
    voice: zh-CN-XiaoxiaoNeural
```

一个更完整的示例：

```yaml
- id: voice-desk
  name: '@zgsgs/dsh-voice-desk'
  config:
    basePath: /dsh-voice-api
    enabled: true
    voice: zh-CN-XiaoxiaoNeural
    voiceEn: en-US-AriaNeural
    voiceMode: single
    rate: 1
    volume: 100
    reply:
      mode: auto
    asr:
      modelHost: https://hf-mirror.com
      language: auto
      useItn: true
      autoSend: false
      silenceMs: 3500
      stopAfterSend: true
      echoReference: false
      callMode: false
      mode: toggle
    speech:
      clean: true
      english: read
```

改完后重启 DSH。插件列表里应该出现 `voice-desk`，设置页里能看到「语音回复」相关选项。

## 4. 首次使用

1. 打开 DSH 设置 → 插件/内置插件，找到 `voice-desk`。
2. 确认「语音回复」总开关已打开。
3. 选择音色，先点一次「试听」或「朗读测试」。
4. 第一次按麦克风时，macOS 会弹出麦克风权限；允许 DeepSeek Harness 访问麦克风。
5. 第一次语音输入会触发 SenseVoice 模型下载。网络慢时可以先设置 `modelHost: https://hf-mirror.com`，或提前预热缓存。

模型缓存默认在：

```text
~/.cache/dsh-voice/models
```

可在配置里用 `cacheDir` 改到其他磁盘。设置文件默认在：

```text
<profile>/data/dsh-voice/settings.json
```

## 5. 日常使用

| 操作 | 行为 |
| --- | --- |
| 点麦克风 | 连续听写，按尾随静音切段 |
| 按住发送键或麦克风 | 按住录音，松开发送；上滑可丢弃 |
| 按住 `Space`（默认，可改） | 按住录音，输入框显示实时字幕，松开立即发送 |
| 按 `Ctrl`（默认，可改） | 开始/停止听写，文字保留在输入框 |
| 播放时点红色方块 | 立即停止当前朗读 |

用户开口时，插件会：

- 停止当前 TTS 播放；
- 清空待合成队列；
- 如果模型正在生成，取消当前这一轮；
- 把新语音转写后送进输入框或直接提交。

## 6. 配置项

### 6.1 顶层

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `basePath` | `/dsh-voice-api` | HTTP 路由前缀；客户端会先读固定 bootstrap 路由发现它 |
| `enabled` | `true` | 插件总开关 |
| `voice` | `zh-CN-XiaoxiaoNeural` | 主音色；单音色模式下中英文都用它 |
| `voiceEn` | `en-US-AriaNeural` | `voiceMode: auto` 时的英文音色 |
| `voiceMode` | `single` | `single` 一个音色读全部；`auto` 按中英文分音色 |
| `rate` | `1` | 语速，范围 0.7–1.3 |
| `volume` | `100` | 音量，范围 30–100 |
| `cacheDir` | `~/.cache/dsh-voice/models` | SenseVoice 模型缓存目录 |
| `reply.mode` | `auto` | `auto` 自动朗读回复；`manual` 只点播放按钮才读 |

### 6.2 ASR

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `asr.model` | `csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17` | SenseVoice 模型仓库 |
| `asr.modelHost` | `https://huggingface.co` | 模型下载源；国内可用 `https://hf-mirror.com` |
| `asr.language` | `auto` | `auto`/`zh`/`en`/`ja`/`ko`/`yue` |
| `asr.useItn` | `true` | 数字、符号等反向文本归一化 |
| `asr.autoSend` | `false` | 转写完成后自动提交 |
| `asr.silenceMs` | `3500` | 点按模式下尾随静音切段，500–10000 ms |
| `asr.stopAfterSend` | `true` | 提交后停止录音 |
| `asr.echoReference` | `false` | 用页面 TTS 做回声参考；桌面壳默认关闭 |
| `asr.callMode` | `false` | 回复播放完后自动重新开麦，形成连续对话 |
| `asr.mode` | `toggle` | `toggle` 点按开关；`hold` 按住说话 |
| `asr.hotkey` | `Control` | 已弃用；快捷键在设置页里改 |

### 6.3 语音清洗

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `speech.clean` | `true` | 朗读前清理 Markdown、代码块、链接等 |
| `speech.english` | `read` | `read` 读英文；`skip` 跳过英文 |

### 6.4 TTS provider

```yaml
tts:
  provider: edge                 # edge | openai-compatible
  baseUrl: http://127.0.0.1:8000/v1
  apiKeyEnv: OPENAI_API_KEY      # 只存环境变量名，不把 key 写进配置
  model: tts-1
  voice: ''                      # 空表示复用顶层 voice
  fallback: edge                 # none | edge
  timeoutMs: 30000
```

- `edge` 免费，默认使用微软 Edge TTS。
- `openai-compatible` 可接付费服务或本地 OpenAI 兼容 TTS。
- `apiKeyEnv` 指向环境变量，不要把 key 直接写进 YAML。
- 付费服务失败时，`fallback: edge` 会回退到免费 Edge。

## 7. 自动朗读与手动朗读

- `reply.mode: auto`：每条助手最终回复都会朗读；设置页里每个外部插件还有独立开关。
- `reply.mode: manual`：只有用户点消息旁的播放按钮才朗读。
- 外部插件调用 `autoSpeak()` 时同时受全局自动朗读和该插件开关约束；调用 `speak()` 时只受该插件开关约束。

## 8. 给其他插件接入

同进程插件：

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

  handle.autoSpeak({
    id: `lesson-${lessonId}`,
    text: markdown,
    format: 'markdown',
    dedupeKey: `lesson-${lessonId}`,
    interrupt: true,
  })

  handle.dispose()
}
```

完整字段、返回值和 HTTP 协议见：

- [VOICE-API.md](./VOICE-API.md)
- [AI-INTEGRATION.md](./AI-INTEGRATION.md)

## 9. HTTP API

| 路由 | 用途 |
| --- | --- |
| `GET /dsh-voice-api/stream` | SSE 音频流 |
| `POST /dsh-voice-api/asr` | 原始 f32 PCM → 文本 |
| `POST /dsh-voice-api/register` | 注册外部朗读来源 |
| `POST /dsh-voice-api/speak` | 请求朗读 |
| `POST /dsh-voice-api/cancel` | 取消某来源/全部朗读 |
| `GET /dsh-voice-api/config` | 读取 ASR 与 basePath |
| `GET /dsh-voice-api/hf/*` | 模型缓存代理 |

## 10. 升级与卸载

升级：

```sh
npm install @zgsgs/dsh-voice-desk@latest
```

然后重启 DSH。

卸载：

1. 从 `dsh.profile.bundles` 移除 `@zgsgs/dsh-voice-desk`；
2. 从 profile `package.json` 移除依赖；
3. 执行 `pnpm install` 或 `npm install`；
4. 如需清掉设置，备份后删除 `<profile>/data/dsh-voice/settings.json`；
5. 模型缓存可保留，供下次安装复用。

## 11. 排障

**设置页没有 `voice-desk`**

- 检查 `package.json` 的 `dsh.profile.bundles` 是否包含 `@zgsgs/dsh-voice-desk`；
- 检查 `cordis.patch.yml` 的 `id` 是否为 `voice-desk`；
- 重启 DSH；
- 看 DSH 启动日志里是否有插件加载错误。

**没有麦克风权限**

macOS：系统设置 → 隐私与安全性 → 麦克风 → 允许 DeepSeek Harness。

**第一次语音输入一直转圈**

- 模型在下载，等待完成；
- 国内网络把 `asr.modelHost` 改成 `https://hf-mirror.com`；
- 检查 `cacheDir` 是否可写；
- 看 DSH 日志里的 `/hf` 请求。

**没有声音**

- 确认系统输出设备和 DSH 音量；
- 确认 `enabled` 和 `reply.mode`；
- 确认音色 ID 有效；
- 付费 TTS 检查 `baseUrl`、`apiKeyEnv` 对应的环境变量；
- 看设置页里的朗读测试是否成功。

**一句话被切成很多段**

- 点按模式把 `asr.silenceMs` 调大；
- 或者改用按住说话。

**用户开口不能打断**

- `asr.echoReference` 默认关闭；桌面壳建议戴耳机；
- 检查浏览器麦克风是否启用了系统回声消除；
- 确认播放时红色停止按钮可用。

**端口/路由冲突**

- 改 `basePath`；
- 客户端会先请求固定路径 `/dsh-voice-api/config` 获取实际 `basePath`。

## 12. 隐私与许可

- 音频默认只在本机处理；ASR 使用本地 SenseVoice。
- Edge TTS 会把待朗读文本发给微软的语音服务；付费/本地 TTS 取决于你配置的服务。
- 插件不会把 API key 写进设置文件，只保存环境变量名。
- 本仓库是 `haoku123/dsh-voice` 的非官方桌面分支，许可证与上游署名见 [LICENSE](../LICENSE) 和 [DESKTOP-FORK.md](./DESKTOP-FORK.md)。

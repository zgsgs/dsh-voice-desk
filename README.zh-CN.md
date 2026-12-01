# dsh-voice-desk

[English](./README.md) | 简体中文

> **非官方桌面分支（二次开发）。** 本仓库是 [`haoku123/dsh-voice`](https://github.com/haoku123/dsh-voice) 0.8.2 的非官方桌面分支，针对 DeepSeek Harness 桌面壳（`dsh-app://`）做了适配：新增 `asr.silenceMs`、`asr.stopAfterSend`、`asr.echoReference`、`speech.*` 配置项，修掉了「同一回复每句念两遍」，加了朗读前清洗、逐句高亮（默认黄色 60%，可在设置里改颜色/透明度）与朗读中的网址/邮箱/本地路径过滤、英文整句跳过；摘要/简报不在此插件内；回复排版由 `@zgsgs/dsh-glance` 负责，本插件只朗读最终回复。逐条差异见 [docs/DESKTOP-FORK.md](./docs/DESKTOP-FORK.md)。

DeepSeek Harness（dsh）的**全双工语音插件**：说话 → 语音识别 → 模型流式回答 → 语音朗读，并且支持**开口即打断**（barge-in）。

```
说话 ──▶ SenseVoice 识别 ──▶ composer 草稿 / 提交 ──▶ 模型流式输出
                                                        │
        ◀── 浏览器 SSE 播放（MP3 + 字幕）◀── 分句 + Edge TTS 合成
```

## 特性

- **四种说话方式**：点按连续听写、长按发送键说话、按住空格说话（松手即发）、按 `⌃` 开/停听写。
- **视觉内容只读解释**：图片、表格、图表、流程图不直接朗读；只读生成端提供的 `title/alt/caption/summary`，表格行、URL、Mermaid 源码和“图片说明：”类标签都不会进入语音。自动朗读与重播共用同一份 `SpeechPlan`，详见 [docs/SPEECH-CONTRACT.md](./docs/SPEECH-CONTRACT.md)。
- **实时字幕**：长按期间浮层里持续显示"已说的内容"预览，松手后显示识别中状态，直到最终文本落地。
- **真正的语音打断**：检测到用户开口的瞬间，本地播放停止、host 合成队列清空（连正在合成的那一句一起丢弃）、正在运行的轮次被取消；被打断的轮次不会补读半句话。
- **回声消除**：使用页面自身的 TTS 播放作为参考信号，运行 NLMS 自适应回声消除器，避免外放时把助手自己的声音误判成用户开口。浏览器原生 `echoCancellation` 仅在没有参考信号时兜底。
- **中文原生 ASR**：host 端使用 [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)（Apache-2.0）运行 **SenseVoice**，原生输出简体中文，自带标点、ITN（数字/符号规范化）与 50+ 语种自动识别。
- **不阻塞模型流**：对 `llm/stream` 是无损 tap，每个 chunk 原样透传，分句与合成完全旁路进行。
- **模型缓存与断点续传**：模型文件通过 host 端缓存代理下载并落盘，支持 Range 与 `.part` 续传，也支持 HuggingFace 镜像。

## 开发管理

本分支按 `dsh-course-desk` 的流程管理：

- [docs/BUGS.md](./docs/BUGS.md)：缺陷台账（编号 / 定级 / 状态 / Issue）
- [docs/CHANGELOG.md](./docs/CHANGELOG.md)：版本变更
- [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md)：登记 → 分诊 → 门禁 → 提交 → 版本 → 闭环 → 复盘（执行版）
- [docs/workflow/WORKFLOW.md](./docs/workflow/WORKFLOW.md)：平台中立的流程母本（沿用课程工作台）
- [docs/workflow/ADAPT-DSH.md](./docs/workflow/ADAPT-DSH.md)：本仓库在 DSH 宿主的落地口径（工单/门禁/发版/重载）
- [docs/lessons-learned.md](./docs/lessons-learned.md)：可迁移的避坑清单
- [docs/DESKTOP-FORK.md](./docs/DESKTOP-FORK.md)：与上游的 11 条差异
- [docs/AI-INTEGRATION.md](./docs/AI-INTEGRATION.md)：给其他插件 AI 的接入规范
- [CONTRIBUTING.md](./CONTRIBUTING.md)：开发与 PR 检查清单
- [SECURITY.md](./SECURITY.md)：信任边界与私下报告方式

## 环境要求

- Node.js ≥ 22.19 或 ≥ 24（依赖 `node:zlib` 的 zstd API）
- dsh `0.1.0-rc.6` 或 `0.2.x`（插件的 `@deepseek-ai/dsh-web` peer 范围已覆盖两者）
- 一个可用的 dsh `web` profile
- 浏览器麦克风权限

## 安装

直接安装 npm 包：

```sh
npm install @zgsgs/dsh-voice-desk
```

完整安装、首次配置、日常使用和排障见 [docs/USAGE.md](./docs/USAGE.md)。

从源码开发时，干净 clone 应能直接构建：

```sh
npm ci
npm run build
npm test
```

打包安装到目标 profile：

```sh
npm pack
npm install --prefix <profile> ./zgsgs-dsh-voice-desk-<version>.tgz
```

`dsh-voice-desk` 的运行时依赖只有 `msedge-tts` 与 `sherpa-onnx`；通用口播引擎已内置在仓库的 `src/speech-engine.ts`，构建时打进 `lib/index.js`，不再依赖相邻仓库或单独的 npm 包。

然后在 profile 的 `dsh.profile.bundles` 中加入 `@zgsgs/dsh-voice-desk`，再启动：

```sh
dsh --profile web
```

首次使用时，host 会按需下载 SenseVoice 模型（数百 MB）到本地缓存；也可以提前预热：

```sh
npm run prefetch          # 默认访问 http://127.0.0.1:3080，需 dsh 正在运行
```

## 给其他插件接入

设置页的「外部插件朗读」卡片底部有一句可复制的接入提示。把这句话粘到对方插件的 AI 工具里，它会读取仓库中的 [`docs/AI-INTEGRATION.md`](./docs/AI-INTEGRATION.md)，按规范注册来源、调用 `autoSpeak` / `speak` 并运行测试。

插件侧只应在最终文本生成后调用朗读；原始模型流不会被 `dsh-voice` 自动朗读。

## 使用

| 操作 | 行为 |
| --- | --- |
| 点按麦克风 | 连续听写，VAD（RMS 能量）在尾部静音处自动断句 |
| **长按发送键**（或麦克风） | 按住即录音，松开发送，上滑取消 |
| **按住 `Space`**（默认，设置里可改） | 按住即录音，识别文字实时写进输入框，松开立即发送；快速点按仍是普通空格 |
| **按一下 `⌃`**（默认，设置里可改） | 开始听写，再按一次停止；停止后文字留在输入框，不自动发送 |

长按期间输入框上方会出现波形浮层：

- 波形来自麦克风实时电平（每 ~64ms 一帧）。
- 实时字幕是**预览**，不是最终结果；它不会写入草稿，松手后迟到的预览会被直接丢弃。
- 松手后浮层进入"识别中…"，直到最终识别结果返回才关闭；空结果或失败也会自动收尾，不会一直转圈。
- 上滑超过 80px 进入取消态，松手即丢弃本次录音。

键盘方式有额外的安全设计：长按阈值 600ms（指针是 260ms），并且按住期间按下任何其他键都会作废本次录音，保证慢速 `Ctrl+C` 不会被当成语音；切换窗口（`blur`）也会取消，避免麦克风一直开着。

## 工作原理

```
输入:  麦克风 ──RMS 端点检测──▶ POST /asr（原始 f32 PCM）
                                    │ 文本（SenseVoice，host 端）
                                    ▼
        composer 草稿 ──提交──▶ 模型流 ──llm/stream tap──▶ SentenceSegmenter
                                                              │
        浏览器 ◀── SSE /dsh-voice-api/stream ── TtsQueue（msedge-tts）◀──┘
                  （base64 MP3 帧 + 字幕文本）

打断:  语音前沿 ──▶ engine.skip() + POST /cancel（epoch +1）
                 + session.cancel()（仅当该会话有运行中的轮次）
```

几个关键设计：

- **host / client 分工**：识别在本机 host 完成，浏览器只负责采集、端点检测和 POST 原始 little-endian f32 PCM（16 kHz 单声道）。浏览器端不加载任何模型。
- **分句**：`SentenceSegmenter` 剥离 Markdown 后按中英文终止标点切句，遇到没有标点的长文本有安全阀；每个 chunk 仍然原样传给下游。
- **合成队列**：`TtsQueue` 按会话串行合成，`cancel()` 通过 epoch 机制同时丢弃排队中和正在合成的内容。
- **增量预览**：每次预览只上传"上次之后新增的音频"（用 `x-dsh-session` 关联），host 对每个会话只解码固定长度的滑动窗口（8s），所以长按再久，预览开销也不增长。超过 12s 停止预览。
- **长按绕过 VAD**：按住本身就是明确意图，所以按下到松开之间的所有音频都会保留；只有短于 250ms 的采集会被当作误触丢弃（时长在补尾垫之前测量）。

隐私边界：语音识别全部在本机 host 完成，音频不会上传到第三方；默认朗读使用微软 Edge TTS 在线合成（文本会发送到微软服务）。切换到 OpenAI 兼容服务后，朗读文本会发送到你自己配置的服务地址。

## 输入与回复模式

- **输入·按住说话**：长按麦克风按钮或发送键说话，松开发送；上滑取消（默认）。
- **输入·通话模式**：麦克风旁的电话图标就是开关，点一下开始聆听，回答播完自动继续；再点一次退出。开关状态记在本机（`localStorage`），`asr.callMode` 只是首次默认值。
- **回复·自动朗读**：`reply.mode: auto`（默认），语音或文字提问的每条回复都会朗读。
- **回复·被动朗读**：`reply.mode: manual`，宿主不自动出声；每条助手回复底部的动作栏多一个喇叭图标，点它朗读那条回复。

界面按钮统一为 28px 图标按钮，颜色/圆角/hover 走 `--dsw-alias-*` 令牌，与 DSH 官方动作栏（复制、分支、点赞）一致。

## 配置

在 dsh 的 bundle patch 中配置：

```yaml
- id: voice-desk
  name: '@zgsgs/dsh-voice-desk'
  config:
    basePath: /dsh-voice-api               # HTTP 路由前缀（/dsh-voice-api/config 始终可作为引导路径）
    enabled: true                          # 关闭后不再挂接 llm/stream
    voice: zh-CN-XiaoxiaoNeural            # 默认晓晓；设置页可换，最后一次合法选择落到 <profile>/data/dsh-voice/settings.json
    cacheDir: ~/.cache/dsh-voice/models    # 模型磁盘缓存目录
    reply:
      mode: auto                           # auto=每条回复自动朗读；manual=只点每条回复的播放图标

    # 输入两种模式：按住说话（长按麦克风/发送键）与通话模式（asr.callMode）
    speech:
      clean: true                          # 朗读前清洗 Markdown；表格/图片/图表默认跳过，只读说明
      english: read                        # 固定全部朗读；英文不再跳过，保证两端一致

    # TTS 后端：默认在线免费 Edge；也可接任意 OpenAI 兼容 /v1/audio/speech
    # （OpenAI 付费、Qwen3-TTS、CosyVoice 本地服务等）。
    tts:
      provider: edge                       # edge | openai-compatible
      baseUrl: ''                          # 例：http://127.0.0.1:8000/v1
      apiKeyEnv: OPENAI_API_KEY            # 只存环境变量名，不把密钥写进配置
      model: tts-1                         # 自定义服务的模型名
      voice: ''                            # 自定义服务的音色 ID；也可在设置页“服务音色”里改
      fallback: edge                       # 主服务失败时回退免费 Edge；none=不降级
      timeoutMs: 30000
    asr:
      model: csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17
      modelHost: https://huggingface.co    # 国内可改为 https://hf-mirror.com
      language: auto                       # auto | zh | en | ja | ko | yue
      useItn: true                         # 数字/符号规范化
      autoSend: false                      # 点按模式下识别完是否自动提交
      callMode: false                      # 通话模式：回答播完后自动重开麦克风
      mode: toggle                         # toggle | hold
```

快捷键不再走配置文件：默认 `Space` 按住说话、`Ctrl` 开/停听写，都在「设置 → 内置插件 → 语音回复」页里改，立即生效。同一页可换音色（只保留 4 个中英统一音色：晓晓/晓伊/云希/云健，默认晓晓；不再提供仅中文/仅英文音色）、调语速、音量与自动朗读；**音色、语速、音量、自动朗读全部由 host 统一保存到 `<profile>/data/dsh-voice/settings.json`，不写浏览器缓存**，所以桌面/手机读同一份，DSH 重启也不会回到默认。旧版 `dsh-voice:speech` 缓存与 `settings.json` 的 `mode` 字段不再读取；旧 settings.json 里已移除的音色会回退晓晓并重写。付费或本地 TTS 仍在 profile 的 `tts` 配置里接入；当 `provider` 为 `openai-compatible` 时，设置页会把“音色”换成“服务音色”输入框并显示当前 provider/model，输入后立即作用并把 `ttsVoice` 写进同一份 settings.json；`fallback: edge` 时另有“回退音色”，只影响 Edge 回退，不会把 `alloy` 之类的自定义 voice 发给 Edge。高亮支持「背景 / 绿字」两种样式：背景默认黄色 60%，可改颜色与透明度；绿字默认 `#7ee787`、背景透明，可改文字颜色，浅色主题自动压深。匹配限定在当前朗读的助手回复正文块内；真实 DSH 的正文和操作栏/费用 footer 都带 `data-chat-turn`，高亮从重播按钮反查同 turn 的 `assistant-step` 正文，不会标到 footer 或用户提示词。按 TTS 帧的 `sessionId + seq` 顺序前进；重复短词不会把高亮带到后文。朗读时手动滚动正文，自动跟随会暂停 4 秒，避免抢滚动条；连接建立后会预热中文语音通道，重复句与重播走本地缓存，不再重复合成。

## 表格、图片、图表怎么读

默认只读正文，不读表格行、图片本身、Mermaid / 图表代码。想让它读一段解释，用下面任一写法：

- 图片 hover / alt：`![2026 年销量趋势](chart.png "销量趋势：上半年平，下半年回升")`，优先读引号里的 title，其次读描述性 alt；`chart`、`image`、`图片` 这类通用 alt 会被跳过。
- 隐藏说明：在表格、图表或 Mermaid 代码块的**前一行**写 `<!-- dshv: 这张表对比 2021 和 2023 年销量，2023 年更高。 -->`，语音只读冒号后的说明。
- 可见说明：在目标块前或后一行写 `表格说明：...`、`图表说明：...`、`流程图说明：...`；有说明时只读说明，不读表格行/代码。
- 图片后置说明：图片下一行写 `图片说明：...`、`照片说明：...` 或 `图注：...`；图片自身没有描述性 title/alt 时读这段说明。
- 说明标签本身不读：`图片说明`、`表格说明`、`图表说明` 只作为排版标记，语音只读冒号后的解释。
- 视觉块已经有 title/caption 时，后面重复的 `图片说明：...` / `表格说明：...` 会被跳过，避免同一段解释读两遍。
- 没有说明的表格与图片直接跳过，不再尝试“最高/最低”式总结。
- 首次自动朗读与手动重播使用同一套规则：图片 title/alt、图表块 caption、表格说明都会读；表格行和图表代码本身不会读。

## HTTP API

| 路由 | 用途 |
| --- | --- |
| `GET /dsh-voice-api/stream` | SSE；`event: audio`，帧格式 `{sessionId, seq, text, audio(base64 MP3)}` |
| `POST /dsh-voice-api/asr` | 请求体为原始 little-endian f32 PCM；返回 `{text}`。带 `x-dsh-session` 时为增量预览 |
| `POST /dsh-voice-api/speak` | `{sessionId, text, raw?}`，按需朗读一条回复；有 `raw` 时按 Markdown 清洗后朗读（manual 模式与每条消息的播放图标走这里） |
| `POST /dsh-voice-api/cancel` | `{sessionId}`，清空该会话排队中与合成中的语音（epoch +1） |
| `GET /dsh-voice-api/config` | 返回前端所需的运行时配置 `{asr, reply, basePath}`；该路径固定，自定义 `basePath` 时客户端仍能靠它发现真实前缀 |
| `GET /dsh-voice-api/hf/*` | HuggingFace 模型缓存代理（落盘到 `cacheDir`，支持 Range / 续传） |
| `GET /dsh-voice-api/*` | 连通性探测：`{ok, name, enabled}` |

## 模型缓存

模型下载统一走 `/dsh-voice-api/hf` 缓存代理：

- 首次请求时从 `asr.modelHost` 拉取，同时镜像到 `cacheDir`（按 HF 仓库路径布局）。
- 支持 HTTP Range；中断后从 `.part` 文件续传。
- 之后的每次启动都直接读本地磁盘，不再联网。
- 国内网络把 `modelHost` 改成 `https://hf-mirror.com` 即可。

## 开发

```sh
npm install          # sherpa-onnx 是运行时依赖，必须安装
npm run build        # esbuild：lib/index.js（host）+ lib/client.js（浏览器）
npm test             # host 测试 + client 组件测试
npm run test:host    # segmenter / bargein / bargein-semantics / integration
npm run test:client  # vitest + jsdom
node verify-client.mjs   # 校验 client bundle 的注册、exports、slots
```

改完源码后记得重新 `npm run build`：host 测试直接 import `lib/*.js`。

## 常见问题

**麦克风没反应？**
界面会区分"权限被拒绝 / 找不到设备 / 被其他程序占用"。权限问题请在浏览器地址栏的站点权限里放行麦克风。

**识别很慢？**
首次使用需要下载并加载模型，之后会明显变快。建议先 `npm run prefetch`，并确认 `cacheDir` 可写。

**外放时助手会打断自己？**
插件已经用 TTS 播放作为参考信号做 NLMS 回声消除。若仍有误触发，可降低系统音量，或关闭 `noiseSuppression` / `autoGainControl` 不友好的音频驱动；耳机效果最好。

**`Ctrl` 热键与编辑器快捷键冲突？**
到「插件 → 语音回复」里把「开 / 停听写」改成 `Alt`、`F2` 等不常用的键；「按住说话」也可以改成 `F2` 等其他键。快捷键只在输入框内生效，`Ctrl+C` / `Ctrl+V` 不会被误判。

**模型下载失败？**
切换 `asr.modelHost` 为镜像源后重启 dsh；已下载的部分会从 `.part` 继续。

## 许可

[MIT](./LICENSE)

第三方组件：

- [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)（Apache-2.0）与 SenseVoice 模型
- [msedge-tts](https://www.npmjs.com/package/msedge-tts)（Edge TTS 在线合成）

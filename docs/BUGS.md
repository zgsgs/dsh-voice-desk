# 缺陷台账（Bug Tracker）

> 本仓库沿用 `dsh-course-desk` 的管理方式：每条缺陷一个编号 `BUG-xxx`，记录现象、复现、根因、定级、修复、回归与状态。
> 定级：**P0** 阻断安装/宿主崩溃；**P1** 主流程错误、结果不可信；**P2** 体验/健壮性；**P3** 噪音类问题。
> 状态：`待复现` → `已确认` → `修复中` → `已修复` → `已回归`。

## 定级口径

- 语音链路（收音、识别、提交、朗读、打断）出问题至少 **P1**：用户感知直接是"说不成话"。
- 宿主插件 import 失败、麦克风入口消失、回复被重复消费属于 **P1**。
- 断句节奏、提示语、边界兜底属于 **P2**；把非回复内容读出来属于 **P3**。

## 缺陷清单（0.8.2-desk.1 批次）

| 编号 | 标题 | 级别 | 模块 | 状态 | 发现版本 | 修复版本 | GitHub |
| --- | --- | --- | --- | --- | --- | --- | --- |
| BUG-001 | 助手回复每句朗读两遍（同一条回复被读两遍） | P1 | `src/index.ts` / `src/tts-queue.ts` | 已回归 | 0.8.2 | 0.8.2-desk.1 | #1 |
| BUG-002 | 停顿时长固定 2s，换气就被切段，一句话拆成多条消息 | P2 | `src/asr.ts` | 已回归 | 0.8.2 | 0.8.2-desk.1 | — |
| BUG-003 | 提交后麦克风继续收音，尾音被识别成第二条消息 | P2 | `src/client.tsx` | 已修复 | 0.8.2 | 0.8.2-desk.1 | — |
| BUG-004 | 桌面自定义协议下 ASR 二进制请求体不可靠，识别直接失败 | P1 | `src/asr.ts` / `src/index.ts` | 已修复（待桌面人工回归） | 0.8.2 | 0.8.2-desk.1 | — |
| BUG-005 | TTS 与麦克风分属不同 AudioContext，回声参考接线报错 | P2 | `src/asr.ts` | 已修复 | 0.8.2 | 0.8.2-desk.1 | — |
| BUG-006 | 宿主重启时 `/config` 一次失败，麦克风永久不可用 | P2 | `src/client.tsx` | 已回归 | 0.8.2 | 0.8.2-desk.1 | — |
| BUG-007 | 会话标题、上下文压缩、auto-review 也被朗读出来 | P3 | `src/index.ts` | 已回归 | 0.8.2 | 0.8.2-desk.1 | — |
| BUG-008 | 语音朗读原文含 Markdown 标记、表格整行照读、长回复念铺垫 | P2 | `src/speech.ts` / `src/index.ts` | 已回归 | 0.8.2 | 0.8.2-desk.2 | #2 |
| BUG-009 | 朗读仍念裸网址/邮箱/本地路径，英文按原文硬读 | P2 | `src/speech.ts` / `src/index.ts` | 已回归 | 0.8.2 | 0.8.2-desk.3 | #3 |
| BUG-010 | 默认 `english: skip` 把混排里的英文也删了，信息缺失 | P2 | `src/speech.ts` / `src/index.ts` | 已回归 | 0.8.2 | 0.8.2-desk.4 | #4 |
| BUG-011 | 纯英文静默、混排英文也用中文音色读 | P2 | `src/tts-queue.ts` / `src/index.ts` | 已回归 | 0.8.2 | 0.8.2-desk.5 | #5 |
| BUG-012 | 缺少通话模式与按条朗读：只能全自动朗读或全静音 | P2 | `src/client.tsx` / `src/index.ts` | 已回归 | 0.8.2 | 0.8.2-desk.6 | #6 |
| BUG-013 | 语音按钮视觉与 DSH 官方组件不一致；通话模式无就地开关 | P2 | `src/client.tsx` | 已回归 | 0.8.2 | 0.8.2-desk.7 | #7 |
| BUG-014 | 麦克风/通话/朗读图标为实心自绘，与官方听写细线图标不是一套语言 | P2 | `src/client.tsx` | 已回归 | 0.8.2 | 0.8.2-desk.8 | #8 |
| BUG-015 | 动作栏喇叭按钮违和；朗读时正文无法定位当前句子 | P2 | `src/client.tsx` / `src/highlight.ts` | 已回归 | 0.8.2 | 0.8.2-desk.9 | #9 |
| BUG-016 | 右下角悬浮框未移除；深色高亮弱；麦克风图标小于官方 | P2 | `src/client.tsx` / `src/highlight.ts` | 已回归 | 0.8.2 | 0.8.2-desk.10 | #10 |
| BUG-017 | 删悬浮框后按条朗读按钮消失；无人建立 SSE 导致自动朗读静默 | P1 | `src/client.tsx` | 已回归 | 0.8.2 | 0.8.2-desk.11 | #11 |
| BUG-018 | 三个图标按钮无悬停说明；朗读按钮取正文用错 block 字段导致无声 | P1 | `src/client.tsx` / `src/message-text.ts` | 已回归 | 0.8.2 | 0.8.2-desk.12 | #12 |

## 明细

### BUG-001 每句朗读两遍

- **现象**：语音模式下助手每说完一句会再念一遍，音色相同；聊天记录只有一条回复。
- **复现**：桌面 profile 启用插件 → 点麦克风说一句 → 外放听回复；或挂一个只收帧的 SSE 客户端观察 `/dsh-voice-api/stream`，同一句会收到两帧、`seq` 不同。
- **根因**：宿主的 `llm/stream` waterfall 把同一次模型流经同一监听器包了两层（每个运行时面注册一次），两条包装都读同一份 chunk 流、各自入队 → 每句合成两次。帧在服务端就成对，不是客户端播两遍。
- **修复**：`WeakSet` 记住已接管的请求对象，第二次进来直接透传；队列再按 `sessionId + 文本`（5s 窗口）兜底丢弃重复入队；客户端按文本 4s 去重做最后保险。
- **回归**：`test/duplicate-tap.test.mjs`（同句两次入队只合成一次，窗口外真实重复仍朗读）；`npm test` 全绿。
- **Issue**：[#1](https://github.com/zgsgs/dsh-voice/issues/1)（已评论关联提交 `d319c68` 并关闭）。

### BUG-002 断句太急

- **现象**：正常换气（约 2s 停顿）就被判成一句结束，草稿里出现半句，随后又被切成下一条消息。
- **根因**：`SILENCE_TIMEOUT_MS` 固定 2000ms。
- **修复**：新增 `asr.silenceMs`（500–10000，默认 3500），客户端从宿主配置读取；`z.number().min().max()`，不用 `.int()`（旧版 schemastery 不支持整数细化，会让整个宿主插件 import 失败）。
- **回归**：`src/asr.test.ts` 的断句/排队用例按 3.5s 口径更新并通过。

### BUG-003 提交后仍收音

- **现象**：说完自动提交后，麦克风还开着，停顿后的尾音被识别，排成第二条消息。
- **修复**：新增 `asr.stopAfterSend`（默认 true），提交后立刻 `engine.stop()`。

### BUG-004 二进制上传失败

- **现象**：桌面壳下 `/asr` 收到空/截断请求体，识别返回 400。
- **根因**：`dsh-app://` 自定义协议对二进制请求体支持不可靠。
- **修复**：客户端改发 `application/json` + base64 PCM（`pcmToBase64` 读取视图自身 offset/length，增量上传只带 delta），宿主同时兼容 JSON 与原始 PCM。

### BUG-005 跨 AudioContext 接线

- **现象**：开启回声参考时报 `cannot connect to an AudioNode belonging to a different audio context`。
- **修复**：新增 `asr.echoReference`（默认 false）；关闭时退回浏览器 `echoCancellation`，不再跨上下文接线。

### BUG-006 启动期配置失败

- **现象**：宿主刚重启、路由还没挂好时 `/config` 失败，麦克风一直不可用，只能重启应用。
- **修复**：`/config` 失败重试 10 次、每次 1s；首次失败仍即时在按钮上提示，后台重试成功后自动清除。

### BUG-007 辅助调用被朗读

- **现象**：新建会话时会念出标题，压缩/自动审查的文本也会被读。
- **修复**：`options.purpose !== undefined` 的请求直接跳过（`session-title` / `compaction` / `auto-review`）。

### BUG-014 图标与官方听写按钮不是一套语言

- **现象**：麦克风、通话、朗读三颗图标为实心自绘，官方听写是细线描边，并排违和。
- **修复**：统一为 24 网格 / 1.5px 描边 / 圆角端点，28px 按钮内 18px 图标；电话与喇叭同样改用细线路径。

### BUG-015 动作栏喇叭按钮与朗读定位

- **现象**：助手回复动作栏多出一颗喇叭图标，夹在复制/分支/重新生成之间；朗读时正文无指示，长回复不知道读到哪。
- **修复**：注销 `conversation.chat.assistant-actions` 的朗读按钮；播放音频帧时用 CSS Custom Highlight API 在回复正文里高亮当前句，读完/跳过/断开即清除；匹配忽略空白与大小写，并跳过插件自身浮层，避免误标。

### BUG-016 悬浮框 / 深色高亮 / 图标尺寸

- **现象**：右下角仍保留 voice ready 胶囊；深色主题下正文高亮几乎不可见；麦克风图标比官方听写小且淡。
- **修复**：删除 `shell.overlay` 面板与组件，点麦克风即静音并开始聆听；麦克风改 import 官方 `IconMicrophoneOutlineRegular`，颜色 `--dsw-alias-label-secondary`；高亮底色提升到 30%。

### BUG-017 按条朗读与 SSE 连接

- **现象**：移除悬浮面板后动作栏没有朗读按钮；自动朗读不再出声。
- **根因**：朗读按钮随面板一起删除；`/stream` SSE 原由面板组件在挂载时 `connect()`，面板删除后无人发起。
- **修复**：恢复 assistant-actions 朗读按钮，按音频帧把「正在朗读」映射到具体 messageId；`apply()` 自身建立 SSE 并在卸载时断开；朗读中按钮变强调色并播放声波动画，点击可停止。

### BUG-018 悬停说明与朗读静默

- **现象**：纯图标按钮没有说明；点朗读按钮没有声音也不进入动画。
- **根因**：未使用官方 `Tooltip`；取正文按 `type === 'text'`，而 DSH `AssistantBlock` 是 `kind: 'text'`，`messageText()` 返回空串，`toggleReplay` 直接返回。
- **修复**：三个按钮套官方 `Tooltip`；新增 `assistantText()` 按 `kind` 取文本并兼容旧 `type`；手动重播前清空帧去重窗口。

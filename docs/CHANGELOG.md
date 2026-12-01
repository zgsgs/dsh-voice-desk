# CHANGELOG

遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与 SemVer。版本号与 `package.json` 保持同步。

## [Unreleased]

## [0.10.0-desk.9] — 2026-12-01

### Added
- `docs/USAGE.md`：完整使用指南，覆盖 npm/tarball/源码安装、profile 接入、首次配置、四种听写手势、全部配置项、外部插件接入、HTTP API、升级卸载和排障。
- 中英文 README 增加 npm 安装命令与使用指南入口。

### Fixed
- 合并英文 README 中重复的 `## Install` 段落，避免 GitHub 页面出现两个安装章节。
- 将 `docs/USAGE.md` 加入 npm `files`，确保 npm 包内也带完整文档。

## [0.10.0-desk.8] — 2026-12-01

### Changed
- **公开身份统一**：仓库与 npm 包名改为 `dsh-voice-desk` / `@zgsgs/dsh-voice-desk`，bundle id 改为 `voice-desk`，避免与上游 `haoku123/dsh-voice` 混淆或同 profile 冲突。
- README 与 `docs/DESKTOP-FORK.md` 明确标注“非官方桌面分支”；`LICENSE` 保留上游 `haoku123` 版权并补充 `zgsgs` 的二次开发版权行。
- 包描述、`repository`、`homepage`、`bugs` 同步到公开仓库地址。
- 修正设置页「AI 接入复制卡」的 raw URL 与 `docs/workflow/ADAPT-DSH.md` 中的仓库地址，避免复制后仍指向旧的 `zgsgs/dsh-voice`。

### Security
- 升级 `vitest` 4.1.12、`vite` 8.4.0、`jsdom` 30.1.3、`esbuild` 0.28.2；覆盖 `zod` 4.6.7 与 `source-map-js` 1.3.0。`npm audit` 与 `npm audit --omit=dev` 均为 0 vulnerabilities。

## [0.10.0-desk.7] — 2026-12-01

### Changed
- **内置通用口播引擎**：把自研的 `@zgsgs/dsh-speech` 源码并入 `src/speech-engine.ts`，构建时打进 `lib/index.js`；删除 `file:../dsh-speech` devDependency，干净 clone 不再依赖相邻仓库。
- 对齐 `@deepseek-ai/cordis` / `dsh-web` / `dsh-llm` 的 peer 版本，`npm ci` 不带 `--legacy-peer-deps` 也能完成解析。
- 公开前清理：移除 `docs/__pycache__`，`.gitignore` 补 Python 缓存、`.env`、coverage；`docs/workflow/ADAPT-DSH.md` 去掉本机绝对路径与内部描述；`test/speech-plan.fixtures.json` 换成 20 组合成的 DSH 结构样本，不再保存真实会话内容。
- 更新 `msedge-tts` 到 `2.1.1`，并用 `overrides` 锁定 `axios@1.21.1` / `follow-redirects@1.16.3`；`npm audit --omit=dev` 归零。

### Added
- `docs/AI-INTEGRATION.md`：给外部插件 AI 的接入规范；设置页「外部插件朗读」增加一句可复制的接入提示和复制按钮。
- `CONTRIBUTING.md`、`SECURITY.md`；`package.json` 补 `repository / homepage / bugs / author / keywords / engines`。
- GitHub Actions CI：Node 22/24 上跑 `npm ci`、`npm run build`、`npm test`、`node verify-client.mjs`。

### Tests
- `client.test.tsx` 覆盖一键复制接入提示；`npm test` 全绿：host 21 组、client 114 例。
- 干净 clone 后 `npm ci && npm run build && npm test` 作为公开前门禁。

## [0.10.0-desk.6] — 2026-12-01

### Added
- **外部插件朗读服务**：`ctx.provide('dsh-voice', service)`，插件通过 `ctx.get('dsh-voice').register({id, name, version})` 取得 handle，再调用 `autoSpeak / speak / cancel / status / dispose`。注册后才出现在设置页。
- 设置页「外部插件朗读」卡片：列出已注册插件的名称、id、版本，并按插件启停；开关关闭后该插件的自动朗读和主动朗读都被跳过，主对话不受影响。
- 播放时输入框旁增加「停止朗读」按钮，调用 `engine.cancelAll()` 并通过 SSE `control` 广播全局取消。
- HTTP 兜底：`POST /dsh-voice-api/register`、`/speak` 支持 `source`、`/cancel` 支持 `{all, source, id, sessionId}`；`/config` 与 `/settings` 响应带 `sources`。
- `docs/VOICE-API.md` 记录同进程与跨进程接入契约。

### Changed
- **主对话自动朗读收窄**：只有 `/^session(?:-|$)/` 的 session 会被自动朗读；`dsh-course-desk-*`、`dsh-media-desk-*`、`mnemon-*` 等插件模型流原样透传，不再因为经过 `llm/stream` 就被读。
- `settings.json` 新增可选 `disabledSources: string[]`；未注册的 id 也保留关闭状态，插件卸载后重新注册仍然生效。
- 单插件开关从文字按钮改为明确的物理开关（track + knob），避免 DSH 深色主题下「开启」看起来像普通文本。

### Tests
- 新增 `test/external-sources.test.mjs`：服务提供、注册出现在 `/config`、Markdown 清洗并按句入队、重复请求去重、单插件关闭时 auto/manual 都返回 `disabled`、全局 autoRead 只影响 `autoSpeak`、`llm/stream` 只读主对话、HTTP register + speak。
- `client.test.tsx` 覆盖设置页来源列表、开关 POST `sources`、停止朗读按钮。
- 真实 DSH 桌面端验证：临时探针插件通过 `ctx.get('dsh-voice')` 注册成功，设置页出现「联调探针」，开关可关闭并写入 `disabledSources`，再次开启后移除；实机截图确认开关、文案与卡片布局。

## [0.10.0-desk.5] — 2026-11-30

### Fixed
- **真实 DSH 朗读高亮恢复**：真实 DOM 把助手正文和操作/费用 footer 都挂在 `[data-chat-turn]` 上，按钮所在的 turn 是 footer，旧逻辑只搜 footer 里的「本轮费用」而找不到正文。现在从重播按钮定位同一 turn 的 `data-chat-flow-kind="assistant-step"` 正文块，按 DOM 顺序搜索；不再把 footer、`turn-process` 状态或用户 bubble 当作朗读范围。
- 手动重播在按钮上写 `data-dshv-replay-message`，不再依赖真实 DOM 中不存在的 `data-chat-node-key`；自动朗读取最新一个重播按钮，同样定位到对应正文。
- 正文可能拆成多个 block，匹配改为支持多 root 的合并文本索引，跨 block 的句子也能连续高亮；背景 / 绿字两条绘制路径都恢复。

### Tests
- `highlight.test.ts` 新增真实 DSH footer 结构回归：正文是 footer 的兄弟节点；费用 footer、`turn-process` 状态都不得被高亮；自动朗读跟随最新重播按钮，正文拆分 block 时仍可命中。
- `npm run build`、`npm test` 全绿：host 19 组、client 111 例。
- 真实 DSH CDP 验证：背景模式 800ms 后出现内联高亮、`--dshv-highlight-color=#fbd723`；切到绿字后文字色为 `rgb(126, 231, 135)`，实机截图确认。

## [0.10.0-desk.4] — 2026-11-30

### Added
- **朗读高亮增加绿字模式**：设置页可在「背景 / 绿字」间切换。背景模式保留原黄色 60% 与颜色/透明度调节；绿字模式背景透明、文字默认 `#7ee787`，可单独改文字颜色。
- 两种模式的外观各自持久化；旧 `{color, opacity}` 本地记录按背景模式兼容读取。浅色主题下绿字自动压深，深色主题保持亮绿。
- CSS Custom Highlight API 与 DSH 桌面壳的内联 span 两条绘制路径都支持绿字，并补了 620px 以下的设置行纵向布局，避免窄屏横向溢出。

### Tests
- `highlight-settings.test.ts` 覆盖默认值、模式切换、文字色持久化与旧记录兼容；`client.test.tsx` 覆盖「背景 ↔ 绿字」切换与控件显隐。
- `npm run build`、`npm test` 全绿：host 19 组、client 109 例。
- 真实 `VoiceSettings` 组件 headless 视觉检查（800px / 390px CDP，深色与浅色）与真实结构绿字高亮回归截图。

## [0.10.0-desk.3] — 2026-11-30

### Fixed
- **朗读高亮不再跳到用户提示词**：搜索从整页 `document.body` 收窄到当前朗读的助手回复 `data-chat-turn`；自动朗读取最新 turn，单条重播按 `messageId` 定位对应 turn，找不到就不标，不回退整页。
- 始终跳过 `data-message-bubble` 的用户文本。图片 title 只存在于用户原始 Markdown、助手渲染区没有可见文字时，不再误标到提示词。
- 重播期间把 `messageId` 传给高亮匹配；播放结束、跳过、断开或序号回退时清除 pin 与顺序游标。

### Tests
- `highlight.test.ts` 新增两组回归：提示词独有的图片 title 不得被标；自动朗读只标最新 turn，单条重播只标对应 `messageId` 的旧 turn。
- `npm run build`、`npm test` 全绿：host 19 组、client 107 例。

## [0.10.0-desk.2] — 2026-11-30

### Fixed
- **朗读高亮不再跳到后文重复再弹回**：匹配从“每帧全局取最后一次出现”改为按 `sessionId + seq` 维护顺序游标，只在上一帧结束位置之后找下一句；重复短词、重复表头、前后文引用不再把高亮和视图带到别处。
- 新会话、序号回退、跳过、断开或播放结束时重置游标；普通帧间清空高亮只清 DOM，不丢顺序位置。
- 文本在重渲染后找不到顺序位置时只重锚一次，避免高亮卡在旧位置。

### Tests
- `highlight.test.ts` 新增重复短句回归：同一页有旧消息与后文重复时，高亮按“先给结论 → 第一处已发布 → 中间继续 → 第二处已发布”前进，并在每帧 `clearSpokenHighlight()` 后保持游标。
- `npm run build`、`npm test` 全绿：host 19 组、client 105 例。
- 真实布局 headless 回归：同一个重复文本样本中，高亮依次落在 `start → first → middle → second` 四个段落，滚动只向前。

## [0.10.0-desk.1] — 2026-11-30

### Changed
- 按“信息聚焦 + 语音回复”二插件设计收口：语音回复只朗读最终回复，不再等待 `dsh-brief` 产出的 VoiceBrief sidecar，也不再提供「内容来源：语音简报 / 朗读原文」切换。
- 删除 `speech.mode`、`brief.dir`、`brief.timeoutMs`、`brief.onMissing` 与 `/speak` 的 `source` 返回；旧 `settings.json` 里的 `mode` 字段忽略，音色/语速/音量/自动朗读继续保留。
- `tapStream` 回到单一路径：流式清洗、断句、入队；`finish` 后补尾，`aborted` 不补。

### Removed
- 移除 `@zgsgs/dsh-voice-contract`、`@zgsgs/dsh-brief` 的构建/测试依赖，以及 `external-brief`、`e2e-brief` 两组测试。
- 从 profile 设计中移除 `@zgsgs/dsh-brief` bundle；独立「语音简报」插件停用。

## [0.9.0-desk.1] — 2026-11-29

### Changed
- 删除 `brief.source` / `embedded` 过渡引擎；voice 只消费 `dsh-brief` 的 VoiceBrief sidecar，缺 sidecar 按 `onMissing` 处理。
- 删除插件内 1400 行重复 `speech.ts`、`buildVoiceBrief`、`tableRankingSpeech` 与 `brief-rules.zh.json`；通用 Markdown → 口播引擎改由 `@zgsgs/dsh-speech` 提供。
- `SpeechOptions` 不再承载 `mode`；voice 本地定义 `VoiceSpeechOptions`，共享引擎只负责“怎么读”。

### Removed
- 删除只服务 embedded 的两组测试；外部 sidecar / e2e / SpeechPlan / 流式测试全部保留。

### Build
- 运行时依赖只保留 `msedge-tts` 与 `sherpa-onnx`；`@zgsgs/dsh-speech`、`dsh-voice-contract`、`dsh-brief` 降为构建/测试期 devDependencies，构建产物自包含。

## [0.8.2-desk.39.5] — 2026-11-29

### Fixed

- **自定义 TTS 音色与设置页联动**：`tts.provider=openai-compatible` 时，设置页不再显示 4 个 Edge 音色，而是提供“服务音色”输入框；应用后立即更新队列并落盘 `settings.json`，重启后仍读回。设置页同时显示当前 provider/model，留空时明确提示会沿用晓晓、可能被服务端拒绝。
- **Edge 回退音色不再收到自定义 voice**：队列把 Edge 槽与自定义 provider voice 分开。自定义服务失败回退 Edge 时，Edge 收到的是 Edge 音色（默认晓晓），不再因收到 `alloy` 之类非 Edge voice 而二次失败。
- **切换服务音色清空音频缓存**：缓存键纳入 provider voice，`alloy → echo` 不会播放上一音色合成的音频。

### Tests

- 新增 `test/tts-fallback-voice.test.mjs`：主自定义服务失败后 Edge 回退使用 Edge 音色；运行时切换 provider voice 后，下句使用新 voice。
- `host.integration.test.mjs`：`POST /settings {ttsVoice:'alloy'}` 返回并持久化新 voice；host 重启且 profile `tts.voice` 为空时仍读回 alloy；主链路 fake TTS 收到的 voice 为 alloy。
- `voice-settings-store.test.mjs`：`ttsVoice` 可选字段、非空/空字符串 round-trip。
- `client.test.tsx`：自定义 provider 显示服务音色与 Edge 回退音色，不显示 Edge 主音色下拉；应用后 POST `{ttsVoice:'echo'}`。
- `npm run build`、`npm test`、`node verify-client.mjs` 全绿；720px 浅/深色与 390px 单列设置页布局截图核对无重叠/遮挡。

## [0.8.2-desk.39.4] — 2026-11-29

### Fixed

- **移除仅中文/仅英文音色**：设置页与 host 允许列表统一收窄到 4 个中英统一音色：晓晓（默认）、晓伊、云希、云健。云扬、Aria、Jenny、Guy 不再提供，避免用户选中后遇到另一种语言读不出或口音过重。
- **旧音色自动迁移**：`settings.json` 里若是已移除的云扬/Aria/Jenny/Guy，启动时回退晓晓并重写文件；非法音色 `POST /settings` 不改变当前值。
- 设置页移除“仅中文/仅英文”标签，只保留一条静态说明：“所有音色都支持中英混排；英文会带中文口音，但句间更连贯。”

### Tests

- 客户端：音色下拉固定 4 项，断言不再出现云扬/Aria/Jenny/Guy 与“仅中文/仅英文”。
- host：旧 `settings.json` 的 Aria 启动后回退晓晓并落盘修复；`POST /settings` 传入 Aria 保持当前晓伊不变。
- `npm run build`、`npm test`、`node verify-client.mjs` 全绿。

## [0.8.2-desk.39.3] — 2026-11-29

### Fixed

- **音色选择不再随 DSH 重启丢失**：host 新增 `VoiceSettingsStore`，把最近一次合法音色、语速、音量、自动朗读、内容来源写入 `<profile>/data/dsh-voice/settings.json`；启动时优先读取，损坏/版本不符/字段缺失则回退 profile 默认，不再回到晓晓。
- **其余朗读设置不再两端互相覆盖**：语速、音量、自动朗读、内容来源和音色一样由 host 唯一持有；客户端不再读写 `dsh-voice:speech` localStorage，也不再在连接时把本地旧值回推 host。桌面/手机先后修改时只由最后一次显式修改生效，重连只读 host。
- 写入采用临时文件 + `rename` 原子替换（权限 `0600`），JSON 带 `version: 1` 与 `updatedAt`；保存失败只记日志，当前运行仍生效，设置接口返回 `persisted: false`。

### Changed

- `POST /settings` 现在同时持久化 voice/rate/volume/autoRead/mode；非法音色仍被 allowlist 拦截并保持当前值。
- 移除客户端 `hasSavedSpeech` / `syncSavedSpeechSettings` 与旧 localStorage 读写路径；`speechSettings()` 只返回 host 采纳后的内存值。

### Tests

- 新增 `test/voice-settings-store.test.mjs`：缺失文件、原子保存、损坏 JSON、旧版本、字段缺失。
- `host.integration.test.mjs`：`/settings` 写入文件；第二次 `apply()` 模拟宿主重启后仍读回晓伊/1.15×/75%/manual/read。
- `client.test.tsx`：改语速/音量/自动朗读/内容来源不再写 localStorage；旧缓存不覆盖 host。
- `npm test` 客户端 103 例全绿；`node verify-client.mjs` 全绿。
- 真实 DSH：写晓伊/1.15×/75%/manual/read → 落盘 → 重启到新端口后 `/config` 仍为同一组值。

## [0.8.2-desk.39.2] — 2026-11-29

### Added

- **音色多选回归**：设置页恢复音色选择，默认 `zh-CN-XiaoxiaoNeural`；选项直接标注语言能力：`中英统一`（晓晓/晓伊/云希/云健）、`仅中文`（云扬）、`仅英文`（Aria/Jenny/Guy）。
- 选择器下方跟一条随选中音色变化的说明：中英统一可整段读混排、仅中文/仅英文在另一种语言上可能读不出或口音很重。

### Fixed

- 音色仍由 host 统一持有：切换时 `POST /settings { voice }` 即时生效，但客户端**不把 voice 写入 localStorage**，页面重连始终读 host，避免回到两端 last-writer-wins。
- `POST /settings` 对音色做 allowlist 校验，未知/旧值回落到晓晓；`voiceEn` 与 `auto` 仍不恢复，英文继续由同一个音色读。
- 客户端挂载时无条件 `adoptHostSpeech()`，旧的本地音色缓存不会再盖住 host。

### Tests

- `client.test.tsx`：8 个音色选项、默认晓晓、三种能力标签、切换只 POST 不落 localStorage；旧 localStorage 云希/auto/OpenAI 字段被忽略。
- `host.integration.test.mjs`：非法 profile 音色回落晓晓；`/settings` 接受 allowlist 内的晓伊，仍拒绝 `english: skip`。
- `npm test` 103 例全绿；`node verify-client.mjs` 全绿。

## [0.8.2-desk.39.1] — 2026-11-29

### Fixed

- **两端朗读音色不一致**：朗读设置原来按浏览器 localStorage 保存，并在每次连接时回推 host；桌面端/手机端各存一份，host 被最后连接的一端覆盖，中英混排还可能走 `voiceMode: auto` 切英文音色。
- host 现在在 `apply` 阶段强制 `voice = zh-CN-XiaoxiaoNeural`、`voiceMode = single`、`speech.english = read`，`POST /settings` 只接受语速、音量、自动朗读与内容模式，忽略 `voice / voiceEn / voiceMode / tts`；旧 profile 里的云希等值也会被归一化。
- 客户端 `SpeechSettings` 只保留语速/音量/自动朗读/内容模式，不再持久化或回推音色、英文音色、语音服务；旧 localStorage 里的 `voice / voiceEn / voiceMode / tts` 自动失效。
- 设置页移除多音色下拉、英文音色、语音服务、英文跳过；音色固定显示“晓晓 · 女声（中英统一）”。付费/本地 TTS 仍可在 profile 的 `tts` 配置里接入，不再暴露到日常设置页。

### Tests

- `client.test.tsx`：断言只显示固定晓晓、没有中英/英文/语音服务控件；旧 localStorage 的云希/auto/openai 字段被忽略。
- `host.integration.test.mjs`：传入云希与 `english: skip`，`/config` 和 `/settings` 仍返回晓晓 + `english: read`。
- `npm test` 102 例全绿；`node verify-client.mjs` 全绿。

## [0.8.2-desk.39] — 2026-11-28

### Changed

- **默认单音色**：新增 `voiceMode: single`（默认），中英混排不再按 CJK/Latin 切成两段、不再切换 `voice` / `voiceEn` 和 Edge engine；一个句子一个队列项，英文带中文口音可接受，换来句间更连贯。`voiceMode: auto` 保留旧双音色行为。
- **TTS provider 层**：`TtsQueue` 不再直接依赖 `MsEdgeTTS`，改为 `TtsProvider`。默认 `EdgeTtsProvider`（在线免费）；新增 `OpenAiTtsProvider`，可接任意 OpenAI 兼容 `POST /v1/audio/speech`（OpenAI 付费、Qwen3-TTS、CosyVoice 本地服务等）。
- 新增 `tts.provider / baseUrl / apiKeyEnv / model / voice / fallback / timeoutMs` 配置；密钥只从环境变量读取，不写入配置；主服务失败可按 `fallback: edge` 回退免费 Edge。
- 设置页增加“语音服务”（Edge 免费 / OpenAI 兼容付费或本地）与地址、模型、音色、Key 变量、失败回退；`POST /settings` 运行时即时切换 provider。
- `TtsQueue` 增加 `updateProviders` / `updateProviderVoice`；provider 音色与 Edge 音色分离，切换服务不会误改中英共用音色。

### Tests

- 新增 `test/single-voice.test.mjs`：中英混排只合成一次、只出一帧；改未使用的英文音色不关闭 provider。
- 新增 `test/tts-provider.test.mjs`：本地 HTTP `/v1/audio/speech` 请求体（model/input/voice/response_format/speed）与 Bearer；失效主 provider 自动走 fallback。
- `npm test`：host + vitest 102 例全绿；`node verify-client.mjs` 全绿。
- 真实 DSH：中英混排“这是中文，这是 English mixed sentence，数字 2026。”SSE 只有 `seq 0` 一帧（31968 bytes），无重复、无语言切换；本地 OpenAI 兼容假服务被真实调用，请求 `voice=test-voice`、`bytes=11232`；切回 Edge 后正常。

## [0.8.2-desk.38] — 2026-11-28

### Fixed

- **同一轮回复被朗读两次**：真实 DSH 下同一 `sessionId` 会收到两条相同的 `ctx.llm.stream`（同一轮、同一 `messages`、同文本），`TtsQueue` 因此 `enqueue` 两次，SSE 出现 `seq 0/1` 两帧。tap 层按 `sessionId + messages.length + 末条消息 id` 识别同一轮，2 秒内只朗读第一条，第二条仍完整透传给 agent；brief 模式再以 VoiceBrief `sourceHash` 作为第二道幂等键，同 session 5 秒内相同 `brief:<hash>` 只入队一次。不同末条 id、不同 hash、超过窗口、手动 `/speak` 重播均不受影响。

### Added

- `test/duplicate-stream.test.mjs`：同键只念一次、不同键正常念。

### Tests

- `npm test`：host + vitest 101 例全绿。
- `node verify-client.mjs` 全绿。
- 真机 DSH：发送“请只回复：墙是白色的”，SSE 只收到 `seq 0` 一帧（11232 bytes），重复帧消失。

## [0.8.2-desk.37] — 2026-11-28

### Changed

- **职责拆分**：`dsh-voice` 只负责怎么读；新增 `@zgsgs/dsh-brief` 负责读什么，通过 `@zgsgs/dsh-voice-contract` 的 VoiceBrief v1 sidecar 交换，不互相 import。
- `dsh-voice` 新增 `brief.source: external | embedded`，默认 `external`；`embedded` 只作为过渡兜底。
- `brief` 模式改为按 `sessionId + sourceHash` 读取 sidecar；读到就原样读 `say`，不再二次摘要。
- sidecar 缺失时 `brief.onMissing: read | skip`，默认 `read`；`read` 模式完全不受影响。
- `/speak` 同样先查 sidecar，手动重播与首播共用同一份 `say`。
- 设置页「回复内容」改为「内容来源」，选项仍为「语音简报 / 朗读原文」。
- `dsh-voice` 仍保留旧规则引擎，但只允许在 `source: embedded` 时使用；后续版本删除。

### Added

- `@zgsgs/dsh-voice-contract` 0.1.0：VoiceBrief v1 schema、content hash、原子 sidecar 读写、超时等待、清理。
- `@zgsgs/dsh-brief` 0.1.0：把现有选句/排名/图注引擎搬到生产端，完成一轮写一份 sidecar。
- 测试新增 `external-brief.test.mjs`、`e2e-brief.test.mjs`；`dsh-brief` 新增 15 组引擎回归与 8 组 host 用例。

### Tests

- `npm test`：host + vitest 101 例全绿。
- `node verify-client.mjs` 全绿。
- 设置页 mock 截图检查：三行对齐、文字无遮挡。

## [0.8.2-desk.36.2] — 2026-11-28

### Changed

- 语音简报的语言规则从 `speech.ts` 迁到 `src/brief-rules.zh.json`：结论/结果/提醒/下一步等 role 与权重、开场词、限制词、指标方向词、动作词、句数/字数预算都在数据文件里。
- `speech.ts` 只保留通用判断：句长、问句、数字、位置，以及按 role/weight 累加；不再内联中文关键词正则。
- 表格排名的播报模板也外置为 `table.rankLower / rankHigher / rankNeutral / item`。
- `build.mjs` 把规则 JSON 复制到 `lib/`，测试面直接读取；host bundle 在构建时内联。
- 后续新增语言只需增加 `brief-rules.<locale>.json`，不改打分逻辑。

### Tests

- 行为与 `.36.1` 保持一致；`test/voice-brief.test.mjs` 15 组全过，`npm test` 101 例全过，`node verify-client.mjs` 全绿。

## [0.8.2-desk.36.1] — 2026-11-28

### Fixed

- 语音简报不再机械取第一句。模型常用“好/收到/我先看看/语音插件现在是开着的”开场，旧逻辑会把寒暄当摘要，听起来没有实际内容；现在按句子打分选结论、结果、限制和下一步。
- “运行结果”这类词不再被误判成结论；`构建/测试/通过/提交/发布/完成` 等结果句加权。
- `35–40 分钟`、`4–6 元` 这类区间值不再参与表格排名，避免把区间左端当成绩、误报“最好的是打车”。
- 带点号标识符不再被句号切断：`speech.mode: brief` 只在后面跟空白/结尾时才断句。
- “不过/但是/还没/没有/未/失败/风险/限制”这类限制句强制保留，避免被后面的“注意/下一步”挤掉。
- 摘要最多 2 句 + 下一步，仍受 220 字与句读边界约束。

### Tests

- `test/voice-brief.test.mjs` 从 11 组扩到 15 组：寒暄开头、限制句保留、区间表格不排名、结果句不被注意句挤掉。
- `npm run build && npm test && node verify-client.mjs` 全绿：host 用例全过，vitest 101 例全过。

## [0.8.2-desk.36] — 2026-11-28

### Added

- 新增 `speech.mode: brief | read`，默认 `brief`；旧配置缺省时回退 `read`，不破坏已有 profile。
- `brief` 模式把整轮回复收成一条语音简报：结论 + 表格排名 + 图注 + 下一步，完整证据留在屏幕；`read` 保留原有逐句朗读。
- `tableRankingSpeech`：只对明确数值表做确定性排名。延迟/耗时/成本/错误/失败/内存/占用按越低越好；得分/准确/通过/成功/销量/营收/满意度按越高越好。
- `buildVoiceBrief`：支持生成端 `<!-- dshv-brief: ... -->` 覆盖；220 字上限；短回复直接保留；数字 bullet 视为证据不读，叙述性动作 bullet 最多两条。
- 设置页新增“回复内容：语音简报 / 朗读原文”，默认语音简报。
- 手动重播 `/speak` 增加 `raw` 字段，与自动播放共用 brief 入口。

### Fixed

- 统计表回复在 `cleanForSpeech` 为空或 ≤80 字时提前返回、排名丢失。
- 纯表格回复 brief 为空。
- 长回复数字 bullet 泄漏进 brief。
- “延迟/成本/错误率”等越低越好的指标，前三名按数值降序导致 `29、30、31` 反向排名。
- 图片 caption 与含“显示”的正文句未被判重，brief 重复朗读。

### Tests

- 新增 `test/voice-brief.test.mjs`：短回复、空输入、显式覆盖、统计表排名、纯表格、越高越好指标、数字 bullet、叙述 bullet、caption 去重、read/brief 分派、220 字上限。
- 新增 `test/voice-brief-host.test.mjs`：整轮只入队一条简报；`/speak` 带 raw 时手动重播恢复排名。
- `npm run build && npm test && node verify-client.mjs` 全绿：host 用例全过，vitest 101 例全过；设置页 mock 截图核对无遮挡。

## [0.8.2-desk.35.2] — 2026-11-28

### Changed

- 图片说明优先级改为 `title → 可见 caption（图片说明/figcaption）→ alt`；`alt` 只在没有可见说明时兜底，与“图片说明后置”的生成习惯一致。
- 新增 `test/speech-forms.fixtures.json` 与 `test/speech-forms.test.mjs`：49 种输出形态 × `1/2/4/8/16` 字符 delta，重播必须等于作者预期，首播必须等于重播。
- 覆盖：普通段落、标题、列表、任务列表、引用、行内代码、代码围栏、缩进代码、波浪线围栏、Mermaid、Vega、Markdown 表格前后置说明、HTML 表格（单行/多行）、图片 alt/title/前置/后置说明、`<figure>`（单行/多行）、引用式图片、HTML `<img>`、行内/引用式链接、裸链接、autolink、邮箱、脚注、HTML `<pre>/<svg>/<details>/<canvas>/<script>`、HTML 实体、块标记、隐藏说明、`<br>`、数学公式、JSON/diff/ASCII 围栏、音视频标签、行内 HTML、Emoji、分隔线、data URI/base64 图片。

### Fixed

- 首播补齐：缩进代码、HTML 表格/`<pre>/<svg>/<details>/<canvas>`、引用式图片/链接、脚注定义、HTML 实体、块标记、URL/邮箱尾部、水平分隔线、任务列表复选框。
- 首播与重播的图片优先级统一：图片行先暂存 `alt` 一行，下一条可见说明优先；前置说明/隐藏说明已读时不再重复读 `alt`。
- `npm run build && npm test && node verify-client.mjs` 全绿：host 用例全过，vitest 100 例全过。

## [0.8.2-desk.35.1] — 2026-11-28

### Fixed

- 首播仍把 Mermaid 围栏源码读出来：`SpeechStreamShaper.shape()` 先把开围栏的 ``` 当作 inline code 剥掉，后面的 `MarkdownStreamFilter` 看不到围栏，`mermaid`、`flowchart LR`、`A[开始] --> B[解析]` 进入 TTS。现在围栏状态前移到 shaper，开/闭围栏与围栏体直接丢弃；部分 ``` 会被 hold，不会再被 `stripInline` 吃掉。
- 新增 `1/2/3/4/8/16` 字符 delta 的自动朗读回归；此前只覆盖单字符，恰好绕过该问题。
- `npm run build && npm test && node verify-client.mjs` 全绿：host 用例全过，vitest 100 例全过。

## [0.8.2-desk.35] — 2026-11-27

### Changed

- 朗读主路径改为结构化 `SpeechPlan`：一条消息解析成“文本段 + 视觉段”，视觉段只携带 `speechText`，不再靠中文标签正则逐条剥字符串。
- 新增 `planFromMarkdown`、`buildSpeechPlan`、`renderSpeechPlan`；`cleanForSpeech` 与 `message-text.ts` 共用同一套计划，自动朗读和重播走同一份结构。
- Markdown 侧支持图片 `alt/title`、`<figure>/<figcaption>`、HTML table `<caption>`、GFM 表格、`visual` fence、旧式 `图片说明/表格说明/图表说明/流程图说明`。
- 视觉取词优先级固定：图片 `speechText → title → alt → caption → 跳过`；图表/流程图 `speechText → summary → caption → title/alt → 跳过`；表格 `speechText → summary → caption → 跳过`。
- 表格行、表头、分隔线、URL、Mermaid 源码、代码块不进入语音；表格摘要不由插件猜“最高/最低”，必须由生成端提供。
- 流式整形器补齐边界：逐字符切分时不再把 `![`、`图片说明`、`流程`、URL 尾部或链接 `com/test)` 读出来；表格后方的 `图表说明` 与表格自身说明不再误去重。
- 新增 [docs/SPEECH-CONTRACT.md](./SPEECH-CONTRACT.md)，明确生成端应把解释放在 `speechText/summary/title/caption/figcaption` 的哪一层。

### Tests

- 新增 `test/speech-plan.test.mjs` 与 `test/speech-plan.fixtures.json`：20 条真实 DSH `text` block（来自 `session.v4.jsonl.zstd`），覆盖表格、图片、Mermaid、长回复。
- 新增逐字符流式、重播一致性、原生视觉 block 优先级、`<figure>` caption 用例。
- `npm run build && npm test && node verify-client.mjs` 全绿：host 用例全过，vitest 100 例全过。

## [0.8.2-desk.34] — 2026-11-27

### Fixed

- 独立成块的 `图片说明：...`、`表格说明：...`、`图表说明：...` 只读冒号后的解释，不再把“图片说明”等标签读出来。
- DSH 把图片/表格与后置说明拆成两个 block 时，视觉块已有 title/caption 则丢弃下一条重复说明；视觉块没有说明时，后置说明仍会读。
- `visualCaption` 优先取 hover title，再取 alt，避免 `alt=趋势图` 但 `title=趋势图：下半年回升` 时丢掉有效说明。
- 首次自动朗读与重播继续共用同一套规则；自动路径在视觉块 caption 后设置“抑制下一条说明”，重播路径在 `assistantText` 中丢弃重复说明块。

### Tests

- 新增独立说明标签、视觉 title 优先、重复后置说明抑制、无 caption 时保留后置说明、流式/重播一致用例；全量 100 例 + host 用例通过。

## [0.8.2-desk.33] — 2026-11-27

### Changed

- 图片说明可以放在图片下一行：`图片说明：...`、`照片说明：...`、`图注：...` 都会读，且只读冒号后的内容。
- 表格说明同样支持放在表格后：`表格说明：...`，只读说明，不读表格行。
- 图片自身 title/alt 优先；没有描述性 title/alt 时才读后置图片说明。图片/表格说明与相邻视觉内容不再互相误配。
- 首次朗读和重播继续使用同一套说明解析规则；网址、图片、表格、代码块本身仍不直接读。

### Tests

- 新增图片后置说明、图片 title 优先、表格后置说明、前后说明去重、流式/重播一致性用例；全量 97 例 + host 用例通过。


## [0.8.2-desk.32] — 2026-11-27

### Changed

- 首次自动朗读与手动重播统一使用同一套视觉内容规则：表格、图片、图表、流程图只读说明，不读内容本身。
- 首次朗读改为按行整形：即使图片 Markdown 被 token 流切成几段，也会保留 title/alt 说明；表格行不会进入语音。
- 文本流中的图片/图表块在 `block-end` 时读取 caption；没有说明的视觉块静默跳过。
- 表格前有隐藏/可见说明时，表后说明不再重复。

### Tests

- 新增 `test/stream-visual.test.mjs`：自动朗读保留图片 title、跳过表格行、读取图表块 caption。
- 新增流式整形用例：图片跨 delta、表格说明去重；全量 97 例 + host 用例通过。

## [0.8.2-desk.31] — 2026-11-27

### Changed

- 朗读默认跳过表格行、图片、Mermaid/图表/流程图代码，不再把表格压成“最高/最低”句子。
- 图片优先读 Markdown title（hover），其次读描述性 alt；支持 HTML `<img alt/title>`；`chart`、`image`、`图片` 等通用 alt 跳过。
- 表格/图表/Mermaid 支持说明文字：前一行 `<!-- dshv: ... -->`，或前/后一行 `表格说明：`、`图表说明：`、`流程图说明：`。有说明只读说明，不读内容本身。
- `assistantText` 识别 `image`/`chart`/`diagram`/`figure` 块，按需读 caption，供重播使用。

### Tests

- 新增裸表格跳过、隐藏/可见说明、图片 title/alt、通用 alt、HTML img、Mermaid 说明、表后说明不重复等用例；全量 97 例通过。

## [0.8.2-desk.30] — 2026-11-27

### Added

- 设置页新增「朗读音色与节奏」：中文音色、英文音色、语速（0.70–1.30×）、音量（30–100%）、新回复自动朗读/手动播放、英文按原文/跳过。
- 宿主新增 `POST /settings`，运行中即时更新 TTS 音色、语速、音量、自动朗读与英文策略；`/config` 暴露当前值。
- 浏览器用 `dsh-voice:speech` 保存设置，宿主重启后连接时自动回推，避免设置丢失。

### Changed

- `TtsQueue` 支持运行时切换音色与 prosody；音色/语速/音量变化会关闭旧连接并清空音频缓存，避免旧参数缓存串音。
- 语速与音量进入缓存 key；不同参数不会命中同一段音频。

### Tests

- 新增设置页音色/语速/音量/自动朗读/英文跳过用例，以及 `/settings` 路由用例；全量 96 例通过。
- 浅色/深色设置页截图已肉眼检查：两列控件、滑块、数值、按钮无重叠，窄屏回落单列。

## [0.8.2-desk.29] — 2026-11-27

### Changed

- SSE 客户端连上时即预热中文 TTS 握手，减少第一次朗读的首句等待。
- 新增按“语言 + 文本”索引的 LRU 音频缓存（最多 32 条 / 12MB）；重复句、重播和 `/speak` 不再重复请求 Edge TTS。
- 缓存命中仍分配新的 `seq`，不影响客户端播放顺序；取消时先校验 epoch，不会把已取消的句子从缓存里补播出来。

### Tests

- 新增 `test/tts-cache.test.mjs`：同一句连发两次只合成一次，两帧音频一致、序号递增；全量门禁通过。

## [0.8.2-desk.28] — 2026-11-27

### Changed

- 朗读自动跟随增加“用户滚动意图”保护：检测到 `wheel` / `touchmove` 手动滚动后，4 秒内不再把正文拉回当前句；暂停结束或重新开始朗读后恢复。
- 停止、播完、断开时清理滚动监听，不在页面上残留全局事件。

### Tests

- 新增“手动滚动静音自动跟随、暂停结束后恢复”用例；全量 95 例，build 与 `verify-client` 通过。

## [0.8.2-desk.27] — 2026-11-27

### Changed

- 桌面壳没有 CSS Custom Highlight API 时，朗读高亮从 `position:fixed` 覆盖层改为正文内联 `<span>`：只包裹当前句覆盖的文本节点，随段落一起滚动，不再出现“浮动色块”。
- 默认高亮改为黄色、60% 不透明度；「插件 → 语音回复」设置新增颜色选择器与透明度滑块，修改立即生效，并可用「默认」恢复黄色 60%。
- 高亮样式统一走 `--dshv-highlight-color` / `--dshv-highlight-opacity` CSS 变量，CSS Highlight API 路径与内联 fallback 共用同一套外观。
- 移除已废弃的 `speech.mode` / `speech.read` 配置项（旧 profile 中的同名字段会被 Zod 忽略，不影响加载）。

### Fixed

- 朗读时滚动正文，高亮不再停在旧坐标；停止、播完、切句都会先拆掉旧包裹再定位新句子，正文文本保持不变。

### Tests

- 新增内联包裹、跨行内标记、切句清理与设置项用例；共 94 例，`verify-client` 3 个注册通过。

## [0.8.2-desk.26] — 2026-11-27

### Fixed

- 桌面壳没有 CSS Custom Highlight API 时，朗读高亮改由 `position:fixed` 覆盖层绘制：按当前句的 `Range.getClientRects()` 生成高亮矩形，不修改宿主文本节点。
- 覆盖层跟随 `requestAnimationFrame` 持续重绘，修掉平滑滚动、布局变化后高亮停留在旧坐标的问题；当前句完全在视口外时自动 `scrollIntoView` 滚到可视区。
- 播放结束、停止、跳过或断开时清除覆盖层与动画循环，不残留高亮。

### Tests

- 新增覆盖层兜底与离屏自动滚动回归用例，共 86 例；真机 CDP 验证高亮矩形与目标段落对齐，停止后覆盖层清除。

## [0.8.2-desk.25] — 2026-11-27

### Changed

- 摘要职责拆分：dsh-voice 不再生成、展示摘要，移除正文摘要卡与「读摘要 / 读全文」开关；摘要展示与摘要朗读交给独立插件。
- 自动朗读与手动喇叭统一朗读清洗后的完整原文，逐句高亮回到回复正文，避免「读的是摘要、高亮在摘要卡」的脱节。
- 保留通用 `/speak` 接口：未来摘要插件可把自己的摘要文本交给它朗读，不需要 dsh-voice 理解摘要。
- 删除 `reply-summary` 模块与抽取式摘要器；`speech.mode` / `speech.read` 仅作为旧配置兼容字段保留并忽略，`/read-mode` 路由移除。

## [0.8.2-desk.24] — 2026-11-26

### Fixed

- 语音结果为空或只有标点（`.` / `。`）时不再提交、不写入草稿，改为在输入框上方提示「未识别到任何语音，请再说一遍」。
- 实时预览同样过滤纯标点，避免说话过程中先闪一个句号再被最终结果覆盖。
- 持续听写/按住说话在宿主没有返回最终文本时也会给出同一提示，不再出现「录完像什么也没发生」。

## [0.8.2-desk.23] — 2026-11-26

### Added

- 输入框默认快捷键：按住 `Space` 说话，识别文字实时写进输入框，松开立即发送；快速点按仍输入普通空格。
- 默认 `Control`（Mac `⌃`）开/停听写：按一下开始，再按一下停止；停止后文字留在输入框，不自动发送。
- 「插件 → 语音回复」设置新增「快捷键」组：直接捕获下一个按键修改，支持恢复默认；两个快捷键不能重复，修改立即生效。

### Changed

- 快捷键只在输入框卡片内生效；`Ctrl+C` / `Ctrl+V` 等组合键通过 keyup + chord 检测排除，不会误开录音。
- 快捷键从 host `asr.hotkey` 迁到本地设置，配置文件不再决定输入手势。

## [0.8.2-desk.22] — 2026-11-26

### Changed

- 语音插件的麦克风与通话按钮从 `conversation.input.right` 迁到 single slot `conversation.input.activity`，接管原内置听写位置。
- 两个按钮合并为一个紧凑容器：**电话在左、麦克风在右**，间距 2px，保持 28px 图标节奏。
- 桌面 profile 移除 `@deepseek-ai/dsh-experimental-voice-input-bundle`，并删除失效的 `speech-to-text` 配置；输入区只保留一套语音入口。

## [0.8.2-desk.21] — 2026-11-26

### Changed

- 包名由上游 `@haoku123/dsh-voice` 改为自有 `@zgsgs/dsh-voice`，DSH「已安装插件」列表不再显示上游作者名；插件 id 仍为 `voice`，现有配置保留。
- 同步更新 build 注入 ID、`cordis.patch.yml` bundle name、`verify-client.mjs` 断言与安装文档；上游出处链接继续保留在 README/差异文档中。

## [0.8.2-desk.20] — 2026-11-26

### Changed

- 语音回复设置从独立 `settings.section` 导航页改为 `settings.plugins.tab`，融合进现有「插件」设置页，不再新增左侧设置项。
- 设置内容改为插件 tab 卡片：顶部一行说明 + 一张包含摘要开关、摘要位置、默认朗读内容的设置卡；去掉重复的大标题。
- 布局对齐官方插件页：760px 内容宽度、13px 说明、卡片边框与主题令牌，浅/深色一致。

## [0.8.2-desk.19] — 2026-11-26

### Added

- 新增“语音回复”设置页（`settings.section`）：回复摘要显示/关闭、摘要位置（正文上方/下方）、默认朗读内容（读摘要/读全文），修改立即生效并持久化。
- 摘要位置改为可配置：`above` 插在正文首段前，`below` 追加到正文末尾，分隔线方向随位置调整。

### Changed

- 恢复“每条长回复都有自己的摘要”，撤销 desk.18 的“仅最新一条”限制；旧回复滚动到时各自显示，互不堆积。
- 设置页排版对齐 DSH 官方设置区：16/24 标题、14/22 说明、720px 内容宽度，浅色/深色均走主题令牌。

## [0.8.2-desk.18] — 2026-11-26

### Fixed

- 同一条记录出现多个摘要：定位失败时不再退到“最后一条可见行”，只允许正文确实包含该回复的行承载；找不到就不渲染。
- 同一 messageId 在 DOM 中最多保留一张摘要，重新挂载时清掉旧 host。
- 摘要只跟随**最新一条** assistant 回复；旧回复不再铺摘要卡，避免整屏都是摘要。

## [0.8.2-desk.17] — 2026-11-26

### Changed

- 摘要不再是一张面板：去掉边框、底色和左侧色条，改为强调色正文，末尾一条 0.5px 分隔线，直接落在回复正文的文本列里、第一段之前。
- 定位不再依赖“turn tail 前一行”：按回复正文匹配到真正的内容行，插入 markdown body（root > body），避免长回合里被工具行/折叠推理挤到别处。
- 移除动作栏内联兜底；DOM 尚未就绪时短暂观察重试，避免卡片挤进图标行。

## [0.8.2-desk.16] — 2026-11-26

### Changed

- 输入区麦克风进入录音态时换成停止方块（`IconStopFillRegular`），红色底 + 呼吸环，`aria-label` 变为「停止听写」，一眼能看出点击会停止。
- 麦克风与通话图标的 `Tooltip` 加 `portal`，不再被输入栏裁切；提示文案随状态变化（空闲 / 听写中 / 转写中 / 通话开启）。
- 实时识别文字直接写入输入框（点击听写也生效）：以录音前的草稿为前缀，最终结果替换临时文本；取消或识别为空时恢复原草稿。

### 测试

- 新增 3 例客户端测试：录音态停止图标与 aria、临时文字写入/去重、取消恢复草稿。

## [0.8.2-desk.15] — 2026-11-26

### Fixed

- 「读全文」的自动朗读逐句流式入队前未清洗，会念出 `**`、反引号、网址等标记；现在每句都走 `speechForReply(..., mode:'stream')`，与手动 `/speak` 规则一致。

### 测试

- 新增 `test/read-full-clean.test.mjs`：全文流式路径不得泄漏 Markdown/网址/代码标记。

## [0.8.2-desk.14] — 2026-11-26

### Added

- 正文上方摘要卡：长回复（清洗后 ≥180 字）自动生成一段陈述性摘要，短回复不显示。
- 摘要卡内「读摘要 / 读全文」切换：手动朗读与自动朗读共用同一模式；选择通过 `/read-mode` 同步宿主，重启回落到 `speech.read`。
- `speech.read` 配置（`summary` 默认 / `full`）；旧 `speech.mode` 保留兼容但不再决定读什么。

### Changed

- 摘要与朗读文本同源（`replySummary`），卡片内容就是「读摘要」送进 TTS 的内容。
- 清理摘要尾部的“如果你还遇到…”类客套句。

### Tests

- 新增 `src/reply-summary.test.ts`（6 例）：长/短回复、数字保留、去链接/路径、空输入。
- `ReplySummary` 组件测试：渲染段落、切换模式、短回复不渲染。
- `/read-mode` 与 `/config` 的读取模式往返测试。

## [0.8.2-desk.13] — 2026-11-26

### Fixed

- 朗读无法停止：手动播放期间固定 messageId 状态，不再被逐帧匹配改到别的回复；第二次点击走停止分支。
- 停止时暂停并清空 `<audio>` 缓冲（`removeAttribute('src')` + `load()`），并按按钮自身 sessionId 取消宿主队列，避免尾部继续朗读。

### 测试

- 新增 `test/replay-toggle.test.mjs`：首点发 `/speak` 并进入朗读态；再点按 `sess-1` 取消并退出朗读态。

## [0.8.2-desk.12] — 2026-11-26

### Added

- 麦克风 / 通话 / 朗读三个图标按钮接入官方 `Tooltip`：悬停分别显示「语音输入：点击开始/停止，长按说话」「通话模式：开启后免按住，自动接着聆听」「朗读这条回复 / 停止朗读」。

### Fixed

- 朗读按钮取正文时误用 `block.type === 'text'`（DSH 实际为 `kind: 'text'`），文本恒为空导致点击不发 `/speak`、无动画：改用 `assistantText()` 并兼容旧字段。
- 手动重播前清空客户端 4s 帧去重窗口，刚自动读过的同句不会再次被丢弃。

### 测试

- 新增 `message-text` 3 例（kind/type/空块）；共 74 例。

## [0.8.2-desk.11] — 2026-11-26

### Added

- 恢复每条助手回复动作栏的朗读按钮（`conversation.chat.assistant-actions`）。
- 朗读中该按钮变强调色，两道声波做呼吸动画；自动朗读也会跟随到对应消息。
- 点击切换：未朗读 → 朗读这条；正在朗读 → 立即停止。

### Fixed

- 悬浮面板删除后无人建立 `/stream` SSE，自动朗读静默的回归：改由插件 `apply()` 连接并在卸载时断开。

### 测试

- 新增 ReplayButton 用例（验证朗读态与点击）；点麦克风静音用例保留；共 71 例。
- `npm run build` + `npm test` 全绿；`verify-client.mjs` 校验 mic + replay 两个 slot，且无 overlay。

## [0.8.2-desk.10] — 2026-11-26

### Changed

- 移除右下角常驻语音悬浮框（状态胶囊 / 字幕 / skip 按钮）；打断改为点麦克风立即静音并开始聆听，或直接开口触发 barge-in。
- 麦克风改用官方 `IconMicrophoneOutlineRegular`（运行时由 `@deepseek-ai/dsh-client-ui-primitives` 提供），颜色改为 `--dsw-alias-label-secondary`，与听写按钮同源同色。
- 通话图标按官方 28px / 18px 图标规格重绘，线宽与麦克风统一。

### Fixed

- 深色主题下正文高亮不清晰：底色透明度从 18% 提到 30%，暗色背景同样可见。

### 测试

- 客户端新增「点麦克风立即停止朗读」用例；移除悬浮框相关 4 例；共 69 例。
- `npm run build` + `npm test` 全绿；`verify-client.mjs` 通过（仅麦克风一个 slot）。

## [0.8.2-desk.9] — 2026-11-26

### Changed

- 移除每条助手回复动作栏里的喇叭按钮，动作栏恢复官方原貌（复制 / 分支 / 重新生成）。
- 朗读时在回复正文中高亮当前句：按音频帧逐句跟随，读完自动清除，跳过/打断立即消失。

### Added

- `src/highlight.ts`：CSS Custom Highlight API 实现，不修改宿主 DOM；空白/大小写不敏感匹配，可跨行内标签拼接 Range，并跳过插件自身浮层。

### 测试

- `src/highlight.test.ts` 10 例（跨节点匹配、重复句取最新、跳过浮层、生命周期）。
- `npm run build` + `npm test` 全绿：宿主 9 组 + 客户端 72 例；`verify-client.mjs` 两个 slot 注册项在。

## [0.8.2-desk.8] — 2026-11-26

### Changed

- 麦克风、通话开关、朗读喇叭统一改为官方听写同款细线图标：24 网格、1.5px 描边、圆角端点、无填充，按钮内 18px。
- 通话改用细线电话图标；朗读改用细线喇叭（含两道声波）；录音时压在发送键上的麦克风同步改为白色细线。

### 测试

- `npm run build` + `npm test` 全绿（宿主 9 组 + 客户端 62 例）。

## [0.8.2-desk.7] — 2026-11-26

### Added

- 麦克风旁的通话模式开关（电话图标）：开启即聆听，关闭即停止循环；状态写入 `localStorage`，`asr.callMode` 作为首次默认值。

### Changed

- 麦克风、通话开关、每条回复的喇叭按钮统一为 28px 图标按钮，颜色/圆角/hover 使用 `--dsw-alias-*` 令牌，与官方动作栏一致。
- 底部语音状态胶囊改用主题令牌，亮/暗主题都可读。
- 状态文案保留为视觉隐藏文本，供读屏与用例使用。

### 测试

- 客户端新增通话开关用例（点击开启→`engine.start`，再点关闭），共 62 例。

## [0.8.2-desk.6] — 2026-11-26

### Added

- `reply.mode`：`auto`（默认，每条回复自动朗读）/ `manual`（宿主静音，按条点播）。
- 每条助手回复底部的喇叭图标（`conversation.chat.assistant-actions`）：按 messageId 从 chat snapshot 取原文，经 `/speak` 清洗后朗读。
- `asr.callMode` 通话模式：回答播完或回合结束自动重开麦克风；手动停止麦克风即退出循环。
- `POST /speak`：`{sessionId, text}` 按需朗读，复用清洗与中英分音色队列。
- `test/reply-modes.test.mjs`：manual 模式 0 帧、`/speak` 清洗后出声、默认值校验。

### 文档

- README 增补「输入与回复模式」与 `/speak` 路由；DESKTOP-FORK 记录第 16/17 项差异。

## [0.8.2-desk.5] — 2026-11-26

### Added

- `voiceEn`（默认 `en-US-AriaNeural`）：英文音色，与中文 `voice` 分开。
- `splitByLanguage`：按脚本切分句子，中英文片段分别路由到对应音色；数字/标点随前一段。
- `test/mixed-voice.test.mjs`：混排切分、纯英文、数字归属、短英文词不切换。

### Changed

- `speech.english` 默认改为 `read`：纯英文回复也用英文音色正常朗读，不再静默。
- TTS 队列改为每个音色一条 `MsEdgeTTS` 连接（换音色不再触发重连）。
- 电话号码属于正常内容，继续朗读；网址/邮箱/本地路径仍移除。

## [0.8.2-desk.4] — 2026-11-26

### Changed

- `speech.english` 默认改为 `auto`：中英混排中英文都朗读；纯英文回复仍静默（中文音色硬读不可用）。
- 新增 `skip`（只念中文）与 `read`（全部照读）两个显式取值。

### 文档

- README、DESKTOP-FORK 同步 `english: auto`。

## [0.8.2-desk.3] — 2026-11-26

### Added

- `speech.english`：`skip`（默认）跳过英文整句，`read` 保持原样照读。
- 朗读前移除无协议头的裸域名/链接路径、邮箱、`git@` 地址、POSIX/Windows 本地路径。

### Changed

- 纯英文回复不再发声（避免中文音色逐词硬读）；中英混排只念中文句。

### 文档

- README、DESKTOP-FORK 配置块补充 `speech.english`。

## [0.8.2-desk.2] — 2026-11-26

### Added

- `speech` 配置组：`clean`（默认 true）、`mode`（`summary` / `stream`）、`maxChars`（180）、`maxSentences`（3）、`summarizeThreshold`（80）。
- `src/speech.ts`：朗读前清洗（Markdown 标记、链接、代码块、HTML、emoji→状态词）+ 表格转口语描述（说清哪一列最高/最低、对应哪一行）+ 长回复要点摘要（保留结论、数字、待办，丢弃寒暄与收尾客套）。
- `test/speech.test.mjs`：19 条断言覆盖清洗、表格、emoji、块级标记、摘要、短回复不摘要。

### Changed

- 默认 `speech.mode = summary`：整轮回复生成完再朗读摘要，短回复（≤80 字）仍原样朗读；要恢复逐句低延迟改成 `stream`。

### Known limitations

- `summary` 模式要等回复生成结束才开口，长回复首次出声会变晚。
- 摘要为规则抽取（无模型改写），极端结构（深层嵌套列表、超长单句）可能只保留结论句。
- 表格只读最高/最低行，不逐行念。

### 文档

- 引入 `docs/workflow/WORKFLOW.md` 母本与 `ADAPT-DSH.md` 适配层；`DEVELOPMENT.md` 改为执行版。

## [0.8.2-desk.1] — 2026-11-25

桌面版首个受管版本。基线：`haoku123/dsh-voice` 0.8.2（MIT）。

### Added

- `asr.silenceMs`：静音判停窗口可配（500–10000ms，默认 3500）。
- `asr.stopAfterSend`：提交后自动停麦，默认开启。
- `asr.echoReference`：是否用 TTS 播放作为 NLMS 回声参考，桌面端默认关闭。
- `scripts/link-builtin-model.mjs`：复用 DSH 内置语音输入已下载的 SenseVoice 模型。
- `docs/DESKTOP-FORK.md`、`docs/BUGS.md`、`docs/DEVELOPMENT.md`、`docs/lessons-learned.md`。
- `test/duplicate-tap.test.mjs`：重复朗读回归用例。

### Fixed

- BUG-001：同一模型流被 `llm/stream` 双层接管导致每句朗读两遍（`WeakSet` + 队列文本去重 + 客户端文本去重）。
- BUG-002：固定 2s 断句导致半句拆条。
- BUG-003：提交后麦克风继续收音。
- BUG-004：桌面协议下二进制 ASR 上传失败（改 JSON + base64）。
- BUG-005：TTS / 麦克风跨 AudioContext 接线报错。
- BUG-006：宿主启动期 `/config` 一次失败导致麦克风永久不可用（重试 10 次）。
- BUG-007：会话标题、压缩、auto-review 被朗读。

### Changed

- 播放引擎单实例；`skip()` 改为硬停（暂停 + 清队列 + `/cancel` + 断开 SSE 1.2s 后重连）。
- 仓库由「补丁 npm 产物」改为「源码分支」，profile 以 `link:` 安装本仓库。
- 版本标记为 `0.8.2-desk.1`，打标签 `v0.8.2-desk.1`。

### Known limitations

- 桌面端完整语音链路（点麦 → 识别 → 提交 → 朗读 → 打断）仍需每次发版前人工过一遍；自动化只覆盖宿主与客户端单测。
- 上游 0.8.2 的英文/多语识别沿用 SenseVoice 默认行为，未做单独调优。

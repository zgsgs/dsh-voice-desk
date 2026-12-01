# 桌面版分支说明（dsh desktop fork）

本仓库是 [`haoku123/dsh-voice`](https://github.com/haoku123/dsh-voice) 0.8.2 的**非官方桌面分支**，保留上游的 MIT 许可证与历史，用于 DSH 桌面版（`dsh-app://`）的二次开发。公开发布身份为 `dsh-voice-desk`（npm `@zgsgs/dsh-voice-desk`），与上游 `haoku123/dsh-voice` 明确区分。

## 与上游的差异

上游默认按「浏览器 + `dsh web`」环境设计，桌面版有三类硬约束：自定义协议下的请求体、TTS 与麦克风各自的 `AudioContext`、以及宿主插件会重启。下面这些改动都是为这三点服务的。

| # | 位置 | 改动 | 原因 |
| --- | --- | --- | --- |
| 1 | `src/asr.ts` | `/asr` 改发 JSON + base64 PCM，URL 用 `location.protocol//host` 拼接 | 桌面自定义协议对二进制请求体和 `location.origin` 都不可靠 |
| 2 | `src/index.ts` | `/asr` 同时接受 JSON 与原始 PCM | 保持与上游/网页端兼容 |
| 3 | `src/asr.ts` + `src/index.ts` | 静音判停可配置：`asr.silenceMs`（500–10000，默认 3500） | 上游固定 2s，换气就被切成半句 |
| 4 | `src/client.tsx` | `asr.stopAfterSend`（默认 true）：提交后立刻停麦 | 否则停顿后的尾音会被识别成第二条消息排队 |
| 5 | `src/index.ts` | 配置用 `z.number().min().max()`，不用 `.int()` | 插件宿主内置的旧版 schemastery 不支持整数细化，会让整个宿主插件导入失败 |
| 6 | `src/asr.ts` + `src/index.ts` | 回声参考改为 `asr.echoReference`（默认 false） | 桌面端 TTS 与麦克风不在同一个 AudioContext，跨上下文接线会报错；默认退回浏览器 AEC |
| 7 | `src/client.tsx` | `/config` 加载失败重试 10 次、每次 1s | 宿主重启时路由还没挂好，原来一次失败麦克风就永久不可用 |
| 8 | `src/client.tsx` | 播放引擎单实例 + 按 `sessionId + 文本`（4s 窗口）去重 | 同一句被两个 SSE / 两个模块实例重复播放 |
| 9 | `src/client.tsx` | `skip()` 硬停：暂停、清队列、调 `/cancel`、断开 SSE 1.2s 后重连 | 打断后不让旧回复继续读出来 |
| 10 | `src/index.ts` + `src/tts-queue.ts` | `llm/stream` 用 `WeakSet` 只接管一次；队列按 `sessionId + 文本`（5s 窗口）丢弃重复入队 | **真正的“每句念两遍”根因**：同一模型流被宿主包了两层，两次都进了 TTS |
| 11 | `src/index.ts` | `options.purpose !== undefined` 的请求不朗读 | 标题、上下文压缩、auto-review 是辅助调用，不该念出来 |
| 12 | `src/speech.ts` | 新增朗读前清洗：去 Markdown/链接/代码/emoji，表格转「列名 + 最高/最低」口语描述 | 原文朗读会把 `**`、`\|`、`---` 念出来，表格整行照读听不出重点 |
| 13 | `src/index.ts` | `speech.mode=summary`：整轮生成结束后摘要再入 TTS 队列；`stream` 保留逐句低延迟 | 长回复逐字念，寒暄与铺垫盖过结论 |
| 14 | `src/speech.ts` | 移除裸域名/邮箱/本地路径；`speech.english` 默认 auto：混排双语朗读、纯英文静默 | 中文音色硬读英文会串音，长链接逐字符念没有信息量 |
| 15 | `src/tts-queue.ts` | 早期按语言分音色：中英文实例各一条连接，混排按片段路由；**`.39.1` 起 host 强制 `voice = zh-CN-XiaoxiaoNeural` 且单音色，`auto` 已不可用** | 单音色读另一语言会串音；`setMetadata` 换音色会重连；真实听感像两个模型来回切 |
| 16 | `src/index.ts` / `src/client.tsx` | 新增 `reply.mode`（auto/manual）与 `POST /speak`；每条助手回复注册喇叭图标（`conversation.chat.assistant-actions`） | 用户要能按需朗读单条回复，而不是只能全自动或全静音 |
| 17 | `src/client.tsx` | 新增 `asr.callMode` 通话循环：播放结束/回合结束 → 自动重开麦克风，手动停止即退出 | 免手持连续对话 |
| 24 | `src/client.tsx` / `src/reply-summary.ts` / `src/index.ts` | 正文上方摘要卡 + 「摘要/全文」朗读切换；`speech.read` 与 `/read-mode` 同步宿主（desk.25 已移除，见第 34 行） | 摘要只在音频侧、用户看不到；长回复只能整段听 |
| 27 | `src/client.tsx` | 摘要严格匹配自身行、同 messageId 去重、仅最新回复展示 | 虚拟化后旧摘要堆到当前记录 |
| 28 | `src/client.tsx` | 摘要恢复按条显示（撤销仅最新限制），位置上/下可切换；新增 `settings.section` 语音回复设置页 | 旧回复也要有摘要，位置与朗读内容要能配置 |
| 29 | `src/client.tsx` | 语音回复设置改注册 `settings.plugins.tab`，融合进「插件」页；内容改为说明 + 设置卡 | 独立设置页太多，插件配置应集中 |
| 30 | `package.json` / `build.mjs` / `cordis.patch.yml` | 包名改为 `@zgsgs/dsh-voice`，同步 profile 依赖与验证断言 | 已安装列表显示上游作者，插件身份不清 |
| 31 | `src/client.tsx` | 语音控件迁到 `conversation.input.activity`，电话在左、麦克风在右；profile 移除内置 voice-input bundle | 输入区两个麦克风并存，内置按钮不可用 |
| 32 | `src/client.tsx` | 新增 Space 按住说话 / Ctrl 开停听写，设置页可改键；快捷键限定输入框，处理空格与组合键冲突 | 键盘输入缺少快捷手势，且不能自定义 |
| 33 | `src/client.tsx` | 空/纯标点识别结果不写草稿、不发送，显示中性提示；实时预览过滤纯标点 | 录音被吞、只发一个句号，用户不知道发生了什么 |
| 34 | `src/client.tsx` + `src/index.ts` | 移除摘要卡与「读摘要/读全文」；自动与手动朗读都读清洗后的完整原文；保留通用 `/speak` 供摘要插件调用 | 摘要压缩失真，读摘要时高亮落在摘要而非正文 |
| 40 | `src/speech.ts` / `src/message-text.ts` | 表格/图片/图表/Mermaid 默认跳过；有 title/alt、`<!-- dshv: ... -->` 或“表格说明”时只读说明；避免把表格压成难听的数据句 | 表格逐行朗读吃力；图片图表没有解释 |
| 41 | `src/speech.ts` / `src/index.ts` | `SpeechStreamShaper` 按行整形 token 流：图片跨 delta 仍读 title/alt；`block-end` 读取图表 caption；首次与重播同一套规则 | 第一次不读图片/图表说明，重播却读；两套行为不一致 |
| 42 | `src/speech.ts` | 图片/表格说明允许放在内容后一行；图片后置说明优先于通用 alt，表格后置说明只读冒号后内容；相邻图片/表格说明不误配 | 说明只能写在前面、带前缀朗读、被相邻块抢走 |
| 43 | `src/speech.ts` / `src/message-text.ts` / `src/index.ts` | 独立说明块去掉“图片说明/表格说明”标签；视觉块已有 title/caption 时抑制重复后置说明；`visualCaption` 先取 title 再取 alt | DSH 会把视觉块和说明拆成两个 block，标签被读出、有效 title 被通用 alt 盖住 |
| 44 | `src/speech.ts` / `src/message-text.ts` | 朗读主路径改为 `SpeechPlan`：Markdown/原生视觉块先解析成“文本段 + 视觉段”，视觉段只带 `speechText`；图片/图表/流程图/表格按固定优先级取解释，表格行、URL、Mermaid 源码不读；新增 [SPEECH-CONTRACT.md](./SPEECH-CONTRACT.md) 与 20 条真实 block fixtures | 中文标签正则越补越多、仍会被 token 边界绕过；需要结构而不是字符串补丁 |
| 46 | `src/speech.ts` / `src/index.ts` / `src/client.tsx` | 新增 `speech.mode: brief \| read`，默认 `brief`：整轮结束只入队一条语音简报（结论/表格排名/图注/下一步），`read` 保留逐句朗读；`tableRankingSpeech` 只对明确数值表排序；设置页可切换；`/speak` 带 `raw` 复用 brief | 盲听要听懂结论，不要听一大坨证据；统计类要讲最高/最低/最好/排序 |
| 45 | `src/speech.ts` | 代码围栏状态前移到 `SpeechStreamShaper`：开/闭 ``` 与围栏体直接丢弃，部分 ``` 会被 hold；修复首播把 Mermaid 源码读出来 | shaper 先 `stripInline` 剥掉反引号，后置段切器认不出围栏；单字符测试恰好绕过 |
| 39 | `src/client.tsx` / `src/index.ts` / `src/tts-queue.ts` | 设置页补齐音色、语速、音量、自动朗读、英文跳过；`POST /settings` 即时改运行时；本地保存设置并在重连时回推（`.39.3` 已改为 host 持久化，见第 50 行） | 朗读参数只能改 profile 文件，普通用户无法调 |
| 38 | `src/tts-queue.ts` / `src/index.ts` | SSE 连接预热中文 TTS；按“语言 + 文本”缓存 MP3（32 条 / 12MB LRU），重复句与重播不重复合成 | 首句要等握手；重复句反复请求 TTS |
| 37 | `src/highlight.ts` | 手动 `wheel` / `touchmove` 后 4 秒暂停自动跟随，避免朗读抢滚动条；停止/播完清理监听 | 用户回看前文时下一句又被拉回当前句 |
| 36 | `src/highlight.ts` / `src/highlight-settings.ts` / `src/client.tsx` | 高亮 fallback 改为正文内联 span，随段落滚动；默认黄色 60%，设置页可改颜色/透明度；CSS 变量统一 API 与内联路径 | 固定覆盖层滚动时像独立色块；高亮外观不可调 |
| 35 | `src/highlight.ts` / `src/client.tsx` | 高亮增加固定覆盖层兜底：按 `Range.getClientRects()` 绘矩形，rAF 跟随滚动重绘，离屏自动滚入视口；停止时清理（desk.27 已被第 36 行内联方案取代） | DSH 桌面壳没有 `CSS.Highlight`，旧路径永远不绘制；平滑滚动后坐标陈旧 |
| 26 | `src/client.tsx` | 摘要改为正文内强调色段落 + 分隔线；按正文匹配行并插入 markdown body | 面板式卡片位置错乱、挤进动作栏 |
| 25 | `src/client.tsx` | 录音态停止图标/红色激活态；输入区 Tooltip portal；临时识别写入输入框 | 录音无反馈、提示被裁切、识别结果只在浮层 |
| 24 | `src/index.ts` | 读全文流式逐句清洗后再入队 | 逐句 delta 直接进 TTS，念出 Markdown 标记 |
| 23 | `src/client.tsx` | 朗读按钮 pin 住自身消息；停止时卸载音频源并按点击 session 取消宿主队列 | 手动播放状态被自动匹配覆盖，二次点击停不下来 |
| 22 | `src/client.tsx` / `src/message-text.ts` | 图标按钮接官方 Tooltip；修复 AssistantBlock 取文本用错字段导致朗读按钮无声 | 图标无说明；点朗读无反应 |
| 21 | `src/client.tsx` | 恢复动作栏朗读按钮：朗读中强调色 + 声波呼吸动画，点击朗读/停止；apply() 自行连接 SSE | 面板删除后失去按条朗读与音频连接 |
| 20 | `src/client.tsx` | 删除 `shell.overlay` 悬浮面板；麦克风改用官方 `IconMicrophoneOutlineRegular`，颜色对齐 label-secondary；点麦克风先静音再聆听 | 右下角胶囊违和，图标与听写按钮不一致 |
| 19 | `src/client.tsx` / `src/highlight.ts` | 移除助手动作栏朗读按钮；改为播放时用 CSS Custom Highlight 高亮正文当前句 | 喇叭图标夹在官方动作栏里违和，用户要“读哪句看得见” |
| 48 | `src/tts-queue.ts` / `src/tts-provider.ts` | 抽出 `TtsProvider`：`EdgeTtsProvider` 默认免费，`OpenAiTtsProvider` 调任意 `/v1/audio/speech`；可串 fallback，主服务 429 时回退 Edge | 免费 Edge 无 SLA；付费/本地服务需要不改队列即可接入 |
| 47 | `src/index.ts` / `src/client.tsx` | 新增 `tts.*` 配置；`.39.1` 起设置页移除语音服务切换，provider 只在 profile 配置里接 | 中英切两套音色导致句间卡顿；换 TTS 只能改源码 |
| 49 | `src/index.ts` / `src/client.tsx` | 音色由 host 统一持有：客户端切换时 POST `{voice}` 但不写 localStorage，重连读 host；`.39.2` 恢复 8 个音色并标注中英统一/仅中文/仅英文，默认晓晓 | 两端 localStorage 各自回推，host last-writer-wins，桌面/手机听感不一致 |
| 50 | `src/index.ts` / `src/client.tsx` / `src/voice-settings-store.ts` | host 新增 `VoiceSettingsStore`：音色、语速、音量、自动朗读、内容来源统一写入 `<profile>/data/dsh-voice/settings.json`，原子替换；客户端完全移除 speech localStorage 与重连回推；启动优先读持久化值 | 音色只存在运行内存，DSH 重启回晓晓；其余设置仍两端各自存、连接时互相覆盖 |
| 51 | `src/index.ts` / `src/client.tsx` | 音色白名单收窄到 4 个中英统一音色（晓晓/晓伊/云希/云健）；移除云扬/Aria/Jenny/Guy 与“仅中文/仅英文”标签；旧 settings.json 回退晓晓并重写 | 仅中文/仅英文音色遇到另一种语言会读不出；运行时兜底会偷偷换音色、切句，体验更差 |
| 52 | `src/index.ts` / `src/client.tsx` / `src/tts-queue.ts` / `src/voice-settings-store.ts` | 自定义 TTS provider 时设置页显示“服务音色”输入框并持久化 `ttsVoice`；当前 provider/model 可见；Edge 回退音色与自定义 voice 分开，回退不再收到 `alloy` 之类非法 Edge voice | 自定义服务实际音色与设置页脱节；回退链路会在主服务失败时二次失败 |
| 18 | `src/client.tsx` | 麦克风/喇叭/通话按钮统一为 28px 图标按钮，走 `--dsw-alias-*` 令牌；麦克风旁加通话模式开关（本地记忆） | 自绘深色按钮与官方动作栏并列时违和，亮色主题更明显 |

## 配置

`~/.dsh/profiles/desktop/cordis.patch.yml`：

```yaml
- id: voice
  config:
    basePath: /dsh-voice-api
    enabled: true
    voice: zh-CN-XiaoxiaoNeural   # 默认；设置页可换，host 统一保存
    asr:
      modelHost: https://hf-mirror.com
      autoSend: true
      silenceMs: 3500
      stopAfterSend: true
      echoReference: false
      mode: toggle
      hotkey: Control
      callMode: false
    reply:
      mode: auto
    speech:
      clean: true
      english: read
    # 可选：接付费/本地 OpenAI 兼容 TTS；留空则仍用免费 Edge
    tts:
      provider: edge             # edge | openai-compatible
      baseUrl: ''
      apiKeyEnv: OPENAI_API_KEY  # 只读环境变量，不把 key 写进配置
      model: tts-1
      voice: ''
      fallback: edge
```

## 安装到本机 profile

```sh
cd ~/.dsh/profiles/desktop
npm install /path/to/dsh-voice      # 或 npm install git+ssh://git@github.com/....
```

插件 `package.json` 的 `dsh.bundle` 会让 DSH 在启动时加载 `lib/`；改完源码后先 `npm run build` 再重启 Harness。

首次使用可复用内置语音输入已下载的 SenseVoice 模型：

```sh
node scripts/link-builtin-model.mjs
```

## 0.10.0-desk.6

- `dsh-voice` 改为显式朗读服务：`ctx.provide('dsh-voice', service)`，外部插件 `ctx.get('dsh-voice').register()` 后才可朗读，设置页按插件启停。
- 主对话自动朗读只认 `/^session(?:-|$)/`；`dsh-course-desk-*`、`dsh-media-desk-*`、`mnemon-*` 的 `llm/stream` 原样透传，不再被自动朗读。
- 设置页「外部插件朗读」卡片列出名称、id、版本和独立开关；关闭同时屏蔽 `autoSpeak` 与 `speak`，状态持久化在 `disabledSources`。
- 播放时输入框旁出现「停止朗读」，调用 `cancelAll` 并通过 SSE `control` 广播取消。
- HTTP 兜底新增 `POST /register` 与带 `source` 的 `/speak`、`/cancel`；契约见 `docs/VOICE-API.md`。

## 0.10.0-desk.5

- 修复真实 DSH 朗读高亮完全失效：`[data-chat-turn]` 也挂在操作/费用 footer 上，正文在 footer 的前一个兄弟块。现在从重播按钮反查同 turn 的 `assistant-step` 正文块，不再搜索 footer。
- 重播按钮增加 `data-dshv-replay-message`，手动重播不再依赖真实 DOM 里不存在的 `data-chat-node-key`；自动朗读跟随最新重播按钮。
- 多 block 正文按 DOM 顺序合并索引，跨 block 的句子也能连续高亮；`turn-process` 状态和用户 bubble 始终跳过。

## 0.10.0-desk.4

- 朗读高亮增加「背景 / 绿字」模式：背景沿用黄色 60% 与透明度；绿字背景透明、默认 `#7ee787`，文字色独立持久化。
- `applyHighlightTheme()` 写入 `data-dshv-highlight-mode` 与 `--dshv-highlight-text-color`；Custom Highlight API 和内联 span 两条路径同时生效，浅色主题自动压深。
- 设置页增加模式分段按钮与文字色输入；620px 以下把设置行改为纵向，避免窄屏横向溢出。

## 0.10.0-desk.3

- 朗读高亮只在当前助手回复的 `data-chat-turn` 内搜索：自动朗读取最新 turn；单条重播按 `messageId` 找到对应 turn。
- 用户文本 `data-message-bubble` 始终排除。朗读句只在用户提示词的图片 title 里存在时不再误标，找不到就保持无高亮。
- 播放结束/跳过/断开/序号回退同时清除重播 pin 与顺序游标。

## 0.10.0-desk.2

- 朗读高亮按 `sessionId + seq` 顺序匹配：每帧只从上一帧结束位置向后找，不再对整页取 `lastIndexOf`；重复短词不会再跳到后文再弹回。
- 新会话、序号回退、跳过/断开/播放结束时重置游标；帧间清空只清视觉，不丢游标。
- 回归覆盖重复短句与真实滚动布局。

## 0.10.0-desk.1

- 二插件收口：`dsh-glance` 只排版，`dsh-voice` 只朗读最终回复；独立的 `dsh-brief` 不再进入 profile bundles。
- 删除 `speech.mode`、`brief.dir/timeoutMs/onMissing`、VoiceBrief sidecar 读取与「内容来源」设置。
- 删除 `@zgsgs/dsh-voice-contract` / `@zgsgs/dsh-brief` 依赖与 brief e2e 测试；旧 `settings.json` 的 `mode` 字段忽略，其余设置保留。

## 0.8.2-desk.37

- 职责拆分：`dsh-voice` 只读；`@zgsgs/dsh-brief` 负责选内容；中间走 `@zgsgs/dsh-voice-contract` 的 VoiceBrief v1 sidecar。
- 新增 `brief.source`（默认 `external`）、`brief.dir`、`brief.timeoutMs`、`brief.onMissing`。
- `brief` 模式按 `sessionId + sourceHash` 取 sidecar，读到 `say` 原样读；缺失按配置读全文或跳过。
- `0.9.0-desk.1` 已删除 `embedded` 与旧规则引擎；voice 只读 dsh-brief 的 sidecar。
- 设置页分组文案改为「内容来源」。

## 0.8.2-desk.36.2

- 简报语言规则现在只在 `dsh-brief/src/brief-rules.zh.json`，包含 role/权重、开场词、限制词、指标方向、动作词与播报模板。
- 通用口播规则在仓库内置的 `src/speech-engine.ts`，不内联中文简报关键词。
- 行为与 `.36.1` 一致；新增语言加 `brief-rules.<locale>.json`。

## 0.8.2-desk.36.1

- 简报选句从“第一句”改为按结论/结果/限制/下一步打分；寒暄开头不再单独成为摘要。
- 限制句（不过/但是/还没/没有/风险）强制保留；区间值不参与排名。
- 修正 `speech.mode: brief` 被句号切断的问题。
- `test/voice-brief.test.mjs` 扩到 15 组真实回复形态。

## 0.8.2-desk.36

- 新增 `speech.mode: brief | read`，默认 `brief`；设置页“回复内容”可切换。
- `brief` 整轮结束只入队一条语音简报：结论、表格排名、图注、下一步；数字证据留在屏幕。
- `tableRankingSpeech` 只对明确数值表做确定性排名，延迟/成本/错误率按越低越好，得分/销量按越高越好。
- `buildVoiceBrief` 支持 `<!-- dshv-brief: ... -->` 覆盖，220 字上限；手动重播 `/speak` 带 `raw`，与自动播放共用 brief。
- `test/voice-brief.test.mjs`：11 组 brief 回归；`npm test` 全绿。

## 0.8.2-desk.35.2

- 图片优先级：`title → 可见说明（图片说明/figcaption）→ alt`。
- `test/speech-forms.fixtures.json` + `test/speech-forms.test.mjs`：49 种输出形态 × `1/2/4/8/16` 字符 delta，首播=重播。

## 验证

```sh
npm install
npm run build
npm test          # 宿主集成 + 分句 + 重试/打断 + 客户端组件测试
```

桌面端的语音链路（点麦克风 → 识别 → 提交 → 朗读）需要在 Harness 里人工过一遍：外放时确认助手朗读只念一遍、开口能打断、说完 3.5s 自动提交后麦克风自动停止。

## 同步上游

```sh
git remote add upstream https://github.com/haoku123/dsh-voice.git
git fetch upstream
git rebase upstream/main   # 或按需 cherry-pick
```

改动集中在 `src/{index,client,asr,tts-queue}.ts(x)`，上游若重构了这几处，按上表的意图重新落一遍即可。

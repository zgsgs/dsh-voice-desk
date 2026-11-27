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
| BUG-019 | 朗读播放中再次点击无法停止，音频继续 | P1 | `src/client.tsx` | 已回归 | 0.8.2 | 0.8.2-desk.13 | #13 |
| BUG-020 | 读全文流式朗读泄漏 Markdown 标记与网址 | P1 | `src/index.ts` | 已回归 | 0.8.2 | 0.8.2-desk.15 | #15 |
| BUG-021 | 录音态图标无变化、输入区 Tooltip 被裁切、实时识别不进输入框 | P1 | `src/client.tsx` | 已回归 | 0.8.2 | 0.8.2-desk.16 | #16 |
| BUG-022 | 摘要面板位置错乱、样式像独立面板 | P1 | `src/client.tsx` | 已回归 | 0.8.2 | 0.8.2-desk.17 | #17 |
| BUG-023 | 同一条记录堆出 4 个摘要 | P1 | `src/client.tsx` | 已回归 | 0.8.2 | 0.8.2-desk.18 | #18 |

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

### BUG-019 朗读无法停止

- **现象**：点朗读能播，播放中再点不停止，仍继续读完。
- **根因**：手动朗读的激活状态被逐帧文本匹配覆盖到别的 messageId，第二次点击落入“开始朗读”；停止只按帧里的旧 sessionId 取消，且未清掉 `<audio>` 缓冲。
- **修复**：手动播放 pin 住自己的 messageId；第二次点击暂停并卸载音频源、按点击的 sessionId 追加 `/cancel`、清除高亮与动画。

### BUG-020 读全文流式朗读未清洗

- **现象**：选择「读全文」后自动朗读会念 `**`、反引号、链接。
- **根因**：流式分支把 `text-delta` 切句后直接 `queue.enqueue`，绕过了清洗。
- **修复**：抽出 `speakPiece`，每句先 `speechForReply(..., mode:'stream')` 再入队。

### BUG-021 录音态与输入区反馈缺失

- **现象**：录音时麦克风图标不变、看不出模式；两个图标无可见悬停说明；实时识别只在长按浮层出现。
- **根因**：录音态仅改颜色/透明度；`Tooltip` 未加 `portal` 被输入栏裁切；临时文本订阅只绑定长按 `holding`。
- **修复**：录音态换 `IconStopFillRegular` + 红色底/呼吸环；Tooltip 全部加 `portal`；订阅改为 `holding || recording`，临时文本以基线草稿拼接写入 `setDraft`，最终结果替换、取消恢复。

### BUG-022 摘要位置与面板样式

- **现象**：摘要卡是带边框/底色的独立面板，位置偏离正文，长回合里甚至挤进动作栏，没法看。
- **根因**：按“turn tail 的前一行”猜内容行，遇到工具/推理组会猜错；定位失败时回退为动作栏内联卡片。
- **修复**：按回复正文文本匹配真实内容行，插入该行 markdown body 的首位；失败时短暂 MutationObserver 重试；样式改为强调色正文 + 细分隔线，无面板。

### BUG-023 一条记录多个摘要

- **现象**：同一条记录里出现 4 个摘要，堆在一起。
- **根因**：定位失败时兜底到最后一条可见 assistant-step 行，旧消息摘要被堆到当前回复；同 messageId 缺去重；历史长回复全部生成摘要。
- **修复**：删除跨行兜底（找不到就不渲染）；按 messageId 去重；摘要仅展示最新一条 assistant 回复。

### BUG-024 摘要不按条、位置固定且缺少设置页

- **现象**：旧回复没有摘要，只有最新一条显示；摘要位置固定上方；设置里找不到语音回复相关入口。
- **根因**：desk.18 为压制堆叠加了“仅最新回复”闸门；摘要位置写死在 `insertBefore(firstChild)`；插件没有任何 `settings.section` 注册。
- **修复**：移除 latest 闸门，按 messageId 各自生成、各自定位（严格匹配自身正文，找不到不渲染）；新增 `summaryPosition`（above/below）与 `summaryEnabled` 持久化状态；新增“语音回复”设置页，提供显示开关、位置切换、默认朗读内容。
- **回归**：91 例测试（client 54），新增“摘要可放正文下方”“设置页即时生效”用例；`node verify-client.mjs` 断言 4 个注册（含 `settings.section:voice-reply`）。

### BUG-025 语音回复设置独立成页，未融合进插件面板

- **现象**：设置侧栏多出一个独立「语音回复」页，插件设置分散成多个面板。
- **调查**：DS Bot 是接管 `sidebar.settings` 整个设置壳并自建子页，同时把单行开关注入 `settings.general.item`；它不是把面板塞进官方页面。普通插件官方推荐的合并点是 `settings.plugins.tab`，挂在「插件」设置页内。
- **修复**：撤销 `settings.section:voice-reply`，注册 `settings.plugins.tab:voice-reply`；内容改为说明 + 单张设置卡，去掉页内大标题。
- **回归**：91 例测试全绿；`node verify-client.mjs` 断言注册为 `settings.plugins.tab:voice-reply`，共 4 个注册。

### BUG-026 插件列表仍显示上游包名

- **现象**：DSH 已安装列表显示 `@haoku123/dsh-voice`，容易误以为装的是上游版本。
- **根因**：列表展示 package.json 的 `name`；为保证兼容一直沿用上游包名，与代码来源无关。
- **修复**：包名改为 `@zgsgs/dsh-voice`，同步 build 注入 ID、bundle patch、verify 断言、README 配置片段与 ADAPT 文档；桌面 profile 依赖与 bundles 改为新名并重装，插件 id 仍为 `voice`。
- **回归**：91 例测试全绿；`verify-client` 注册 ID 为 `@zgsgs/dsh-voice`，4 个 slot 通过；profile 软链指向本地仓库。

### BUG-027 输入区两套麦克风并存

- **现象**：内置「语音输入」占用左侧 activity 槽，dsh-voice 占用右侧 right 槽；出现两个麦克风，内置那个还常因 provider 配置错误不可用。
- **根因**：两个插件各自注册不同输入槽；内置 `defaultProvider: deepseek-asr` 在当前安装不存在，导致哑按钮。
- **修复**：profile 移除内置 voice-input bundle 与 speech-to-text 配置；dsh-voice 改注册 `conversation.input.activity`（single），电话在左、麦克风在右。
- **回归**：91 例测试全绿；verify 注册为 `conversation.input.activity`，4 个注册通过；重启后输入区仅一套语音入口。

### BUG-028 Space 快捷键与普通空格 / Ctrl 组合键冲突

- **现象**：按住 Space 说话会吞掉普通空格；裸 Ctrl 若在 keydown 立即切换，会把 `Ctrl+C` 当成开录音。
- **修复**：Space 走 300ms 长按定时器，快速 keyup 时补回一个空格；Ctrl 只在无其他按键的 keyup 上切换，组合键标记 chord 后作废；快捷键作用域限定在 `[data-composer-card]`。
- **回归**：95 例测试全绿，覆盖 Space 长按发送、快速空格、Ctrl 开停、Ctrl+C、改键、同键冲突与设置页捕获。

### BUG-029 无有效识别结果仍提交 / 无反馈

- **现象**：录音里没有有效语音时只恢复草稿，用户看不到任何反馈；识别结果只有 `.` / `。` 时仍按正常文本提交。
- **根因**：`onSegment` 只判断 `trim()` 是否为空，纯标点通过；空结果路径静默恢复，没有提示。
- **修复**：新增 `hasSpeechText`（至少一个 Unicode 字母或数字）；空/纯标点结果不写草稿、不触发 `submit`，并显示 3.2s 中性提示；实时预览同样过滤纯标点；按住/开停两条收尾路径都覆盖。
- **回归**：97 例测试全绿，新增「纯标点不发送」「无最终回调给提示」「Ctrl 停止无语音给提示」。

### BUG-030 读摘要导致高亮与正文脱节

- **现象**：选择「读摘要」时，逐句高亮落在摘要卡上；摘要又是抽取式压缩，用户无法把朗读内容对应回真实回复。
- **根因**：摘要与朗读文本同源（`replySummary`），摘要卡与正文都在 `document.body` 内，`findSpokenRange` 命中摘要文本。
- **修复**：职责拆分，语音插件不再生成/展示摘要，也不再提供读摘要开关；自动朗读与手动朗读统一读清洗后的完整原文，逐句高亮落在正文。摘要插件后续可调用通用 `/speak` 朗读自己的摘要。
- **回归**：84 例测试全绿；长回复按全文送入 `/speak`，`/read-mode` 与摘要组件已移除。

### BUG-031 桌面壳无 Highlight API，朗读高亮完全不显示

- **现象**：点击朗读后能听到声音，但正文没有任何高亮；`::highlight(dshv-speaking)` 规则存在也不生效。
- **根因**：DSH 桌面 Electron 中 `CSS.Highlight` 与 `CSS.highlights` 均不存在；旧实现只走 CSS Custom Highlight API，API 缺失时直接返回 false，从未绘制。另有一层问题：当前句在视口外，或平滑滚动后覆盖层坐标陈旧，即使绘制也看不见。
- **修复**：保留 API 路径，同时新增 `#dshv-speaking-overlay` 固定定位覆盖层，按 `Range.getClientRects()` 绘制矩形；用 `requestAnimationFrame` 跟随滚动与布局变化持续重绘；完全离屏时 `scrollIntoView({block:'center'})`；停止/结束/断开统一清除覆盖层与循环。
- **回归**：86 例测试全绿，新增 fallback overlay 与离屏滚动用例；真机 CDP 确认 `CSS.Highlight=false` 时覆盖层矩形与目标段落对齐，截图可见蓝色句级高亮，停止后覆盖层为 0。

### BUG-032 朗读高亮像浮动色块，滚动不跟正文；颜色不可调

- **现象**：朗读时高亮是一个独立矩形层，滚动正文后色块与文字脱节；默认蓝色，用户希望黄色 60% 且可改颜色/透明度。
- **根因**：桌面壳没有 CSS Highlight API，desk.26 的 fallback 用 `position:fixed` 覆盖层按 `getClientRects()` 画框；框是固定定位，滚动/虚拟列表变化后容易显得像独立 demo，且外观写死。
- **修复**：fallback 改为内联包裹当前句覆盖的文本节点（`span[data-dshv="speaking-inline"]`），高亮随段落滚动；切句前先拆旧包裹再重新匹配；颜色与透明度存 localStorage，经 CSS 变量同时供 API 与内联路径使用；设置页新增颜色选择器和 10–90% 滑块。
- **回归**：94 例测试全绿，新增内联包裹/跨标记/切句清理/设置用例；真机 DSH 确认 `CSS.Highlight=false` 时生成内联 span，计算背景为 `color(srgb 1 0.831372 0 / 0.6)`（黄色 60%），停止后 span 为 0；设置页浅色截图核对无重叠。

### BUG-033 朗读自动跟随抢滚动条

- **现象**：用户手动滚回看前文，下一句开始时正文又被自动拉回当前句，无法自由回看。
- **根因**：`revealRange` 只判断当前句是否离屏，没有区分离屏是“自然播放推进”还是“用户主动滚动”。
- **修复**：监听 `wheel` / `touchmove`，手动滚动后 4 秒内暂停自动跟随；暂停结束或重新开始朗读恢复；停止/播完/断开移除监听。内联与 CSS Highlight 两条路径共用。
- **回归**：95 例测试全绿，新增 wheel 暂停与恢复用例。

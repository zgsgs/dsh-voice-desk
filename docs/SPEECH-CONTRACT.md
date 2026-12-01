# DSH Voice 朗读契约

> 状态：`0.10.0-desk.1` 起只保留两个插件——`@zgsgs/dsh-glance` 负责把回复排版成易读格式，`@zgsgs/dsh-voice-desk` 负责朗读最终回复与语音输入。独立的 `@zgsgs/dsh-brief` 已停用，不再有 VoiceBrief sidecar、内容来源切换或摘要模式。

## 1. 职责边界

- `dsh-glance`：视觉与内容结构（结论行、分节、表格、关键卡、图表、代码、折叠），不发声。
- `dsh-voice`：清洗 Markdown、断句、TTS 队列、播放、逐句高亮、语音识别。
- `src/speech-engine.ts`：本仓库内置的 Markdown → 口播引擎；`dsh-voice` 构建时直接打包进 `lib/index.js`。
- `dsh-brief` / `dsh-voice-contract`：仅保留历史仓库与 tag，不再进入 profile bundles。

语音只读“解释”，不读图片、表格行、图表代码、流程图源码、URL、术语和说明标签；自动朗读与手动重播必须一致。

## 2. 朗读模式

只有一种：逐句朗读清洗后的最终回复。

- 流式过程中由 `SpeechStreamShaper` + `SentenceSegmenter` 增量切句，`TtsQueue` 顺序合成。
- `finish` 后补齐尾缓冲；`aborted` 不补，避免把被打断的半句读完。
- 不等待任何外部 sidecar，不做二次摘要，不改变正文语序。
- 手动重播 `/speak` 用同一套 `speechForReply` 清洗规则，首播与重播输出一致。

## 3. 为什么不再按中文标签剥字符串

真实 DSH 会话的 assistant `content` block 只有 `text`、`tool-call`、`reasoning`，没有原生 `image` / `table` / `chart` block。图片、表格、图表都在 `text` block 的 Markdown 里。

因此：

1. 把一条消息解析成 **文本段 + 视觉段**；
2. 视觉段只携带一个 `speechText`，即“给耳朵听的解释”；
3. 自动流式朗读、手动重播共用同一份计划。

## 4. 数据结构

```ts
type VisualKind = 'image' | 'chart' | 'diagram' | 'table'

interface SpeechTextSegment {
  kind: 'text'
  text: string
  /** 兼容旧输出的后置说明：只参与去重，不单独朗读 */
  legacy?: boolean
}

interface SpeechVisualSegment {
  kind: 'visual'
  visualKind: VisualKind
  id: string
  /** 唯一会被朗读的字段 */
  speechText: string
  summary?: string
  caption?: string
  alt?: string
  title?: string
  source?: 'author' | 'markdown' | 'legacy' | 'native'
}

type SpeechSegment = SpeechTextSegment | SpeechVisualSegment
```

核心入口：

- `planFromMarkdown(text): SpeechSegment[]`
- `buildSpeechPlan(blocks): SpeechSegment[]`
- `renderSpeechPlan(plan): string`
- `cleanForSpeech(text): string`

## 5. 视觉段取词优先级

| 类型 | 优先级 |
| --- | --- |
| 图片 | `speechText` → `title` → 可见 `caption`（图片说明/figcaption） → `alt` → 跳过 |
| 图表 / 流程图 | `speechText` → `summary` → `caption` → `title` / `alt` → 跳过 |
| 表格 | `speechText` → `summary` → `caption` → 跳过 |

约束：

- 表格行、表头、分隔线永远不读。
- URL、图片地址、Mermaid 源码、代码块永远不读。
- 不自动推断“最高/最低/第一/最后”。解释必须由回复作者提供，插件不猜数据结论。
- 没有解释的视觉段直接跳过，不朗读“图片”“表格”“图表”这类占位词。
- `图片说明：`、`表格说明：`、`图表说明：`、`流程图说明：`、`图注：` 等标签只作为结构标记，不作为朗读内容。

## 6. 生成端应该把解释放在哪里

优先使用语义字段，而不是中文标签：

1. 原生视觉 block：`speechText` 或 `summary`；
2. 图片：Markdown `title` 或后置/前置 `图片说明：…`；`<figure>` 用 `<figcaption>`；`alt` 只在没有可见说明时兜底；
3. 图表 / 流程图：HTML `<figcaption>`，或 `visual` fence 的 `caption`；
4. 表格：HTML `<caption>`，或表格前/后的 `表格说明：…`（标签会被剥掉，只读解释）；
5. 兜底：图片 `alt` 只在没有 `title`/`caption`/`figcaption` 时朗读，且只写简短说明，不写“图片”二字。

推荐写法：

```md
![2026 年销量趋势](chart.png "销量趋势：下半年回升，2023 年明显高于 2021 年")

| 年份 | 销量 |
| --- | --- |
| 2021 | 120 |
| 2023 | 300 |
表格说明：这张表对比 2021 和 2023 年销量，2023 年更高。
```

不要写成：

```md
![图片](chart.png)
图片说明：这是一张图片。
```

## 7. 去重与后置说明

DSH 可能把视觉 block 和它的说明拆成两个块。规则：

- 视觉段已有 `speechText`，紧随其后的 `图片说明：…` 文本段视为重复，丢弃；
- 表格后面的 `表格说明：…` 如果是新的解释，保留；如果与表格 `speechText` 重复，丢弃；
- `图表说明：…` / `流程图说明：…` 作为后置文本段时，按普通文本段处理，标签剥掉，解释保留；
- 重复判定：NFKC 规范化 + 精确 hash + 中文 bigram Jaccard ≥ 0.8。

## 8. 流式与重播一致性

- 自动朗读：`SpeechStreamShaper` 识别图片、表格、图表、代码围栏、链接、说明标签的边界；`SentenceSegmenter` 断句；`speechForReply` 再走一次 `cleanForSpeech`。
- 代码围栏必须在 shaper 层就丢弃，不能留给后面的 segmenter。
- 手动重播：`messageText` → `buildSpeechPlan` → `renderSpeechPlan`。
- 两条链路必须对同一份 fixture 输出相同的可朗读文本（忽略空白）。

## 9. 测试与 fixtures

- `test/speech-plan.fixtures.json`：20 条真实 DSH `text` block，来自 `session.v4.jsonl.zstd`；包含表格、图片、Mermaid 等。
- `test/speech-plan.test.mjs`：校验重播、计划、逐字符流式、真实样本、原生视觉 block、`<figure>`。
- `test/stream-visual.test.mjs`：校验自动朗读与重播一致、重复后置说明被抑制。
- `test/reply-modes.test.mjs`：校验 `/config` 不再暴露 `speech.mode`，`/speak` 直接朗读清洗文本。

门禁：

```bash
npm run build
npm test
```

## 10. 已知边界

- DSH 当前不发原生 `image` / `table` / `chart` block；原生分支是适配层，主路径是 Markdown。
- `planFromMarkdown` 支持常见 Markdown 子集：图片（行内/引用式）、链接（行内/引用式）、脚注、GFM 表格、HTML table caption、`<figure>/<figcaption>`、`visual` fence、缩进代码、HTML `<pre>/<svg>/<details>/<canvas>/<script>`、旧式中文说明标签。
- 复杂嵌套表格、合并单元格、超长 Mermaid 只保证“不读原始内容”，不保证生成摘要。
- 视觉解释的质量由回复作者负责；插件只负责“读哪一段”和“不读哪一段”。

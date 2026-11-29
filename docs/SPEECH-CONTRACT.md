# DSH Voice SpeechPlan 契约

> 状态：`.37` 起生产/消费拆分，`dsh-brief` 产 VoiceBrief，`dsh-voice` 只读；`0.9.0-desk.1` 起删除 `embedded` 过渡引擎，通用口播规则下沉到 `@zgsgs/dsh-speech`。目标是让语音只读“解释”，不读图片、表格、图表、流程图、URL、术语和中文说明标签；自动朗读和重播必须一致。

## 0.0 生产/消费边界（`.37` 起）

- `dsh-voice` 只决定“怎么读”：清洗、句读、队列、播放；不再决定“读什么”。
- `@zgsgs/dsh-brief` 负责“读什么”：在 `finish` 后产出一份 VoiceBrief v1 sidecar，`say` 是最终口播文本，`sourceHash` 是整轮正文的 content hash。
- `@zgsgs/dsh-voice-contract` 只提供 schema 与 sidecar 读写；两个插件不互相 import，避免耦合。
- `dsh-voice` 只读 `brief.dir` 下的 sidecar；没有 `embedded` 回退，缺 sidecar 只按 `onMissing` 处理。
- `@zgsgs/dsh-speech` 提供唯一一份 Markdown → 口播引擎；`dsh-voice` 与 `dsh-brief` 都不再保留副本。
- sidecar 缺失时 `onMissing: read` 读清洗后的全文，`skip` 保持静默。
- `read` 模式仍由 `dsh-voice` 自己清洗和逐句播放；这不是内容选择。
- 手动重播 `/speak` 用同一 `sourceHash` 查 sidecar；首播与重播共用同一 `say`。

## 0. 两种回复模式（`.36` 起）

| 模式 | 行为 | 适用 |
| --- | --- | --- |
| `brief`（默认） | 整轮结束后只入队一条语音简报：结论、表格排名、图注、下一步；数字/表格/代码等证据留在屏幕 | 盲听、语音主入口、长回复 |
| `read` | 逐句朗读 `cleanForSpeech` 后的清洗文本；视觉段仍只读解释 | 需要完整听原文、校对内容 |

约束：

- `brief` 在流式过程中不逐句合成，避免听到一半又被摘要打断；`finish` 后只入队一次。
- 短回复（≤80 字、无列表/表格）直接保留原文，不要压成残句。
- 表格排名只对明确数值表做确定性排序，不猜数据结论；区间值（`35–40`、`4–6`）不参与排名；指标方向见 `tableRankingSpeech`。
- 简报选句按结论/结果/限制/下一步打分，不机械取第一句；开场寒暄降权，限制句强制保留。
- 简报的语言数据在 `dsh-brief` 的 `src/brief-rules.zh.json`：role + weight + words、开场/限制/下一步词、指标方向词、动作词、播报模板。共享语音包不内联这些词表。
- 数字 bullet 视为证据，不进入 brief；叙述性动作 bullet 最多两条。
- 生成端可用 `<!-- dshv-brief: … -->` 覆盖整段简报。
- 自动播放与手动重播共用 dsh-brief 产出的同一个 `say`；手动重播把 raw Markdown 一并送到 `/speak`，不再由 voice 重新摘要。

## 1. 为什么不再按中文标签剥字符串

真实 DSH 会话的 assistant `content` block 只有 `text`、`tool-call`、`reasoning`，没有原生 `image` / `table` / `chart` block。图片、表格、图表都在 `text` block 的 Markdown 里。

因此，正确做法不是继续扩展“图片说明：”“表格说明：”这类中文标签正则，而是：

1. 把一条消息解析成 **文本段 + 视觉段**；
2. 视觉段只携带一个 `speechText`，即“给耳朵听的解释”；
3. 所有入口共用同一个计划：自动流式朗读、手动重播、复制后的纯文本。

## 2. 数据结构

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

## 3. 视觉段取词优先级

| 类型 | 优先级 |
| --- | --- |
| 图片 | `speechText` → `title` → 可见 `caption`（图片说明/figcaption） → `alt` → 跳过 |
| 图表 / 流程图 | `speechText` → `summary` → `caption` → `title` / `alt` → 跳过 |
| 表格 | `speechText` → `summary` → `caption` → 跳过 |

约束：

- 表格行、表头、分隔线永远不读。
- URL、图片地址、Mermaid 源码、代码块永远不读。
- 不自动推断“最高/最低/第一/最后”。摘要必须由生成端提供，插件不猜数据结论。
- 没有解释的视觉段直接跳过，不朗读“图片”“表格”“图表”这类占位词。
- `图片说明：`、`表格说明：`、`图表说明：`、`流程图说明：`、`图注：` 等标签只作为结构标记，不作为朗读内容。

## 4. 生成端应该把解释放在哪里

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

## 5. 去重与后置说明

DSH 可能把视觉 block 和它的说明拆成两个块。规则：

- 视觉段已有 `speechText`，紧随其后的 `图片说明：…` 文本段视为重复，丢弃；
- 表格后面的 `表格说明：…` 如果是新的解释，保留；如果与表格 `speechText` 重复，丢弃；
- `图表说明：…` / `流程图说明：…` 作为后置文本段时，按普通文本段处理，标签剥掉，解释保留；
- 重复判定：NFKC 规范化 + 精确 hash + 中文 bigram Jaccard ≥ 0.8。

## 6. 流式与重播一致性

- 自动朗读：`SpeechStreamShaper` 负责识别图片、表格、图表、代码围栏、链接、说明标签的边界，避免 token 被拆开时把 `![`、`图片说明`、URL 尾部或 `mermaid` 源码读出来；`SentenceSegmenter` 负责断句；`speechForReply` 再走一次 `cleanForSpeech`。
- 代码围栏必须在 shaper 层就丢弃，不能留给后面的 segmenter：shaper 会先做 `stripInline`，把开围栏的 ``` 当成 inline code 剥掉，段切器就看不到围栏了。
- 手动重播：`messageText` → `buildSpeechPlan` → `renderSpeechPlan`。
- 两条链路必须对同一份 fixture 输出相同的可朗读文本（忽略空白）。

## 7. 测试与 fixtures

- `test/speech-plan.fixtures.json`：20 条真实 DSH `text` block，来自 `session.v4.jsonl.zstd`；包含表格、图片、Mermaid 等。
- `test/speech-plan.test.mjs`：校验重播、计划、逐字符流式、真实样本、原生视觉 block、`<figure>`。
- `test/stream-visual.test.mjs`：校验自动朗读与重播一致、重复后置说明被抑制。

门禁：

```bash
npm run build
npm test
node verify-client.mjs
```

## 8. 已知边界

- DSH 当前不发原生 `image` / `table` / `chart` block；原生分支是适配层，主路径是 Markdown。
- `planFromMarkdown` 支持常见 Markdown 子集：图片（行内/引用式）、链接（行内/引用式）、脚注、GFM 表格、HTML table caption、`<figure>/<figcaption>`、`visual` fence、缩进代码、HTML `<pre>/<svg>/<details>/<canvas>/<script>`、旧式中文说明标签。
- 复杂嵌套表格、合并单元格、超长 Mermaid 只保证“不读原始内容”，不保证生成摘要。
- 摘要质量由生成端负责；插件只负责“读哪一段”和“不读哪一段”。

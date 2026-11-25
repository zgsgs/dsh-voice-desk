# 开发流程规范（本仓库执行版）

> 母本：`docs/workflow/WORKFLOW.md`（平台中立，来自 `dsh-course-desk` 的沉淀）。
> 本仓库落地口径：`docs/workflow/ADAPT-DSH.md`（工单通道、门禁命令、发版与重载）。
> 本文件是给参与开发的人/AI 的执行顺序，遇到冲突以母本为准。

## 1. 问题登记（先建档，再动手）

- 新问题先记 `docs/BUGS.md`（`BUG-xxx`：现象 / 复现 / 根因 / 定级 / 状态），同时开 GitHub Issue（标题 + 现象 + 复现 + 定级标签）。
- 不允许"先改再说"；每条修复都能回溯到台账条目与 Issue。
- 用户口述的问题当场补录，避免遗漏。

## 2. 分诊（决定谁处理）

| 类别 | 判定 | 处理 |
| --- | --- | --- |
| A 类 | 描述清晰、复现明确、局部小问题 | 直接复现修复，走完整闭环 |
| B 类 | 描述不清、重复、非问题、超范围 | 留言要补充或驳回，打 `needs-more-info` / `invalid`，不改代码 |
| C 类 | 方向性新功能、架构取舍、争议需求 | 列入人工待办，等负责人拍板 |

## 3. 复现与定位

- 先写最小复现（单测/脚本片段）并记录修复前现象。
- 语音链路问题优先用只收帧的 SSE 客户端（`GET /dsh-voice-api/stream`）确认是服务端重复合成还是客户端播两遍。
- 根因写入台账，区分：流被重复消费 / 状态机 / 传输与协议 / 资源与上下文 / 体验节奏。

## 4. 修复与回归

- P0/P1 必须有自动化回归用例；P2 至少被单测或人工核对覆盖。
- 断言"结果正确性"（一句只合成一次、提交后麦克风必须停、断句时长符合配置），不只断言不报错。
- 改了宿主侧跑 `npm run test:host`；改了客户端跑 `npm run test:client`。

## 5. 门禁（交付前必跑）

```bash
npm run build      # lib/index.js + lib/client.js
npm test           # 宿主 6 组 + 客户端 61 例
```

- 全绿才允许提交；任一红灯先修。
- 真机核对：Harness 里点麦说一句，确认只念一遍、开口能打断、3.5s 自动提交后麦克风停。
- 界面视觉：语音浮层 / 麦克风按钮三态（`playing` / `connected` / `error`）无遮挡、无错位。
- 桌面协议相关改动（`dsh-app://`）不能只靠 jsdom，必须真机过；覆盖不了的写进 CHANGELOG 的 Known limitations。

## 6. 提交规范（Conventional Commits）

- 格式 `<type>(<scope>): <摘要>`；`scope` 用 `desktop` / `asr` / `tts` / `client` / `docs`。
- `fix:` / `feat:` / `test:` / `docs:` / `refactor:` / `chore:`；一个提交只做一件事。
- 正文写"改了什么、为什么、关联哪个 BUG"，末尾 `Closes #N`。
- 提交前确认 `lib/` 产物已随源码一起重新构建（`lib/` 是发布物）。

## 7. 版本与发布

- 上游同步期沿用「上游版本号 + `-desk.N`」（如 `0.8.2-desk.1`）；独立发布后按 SemVer 升位。
- `package.json`、`docs/CHANGELOG.md`、标签三者同步，再推提交与标签：

```bash
git tag -a v0.8.2-desk.1 -m "desktop fork: duplicate playback fix + ASR/TTS rhythm config"
git push origin main --tags
```

## 8. 评审与合并

- 先静态评审 + 隔离跑门禁，给出「可合 / 不可合」结论与测试报告。
- **合并到 main、回退改动必须人工确认**；AI 不擅自合主干、不擅自回退。
- 依赖升级、配置变更、方向性改动一律留人工确认。

## 9. 闭环

1. 修复 → 门禁全绿；
2. Issue 评论关联提交号、版本、测试结论；
3. 关闭 Issue（已完成）；
4. 台账改 `已回归`，CHANGELOG 记录版本。

## 10. 复盘

- 每批结束把错误模式写进 `docs/lessons-learned.md`：模式 → 触发条件 → 可落地动作。
- 只写可迁移到其它 DSH 插件/桌面项目的结论。

## 11. 监控（可选）

- 每日 01:00（Asia/Shanghai）拉取新 Issue / PR / 讨论，按母本第 5 节分诊成待办清单；监控只发现、分诊、汇总，不改代码。

## 12. 上游同步

```bash
git fetch upstream
git log --oneline main..upstream/main
git rebase upstream/main     # 或按主题 cherry-pick
```

- 冲突集中在 `src/{index,client,asr,tts-queue}.ts(x)`；按 `docs/DESKTOP-FORK.md` 的 11 条意图重落，不要整段接受上游版本覆盖。
- 同步后重跑门禁，CHANGELOG 标注合入的上游提交。

## 13. 已知边界

- 不改上游 AEC / 分句算法本体，只做桌面适配与配置化。
- 默认路径不引入云端 TTS/ASR（保持零 API key）。
- 不提交调试日志、临时探针、`node_modules`。

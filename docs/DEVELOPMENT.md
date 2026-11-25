# 开发流程规范（本仓库）

> 与 `dsh-course-desk` 同一套：登记缺陷 → 复现 → 修复 → 回归 → 门禁 → 规范提交 → 打版本 → 复盘。
> 本仓库是 `haoku123/dsh-voice` 的桌面分支，`upstream` 指上游，`origin` 指内部仓库 `zgsgs/dsh-voice`。

## 1. 问题登记

- 新问题先记 `docs/BUGS.md`（`BUG-xxx`：现象 / 复现 / 根因 / 定级 / 状态），再开 GitHub Issue（标题 + 现象 + 复现 + 定级标签 `bug` / `P0|P1|P2|P3` / `desktop|tts|asr`）。
- 不允许"先改再说"；每条修复都要能回溯到台账条目与 Issue。
- 用户口述的问题当场补录，避免遗漏。

## 2. 复现与定位

- 先写最小复现（单测/脚本片段）并记录修复前现象；语音链路类问题优先用只收帧的 SSE 客户端（`GET /dsh-voice-api/stream`）确认是服务端还是客户端重复。
- 根因写入台账，区分：流被重复消费 / 状态机 / 传输与协议 / 资源与上下文 / 体验节奏。

## 3. 修复与回归

- P0/P1 必须有自动化回归用例；P2 至少被单测或人工核对覆盖。
- 断言"结果正确性"：一句只合成一次、提交后麦克风必须停、断句时长符合配置，而不只是"不报错"。
- 修宿主侧（`src/index.ts` / `tts-queue.ts`）跑 `npm run test:host`；修客户端（`client.tsx` / `asr.ts`）跑 `npm run test:client`。

## 4. 测试门禁（交付前必跑）

```bash
npm run build      # esbuild：lib/index.js + lib/client.js
npm test           # 宿主 6 组 + 客户端 vitest 61 例
```

- 全绿才允许提交；任一红灯先修。
- 改了语音链路后，额外在 Harness 里人工过一遍：外放确认只念一遍、开口能打断、说完 3.5s 自动提交、麦克风自动停。
- 桌面壳改动（`dsh-app://`）无法被 jsdom 覆盖的，写入 CHANGELOG 的 Known limitations。

## 5. 提交规范（Conventional Commits）

格式：`<type>(<scope>): <摘要>`，正文列 BUG 编号，末尾 `Closes #N`。

- `fix:` / `feat:` / `test:` / `docs:` / `refactor:` / `chore:`；scope 用 `desktop` `asr` `tts` `client` `docs`。
- 一个提交只做一件事；中文摘要，正文写"改了什么、为什么、关联哪个 BUG"。
- 提交后 `npm run build` 产物一并入库（`lib/` 是本仓库的发布物）。

## 6. 版本管理（SemVer + Tag）

- 上游同步期：桌面分支沿用「上游版本号 + `-desk.N`」（如 `0.8.2-desk.1`），N 为桌面迭代序号；准备独立发布或上游合入后，再按 SemVer 升 PATCH/MINOR/MAJOR。
- `package.json` 与 `docs/CHANGELOG.md` 同步更新，再打带注释标签：

```bash
git tag -a v0.8.2-desk.1 -m "desktop fork: duplicate playback fix + rhythm config"
git push origin main --tags
```

- 每个批次结束：Issue 里评论关联提交与版本 → 关闭 Issue → 台账状态改 `已回归`。

## 7. 复盘沉淀

- 每批修复结束，把错误模式抽象进 `docs/lessons-learned.md`：模式 → 触发条件 → 可复用动作。
- 只写能迁移到其它 DSH 插件/桌面项目的结论，不写本仓库内部细节。

## 8. 上游同步

```bash
git fetch upstream
git log --oneline main..upstream/main      # 先看差异
git rebase upstream/main                   # 或按主题 cherry-pick
```

- 冲突集中在 `src/{index,client,asr,tts-queue}.ts(x)`；按 `docs/DESKTOP-FORK.md` 的 11 条意图重落，不要直接接受上游版本覆盖。
- 同步后必须重跑门禁并更新 CHANGELOG（标注合入的上游提交）。

## 9. 已知边界

- 不改上游的 AEC/分句算法本体，只做桌面适配与配置化。
- 不引入云端 TTS/ASR 作为默认路径（保持零 API key）。
- 不把调试日志、临时探针、`node_modules` 提交进仓库。

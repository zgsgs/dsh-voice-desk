# DSH 环境适配说明（dsh-voice 桌面分支）

> 母本见同目录 `WORKFLOW.md`；本文件只写 DSH 宿主 + 本仓库（`zgsgs/dsh-voice`）的落地口径。

## 1. 工单系统

- 仓库：`zgsgs/dsh-voice`（内部），默认分支 `main`；`origin` 为本仓库，`upstream` 为 `haoku123/dsh-voice`。
- 工单走 GitHub Issue，标题带模块前缀（`[desktop]` / `[tts]` / `[asr]`）。
- 优先 github-remote MCP（`issue_write` / `add_issue_comment` / `list_issues` / `issue_read`）。
- 兜底：连接器写操作弹窗加载失败时，用本机 osxkeychain 的 github.com 凭证调 REST：
  - 取 token：`printf "protocol=https\nhost=github.com\n\n" | git credential fill`，password 即 Bearer token，**不打印、不落盘**。
  - 接口：`https://api.github.com/repos/zgsgs/dsh-voice/issues[/<n>][/comments]`。
- 台账双向映射：`docs/BUGS.md` ↔ Issue。当前批次 `#1 = BUG-001`。

## 2. 门禁命令（本仓库实测）

| 门禁 | 命令 | 说明 |
| --- | --- | --- |
| 构建 | `npm run build` | esbuild 产出 `lib/index.js` + `lib/client.js`，产物入库 |
| 自动化 | `npm test` | 宿主 6 组（segmenter / TTS backoff / duplicate-tap / barge-in ×2 / 集成）+ 客户端 vitest 61 例 |
| 真机语音 | 手动 | Harness 里点麦说一句：识别→提交→朗读只念一遍、开口能打断、3.5s 自动提交后麦克风停 |
| 界面视觉 | 手动截图 | 语音浮层与麦克风按钮的布局、对齐、文字遮挡（`playing` / `connected` / `error` 三态） |

- 改了 `src/index.ts` / `src/tts-queue.ts` → 至少 `npm run test:host`；改了 `src/client.tsx` / `src/asr.ts` → `npm run test:client`；发版前跑全量。
- 桌面自定义协议相关改动（`dsh-app://`、请求体、`location.origin`）无法被 jsdom 覆盖，必须在真机核对并在 CHANGELOG 的 Known limitations 里注明。

## 3. 推送与发版约定

- 分支：`git push origin main`；标签：`git push origin <tag>`。若遇 HTTP/2 framing layer 报错，改用 `git -c http.version=HTTP/1.1 push …`。
- 发版顺序：改 `package.json` → `docs/CHANGELOG.md` → 跑门禁 → `git tag -a v<version> -m "…"` → 推送提交与标签 → Issue 评论关联 → 关闭 Issue → 台账改 `已回归`。

## 4. 本机安装与重载

- profile 以 `link:` 指向本仓库：`~/.dsh/profiles/desktop/package.json` 中 `"@zgsgs/dsh-voice": "link:/Users/example/Documents/AI/GitHub/dsh-voice"`，`pnpm-lock.yaml` 同步为 `version: link:../../../Documents/AI/GitHub/dsh-voice`。
- 改完源码：`npm run build` → 插件页把 voice 关一下再开（或重启 Harness）→ 生效。
- 首次使用复用内置 SenseVoice 模型：`node scripts/link-builtin-model.mjs`。

## 5. 监控排班（可选）

- 如需周期监控：每日 01:00（Asia/Shanghai）拉取本仓库新 Issue / PR / 讨论，按母本第 5 节分诊，形成待办清单交用户拍板；只发现与分诊，不擅改代码。

## 6. 上游同步

- `git fetch upstream` → 看 `main..upstream/main` 差异 → `git rebase upstream/main` 或按主题 cherry-pick。
- 冲突集中在 `src/{index,client,asr,tts-queue}.ts(x)`，按 `docs/DESKTOP-FORK.md` 的 11 条意图重落；同步后重跑门禁并更新 CHANGELOG（标注合入的上游提交）。

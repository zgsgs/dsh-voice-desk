# DSH 环境适配说明（dsh-voice-desk 桌面分支）

> 母本见同目录 `WORKFLOW.md`；本文件只写 DSH 宿主 + 本仓库（`zgsgs/dsh-voice-desk`）的落地口径。

## 1. 工单系统

- 仓库：`zgsgs/dsh-voice-desk`，默认分支 `main`；`origin` 为本仓库。上游对照远程如本地配置为 `upstream`，指向 `haoku123/dsh-voice`。
- 工单走 GitHub Issue，标题带模块前缀（`[desktop]` / `[tts]` / `[asr]`）。
- 认证使用本机已有的 GitHub CLI / Git 凭据；凭据只留在本机，不写进仓库、日志或 Issue。
- 台账双向映射：`docs/BUGS.md` ↔ Issue。历史批次从 `#1 = BUG-001` 开始。

## 2. 门禁命令（本仓库实测）

| 门禁 | 命令 | 说明 |
| --- | --- | --- |
| 构建 | `npm run build` | esbuild 产出 `lib/index.js` + `lib/client.js`，产物入库 |
| 自动化 | `npm test` | 宿主 21 组 + 客户端 vitest 114 例 |
| 真机语音 | 手动 | Harness 里点麦说一句：识别→提交→朗读只念一遍、开口能打断、3.5s 自动提交后麦克风停 |
| 界面视觉 | 手动截图 | 语音浮层与麦克风按钮的布局、对齐、文字遮挡（`playing` / `connected` / `error` 三态） |

- 改了 `src/index.ts` / `src/tts-queue.ts` → 至少 `npm run test:host`；改了 `src/client.tsx` / `src/asr.ts` → `npm run test:client`；发版前跑全量。
- 桌面自定义协议相关改动（`dsh-app://`、请求体、`location.origin`）无法被 jsdom 覆盖，必须在真机核对并在 CHANGELOG 的 Known limitations 里注明。

## 3. 推送与发版约定

- 分支：`git push origin main`；标签：`git push origin <tag>`。若遇 HTTP/2 framing layer 报错，改用 `git -c http.version=HTTP/1.1 push …`。
- 发版顺序：改 `package.json` → `docs/CHANGELOG.md` → 跑门禁 → `git tag -a v<version> -m "…"` → 推送提交与标签 → Issue 评论关联 → 关闭 Issue → 台账改 `已回归`。

## 4. 本机安装与重载

- 本机开发时，profile 可用 `link:` 指向自己的仓库路径，例如 `"@zgsgs/dsh-voice-desk": "link:<repo-path>"`；该路径只存在于本机 profile，不写进仓库。
- 改完源码：`npm run build` → 插件页把 `voice-desk` 关一下再开（或重启 Harness）→ 生效。
- 首次使用复用内置 SenseVoice 模型：`node scripts/link-builtin-model.mjs`。

## 5. 监控排班（可选）

- 如需周期监控：每日 01:00（Asia/Shanghai）拉取本仓库新 Issue / PR / 讨论，按母本第 5 节分诊，形成待办清单交用户拍板；只发现与分诊，不擅改代码。

## 6. 上游同步

- 如需对照上游：`git remote add upstream https://github.com/haoku123/dsh-voice.git`（或已有则跳过）→ `git fetch upstream` → 看 `main..upstream/main` 差异 → `git rebase upstream/main` 或按主题 cherry-pick。
- 冲突集中在 `src/{index,client,asr,tts-queue}.ts(x)`，按 `docs/DESKTOP-FORK.md` 的 11 条意图重落；同步后重跑门禁并更新 CHANGELOG（标注合入的上游提交）。

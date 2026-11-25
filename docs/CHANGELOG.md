# CHANGELOG

遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与 SemVer。版本号与 `package.json` 保持同步。

## [Unreleased]

### 文档

- 引入平台中立的 `docs/workflow/WORKFLOW.md` 母本与 `docs/workflow/ADAPT-DSH.md` 适配层：工单闭环、A/B/C 分诊、门禁清单、发版与上游同步口径与 `dsh-course-desk` 对齐。
- `docs/DEVELOPMENT.md` 改为本仓库执行版，指向母本与适配层。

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

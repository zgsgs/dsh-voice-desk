# 避坑清单（Lessons Learned）

> 从 dsh-voice 桌面分支沉淀，按「错误模式 → 触发条件 → 可复用动作」记录，可迁移到其它 DSH 插件与桌面端项目。

## 1. 直接改 node_modules 里的打包产物是技术债

- **模式**：为了快速修 bug 直接 patch `node_modules/<pkg>/lib/*.js`，再写一个 `reapply.py` 维护补丁。
- **触发**：插件一次更新/重装，补丁全丢；打包产物是压缩/拼接后的代码，改错一行很难察觉。
- **动作**：优先复刻源码仓库（保留 LICENSE 与上游历史），把改动落到 `src/`，用 `npm run build` 产出；profile 用 `link:` 指向本地仓库，更新上游走 rebase。

## 2. 瀑布钩子（waterfall）可能被重复注册

- **模式**：`ctx.on('llm/stream', …)` 只写了一处，但同一次模型流被同一监听器包了两层，副作用执行两次。
- **触发**：宿主按运行时面（本地/远程）各注册一次；副作用型监听器没有幂等保护。
- **动作**：副作用监听器默认幂等——`WeakSet` 记住请求对象、或按业务键（session + 内容）去重；纯观测型 tap 才允许重复。

## 3. 去重键不要带自增序列号

- **模式**：用 `sessionId + seq + text` 去重，重复投递的第二份 `seq` 不同，去重失效。
- **触发**：重复来源是"两次入队/两次合成"，不是"同一帧重发"。
- **动作**：按内容键（session + text）+ 时间窗去重；确需区分真实重复时，用较短的窗口（3–5s）并在文档里写清取舍。

## 4. 测试替身缺 headers 会让新代码炸在测试里

- **模式**：路由 handler 里直接 `req.headers['content-type']`，集成测试的假 req 没有 `headers`。
- **动作**：读请求头统一走 `const headers = req.headers ?? {}`；新增字段时先想测试替身是否具备。

## 5. 旧版 schemastery 不支持 `.int()`

- **模式**：`z.number().int().min().max()` 在宿主内置旧版 schemastery 上抛错，整个宿主插件 import 失败，麦克风入口直接消失。
- **动作**：跨版本插件只用 `z.number().min().max()`；改配置 schema 后必须验证"插件能加载"，不只是单测通过。

## 6. 桌面自定义协议有两个隐形限制

- **模式**：`dsh-app://` 下 `location.origin` 不可靠、二进制请求体可能被截断。
- **动作**：URL 用 `location.protocol + '//' + location.host` 拼；上传走 JSON + base64（增量数据用视图自身 offset/length 编码，避免带上整段 buffer）。

## 7. 重试要"可见 + 有度"

- **模式**：宿主启动期 `/config` 失败一次就永久禁用功能；或无限重试把错误藏起来。
- **动作**：首次失败立即给用户可见提示，后台有限次重试（如 10 次/1s），成功即清除提示；重试上限写进配置文档。

## 8. 跨 AudioContext 的节点不能互联

- **模式**：把 TTS 的 `MediaElementAudioSourceNode` 接到麦克风的 `AudioContext` 做回声参考，运行时抛 `different audio context`。
- **动作**：参考信号与录音必须在同一 AudioContext；跨上下文时关闭自定义 AEC，退回浏览器 `echoCancellation`，并用配置项显式开关。

## 9. 播放与合成的"停"要停到底

- **模式**：打断只 `pause()` 本地音频，宿主队列仍在合成，旧回复继续流入。
- **动作**：`skip` = 清本地队列 + 调宿主 `/cancel`（丢弃未合成句子）+ 断开 SSE 后重连，确保 epoch 之后的新句子才播放。

## 10. 语音类 bug 先用「只收帧」的旁路客户端分层

- **模式**：凭听感判断"播了两遍"，分不清是服务端重复合成还是客户端播两次/两个窗口。
- **动作**：挂一个只读 SSE 的客户端打印 `sessionId / seq / text`，先确认帧是否成对；再看客户端引擎实例数与连接数。

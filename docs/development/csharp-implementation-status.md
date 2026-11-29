# C# 首批实施状态

## 本批交付

代码入口：[csharp/README.md](../../csharp/README.md)。现有 Rust/React 业务、正式发布链路和旧用户数据未被本批实现改写。

| 任务 | 交付 | 状态 / 限制 |
| --- | --- | --- |
| D01 / M0 | 四个生产工程、三个测试工程；完整/portable 两份 `.slnx`；SDK/中央包版本/七份 lock；独立 CI | 本机 locked restore 通过；Windows WinUI 构建尚未执行成功，M0 出口未全部通过 |
| D03 | fake/native seam、单会话协调、session/revision、乱序与旧事件过滤、停止与释放预算 | 纯逻辑通过；不是 MPV adapter，不包含完整播放意图/连播/续播 |
| D05 | 旧 SQLite 只读 BackupDatabase 快照→暂存校验→首次发布；WAL、schema、精度、未知设置保留测试 | 基础导入通过；无 UI/会话导入/旧 JSON 导入；要求旧客户端关闭 |
| D07 | GET-only HTTPS/host/逐跳重定向、Cookie 隔离、原始及解压限额、取消与超时 | fake HTTP 测试通过；未连接真实 B 站端点或 WBI，尚无 API/CDN 生产域名策略 |
| D06 部分 | DPAPI CurrentUser + 旧 magic envelope、拒绝明文/损坏/超限测试 | Windows 测试项目跨编译通过；没有运行 DPAPI 测试，也没有 Rust→C# 真机 fixture |
| D02 / D04 / D08 | 尚未引入 MPV 包或宿主 | 仍需依赖准入、Windows 播放探针和窗口策略评审 |

## 并行实现记录

实际响应模型均核对为 `openai-codex-ext/deepseek-v4.1-flash-1017`：

- 播放协调：14 次 write/edit 工具调用。
- SQLite 导入：9 次 write/edit 工具调用。
- HTTP 安全：22 次 write/edit 工具调用。

三个子代理分别限定在 Playback、Storage、Networking 的源码/测试目录，只开放读取与文本编辑工具，不允许 shell、git、改工程/锁文件或再派生代理。主代理负责工程、WinUI 外壳、DPAPI、依赖和 CI。

**三项均达到 600 秒执行上限并终止，没有正常完成回执。** 所以不将子代理输出认定为完成验收；主代理接手了已写文件，审查并运行测试后修复问题。原始日志和 timeout receipts 在本机 `/tmp/bilidesk-csharp-implementation-agents/`，可能清理；不提交整份模型会话或环境配置。

已修复并通过回归验证：

1. SQLite `PRAGMA table_info` 把 cid/name/type/pk 列索引读错，导致合法旧库被拒绝。
2. 预先取消的 HTTP 请求仍进入 fake handler；现在每次发请求前检查取消。
3. 后端 Dispose 异常被吞掉却宣称 Stopped；现在保留 owner、进入 Faulted、拒绝重开。
4. 用户取消 token 传入 native teardown；现在请求取消与清理预算隔离。
5. 停止超时后重发 Stop 可能重入；现在复用同一在途任务，不发第二次并发停止。
6. 异步 Dispose 未受预算限制；现在与 Stop 共用清理时间预算，未确认释放不清空 owner。
7. EOF 未带入最终时长、停止中旧 EOF 可触发陈旧终态；增加终态数据处理、状态与 generation 过滤。
8. 排队 Open/Stop 在 Dispose 后仍可能继续执行；获取串行 gate 后再次检查已释放状态。

工厂必须保证“失败不泄漏资源”；真正 native adapter 要验证此契约。协调器不能安全强杀 native 死锁，也不能让忽略取消且永不返回的工厂自动释放资源；这些仍是 M1 的强制验收点，不用 fake 通过替代。

## 本机验证证据

| 检查 | 结果 |
| --- | --- |
| 完整 solution `dotnet restore --locked-mode` | 通过 |
| Core Release 测试 | 53 通过，0 失败，0 跳过（原 27 项 + 本次 26 项） |
| Infrastructure Release 测试 | 95 通过，0 失败，0 跳过 |
| 合计跨平台测试 | **148 通过**（原 122 项 + 本次 26 项） |
| portable `dotnet format --verify-no-changes --no-restore` | 通过 |
| Windows 测试项目 Release 跨目标编译 | 通过，0 warning / 0 error；未执行测试 |
| NuGet 全依赖已知漏洞查询 | SQLite 升级后当前源未发现漏洞，不代表完整安全审计 |
| WinUI App Linux 编译 | **失败，XamlCompiler.exe exec format error / MSB3073，退出 126** |
| LSP 主动诊断 | C# language server 未回答，5 个路径不确定；不能宣称 LSP clean |

辅助 Semgrep 在导入器两个私有 SQL helper 的 `CommandText = sql` 处报警。主代理核查了全部调用，输入均来自固定语句/固定表名 switch，不包含外部路径或用户 SQL；按当前代码作为保守误报记录，不做全局 suppression。后续修改 helper 调用者必须重新核查。

NuGet 起初选用 SQLite `10.0.0`，漏洞查询发现传递原生包 `2.1.11` 的 High `GHSA-2m69-gcr7-jv3q`；已升级 `Microsoft.Data.Sqlite` 为 `10.0.13`、传递 SQLitePCLRaw `2.1.13` 并刷新所有受影响锁文件。

本机日志：`/tmp/bilidesk-csharp-{locked-restore-final,tests-final,format-final,windows-tests-compile-final,windows-build-probe,dependency-audit-final}.log`；测试 TRX 在 `csharp/tests/*/TestResults/`（均不提交）。CI 将保存其实际运行产物。

## PlaybackCoordinator 并发与生命周期复核修复（2026-11-29）

针对 [独立复现报告](../reviews/cursor-grok47-800749e/README.md) 的全部五项缺陷修复，范围仅为 Core 播放协调器、Core 测试和本状态文档，无依赖或锁文件变更。

1. Stop/Dispose 阶段分别记录任务：pending 和 succeeded 复用，faulted/canceled 允许下一次显式清理重试。超时仍保留 owner，重试不能重入尚未完成的 native 清理；Dispose 失败时也不重复已经成功的 Stop。协调器首次 Dispose 冻结新操作，但后续 Dispose 仍可清理保留的 owner。
2. request generation 只仲裁 Open 的提交；后端事件使用当前 owner 的 sessionId 及 Opening/Playing 状态判断资格。预取消 Open 在分配 generation 前退出，排队后取消或尚未提交的 Open 也不会屏蔽当前 Playing 会话的 Progress、Failed、EOF。
3. 无参 Stop 固定调用时采样的目标；null 表示当时空闲，排队后仍返回 AlreadyIdle，绝不停止随后创建的会话。此时返回快照可以包含后来建立的 Playing 会话。
4. 工厂正常返回后，先接管 backend，再检查取消并决定是否提交 Playing。取消时用独立预算、不可取消的 teardown token 执行 Stop/Dispose；确认释放后才抛出携带调用方 token 的取消异常。清理失败或超时则返回 RejectedNotReleased、保留 owner/Faulted 并允许显式重试，优先暴露资源未释放。提交后的取消不追溯撤销已提交会话。
5. gate 内只排队通知（包括工厂在同一调用栈或其他线程 Publish）；释放 gate 后串行派发。交接时使用延迟计数，避免前后操作重叠时提前派发。所有通知按 revision 顺序投递，订阅者异常隔离，不保证 UI 线程。回调可以同步读取快照、Stop、Open 或 Dispose；再入操作完成不等待当前派发，其通知在当前回调返回后继续投递。通知是历史快照，可能早于查询到的当前状态；订阅者不能同步等待后续通知或尚未返回的外层操作。

新增 26 项确定性回归用例：

| 测试文件（`csharp/tests/BiliDesk.Core.Tests/Playback/`） | 覆盖 | 用例数 |
| --- | --- | --- |
| `PlaybackTeardownRetryTests.cs` | Stop/Dispose 异步失败与取消任务重试、协调器重复 Dispose、超时在途复用、超时后迟到失败再重试 | 12 |
| `PlaybackOpenRaceTests.cs` | 预取消/排队未提交 Open 的活跃事件、空闲采样 Stop、创建取消后的释放/失败/超时及恢复 | 8 |
| `PlaybackNotificationReentrancyTests.cs` | 工厂同线程/跨线程事件内同步查询及 Stop/Open/Dispose，再入通知顺序 | 6 |

调度由 TCS、手动超时源驱动；只在精确排队测试中反射读取私有 gate，不增加生产测试接口。不使用 sleep；真实时间 WaitAsync 仅作挂死保护。回调内异常单独保存并在测试线程断言，避免被订阅者异常隔离掩盖。

先在旧实现运行新增 26 项：**24 失败、2 通过**（两项原本就通过的在途复用用例保留为约束）；修复后 **26 全通过**。完整 Release 验证为 Core **53** + Infrastructure **95** = **148**，0 失败、0 跳过。Linux 使用 SDK `10.0.402`，执行命令如下（工作目录 `csharp/`）：

```sh
dotnet restore BiliDesk.Portable.slnx --locked-mode
dotnet test BiliDesk.Portable.slnx -c Release --no-restore --logger 'trx;LogFileName=playback-portable-final.trx'
dotnet format BiliDesk.Portable.slnx --verify-no-changes --no-restore
dotnet restore tests/BiliDesk.Windows.Tests --locked-mode
dotnet build tests/BiliDesk.Windows.Tests -c Release --no-restore
```

两次 locked restore、portable 测试与格式检查均通过；Windows 测试工程跨编译通过，**0 warning / 0 error**，未在 Linux 执行 Windows 测试或 WinUI XAML 编译。本次跨编译不能替代下面的 Windows 真机门禁。

本机日志：`/tmp/bilidesk-playback-{regressions-before,regressions-after,portable-final,format-final,windows-restore,windows-compile-final}.log`；TRX 在 Core/Infrastructure 工程的 `TestResults/`，均不提交。开始前对现有 11 个已修改文件、其他未跟踪文件及 git index 保存指纹，结束时核对；没有暂存、提交或 push。

## 下一道门禁

1. 在受信 Windows runner 执行新的 `CSharp preview` 工作流，验证 WinUI 完整编译与六项 Windows 平台测试。工作流已写入但本轮未 push/远程触发，不能声称 CI 已绿。
2. 检查 Windows 锁文件是否发生平台差异；如有，以明确的依赖 PR 修订，不能关闭 locked-mode。
3. 建立 Rust 产生合成 DPAPI 会话→C# 解密的真机实验，补充原子写与完整迁移入口。
4. 完成 D02 固定 MPV/native 许可准入，进入 D04 本地合法视频/ASS/窗口探针。
5. M1 真机通过并评审窗口策略前，不开始全量页面迁移、不替换默认安装通道。

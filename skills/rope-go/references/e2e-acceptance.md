<a id="e2e-acceptance-stage-after-review-approve"></a>
# E2E 验收阶段（审查批准后）

只有结束审查返回 `approve` 后才加载并运行本阶段。前提：工作树干净、审查结论与 HEAD 已记录；每行证据都引用实际执行提交。

## 共享服务栈与旅程派发

- **共享服务栈由父编排器负责。** 启动命令和入口来自项目声明（如 `routes.md` 的 `E2E entrypoints:` 或 issue Testing Decisions）。不得发明入口；无声明则记 `blocked_on_user` 并询问。父编排器只启动**一套**服务，派发前探测就绪，把启动日志与端口存到 `<issue>/evidence/`，最后一条旅程结束后关闭。就绪失败记 `blocked_on_*` 并报告，不派发，不花修复轮次处理环境。
- **旅程：**把 E2E 项按用户可见旅程分组，每叶子一条；同机制的多个项目可由一条旅程证明。资源不相交的旅程用隔离会话并行；共享账户、可变状态或宿主无会话隔离时，记录理由后串行。
- **派发 runner：**父编排器使用宿主清单中的 `rope-e2e-runner`；预设不可用时，使用带明确指令的通用只读叶子并记录类型与缺口原因。每份简报只对应一条旅程。
- 每条旅程都必须由 runner 叶子执行。父编排器收集全部结构化返回；空返回保持阻塞，不得记通过，也不得由父编排器自行操作产品替代失败或空派发。

旅程简报约 40 行，沿用切片预算纪律：

```md
# E2E Journey <id> — <issue slug>
Issue/base commit: <路径 / 提交>；服务栈已运行，入口如下。
禁止重启 / 重建服务；未就绪时报告阻塞。
Items: <E#> <mechanism> — <逐项通过标准>。
Entrypoint: <项目声明的 URL / CLI / 真实通道>。
Browser session name: <journey-id>，隔离会话，不碰其他会话。
Steps: 按用户操作写 Given/When/Then。
Evidence: 存入 <issue>/evidence/e2e/；每项记录工具 / 命令及产物路径。
失败步骤记录做了什么、观察到什么、违反哪条标准。
Bounds: 代码只读，禁止派生代理，只走真实入口；注入 / fixture 不可替代。
Return: journey id; items [{id, verdict pass|fail|blocked, evidence}];
steps executed; blockers [{class, detail}]; notes ≤5 行。
```

## 失败修复与重新部署

- 出现 `agent_failed` 时，父编排器编写一份实现者修复简报，原样转录 runner 的失败记录，不新增验收要求。
- 代码缺陷按 [TDD 手册](tdd.md) 处理：先在合适的已定公共边界增加失败回归测试，再做最小实现直到通过；测试边界存在缺口时遵守已有计划调整规则。环境或部署缺陷通过对应真实环境验证，不强行改成普通 TDD。
- 每轮必须缩小失败集合；首个无进展轮次必须停止自动修复并交给用户决定。
- 修复合并后，依次完成：**代码差量复审** → **停止旧服务栈并在新 HEAD 重新部署及探测就绪** → **重跑受影响旅程和共享入口冒烟测试**。复用证据逐行注明提交；旧 HEAD 的通过结果不能作为新 HEAD 的证据。

<a id="e2e-execution-statuses"></a>
## E2E 执行状态与交付门槛

`e2e.md` 只记录**真实环境行为**（真实 API、入口、外部系统）；切片级单元验证留在 TDD 证据中。

执行者依据实时能力确定，见[授权与术语](../../rope-shape/references/gates-and-vocab.md#e2e-executor-rules)：读机制标签、探测宿主工具，工具覆盖的机制均由 agent 执行。用户在 go 中说“你自己跑吧”，等于触发能力探测，执行并记录 agent 证据，不当作例外。

**派发前写入 `e2e.md`：**每项带 `Executor`（`agent` | `agent-with-gate` | `user` | `not-run`）和 `Gate Decision`；授权动作无已记录 `approved` 不得开始。执行项写 `preset`，未执行或跳过项写 `Reason` 并保留终态。

**交付门槛：**每个必需 E2E 项都必须具备成功证据（`agent_passed` 或 `user_confirmed`），或具备**逐项明确用户豁免 / 跳过**（`waived` 或 `skipped_by_user_at_shape`，不得记为通过；沉默不是豁免）。其余状态均阻塞交付，升级时列出确切未证明项目。全部满足后关闭服务栈并记录，在 `tasks.md` 写阶段结论，交给 `rope-finish`。

终态枚举（与 `rope-shape`、`rope-finish` 对齐）：

- `agent_passed`：agent 通过真实入口验证通过，记录命令和证据。
- `user_confirmed`：用户亲自在真实环境执行并确认通过。
- `waived`：用户逐项明确豁免该必需项，附原因与用户决定引用。
- `skipped_by_user_at_shape`：用户在 shape 阶段明确跳过的 `agent-with-gate` 项。
- `agent_failed`：已执行但失败，须修复或记录阻塞（不满足交付）。
- `blocked_on_gate` / `blocked_on_user`：缺授权、需人工判断、缺凭据或环境不可达（不满足交付，除非用户逐项明确豁免）。
- `not_run_with_reason`：附原因未执行（不满足交付，除非用户逐项明确豁免）。

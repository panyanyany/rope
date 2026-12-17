<a id="rope-go-execution-rules"></a>
# Rope Go 执行规则

编写执行简报和验证记录时，遵守[中文文档写作规则](../../rope-grill/references/content-design.md)。保留协议字段名和枚举值，使用中文说明具体要求。

后期与异常阶段按需加载，不在启动时读入：

- 全部切片合并后读：[issue 结束审查](end-of-issue-review.md)
- 结束审查 `approve` 后读：[E2E 验收阶段](e2e-acceptance.md)
- 失败或环境异常时读：[故障手册](fault-manual.md)

<a id="parent--leaf-contract"></a>
## 父编排器与叶子契约

go 会话就是**父编排器**，叶子分工如下：

| 角色 | 常用预设 | 工作 |
| --- | --- | --- |
| implementer（实现者） | `rope-implementer` | TDD，实现一个切片单元、按模式提交或交付 diff，返回摘要和路径 |
| reviewer（审查者） | `rope-reviewer` | issue 结束行为验收：只读代码，依据组装 diff 走查矩阵、架构与高风险边界；拥有结论 |
| scanner（扫描器） | `rope-explore` + 规范简报 | 执行完整声明架构检查与受影响 lint/typecheck/build，按规范和异味基线快扫；不运行产品 |
| runner（端到端执行者） | `rope-e2e-runner` | 审查批准后，代码只读，通过项目声明的真实入口执行一条用户旅程并采证 |
| explore（探索者） | `rope-explore` | 按简报调查及执行基线 / 集成检查；不改产品 / 测试 |

规则：

- 父编排器用**自包含简报**派生叶子；叶子只返回**摘要、产物路径及状态**。**禁止嵌套派生**，全部派发由父编排器负责。
- 调查和验证遵守共享[交接契约](../../rope-harness-presets/references/role-schema.md#exploration-and-validation-handoff)。新症状无需先查明原因才派发；父编排器依据调查决定修复范围，不自行完成全套诊断。
- **父编排器不写产品 / 测试代码：**go 和 E2E 的所有代码修改（含小修）都通过实现者简报完成；纠偏始终是改简报重派。失败或空返回按派发问题处理，不得由父编排器接手叶子工作。新叶子返回相同失败特征，或发现设计 / 契约缺陷时，立即停止自动修复并交给用户决定；其余就绪切片继续派发。
- **默认并发：**每个就绪切片都派后台叶子，即使只有一对也并行；任何串行安排都须在 `tasks.md` 记录理由。

<a id="modes"></a>
## 模式

- **Worktree 模式：**宿主将叶子隔离在独立 git worktree 中。按切片就绪调度：`seam-required` 阻塞项**已合并**即就绪，从最新合并 HEAD 建新 worktree；`file-overlap` 切片可并发派发，重叠留到合并队列串行处理。
- **Shared 模式：**按波次执行；同波次并行切片的拥有文件必须不相交（`file-overlap` 阻塞派发）。共享目录只有一个索引与检出状态，叶子不得并发提交，也不得并发修改共享 `map.md`；由父编排器按落地顺序串行收集提交（或叶子停在测试通过的 diff 状态，由父编排器提交），并由父编排器汇总写入 `map.md`。

<a id="merge-queue-worktree-mode"></a>
## 合并队列（worktree 模式）

每个 worktree 叶子拥有独立检出与索引；父编排器按落地顺序**一次一个、串行**将已完成分支合并到目标分支：

1. 合并一个分支。遇到冲突时，在**未合并分支**上重新派发一次实现叶子（给出两边分支名、冲突路径与双方行为要求），合并 / rebase 已落地分支后重入队列。**最多重派一次；仍未解决则保持阻塞并上报。** `tasks.md` 有 `methodology-order` 偏好时，方便则按其排队，但不阻塞派发。
2. 每次合并后依据叶子摘要更新 `map.md`（若存在），重算就绪集，派发新就绪切片。
3. 不逐次合并重跑测试：叶子已跑聚焦 TDD，组装行为由结束审查验收。长期 / 整线集成分支走[候选合并检查](architecture-gates.md#whole-line--integration-merge)。并行负载下偶发失败时，只重跑失败测试判断偶发性；全量干净重跑必须记录理由。

<a id="worktree-setup-repo-contract-in-routesmd"></a>
## Worktree 准备（routes.md 中的仓库契约）

```md
- Worktree setup: `./scripts/worktree-setup.sh`   # 或 host-managed | npm ci | uv sync | …
```

- **声明的命令**必须**先检查、可幂等**：优先低成本方案（如只读链接 `node_modules` / 虚拟环境 / `.env*` 或共享包缓存），已就绪则快速空操作退出。每个 worktree 叶子简报都必须带无条件第 0 步：
  ```md
  Worktree setup（先运行，脚本先检查；已就绪时快速空操作）：<命令>。
  准备后仍有环境失败，报告阻塞；不把修复轮次花在环境准备上。
  ```
  叶子返回一行 `setup: ran <cmd>` 或 `setup: no-op (already testable)`；带代码切片缺此行，返回检查必须退回。
- **`host-managed`：**须说明 hook 覆盖范围。仅对宿主自建 worktree 触发的 hook 不覆盖 Rope 隔离 worktree，应声明手动执行脚本。简报仍带第 0 步做空操作检查。
- **未声明：**叶子先尝试 green，环境失败即阻塞；确认无手动准备脚本可保住 worktree 后，父编排器对剩余切片降级 shared 并记录理由。

<a id="test-tiers--baseline-ladder-repo-contract"></a>
## 测试层级与基线阶梯（仓库契约）

`routes.md` 声明：

```md
- Test tiers: quick: `<cmd>` (~Ns, measured)   # 检查 + 入口冒烟 + 纯单元
               full:  `<cmd>` (~Ns, measured)   # 回归安全网，不用于日常迭代
               report: `<full cmd> 2>&1 | tee <log> | grep -E '<failure|tally>'`
```

- **按影响选择：**shape 的 Testing Decisions 记录受影响模块、共享消费者、聚焦命令及纳入 / 排除理由。切片保持聚焦，集成检查覆盖受影响边界；共享基础设施、影响不明、跨模块耦合或仓库要求时才扩大套件。
  - **契约全量检查：**删除、反转、重命名或改键的契约（提示文本、枚举 / 状态值、字段、错误字符串、响应形状），须在测试树搜索契约自身词汇，逐项在本片迁移或具名排除并说明理由；手挑文件列表不算全量检查。
- **基线阶梯（go 启动）：**复用同一 HEAD、覆盖所选范围及相关环境、≤24 小时的 CI 或已记录通过证据；否则按交接契约委派 `rope-explore`（或通用只读叶子）运行声明的 quick 或受影响测试。更广套件仅作 issue 级回退，且须记录影响理由。将范围、命令、原因及证据写入 Testing Decisions。
- **一次运行即显示失败：**先 `set -o pipefail`，单次执行将完整输出写日志并打印失败项名称与统计；从保存日志查堆栈，不重复跑命令。返回须含提交 / 环境、命令 / 退出码、统计 / 失败项及日志路径；父编排器不读全日志。
- **full 指范围，不指频率：**基线与结束审查是决策点，不是两次必跑全量。范围内通过只证明该范围；后端局部改动不自动跑前端，修改 UI 消费的共享 API 须包含受影响 UI 测试。
- **允许未声明：**shape 发现缺 `Test tiers:` 时自行推导（不由 go 中途发明；检查与入口冒烟必需，纯单元可选，排除重 fixture / 网络测试），实测 **≤60 秒**才写回，附日期、标准与实测耗时。标准只在此定义，shape 引用而不复制。

<a id="leaf-brief-contract-hard-budget"></a>
## 叶子简报契约（硬预算）

**最小简报**采用允许清单，正文 **≤60 行**（路径与命令块不计）。父编排器派发前检查。

**允许直接写入的内容：**

1. issue 路径及切片 ID / 标题。
2. **Public behavior：**一句用户可见行为；组件切片写服务的用户故事行及自身完成条件。
3. **Behavior Contract：**六字段最简表达。
4. **架构约束（必填，按引用加载）：**约束包路径、明确 `Constraint IDs:`、短全局不变量列表；有理由的 `none` 遵守[整包就绪检查](../../rope-shape/references/architecture-continuity.md#package-readiness-gate)。
5. **测试边界与先例：**PRD Testing Decisions 的边界，加一个先例路径。

**必需的操作契约（不计为内容载荷）：**

- **TDD 模式：**行为代码默认 `required`，给聚焦 red 命令、有效失败信号与 green 命令（全套测试属于 issue 级证据，不得要求每个叶子都运行）；豁免写 `waived (<kind>)` 及理由。父编排器核实 [TDD 手册](tdd.md) 存在并将安装绝对路径写入 Required reading（不转发正文；路径不可访问时保持阻塞，不能跳过阅读）；纠偏与回退叶子同要求。
- **Required reading：**生效 spec/ADR 路径及章节。实现者编辑前阅读并记录 ≤3 行架构落点，返回实际阅读记录与落点引用，见[架构检查](architecture-gates.md)。
- **返回格式：**
  - 摘要、改动路径；worktree 模式返回交付分支及 `git rev-parse HEAD` 提交号；shared 模式返回提交号，或由父编排器代提交时返回干净 diff 与测试通过摘要。
  - 已验证验收行为、red/green 证据（豁免项说明理由）。
  - 已检查约束 ID、来源阅读与架构落点引用、处置冲突、受影响检查及例外差异。
  - 需修正或补充的 `map.md` 行（由父编排器统一落盘）。
  - 按类别列出的阻塞，以及 worktree 的 `setup: ran <cmd>` / `setup: no-op`。
  - 返回检查载荷：每个 Required evidence ID 映射到实际输出或产物路径。
- **worktree 交付步骤：**提交全部工作使 `git status --porcelain` 为空，再 `git branch -f <delivery branch> HEAD`；宿主清理分支不能作合并路由名。
- **产物与边界：**prd/tasks/e2e、约束包、`map.md`（无则写 `map: none`）、specs、worktree 第 0 步准备、禁止嵌套派生、提交规则、Blocked by / Scope。

<a id="return-gate-reconciliation--defense-budget"></a>
## 返回证据核对与防御预算

每次落地做机械表格核对，不做代码审查：

```md
| 证据项 ID | 要求来源（矩阵行 / 约束 ID） | 返回输出 / 路径 | verdict |
| --- | --- | --- | --- |
| S2-E1 重命名后崩溃 | B4 | 粘贴 pytest 输出 | ok |
| S2-E2 并发 get-or-create | B5 | 缺失 | BOUNCE |
| S2-A1 来源阅读与编辑前落点 | D1 | 工作日志路径 | ok |
```

- 出现 `BOUNCE` 时，父编排器只携带缺失证据 ID 重新派发，不重开已满足项；架构证据缺项退回，架构冲突暂停落地等待解决，见[架构检查](architecture-gates.md)。
- 父编排器不重读实现、不重跑测试、不下审查结论；结束审查是唯一审查点。
- **防御预算：**纠偏简报中，shaped 行为矩阵 / 约束包之外的新验收要求必须为 **0**。发现真缺口回 shape 重切，或记为 `tasks.md` 非阻塞备注。

<a id="human-gate-panel"></a>
## 人工授权面板

多个待授权项一次批量展示，每项列出受影响切片、请求批准的具体动作、影响范围，以及其他独立工作线继续或暂停的状态：

```md
## Human Gate Panel（2 项待确认）
1. [S5] 批准 fail-open 改 fail-closed；影响范围：摘要检查路径。
   S2/S3 继续，S4 暂停。
2. [S8] 批准破坏性 worktree 清理；影响范围：无未合并工作。
   所有执行线继续。
```

<a id="commit-rules"></a>
## 提交规则

- 每个完成切片独立提交，审查修复独立提交，不合并无关切片；未被要求时不 push / merge / rebase。

<a id="handoff-checklist"></a>
## 交接清单

- 各切片提交齐全；结束审查结论、修复轮次及身份已记录；E2E 阶段结论已记录，各项终态，工作树干净。
- `tasks.md` 已记录架构来源 / 落点证据、声明的检查覆盖、逐项例外差异审查及已定处置。

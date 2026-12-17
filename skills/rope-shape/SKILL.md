---
name: rope-shape
description: 将澄清后的需求整理为 .rope issue 包，包含 PRD、切片、行为矩阵和 E2E。用于 rope-grill 之后，或用户要求在 .rope/issues 下 shape、出 PRD、拆切片时。
---

<a id="rope-shape"></a>
# Rope Shape：需求成形

父编排器将已澄清需求整理为 **issue 包**，保存到 `.rope/issues/<slug>/{prd,tasks,e2e}.md`。使用 issue、PRD 和切片描述本次工作；稳定架构契约仍保存在 `.rope/specs/`。

模板：[issue 包](references/issue-package.md)。
测试边界选址：[边界设计](references/seam-design.md)。
架构影响与约束包：[架构连续性](references/architecture-continuity.md)。
E2E 分类、授权和图术语：[授权与术语](references/gates-and-vocab.md)。

默认在同一会话交给 `rope-go`。

写入说明、简报或记录时，遵守[中文文档写作规则](../rope-grill/references/content-design.md)。

<a id="workflow"></a>
## 工作流程

1. 读取 `.rope/GLOSSARY.md`（旧文档按[现行文档契约](../rope-clear/references/current-docs.md#project-language)查找）、routes、架构连续性及相关 adr/research/specs。
2. 按[交接契约](../rope-harness-presets/references/role-schema.md#exploration-and-validation-handoff)使用 explore，只调查足以确定公共接口与验证**边界**的内容。请求来源位置、消费者、已有测试边界、文件归属及依赖事实。父编排器决定契约、架构处置、切片及依赖边，并编写完整的 PRD、tasks 和 E2E 文件。只委派事实采集；设计判断和整包起草由父编排器负责。有探索事实时初始化 `<issue>/map.md`（每行一个带路径和日期的事实，供叶子共同定位）；无需探索的小包可省略。
3. 补齐 `routes.md` 的仓库契约；已有仓库可直接从这里接入，无需重跑 rope-init：
   - `Worktree setup:`：先查证新 worktree 如何具备测试条件；仅在存在无法查证且影响执行的缺口时询问用户；优先先检查再执行的幂等脚本，也可 `host-managed`。
   - `Test tiers:`：依据 go 的 execution-rules 推导，无需人工；耗时预算与推导说明只保留在该参考文档。
   - `Test policy:`：`fast-iteration` | `full-at-freeze`；允许缺省，由测试阶梯决定。
4. 探测宿主能否派生隔离的 worktree 子代理；在 tasks.md 头部记录 `Execution mode: worktree | shared`，并用一句话说明验证方式。go 使用此记录；实际能力不符时可降级 shared，但必须说明原因。
5. 检查架构影响触发项，记录 `required`，或附轻量检查说明的 `not-applicable`。`required` 必须**在切片前**读取生效来源章节，记录每项来源状态、处置、不变量、禁止捷径、证据、范围和冲突。无来源时写经风险评估的新决策候选。高风险候选、替代、例外和冲突交用户确认。
6. **检查调研记录。** PRD 必须引用 `.rope/research/` 结论，或记录 `research: not-needed` 及原因；两者都没有时返回 grill。
7. **编制切片提纲并检查依赖图与粒度。** 父编排器核对每片的标题、用户可见结果、`Blocked by`（逐边标分类）、矩阵行 ID、约束 ID 和证据要求；从 `Blocked by` 推导依赖层级和独立切片簇，计算初始就绪数、各层宽度、最长阻塞链和跨层偏好边，并按宿主能力安排并行与合并顺序。默认采用窄切片；多个独立切片簇默认保留一包并按依赖图执行，确有独立交付需要时自行拆包。不要求用户批准切片、波次或串并行，只向用户简要告知安排和影响；若安排会改变目标、范围、费用、交付承诺或风险，先取得相应决定。重新拆分会改变需求时返回 grill。
8. **编写完整 issue 包（`prd.md`、`tasks.md`、`e2e.md`）。**
   - `prd.md` 包含 3–5 个单句的 `## Contract Note`（直接投影自 Behavior Contract 与失败可见性）、Testing Decisions（声明架构检查与例外路径）及完整架构约束包。
   - `tasks.md` 写入图摘要、Behavior Matrix（带行 ID）和切片定义（每片含约束 ID、必读来源路径及章节、架构落点证据要求）。
   - `e2e.md` 只记录模拟无法证明的**真实环境行为**，不重复切片级测试；标记每项的**验证机制**与已知动作风险，在 shape 解决已知需人工批准的动作授权；`Executor` 留待 go 阶段按实时宿主能力探测确定。
9. **执行整包就绪检查。** 依据[授权与术语](references/gates-and-vocab.md)及[架构连续性](references/architecture-continuity.md#package-readiness-gate)确认整包无缺失或占位字段。
10. **核对契约摘要与已有授权并提交。** 向用户提供 Contract Note 摘要；与 grill 已确定的契约一致时沿用已有授权并继续，不要求再次确认或通读完整 PRD。出现实质变化或未授权取舍时，只就变化及后果请求决定。授权齐备后自动本地提交 issue 包（不夹带无关改动，不因此要求推送）。
11. **交接。** 整包已提交、就绪检查通过、每项适用架构决定均有明确处置、已知授权项均已决定，才能交给 `rope-go`（记录了阻塞项并不代表已就绪）。交接时提供 issue 路径和提交号，已有实现授权时默认同会话直接继续，不新增审批；若用户仅授权规划或要求暂停，按[下一步交接](../rope-grill/references/grilling.md#next-action-handoff)在末尾给出编号选项。

<a id="guardrails"></a>
<a id="护栏"></a>
## 执行限制

- 不写功能代码；契约、测试边界、处置、冲突或调研记录未定，不得宣布就绪。
- 高风险新决策候选阻塞 shape；`not-applicable` 仍须记录触发项检查。
- 每个切片必须能在一个全新上下文窗口内完成。不得为回避拆分问题而合并互不依赖的切片簇。不写易过时的逐文件计划，只写公共接口与边界。
- 第 10 步核对契约摘要与已有授权；已有决定不得因阶段切换而重复审批。
- 迁移接口边界的切片必须有消费者全量检查证据，见 gates-and-vocab。

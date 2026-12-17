---
name: rope-grill
description: 对照 .rope 文档追问需求，形成可交给 shape 的契约，明确行为、架构影响和决策处置。用于切片前澄清功能，或讨论 ADR/spec 的继承方式。
---

<a id="rope-grill"></a>
# Rope Grill：需求澄清

澄清用户需要的行为，记录已确认决定，并形成可交给 shape 的契约。父编排器负责判断和交接；与用户交流时，使用具体的产品语言。

按需读取以下参考文档：

- [访谈指南](references/grilling.md)：区分事实与决策，组织问题轮次，检查就绪条件。
- [文档格式](references/doc-formats.md)：选择决定和事实的保存位置。
- [中文文档写作规则](references/content-design.md)：组织信息，明确动作，保持术语和协议一致。
- [架构连续性](../rope-shape/references/architecture-continuity.md)：记录架构影响及决定的处置方式。

<a id="plain-interview"></a>
## 通俗访谈

与用户沟通时将 Rope 内部术语转为具体产品行为、具体例子和选项代价，所有带选项的问题必须编号；具体话术、术语对照与前沿提问规则见[访谈指南](references/grilling.md#communication)。

<a id="inputs"></a>
## 输入

读取已有的 `.rope/GLOSSARY.md`、`routes.md`、相关 `adr/`、`research/`、`specs/`，以及 routes 指向的代码。旧术语表按[现行文档契约](../rope-clear/references/current-docs.md#project-language)查找。

<a id="context-protective-parent"></a>
## 保护父编排器上下文

1. 父编排器默认按[交接契约](../rope-harness-presets/references/role-schema.md#exploration-and-validation-handoff)将搜索和诊断交给 explore 叶子工作者。独立查询并行派发。等待探索结果时，只推迟依赖该结果的问题，其余问题继续。每份调研简报必须声明问题、来源、输出路径和返回格式，见[探索调研模式](../rope-harness-presets/references/explore-research-mode.md)。
2. 已确认决策立即写入 `.rope/`，避免上下文压缩后丢失。
3. 读取叶子摘要和产物路径，不加载完整执行轨迹。
4. 禁止要求叶子再派生叶子。

<a id="workflow"></a>
## 工作流程

1. 复述目标，并指出可能存在歧义的地方。
2. **提问前核验事实与调研底线。** 先查证代码、文档和库能回答的事实，不让用户回答可查证问题。涉及新机制、外部平台集成或成熟做法判断时，按[调研底线](references/grilling.md#research-floor)在决策轮次前并行派发调研；纯内部小改动可跳过外部调研，但须记录 `research: not-needed` 及原因（路径确定后写入 `prd.md` 或 `quick.md`）。
3. 核对项目术语。遇到模糊词、术语冲突或用户描述与代码不符时，先澄清再继续。
4. 明确 **Behavior Contract** 的六个字段，见[行为契约字段](references/grilling.md#behavior-contract-fields)。
5. 检查架构影响。定向阅读术语表、routes、接口边界和相关 ADR/spec，判断 `required` 或 `not-applicable`（附轻量触发项说明）；命中触发项且涉及需用户确认的处置（如 `supersede`、`exception` 或高风险新候选）时，必须在 shape 前确定处置方式，正式落盘在 `prd.md`（完整流程）或 `quick.md`（小任务）。
6. 按[前沿轮次](references/grilling.md#design-tree--frontier-rounds)提问，优先解决产品和设计问题；批量问题优先使用宿主结构化提问工具，不可用时改用同内容纯文本。
7. 持续推进访谈：回答分支问题，复述用户选中项后进入下一个未阻塞问题；除非用户要求暂停，否则不等待“继续”。
8. 用具体场景检查主路径、失败可见性和禁止的实现捷径。
9. **及时沉淀决定。** 上下文压缩可能丢失聊天内容，因此不得将写入推迟到访谈结束：每轮结束前，把符合长期文档门槛的决定（术语、ADR、外部调研、稳定契约）立即写入 `.rope/` 对应目录（见[文档格式](references/doc-formats.md)）；单次需求专属的行为决定、调研豁免及架构处置结论保留在回顾中，待路径确定后立即写入 `prd.md` 或 `.rope/issues/<slug>/quick.md`。
10. **对齐目标并选择执行路径。** 用 3–6 点回顾目标、行为和关键决定。已有用户指令或回答足以确定契约时，记录授权来源并继续，不重复要求确认；仍有影响结果的歧义或关键取舍时，集中提问并等待答案。按[授权规则](../rope-shape/references/gates-and-vocab.md#gate-approval-rules)，由父编排器依据风险、不确定性、上下文容量及 quick 停止线选择 quick 或完整流程，告知选择和原因，不要求用户选择流程。路径未定前不提前创建完整 issue 包。用户只要求讨论或规划时，不自行进入实现。
11. **检查完成条件并交接。**
    - 完整流程：确认[就绪清单](references/grilling.md#ready-for-shape-checklist)全部满足且契约已有明确授权；已有实现授权时默认在同一会话交给 `rope-shape`。
    - 小任务快速路径：确认满足 quick 准入且未触及停止线；已有实现授权时默认在同一会话交给 `rope-quick`，将回顾与已确认决定一并移交并写入 `.rope/issues/<slug>/quick.md`。
    - 仅要求讨论/规划或需要暂停等待用户时，按[下一步交接](references/grilling.md#next-action-handoff)在末尾提供 2–3 个编号选项；只有切换会话时才准备跨窗口交接文本。

<a id="guardrails"></a>
<a id="护栏"></a>
## 执行限制

- 不写功能实现代码；目标和执行路径确定前不创建 issue 包。
- 选项必须编号，单独的选项数字就是有效答案。
- 不把可回答的不确定性留作“实现分支”。
- 长期有效决定必须当轮写入 `.rope/`，单次需求决定在路径确定后立即写入 `prd.md` 或 `quick.md`，不得长期只留在聊天中。
- 涉及 schema、依赖、认证、部署、生产或共享环境时，检查具体动作及其影响，按授权规则处理；不能仅凭类别名称要求确认。破坏性操作或超出既有授权的动作必须取得明确授权。

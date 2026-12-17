---
name: rope-review-fix
description: 审查本次改动集的可维护性与顶层设计，分级修复必修和应修项，并在修复后执行一次意外修改与行为偏移检查及最终修正。用户要求审查或清理当前改动时按名称调用。
---

# Rope Review Fix：改动审查与修复

审查本次改动集：先做可维护性与顶层设计发现并分级修复，再在修复后检查意外修改与行为偏移，最多做一次最终修正后结束。

## 步骤

1. 确定审查范围。读取工作区改动；用户指定 base 或提交范围时，以用户指定为准。范围不明确时先问用户，不要自行假设。
2. 创建本轮产物目录 `.rope/reviews/<YYYY-MM-DD>-<head-sha>/`，派发 2 个独立子代理（可并行）执行首轮审查：
   - **可维护性审查**：按 [review-checks.md](references/review-checks.md) 检查改动及其上下游调用链，结果写入 `findings.md`（从 `可维护性-01` 起编号）。
   - **顶层设计与模块层次审查**：按 [top-level-design-checks.md](references/top-level-design-checks.md) 检查相关模块层次与过度嵌套，结果写入 `findings-architecture.md`（从 `顶层设计-01` 起编号）。
   完成后在对话中输出简短汇总。
3. 重新读取 `findings.md` 和 `findings-architecture.md`，按 [disposition-rules.md](references/disposition-rules.md) 定级并合并重复项（保留原编号），结果写入同目录的 `decisions.md`。
4. 重新读取 `decisions.md` 并实施修复，只修改 `必修` 和 `应修` 项。
5. 修复完成后，派发独立子代理按 [unintended-changes-checks.md](references/unintended-changes-checks.md) 检查审查范围内最近所有修改（包含步骤 4 刚实施的修复），排查无关改动与意外行为偏移，结果写入 `findings-unintended.md`（从 `意外修改-01` 起编号）。
6. 重新读取 `findings-unintended.md`，按 [disposition-rules.md](references/disposition-rules.md) 定级并追加到 `decisions.md` 的 `## 意外修改处置` 节。如果存在 `必修` 或 `应修` 项，**最后修改一次**后直接结束（不再循环重跑检查）；无则直接结束。最终报告两轮已实施项、未实施项及原因。

## 产物

- `findings.md`：可维护性审查发现（`可维护性-01` 起）。
- `findings-architecture.md`：顶层设计与模块层次审查发现（`顶层设计-01` 起）。
- `findings-unintended.md`：修复后的意外修改与行为偏移审查发现（`意外修改-01` 起）。
- `decisions.md`：首轮处置及 `## 意外修改处置` 的逐项级别、理由与修复建议。

`<head-sha>` 是审查开始时 `HEAD` 的短 SHA。产物目录不存在时创建；目录已存在时追加 `-2`、`-3`，不要覆盖上一轮。不在 Git 仓库时，目录名只用日期。

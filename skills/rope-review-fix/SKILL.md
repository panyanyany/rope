---
name: rope-review-fix
description: 审查本次改动集的可维护性、意外修改与顶层设计，输出分级发现，并只修复必修和应修项。用户要求审查或清理当前改动时按名称调用。
---

# Rope Review Fix：改动审查与修复

审查本次改动集：先记录发现，再逐项处置，最后只实施必修和应修项。

## 步骤

1. 确定审查范围。读取工作区改动；用户指定 base 或提交范围时，以用户指定为准。范围不明确时先问用户，不要自行假设。
2. 创建本轮产物目录 `.rope/reviews/<YYYY-MM-DD>-<head-sha>/`，并派发 3 个独立子代理（可并行）分别执行以下审查环节：
   - **可维护性审查**：按 [review-checks.md](references/review-checks.md) 检查改动及其上下游调用链，结果写入 `findings.md`（从 `可维护性-01` 起编号）。
   - **意外修改与行为偏移审查**：按 [unintended-changes-checks.md](references/unintended-changes-checks.md) 检查最近所有修改，排查无关改动和意外的行为偏移，结果写入 `findings-unintended.md`（从 `意外修改-01` 起编号）。
   - **顶层设计与模块层次审查**：按 [top-level-design-checks.md](references/top-level-design-checks.md) 从顶层设计角度检查相关模块层次、关系是否清晰易懂以及是否过度嵌套，结果写入 `findings-architecture.md`（从 `顶层设计-01` 起编号）。
   全部子代理完成后，在对话中输出简短汇总（三份发现文件均已落盘）。
3. 重新读取 `findings.md`、`findings-unintended.md` 和 `findings-architecture.md`，按 [disposition-rules.md](references/disposition-rules.md) 给每项定级（不同环节指向同一底层问题时合并为一条并保留全部原编号），把结果写入同目录的 `decisions.md`。
4. 重新读取 `decisions.md` 并实施修复。只修改必修和应修项。完成后报告已实施项、未实施项及原因。

## 产物

- `findings.md`：可维护性审查发现。文件开头记录审查范围和基线；每项从 `可维护性-01` 起编号，附 `path:line` 和一句修复建议。
- `findings-unintended.md`：意外修改与行为偏移审查发现。文件开头记录审查范围和基线；每项从 `意外修改-01` 起编号，附 `path:line`、原行为与现行为差异及一句修复建议。
- `findings-architecture.md`：顶层设计与模块层次审查发现。文件开头记录审查范围、基线及模块关系概览；每项从 `顶层设计-01` 起编号，附 `path:line`（或模块路径）和一句简化建议。
- `decisions.md`：汇总三份发现文件的逐项处置级别、理由和修复建议。

`<head-sha>` 是审查开始时 `HEAD` 的短 SHA。产物目录不存在时创建；目录已存在时追加 `-2`、`-3`，不要覆盖上一轮。不在 Git 仓库时，目录名只用日期。

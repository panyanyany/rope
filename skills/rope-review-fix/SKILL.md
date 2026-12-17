---
name: rope-review-fix
description: 审查本次改动集的可维护性与顶层设计，分级修复必修和应修项，并在修复后执行一次意外修改与行为偏移检查及最终修正。用户要求审查或清理当前改动时按名称调用。
disable-model-invocation: true
---

# Rope Review Fix：改动审查与修复

对本次改动集执行两阶段审查与受控修复：首轮发现并修复可维护性与顶层设计问题，随后核查意外修改与行为偏移并最多做一次最终修正。

## 步骤

1. **确定范围、基线与目标**：主代理读取工作区改动，并结合对话上下文、提交记录或任务文档确认本次改动目标与原始基线；用户指定 base 或提交范围时，以用户指定为准。审查范围不明确，或无法从现有上下文确认改动目标时，再先问用户，不要自行假设。
2. **首轮独立审查**：主代理创建本轮产物目录 `.rope/reviews/<YYYY-MM-DD>-<head-sha>/`，派发 2 个独立子代理（可并行）分别按以下清单审查（审查子代理不得修改源码或测试文件，只写入指定发现文件）：
   - **可维护性审查**：按 [review-checks.md](references/review-checks.md) 检查改动及其上下游调用链，写入 `findings.md`。
   - **顶层设计与模块层次审查**：按 [top-level-design-checks.md](references/top-level-design-checks.md) 检查相关模块层次与依赖结构，写入 `findings-architecture.md`。
   两位子代理完成后，主代理在对话中输出简短汇总。
3. **首轮处置定级**：主代理重新读取 `findings.md` 和 `findings-architecture.md`，按 [disposition-rules.md](references/disposition-rules.md) 定级并合并重复项（保留原编号），结果写入同目录 `decisions.md` 的 `## 首轮处置` 节。
4. **首轮修复**：主代理重新读取 `decisions.md`，按其中的位置与建议只修改 `必修` 和 `应修` 项（需要上下文时回查对应发现文件）。如果首轮无 `必修` 或 `应修` 项，不修改代码，直接进入步骤 5。
5. **意外修改与行为偏移检查**：无论步骤 4 是否修改代码，主代理均派发独立子代理按 [unintended-changes-checks.md](references/unintended-changes-checks.md) 执行检查，并传入本次改动目标、首轮 `decisions.md` 以及审查范围内从原始基线到当前状态的完整差异（覆盖原始改动集与步骤 4 修复，不包含审查范围外的其他工作区改动）。审查子代理不得修改源码或测试文件，结果写入 `findings-unintended.md`。
6. **最终处置与收尾**：主代理重新读取 `findings-unintended.md`，按 [disposition-rules.md](references/disposition-rules.md) 定级并追加到 `decisions.md` 的 `## 意外修改处置` 节。如果存在 `必修` 或 `应修` 项，主代理按其中的位置与建议**最后修改一次**后直接结束（不再循环重跑检查）；无则直接结束。主代理最终报告两轮已实施项、未实施项及原因。

## 产物

本轮全部产物（`findings.md`、`findings-architecture.md`、`findings-unintended.md`、`decisions.md`）写入 `.rope/reviews/<YYYY-MM-DD>-<head-sha>/`；各文件的编号前缀与字段要求见对应参考文件。

`<head-sha>` 是审查开始时 `HEAD` 的短 SHA。产物目录不存在时创建；目录已存在时追加 `-2`、`-3`，不要覆盖上一轮。不在 Git 仓库时，目录名只用日期。

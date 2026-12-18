---
name: rope-review-fix
description: 审查本次改动集的可维护性与顶层设计，分级修复必修和应修项，再检查一次意外修改与行为偏移，按需修复后统一验收。用户要求审查或清理当前改动时按名称调用。
disable-model-invocation: true
---

# Rope Review Fix：改动审查与修复

对本次改动集执行两轮审查。首轮检查可维护性与顶层设计，第二轮核查意外修改与行为偏移。每轮按定级结果修复，最后统一验收。

## 步骤

1. **确定范围、基线与目标**：主代理读取工作区改动，并结合对话上下文、提交记录或任务文档确认本次改动目标与原始基线；用户指定 base 或提交范围时，以用户指定为准。审查范围不明确，或无法从现有上下文确认改动目标时，再先问用户，不要自行假设。
2. **首轮独立审查**：主代理创建本轮产物目录 `.rope/reviews/<YYYY-MM-DD>-<head-sha>/`，优先并行派发 2 个独立子代理，分别按以下清单审查。审查子代理不得修改源码或测试文件，只写入指定发现文件。
   - **可维护性审查**：按 [review-checks.md](references/review-checks.md) 检查改动及其上下游调用链，写入 `findings.md`。
   - **顶层设计与模块层次审查**：按 [top-level-design-checks.md](references/top-level-design-checks.md) 检查相关模块层次与依赖结构，写入 `findings-architecture.md`。
   两位子代理完成后，主代理在对话中输出简短汇总。
3. **首轮处置定级**：主代理重新读取 `findings.md` 和 `findings-architecture.md`，按 [disposition-rules.md](references/disposition-rules.md) 定级并合并重复项（保留原编号），结果写入同目录 `decisions.md` 的 `## 首轮处置` 节。
4. **首轮修复**：主代理重新读取 `decisions.md`，按其中的位置与建议只修改 `必修` 和 `应修` 项（需要上下文时回查对应发现文件）。如果首轮无 `必修` 或 `应修` 项，不修改代码，直接进入步骤 5。
5. **意外修改与行为偏移检查**：无论步骤 4 是否修改代码，主代理均派发独立子代理按 [unintended-changes-checks.md](references/unintended-changes-checks.md) 执行检查，并提供本次改动目标、首轮 `decisions.md` 和从原始基线到当前状态的完整差异或其文件路径。差异须覆盖原始改动集与步骤 4 的修复，排除审查范围外的其他工作区改动。审查子代理不得修改源码或测试文件，结果写入 `findings-unintended.md`。
6. **最终处置与收尾**：主代理重新读取 `findings-unintended.md`，按 [disposition-rules.md](references/disposition-rules.md) 定级并追加到 `decisions.md` 的 `## 意外修改处置` 节。如果存在 `必修` 或 `应修` 项，主代理按其中的位置与建议**最后执行一轮审查修复**。审查到此结束。主代理按下方策略完成验收，报告验收结果、两轮已实施项、未实施项及原因。

## 验证策略

- 修复期间仅做聚焦验证，全部修复完成后由主代理统一验收。复用仍有效的验证结果，验收失败时修复并复验，不重启审查流程。
- 独立任务优先并行，避免重复测试、构建和部署。
- 大型差异和日志落盘，通过文件路径传递，按需读取。

## 产物

本轮全部产物（`findings.md`、`findings-architecture.md`、`findings-unintended.md`、`decisions.md`）写入 `.rope/reviews/<YYYY-MM-DD>-<head-sha>/`；各文件的编号前缀与字段要求见对应参考文件。

`<head-sha>` 是审查开始时 `HEAD` 的短 SHA。产物目录不存在时创建；目录已存在时追加 `-2`、`-3`，不要覆盖上一轮。不在 Git 仓库时，目录名只用日期。

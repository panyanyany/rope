---
name: rope-prompt-review
description: 评审并优化现有提示词（单篇系统或业务 prompt、AGENTS.md/CLAUDE.md、或 SKILL.md 技能文档集）。排查前后矛盾与过度细化膨胀，自动修复明确问题，并在修改后强制执行一轮意外行为偏移自检。用户要求“评审提示词”“精简提示词”“检查提示词矛盾”“优化 prompt 或 skill”时使用。
---

<a id="rope-prompt-review"></a>
# Rope Prompt Review：提示词评审与精修

评审并优化单篇提示词或跨文件提示词集：先发现矛盾与膨胀，再分级修复明确问题，最后对实际改动执行意外偏移自检。

## 规模分流

- **单篇轻量模式**（单个提示词文件或对话中粘贴的短提示词，通常 ≤200 行且无跨文件引用）：单轮完成发现、定级、修改（对话文本直接在回复给出修订版）与改后偏移自检，不强制落盘。
- **多文件 / 技能集模式**（多个提示词文件、`SKILL.md` 与 `references/`、或跨文档指令集）：创建本轮目录 `.rope/prompt-reviews/<YYYY-MM-DD>-<target>/`（`<target>` 取目标目录或主题短名；目录已存在时追加 `-2`、`-3` 不覆盖），派发独立子代理分视角审查并落盘。

## 步骤

1. **确定审查范围与基线**：明确目标提示词（文件或对话文本）及关联约束文档（如架构决策、测试、宿主配置）。范围不明确时先问用户，不要自行假设。
2. **分视角发现（只记录问题与证据，不定级）**：
   - **矛盾与完整性审查**：按 [contradiction-checks.md](references/contradiction-checks.md) 执行；多文件模式派独立子代理写入 `findings-contradictions.md`（从 `矛盾-01` 起编号）。
   - **膨胀与过度细化审查**：按 [bloat-checks.md](references/bloat-checks.md) 执行；多文件模式派独立子代理写入 `findings-bloat.md`（从 `膨胀-01` 起编号）。
3. **定级、修改与机械校验**：按 [disposition-and-drift.md](references/disposition-and-drift.md) 分级（多文件模式合并重复发现、保留原编号写入 `decisions.md`），只自动修改 `必修` 与 `应修`（`待确认` 优先于自动修复）。若目标仓库存在冒烟测试或链接校验脚本，修改后立即运行并就地修绿机械报错（如断链、格式错误）。
4. **改后意外偏移自检**：只要本轮实施了实际修改，必须对照改前 `git diff`（或原文快照）执行[意外偏移自检](references/disposition-and-drift.md#post-edit-drift-check)；无实际修改则显式跳过。多文件模式派发未参与修改的独立只读子代理写入 `findings-drift.md`（从 `偏移-01` 起编号）。自检**只报告偏移项与回调建议，不自动二次修改**。

## 执行限制

- 不得借文字整理削弱原规则强制力、删改协议字段或已有锚点，也不得新增未要求的审批与验收步骤。
- 完成后汇报已实施项、`待确认` 项、校验结果与偏移自检结论。未经用户明确要求，不执行 `git commit`、`git push` 或覆写全局安装目录。

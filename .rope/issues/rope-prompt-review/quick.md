# Rope Prompt Review — Quick Record

- **Status**: done
- **Path choice**: `rope-quick`（新增单个纯 Markdown 技能，无新架构决策，未触及停止线，可在单窗口内完成并由冒烟测试验证）
- **Research**: `.rope/research/prompt-review-principles.md`
- **Architecture Impact**: `not-applicable`（沿用现有 `skills/rope-*/` 打包、可移植性、内容设计与冒烟测试契约，不改动既有 ADR/spec）

## Grill 决策摘要（用户确认）

1. **适用对象**：通用（单篇系统/业务提示词 + 代理配置与技能文档集如 `AGENTS.md`/`CLAUDE.md`/`SKILL.md` 及 `references/`）。
2. **修改边界**：自动修复明确问题（`必修`/`应修`），涉及改变流程门槛/停止线/协议字段或删除独立文件的项归为 `待确认`；改完后强制执行一轮独立“意外偏移自检”并只输出偏移建议，不自动二次修改。
3. **执行模式**：按规模自适应——单篇短提示词单轮速审；多文件或技能集派发独立子代理分视角审查并落盘至 `.rope/prompt-reviews/<YYYY-MM-DD>-<target>/`。
4. **命名**：`rope-prompt-review`（归属 `rope-*` 命名体系，随 `rope add` 分发与镜像同步）。

## 交付与验证结果

- **新增文件**：`skills/rope-prompt-review/SKILL.md`（29 行）及 `references/{contradiction-checks,bloat-checks,disposition-and-drift}.md`（合计 80 行）；外部原则调研落盘 `.rope/research/prompt-review-principles.md`。
- **TDD waiver**: `docs-only`（纯 Markdown 技能规则）。
- **验证命令与结果**：
  - `node --test tests/*.test.mjs`：3/3 通过（frontmatter、相对链接解析、CLI 安装）。
  - `grep -rn "ADR [0-9]" skills/`：0 命中。
  - 全仓 54 个 Markdown 文件相对路径与 `#anchor` 校验：0 断链、0 断锚点。
- **文档同步**：已新增 `.rope/research/prompt-review-principles.md`；`GLOSSARY`/`specs`/`adr` 无需改动（未引入新术语、代码契约或架构决策）。
- **人工余项**：待用户确认后重装全局 CLI 与 `~/.agents/skills/` 并提交推送。

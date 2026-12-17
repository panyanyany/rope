# 提示词评审与防膨胀原则调研

- **调研日期**：2026-12-17
- **问题**：如何约束 AI 编写与迭代提示词，避免过度细化、上下文膨胀与前后矛盾？

## 已验证的一手来源结论

1. **合适高度（Right Altitude，Anthropic Context Engineering）**
   - 提示词存在“金发姑娘区间”：过于空泛缺乏行为信号，过于细化（穷举 `if-else` 与微规则）则成为前沿模型的枷锁，消耗注意力预算并降低泛化能力。应写清高层判断原则与边界，而非微观剧本。
2. **自由度匹配与渐进披露（Degrees of Freedom & Progressive Disclosure，Anthropic Claude Agent Skills）**
   - 按任务脆弱度分配约束强度：高风险/不可逆操作用低自由度（命令/硬步骤），半结构化任务用中自由度（模板），高判断任务用高自由度（目标与底线）。
   - 采用 3 层渐进披露：启动仅加载元数据，激活读精简主文档，细则按需加载单层 `references/`，避免把后期或异常内容常驻上下文。
3. **重结果轻微路径（Outcome over Micro-Path，OpenAI 推理模型指南）**
   - 推理模型具备原生内部规划能力；应清晰陈述成功标准、约束与输出格式，减少“逐步思考”类微观步骤与冗长否定清单。
4. **指令预算与代码优先（Instruction Budget & Code over Prose，AGENTS.md / HumanLayer / Claude Code 消融实践）**
   - 根指令文件（如 `AGENTS.md` / `CLAUDE.md`）建议控制在 200 行以内；不能容忍例外的规则应下沉到 linter、测试或 hook，而非堆砌文本。
   - **消融删减（Prompt Ablation）**：Anthropic 对 Claude Code 系统提示词删去 >80% 历史补丁而编码评测零退化；“删掉不影响行为即删除”与“先草稿后删减（Draft-then-Prune）”是防膨胀的核心手段。

## 对 Rope 的启示

- `rope-prompt-review` 应采用“矛盾检查 + 膨胀检查 → 分级自动修复明确项（高风险改动留待确认）→ 强制改后意外偏移自检”的三段闭环。
- 技能正文自身必须遵守上述原则：只写增量、用行业共识术语压缩、单层按需参考文件。

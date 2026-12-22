---
name: rope-tech-article-review
description: 通用技术文章双路只读审核技能，用两个注意力隔离的子代理分别核查「事实、结构与合规」与「扫读结构与短句节奏」，并维护单一审核规范来源。既可独立审核任意技术文章或已发布博客，也可供其他文章类技能直接调用。
---

<a id="rope-tech-article-review"></a>
# Rope Tech Article Review：技术文章双路审核

使用两个注意力隔离的只读子代理审核技术文章（默认并行），只输出可执行修订清单、不直接改稿。全部业务审核标准以 [审核规范](references/review-guide.md) 为唯一来源，调用方只引用、不复制规则正文。

## 输入契约

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `article` | 是 | 待审核文章的文件路径或对话内粘贴的正文 |
| `writingGuidePath` | 否 | 对应体裁写作规范路径（如教程规范或科技博客规范） |
| `sourcePath` | 否 | 事实依据或源码资料路径（**仅**交给事实合规路） |
| `outlinePath` | 否 | 已确认大纲路径（**仅**交给事实合规路，核对要点覆盖与授权边界） |
| `mode` | 否 | `both`（默认，双路并行）、`fact`（仅事实合规）或 `readability`（仅可读短句） |
| `outputDir` | 否 | 报告输出目录；传入时写入该目录 |

## 只读审核流程

1. **确定输入与落盘路径**：
   - 调用方传入 `outputDir` 时，将报告写入该目录。
   - 独立审核磁盘文件且未传 `outputDir` 时，默认写入目标项目 `.rope/article-reviews/<YYYY-MM-DD>-<slug>/`（目录已存在时追加 `-2`、`-3`，不得覆盖上一轮）。
   - 对话中直接粘贴的短文可以不落盘，在回复中按维度分段输出。
2. **按 `mode` 派发全新只读子代理**：
   - 若传入非法 `mode` 值，**必须**报错停止，不得静默回退。
   - `mode: both`（默认）：**并行**派发下方两位只读子代理，分别输出 `review-fact.md` 与 `review-readability.md`。
   - `mode: fact`：仅派发事实合规子代理，输出 `review-fact.md`。
   - `mode: readability`：仅派发可读短句子代理，输出 `review-readability.md`；即使调用方传入 `sourcePath` 或 `outlinePath`，也必须忽略不载入。
3. **事实、结构与合规审核子代理（Factual Reviewer，只读）**：
   - 读取 `article`、`sourcePath`（如有）、`outlinePath`（如有）、`writingGuidePath`（如有）与 [审核规范](references/review-guide.md) 的「事实、结构与合规」节。
   - 在只读沙箱内执行离线核查：核验事实、数字、日期、版本、命令、路径、代码表述及链接格式一致性；提供 `sourcePath` 时逐项对照出处，提供 `outlinePath` 时核对要点覆盖与可选推广授权。外链在线可达性校验留给具备网络权限的后续步骤，不得离线虚构可达结论。
   - 从 `事实-01` 起编号，每条附位置、问题类别、精确原句、依据或冲突说明及修订建议，写入 `review-fact.md`；无问题时写明已核查范围并标注 `PASS`。
4. **可读性与短句节奏审核子代理（Readability Reviewer，只读）**：
   - **仅读取** `article`、`writingGuidePath`（如有）与 [审核规范](references/review-guide.md) 的「扫读结构与短句节奏」节，**不得载入 `sourcePath` 或 `outlinePath`**，避免资料细节分散对阅读节奏的注意力。
   - 以真实读者视角逐段通读全文，从 `可读-01` 起编号，每条附位置、问题类型、精确原句与可直接替换的改写示范，写入 `review-readability.md`；无问题时写明已核查范围并标注 `PASS`。

## 后续独立修订配合原则

- 审核阶段只产出清单；实际修订**必须**在另一个全新上下文中完成，避免审改混淆。
- 修订遵循**事实准确优先、兼顾短句节奏**：拆句、轻主语、拆列表与拆括号时，必须完整保留原文有效链接、代码块、版本号、路径、命令、适用条件与 frontmatter 元字段。
- 若文章含 YAML frontmatter `title` 且目标站点由页面模板统一渲染主标题，建议修订后检查正文不以 `#` 或与 `title` 相同的标题开头。

## 执行限制

- 本技能默认只审不改；未经用户明确要求，不得直接修改原稿、执行 `git commit` 或 `git push`，也不得覆写全局技能安装目录。

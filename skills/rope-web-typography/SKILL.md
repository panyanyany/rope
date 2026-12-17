---
name: rope-web-typography
description: 以 UI 设计师与排版工程师视角评审或重构网页版式布局与字体排印。采用主代理调度汇总、子代理分阶段独立执行、每阶段落盘独立文件的流水线，结合 Refactoring UI、Practical Typography、Every Layout、瑞士网格系统、Laws of UX 与 W3C 中文排版需求（CLREQ），依据桌面与移动端实拍截图和客观排印指标输出 P0/P1/P2 分级排版方案与轻量 Token 规范。用户要求“排版评审”“优化排版”“视觉排版”“网页排版”或“字体与布局优化”时使用。
---

# Rope Web Typography：分阶段网页版式与字体排印评审

以 UI 设计师与排版工程师视角主导网页视觉排版评审与重构，目标是用清晰的视觉层级、克制的留白以及精准的中英文排印，降低信息扫读阻力并提升页面可读性与一致性。

## 核心编排原则

单次代理请求的上下文与视觉注意力有限，不得在一次请求中完成全部扫描、截屏与改版设计。主代理与子代理必须按以下编排方式协作：

1. **主代理只负责调度与汇总**：主代理不得直接承担长样式源码细读、批量截屏或逐项排印审计。主代理负责确定评审范围、创建输出目录、按阶段派发子代理、校验阶段产物，并生成最终汇总报告。
2. **每个阶段至少派发一次独立子代理**：每个子代理只聚焦当前单一阶段，保持上下文干净；多页面评审时，可以并行扇出多个独立子代理。
3. **文件驱动交接与断点续跑**：每个阶段必须将产物写入独立文件，下一阶段只读取前序产物文件作为输入。如果某阶段文件已存在且用户未要求重跑，直接复用该文件并从下一阶段继续。

## 适用模式

- **排版评审模式**（已有页面或应用）：按下方 5 阶段流水线执行，先采证测量再定级。
- **版式设计模式**（新页面或改版）：先派发独立子代理产出 `01-tokens-audit.md`（或目标 Token 规范）与线框级版式方案，经用户确认后再进入样式编码。

## 标准 5 阶段流水线与落盘结构

产物统一落盘至 `.rope/ui-reviews/<target>-<YYYY-MM-DD>/`。同日重跑时在目录名后追加 `-2`、`-3`，不得覆盖上一轮产物。批量评审多页面时，按页面在目录下拆分子文件 `pages/<id>.md`。

| 阶段 | 执行者 | 输入 | 必须产出的独立文件 |
| --- | --- | --- | --- |
| **Step 1：样式资产与 Token 盘点** | 独立子代理 | 目标路由、HTML/CSS/组件源码 | `01-tokens-audit.md`（现有字号、行高、字重、间距、色彩、边框、阴影与断点全量分布，标出魔法数字与层级失序） |
| **Step 2：真机实拍与客观排印采集** | 独立子代理 | `01-tokens-audit.md`、线上或本地预览地址、[responsive-primitives.md](references/responsive-primitives.md) | `02-visual-capture.md` 与 `screenshots/`（桌面 `1366×900` 或 `1440×900` 及移动 `390×844` Chromium 实拍；环境具备 Playwright WebKit 时，同步运行移动 `390×844` WebKit 抽检，按 `responsive-primitives.md` 核查工具栏并排 `<select>` 与搜索/文本类 `<input>` 的 `appearance: none` 与计算高度；同日已有 `rope-product-manager` 同视口截图且页面未变时，仅可复用 Chromium 截图，WebKit 抽检与排印/计算样式采集仍须补齐；直接查看截图的肉眼核查记录、真实渲染字号、行高、行宽字符数、对比度、溢出与换行截断度量） |
| **Step 3：经典排版体系六维深审** | 独立子代理 | `01` 与 `02` 产物、核心样式源码、[responsive-primitives.md](references/responsive-primitives.md) | `03-typography-layout-audit.md`（按下方六维清单、响应式原语规范与经典著作逐项取证，精确到 `path:line` 与截图编号） |
| **Step 4：Token 规范与最小改造方案** | 独立子代理 | `02` 与 `03` 产物、项目架构约定、[responsive-primitives.md](references/responsive-primitives.md) | `04-redesign-spec.md`（去重归并后的 P0 / P1 / P2 清单、轻量 CSS Token 表、原语级最小样式改造方案与前后对照预期） |
| **Step 5：最终汇总与验收清单** | 主代理 | `01`–`04` 全部产物 | `05-final-report.md`（一句话总评、最高杠杆改造项、可执行 Checkbox、客观验收标准及改造后反向挑刺验收门禁） |

## 网页排版必查六维清单

1. **视觉层级与去边框降噪（Refactoring UI）**：
   - 通过字重、明度对比和间距留白建立主次，不要只靠放大字号或套 `1px` 细线框区分信息。
   - 防止“盒中盒”套娃边框，优先用背景明度阶梯、克制阴影或 `16–24px` 留白划分区块；正常态状态与统计文案优先保持无框轻量单行，仅告警或异常态保留边框盒；移动端遵循**通栏表面降级（Edge-to-Edge Mobile）**与**单一标题源**，弹窗保留独立边界，细则见 [responsive-primitives.md](references/responsive-primitives.md)。
   - 同屏区分 Primary、Secondary、Tertiary 三级操作视觉权重，每屏最多保留 1 个强主按钮；高频列表避免同条内为多个链接重复堆砌相同外链或装饰图标噪点（本身已有明确链接样式的主链接不再叠放额外外链图标，仅保留在需提示状态差异的次级标签中）。
2. **字阶、行宽与阅读韵律（Practical Typography + Bringhurst）**：
   - 采用固定模块化字阶（例如 `12 / 14 / 16 / 20 / 24 / 32px`），避免零散魔法字号。
   - 控制正文行宽：英文正文 **45–90 字符**（`max-width: 60ch–72ch`），中文正文 **28–42 汉字**。
   - 控制行高与数字对齐：英文正文行高 `1.4–1.55`，中文正文行高 `1.6–1.75`；大标题收紧至 `1.15–1.28` 并适度收紧字距；数据、时码和表格数字启用 `font-variant-numeric: tabular-nums`。
3. **网格、对齐与现代布局原语（瑞士网格 + Every Layout + Josh Comeau）**：
   - 保持清晰的主对齐轴线与统一栏间距（Gutter），消除元素差 `2–4px` 对不齐的问题。
   - 优先使用现代自适应原语（Stack 纵向节奏、Cluster 标签流、Sidebar 侧栏、Switcher 宽窄切换、Grid 弹性网格、`clamp()` 流体尺度、Container Queries），避免脆弱的硬编码固定像素宽度；表面降级与 `z-index` 层级阶梯须收敛到公共原语，细则见 [responsive-primitives.md](references/responsive-primitives.md)。
4. **间距比例尺与格式塔亲密性（Spacing Scale + Laws of UX）**：
   - 坚持固定间距尺（例如 `4 / 8 / 12 / 16 / 24 / 32 / 48px`）。
   - 组内间距必须显著小于组间间距（至少 `1.5–2×`），让标题明确归属下方内容而不是浮在两组之间；高密度列表项内优先同行横排或合并热区，避免在单条内纵向连续叠加多个全高（如 `44px`）点击框或高行距压低移动端单屏有效条目密度。
   - **触控热区与视觉外壳分离**：需保障 `44×44px` 触控热区的独立行内链接或标签，由外层透明点击区承接舒适触控区域，内层视觉框保持紧凑单行标签尺寸，不得直接撑成巨型胶囊抢占主内容焦点，细则见 [responsive-primitives.md](references/responsive-primitives.md)。
5. **色彩明度、暗色层级与阴影质感**：
   - 避免纯黑 `#000000` 配纯白 `#FFFFFF` 的刺眼对比。暗色界面使用 3–4 阶表面明度（背景、面板、浮层）搭配极细顶部或边缘微高光建立立体层次；正文与次文对比度满足 WCAG AA（`≥ 4.5:1`），表单与控件边界对比度 `≥ 3:1`。
   - 语义强调色遵循 **90/10 克制法则**（90% 中性画布，10% 品牌色与状态色用于聚焦关键信息）；装饰性重风格主题须按断点与暗色模式边界隔离（见 [responsive-primitives.md](references/responsive-primitives.md)）。
6. **中文排印与混排细节（W3C CLREQ + 中文排版指北）**：
   - 中文正文字号不低于 `14–15px`（高频长阅读建议 `15–16px`），避免过细字重导致笔画发虚。
   - 检查中英文及数字混排视觉节奏、全角与半角标点一致性、长标题与长链接的防撑破断行（`overflow-wrap: anywhere` 或 `line-clamp`），以及窄屏单字/孤数换行（Widow，例如说明句末尾单独掉出一个数字或两三个字占整行，必要时在窄屏切换等价紧凑短句）；富文本 / Markdown 表格须隔离正文排版预设并防止中英列宽失衡，细则见 [responsive-primitives.md](references/responsive-primitives.md)。

## 核心参考经典体系对照表

| 排版维度 | 核心参考经典或行业标准 |
| --- | --- |
| 界面视觉层级与组件精修 | 《Refactoring UI》（Adam Wathan & Steve Schoger） |
| 实用字体排印铁律 | 《Butterick's Practical Typography》（Matthew Butterick） |
| 现代自适应 CSS 布局原语 | 《Every Layout》（Heydon Pickering & Andy Bell）、Josh W. Comeau CSS 交互式教程、Google web.dev Learn CSS |
| 网格与比例美学 | 《Grid Systems in Graphic Design》（Josef Müller-Brockmann）、《The Elements of Typographic Style》（Robert Bringhurst） |
| 视觉心理学与扫读路径 | 《Laws of UX》（Jon Yablonski，格式塔原则）、WCAG 2.2 AA 对比度与文本缩放规范 |
| 中文网页排印标准 | W3C《中文排版需求》（CLREQ）、《中文文案排版指北》 |

## 分级标准与执行边界

- **P0（视觉阻断级）**：文字或控件物理裁切、遮挡（含浮层或菜单因缺少 `z-index` 被 `sticky` 固定列或吸顶栏遮挡），严重对比度不可读，移动端横向溢出、排版崩坏或表格列严重挤压不可读，关键信息主次完全倒置。
- **P1（核心视觉差距）**：边框套娃或多余边框堆叠噪点重，过大视觉胶囊抢占主内容焦点，移动端卡片双重留白未通栏降级或首屏重复双标题，移动端单屏有效条目密度显著退化，工具栏并排表单控件在 WebKit 下高度塌陷失齐，间距缺少亲密性区分导致信息粘连，行宽过宽或行高过挤，对齐轴混乱，字阶失序。
- **P2（出版级打磨）**：数字未等宽对齐，中英混排或标点细节欠佳，窄屏末尾单字/孤数换行，列表重复外链或装饰图标噪点，暗色表面明度过渡生硬，微投影与圆角不统一，流体字号过渡不平滑。

> **与产品经理技能协作边界**：本技能聚焦视觉层级、版式网格、字体排印与 CSS 工艺。如果任务涉及核心任务路径、五态逻辑、功能名实核查或交互流程重构，应交由 `rope-product-manager` 技能处理。
>
> **代表性状态样本与跨引擎核查**：如果目标仓库提供代表性状态夹具或评审样本（例如多形态复合页面、异常态或生成中中间态），Step 2 实拍与 Step 3 审计必须覆盖这些样本。移动端核查须在具备条件时通过 Playwright WebKit（`390×844`、`isMobile: true, hasTouch: true`）补跑抽检，同时静态及通过计算样式验证：`flex/grid` 子容器具备 `min-width: 0; max-width: 100%`，媒体元素具备 `width: 100%; max-width: 100%`，且工具栏并排 `<select>` 与搜索/文本类 `<input>` 按 [responsive-primitives.md](references/responsive-primitives.md) 第 6 节显式声明 `appearance: none` 与确定高度（如定高样式类或 `height`）以对齐同排控件高度。
>
> **改造后反向挑刺门禁**：Step 5（`05-final-report.md`）必须将此门禁写入验收清单。经用户确认并实施样式改造后，实拍验收不得只核对原缺陷是否关闭或定量指标是否达标；验收者必须把改版后双端截图视为全新待审页面执行一轮肉眼反向挑刺，专门排查改造新引入的多余边框堆叠、过大视觉胶囊、末尾孤行与单屏密度退化。

**执行边界**：默认只输出分阶段分析文件与最终排版方案。未经用户明确确认，不得直接修改业务代码，也不得执行 `git commit` 或 `git push`。

---
genre: runner-platformer
aliases: 跑酷, 无尽奔跑, 横版平台跳跃, 街机闪避动作
updated: 2026-12-26
sources:
  - Kyle Pittman, GDC "Math for Game Programmers: Building a Better Jump"
  - Maddy Thorson, "Celeste & Forgiveness"
  - Itay Keren, GDC "Scroll Back: The Theory and Practice of Cameras in Side-Scrollers"
  - Squirrel Eiserloh, GDC "Math for Game Programmers: Juicing Your Cameras With Math"
  - Jan Willem Nijman (Vlambeer), "The Art of Screenshake"
  - Canabalt (Adam Saltsman) / Jetpack Joyride / Subway Surfers 关卡与操作复盘
---

# 品类知识卡：跑酷与平台跳跃（runner-platformer）

## 1. 核心循环与常见子变体

- **核心循环**：高速位移 + 离散时机判定（跳/滑/变道/冲刺）+ 收集风险博弈 + 失误定格后极速重开（≤ 0.3s）。
- **常见子变体**：横版无尽跑酷（跳/滑/二段跳）、竖屏三轨跑酷（变道/跳/滚）、关卡制精准平台跳跃。

## 2. 手感、核心机制与数学基线

- **跳跃参数反推**：由目标高度 $H$ 与达峰时间 $T$（或当前跑速 $v_x$ 下的达峰水平距离 $x_h$）反推初速度与重力：$v_0 = \frac{2H}{T}$、$g = -\frac{2H}{T^2}$（或 $v_0 = \frac{2Hv_x}{x_h}$、$g = -\frac{2Hv_x^2}{x_h^2}$）；积分采用半隐式欧拉或 Velocity Verlet。
- **非对称重力与变高**：下落重力大于上升重力；松开跳跃键且仍在上升期时截断垂直速度（Jump Cut），拉开轻点小跳与长按大跳差异。
- **宽容四件套 + 动作取消**：土狼时间（离台后约 80–120ms）、输入缓冲（落地前约 80–120ms）、顶点降重力（Apex Hang，按住跳跃键在顶点短暂降重力便于微调落点）、角部修正（Corner Correction，头/边缘轻擦数像素时微推绕过）、空中急降/滚动取消（Fast-Fall / Roll Cancel）。
- **镜头与打击反馈**：死区窗口（Deadzone）+ 方向前瞻（Lookahead）+ 纵向平台吸附（Platform Snapping，小跳不带动地平线上下晃动）；震屏用 `0..1` 的 `trauma` 池衰减 + `trauma²` 非线性曲线 + 连续平滑噪声（Perlin/Simplex，避免每帧 `Math.random()` 花屏式抖动），**仅偏移渲染层**；配短促顿帧（3–6 帧 / 40–90ms）与视觉留痕（落地尘印、滑痕、残片）。

## 3. 关卡、数值与节奏不变量

- **偏心公平碰撞**：致命障碍 Hitbox 略小于视觉轮廓，收集/踩踏判定略宽容；高速位移必须使用扫掠碰撞（Swept AABB 或线段）防穿墙。
- **模块化片段与标准接口**：使用经校验的微谜题片段池（Chunk），所有片段带**标准化出入口基准线**确保任意拼接无断层；间距由当前速度跳跃包络实时校验。
- **无声视线引导**：金币或收集物轨迹应贴合理想跳跃弧线，并设置高危高回报支线制造风险博弈。
- **速度上限与波浪节奏**：保留 200–300ms 人类反应视距底线并设**速度上限（Speed Cap）**；难度按“热身（~30s）→ 加压 → 高潮 → 喘息”波浪推进，封顶后改靠片段组合提难；可引入非致命绊阻障碍（如减速 ~30%）替代全部一碰即死。

## 4. 必采对照路径与可量化验收指标

- 同一固定种子下采集：正常跳、短/长按变高、离台土狼时间起跳、落地前输入缓冲起跳、角部轻擦修正、空中急降取消的逐帧序列与输入延迟。
- 多随机种子 + 速度上限段自动化测试：片段拼接零断层、零物理无解组合、高速零穿墙、上限段仍保留足够反应视距。
- 贴边擦过与死亡定格 Hitbox 对照（视觉与判定不冤死）、小跳期间镜头纵向位移稳定性、连续 5 局极速重开（≤ 0.3s 且速度/障碍/分数归零）。

## 5. 盲审角色特化检查点

- `VIS`：高速下前景致命物与背景视差明度分离；着陆影与奖励弧线引导清晰；小跳不晃地平线。
- `FEEL`：起跳与下落干脆不发飘；离台宽限、预按缓冲、高点短暂滞空微调落点、擦边绕过与空中急降取消（主动打断滞空）顺滑；震屏平滑衰减不花屏。
- `FLOW`：无物理无解组合；速度封顶与波浪喘息感合理；擦边公平且死后极速重开。
- `SYS`：连吃整排收集物无音频削波；加速长跑帧耗时与实体池稳定。

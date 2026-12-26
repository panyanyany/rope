# 通用 Web 运行与工程底线

本文件收敛跨所有 Web / 2D / 轻 3D 游戏品类共享的浏览器、渲染、音频与交互底线，供各品类知识卡共用，避免重复摘抄。

<a id="通用工程与浏览器陷阱"></a>
## 一、五项跨品类运行底线

| 维度 | 核心目标 | 关键检查点 |
| --- | --- | --- |
| 1. 输入与响应延迟 | 按下即动，无吞键与卡键 | 起手/瞬发动作绑定在 `pointerdown` / `keydown` 首帧而非 `click` / `keyup`（松键截断如 Jump Cut 与蓄力释放等松手机制除外）；过滤长按 `event.repeat`；实时类输入到首帧视觉响应理想 1–2 帧且**必须 ≤ 100ms** 感知闭环；`blur`、`visibilitychange`、`pointercancel` 立即清空全部按住态与触控记录，实时类失焦/切后台自动暂停且切回前台保持暂停态不误推进 |
| 2. 仿真稳定与高刷平滑 | 不同设备节奏一致且可复现 | 实时动作类**必须**同时配备固定步长累加器 + 防“死亡螺旋”最大帧间隔钳制（如 `dt ≤ 50ms`）+ 渲染层 `alpha = accumulator / dt` 状态插值；回合/解谜类亦须纯逻辑与渲染分离，并支持可控随机种子（Seeded PRNG）复现 |
| 3. 视觉清晰与渲染性能 | 高清锐利、长时不掉帧 | 2D Canvas 适用时，不透明主画布用 `getContext('2d', { alpha: false })`，热路径避用 `ctx.shadowBlur` 并避免重复构建复杂渐变（改离屏缓存或扁平影），静态背景与动态主体采用分层画布或离屏 `drawImage` 复用；实体与粒子用对象池防 GC 抖动；按 `window.devicePixelRatio` 缩放后备存储；锐边/像素风坐标取整 |
| 4. Web Audio 低延迟与恢复 | 跟手发声、静音零开销、切后台不失声 | 含音频时，初始化传 `{ latencyHint: 'interactive' }` 并在加载期预解码 `AudioBuffer`；首次创建/解锁必须在用户手势事件内触发；高频音 20–30ms 错峰且限制 3–4 并发声部；静音与静态画面零音频节点；**必须**监听 `onstatechange` 与 `visibilitychange` 尝试恢复，并在下次用户手势中兜底恢复 `suspended` 与 iOS Safari `interrupted` 状态 |
| 5. 多端适配、无障碍与重启 | 不误滚动、可访问、重开干净 | 画布容器设 `touch-action: none` 与 `user-select: none`，操控区防拇指遮挡；`prefers-reduced-motion: reduce` 关闭屏震与全屏强闪并减速/固定视差，同时保留清晰非闪烁的危险/命中/胜负状态反馈；重开彻底归零，无残留定时器、循环音或旧实体 |

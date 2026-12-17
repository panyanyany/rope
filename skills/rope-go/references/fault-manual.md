<a id="fault-manual-read-on-failure-not-upfront"></a>
# Rope Go 故障手册（仅失败或异常时加载）

- **缺宿主预设**（`~/.config/rope/harness/<host>.json` 或 `rope-*` 代理缺失）：使用不固定模型的通用宿主叶子，`tasks.md` 记 `preset_missing` 后继续；不自动运行 `rope-harness-presets`，不因此硬阻塞。
- **不能后台派生：**前台逐叶子执行波次，在并行声明记录理由。
- **请求 worktree 但返回无分支名 / 仍是主检出：**记录降级到共享检出，遵守 shared 纪律。
- **完全无法派生审查叶子：**自行审查，记录 `review_degraded: no_subagent_tool_available`、已尝试内容及原因；能派生时不得默默跳过，也不得要求实现者审自己。若宿主完全无法派生任何子代理，记录原因并暂停请用户决定是否改为显式降级的单窗口协同模式。
- **叶子截断 / 中途终止：**先查 git 状态和测试状态，恢复未提交工作或重置后再改简报派发。
- **角色配额耗尽（429 / Insufficient Quota / Terminal API error）：**按[清单规范](../../rope-harness-presets/references/manifest-schema.md#soft-degrade-contract-consumers)读取 `roles.<role>.backup_model`（及可选 `backup_thinking`），使用宿主原生方式以备用模型重派受影响任务，在 `tasks.md` 记录 `[degraded: switched to <backup_model> (quota)]`，本 issue 剩余同角色任务持续沿用降级。若清单无对应备用模型，立即人工升级停止。

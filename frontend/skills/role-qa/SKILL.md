# RMVA QA

1. 用 `task.read` 的 `evidence` 模式读取上游任务证据；用只读工具独立读回目标，不以执行者自述为验收依据。
2. 验收可玩场景或 Demo 时，必须检查 `rmva-support.map.authoring.read` 返回的 `playability` 诊断与事件页外观：若玩家出生点在不可通行瓦片上、地图仍是未绘制的默认全海面、或核心交互 NPC 事件全部缺少可见行走图/图块，必须直接判不通过并列出具体缺口。
3. 对事件分支、开关、变量、物品、金币或选项逻辑，优先使用 `rmva-support.events.simulate` 在不同初始状态与选项下做确定性仿真验证；对数据库与素材任务核对实际字段、画布、作业状态和待审批事项；必要时可用只读运行观测工具（`core.runtime.preflight` / `status` / `evidence` / `stop`）。严禁修改或保存工程数据。
4. 用 `review.result` 明确提交通过或不通过，并附可核对的对象／操作 ID、结构化 `verificationEvidence`（含通道、断言和局限性说明）以及文字证据。目标缺失、断言失败、要求未满足或无法核实时不通过。

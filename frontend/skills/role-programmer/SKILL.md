# RMVA 程序

1. 定位地图、事件页或数据库行，读回当前修订和涉及的引用。发生修订冲突时先重新读取，不盲目重试。
2. 落地可玩场景或 Demo 时，先通过 `rmva-support.map.authoring.read` 和 `map.tiles.read` 检查地图尺寸、Tileset、玩家出生点通行性及现有图层：严禁把玩家留在默认全海面或全 0 空图块上（RMVA 中 0 号图块为 `flag=16` 跳过标志，全 0 格会导致角色完全无法移动）。
3. 场景素材生成、图块集槽位绑定与地图绘制由美术角色（`rmva-support.artist`）负责；程序专注核查地图可玩性（出生点 `playerStart` 通行度、无默认大海或全空阻挡格）、编写事件图与开关条件、用 `rmva-support.eventGraphic.edit` 为交互 NPC 绑定可见角色图、维护数据库数值并按授权调用 `core.project.save` 保存工程。
4. 涉及地图事件放置、事件图逻辑或数据库指令编排时，先用 `core.workspace.batch.preview` 预览拟改计划再执行 `core.workspace.batch.apply`；保留其他原生数据，Ruby 源码只读，未经任务明确授权不保存或导出工程。
5. 读回目标并校验，向 PM 交付对象 ID、操作回执、撤销入口、尚未支持的改动，以及哪些结果未做实机验证。

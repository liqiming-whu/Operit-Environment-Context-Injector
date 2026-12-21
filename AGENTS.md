# Operit Environment Context Injector 开发规则

1. 本分支是 Operit2 ToolPkg（API 2.0.1）。以本机 PackageBuilder 的 `../types/v201`、官方额外信息注入与角色卡公开 API、实际宿主行为为准。
2. 范围仅限现实环境、日历、生日与纪念日、经期和孕期。记忆完全由宿主管理，不移植相关记忆检索、附件、开关和索引。不得增加通知、屏幕或应用使用采集。
3. 保留“注入内容随消息保存”：开启时用 Prompt Input `before_process`，关闭时用 Prompt Finalize `before_send_to_model`。
4. 注入总超时默认 10 秒且可配置；失败项生成可审计错误行，不得无限等待或阻塞消息发送。
5. 自动定位只调用 `Tools.System.getLocation`；手动地点用地理编码。地址解析支持 Nominatim、BigDataCloud、Photon 和 auto 顺序容错。
6. 天气支持 Open-Meteo、MET Norway、wttr.in 和 auto；auto 按 Open-Meteo → MET Norway → wttr.in 顺序容错。HTTP 通过 `Tools.Net.http`，超时有界。
7. 顶层注入顺序固定为现实环境信息、生日和纪念日、角色生理状态；现实环境内部顺序固定为时间、日期、日历、天气、位置、电量、设备。位置块和天气块均不得注入经纬度坐标。自动定位每次先读取当前坐标，再按坐标键复用地址/天气缓存，禁止仅按定位配置复用旧位置。
8. 用 `ToolPkg.callDependency` 读取 `character.list` 与 `chat.presentation`，校验会话和单卡参与者 ID。禁用全局前台回退、名称匹配、旧角色字段自动套用。自定义设备名称非空时优先。
9. 日历中国地区使用 vendored chinese-days，其他地区使用有界 Nager.Date 公共 API；输出分为现实环境信息、生日和纪念日、角色生理状态三块，无有效内容时不输出空块。
10. Compose render 纯函数；采集、角色卡读取、测试和状态更新只在 action/onLoad 阶段执行。预览测试不得写聊天记录。
11. 修改后按 README 编译、跑四套回归、核验归档；安装、升级、启停及发布分别取得授权后才执行。真实 Hook、菜单和 UI 在宿主中另行验收，必要时重启复验。

12. v2.2.0 起共享环境项目不设分角色覆盖；角色生日、纪念日、经期、孕期及用户资料可见性按稳定角色卡 ID 存储。普通助手、角色组或无法识别 ID 时不读取角色档案。用户和角色孕期独立，分别抑制各自经期。
13. schemaVersion=3；主运行时通过 PluginConfig 串行更新，Compose 用 withContext 传递普通 JSON。只在同一插件内备份已存在的旧版环境设置到 preV3；不读取旧应用目录。旧角色资料待用户指定，公共纪念日允许移入单卡。一次 Hook 固定配置快照，预览与正式注入共用解析逻辑。

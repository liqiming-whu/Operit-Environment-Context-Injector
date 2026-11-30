# Operit Environment Context Injector 开发规则

1. 本项目是 Operit ToolPkg，以当前 `/root/operit/examples/message_insert`、官方 `examples/types` 和实际宿主行为为权威。
2. 注入范围限于现实环境（时间、天气、地点、电量、设备）、日历、生日与纪念日、经期和孕期，以及独立开关控制、默认关闭的 Operit 原生相关记忆只读检索。不得增加通知、屏幕、应用使用、记忆写入或管理等项目。
3. 保留“注入内容随消息保存”：开启时用 Prompt Input `before_process`，关闭时用 Prompt Finalize `before_send_to_model`。
4. 注入总超时默认 10 秒且可配置；失败项生成可审计错误行，不得无限等待或阻塞消息发送。
5. 自动定位只调用 `Tools.System.getLocation`；手动地点用地理编码。地址解析支持 Nominatim、BigDataCloud、Photon 和 auto 顺序容错。
6. 天气支持 Open-Meteo、MET Norway、wttr.in 和 auto；auto 按 Open-Meteo → MET Norway → wttr.in 顺序容错。HTTP 通过 `Tools.Net.http`，超时有界。
7. 顶层注入顺序固定为现实环境信息、生日和纪念日、角色生理状态；现实环境内部顺序固定为时间、日期、日历、天气、位置、电量、设备。位置块和天气块均不得注入经纬度坐标。自动定位每次先读取当前坐标，再按坐标键复用地址/天气缓存，禁止仅按定位配置复用旧位置。
8. 自定义设备名称非空时优先于系统设备名；角色卡绑定为空表示不限制，非空时仅匹配当前活动角色卡 ID，角色卡列表以 `Tools.Chat.listCharacterCards()` 为权威。用户与角色使用普通名称字段，不引入 Operit 不支持的宏；实际注入时优先使用 character_card 类型 Hook 的 `activePrompt.name`，缺失时回退对应 ID 档案名称。角色资料只按当前角色卡 ID 解析，不使用全局旧角色字段或名称匹配。
9. 日历中国地区使用 vendored chinese-days，其他地区使用有界 Nager.Date 公共 API；输出分为现实环境信息、生日和纪念日、角色生理状态三块，无有效内容时不输出空块。
10. Compose render 纯函数；采集、角色卡读取、测试和状态更新只在 action/onLoad 阶段执行。预览测试不得写聊天记录。
11. 修改后执行 TypeScript 编译、自动测试、包结构检查、ToolPkg 烧录和真实 Hook/UI 验证；UI 变更后重启 Operit 再验。

12. v2.2.0 起共享环境项目不设分角色覆盖；角色生日、纪念日、经期、孕期及用户资料可见性按稳定角色卡 ID 存储。普通助手、角色组或无法识别 ID 时不读取角色档案。用户和角色孕期独立，分别抑制各自经期。
13. schemaVersion=3；首次设置写入前将原 JSON 备份到同一 SharedPreferences 的 `_pre_v3` 后缀 key。旧角色资料待用户指定卡片导入，不自动复制；旧纪念日保留公共，可按条移入角色。一次 Hook 固定配置快照，预览与正式注入共用解析逻辑。

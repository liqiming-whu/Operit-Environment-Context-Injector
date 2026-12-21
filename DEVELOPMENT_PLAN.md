# 开发计划

## Operit2 稳定版 · 3.0.0（2026-12-21）

基于 `v3.0.0-beta.4` 实机验收结果晋升稳定版。记忆注入由 Operit2 宿主负责，插件只提供环境上下文；缓存对照已确认固定 8,287 Tokens 来自 OpenAI 官方 API 通道与 Codex auth 的通道差异，不归因于本插件。

- [x] 环境附件注入、持久化模式快照 `pending → confirmed`、同状态去重、临时注入模式和总开关完成基础真机验收。
- [x] 继续保留工具箱设置页，并通过 `registerUiRoute` + `registerNavigationEntry` 注册到主界面插件侧边栏 `main_sidebar_plugins`。
- [x] 通过 TypeScript 编译、四套模拟回归、归档结构/内容核验；新增侧边栏路由与入口注册回归。
- [x] 稳定包版本统一为 `3.0.0`，包 ID、API 2.0.1 和角色卡依赖保持不变。
- [ ] Git 提交、推送和 GitHub Release 仍是独立操作，待用户另行指示。

## 实现历史：Operit2 公测版 · 3.0.0-beta.4（快照事务调用诊断候选）

以 `v2.3.0` 为行为基线。按当前公测版的分工，**记忆注入由 Operit2 宿主负责，插件只移植环境上下文**。这个决定仅适用于 Operit2：已发布的 Operit 1.x 版继续保留可选的相关记忆注入。

- [x] **核对接口契约。** 本机 PackageBuilder API 2.0.1、官方额外信息注入 0.4.0、角色卡 0.2.15（`chat.presentation` 要求至少 0.2.12）。`before_process`、`before_send_to_model`、`message_persisted` 及跨运行时配置仍需实机确认。
- [x] **迁移环境功能。** 保留现实环境、日历、生日与纪念日、分角色生理状态及设置预览；适配随消息保存和临时注入两种模式。保留 15 分钟时间分段、充电状态/电量变化触发、保存回执后才推进快照基准。
- [x] **排除插件侧记忆链路。** 不移植 `query_memory` 调用、记忆开关、`RelatedMemories.txt` 附件、记忆去重索引或其回执处理；不导入旧记忆开关与索引，也不改写宿主记忆设置或历史消息。环境快照的回执和去重仍保留。
- [x] **本地验证（2026-12-21）。** 基线 `e96915c`，Node 22.16.0、TypeScript 5.8.3。四套模拟回归（core、roles、snapshot、operit2）与 12 个 JS 语法检查通过。`environment-context-injector-v3.0.0-beta.1.toolpkg`：21 项归档字节核对通过，解包后四套回归通过，独立重编译 7 个 JS 与归档完全一致。SHA-256 `97b4dccb080012d6ff3ea270de066f0e9e993c71d4ceca3ffbe4a8eb37b8c221`。模拟请求不使用真实聊天、角色数据、定位或天气服务。
- **beta.1 实机问题（2026-12-21）：** 同 ID 包已安装启用，用户确认手动测试、预览正常。两轮持久化输入 Hook 都报告 changed；两条用户记录只有宿主记忆、字面量 `undefined` 与工作区标记，没有环境附件。未发现快照索引文件。模拟快照函数返回 `undefined` 可在原包复现相同尾缀；不代表已证明运行时内部原因。
- **3.0.0-beta.2 修复候选：** 发送端先构造和验证附件，索引只返回状态，明确未变化才抑制发送。添加不含正文的状态日志。故障注入回归在原包失败、新包通过，四套测试在工作树与解包后通过，12 个 JS 语法通过，21 项归档一致，重编译 7 个 JS 完全一致。SHA-256 `3b34716d135fe7616e472243b96c0fd44bcd115d845d820985150db44907fade`。已原地更新，实机结果见下。
- **beta.2 实机（2026-12-21）：** 三轮同一时间桶都收到完整附件，无 `undefined`，但均报告 `snapshot index unavailable`，随后各出现两次 `receipt ignored`，未找到快照索引。旧日志未记录异常阶段，无法直接判定原因。
- **beta.3 候选：** 在两版原包的隔离副本中，模拟队列不进入任务且返回空值可同时复现 beta.1 的字面量、beta.2 的降级和两版索引缺失；仅让摘要计算、配置打开或刷盘抛错不能同时解释这组现象。模拟不证明真机根因。快照事务改为仅在有前一笔未完成时直接等待，正常及异常退出都放行下一笔；设置队列不变。仅一次的旧派发空任务探针独立记录结果，不读取数据、不写配置、不作为确认。区分摘要、配置、回执、结果阶段，不打印异常原文。验收看 `snapshot pending` → `snapshot confirmed` → 下一轮 `snapshot unchanged`；已确认后的 `receipt.duplicate` 不代表写入失败。配置代理回读不能替代实际落盘核对。
- **beta.3 本地验证（2026-12-21）：** 旧队列跳过回调的回归在原 beta.2 归档失败（`snapshot status unavailable`），新实现通过；并发、双回执、超时后晚到写入、回执写入失败重试及日志脱敏模拟通过。工作树与解包后四套回归、12 个 JS 语法检查、21 项归档一致性、7 个 JS 独立重建一致性通过。`environment-context-injector-v3.0.0-beta.3.toolpkg`：87841 字节，SHA-256 `d1ea82afb93a7eae144c5895146ccd2e5ddd222f545eb16ea977f1f4d5567fc0`。已原地更新，实机结果见下。
- **beta.3 实机（2026-12-21）：** 两轮都有完整附件，首次旧派发探针 `ok`。每轮发送端 `stage=tag.format kind=Error`，随后的两次回执均为 `stage=receipt.parse kind=Error`。未发现快照索引文件。两个阶段都是进入旧 `update` 前最后写入的标记，不能独立证明摘要或解析失败。用户报告相邻两轮缓存命中率为 77%、76%，仅作观察，不代表去重生效；两条快照的天气正文也有变化。
- **beta.4 候选：** 隔离测试中仅定义同名全局函数不会覆盖 Node CommonJS 局部 `update`；强制替换目标为空返回才同时复现上述两个阶段及零次配置打开。仅让附件摘要无效时回执仍会进入配置，打开配置抛错时两端均为 `config.open`。无法据此认定宿主重写。改用模块内常量 `transactEnvironmentSnapshot`，增加各次调用、入口和返回的独立诊断。仅当本次事务完成记录与返回一致时才接受决策，不重试已发出的写入。真机复测需核对候选、匹配回执、索引文件，以及同桶同内容不再追加；不能只看缓存百分比。
- **beta.4 本地验证（2026-12-21）：** 新诊断断言在 beta.3 归档因缺少调用、入口日志而失败。新版正常模拟 Hook 观察到 `pending → confirmed → unchanged`，隔离副本故障注入在发送与回执两侧均正确区分 `tx.not-entered` / `tx.incomplete` / `tx.mismatch`。TypeScript、12 个 JS 语法检查、工作树和解包后四套回归均通过。归档 21 项逐字节核对，独立重编译 7 个 JS 一致，运行模块仅变更 `dist/snapshot.js`。`environment-context-injector-v3.0.0-beta.4.toolpkg`：88691 字节，SHA-256 `aa89ba717460792f31d2f4f7b5873d8124696090fe8332337fe3a522e84ac047`。构建时设备为 beta.3，beta.4 待授权安装与真机验证。
- [ ] **实机验收。** 同一时段连续发送不重复追加环境快照，关键状态变化只新增一份，取消后可重试；关闭随消息保存时附件不落入历史。在宿主记忆分别开启和关闭时确认环境注入正常，插件始终不额外检索或追加记忆。

---

以下是 Operit 1.x 的历史开发和实测记录，不代表 Operit2 兼容或验收结果。

## v2.3.0：动态环境快照与相关记忆注入

状态：用户确认以 beta.2 现有行为晋升正式版。已在真实对话观察到变化触发快照、独立记忆附件、同一输入不重复追加；模型侧缓存表现随请求变化，不承诺命中率。取消/重启恢复与跨角色记忆隔离未做完整实机专项。基线为 v2.2.1（`8e9cb0f`），宿主对照为 Operit 1.12.2（`dbf7191`）。单轮对照中，开启随消息保存后旧附件原样重放，缓存读取约 65.4K（93%）；关闭后临时附件未在下一轮重放，缓存读取约 19.3K（26%）。两组各一轮，作为回归参考。

1. [x] **先实现动态环境快照。** 保留现有 Prompt Input `before_process` 持久化通路。以完整会话 ID 维护最近已保存快照，比较规范化正文，排除附件 ID、文件名和秒级时间。时间默认按 15 分钟分桶，日期类字段按日处理，电量以最近已保存值为基准设置变化阈值，充电状态变化即时触发。状态变化时在当前消息末尾追加完整快照，并标明取代此前的环境状态。仅在收到对应用户消息的 `message_persisted` 回执后提交比较状态，验证重启后从历史恢复的可行性。
   - 本地实现：`src/snapshot.ts`、两条 Prompt Hook 和用户落盘回执；首次/变化时发送完整快照，临时注入不使用索引。新增 `tests/test_snapshot.js`。分桶固定 15 分钟，电量累计阈值固定 5 个百分点；同一毫秒用每会话候选序号区分。
   - 历史恢复核对（宿主 `dbf7191`）：`before_process` 不携带实际历史；`Tools.Chat.getMessages(chatId, {order:'desc',limit:N})` 在 `StandardChatManagerTool.kt` 移除工具/状态标签，不主动移除 attachment。适合后续在新测试聊天验证。beta 正常重载用回执确认过的本地摘要；索引缺失就重新发完整快照，不把历史里的任意相似文字当回执。删改历史、摘要裁剪后的对账未实现。
   - 验证：TypeScript、6 个 dist JS 与 3 个测试的语法、9 文件归档内容比对、解包后三套 Node 回归通过。手机 QuickJS 对归档中快照模块的 6 项合成探针通过，仅用内存替身，不是实际聊天落盘验收。测试构建 SHA-256 `3ea8bfb6eca9b0e4fe92d73b73d2b82c50b4111f7a37988a836d1243b5903ef5`；解包回归日志 `.git/diagnostics/snapshot-beta1/`。构建时未安装；随后按用户要求完成安装，安装归档与该 SHA-256 一致，related_load_errors={}、enabled=false。安装回执时显示未启用；随后按用户要求设置启用，宿主返回 previousEnabled=true、currentEnabled=true（已启用，无需切换）。未重启，真实快照去重与缓存仍待验。旧版 v2.2.1 安装归档已核对并备份至 `/sdcard/Download/Operit/ToolPkgDev/environment-context-injector-backups/installed-before-v2.3.0-beta.1-20261204T173251Z.toolpkg`。
2. [x] **移植官方相关记忆检索。** 参考 `/root/operit-latest/examples/message_insert/src/shared.ts` 的 `buildMemoryContent`，复用原生 `query_memory` 与当前角色卡的记忆空间解析。仅用清洗后的当前消息正文检索，限制耗时、条数和输出长度。记忆独立开关，默认关闭。在持久化模式下按完整会话 ID 和角色隔离，以已保存附件为准对稳定结果标识去重。宿主 `snapshot_id` 会在查询时推进，首版采用插件侧已保存结果去重，使取消发送后仍能再次检索。零命中、重复或查询失败时跳过记忆块。环境分桶和记忆检索独立触发，使用独立标记。记录官方实现来源，引用代码前核对 LGPL-3.0 适用义务。
   - beta.2 使用原生工具契约，自行实现正文清洗、独立附件、限时与回执索引。来源：AAswordman/Operit `dbf7191` 的 `examples/message_insert/src/shared.ts::buildMemoryContent`，以及 `MemoryQueryToolExecutor.kt` 的 caller_card_id / 记忆空间规则与 `ToolResultDataClasses.kt::MemoryQueryResultData.MemoryInfo`。核对上游根 `LICENSE` 为 LGPL v3；本阶段未复制/分发官方记忆示例源码或二进制。旧 vendored 日历许可证保留。
   - `relatedMemoryEnabled` 默认 false（旧配置不迁移）。仅明确角色卡检索，使用原始正文，环境/记忆可分别或同时注入；不复用宿主快照 ID。持久化按完整聊天与角色去重，临时路径不写索引。待用测试角色验真实查询、落盘、重试与隔离；缓存效果单独测。
   - beta.2 编译、语法、10 项运行文件逐字节归档核对、解包后 core/roles/snapshot/memory 四套测试与 QuickJS 合成探针 6 项通过，未查询真实记忆。构建包 `/sdcard/Download/Operit/ToolPkgDev/environment-context-injector-v2.3.0-beta.2.toolpkg`，SHA-256 `b37ef14e9cf96f62b93cbd0c32efb379cac70c1cc7146eaa4254f1369863e2b1`；已按用户要求从 beta.1 升级，安装归档逐字节一致，enabled=true、imported=true、related_load_errors={}，未重置子包或开启相关记忆。旧包备份 `environment-context-injector-backups/installed-before-v2.3.0-beta.2-20261204T180332Z.toolpkg`。重启后的 UI 与真实记忆 Hook 待验。日志 `.git/diagnostics/related-memory-beta2/`。
3. [ ] **验证实机链路与缓存。** 覆盖同桶连聊不重复、跨桶或实质变化只追加一份、取消发送后可重试、旧附件原样重放。验证记忆关闭、零命中、重复、超时、取消和角色切换。保留现有关闭保存时的 Finalize 环境注入路径。使用相同模型和配置复测多轮，记录每轮缓存读取、总输入及新增附件数。完成 TypeScript、自动测试、ToolPkg 包结构及真机 Hook 验收。
4. [ ] **后续验证 UI 折叠。** 探查 ToolPkg 是否能按项目标记折叠环境和记忆附件。渲染层只处理展示，比较折叠前后的模型请求历史是否一致。此项独立验收。

同一聊天切换角色后，新的检索按当前角色隔离，历史里已经保存的记忆仍会重放。启用时提示该行为，需要严格隔离时使用独立聊天。关闭记忆开关只停止新增附件。

## v2.3.0 正式构建

运行包 10 个条目。重新编译的 7 个 JS 与已验收 beta.2 逐字节相同；解包比较仅 `manifest.json` 的版本字段不同。解包后 core / roles / snapshot / memory 回归全部通过，SHA-256 `e0f18e555071b8d021279e5acb3e69a21d5ca711d2567b5b383f584696b79a2a`。实机验证使用等价的 beta.2，未据此宣称所有模型有固定缓存命中率。

## 成功标准

- 保留总开关、随消息保存、注入总超时（默认 10 秒）和原五个环境项目开关。
- 新增日历、生日与纪念日、双对象经期和孕期开关及设置。
- 使用普通用户名称和角色名称；实际注入优先取活动角色卡名称，缺失时回退手动角色名称，不注册宏。
- 设备名称支持用户自定义，非空时覆盖系统设备名称。
- 注入可绑定一张或多张角色卡；未选择时不限制角色卡。
- 地点支持手动地址与自动定位，高精度开关仅自动定位生效。
- 反向地址解析支持 auto/Nominatim/BigDataCloud/Photon。
- 天气支持 auto/Open-Meteo/MET Norway/wttr.in；auto 按 Open-Meteo → MET Norway → wttr.in 顺序容错。
- 天气和位置/地址分别缓存，支持可配置刷新间隔；自动定位先读取当前坐标并按坐标区分缓存，手动测试强制刷新。
- 设置 UI 提供动态规则摘要、注入内容预览和手动测试。
- 同一次注入中天气与地点复用一个位置快照。
- 生成一个显性文本附件；关闭保存时仅发给模型、不落聊天历史。
- TypeScript 编译、静态检查、ToolPkg 安装、UI、工具箱菜单和真实消息 Hook 通过。

## 当前状态

- [x] 核对官方 message_insert 的 Prompt Hook、附件格式、SharedPreferences 和 Compose UI。
- [x] 核对 SillyTavern Environment Context v1.3.0 的三天气源与三反向解析设计。
- [x] 实现共享设置、采集、天气、地址和附件构建。
- [x] 实现设置 UI、条件显隐、预览和手动测试。
- [x] TypeScript 编译、产物语法检查、模拟宿主测试、包结构检查和 ToolPkg 调试安装。
- [x] v1.0.0 重启 Operit 后完成设置页真机交互、真实定位/天气、菜单联动和两种消息 Hook 回归；用户确认测试功能正常，真实附件包含五类信息。
- [x] v1.1.0 实现自定义设备名称与角色卡多选绑定，编译及自动测试通过。
- [x] v1.1.0 ToolPkg编译、归档检查、烧录和安装文件一致性通过。
- [x] v1.1.1 为超时、自定义设备名称和手动地址提供统一命名的“保存设置”按钮，并移除过时说明。
- [x] v1.1.2 固定注入顺序为时间、天气、位置、电量、设备，并从位置块移除坐标和时间。
- [x] v1.2.0 实现天气与位置/地址缓存、配置隔离、刷新间隔设置和手动测试强制刷新。
- [x] v1.2.0 自动测试覆盖缓存命中、强制刷新、真实网络调用计数、刷新间隔 UI 顺序与保存按钮。
- [x] v1.3.0 新增天气 Auto 模式及 Open-Meteo → MET Norway → wttr.in 顺序容错，并覆盖 UI、调用顺序、逐级回退和缓存测试。
- [x] v1.3.1 移除天气块坐标回退，并修复自动定位缓存未按实际坐标隔离的问题；增加移动和同位置缓存回归测试。
- [x] v1.3.2 补充 Nominatim、BigDataCloud、Photon 反向地址服务的语言支持和代理限制说明，并增加 UI 测试。
- [x] v2.0.0 实现三类注入分块、日历、生日与自定义纪念日、用户/角色双对象经期、孕期、普通名称字段和活动角色名称优先级。
- [x] v2.0.0 避免迁移 SillyTavern 宏注册及用户/角色宏占位符；中国日历 vendored chinese-days，国际日历使用有界 Nager.Date。
- [x] TypeScript 编译、产物语法、模拟宿主、三分块、名称优先级、无宏残留和新增 UI 字段测试通过。
- [x] v2.0.0 编译、8 文件运行包归档、ToolPkg 烧录、启用、加载错误检查和安装归档一致性通过。
- [ ] 重启 Operit，验证真实设置页、角色卡绑定、预览和两种 Prompt Hook 注入。

## v2.0.1 保存与清空修订
- [x] 回归生日、经期、孕期空值保存及重新加载后不注入，保留共享开关。
- [x] 已保存纪念日支持日期编辑与清空移除，用户名称/经期文案更新。
- [x] 保存按钮前局部反馈，删除旧统一反馈卡片；写入失败不误报成功。
- [x] TypeScript 与模拟宿主/UI 动作回归通过。
- [x] v2.0.1 最终 8 文件包结构检查与 ToolPkg 烧录通过，related_load_errors={}；安装包 SHA-256 `808bb667890222b0413dc964fbe90dc09696b62844ed3083f13f462293671684` 与构建包一致。
- [ ] 重启 Operit 验证局部提示、日期清空及两种真实 Hook。用户已授权发布 v2.0.1；发布不等同于实机回归确认。

## v2.1.0 时间与日期拆分（2026-10-13）
- [x] 时间/时区与日期/星期独立开关，旧配置继承原时间开关，日历不变。
- [x] TypeScript 编译、产物语法、四组合、迁移、模拟 UI 动作及原有回归通过；git diff --check 通过。
- [x] 8 文件 ToolPkg 归档完整性通过：/sdcard/Download/Operit/ToolPkgDev/environment-context-injector-v2.1.0.toolpkg。
- [x] 用户授权后完成 v2.1.0 烧录，插件 enabled=true，related_load_errors={}；安装归档与构建包 SHA-256 一致：1dbf37364d3fec098312f2a896676e3eaac13b04f7e1fff808d40d8b8949a421。
- [x] 真实消息附件验证日期块和星期存在、当前时间块与时区字段不存在（仅记录技术结果，不保存附件原文）。
- [ ] 其他开关组合的真实 UI 与两种 Hook 完整回归仍待验证；GitHub Release 单独发布。
- v2.1.0 当时的测试说明：纪念日用 Date.now() 生成 ID，模拟连续新增间隔 5ms，未覆盖碰撞。该遗留风险已由下面的后续修复处理；历史验证范围不变。

## v2.1.1 纪念日 ID 冲突修复（2026-10-16，本地时间）
- [x] 基线 `220b2bc`；此前分别用隔离编译产物和当前 v2.1.0 安装归档复现：同毫秒两条记录同 ID；重载后删除第二条会删除两条；保存第一条日期会修改两条；清空第一条日期会移除两条。真实用户设置未参与测试。
- [x] `src/shared.ts` 增加 `createAnniversaryId()`，依据当前列表选择未被占用的时间戳/递增后缀编号；`src/ui/index.ui.ts` 新增事件复用它。只同步对应的两个 dist 文件，不改历史 ID、设置结构、日期编辑或删除语义。
- [x] 在现有 `tests/test_core.js` 的 UI/SharedPreferences 替身上增加六组固定时钟回归，移除旧 5ms 等待。模拟新页面执行 onLoad 后再操作，避免把未加载默认状态当成历史设置。
- [x] 同一最终测试在原版生产文件的隔离副本上因重复编号断言失败（exit 1）；补丁后完整测试通过（exit 0）。六组覆盖：新增唯一编号/Compose 行 key/删除与重载；日期编辑/清空隔离；50 次新增并逐次重载；历史基础编号/后缀/重复 ID/缺省编号兼容；时钟回退；无效输入与保存失败后重试。
- [x] `tsc -p tsconfig.json`、五个 dist JS 和测试文件的 `node --check`、完整 `node tests/test_core.js`、8 文件 ToolPkg 归档结构/内容一致性/解包后完整回归，以及 `git diff --check` 全通过；未新增依赖。
- [x] 本地诊断保存在 `.git/diagnostics/anniversary-fix/`（不入库）；已同步共享存储部署副本，并构建 `/sdcard/Download/Operit/ToolPkgDev/environment-context-injector-v2.1.1.toolpkg`，根目录 8 文件归档结构通过。
- [x] 用户授权后将版本升为 2.1.1 并通过 `operit_editor:debug_install_toolpkg` 烧录；`enabled=true`、`related_load_errors={}`，没有重置子包状态或迁移真实设置。安装归档与构建包逐字节一致，SHA-256 `54d782a9ffee175319dc943f2811f112afe4d82d18cdc344b42e22fba1916e05`；安装归档解包后的完整模拟回归也通过。未创建标签或 GitHub Release。
- [x] 烧录前的 v2.1.0 安装包已备份到 `/sdcard/Download/Operit/ToolPkgDev/environment-context-injector-backups/installed-v2.1.0-before-v2.1.1-20261015T165225Z.toolpkg`，原 SHA-256 为 `1dbf37364d3fec098312f2a896676e3eaac13b04f7e1fff808d40d8b8949a421`，保留回滚能力。
- [ ] 用户重启 Operit 后，验证真实 Compose UI 与两种 Hook；烧录/加载检查及安装包模拟测试已通过，但不等同于真实 QuickJS UI 回归，旧页面实例可能仍有缓存。
- 旧数据边界：已保存重复 ID 原样保留；新编号避开它们但不会自动拆分，旧记录的删除、改日期、清空及编辑草稿键仍按旧 ID 匹配，可能影响全部同编号记录。历史数据修复必须另行备份和确认；没有证据表明真实用户已经发生误删。

## v2.2.0 分角色档案（2026-11-06）
- [x] 用户确认实施“全局共享环境 + 分角色资料”；现实环境项目不增加逐角色开关。
- [x] schemaVersion=3：按稳定角色卡 ID 存储生日、经期、孕期、纪念日、用户生日/生理状态可见性和角色整体启停；普通助手/角色组/未知 ID 不回退旧角色资料。同名和改名保持隔离。
- [x] 用户与角色孕期独立，各自覆盖对应经期。Hook 使用固定设置快照；正式注入和已保存角色预览使用同一解析器，总开关及绑定限制均生效。
- [x] 旧 JSON 首次写入前备份到 `_pre_v3` key；旧角色资料待选卡导入，拒绝覆盖已有档案；公共纪念日保留并支持按条移入所选角色。两份各 100 条事件合并后不会丢失角色记录。
- [x] UI：角色草稿保存/放弃、切换和预览保护、清空二次确认、日期清空、失败保留草稿、缺失角色卡档案保留。全局用户资料单独设置，不再编辑旧全局角色字段。
- [x] `tsc -p tsconfig.json`、五个 dist JS 与两份测试语法、`tests/test_core.js` 和 `tests/test_roles.js`、8 文件归档结构/逐文件内容/解包后两套回归及 `git diff --check` 通过；无新增运行依赖。日志：`.git/diagnostics/role-profiles-v220/{compile,core,roles}.log`（不入库）。
- [x] 构建并烧录 `/sdcard/Download/Operit/ToolPkgDev/environment-context-injector-v2.2.0.toolpkg`；`reset_subpackage_states=false`、`enabled=true`、`related_load_errors={}`。安装归档与构建包逐字节一致，SHA-256 `50da7d8a76556227ea8b561a5334a7fce35c2d9503006dc075874bda8245456f`；安装包每个文件与当前权威源码的编译产物一致。
- [x] 烧录前 v2.1.1 安装归档备份：`/sdcard/Download/Operit/ToolPkgDev/environment-context-injector-backups/installed-before-v2.2.0-20261106T150049Z.toolpkg`，原 SHA-256 `54d782a9ffee175319dc943f2811f112afe4d82d18cdc344b42e22fba1916e05`。
- [x] 实际设置备份至应用私有目录 `/data/user/0/com.ai.assistance.operit/files/environment-context-backups/before-v2.2.0-1793977147119.json`，已回读与当前设置逐字符一致；未打印/入库真实日期与资料。安装与只读探针没有重置或改写真实设置。
- [x] 真机 QuickJS 只读探针加载当前 dist：schema=3、未知角色/普通助手隔离、合成 A/B 档案隔离均通过，真实设置保持不变；确认存在待分配旧角色资料，但未替用户选择导入目标。探针：`/sdcard/Download/Operit/ToolPkgDev/environment-context-v220-readonly-probe.js`。此项不是 Compose 页面或真实消息 Hook 验收。
- [ ] 用户重启 Operit 后验收真实设置页：选目标卡导入旧资料，A/B 编辑保存和预览、清空日期及公共纪念日移入；再验证随消息保存开启/关闭两种真实 Hook。历史已保存附件不会被此升级改写。
- [ ] 未提交 Git、未推送、未创建标签或 GitHub Release；保留本地变更待用户验收。
- 回滚：先备份新版当前设置，恢复升级前私有备份/`_pre_v3` JSON 到原 settings key，并恢复旧安装包再重启；仅换旧包不是完整数据回滚。勿在应用运行中直接替换 SharedPreferences XML。

## v2.2.1 角色列表紧凑化与勾选过滤（2026-11-06）
- 现象与证据：用户截图显示 v2.2.0 把完整 UUID 拼进整行填充按钮，长文本换行导致按钮巨大；档案列表同时枚举全部角色卡，不符合只展示勾选角色的要求。
- [x] 改为名称单行 + 小型编辑/已选中按钮；UUID 仅用于内部 key 与匹配，同名卡用短序号区分，无名卡不回退显示 ID。
- [x] 档案列表仅使用绑定区勾选 ID；未勾选的历史档案保留，不删除。空绑定显示引导，实际注入仍保持旧语义“不限制角色”。
- [x] 取消当前编辑角色的勾选或清空绑定时保护草稿；成功取消后退出该角色编辑。预览期间阻止改绑定，避免旧预览覆盖切换状态。
- [x] TypeScript、修改后的 JS 语法、原 core 回归、完整 role 回归及新 ROLE_COMPACT_CHECKED_FILTER_PASS 通过；覆盖过滤、隐藏保留、UUID 不出现在可见标签、空选择、同名按 ID 选中、未保存取消保护。8 文件最终归档解包后两套测试通过，git diff --check 通过。
- [x] v2.2.1 已烧录，enabled=true、related_load_errors={}，未重置子包状态；安装包和构建包逐字节一致，SHA-256 `dbe23c764dc7dbf2b82d45531088cfa8fe12e97d9cf907d83e839cc504b22081`。包：`/sdcard/Download/Operit/ToolPkgDev/environment-context-injector-v2.2.1.toolpkg`。
- [x] 旧 v2.2.0 安装包保留于 `/sdcard/Download/Operit/ToolPkgDev/environment-context-injector-backups/installed-before-v2.2.1-20261106T151301Z.toolpkg`；本次未迁移/修改真实配置，采集、计算和 Hook 运行模块与 v2.2.0 不变。
- [x] 2026-11-07 用户确认“可以了”，接受当前 UI 并授权推送 GitHub、发布 v2.2.1 Release；两种真实消息 Hook 的完整专项验收未单独确认，不将 UI 确认扩大为全部实机测试通过。
- 发布范围：v2.2.0 角色档案能力及 v2.2.1 紧凑勾选列表合并发布，附件使用已烧录并核对一致的 v2.2.1 ToolPkg。发布完成状态以远程 main/tag/Release 及附件核验为准。

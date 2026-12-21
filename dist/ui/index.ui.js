"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = Screen;
const snapshot_1 = require("../snapshot");
const shared_1 = require("../shared");
const read = () => withContext("main", {}, () => loadSettings());
const write = (changes) => withContext("main", { changes }, () => saveSettings(changes));
const writeProfile = (id, profile) => withContext("main", { id, profile }, () => saveCharacterProfile(id, profile));
const importProfile = (id, name) => withContext("main", { id, name }, () => importLegacyCharacter(id, name));
const moveEvent = (id, index, event) => withContext("main", { id, index, event }, () => movePublicAnniversary(id, index, event));
const previewInMain = (force, role) => withContext("main", { force, role }, () => previewRole(force, role));
function state(ctx, key, initial) {
    const pair = ctx.useState(key, initial);
    return { value: pair[0], set: pair[1] };
}
const surfaceStyle = {
    fillMaxWidth: true,
    shape: { cornerRadius: 10 },
    containerColor: "surfaceVariant",
    alpha: 0.42,
};
function title(ctx, icon, text) {
    return ctx.UI.Row({ verticalAlignment: "center" }, [
        ctx.UI.Icon({ name: icon, tint: "primary", size: 20 }),
        ctx.UI.Spacer({ width: 8 }),
        ctx.UI.Text({ text, style: "titleMedium", fontWeight: "bold", color: "primary" }),
    ]);
}
function divider(ctx) {
    return ctx.UI.HorizontalDivider({ padding: { horizontal: 14 }, color: "outlineVariant" });
}
function toggle(ctx, label, description, checked, onCheckedChange, enabled = true) {
    return ctx.UI.Row({
        fillMaxWidth: true,
        padding: { horizontal: 14, vertical: 11 },
        verticalAlignment: "center",
        horizontalArrangement: "spaceBetween",
    }, [
        ctx.UI.Column({ weight: 1, spacing: 3 }, [
            ctx.UI.Text({ text: label, style: "bodyMedium", fontWeight: "medium" }),
            ctx.UI.Text({ text: description, style: "bodySmall", color: "onSurfaceVariant" }),
        ]),
        ctx.UI.Spacer({ width: 12 }),
        ctx.UI.Switch({ checked, enabled, onCheckedChange }),
    ]);
}
function radio(ctx, label, description, value, selected, onSelect) {
    return ctx.UI.Row({ fillMaxWidth: true, padding: { horizontal: 14, vertical: 8 }, verticalAlignment: "center" }, [
        ctx.UI.RadioButton({ selected: selected === value, onClick: () => onSelect(value) }),
        ctx.UI.Spacer({ width: 10 }),
        ctx.UI.Column({ weight: 1, spacing: 2 }, [
            ctx.UI.Text({ text: label, style: "bodyMedium" }),
            ctx.UI.Text({ text: description, style: "bodySmall", color: "onSurfaceVariant" }),
        ]),
    ]);
}
function card(ctx, children) {
    return ctx.UI.Surface(surfaceStyle, [ctx.UI.Column({ fillMaxWidth: true }, children)]);
}
function Screen(ctx) {
    const initial = shared_1.DEFAULT_SETTINGS;
    const master = state(ctx, "master", initial.masterEnabled);
    const persist = state(ctx, "persist", initial.persistInjectedContent);
    const timeout = state(ctx, "timeout", String(initial.injectionTimeoutSeconds));
    const weatherRefreshInterval = state(ctx, "weatherRefreshInterval", String(initial.weatherRefreshIntervalMinutes));
    const locationRefreshInterval = state(ctx, "locationRefreshInterval", String(initial.locationRefreshIntervalMinutes));
    const injectTime = state(ctx, "injectTime", initial.injectTime);
    const injectDate = state(ctx, "injectDate", initial.injectDate);
    const injectWeather = state(ctx, "injectWeather", initial.injectWeather);
    const injectLocation = state(ctx, "injectLocation", initial.injectLocation);
    const injectBattery = state(ctx, "injectBattery", initial.injectBattery);
    const injectDevice = state(ctx, "injectDevice", initial.injectDevice);
    const injectCalendar = state(ctx, "injectCalendar", initial.injectCalendar);
    const anniversariesEnabled = state(ctx, "anniversariesEnabled", initial.anniversariesEnabled);
    const cycleEnabled = state(ctx, "cycleEnabled", initial.cycleEnabled);
    const pregnancyEnabled = state(ctx, "pregnancyEnabled", initial.pregnancyEnabled);
    const customDeviceName = state(ctx, "customDeviceName", initial.customDeviceName);
    const userName = state(ctx, "userName", initial.userName);
    const countryCode = state(ctx, "countryCode", initial.countryCode);
    const userBirthday = state(ctx, "userBirthday", initial.userBirthday);
    const anniversaries = state(ctx, "anniversaries", initial.anniversaries);
    const anniversaryName = state(ctx, "anniversaryName", "");
    const anniversaryDate = state(ctx, "anniversaryDate", "");
    const userCycleStartDate = state(ctx, "userCycleStartDate", initial.userCycleStartDate);
    const userCycleLength = state(ctx, "userCycleLength", String(initial.userCycleLength));
    const userPeriodDuration = state(ctx, "userPeriodDuration", String(initial.userPeriodDuration));
    const pregnancyStartDate = state(ctx, "pregnancyStartDate", initial.pregnancyStartDate);
    const boundCharacterCardIds = state(ctx, "boundCharacterCardIds", initial.boundCharacterCardIds);
    const availableCharacterCards = state(ctx, "availableCharacterCards", []);
    const characterCardsLoading = state(ctx, "characterCardsLoading", false);
    const locationMode = state(ctx, "locationMode", initial.locationMode);
    const manualAddress = state(ctx, "manualAddress", initial.manualAddress);
    const precise = state(ctx, "precise", initial.usePreciseLocation);
    const reverse = state(ctx, "reverse", initial.reverseGeocodingProvider);
    const weather = state(ctx, "weather", initial.weatherProvider);
    const preview = state(ctx, "preview", "尚未获取预览。点击下方按钮后只读取环境，不会写入聊天记录。");
    const status = state(ctx, "status", "");
    const statusTarget = state(ctx, "statusTarget", "");
    const anniversaryDates = state(ctx, "anniversaryDates", {});
    const notify = (target, text) => {
        statusTarget.set(target);
        status.set(text);
    };
    // Pure render helper: only the action's own feedback entry is visible.
    const feedback = (target) => status.value && statusTarget.value === target
        ? [ctx.UI.Text({ text: status.value, style: "bodySmall", color: "onSurfaceVariant" })]
        : [];
    const running = state(ctx, "running", false);
    const initialized = state(ctx, "initialized", false);
    const sync = (next) => {
        master.set(next.masterEnabled);
        persist.set(next.persistInjectedContent);
        timeout.set(String(next.injectionTimeoutSeconds));
        weatherRefreshInterval.set(String(next.weatherRefreshIntervalMinutes));
        locationRefreshInterval.set(String(next.locationRefreshIntervalMinutes));
        injectTime.set(next.injectTime);
        injectDate.set(next.injectDate);
        injectWeather.set(next.injectWeather);
        injectLocation.set(next.injectLocation);
        injectBattery.set(next.injectBattery);
        injectDevice.set(next.injectDevice);
        injectCalendar.set(next.injectCalendar);
        anniversariesEnabled.set(next.anniversariesEnabled);
        cycleEnabled.set(next.cycleEnabled);
        pregnancyEnabled.set(next.pregnancyEnabled);
        customDeviceName.set(next.customDeviceName);
        userName.set(next.userName);
        countryCode.set(next.countryCode);
        userBirthday.set(next.userBirthday);
        anniversaries.set(next.anniversaries);
        userCycleStartDate.set(next.userCycleStartDate);
        userCycleLength.set(String(next.userCycleLength));
        userPeriodDuration.set(String(next.userPeriodDuration));
        pregnancyStartDate.set(next.userPregnancyStartDate);
        boundCharacterCardIds.set(next.boundCharacterCardIds);
        locationMode.set(next.locationMode);
        manualAddress.set(next.manualAddress);
        precise.set(next.usePreciseLocation);
        reverse.set(next.reverseGeocodingProvider);
        weather.set(next.weatherProvider);
    };
    const patch = async (value, target = "general", success = "") => {
        try {
            sync(await write(value));
            notify(target, success);
            return true;
        }
        catch (error) {
            notify(target, `保存失败: ${error instanceof Error ? error.message : String(error)}`);
            return false;
        }
    };
    const saveTimeout = async () => {
        const seconds = Number(timeout.value.trim());
        if (!Number.isFinite(seconds) || seconds < 3 || seconds > 60) {
            notify("timeout", "注入超时必须是 3 至 60 秒之间的整数。");
            return false;
        }
        return patch({ injectionTimeoutSeconds: Math.round(seconds) }, "timeout", "设置已保存。");
    };
    const saveRefreshIntervals = async () => {
        const weatherMinutes = Number(weatherRefreshInterval.value.trim());
        const locationMinutes = Number(locationRefreshInterval.value.trim());
        if (!Number.isFinite(weatherMinutes) || weatherMinutes < 5 || weatherMinutes > 180) {
            notify("refresh", "天气刷新间隔必须是 5 至 180 分钟之间的整数。");
            return false;
        }
        if (!Number.isFinite(locationMinutes) || locationMinutes < 5 || locationMinutes > 60) {
            notify("refresh", "定位刷新间隔必须是 5 至 60 分钟之间的整数。");
            return false;
        }
        return patch({
            weatherRefreshIntervalMinutes: Math.round(weatherMinutes),
            locationRefreshIntervalMinutes: Math.round(locationMinutes),
        }, "refresh", "设置已保存。");
    };
    const saveDeviceName = async () => {
        await patch({ customDeviceName: customDeviceName.value }, "device", "设置已保存。");
    };
    const saveManualAddress = async () => {
        if (!manualAddress.value.trim()) {
            notify("address", "手动地址不能为空。");
            return false;
        }
        return patch({ manualAddress: manualAddress.value }, "address", "设置已保存。");
    };
    const updateBindings = async (next) => {
        if (running.value) {
            notify("general", "预览正在运行，请完成后再更改绑定。");
            return;
        }
        const leaving = !!selectedRole.value && !next.includes(selectedRole.value);
        if (leaving && (roleDirty.value || roleEventName.value || roleEventDate.value)) {
            notify("general", "当前角色有未保存修改，请先保存或放弃，再取消勾选。");
            return;
        }
        if (await patch({ boundCharacterCardIds: next }) && leaving)
            loadRole("", await read());
    };
    const toggleBoundCharacterCard = async (cardId) => {
        await updateBindings(boundCharacterCardIds.value.includes(cardId)
            ? boundCharacterCardIds.value.filter(id => id !== cardId)
            : [...boundCharacterCardIds.value, cardId]);
    };
    const validOptionalDate = (value) => !value.trim() || /^(?:\d{4}-)?\d{2}-\d{2}$/.test(value.trim());
    const validOptionalFullDate = (value) => !value.trim() || /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
    const saveIdentityAndDates = async () => {
        if (!validOptionalDate(userBirthday.value)) {
            notify("identity", "生日必须使用 MM-DD 或 YYYY-MM-DD 格式，或留空。");
            return false;
        }
        if (!/^[A-Za-z]{2}$/.test(countryCode.value.trim())) {
            notify("identity", "国家/地区代码必须是两个英文字母，例如 CN、US、JP。");
            return false;
        }
        return patch({
            userName: userName.value,
            countryCode: countryCode.value.toUpperCase(),
            userBirthday: userBirthday.value,
        }, "identity", "名称、地区和生日设置已保存。");
    };
    const saveWellbeing = async () => {
        if (![userCycleStartDate.value, pregnancyStartDate.value].every(validOptionalFullDate)) {
            notify("wellbeing", "经期起始日期和怀孕时间必须使用 YYYY-MM-DD 格式，或留空。");
            return false;
        }
        for (const [label, value, min, max] of [
            ["用户周期", userCycleLength.value, 15, 60], ["用户经期持续", userPeriodDuration.value, 1, 14],
        ]) {
            const number = Number(value);
            if (!Number.isFinite(number) || number < min || number > max) {
                notify("wellbeing", `${label}必须是 ${min} 至 ${max} 之间的整数。`);
                return false;
            }
        }
        return patch({
            userCycleStartDate: userCycleStartDate.value,
            userCycleLength: Number(userCycleLength.value),
            userPeriodDuration: Number(userPeriodDuration.value),
            userPregnancyStartDate: pregnancyStartDate.value,
        }, "wellbeing", "生理状态设置已保存。");
    };
    const addAnniversary = async () => {
        const name = anniversaryName.value.trim();
        const date = anniversaryDate.value.trim();
        if (!name || !/^(?:\d{4}-)?\d{2}-\d{2}$/.test(date)) {
            notify("anniversary", "请填写纪念日名称，以及 MM-DD 或 YYYY-MM-DD 格式的日期。");
            return;
        }
        const next = [...anniversaries.value, { id: (0, shared_1.createAnniversaryId)(anniversaries.value), name, date, type: "anniversary" }];
        if (!await patch({ anniversaries: next }, "anniversary", "纪念日已添加。"))
            return;
        anniversaryName.set("");
        anniversaryDate.set("");
    };
    const saveAnniversaryDate = async (event) => {
        const date = (anniversaryDates.value[event.id] ?? event.date).trim();
        const target = `anniversary-${event.id}`;
        if (!validOptionalDate(date)) {
            notify(target, "纪念日日期必须使用 MM-DD 或 YYYY-MM-DD 格式，或留空。");
            return;
        }
        await patch({ anniversaries: anniversaries.value.map(item => item.id === event.id ? { ...item, date } : item) }, date ? target : "anniversary", date ? "纪念日已保存。" : "纪念日日期已清空，不再注入。");
    };
    const applyPendingTextSettings = async () => {
        const seconds = Number(timeout.value.trim());
        if (!Number.isFinite(seconds) || seconds < 3 || seconds > 60) {
            notify("timeout", "注入超时必须是 3 至 60 秒之间的整数。");
            return false;
        }
        if (locationMode.value === "manual" && !manualAddress.value.trim()) {
            notify("address", "手动地址不能为空。");
            return false;
        }
        if (!validOptionalDate(userBirthday.value)) {
            notify("identity", "生日必须使用 MM-DD 或 YYYY-MM-DD 格式，或留空。");
            return false;
        }
        if (!/^[A-Za-z]{2}$/.test(countryCode.value.trim())) {
            notify("identity", "国家/地区代码必须是两个英文字母，例如 CN、US、JP。");
            return false;
        }
        if (![userCycleStartDate.value, pregnancyStartDate.value].every(validOptionalFullDate)) {
            notify("wellbeing", "经期起始日期和怀孕时间必须使用 YYYY-MM-DD 格式，或留空。");
            return false;
        }
        for (const [label, value, min, max] of [
            ["用户周期", userCycleLength.value, 15, 60], ["用户经期持续", userPeriodDuration.value, 1, 14],
        ]) {
            const number = Number(value);
            if (!Number.isFinite(number) || number < min || number > max) {
                notify("wellbeing", `${label}必须是 ${min} 至 ${max} 之间的整数。`);
                return false;
            }
        }
        try {
            sync(await write({
                injectionTimeoutSeconds: Math.round(seconds),
                customDeviceName: customDeviceName.value,
                manualAddress: manualAddress.value,
                userName: userName.value,
                countryCode: countryCode.value.toUpperCase(),
                userBirthday: userBirthday.value,
                userCycleStartDate: userCycleStartDate.value,
                userCycleLength: Number(userCycleLength.value),
                userPeriodDuration: Number(userPeriodDuration.value),
                userPregnancyStartDate: pregnancyStartDate.value,
            }));
            return true;
        }
        catch (error) {
            notify("preview", `保存失败: ${error instanceof Error ? error.message : String(error)}`);
            return false;
        }
    };
    const runPreview = async (manualTest) => {
        if (running.value)
            return;
        if (roleDirty.value || roleEventName.value || roleEventDate.value) {
            notify("roles", "请先保存或放弃角色修改，再预览。");
            return;
        }
        if (!await applyPendingTextSettings())
            return;
        running.set(true);
        notify("preview", manualTest ? "正在手动测试环境采集…" : "正在生成预览…");
        const started = Date.now();
        try {
            const { content } = await previewInMain(manualTest, selectedRole.value ? { type: "character_card", id: selectedRole.value, name: roleName(selectedRole.value) } : null);
            preview.set(content || "当前角色被关闭/不在绑定范围，或没有有效注入内容。");
            const elapsed = ((Date.now() - started) / 1000).toFixed(1);
            const partial = content.includes("错误:");
            notify("preview", manualTest
                ? `${partial ? "测试完成，但部分信息不可用" : "测试通过"}，耗时 ${elapsed} 秒。`
                : `预览已更新，耗时 ${elapsed} 秒。`);
        }
        catch (error) {
            notify("preview", `测试失败: ${error instanceof Error ? error.message : String(error)}`);
        }
        finally {
            running.set(false);
        }
    };
    const roleSettings = state(ctx, "roleSettings", initial);
    const selectedRole = state(ctx, "selectedRole", "");
    const roleDraft = state(ctx, "roleDraft", (0, shared_1.normalizeCharacterProfile)());
    const roleDirty = state(ctx, "roleDirty", false);
    const confirmClear = state(ctx, "confirmClearRole", false);
    const roleEventName = state(ctx, "roleEventName", "");
    const roleEventDate = state(ctx, "roleEventDate", "");
    const editRole = (patch) => {
        roleDraft.set({ ...roleDraft.value, ...patch });
        roleDirty.set(true);
        confirmClear.set(false);
    };
    const roleName = (id) => availableCharacterCards.value.find(c => c.id === id)?.name
        || roleSettings.value.characterProfiles[id]?.displayName || "未命名角色";
    const loadRole = (id, settings) => {
        selectedRole.set(id);
        roleSettings.set(settings);
        roleDraft.set((0, shared_1.normalizeCharacterProfile)(Object.prototype.hasOwnProperty.call(settings.characterProfiles, id) ? settings.characterProfiles[id] : undefined));
        roleDirty.set(false);
        confirmClear.set(false);
        roleEventName.set("");
        roleEventDate.set("");
        preview.set("角色已切换，请重新生成预览。");
    };
    const chooseRole = async (id) => {
        if (running.value)
            return;
        if (roleDirty.value || roleEventName.value || roleEventDate.value) {
            notify("roles", "有未保存的角色资料，请先保存或放弃修改，再切换角色。");
            return;
        }
        loadRole(id, await read());
        notify("roles", "");
    };
    const saveRole = async () => {
        const p = roleDraft.value;
        if (!selectedRole.value)
            return;
        if (!validOptionalDate(p.birthday) || ![p.cycleStartDate, p.pregnancyStartDate].every(validOptionalFullDate)
            || !Number.isInteger(p.cycleLength) || p.cycleLength < 15 || p.cycleLength > 60
            || !Number.isInteger(p.periodDuration) || p.periodDuration < 1 || p.periodDuration > 14
            || p.anniversaries.some(e => !e.name.trim() || !validOptionalDate(e.date))) {
            notify("roles", "请检查角色日期格式、周期（15–60）和持续天数（1–14）。");
            return;
        }
        if (roleEventName.value || roleEventDate.value) {
            notify("roles", "请先添加或清空待添加的角色纪念日。");
            return;
        }
        try {
            const settings = await writeProfile(selectedRole.value, { ...p, displayName: roleName(selectedRole.value) });
            loadRole(selectedRole.value, settings);
            notify("roles", "本角色档案已保存。");
        }
        catch (e) {
            notify("roles", `保存失败: ${String(e)}`);
        }
    };
    const roleField = (label, key) => ctx.UI.TextField({ label, value: String(roleDraft.value[key]), singleLine: true,
        onValueChange: value => editRole({ [key]: key === "cycleLength" || key === "periodDuration" ? Number(value) : value }) });
    const roleSwitch = (label, key) => toggle(ctx, label, "仅影响当前所选角色；受对应全局总开关约束", roleDraft.value[key], value => editRole({ [key]: value }));
    const roleIds = Array.from(new Set(boundCharacterCardIds.value));
    const roleDisplayName = (id) => {
        const name = roleName(id);
        const sameNames = roleIds.filter(other => roleName(other) === name);
        return sameNames.length > 1 ? `${name}（${sameNames.indexOf(id) + 1}）` : name;
    };
    const roleNodes = [title(ctx, "person", "角色独立档案"), ...feedback("roles"), card(ctx, [
            ctx.UI.Text({ text: "全局环境项目不分角色。未建档角色不使用旧角色资料；角色改名仍按 ID 保留档案。这里只显示上方勾选的角色。预览使用当前选择的已保存档案。", padding: 14, style: "bodySmall" }),
            ctx.UI.Button({ text: "预览普通助手（无角色）", enabled: !running.value, onClick: () => chooseRole("") }),
            ...(roleIds.length ? roleIds.map(id => ctx.UI.Row({ key: `role-card-${id}`, fillMaxWidth: true,
                padding: { horizontal: 14, vertical: 8 }, verticalAlignment: "center", horizontalArrangement: "spaceBetween" }, [
                ctx.UI.Column({ weight: 1, spacing: 3 }, [
                    ctx.UI.Text({ text: roleDisplayName(id), style: "bodyMedium", maxLines: 1,
                        color: selectedRole.value === id ? "primary" : "onSurface" }),
                    ...(availableCharacterCards.value.some(c => c.id === id) ? [] : [ctx.UI.Text({ text: "角色卡不存在或未读取到，已有档案仍保留", style: "bodySmall", maxLines: 2 })]),
                ]),
                ctx.UI.Spacer({ width: 12 }),
                ctx.UI.Button({ text: selectedRole.value === id ? "已选中" : "编辑", enabled: !running.value,
                    onClick: () => chooseRole(id) }),
            ])) : [ctx.UI.Text({ text: "尚未勾选角色，请在上方“绑定角色卡”中选择要配置的角色。未勾选档案仅隐藏，不会删除；绑定为空仍保持原有“不限制注入”的规则。", padding: 14, style: "bodySmall" })]),
            ...(roleSettings.value.pendingLegacyCharacter ? [ctx.UI.Text({ text: "发现待分配的旧角色资料。升级后不再向所有角色注入；请选择目标后导入。公共纪念日保持原样。", padding: 14 }),
                ctx.UI.Button({ text: "将旧角色资料导入所选角色", enabled: !!selectedRole.value && !roleDirty.value && !roleEventName.value && !roleEventDate.value && !running.value,
                    onClick: async () => { try {
                        loadRole(selectedRole.value, await importProfile(selectedRole.value, roleName(selectedRole.value)));
                        notify("roles", "旧资料已导入；其他角色不受影响。");
                    }
                    catch (e) {
                        notify("roles", String(e));
                    } } })] : []),
            ...(selectedRole.value ? [
                ctx.UI.Text({ text: `当前编辑：${roleDisplayName(selectedRole.value)}；${roleDirty.value ? "有未保存修改" : "已保存/默认档案"}`, padding: 14 }),
                radio(ctx, "跟随默认", "通过全局开关和角色绑定判断是否注入", "default", roleDraft.value.injectionMode, v => editRole({ injectionMode: v })),
                radio(ctx, "本角色开启", "仍受插件总开关和角色绑定约束", "on", roleDraft.value.injectionMode, v => editRole({ injectionMode: v })),
                radio(ctx, "本角色关闭", "本角色不注入整个环境附件", "off", roleDraft.value.injectionMode, v => editRole({ injectionMode: v })),
                roleSwitch("注入角色生日", "birthdayEnabled"), roleField("角色生日（MM-DD 或 YYYY-MM-DD，留空不注入）", "birthday"),
                roleSwitch("注入角色经期", "cycleEnabled"), roleField("角色经期起始日期（YYYY-MM-DD）", "cycleStartDate"),
                roleField("角色周期天数（15–60）", "cycleLength"), roleField("角色经期持续天数（1–14）", "periodDuration"),
                roleSwitch("注入角色孕期", "pregnancyEnabled"), roleField("角色怀孕时间（YYYY-MM-DD）", "pregnancyStartDate"),
                roleSwitch("向本角色注入用户生日", "showUserBirthday"), roleSwitch("向本角色注入用户生理状态", "showUserWellbeing"),
                roleSwitch("注入本角色纪念日", "anniversariesEnabled"),
                ...roleDraft.value.anniversaries.map((event, index) => ctx.UI.Column({ key: `role-event-${index}`, padding: 8, spacing: 8 }, [
                    ctx.UI.TextField({ label: "角色纪念日名称", value: event.name, onValueChange: name => editRole({ anniversaries: roleDraft.value.anniversaries.map((e, i) => i === index ? { ...e, name } : e) }) }),
                    ctx.UI.TextField({ label: "角色纪念日日期", value: event.date, onValueChange: date => editRole({ anniversaries: roleDraft.value.anniversaries.map((e, i) => i === index ? { ...e, date } : e) }) }),
                    ctx.UI.Button({ text: "移除本角色纪念日", onClick: () => editRole({ anniversaries: roleDraft.value.anniversaries.filter((_, i) => i !== index) }) }),
                ])),
                ctx.UI.TextField({ label: "新增角色纪念日名称", value: roleEventName.value, onValueChange: roleEventName.set }),
                ctx.UI.TextField({ label: "新增角色纪念日日期", value: roleEventDate.value, onValueChange: roleEventDate.set }),
                ctx.UI.Button({ text: "添加到角色草稿", onClick: () => {
                        if (!roleEventName.value.trim() || !roleEventDate.value.trim() || !validOptionalDate(roleEventDate.value)) {
                            notify("roles", "请填写角色纪念日名称和日期。");
                            return;
                        }
                        if (roleDraft.value.anniversaries.length >= 100) {
                            notify("roles", "本角色纪念日已达 100 条上限。");
                            return;
                        }
                        editRole({ anniversaries: [...roleDraft.value.anniversaries, { id: (0, shared_1.createAnniversaryId)(roleDraft.value.anniversaries), name: roleEventName.value, date: roleEventDate.value, type: "anniversary" }] });
                        roleEventName.set("");
                        roleEventDate.set("");
                    } }),
                ctx.UI.Button({ text: "保存本角色档案", enabled: !running.value, onClick: saveRole }),
                ctx.UI.Button({ text: "放弃角色修改", enabled: !running.value, onClick: async () => { loadRole(selectedRole.value, await read()); notify("roles", "已放弃未保存修改。"); } }),
                ctx.UI.Button({ text: confirmClear.value ? "确认清空本角色档案" : "清空本角色档案", enabled: !running.value,
                    onClick: async () => {
                        if (!confirmClear.value) {
                            confirmClear.set(true);
                            return;
                        }
                        try {
                            loadRole(selectedRole.value, await writeProfile(selectedRole.value, null));
                            notify("roles", "本角色档案已清空，恢复默认；公共设置不变。");
                        }
                        catch (e) {
                            notify("roles", `清空失败: ${String(e)}`);
                        }
                    } }),
            ] : []),
        ])];
    const children = [
        ctx.UI.Row({ verticalAlignment: "center" }, [
            ctx.UI.Icon({ name: "public", tint: "primary", size: 25 }),
            ctx.UI.Spacer({ width: 8 }),
            ctx.UI.Text({ text: "环境信息注入", style: "headlineSmall", fontWeight: "bold" }),
        ]),
        ctx.UI.Text({
            text: "注入现实环境、日历、生日与纪念日、经期和孕期信息。使用普通名称字段，不依赖宏占位符；网络或权限失败不会阻塞消息发送。",
            style: "bodyMedium",
            color: "onSurfaceVariant",
        }),
        title(ctx, "settings", "注入规则"),
        ...feedback("general"),
        card(ctx, [
            toggle(ctx, "启用环境信息注入", "与输入框菜单联动。请勿与官方额外信息注入重复开启相同项目。", master.value, value => patch({ masterEnabled: value })),
            divider(ctx),
            toggle(ctx, "注入内容随消息保存", `开启后随消息保存。${snapshot_1.SNAPSHOT_TIME_RULE}减少重复附件，有助于提高提示缓存命中率，不保证每轮命中。关闭后每轮仅临时注入。`, persist.value, value => patch({ persistInjectedContent: value })),
            divider(ctx),
            ctx.UI.Column({ padding: { horizontal: 14, vertical: 12 }, spacing: 8 }, [
                ctx.UI.TextField({
                    label: "注入总超时（秒）",
                    value: timeout.value,
                    onValueChange: timeout.set,
                    singleLine: true,
                }),
                ctx.UI.Text({ text: "允许 3–60 秒，默认 10 秒。", style: "bodySmall", color: "onSurfaceVariant" }),
                ...feedback("timeout"),
                ctx.UI.Button({ text: "保存设置", fillMaxWidth: true, onClick: async () => { await saveTimeout(); } }),
            ]),
        ]),
        title(ctx, "bolt", "注入项目"),
        card(ctx, [
            toggle(ctx, "时间", "本地时间和时区", injectTime.value, value => patch({ injectTime: value })),
            divider(ctx),
            toggle(ctx, "日期", "本地日期和星期", injectDate.value, value => patch({ injectDate: value })),
            divider(ctx),
            toggle(ctx, "天气", "天气与地址服务会接收坐标或手动地址，附件不含坐标。", injectWeather.value, value => patch({ injectWeather: value })),
            divider(ctx),
            toggle(ctx, "地点", "地址、精度和数据来源", injectLocation.value, value => patch({ injectLocation: value })),
            divider(ctx),
            toggle(ctx, "电量", "电池百分比与充电状态", injectBattery.value, value => patch({ injectBattery: value })),
            divider(ctx),
            toggle(ctx, "设备信息", "设备名称、型号及可用的系统版本", injectDevice.value, value => patch({ injectDevice: value })),
            divider(ctx),
            toggle(ctx, "日历", "星期、工作日/节假日、农历和下个节假日", injectCalendar.value, value => patch({ injectCalendar: value })),
            divider(ctx),
            toggle(ctx, "生日和纪念日", "总开关：用户、角色生日与公共/角色纪念日", anniversariesEnabled.value, value => patch({ anniversariesEnabled: value })),
            divider(ctx),
            toggle(ctx, "经期", "总开关：用户与角色经期；角色另有独立设置", cycleEnabled.value, value => patch({ cycleEnabled: value })),
            divider(ctx),
            toggle(ctx, "孕期", "总开关：用户与角色孕期；角色另有独立设置", pregnancyEnabled.value, value => patch({ pregnancyEnabled: value })),
        ]),
        title(ctx, "devices", "设备名称"),
        card(ctx, [
            ctx.UI.Column({ padding: { horizontal: 14, vertical: 12 }, spacing: 8 }, [
                ctx.UI.TextField({
                    label: "自定义设备名称（可选）",
                    placeholder: "例如：我的手机",
                    value: customDeviceName.value,
                    onValueChange: customDeviceName.set,
                    singleLine: true,
                }),
                ctx.UI.Text({ text: "留空时使用宿主提供的设备名称，缺失时使用厂商和型号。", style: "bodySmall", color: "onSurfaceVariant" }),
                ...feedback("device"),
                ctx.UI.Button({ text: "保存设置", fillMaxWidth: true, onClick: saveDeviceName }),
            ]),
        ]),
        title(ctx, "person", "绑定角色卡"),
        card(ctx, [
            ctx.UI.Column({ padding: { horizontal: 14, vertical: 12 }, spacing: 8 }, [
                ctx.UI.Text({
                    text: boundCharacterCardIds.value.length === 0
                        ? "当前不限制角色卡。群聊不注入个人生日或生理状态。"
                        : `已选择 ${boundCharacterCardIds.value.length} 张角色卡，仅这些角色卡可注入。`,
                    style: "bodySmall",
                    color: boundCharacterCardIds.value.length === 0 ? "onSurfaceVariant" : "primary",
                }),
                ...(characterCardsLoading.value
                    ? [ctx.UI.Text({ text: "正在读取角色卡…", style: "bodySmall", color: "onSurfaceVariant" })]
                    : availableCharacterCards.value.length
                        ? availableCharacterCards.value.map(cardOption => ctx.UI.Row({ key: `card-${cardOption.id}`, fillMaxWidth: true, verticalAlignment: "center", horizontalArrangement: "spaceBetween" }, [
                            ctx.UI.Text({ text: cardOption.name || "未命名角色", style: "bodyMedium", weight: 1 }),
                            ctx.UI.Checkbox({
                                checked: boundCharacterCardIds.value.includes(cardOption.id),
                                onCheckedChange: () => toggleBoundCharacterCard(cardOption.id),
                            }),
                        ]))
                        : [ctx.UI.Text({ text: "未读取到角色卡。可稍后重新打开设置页重试。", style: "bodySmall", color: "onSurfaceVariant" })]),
                ctx.UI.Button({
                    text: "清除角色卡限制",
                    enabled: boundCharacterCardIds.value.length > 0,
                    fillMaxWidth: true,
                    onClick: () => updateBindings([]),
                }),
            ]),
        ]),
        ...roleNodes,
        title(ctx, "badge", "用户名称、地区与生日"),
        card(ctx, [
            ctx.UI.Column({ padding: { horizontal: 14, vertical: 12 }, spacing: 8 }, [
                ctx.UI.TextField({ label: "用户名称", placeholder: "例如：小明", value: userName.value, onValueChange: userName.set, singleLine: true }),
                ctx.UI.TextField({ label: "国家/地区代码", placeholder: "CN", value: countryCode.value, onValueChange: countryCode.set, singleLine: true }),
                ctx.UI.Text({ text: "CN 使用内置 chinese-days；其他两字母代码使用 Nager.Date 公共 API。", style: "bodySmall", color: "onSurfaceVariant" }),
                ctx.UI.TextField({ label: "用户生日", placeholder: "MM-DD 或 YYYY-MM-DD；留空不注入", value: userBirthday.value, onValueChange: userBirthday.set, singleLine: true }),
                ...feedback("identity"),
                ctx.UI.Button({ text: "保存名称、地区和生日", fillMaxWidth: true, onClick: async () => { await saveIdentityAndDates(); } }),
            ]),
        ]),
        title(ctx, "event", "公共自定义纪念日"),
        card(ctx, [
            ctx.UI.Column({ padding: { horizontal: 14, vertical: 12 }, spacing: 8 }, [
                ctx.UI.TextField({ label: "纪念日名称", placeholder: "例如：相识日", value: anniversaryName.value, onValueChange: anniversaryName.set, singleLine: true }),
                ctx.UI.TextField({ label: "纪念日日期", placeholder: "MM-DD 或 YYYY-MM-DD", value: anniversaryDate.value, onValueChange: anniversaryDate.set, singleLine: true }),
                ...feedback("anniversary"),
                ctx.UI.Button({ text: "添加纪念日", fillMaxWidth: true, onClick: addAnniversary }),
                ...(anniversaries.value.length
                    ? anniversaries.value.map((event, eventIndex) => ctx.UI.Column({ key: `event-${event.id}`, fillMaxWidth: true, spacing: 8 }, [
                        ctx.UI.Text({ text: event.name, style: "bodyMedium" }),
                        ctx.UI.TextField({
                            label: "已保存的纪念日日期（留空不注入）",
                            placeholder: "MM-DD 或 YYYY-MM-DD",
                            value: anniversaryDates.value[event.id] ?? event.date,
                            onValueChange: value => anniversaryDates.set({ ...anniversaryDates.value, [event.id]: value }),
                            singleLine: true,
                        }),
                        ...feedback(`anniversary-${event.id}`),
                        ctx.UI.Button({ text: "保存纪念日日期", fillMaxWidth: true, onClick: () => saveAnniversaryDate(event) }),
                        ctx.UI.Button({ text: "移入所选角色", enabled: !!selectedRole.value && !roleDirty.value && !running.value,
                            onClick: async () => {
                                if (roleDirty.value || roleEventName.value || roleEventDate.value || (anniversaryDates.value[event.id] ?? event.date) !== event.date) {
                                    notify("anniversary", "请先保存或放弃角色草稿和公共日期修改。");
                                    return;
                                }
                                try {
                                    const next = await moveEvent(selectedRole.value, eventIndex, event);
                                    sync(next);
                                    loadRole(selectedRole.value, next);
                                    anniversaryDates.set({});
                                    notify("anniversary", "已移入所选角色，不再作为公共纪念日注入。");
                                }
                                catch (e) {
                                    notify("anniversary", `移动失败: ${String(e)}`);
                                }
                            } }),
                        ctx.UI.Button({
                            text: "删除",
                            onClick: async () => { await patch({ anniversaries: anniversaries.value.filter(item => item.id !== event.id) }, "anniversary", "纪念日已删除，不再注入。"); },
                        }),
                    ]))
                    : [ctx.UI.Text({ text: "尚未添加自定义纪念日。", style: "bodySmall", color: "onSurfaceVariant" })]),
            ]),
        ]),
        title(ctx, "favorite", "用户经期与孕期"),
        card(ctx, [
            ctx.UI.Column({ padding: { horizontal: 14, vertical: 12 }, spacing: 8 }, [
                ctx.UI.Text({ text: "用户经期", style: "titleSmall", fontWeight: "bold" }),
                ctx.UI.TextField({ label: "任意一次已知经期起始日期（留空不注入）", placeholder: "YYYY-MM-DD", value: userCycleStartDate.value, onValueChange: userCycleStartDate.set, singleLine: true }),
                ctx.UI.TextField({ label: "周期时间（天，15–60）", value: userCycleLength.value, onValueChange: userCycleLength.set, singleLine: true }),
                ctx.UI.TextField({ label: "持续时间（天，1–14）", value: userPeriodDuration.value, onValueChange: userPeriodDuration.set, singleLine: true }),
                divider(ctx),
                ctx.UI.Text({ text: "经期启用后会注入最近一次经期，以及下次预计月经来潮和结束日期。", style: "bodySmall", color: "onSurfaceVariant" }),
                divider(ctx),
                ctx.UI.Text({ text: "用户孕期", style: "titleSmall", fontWeight: "bold" }),
                ctx.UI.TextField({ label: "怀孕时间", placeholder: "YYYY-MM-DD；留空不注入", value: pregnancyStartDate.value, onValueChange: pregnancyStartDate.set, singleLine: true }),
                ctx.UI.Text({ text: "孕期有效时，对应对象不会重复注入经期状态。", style: "bodySmall", color: "onSurfaceVariant" }),
                ...feedback("wellbeing"),
                ctx.UI.Button({ text: "保存经期和孕期", fillMaxWidth: true, onClick: async () => { await saveWellbeing(); } }),
            ]),
        ]),
        title(ctx, "locationOn", "地点来源"),
        card(ctx, [
            radio(ctx, "设备自动定位", "调用 Operit 定位接口", "auto", locationMode.value, value => patch({ locationMode: value })),
            divider(ctx),
            radio(ctx, "手动地址", "先把地址转换为坐标，天气与地点共用", "manual", locationMode.value, value => patch({ locationMode: value })),
        ]),
    ];
    if (locationMode.value === "manual") {
        children.push(card(ctx, [
            ctx.UI.Column({ padding: { horizontal: 14, vertical: 12 }, spacing: 8 }, [
                ctx.UI.TextField({
                    label: "手动地址",
                    placeholder: "例如：武汉市洪山区",
                    value: manualAddress.value,
                    onValueChange: manualAddress.set,
                    singleLine: true,
                }),
                ...feedback("address"),
                ctx.UI.Button({ text: "保存设置", fillMaxWidth: true, onClick: async () => { await saveManualAddress(); } }),
            ]),
        ]));
    }
    else {
        children.push(card(ctx, [
            toggle(ctx, "高精度定位", "可能更慢、耗电更多，并需要相应权限", precise.value, value => patch({ usePreciseLocation: value })),
        ]));
        children.push(title(ctx, "map", "反向地址解析"));
        children.push(card(ctx, [
            radio(ctx, "Auto", "按 Nominatim → BigDataCloud → Photon 顺序容错", "auto", reverse.value, value => patch({ reverseGeocodingProvider: value })),
            divider(ctx),
            radio(ctx, "Nominatim", "OpenStreetMap 反向地址服务(支持简体中文，无代理可能失败)", "nominatim", reverse.value, value => patch({ reverseGeocodingProvider: value })),
            divider(ctx),
            radio(ctx, "BigDataCloud", "免密钥反向地址服务（支持繁体中文）", "bigdatacloud", reverse.value, value => patch({ reverseGeocodingProvider: value })),
            divider(ctx),
            radio(ctx, "Photon", "基于 OpenStreetMap的反向地址服务(不支持中文)", "photon", reverse.value, value => patch({ reverseGeocodingProvider: value })),
        ]));
    }
    children.push(title(ctx, "cloud", "天气供应商"));
    children.push(card(ctx, [
        radio(ctx, "Auto", "按 Open-Meteo → MET Norway → wttr.in 顺序容错", "auto", weather.value, value => patch({ weatherProvider: value })),
        divider(ctx),
        radio(ctx, "Open-Meteo", "默认天气源", "open-meteo", weather.value, value => patch({ weatherProvider: value })),
        divider(ctx),
        radio(ctx, "MET Norway", "失败时自动回退 Open-Meteo", "met-norway", weather.value, value => patch({ weatherProvider: value })),
        divider(ctx),
        radio(ctx, "wttr.in", "失败或超时时自动回退 Open-Meteo", "wttr.in", weather.value, value => patch({ weatherProvider: value })),
    ]));
    children.push(title(ctx, "schedule", "刷新间隔"));
    children.push(card(ctx, [
        ctx.UI.Column({ padding: { horizontal: 14, vertical: 12 }, spacing: 8 }, [
            ctx.UI.TextField({
                label: "天气刷新间隔（分钟，5–180）",
                value: weatherRefreshInterval.value,
                onValueChange: weatherRefreshInterval.set,
                singleLine: true,
            }),
            ctx.UI.Text({ text: "默认 30 分钟；普通预览和聊天注入在有效期内复用天气缓存。", style: "bodySmall", color: "onSurfaceVariant" }),
            ctx.UI.TextField({
                label: "定位刷新间隔（分钟，5–60）",
                value: locationRefreshInterval.value,
                onValueChange: locationRefreshInterval.set,
                singleLine: true,
            }),
            ctx.UI.Text({ text: "默认 10 分钟；自动模式按当前坐标复用地址解析，移动后自动切换；手动测试会强制刷新。", style: "bodySmall", color: "onSurfaceVariant" }),
            ...feedback("refresh"),
            ctx.UI.Button({ text: "保存设置", fillMaxWidth: true, onClick: async () => { await saveRefreshIntervals(); } }),
        ]),
    ]));
    children.push(title(ctx, "visibility", "预览与测试"));
    children.push(...feedback("preview"));
    children.push(ctx.UI.Row({ fillMaxWidth: true, horizontalArrangement: "spaceBetween" }, [
        ctx.UI.Button({ text: running.value ? "处理中…" : "更新注入预览", enabled: !running.value, weight: 1, onClick: () => runPreview(false) }),
        ctx.UI.Spacer({ width: 10 }),
        ctx.UI.Button({ text: running.value ? "处理中…" : "手动测试", enabled: !running.value, weight: 1, onClick: () => runPreview(true) }),
    ]));
    children.push(ctx.UI.Card({ fillMaxWidth: true, containerColor: "surface", shape: { cornerRadius: 10 } }, [
        ctx.UI.Column({ padding: 14, spacing: 8 }, [
            ctx.UI.Text({ text: "注入内容预览", style: "titleSmall", fontWeight: "bold" }),
            ctx.UI.Text({ text: preview.value, style: "bodySmall", color: "onSurfaceVariant" }),
        ]),
    ]));
    children.push(ctx.UI.Card({ fillMaxWidth: true, containerColor: "secondaryContainer" }, [
        ctx.UI.Text({
            padding: 12,
            text: `${master.value ? "已启用" : "已关闭"}；${persist.value ? "随消息保存" : "仅临时发给模型"}；角色卡：${boundCharacterCardIds.value.length ? `限定 ${boundCharacterCardIds.value.length} 张` : "不限制"}；名称：${userName.value || "用户"}；角色档案：${Object.keys(roleSettings.value.characterProfiles).length} 个；日历：${injectCalendar.value ? countryCode.value || "CN" : "关闭"}；纪念日：${anniversariesEnabled.value ? `${anniversaries.value.length} 个自定义` : "关闭"}；经期：${cycleEnabled.value ? "开启" : "关闭"}；孕期：${pregnancyEnabled.value ? "开启" : "关闭"}；设备名：${customDeviceName.value.trim() || "系统名称"}；地点：${locationMode.value === "auto" ? "自动定位" : manualAddress.value || "未填写"}；天气：${weather.value}。`,
            style: "bodySmall",
            color: "onSecondaryContainer",
        }),
    ]));
    return ctx.UI.LazyColumn({
        fillMaxSize: true,
        padding: 16,
        spacing: 14,
        onLoad: async () => {
            if (!initialized.value) {
                initialized.set(true);
                let loaded;
                try {
                    loaded = await read();
                }
                catch {
                    initialized.set(false);
                    notify("general", "设置读取失败，请重新打开设置页。");
                    return;
                }
                sync(loaded);
                roleSettings.set(loaded);
                characterCardsLoading.set(true);
                try {
                    availableCharacterCards.set(await withContext("main", {}, () => listCharacterCards()));
                }
                catch {
                    notify("general", "无法读取角色卡列表，请检查角色卡插件是否已启用。");
                }
                finally {
                    characterCardsLoading.set(false);
                }
            }
        },
    }, children);
}

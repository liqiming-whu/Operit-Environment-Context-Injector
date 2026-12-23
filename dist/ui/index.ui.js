"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = Screen;
const host_1 = require("../host");
const snapshot_1 = require("../snapshot");
const shared_1 = require("../shared");
const wellbeing_1 = require("../wellbeing");
// Bound the bridge as well as the underlying config open. A late read resolves
// only its abandoned race, never the state of a more recent retry.
const read = async () => {
    const settings = await (0, host_1.within)(withContext("main", {}, () => loadSettings()), Date.now() + 5000);
    if (!(0, shared_1.isSettingsSnapshot)(settings))
        throw new Error("设置读取结果无效");
    return settings;
};
const write = (changes, expected) => withContext("main", { changes, expected }, () => saveSettings(changes, expected));
const bindCard = (cardId, checked) => withContext("main", { cardId, checked }, () => setEnvironmentBinding(cardId, checked));
const writeProfile = (id, profile, expected) => withContext("main", { id, profile, expected }, () => saveCharacterProfile(id, profile, expected));
const importProfile = (id, name) => withContext("main", { id, name }, () => importLegacyCharacter(id, name));
const moveEvent = (id, index, expected) => withContext("main", { id, index, expected }, () => movePublicAnniversary(id, index, expected));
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
    // Synchronous per-screen guards close the gap before a Compose rerender.
    const previewBusy = ctx.useRef("previewBusy", false);
    const roleBusy = ctx.useRef("roleBusy", false);
    const replacingRole = ctx.useRef("replacingRole", false);
    const changingRole = state(ctx, "changingRole", false);
    const binding = ctx.useRef("bindingRequests", { issued: 0, applied: 0, pending: 0 });
    const changingBindings = state(ctx, "changingBindings", false);
    const roleVersion = ctx.useRef("roleVersion", { session: 0, edits: 0 });
    const { session, edits } = roleVersion.current;
    const currentRole = () => session === roleVersion.current.session && edits === roleVersion.current.edits;
    const canAct = !running.value && !changingRole.value && !changingBindings.value;
    const loadState = state(ctx, "settingsLoadState", "idle");
    const loadStarted = ctx.useRef("settingsLoadStarted", false);
    // Keep this render's readiness, not a live flag: delayed clicks on the default
    // form must remain inert even after a subsequent successful retry.
    const ready = loadState.value === "ready";
    const textFields = {
        injectionTimeoutSeconds: { field: timeout, group: "timeout" },
        weatherRefreshIntervalMinutes: { field: weatherRefreshInterval, group: "refresh" },
        locationRefreshIntervalMinutes: { field: locationRefreshInterval, group: "refresh" },
        customDeviceName: { field: customDeviceName, group: "device" },
        userName: { field: userName, group: "identity" },
        countryCode: { field: countryCode, group: "identity" },
        userBirthday: { field: userBirthday, group: "identity" },
        userCycleStartDate: { field: userCycleStartDate, group: "wellbeing" },
        userCycleLength: { field: userCycleLength, group: "wellbeing" },
        userPeriodDuration: { field: userPeriodDuration, group: "wellbeing" },
        userPregnancyStartDate: { field: pregnancyStartDate, group: "wellbeing" },
        manualAddress: { field: manualAddress, group: "address" },
    };
    const textKeys = Object.keys(textFields);
    // Keep the last acknowledged value separate from the user's current draft.
    // A response may advance the baseline but must not replace newer keystrokes.
    const base = ctx.useRef("textBaseline", {});
    const revisions = ctx.useRef("textRevisions", {});
    const rendered = { ...revisions.current };
    const editText = (key) => (value) => {
        revisions.current = { ...revisions.current, [key]: (revisions.current[key] ?? 0) + 1 };
        textFields[key].field.set(value);
    };
    const sync = (next) => {
        for (const key of textKeys) {
            if (next[key] === undefined)
                continue;
            base.current = { ...base.current, [key]: next[key] };
            if (rendered[key] === revisions.current[key]) {
                textFields[key].field.set(String(next[key]));
            }
        }
        if (next.masterEnabled !== undefined)
            master.set(next.masterEnabled);
        if (next.persistInjectedContent !== undefined)
            persist.set(next.persistInjectedContent);
        if (next.injectTime !== undefined)
            injectTime.set(next.injectTime);
        if (next.injectDate !== undefined)
            injectDate.set(next.injectDate);
        if (next.injectWeather !== undefined)
            injectWeather.set(next.injectWeather);
        if (next.injectLocation !== undefined)
            injectLocation.set(next.injectLocation);
        if (next.injectBattery !== undefined)
            injectBattery.set(next.injectBattery);
        if (next.injectDevice !== undefined)
            injectDevice.set(next.injectDevice);
        if (next.injectCalendar !== undefined)
            injectCalendar.set(next.injectCalendar);
        if (next.anniversariesEnabled !== undefined)
            anniversariesEnabled.set(next.anniversariesEnabled);
        if (next.cycleEnabled !== undefined)
            cycleEnabled.set(next.cycleEnabled);
        if (next.pregnancyEnabled !== undefined)
            pregnancyEnabled.set(next.pregnancyEnabled);
        if (next.anniversaries !== undefined)
            anniversaries.set(next.anniversaries);
        if (next.boundCharacterCardIds !== undefined)
            boundCharacterCardIds.set(next.boundCharacterCardIds);
        if (next.locationMode !== undefined)
            locationMode.set(next.locationMode);
        if (next.usePreciseLocation !== undefined)
            precise.set(next.usePreciseLocation);
        if (next.reverseGeocodingProvider !== undefined)
            reverse.set(next.reverseGeocodingProvider);
        if (next.weatherProvider !== undefined)
            weather.set(next.weatherProvider);
    };
    const patch = async (value, target = "general", success = "", expected = {}) => {
        if (!ready)
            return false;
        try {
            if (Object.keys(value).length) {
                const next = await write(value, expected);
                if (!(0, shared_1.isSettingsSnapshot)(next))
                    throw new Error("保存结果无效，请重新打开设置页核对。");
                const submitted = {};
                for (const key of Object.keys(value)) {
                    Object.assign(submitted, { [key]: next[key] });
                }
                sync(submitted);
            }
            notify(target, success);
            return true;
        }
        catch (error) {
            notify(target, `保存失败: ${error instanceof Error ? error.message : String(error)}`);
            return false;
        }
    };
    const saveText = async (target, success = "设置已保存。") => {
        if (!ready)
            return false;
        const changes = {};
        const expected = {};
        const limits = {
            injectionTimeoutSeconds: ["注入超时（秒）", 3, 60],
            weatherRefreshIntervalMinutes: ["天气刷新间隔（分钟）", 5, 180],
            locationRefreshIntervalMinutes: ["定位刷新间隔（分钟）", 5, 60],
            userCycleLength: ["用户周期", 15, 60], userPeriodDuration: ["用户经期持续", 1, 14],
        };
        for (const key of textKeys) {
            const { field, group } = textFields[key];
            if (target !== group && target !== "preview")
                continue;
            if (rendered[key] !== revisions.current[key])
                return false;
            if (base.current[key] === undefined) {
                notify(target, "未取得原设置，请重新打开设置页。");
                return false;
            }
            if (field.value === String(base.current[key]))
                continue;
            const raw = field.value.trim();
            if (key === "manualAddress" && locationMode.value !== "manual")
                continue;
            let value = raw;
            const range = limits[key];
            if (range) {
                const [label, min, max] = range;
                value = Number(raw);
                if (!Number.isInteger(value) || value < min || value > max) {
                    notify(group, `${label}必须是 ${min} 至 ${max} 之间的整数。`);
                    return false;
                }
            }
            else if (key === "manualAddress" && !raw) {
                notify(group, "手动地址不能为空。");
                return false;
            }
            else if (key === "countryCode") {
                if (!/^[A-Za-z]{2}$/.test(raw)) {
                    notify(group, "国家/地区代码必须是两个英文字母，例如 CN、US、JP。");
                    return false;
                }
                value = raw.toUpperCase();
            }
            else if (key === "userBirthday" && !validOptionalDate(raw)) {
                notify(group, "请填写有效生日（MM-DD 或 YYYY-MM-DD），或留空。");
                return false;
            }
            else if ((key === "userCycleStartDate" || key === "userPregnancyStartDate") && !validOptionalFullDate(raw)) {
                notify(group, "经期起始日期和怀孕时间请填写有效日期（YYYY-MM-DD），或留空。");
                return false;
            }
            if (value !== base.current[key]) {
                Object.assign(changes, { [key]: value });
                Object.assign(expected, { [key]: base.current[key] });
            }
        }
        return patch(changes, target, success, expected);
    };
    const updateBindings = async (id, checked) => {
        if (!ready || previewBusy.current || roleBusy.current || !currentRole())
            return;
        const leaving = !!selectedRole.value && !checked && (id === null || id === selectedRole.value);
        if (leaving && (roleDirty.value || roleEventName.value || roleEventDate.value)) {
            notify("general", "当前角色有未保存修改，请先保存或放弃，再取消勾选。");
            return;
        }
        const requests = binding.current;
        const ticket = ++requests.issued;
        requests.pending++;
        changingBindings.set(true);
        try {
            const next = await bindCard(id, checked);
            if (!(0, shared_1.isSettingsSnapshot)(next))
                throw new Error("绑定结果无效，请重新读取。");
            if (ticket <= requests.applied)
                return;
            requests.applied = ticket;
            boundCharacterCardIds.set(next.boundCharacterCardIds);
            if (currentRole() && selectedRole.value && !next.boundCharacterCardIds.includes(selectedRole.value)
                && !roleDirty.value && !roleEventName.value && !roleEventDate.value) {
                loadRole("", next);
            }
            notify("general", "");
        }
        catch (e) {
            notify("general", `绑定失败: ${String(e)}`);
        }
        finally {
            if (--requests.pending === 0)
                changingBindings.set(false);
        }
    };
    const validOptionalDate = (value) => !value.trim() || (0, wellbeing_1.validCalendarDate)(value);
    const validOptionalFullDate = (value) => !value.trim() || (0, wellbeing_1.validCalendarDate)(value, true);
    // Legacy IDs can repeat. A row index belongs to one ordering of this page's list.
    // Lock before the first await; after a removal even delayed callbacks from the
    // old render must not write to the row now occupying the same index.
    const eventList = ctx.useRef("eventList", { order: 0, busy: false });
    const order = eventList.current.order;
    const changingEvents = state(ctx, "changingEvents", false);
    const eventAction = (run, enabled = true) => ({
        enabled: enabled && !changingEvents.value,
        onClick: async () => {
            if (!enabled || changingEvents.value || eventList.current.busy || order !== eventList.current.order)
                return;
            eventList.current.busy = true;
            changingEvents.set(true);
            try {
                await run();
            }
            finally {
                eventList.current.busy = false;
                changingEvents.set(false);
            }
        },
    });
    const eventDrafts = ctx.useRef("eventDrafts", {});
    const newEventRevision = ctx.useRef("newEventRevision", 0);
    const eventRevision = newEventRevision.current;
    const setEventDate = (index, value) => {
        if (order !== eventList.current.order)
            return;
        eventDrafts.current = { ...eventDrafts.current, [index]: value };
        anniversaryDates.set(eventDrafts.current);
    };
    const removeEventDraft = (index) => {
        eventList.current.order++;
        const remaining = {};
        for (const [key, value] of Object.entries(eventDrafts.current)) {
            const i = Number(key);
            if (i !== index)
                remaining[i > index ? i - 1 : i] = value;
        }
        eventDrafts.current = remaining;
        anniversaryDates.set(remaining);
    };
    const addAnniversary = async () => {
        if (eventRevision !== newEventRevision.current)
            return;
        if (anniversaries.value.length >= 100) {
            notify("anniversary", "公共纪念日已达 100 条上限。");
            return;
        }
        const name = anniversaryName.value.trim();
        const date = anniversaryDate.value.trim();
        if (!name.replace(/[<>]/g, "").trim() || !(0, wellbeing_1.validCalendarDate)(date)) {
            notify("anniversary", "请填写纪念日名称和有效日期（MM-DD 或 YYYY-MM-DD）。");
            return;
        }
        const next = [...anniversaries.value, { id: (0, shared_1.createAnniversaryId)(anniversaries.value), name, date, type: "anniversary" }];
        if (!await patch({ anniversaries: next }, "anniversary", "纪念日已添加。", { anniversaries: anniversaries.value }))
            return;
        if (eventRevision === newEventRevision.current) {
            newEventRevision.current++;
            anniversaryName.set("");
            anniversaryDate.set("");
        }
    };
    const changeEventDate = async (index, remove = false) => {
        const date = remove ? "" : (eventDrafts.current[index] ?? anniversaries.value[index].date).trim();
        const target = `anniversary-${index}`;
        if (!validOptionalDate(date)) {
            notify(target, "请填写有效日期（MM-DD 或 YYYY-MM-DD），或留空。");
            return;
        }
        const next = date ? anniversaries.value.map((item, i) => i === index ? { ...item, date } : item)
            : anniversaries.value.filter((_, i) => i !== index);
        const success = date ? "纪念日已保存。" : remove ? "纪念日已删除，不再注入。" : "纪念日日期已清空，不再注入。";
        if (await patch({ anniversaries: next }, date ? target : "anniversary", success, { anniversaries: anniversaries.value }) && !date) {
            removeEventDraft(index);
        }
    };
    const runPreview = async (manualTest) => {
        if (!ready || previewBusy.current || roleBusy.current || binding.current.pending || !currentRole())
            return;
        if (roleDirty.value || roleEventName.value || roleEventDate.value) {
            notify("roles", "请先保存或放弃角色修改，再预览。");
            return;
        }
        previewBusy.current = true;
        running.set(true);
        try {
            if (!await saveText("preview", ""))
                return;
            notify("preview", manualTest ? "正在手动测试环境采集…" : "正在生成预览…");
            const started = Date.now();
            const { content } = await previewInMain(manualTest, selectedRole.value ? { type: "character_card", id: selectedRole.value, name: roleName(selectedRole.value) } : null);
            if (typeof content !== "string")
                throw new Error("未收到有效预览结果");
            if (!content.trim()) {
                preview.set("没有生成注入内容。请检查总开关、角色绑定、角色开关和注入项目。");
                notify("preview", manualTest ? "未生成内容，本次测试无结果。" : "当前没有可预览的内容。");
                return;
            }
            preview.set(content);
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
            previewBusy.current = false;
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
    // Several callbacks can arrive before Compose renders the first edit.
    // Merge against the live draft, never the value captured by those callbacks.
    const liveRole = ctx.useRef("liveRoleDraft", { draft: roleDraft.value, name: "", date: "", order: 0 });
    const roleOrder = liveRole.current.order;
    const loadPage = async () => {
        // onLoad and rapid retry taps may share a render. Only failure unlocks a retry.
        if (loadStarted.current)
            return;
        loadStarted.current = true;
        loadState.set("loading");
        try {
            const loaded = await read();
            sync(loaded);
            roleSettings.set(loaded);
        }
        catch {
            loadStarted.current = false;
            loadState.set("failed");
            return;
        }
        characterCardsLoading.set(true);
        loadState.set("ready");
        try {
            availableCharacterCards.set(await withContext("main", {}, () => listCharacterCards()));
        }
        catch {
            notify("general", "无法读取角色卡列表，请检查角色卡插件是否已启用。");
        }
        finally {
            characterCardsLoading.set(false);
        }
    };
    const page = (children) => ctx.UI.LazyColumn({
        fillMaxSize: true, padding: 16, spacing: 14,
        onLoad: async () => { if (loadState.value === "idle")
            await loadPage(); },
    }, [
        ctx.UI.Row({ verticalAlignment: "center" }, [
            ctx.UI.Icon({ name: "public", tint: "primary", size: 25 }),
            ctx.UI.Spacer({ width: 8 }),
            ctx.UI.Text({ text: "环境信息注入", style: "headlineSmall", fontWeight: "bold" }),
        ]),
        ...children,
    ]);
    const previewActions = ctx.UI.Row({ fillMaxWidth: true, horizontalArrangement: "spaceBetween" }, [
        ctx.UI.Button({ text: running.value ? "处理中…" : "更新注入预览", enabled: ready && canAct, weight: 1, onClick: () => runPreview(false) }),
        ctx.UI.Spacer({ width: 10 }),
        ctx.UI.Button({ text: running.value ? "处理中…" : "手动测试", enabled: ready && canAct, weight: 1, onClick: () => runPreview(true) }),
    ]);
    // Don't mount any settings editors (including profile writes and bindings)
    // until the saved values have populated the form.
    if (!ready) {
        const failed = loadState.value === "failed";
        return page([
            ctx.UI.Text({ text: failed ? "设置读取失败或超时，未修改原配置。请重试。" : "正在读取设置…" }),
            ...(failed ? [ctx.UI.Button({ text: "重试读取设置", onClick: loadPage })] : []),
            previewActions,
        ]);
    }
    const markRoleEdit = () => {
        if (session !== roleVersion.current.session || binding.current.pending || replacingRole.current)
            return false;
        roleVersion.current = { session, edits: roleVersion.current.edits + 1 };
        return true;
    };
    const editRole = (patch) => {
        if (!markRoleEdit())
            return;
        const draft = { ...liveRole.current.draft, ...patch };
        liveRole.current = { ...liveRole.current, draft };
        roleDraft.set(draft);
        roleDirty.set(true);
        confirmClear.set(false);
    };
    const editRoleEvent = (index, change) => {
        if (roleOrder !== liveRole.current.order || session !== roleVersion.current.session)
            return;
        const events = liveRole.current.draft.anniversaries;
        if (!events[index])
            return;
        if (change) {
            editRole({ anniversaries: events.map((item, i) => i === index ? { ...item, ...change } : item) });
        }
        else {
            if (binding.current.pending || replacingRole.current)
                return;
            liveRole.current = { ...liveRole.current, order: roleOrder + 1 };
            editRole({ anniversaries: events.filter((_, i) => i !== index) });
        }
    };
    const editNewEvent = (key, value) => {
        if (!markRoleEdit())
            return;
        liveRole.current = { ...liveRole.current, [key]: value };
        (key === "name" ? roleEventName : roleEventDate).set(value);
    };
    const roleName = (id) => availableCharacterCards.value.find(c => c.id === id)?.name
        || roleSettings.value.characterProfiles[id]?.displayName || "未命名角色";
    const loadRole = (id, settings) => {
        roleVersion.current = { session: roleVersion.current.session + 1, edits: 0 };
        selectedRole.set(id);
        roleSettings.set(settings);
        const draft = (0, shared_1.normalizeCharacterProfile)(Object.prototype.hasOwnProperty.call(settings.characterProfiles, id) ? settings.characterProfiles[id] : undefined);
        liveRole.current = { draft, name: "", date: "", order: 0 };
        roleDraft.set(draft);
        roleDirty.set(false);
        confirmClear.set(false);
        roleEventName.set("");
        roleEventDate.set("");
        preview.set("角色已切换，请重新生成预览。");
    };
    const profileBefore = Object.prototype.hasOwnProperty.call(roleSettings.value.characterProfiles, selectedRole.value)
        ? roleSettings.value.characterProfiles[selectedRole.value] : null;
    const roleAction = async (id, action, success, failure, target = "roles", mode = "read", onSuccess) => {
        if (session !== roleVersion.current.session || (mode !== "save" && !currentRole()) ||
            previewBusy.current || roleBusy.current || binding.current.pending)
            return;
        const submittedEdits = roleVersion.current.edits;
        roleBusy.current = true;
        replacingRole.current = mode === "replace";
        changingRole.set(true);
        try {
            const next = await action();
            if (!(0, shared_1.isSettingsSnapshot)(next))
                throw new Error("角色设置无效，请重新读取。");
            if (session !== roleVersion.current.session || submittedEdits !== roleVersion.current.edits) {
                // A keystroke arrived while reading. Never replace the draft with a late result.
                if (mode === "save")
                    roleSettings.set(next);
                notify("roles", "当前角色有新的未保存修改，已保留草稿。");
                return;
            }
            onSuccess?.(next);
            loadRole(id, next);
            notify(target, success);
        }
        catch (error) {
            notify(target, `${failure}: ${String(error)}`);
        }
        finally {
            roleBusy.current = false;
            replacingRole.current = false;
            changingRole.set(false);
        }
    };
    const moveToRole = async (index) => {
        const event = anniversaries.value[index];
        if (roleDirty.value || roleEventName.value || roleEventDate.value || (eventDrafts.current[index] ?? event.date) !== event.date) {
            notify("anniversary", "请先保存或放弃角色草稿和公共日期修改。");
            return;
        }
        // A role read may be newer than the public list still shown on this page.
        await roleAction(selectedRole.value, () => moveEvent(selectedRole.value, index, anniversaries.value), "已移入所选角色，不再作为公共纪念日注入。", "移动失败", "anniversary", "replace", next => {
            anniversaries.set(next.anniversaries);
            removeEventDraft(index);
        });
    };
    const chooseRole = async (id) => {
        if (roleDirty.value || roleEventName.value || roleEventDate.value) {
            notify("roles", `有未保存的角色资料，请先保存或放弃修改，再${id ? "切换角色" : "退出编辑"}。`);
            return;
        }
        await roleAction(id, read, "", "角色读取失败，请重试");
    };
    const saveRole = async () => {
        if (!selectedRole.value || session !== roleVersion.current.session)
            return;
        const p = liveRole.current.draft;
        if (!validOptionalDate(p.birthday) || ![p.cycleStartDate, p.pregnancyStartDate].every(validOptionalFullDate)
            || !Number.isInteger(p.cycleLength) || p.cycleLength < 15 || p.cycleLength > 60
            || !Number.isInteger(p.periodDuration) || p.periodDuration < 1 || p.periodDuration > 14
            || p.anniversaries.some(e => !e.name.replace(/[<>]/g, "").trim() || !validOptionalDate(e.date))) {
            notify("roles", "请检查角色日期格式、周期（15–60）和持续天数（1–14）。");
            return;
        }
        if (liveRole.current.name || liveRole.current.date) {
            notify("roles", "请先添加或清空待添加的角色纪念日。");
            return;
        }
        await roleAction(selectedRole.value, () => writeProfile(selectedRole.value, { ...p, displayName: roleName(selectedRole.value) }, profileBefore), "本角色档案已保存。", "保存失败", "roles", "save");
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
            ctx.UI.Text({ text: "全局环境项目不分角色。未建档角色不使用旧角色资料；角色改名仍按 ID 保留档案。这里只显示上方勾选的角色。下方预览使用所选角色已保存的档案，退出编辑后恢复无角色预览。", padding: 14, style: "bodySmall" }),
            ...(roleIds.length ? roleIds.map(id => ctx.UI.Row({ key: `role-card-${id}`, fillMaxWidth: true,
                padding: { horizontal: 14, vertical: 8 }, verticalAlignment: "center", horizontalArrangement: "spaceBetween" }, [
                ctx.UI.Column({ weight: 1, spacing: 3 }, [
                    ctx.UI.Text({ text: roleDisplayName(id), style: "bodyMedium", maxLines: 1,
                        color: selectedRole.value === id ? "primary" : "onSurface" }),
                    ...(availableCharacterCards.value.some(c => c.id === id) ? [] : [ctx.UI.Text({ text: "角色卡不存在或未读取到，已有档案仍保留", style: "bodySmall", maxLines: 2 })]),
                ]),
                ctx.UI.Spacer({ width: 12 }),
                ctx.UI.Button({ text: selectedRole.value === id ? "已选中" : "编辑并预览", enabled: canAct,
                    onClick: () => chooseRole(id) }),
            ])) : [ctx.UI.Text({ text: "尚未勾选角色，请在上方“绑定角色卡”中选择要配置的角色。未勾选档案仅隐藏，不会删除；绑定为空仍保持原有“不限制注入”的规则。", padding: 14, style: "bodySmall" })]),
            ctx.UI.Button({ text: "退出编辑", enabled: !!selectedRole.value && canAct, onClick: () => chooseRole("") }),
            ...(roleSettings.value.pendingLegacyCharacter ? [ctx.UI.Text({ text: "发现待分配的旧角色资料。升级后不再向所有角色注入；请选择目标后导入。公共纪念日保持原样。", padding: 14 }),
                ctx.UI.Button({ text: "将旧角色资料导入所选角色", enabled: !!selectedRole.value && !roleDirty.value && !roleEventName.value && !roleEventDate.value && canAct,
                    onClick: () => roleAction(selectedRole.value, () => importProfile(selectedRole.value, roleName(selectedRole.value)), "旧资料已导入；其他角色不受影响。", "导入失败", "roles", "replace") })] : []),
            ...(selectedRole.value && !changingBindings.value && !replacingRole.current ? [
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
                ...roleDraft.value.anniversaries.map((event, index) => ctx.UI.Column({ key: `role-event-${session}-${roleOrder}-${index}`, padding: 8, spacing: 8 }, [
                    ctx.UI.TextField({ label: "角色纪念日名称", value: event.name, onValueChange: name => editRoleEvent(index, { name }) }),
                    ctx.UI.TextField({ label: "角色纪念日日期", value: event.date, onValueChange: date => editRoleEvent(index, { date }) }),
                    ctx.UI.Button({ text: "移除本角色纪念日", onClick: () => editRoleEvent(index, null) }),
                ])),
                ctx.UI.TextField({ label: "新增角色纪念日名称", value: roleEventName.value, onValueChange: value => editNewEvent("name", value) }),
                ctx.UI.TextField({ label: "新增角色纪念日日期", value: roleEventDate.value, onValueChange: value => editNewEvent("date", value) }),
                ctx.UI.Button({ text: "添加到角色草稿", onClick: () => {
                        if (session !== roleVersion.current.session || binding.current.pending || replacingRole.current)
                            return;
                        const { name, date, draft: { anniversaries: events } } = liveRole.current;
                        if (!name.replace(/[<>]/g, "").trim() || !date.trim() || !validOptionalDate(date)) {
                            notify("roles", "请填写角色纪念日名称和日期。");
                            return;
                        }
                        if (events.length >= 100) {
                            notify("roles", "本角色纪念日已达 100 条上限。");
                            return;
                        }
                        editRole({ anniversaries: [...events, { id: (0, shared_1.createAnniversaryId)(events), name, date, type: "anniversary" }] });
                        liveRole.current = { ...liveRole.current, name: "", date: "" };
                        roleEventName.set("");
                        roleEventDate.set("");
                    } }),
                ctx.UI.Button({ text: "保存本角色档案", enabled: canAct, onClick: saveRole }),
                ctx.UI.Button({ text: "放弃角色修改", enabled: canAct, onClick: () => roleAction(selectedRole.value, read, "已放弃未保存修改。", "角色读取失败，请重试") }),
                ctx.UI.Button({ text: confirmClear.value ? "确认清空本角色档案" : "清空本角色档案", enabled: canAct,
                    onClick: async () => {
                        if (!confirmClear.value) {
                            confirmClear.set(true);
                            return;
                        }
                        await roleAction(selectedRole.value, () => writeProfile(selectedRole.value, null, profileBefore), "本角色档案已清空，恢复默认；公共设置不变。", "清空失败", "roles", "replace");
                    } }),
            ] : []),
        ])];
    const children = [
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
                    onValueChange: editText("injectionTimeoutSeconds"),
                    singleLine: true,
                }),
                ctx.UI.Text({ text: "预览和后台采集允许 3–60 秒，默认 10 秒。发送时插件最多等待 3 秒，宿主可设置更短的超时。", style: "bodySmall", color: "onSurfaceVariant" }),
                ...feedback("timeout"),
                ctx.UI.Button({ text: "保存设置", fillMaxWidth: true, onClick: async () => { await saveText("timeout"); } }),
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
                    onValueChange: editText("customDeviceName"),
                    singleLine: true,
                }),
                ctx.UI.Text({ text: "留空时使用宿主提供的设备名称，缺失时使用厂商和型号。", style: "bodySmall", color: "onSurfaceVariant" }),
                ...feedback("device"),
                ctx.UI.Button({ text: "保存设置", fillMaxWidth: true, onClick: async () => { await saveText("device"); } }),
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
                                enabled: !running.value && !changingRole.value,
                                onCheckedChange: checked => updateBindings(cardOption.id, checked),
                            }),
                        ]))
                        : [ctx.UI.Text({ text: "未读取到角色卡。可稍后重新打开设置页重试。", style: "bodySmall", color: "onSurfaceVariant" })]),
                ctx.UI.Button({
                    text: "清除角色卡限制",
                    enabled: boundCharacterCardIds.value.length > 0 && canAct,
                    fillMaxWidth: true,
                    onClick: () => updateBindings(null, false),
                }),
            ]),
        ]),
        ...roleNodes,
        title(ctx, "badge", "用户名称、地区与生日"),
        card(ctx, [
            ctx.UI.Column({ padding: { horizontal: 14, vertical: 12 }, spacing: 8 }, [
                ctx.UI.TextField({ label: "用户名称", placeholder: "例如：小明", value: userName.value, onValueChange: editText("userName"), singleLine: true }),
                ctx.UI.TextField({ label: "国家/地区代码", placeholder: "CN", value: countryCode.value, onValueChange: editText("countryCode"), singleLine: true }),
                ctx.UI.Text({ text: "CN 使用内置 chinese-days。其他地区通过 Nager.Date 异步获取，未就绪时本轮略过日历。", style: "bodySmall", color: "onSurfaceVariant" }),
                ctx.UI.TextField({ label: "用户生日", placeholder: "MM-DD 或 YYYY-MM-DD；留空不注入", value: userBirthday.value, onValueChange: editText("userBirthday"), singleLine: true }),
                ...feedback("identity"),
                ctx.UI.Button({ text: "保存名称、地区和生日", fillMaxWidth: true, onClick: async () => { await saveText("identity"); } }),
            ]),
        ]),
        title(ctx, "event", "公共自定义纪念日"),
        card(ctx, [
            ctx.UI.Column({ padding: { horizontal: 14, vertical: 12 }, spacing: 8 }, [
                ctx.UI.TextField({ label: "纪念日名称", placeholder: "例如：相识日", value: anniversaryName.value, onValueChange: value => { newEventRevision.current++; anniversaryName.set(value); }, singleLine: true }),
                ctx.UI.TextField({ label: "纪念日日期", placeholder: "MM-DD 或 YYYY-MM-DD", value: anniversaryDate.value, onValueChange: value => { newEventRevision.current++; anniversaryDate.set(value); }, singleLine: true }),
                ...feedback("anniversary"),
                ctx.UI.Button({ text: "添加纪念日", fillMaxWidth: true, ...eventAction(addAnniversary) }),
                ...(anniversaries.value.length
                    ? anniversaries.value.map((event, eventIndex) => ctx.UI.Column({ key: `event-${order}-${eventIndex}-${event.id}`, fillMaxWidth: true, spacing: 8 }, [
                        ctx.UI.Text({ text: event.name, style: "bodyMedium" }),
                        ctx.UI.TextField({
                            label: "已保存的纪念日日期（留空不注入）",
                            placeholder: "MM-DD 或 YYYY-MM-DD",
                            value: anniversaryDates.value[eventIndex] ?? event.date,
                            onValueChange: value => setEventDate(eventIndex, value),
                            singleLine: true,
                        }),
                        ...feedback(`anniversary-${eventIndex}`),
                        ctx.UI.Button({ text: "保存纪念日日期", fillMaxWidth: true, ...eventAction(() => changeEventDate(eventIndex)) }),
                        ctx.UI.Button({ text: "移入所选角色", ...eventAction(() => moveToRole(eventIndex), !!selectedRole.value && !roleDirty.value && canAct) }),
                        ctx.UI.Button({ text: "删除", ...eventAction(() => changeEventDate(eventIndex, true)) }),
                    ]))
                    : [ctx.UI.Text({ text: "尚未添加自定义纪念日。", style: "bodySmall", color: "onSurfaceVariant" })]),
            ]),
        ]),
        title(ctx, "favorite", "用户经期与孕期"),
        card(ctx, [
            ctx.UI.Column({ padding: { horizontal: 14, vertical: 12 }, spacing: 8 }, [
                ctx.UI.Text({ text: "用户经期", style: "titleSmall", fontWeight: "bold" }),
                ctx.UI.TextField({ label: "任意一次已知经期起始日期（留空不注入）", placeholder: "YYYY-MM-DD", value: userCycleStartDate.value, onValueChange: editText("userCycleStartDate"), singleLine: true }),
                ctx.UI.TextField({ label: "周期时间（天，15–60）", value: userCycleLength.value, onValueChange: editText("userCycleLength"), singleLine: true }),
                ctx.UI.TextField({ label: "持续时间（天，1–14）", value: userPeriodDuration.value, onValueChange: editText("userPeriodDuration"), singleLine: true }),
                divider(ctx),
                ctx.UI.Text({ text: "经期启用后会注入最近一次经期，以及下次预计月经来潮和结束日期。", style: "bodySmall", color: "onSurfaceVariant" }),
                divider(ctx),
                ctx.UI.Text({ text: "用户孕期", style: "titleSmall", fontWeight: "bold" }),
                ctx.UI.TextField({ label: "怀孕时间", placeholder: "YYYY-MM-DD；留空不注入", value: pregnancyStartDate.value, onValueChange: editText("userPregnancyStartDate"), singleLine: true }),
                ctx.UI.Text({ text: "孕期有效时，对应对象不会重复注入经期状态。", style: "bodySmall", color: "onSurfaceVariant" }),
                ...feedback("wellbeing"),
                ctx.UI.Button({ text: "保存经期和孕期", fillMaxWidth: true, onClick: async () => { await saveText("wellbeing"); } }),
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
                    onValueChange: editText("manualAddress"),
                    singleLine: true,
                }),
                ...feedback("address"),
                ctx.UI.Button({ text: "保存设置", fillMaxWidth: true, onClick: async () => { await saveText("address"); } }),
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
                onValueChange: editText("weatherRefreshIntervalMinutes"),
                singleLine: true,
            }),
            ctx.UI.Text({ text: "默认 30 分钟。发消息不等待天气和定位；未就绪或已过期的项目本轮略过，采集成功后供后续消息使用。", style: "bodySmall", color: "onSurfaceVariant" }),
            ctx.UI.TextField({
                label: "定位刷新间隔（分钟，5–60）",
                value: locationRefreshInterval.value,
                onValueChange: editText("locationRefreshIntervalMinutes"),
                singleLine: true,
            }),
            ctx.UI.Text({ text: "默认 10 分钟。自动模式异步核对坐标，移动后新地点可能下一条才显示。预览会等待采集，手动测试会强制刷新。", style: "bodySmall", color: "onSurfaceVariant" }),
            ...feedback("refresh"),
            ctx.UI.Button({ text: "保存设置", fillMaxWidth: true, onClick: async () => { await saveText("refresh"); } }),
        ]),
    ]));
    children.push(title(ctx, "visibility", "预览与测试"));
    children.push(...feedback("preview"));
    children.push(previewActions);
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
    return page(children);
}

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.previewRole = previewRole;
exports.registerToolPkg = registerToolPkg;
exports.onMessagePersisted = onMessagePersisted;
exports.onPromptInput = onPromptInput;
exports.onPromptFinalize = onPromptFinalize;
exports.onInputMenuToggle = onInputMenuToggle;
const snapshot_1 = require("./snapshot");
const index_ui_js_1 = __importDefault(require("./ui/index.ui.js"));
const shared_1 = require("./shared");
const host_1 = require("./host");
const SETTINGS_ROUTE = "toolpkg:com.operit.environment_context_injector:ui:environment_context_injector_sidebar";
const SETTINGS_TITLE = {
    zh: "环境信息注入",
    en: "Environment Context Injection",
};
// Operit2's default pre-hook limit is 4 s. Include settings, role resolution,
// device sampling and indexing in one shorter budget with room for the bridge.
const SEND_BUDGET_MS = 3000;
// Compose runs separately. Only JSON results, never configuration proxies, cross the bridge.
async function previewRole(force, role) {
    const revision = (0, shared_1.currentSettingsRevision)();
    const settings = await (0, shared_1.loadSettings)();
    if (revision !== (0, shared_1.currentSettingsRevision)())
        throw new Error("设置已变化，请重新预览");
    const content = await (0, shared_1.buildEnvironmentPreview)(settings, force, role ?? undefined);
    if (revision !== (0, shared_1.currentSettingsRevision)())
        throw new Error("设置已变化，请重新预览");
    return { content };
}
RuntimeContext.register({ loadSettings: shared_1.loadSettings, saveSettings: shared_1.saveSettings, setEnvironmentBinding: shared_1.setEnvironmentBinding, saveCharacterProfile: shared_1.saveCharacterProfile, importLegacyCharacter: shared_1.importLegacyCharacter,
    movePublicAnniversary: shared_1.movePublicAnniversary, listCharacterCards: host_1.listCharacterCards, previewRole });
function registerToolPkg() {
    ToolPkg.registerToolboxUiModule({
        id: "environment_context_injector_settings",
        runtime: "compose_dsl",
        screen: index_ui_js_1.default,
        params: {},
        title: SETTINGS_TITLE,
    });
    ToolPkg.registerUiRoute({
        id: "environment_context_injector_settings_route",
        route: SETTINGS_ROUTE,
        runtime: "compose_dsl",
        screen: index_ui_js_1.default,
        params: {},
        title: SETTINGS_TITLE,
    });
    ToolPkg.registerNavigationEntry({
        id: "environment_context_injector_sidebar",
        route: SETTINGS_ROUTE,
        surface: "main_sidebar_plugins",
        icon: "public",
        title: SETTINGS_TITLE,
    });
    ToolPkg.registerPromptInputHook({
        id: "environment_context_injector_prompt_input",
        function: onPromptInput,
    });
    ToolPkg.registerChatMessageHook({ id: "environment_context_snapshot_receipt", function: onMessagePersisted });
    ToolPkg.registerPromptFinalizeHook({
        id: "environment_context_injector_prompt_finalize",
        function: onPromptFinalize,
    });
    ToolPkg.registerInputMenuTogglePlugin({
        id: "environment_context_injector_menu_toggle",
        function: onInputMenuToggle,
    });
    return true;
}
async function onMessagePersisted(input) {
    const p = input.eventPayload;
    if (input.eventName !== "message_persisted" || p?.sender !== "user" || !p.chatId ||
        typeof p.timestamp !== "number" || !Number.isSafeInteger(p.timestamp) || p.timestamp <= 0 ||
        typeof p.content !== "string" || !p.content.includes(`<attachment id="${snapshot_1.SNAPSHOT_PREFIX}`))
        return;
    const trace = new snapshot_1.SnapshotTrace();
    try {
        const confirmed = await (0, host_1.within)((0, snapshot_1.acknowledgeSnapshot)(p.chatId, p.content, p.timestamp, trace), Date.now() + 2000);
        console.verbose?.(3, confirmed ? "environment: snapshot confirmed" : `environment: receipt ignored stage=${trace.stage}`);
    }
    catch (error) {
        console.warn(`environment: snapshot receipt unavailable; ${trace.failure(error)}`);
    }
}
async function inject(input, persist) {
    const p = input.eventPayload;
    if ((p.stage ?? input.eventName) !== (persist ? "before_process" : "before_send_to_model"))
        return null;
    const text = String(p.processedInput ?? p.rawInput ?? "");
    if (!text.trim() || (0, shared_1.containsEnvironmentAttachment)(text))
        return null;
    const start = Date.now();
    const revision = (0, shared_1.currentSettingsRevision)();
    try {
        const settings = await (0, host_1.within)((0, shared_1.loadSettings)(), start + 2000);
        if (revision !== (0, shared_1.currentSettingsRevision)() || !settings.masterEnabled || settings.persistInjectedContent !== persist)
            return null;
        const deadline = start + Math.min(SEND_BUDGET_MS, settings.injectionTimeoutSeconds * 1000);
        const ctx = p.metadata?.executionContext;
        if (p.chatId && ctx?.chatId && p.chatId !== ctx.chatId)
            return null;
        const chatId = (ctx?.chatId || p.chatId || "").trim();
        // Never infer identity from the foreground chat, a name or the last selection.
        const role = chatId
            ? await (0, host_1.within)((0, host_1.readChatRole)(chatId, ctx?.participantId), Math.min(deadline, Date.now() + 2000))
            : { type: "unknown", id: "", name: "" };
        if (!chatId && (settings.boundCharacterCardIds.length || Object.keys(settings.characterProfiles).length))
            return null;
        if (revision !== (0, shared_1.currentSettingsRevision)() || Date.now() >= deadline)
            return null;
        const result = await (0, host_1.within)((0, shared_1.appendEnvironmentToMessage)(text, role, settings, persist ? chatId : undefined, deadline), deadline);
        return revision === (0, shared_1.currentSettingsRevision)() && Date.now() < deadline ? result : null;
    }
    catch {
        // Do not expose dependency errors, coordinates or personal settings in logs.
        console.warn("environment: skipping injection (context unavailable or timeout)");
        return null;
    }
}
function onPromptInput(input) { return inject(input, true); }
function onPromptFinalize(input) { return inject(input, false); }
async function onInputMenuToggle(input) {
    const action = String(input.eventPayload.action ?? "").toLowerCase();
    if (action === "toggle")
        await (0, shared_1.toggleInjection)();
    if (action !== "create")
        return [];
    try {
        return [{
                id: "environment_context_injection", icon: "public", title: "环境信息注入",
                description: "注入现实环境、日历、纪念日和角色生理状态",
                isChecked: (await (0, shared_1.loadSettings)()).masterEnabled,
            }];
    }
    catch {
        console.warn("environment: menu unavailable (settings unreadable)");
        return [];
    }
}

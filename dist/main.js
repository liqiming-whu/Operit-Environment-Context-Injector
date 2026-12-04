"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerToolPkg = registerToolPkg;
exports.onMessagePersisted = onMessagePersisted;
exports.onPromptInput = onPromptInput;
exports.onPromptFinalize = onPromptFinalize;
exports.onInputMenuToggle = onInputMenuToggle;
const related_memory_1 = require("./related-memory");
const snapshot_1 = require("./snapshot");
const index_ui_js_1 = __importDefault(require("./ui/index.ui.js"));
const shared_1 = require("./shared");
const EnhancedAIService = Java.com.ai.assistance.operit.api.chat.EnhancedAIService;
const InputProcessingStateBase = "com.ai.assistance.operit.data.model.InputProcessingState$";
function pushProcessingState(chatId) {
    try {
        const context = (0, shared_1.getAppContext)();
        if (!context)
            return;
        const resolvedChatId = String(chatId ?? getChatId() ?? "").trim();
        const service = resolvedChatId
            ? EnhancedAIService.getChatInstance(context, resolvedChatId)
            : EnhancedAIService.getInstance(context);
        const state = Java.newInstance(InputProcessingStateBase + "Processing", "正在注入环境信息");
        service.setInputProcessingState(state);
    }
    catch (error) {
        console.log("environment_context pushProcessingState error", String(error));
    }
}
function activePromptOf(input) {
    return input.eventPayload.metadata?.activePrompt;
}
async function appendSafely(processedInput, settings, chatId, activePrompt, queryInput = "") {
    try {
        let resolvedPrompt = activePrompt;
        if (!resolvedPrompt) {
            try {
                const cardId = typeof getCallerCardId === "function" ? String(getCallerCardId() || "").trim() : "";
                if (cardId)
                    resolvedPrompt = { type: "character_card", id: cardId, name: "" };
            }
            catch { }
        }
        if (!settings.masterEnabled || !(0, shared_1.matchesBoundCharacterCard)(settings, resolvedPrompt))
            return null;
        pushProcessingState(chatId);
        const deadline = Date.now() + settings.injectionTimeoutSeconds * 1000;
        const persist = settings.persistInjectedContent;
        const env = (0, shared_1.appendEnvironmentToMessage)(processedInput, resolvedPrompt, settings, persist ? chatId : undefined);
        if (!settings.relatedMemoryEnabled || !chatId || !activePrompt || processedInput.includes(`<attachment id="${related_memory_1.MEMORY_PREFIX}`) ||
            !(0, shared_1.resolveCharacterSettings)(settings, resolvedPrompt).masterEnabled)
            return await env;
        // One failed collector cannot discard the other attachment. Memory shares the send budget.
        const [envMessage, memory] = await Promise.all([env.catch(() => null),
            (0, related_memory_1.memoryAttachment)(queryInput, chatId, activePrompt, persist, deadline)]);
        return memory ? `${(envMessage ?? processedInput).trimEnd()} ${memory}` : envMessage;
    }
    catch (error) {
        console.log("environment_context append error", String(error));
        return null;
    }
}
function registerToolPkg() {
    ToolPkg.registerToolboxUiModule({
        id: "environment_context_injector_settings",
        runtime: "compose_dsl",
        screen: index_ui_js_1.default,
        params: {},
        title: {
            zh: "环境信息注入",
            en: "Environment Context Injection",
        },
    });
    ToolPkg.registerPromptInputHook({
        id: "environment_context_injector_prompt_input",
        function: onPromptInput,
    });
    if (typeof ToolPkg.registerChatMessageHook === "function") {
        ToolPkg.registerChatMessageHook({ id: "environment_context_snapshot_receipt", function: onMessagePersisted });
    }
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
function onMessagePersisted(input) {
    const p = input.eventPayload;
    if (input.eventName !== "message_persisted" || p?.sender !== "user" || !p.chatId ||
        typeof p.content !== "string" || !Number.isSafeInteger(p.timestamp) || p.timestamp <= 0)
        return;
    if (p.content.includes(`<attachment id="${snapshot_1.SNAPSHOT_PREFIX}`)) {
        try {
            (0, snapshot_1.acknowledgeSnapshot)((0, shared_1.getPrefs)(), p.chatId, p.content, p.timestamp);
        }
        catch { }
    }
    if (p.content.includes(`<attachment id="${related_memory_1.MEMORY_PREFIX}`)) {
        try {
            (0, related_memory_1.acknowledgeMemory)(p.chatId, p.content);
        }
        catch { }
    }
}
async function onPromptInput(input) {
    const stage = String(input.eventPayload.stage ?? input.eventName ?? "");
    if (stage !== "before_process")
        return null;
    const settings = (0, shared_1.loadSettings)();
    if (!settings.persistInjectedContent)
        return null;
    const processedInput = String(input.eventPayload.processedInput ?? input.eventPayload.rawInput ?? "");
    if (!processedInput.trim())
        return null;
    const chatId = String(input.eventPayload.chatId ?? getChatId() ?? "").trim();
    return appendSafely(processedInput, settings, chatId || undefined, activePromptOf(input), String(input.eventPayload.rawInput ?? ""));
}
async function onPromptFinalize(input) {
    const stage = String(input.eventPayload.stage ?? input.eventName ?? "");
    if (stage !== "before_send_to_model")
        return null;
    const settings = (0, shared_1.loadSettings)();
    if (settings.persistInjectedContent)
        return null;
    const processedInput = String(input.eventPayload.processedInput ?? input.eventPayload.rawInput ?? "");
    if (!processedInput.trim())
        return null;
    const chatId = String(input.eventPayload.chatId ?? getChatId() ?? "").trim();
    return appendSafely(processedInput, settings, chatId || undefined, activePromptOf(input), String(input.eventPayload.rawInput ?? ""));
}
function onInputMenuToggle(input) {
    const action = String(input.eventPayload.action ?? "").toLowerCase();
    if (action === "toggle") {
        (0, shared_1.setInjectionEnabled)(!(0, shared_1.getInjectionEnabled)());
        return [];
    }
    if (action !== "create")
        return [];
    return [{
            id: "environment_context_injection",
            title: "环境信息注入",
            description: "注入现实环境、日历、纪念日和角色生理状态",
            isChecked: (0, shared_1.getInjectionEnabled)(),
        }];
}

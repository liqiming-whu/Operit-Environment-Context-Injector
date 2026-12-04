import { acknowledgeMemory, MEMORY_PREFIX, memoryAttachment } from "./related-memory";
import { acknowledgeSnapshot, SNAPSHOT_PREFIX } from "./snapshot";
import toolboxUI from "./ui/index.ui.js";
import {
  appendEnvironmentToMessage,
  getAppContext,
  getPrefs,
  type EnvironmentInjectionSettings,
  getInjectionEnabled,
  loadSettings,
  matchesBoundCharacterCard,
  resolveCharacterSettings,
  setInjectionEnabled,
} from "./shared";

const EnhancedAIService = Java.com.ai.assistance.operit.api.chat.EnhancedAIService;
const InputProcessingStateBase = "com.ai.assistance.operit.data.model.InputProcessingState$";
declare function getCallerCardId(): string | undefined;

function pushProcessingState(chatId?: string): void {
  try {
    const context = getAppContext();
    if (!context) return;
    const resolvedChatId = String(chatId ?? getChatId() ?? "").trim();
    const service = resolvedChatId
      ? EnhancedAIService.getChatInstance(context, resolvedChatId)
      : EnhancedAIService.getInstance(context);
    const state = Java.newInstance(
      InputProcessingStateBase + "Processing",
      "正在注入环境信息"
    );
    service.setInputProcessingState(state);
  } catch (error) {
    console.log("environment_context pushProcessingState error", String(error));
  }
}

function activePromptOf(
  input: ToolPkg.PromptInputHookEvent | ToolPkg.PromptFinalizeHookEvent
): ToolPkg.ActivePromptSnapshot | undefined {
  return input.eventPayload.metadata?.activePrompt;
}

async function appendSafely(
  processedInput: string,
  settings: EnvironmentInjectionSettings,
  chatId?: string,
  activePrompt?: ToolPkg.ActivePromptSnapshot,
  queryInput: string = ""
): Promise<string | null> {
  try {
    let resolvedPrompt = activePrompt;
    if (!resolvedPrompt) {
      try {
        const cardId = typeof getCallerCardId === "function" ? String(getCallerCardId() || "").trim() : "";
        if (cardId) resolvedPrompt = { type: "character_card", id: cardId, name: "" };
      } catch {}
    }
    if (!settings.masterEnabled || !matchesBoundCharacterCard(settings, resolvedPrompt)) return null;
    pushProcessingState(chatId);
    const deadline = Date.now() + settings.injectionTimeoutSeconds * 1000;
    const persist = settings.persistInjectedContent;
    const env = appendEnvironmentToMessage(processedInput, resolvedPrompt, settings, persist ? chatId : undefined);
    if (!settings.relatedMemoryEnabled || !chatId || !activePrompt || processedInput.includes(`<attachment id="${MEMORY_PREFIX}`) ||
        !resolveCharacterSettings(settings, resolvedPrompt).masterEnabled) return await env;
    // One failed collector cannot discard the other attachment. Memory shares the send budget.
    const [envMessage, memory] = await Promise.all([env.catch(() => null),
      memoryAttachment(queryInput, chatId, activePrompt, persist, deadline)]);
    return memory ? `${(envMessage ?? processedInput).trimEnd()} ${memory}` : envMessage;
  } catch (error) {
    console.log("environment_context append error", String(error));
    return null;
  }
}

export function registerToolPkg(): boolean {
  ToolPkg.registerToolboxUiModule({
    id: "environment_context_injector_settings",
    runtime: "compose_dsl",
    screen: toolboxUI,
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

export function onMessagePersisted(input: ToolPkg.ChatMessageHookEvent): void {
  const p = input.eventPayload;
  if (input.eventName !== "message_persisted" || p?.sender !== "user" || !p.chatId ||
      typeof p.content !== "string" || !Number.isSafeInteger(p.timestamp) || p.timestamp <= 0) return;
  if (p.content.includes(`<attachment id="${SNAPSHOT_PREFIX}`)) {
    try { acknowledgeSnapshot(getPrefs(), p.chatId, p.content, p.timestamp); } catch {}
  }
  if (p.content.includes(`<attachment id="${MEMORY_PREFIX}`)) {
    try { acknowledgeMemory(p.chatId, p.content); } catch {}
  }
}
export async function onPromptInput(
  input: ToolPkg.PromptInputHookEvent
): Promise<string | null> {
  const stage = String(input.eventPayload.stage ?? input.eventName ?? "");
  if (stage !== "before_process") return null;
  const settings = loadSettings();
  if (!settings.persistInjectedContent) return null;

  const processedInput = String(
    input.eventPayload.processedInput ?? input.eventPayload.rawInput ?? ""
  );
  if (!processedInput.trim()) return null;

  const chatId = String(input.eventPayload.chatId ?? getChatId() ?? "").trim();
  return appendSafely(processedInput, settings, chatId || undefined, activePromptOf(input), String(input.eventPayload.rawInput ?? ""));
}

export async function onPromptFinalize(
  input: ToolPkg.PromptFinalizeHookEvent
): Promise<string | null> {
  const stage = String(input.eventPayload.stage ?? input.eventName ?? "");
  if (stage !== "before_send_to_model") return null;
  const settings = loadSettings();
  if (settings.persistInjectedContent) return null;

  const processedInput = String(
    input.eventPayload.processedInput ?? input.eventPayload.rawInput ?? ""
  );
  if (!processedInput.trim()) return null;

  const chatId = String(input.eventPayload.chatId ?? getChatId() ?? "").trim();
  return appendSafely(processedInput, settings, chatId || undefined, activePromptOf(input), String(input.eventPayload.rawInput ?? ""));
}

export function onInputMenuToggle(
  input: ToolPkg.InputMenuToggleHookEvent
): ToolPkg.InputMenuToggleDefinitionResult[] {
  const action = String(input.eventPayload.action ?? "").toLowerCase();
  if (action === "toggle") {
    setInjectionEnabled(!getInjectionEnabled());
    return [];
  }
  if (action !== "create") return [];

  return [{
    id: "environment_context_injection",
    title: "环境信息注入",
    description: "注入现实环境、日历、纪念日和角色生理状态",
    isChecked: getInjectionEnabled(),
  }];
}

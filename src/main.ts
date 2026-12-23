import { acknowledgeSnapshot, SNAPSHOT_PREFIX, SnapshotTrace } from "./snapshot";
import toolboxUI from "./ui/index.ui.js";
import { appendEnvironmentToMessage, containsEnvironmentAttachment, currentSettingsRevision, loadSettings, saveSettings, setEnvironmentBinding,
  toggleInjection, saveCharacterProfile, importLegacyCharacter, movePublicAnniversary, buildEnvironmentPreview,
  type ActivePrompt } from "./shared";
import { readChatRole, listCharacterCards, within } from "./host";

const SETTINGS_ROUTE = "toolpkg:com.operit.environment_context_injector:ui:environment_context_injector_sidebar";
const SETTINGS_TITLE = {
  zh: "环境信息注入",
  en: "Environment Context Injection",
};
// Operit2's default pre-hook limit is 4 s. Include settings, role resolution,
// device sampling and indexing in one shorter budget with room for the bridge.
const SEND_BUDGET_MS = 3000;

// Compose runs separately. Only JSON results, never configuration proxies, cross the bridge.
export async function previewRole(force: boolean, role: ActivePrompt | null) {
  const revision = currentSettingsRevision();
  const settings = await loadSettings();
  if (revision !== currentSettingsRevision()) throw new Error("设置已变化，请重新预览");
  const content = await buildEnvironmentPreview(settings, force, role ?? undefined);
  if (revision !== currentSettingsRevision()) throw new Error("设置已变化，请重新预览");
  return { content };
}
RuntimeContext.register({ loadSettings, saveSettings, setEnvironmentBinding, saveCharacterProfile, importLegacyCharacter,
  movePublicAnniversary, listCharacterCards, previewRole });

export function registerToolPkg(): boolean {
  ToolPkg.registerToolboxUiModule({
    id: "environment_context_injector_settings",
    runtime: "compose_dsl",
    screen: toolboxUI,
    params: {},
    title: SETTINGS_TITLE,
  });

  ToolPkg.registerUiRoute({
    id: "environment_context_injector_settings_route",
    route: SETTINGS_ROUTE,
    runtime: "compose_dsl",
    screen: toolboxUI,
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

export async function onMessagePersisted(input: ToolPkg.ChatMessageHookEvent): Promise<void> {
  const p = input.eventPayload;
  if (input.eventName !== "message_persisted" || p?.sender !== "user" || !p.chatId ||
      typeof p.timestamp !== "number" || !Number.isSafeInteger(p.timestamp) || p.timestamp <= 0 ||
      typeof p.content !== "string" || !p.content.includes(`<attachment id="${SNAPSHOT_PREFIX}`)) return;
  const trace = new SnapshotTrace();
  try {
    const confirmed = await within(acknowledgeSnapshot(p.chatId, p.content, p.timestamp, trace), Date.now() + 2000);
    console.verbose?.(3, confirmed ? "environment: snapshot confirmed" : `environment: receipt ignored stage=${trace.stage}`);
  } catch (error) {
    console.warn(`environment: snapshot receipt unavailable; ${trace.failure(error)}`);
  }
}

async function inject(input: ToolPkg.PromptInputHookEvent | ToolPkg.PromptFinalizeHookEvent, persist: boolean) {
  const p = input.eventPayload;
  if ((p.stage ?? input.eventName) !== (persist ? "before_process" : "before_send_to_model")) return null;
  const text = String(p.processedInput ?? p.rawInput ?? "");
  if (!text.trim() || containsEnvironmentAttachment(text)) return null;
  const start = Date.now();
  const revision = currentSettingsRevision();
  try {
    const settings = await within(loadSettings(), start + 2000);
    if (revision !== currentSettingsRevision() || !settings.masterEnabled || settings.persistInjectedContent !== persist) return null;
    const deadline = start + Math.min(SEND_BUDGET_MS, settings.injectionTimeoutSeconds * 1000);
    const ctx = p.metadata?.executionContext;
    if (p.chatId && ctx?.chatId && p.chatId !== ctx.chatId) return null;
    const chatId = (ctx?.chatId || p.chatId || "").trim();
    // Never infer identity from the foreground chat, a name or the last selection.
    const role: ActivePrompt | undefined = chatId
      ? await within(readChatRole(chatId, ctx?.participantId), Math.min(deadline, Date.now() + 2000))
      : { type: "unknown", id: "", name: "" };
    if (!chatId && (settings.boundCharacterCardIds.length || Object.keys(settings.characterProfiles).length)) return null;
    if (revision !== currentSettingsRevision() || Date.now() >= deadline) return null;
    const result = await within(appendEnvironmentToMessage(text, role, settings, persist ? chatId : undefined, deadline), deadline);
    return revision === currentSettingsRevision() && Date.now() < deadline ? result : null;
  } catch {
    // Do not expose dependency errors, coordinates or personal settings in logs.
    console.warn("environment: skipping injection (context unavailable or timeout)");
    return null;
  }
}

export function onPromptInput(input: ToolPkg.PromptInputHookEvent) { return inject(input, true); }
export function onPromptFinalize(input: ToolPkg.PromptFinalizeHookEvent) { return inject(input, false); }

export async function onInputMenuToggle(input: ToolPkg.InputMenuToggleHookEvent): Promise<ToolPkg.InputMenuToggleDefinitionResult[]> {
  const action = String(input.eventPayload.action ?? "").toLowerCase();
  if (action === "toggle") await toggleInjection();
  if (action !== "create") return [];
  try {
    return [{
      id: "environment_context_injection", icon: "public", title: "环境信息注入",
      description: "注入现实环境、日历、纪念日和角色生理状态",
      isChecked: (await loadSettings()).masterEnabled,
    }];
  } catch {
    console.warn("environment: menu unavailable (settings unreadable)");
    return [];
  }
}

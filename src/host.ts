import type { ActivePrompt, CharacterCardOption } from "./shared";

const CARDS = "com.operit.character_cards";
type Presentation = { kind: "card" | "group" | "model"; participants: CharacterCardOption[] };

/** Only these two read operations are needed from character_cards >= 0.2.12. */
export async function readChatRole(chatId: string, participantId?: string | null): Promise<ActivePrompt | undefined> {
  const view = await ToolPkg.callDependency<{ chatId: string }, Presentation>(CARDS, "chat.presentation", { chatId });
  if (view.kind === "model") return undefined;
  if (view.kind === "group") return { type: "character_group", id: "", name: "" };
  const card = view.participants?.[0];
  if (view.kind !== "card" || view.participants.length !== 1 || !validCard(card) ||
      (participantId && participantId !== card.id)) throw new Error("角色绑定不一致");
  return { type: "character_card", id: card.id, name: card.name };
}

function validCard(card: CharacterCardOption): boolean {
  return !!card && typeof card.id === "string" && !!card.id && card.id === card.id.trim() && typeof card.name === "string";
}

export async function listCharacterCards(): Promise<CharacterCardOption[]> {
  const cards = await within(ToolPkg.callDependency<{}, CharacterCardOption[]>(CARDS, "character.list", {}), Date.now() + 5000);
  return cards.filter(validCard).map(({ id, name }) => ({ id, name: name.trim().slice(0, 120) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Bounds JS waiting even if a host provider ignores its own timeout. */
export async function within<T>(task: Promise<T>, deadline: number): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([task, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("注入总超时")), Math.max(0, deadline - Date.now()));
    })]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}

/** Serialize read-modify-flush in the main runtime. A failed write must not poison later actions. */
export function serialQueue() {
  let tail: Promise<void> = Promise.resolve();
  return <T>(job: () => Promise<T>): Promise<T> => {
    const result = tail.then(job);
    tail = result.then(() => {}, () => {});
    return result;
  };
}

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readChatRole = readChatRole;
exports.listCharacterCards = listCharacterCards;
exports.within = within;
exports.serialQueue = serialQueue;
const CARDS = "com.operit.character_cards";
/** Only these two read operations are needed from character_cards >= 0.2.12. */
async function readChatRole(chatId, participantId) {
    const view = await ToolPkg.callDependency(CARDS, "chat.presentation", { chatId });
    if (view.kind === "model")
        return undefined;
    if (view.kind === "group")
        return { type: "character_group", id: "", name: "" };
    const card = view.participants?.[0];
    if (view.kind !== "card" || view.participants.length !== 1 || !validCard(card) ||
        (participantId && participantId !== card.id))
        throw new Error("角色绑定不一致");
    return { type: "character_card", id: card.id, name: card.name };
}
function validCard(card) {
    return !!card && typeof card.id === "string" && !!card.id && card.id === card.id.trim() && typeof card.name === "string";
}
async function listCharacterCards() {
    const cards = await within(ToolPkg.callDependency(CARDS, "character.list", {}), Date.now() + 5000);
    return cards.filter(validCard).map(({ id, name }) => ({ id, name: name.trim().slice(0, 120) }))
        .sort((a, b) => a.name.localeCompare(b.name));
}
/** Bounds JS waiting even if a host provider ignores its own timeout. */
async function within(task, deadline) {
    let timer;
    try {
        return await Promise.race([task, new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error("注入总超时")), Math.max(0, deadline - Date.now()));
            })]);
    }
    finally {
        if (timer !== undefined)
            clearTimeout(timer);
    }
}
/** Serialize read-modify-flush in the main runtime. A failed write must not poison later actions. */
function serialQueue() {
    let tail = Promise.resolve();
    return (job) => {
        const result = tail.then(job);
        tail = result.then(() => { }, () => { });
        return result;
    };
}

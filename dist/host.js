"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readChatRole = readChatRole;
exports.listCharacterCards = listCharacterCards;
exports.within = within;
exports.serialQueue = serialQueue;
exports.storageQueue = storageQueue;
const CARDS = "com.operit.character_cards";
/** Only these two read operations are needed from character_cards >= 0.2.12. */
async function readChatRole(chatId, participantId) {
    const view = await ToolPkg.callDependency(CARDS, "chat.presentation", { chatId });
    if (!Array.isArray(view.participants))
        throw new Error("角色列表不可用");
    // chat.presentation reads the live binding. The actual executor may already
    // have been selected for a different binding before that read completed.
    if (view.kind === "model") {
        if (view.participants.length || (participantId != null && participantId !== "model:chat"))
            throw new Error("模型参与者不一致");
        return undefined;
    }
    if (view.kind === "group") {
        if (participantId != null && !view.participants.some(card => validCard(card) && card.id === participantId))
            throw new Error("群聊参与者不一致");
        return { type: "character_group", id: "", name: "" };
    }
    const card = view.participants[0];
    if (view.kind !== "card" || view.participants.length !== 1 || !validCard(card) ||
        (participantId != null && participantId !== card.id))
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
async function within(task, deadline, message = "注入总超时") {
    let timer;
    try {
        return await Promise.race([task, new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error(message)), Math.max(0, deadline - Date.now()));
            })]);
    }
    finally {
        if (timer !== undefined)
            clearTimeout(timer);
    }
}
/** Legacy dispatch path used only by the diagnostic probe. */
function serialQueue() {
    let tail = Promise.resolve();
    return (job) => {
        const result = tail.then(job);
        tail = result.then(() => { }, () => { });
        return result;
    };
}
/**
 * One writer per PluginConfig file. A timeout cannot cancel a host flush.
 * Keep its lock until settlement, but fail fast while stalled. A timed-out
 * waiter never runs later. Bound reads inside the turn so they can be retried.
 */
function storageQueue() {
    let tail;
    let stalled = false;
    return async (job) => {
        if (stalled)
            throw new Error("存储仍在写入，请稍后重新读取");
        const deadline = Date.now() + 2000;
        const previous = tail;
        let running = false, expired = false;
        let release;
        const turn = new Promise(resolve => { release = resolve; });
        tail = turn;
        const run = async () => {
            if (previous)
                await previous;
            try {
                if (expired || Date.now() >= deadline)
                    throw new Error("存储排队超时，请重试");
                running = true;
                return await job(deadline);
            }
            finally {
                running = false;
                stalled = false;
                if (tail === turn)
                    tail = undefined;
                release();
            }
        };
        try {
            return await within(run(), deadline, "存储操作超时，结果未确认，请稍后重新读取");
        }
        finally {
            expired = true;
            if (running)
                stalled = true;
        }
    };
}

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SnapshotTrace = exports.SNAPSHOT_NOTE = exports.SNAPSHOT_TIME_RULE = exports.SNAPSHOT_PREFIX = void 0;
exports.invalidateSnapshot = invalidateSnapshot;
exports.discardSnapshot = discardSnapshot;
exports.prepareSnapshot = prepareSnapshot;
exports.acknowledgeSnapshot = acknowledgeSnapshot;
const host_1 = require("./host");
// Only small comparison records cross QuickJS invocations. Never cache chat text,
// the generated environment body, or an unconfirmed value as the baseline.
exports.SNAPSHOT_PREFIX = 'environment_context_bundle_snapshot1_';
const WINDOW_MINUTES = 15;
const WINDOW_MS = WINDOW_MINUTES * 60000;
exports.SNAPSHOT_TIME_RULE = `启用时间项后，每 ${WINDOW_MINUTES} 分钟取一次时间快照（按固定时段，有消息时才取）；其他环境变化可提前更新。`;
exports.SNAPSHOT_NOTE = '【环境快照】以下为本轮可用信息，取代此前的环境快照。' + exports.SNAPSHOT_TIME_RULE;
const BATTERY_STEP = 5;
const MAX_PENDING = 8;
// Per invocation, including while an outer Hook timer is waiting. Never log an
// exception's message, stack, arbitrary name, config value, chat ID or digest.
class SnapshotTrace {
    constructor() {
        this.stage = "start";
        this.side = "prepare";
        this.entered = false;
    }
    beginTransaction(side) {
        this.side = side;
        this.entered = false;
        this.completed = undefined;
        this.stage = "tx.call";
        console.verbose?.(3, `environment: snapshot tx ${side} call`);
    }
    enterTransaction() {
        this.entered = true;
        this.stage = "queue.wait";
        console.verbose?.(3, `environment: snapshot tx ${this.side} enter`);
    }
    completeTransaction(decision) {
        this.completed = decision;
    }
    // A status alone is insufficient: match it to this invocation's completed
    // action. Keep the original reason on normal ignored receipts.
    verifyReturn(value) {
        if (!this.entered)
            this.stage = "tx.not-entered";
        else if (this.completed === undefined)
            this.stage = "tx.incomplete";
        else if (value !== this.completed)
            this.stage = "tx.mismatch";
        else {
            console.verbose?.(3, `environment: snapshot tx ${this.side} return ok`);
            return;
        }
        console.verbose?.(3, `environment: snapshot tx ${this.side} return invalid`);
        throw new Error("snapshot transaction result unavailable");
    }
    failure(error) {
        const kind = error instanceof TypeError ? "TypeError" : error instanceof ReferenceError ? "ReferenceError" :
            error instanceof RangeError ? "RangeError" : error instanceof SyntaxError ? "SyntaxError" :
                error instanceof Error ? "Error" : "other";
        return `stage=${this.stage} kind=${kind}`;
    }
}
exports.SnapshotTrace = SnapshotTrace;
function hash(text, part, trace) {
    trace.stage = part + ".md5";
    const word = CryptoJS.MD5(text); // comparison, not authentication
    trace.stage = part + ".string";
    const digest = word.toString().toLowerCase();
    trace.stage = part + ".format";
    if (!/^[a-f0-9]{32}$/.test(digest))
        throw new Error("invalid comparison digest");
    return digest;
}
// A fallback attachment may be persisted even if indexing it failed. Never
// deduplicate against the preceding baseline. The marker is per chat; identity
// protects a newer failure while a previous transaction is awaiting flush.
const uncertain = new Map();
function invalidateSnapshot(chat, id) {
    uncertain.delete(chat);
    uncertain.set(chat, { id });
    if (uncertain.size > 128)
        uncertain.delete(uncertain.keys().next().value);
}
// beta.3 diagnostic: exercise the former dispatch path once with no data or
// I/O. Never wait on the probe to send a message or commit a receipt.
const probeQueue = (0, host_1.serialQueue)();
let probed = false;
async function probeDispatch() {
    let entered = false;
    try {
        const value = await probeQueue(async () => { entered = true; return "ok"; });
        if (!entered)
            console.warn("environment: snapshot dispatch probe not-entered");
        else if (value !== "ok")
            console.warn("environment: snapshot dispatch probe lost-result");
        else
            console.verbose?.(3, "environment: snapshot dispatch probe ok");
    }
    catch {
        console.warn("environment: snapshot dispatch probe rejected");
    }
}
// Entries for all conversations share one file and must be committed serially.
const serializeIndex = (0, host_1.storageQueue)();
// Keep a bounded list, not dynamic property names derived from chat IDs. Commit a
// receipt and consume its pending token in a single top-level config assignment.
const transactEnvironmentSnapshot = async (chat, token, trace, action) => {
    trace.enterTransaction();
    return serializeIndex(async (deadline) => {
        try {
            trace.stage = "config.open";
            const config = await (0, host_1.within)(PluginConfig.use("snapshots", { entries: [] }), deadline);
            if (Date.now() >= deadline)
                throw new Error("snapshot read timed out");
            trace.stage = "config.read";
            const raw = config.entries;
            const all = Array.isArray(raw) ? raw : [];
            const old = all.find(e => e?.chat === chat);
            const entry = { chat,
                pending: Array.isArray(old?.pending) ? old.pending.slice(-MAX_PENDING).filter(validCandidate) : [] };
            if (validConfirmed(old?.confirmed))
                entry.confirmed = old.confirmed;
            const barrier = uncertain.get(chat);
            const hadIndex = !!entry.confirmed || entry.pending.length > 0;
            if (barrier) {
                // A delayed transaction for the fallback itself can still be confirmed.
                // All pre-failure tokens must stop being eligible as baselines.
                delete entry.confirmed;
                entry.pending = entry.pending.filter(c => c.id === barrier.id);
            }
            trace.stage = "compare";
            let result = action(entry);
            if (barrier && hadIndex && result === "ignored" && !entry.pending.length) {
                // Receipt for an unindexed fallback: durably discard the stale baseline
                // now, even if the app restarts before the next send.
                result = "invalidated";
            }
            if (result === "pending" || result === "confirmed" || result === "invalidated") {
                trace.stage = "config.assign";
                config.entries = [entry, ...all.filter(e => e && e.chat !== chat).slice(0, 127)];
                trace.stage = "config.flush";
                try {
                    await PluginConfig.flush(config);
                }
                catch (error) {
                    trace.stage = "config.restore";
                    config.entries = all;
                    trace.stage = "config.flush";
                    throw error;
                }
                // Check proxy visibility only. This is not a separate read from disk.
                trace.stage = "config.verify";
                const first = config.entries?.[0];
                if (first?.chat !== chat || (result === "invalidated" ? !!first.confirmed || first.pending?.length !== 0
                    : result === "confirmed"
                        ? first.confirmed?.id !== entry.confirmed?.id
                        : first.pending?.[entry.pending.length - 1]?.id !== entry.pending[entry.pending.length - 1].id)) {
                    throw new Error("snapshot assignment not visible");
                }
                // A pending replacement has no confirmed state on disk. Until its own
                // receipt, all subsequent prepares will therefore keep sending in full.
                if (barrier && uncertain.get(chat) === barrier)
                    uncertain.delete(chat);
            }
            if (result !== "ignored")
                trace.stage = "result";
            trace.completeTransaction(result);
            return result;
        }
        catch (error) {
            // Close the race with the next waiter before releasing the transaction.
            if (!uncertain.has(chat))
                invalidateSnapshot(chat, token);
            throw error;
        }
    });
};
/** A fallback without a token cannot receive a snapshot receipt. Persist the
 * invalidation before returning its attachment, even if the user cancels it. */
async function discardSnapshot(chat, trace) {
    invalidateSnapshot(chat, "");
    trace.beginTransaction("prepare");
    // The barrier removes the old baseline and all outstanding candidates.
    // With no prior index the ignored transaction needs no disk write.
    const result = await transactEnvironmentSnapshot(chat, "", trace, () => "ignored");
    trace.verifyReturn(result);
}
function validState(v) {
    return !!v && /^[a-f0-9]{32}$/.test(v.signature) && (v.battery === null ||
        (Number.isInteger(v.battery) && v.battery >= 0 && v.battery <= 100));
}
function validCandidate(v) {
    return !!v && typeof v.id === 'string' && v.id.startsWith(exports.SNAPSHOT_PREFIX) &&
        typeof v.tagHash === 'string' && /^[a-f0-9]{32}$/.test(v.tagHash) &&
        Number.isSafeInteger(v.sequence) && v.sequence > 0 && validState(v);
}
function validConfirmed(v) {
    return !!v && Number.isSafeInteger(v.messageAt) && v.messageAt > 0 && validCandidate(v);
}
function describe(content, scope, at, day, trace) {
    let battery = null;
    // Only normalize the two known formatted fields; retain zone, charge status,
    // error lines, and every other emitted section verbatim.
    const body = content.replace(/\r\n/g, '\n')
        .replace(/(^|\n)(【当前时间】\n)[^\n]+(?=\n时区: )/, (_, lead, header) => lead + header + Math.floor(at / WINDOW_MS))
        .replace(/(^|\n)(【当前电量】\n电量: )(\d{1,3})%(?=\n状态: )/, (m, lead, header, level) => {
        if (+level > 100)
            return m;
        battery = +level;
        return lead + header + '#%';
    });
    const daySensitive = /(?:^|\n)(?:【当前日期】|日历: |日历错误: |【生日和纪念日】|【角色生理状态】)/.test(body);
    return { signature: hash(JSON.stringify([scope, daySensitive ? day : '', body]), 'state', trace), battery };
}
function same(a, b) {
    return a.signature === b.signature && (a.battery === b.battery ||
        (a.battery !== null && b.battery !== null && Math.abs(a.battery - b.battery) < BATTERY_STEP));
}
/** The caller owns the XML. An async index operation must never supply message text. */
async function prepareSnapshot(chat, scope, content, at, day, id, tag, trace = new SnapshotTrace()) {
    if (!probed) {
        probed = true;
        void probeDispatch();
    }
    trace.stage = "normalize";
    const state = describe(content, scope, at, day, trace);
    const tagHash = hash(tag, "tag", trace);
    trace.beginTransaction("prepare");
    const decision = await transactEnvironmentSnapshot(chat, id, trace, entry => {
        const { confirmed, pending } = entry;
        // A newer pending change may land before this message. Older tokens can
        // still receive receipts, but a cancelled send must not block dedup forever.
        if (validConfirmed(confirmed) && same(state, confirmed) &&
            !pending.some(c => c.sequence > confirmed.sequence && !same(state, c)))
            return "unchanged";
        const sequence = 1 + Math.max(validConfirmed(confirmed) ? confirmed.sequence : 0, ...pending.map(x => x.sequence));
        pending.push({ ...state, id, tagHash, sequence });
        entry.pending = pending.slice(-MAX_PENDING);
        return "pending";
    });
    trace.verifyReturn(decision);
    if (decision !== "pending" && decision !== "unchanged")
        throw new Error("snapshot status unavailable");
    return decision;
}
async function acknowledgeSnapshot(chat, message, messageAt, trace = new SnapshotTrace()) {
    trace.stage = "receipt.parse";
    if (!chat || !Number.isSafeInteger(messageAt) || messageAt <= 0)
        return false;
    const start = message.indexOf(`<attachment id="${exports.SNAPSHOT_PREFIX}`);
    if (start < 0)
        return false;
    const end = message.indexOf('</attachment>', start);
    if (end < 0)
        return false;
    const tag = message.slice(start, end + '</attachment>'.length);
    const id = tag.slice('<attachment id="'.length, tag.indexOf('"', '<attachment id="'.length));
    trace.beginTransaction("receipt");
    const result = await transactEnvironmentSnapshot(chat, id, trace, entry => {
        const previous = entry.confirmed;
        if (previous?.id === id) {
            trace.stage = "receipt.duplicate";
            return "ignored";
        }
        const candidate = entry.pending.find(c => c.id === id);
        if (!candidate) {
            trace.stage = "receipt.no-candidate";
            return "ignored";
        }
        if (hash(tag, "receipt", trace) !== candidate.tagHash) {
            trace.stage = "receipt.tag-mismatch";
            return "ignored";
        }
        if (validConfirmed(previous) && (previous.messageAt > messageAt ||
            (previous.messageAt === messageAt && previous.sequence >= candidate.sequence))) {
            trace.stage = "receipt.older";
            return "ignored";
        }
        entry.confirmed = { ...candidate, messageAt };
        entry.pending = entry.pending.filter(c => c.id !== id);
        return "confirmed";
    });
    trace.verifyReturn(result);
    if (result !== "confirmed" && result !== "ignored" && result !== "invalidated")
        throw new Error("snapshot receipt status unavailable");
    return result === "confirmed";
}

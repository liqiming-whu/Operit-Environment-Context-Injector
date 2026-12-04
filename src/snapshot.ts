// Only small comparison records cross QuickJS invocations. Never cache chat text,
// the generated environment body, or an unconfirmed value as the baseline.
export const SNAPSHOT_PREFIX = 'environment_context_bundle_snapshot1_';
const WINDOW_MINUTES = 15;
const WINDOW_MS = WINDOW_MINUTES * 60_000;
export const SNAPSHOT_TIME_RULE = `启用时间项后，每 ${WINDOW_MINUTES} 分钟取一次时间快照（按固定时段，有消息时才取）；其他环境变化可提前更新。`;
export const SNAPSHOT_NOTE = '【环境快照】以下为当前完整状态，取代此前的环境快照。' + SNAPSHOT_TIME_RULE;
const BATTERY_STEP = 5;
const MAX_PENDING = 8;
const hash = (text: string): string => CryptoJS.MD5(text).toString(); // comparison, not authentication

type State = { signature: string; battery: number | null };
type Candidate = State & { id: string; tagHash: string; sequence: number };
type Confirmed = Candidate & { messageAt: number };
type Prefs = { getString(k: string, fallback: string): any; edit(): any };

function read(p: Prefs, key: string): any {
  try { return JSON.parse(String(p.getString(key, 'null'))); } catch { return null; }
}
function write(p: Prefs, key: string, value: unknown): void {
  p.edit().putString(key, JSON.stringify(value)).apply();
}
function keys(chat: string) {
  return { pending: 'snapshot1.pending.' + chat, confirmed: 'snapshot1.confirmed.' + chat };
}
function validState(v: any): v is State {
  return !!v && /^[a-f0-9]{32}$/.test(v.signature) && (v.battery === null ||
    (Number.isInteger(v.battery) && v.battery >= 0 && v.battery <= 100));
}
function validCandidate(v: any): v is Candidate {
  return !!v && typeof v.id === 'string' && v.id.startsWith(SNAPSHOT_PREFIX) &&
    typeof v.tagHash === 'string' && /^[a-f0-9]{32}$/.test(v.tagHash) &&
    Number.isSafeInteger(v.sequence) && v.sequence > 0 && validState(v);
}
function validConfirmed(v: any): v is Confirmed {
  return !!v && Number.isSafeInteger(v.messageAt) && v.messageAt > 0 && validCandidate(v);
}
function candidates(p: Prefs, key: string): Candidate[] {
  const v = read(p, key);
  return Array.isArray(v) ? v.slice(-MAX_PENDING).filter(validCandidate) : [];
}
function describe(content: string, scope: string, at: number, day: string): State {
  let battery: number | null = null;
  // Only normalize the two known formatted fields; retain zone, charge status,
  // error lines, and every other emitted section verbatim.
  const body = content.replace(/\r\n/g, '\n')
    .replace(/(^|\n)(【当前时间】\n)[^\n]+(?=\n时区: )/, (_, lead, header) => lead + header + Math.floor(at / WINDOW_MS))
    .replace(/(^|\n)(【当前电量】\n电量: )(\d{1,3})%(?=\n状态: )/, (m, lead, header, level) => {
      if (+level > 100) return m;
      battery = +level;
      return lead + header + '#%';
    });
  const daySensitive = /(?:^|\n)(?:【当前日期】|日历: |日历错误: |【生日和纪念日】|【角色生理状态】)/.test(body);
  return { signature: hash(JSON.stringify([scope, daySensitive ? day : '', body])), battery };
}
function same(a: State, b: State): boolean {
  return a.signature === b.signature && (a.battery === b.battery ||
    (a.battery !== null && b.battery !== null && Math.abs(a.battery - b.battery) < BATTERY_STEP));
}

export function prepareSnapshot(p: Prefs, chat: string, scope: string, content: string,
  at: number, day: string, build: (body: string, id: string) => string): string | null {
  const k = keys(chat);
  const state = describe(content, scope, at, day);
  const confirmed = read(p, k.confirmed);
  if (validConfirmed(confirmed) && same(state, confirmed)) return null;
  const id = SNAPSHOT_PREFIX + String(Java.type('java.util.UUID').randomUUID());
  const tag = build(SNAPSHOT_NOTE + '\n' + content, id);
  const pending = candidates(p, k.pending);
  const sequence = 1 + Math.max(validConfirmed(confirmed) ? confirmed.sequence : 0, ...pending.map(x => x.sequence));
  pending.push({ ...state, id, tagHash: hash(tag), sequence });
  write(p, k.pending, pending.slice(-MAX_PENDING));
  return tag;
}

export function acknowledgeSnapshot(p: Prefs, chat: string, message: string, messageAt: number): boolean {
  if (!chat || !Number.isSafeInteger(messageAt) || messageAt <= 0) return false;
  const k = keys(chat);
  const start = message.indexOf(`<attachment id="${SNAPSHOT_PREFIX}`);
  if (start < 0) return false;
  const end = message.indexOf('</attachment>', start);
  if (end < 0) return false;
  const tag = message.slice(start, end + '</attachment>'.length);
  const id = tag.slice('<attachment id="'.length, tag.indexOf('"', '<attachment id="'.length));
  const candidate = candidates(p, k.pending).find(c => c.id === id);
  if (!candidate || hash(tag) !== candidate.tagHash) return false;
  const previous: Confirmed | null = read(p, k.confirmed);
  if (validConfirmed(previous) && (previous.id === id || previous.messageAt > messageAt ||
    (previous.messageAt === messageAt && previous.sequence >= candidate.sequence))) return false;
  write(p, k.confirmed, { ...candidate, messageAt });
  // Consume this token so quoting an older attachment cannot roll back the baseline.
  write(p, k.pending, candidates(p, k.pending).filter(c => c.id !== id));
  return true;
}

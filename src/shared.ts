import { discardSnapshot, invalidateSnapshot, prepareSnapshot, SNAPSHOT_NOTE, SNAPSHOT_PREFIX, SnapshotTrace } from "./snapshot";
import { storageQueue, within } from "./host";
export type ActivePrompt = { type: "character_card" | "character_group" | "unknown"; id: string; name: string };
const ATTACHMENT_ID_PREFIX = "environment_context_bundle_";
const ATTACHMENT_FILE_PREFIX = "Environment:";

import { getCalendarContext, resetInternationalCalendar, type CalendarContext } from "./calendar";
import {
  calculatePregnancyStatus,
  validCalendarDate,
  collectAnniversaries,
  collectCycleStatuses,
  type AnniversarySetting,
  type CycleOwner,
} from "./wellbeing";

export type LocationMode = "manual" | "auto";
export type ReverseGeocodingProvider = "auto" | "nominatim" | "bigdatacloud" | "photon";
export type WeatherProvider = "auto" | "open-meteo" | "met-norway" | "wttr.in";

export type CharacterProfile = {
  displayName: string;
  injectionMode: "default" | "on" | "off";
  birthdayEnabled: boolean; birthday: string;
  cycleEnabled: boolean; cycleStartDate: string; cycleLength: number; periodDuration: number;
  pregnancyEnabled: boolean; pregnancyStartDate: string;
  anniversariesEnabled: boolean; anniversaries: AnniversarySetting[];
  showUserBirthday: boolean; showUserWellbeing: boolean;
};
export const DEFAULT_CHARACTER_PROFILE: CharacterProfile = {
  displayName: "", injectionMode: "default", birthdayEnabled: true, birthday: "",
  cycleEnabled: false, cycleStartDate: "", cycleLength: 28, periodDuration: 5,
  pregnancyEnabled: false, pregnancyStartDate: "", anniversariesEnabled: true,
  anniversaries: [], showUserBirthday: true, showUserWellbeing: true,
};
export type EnvironmentInjectionSettings = {
  schemaVersion: number;
  characterProfiles: Record<string, CharacterProfile>;
  pendingLegacyCharacter: CharacterProfile | null;
  userPregnancyStartDate: string;
  characterPregnancyStartDate: string;

  masterEnabled: boolean;
  persistInjectedContent: boolean;
  injectionTimeoutSeconds: number;
  weatherRefreshIntervalMinutes: number;
  locationRefreshIntervalMinutes: number;
  injectTime: boolean;
  injectDate: boolean;
  injectWeather: boolean;
  injectLocation: boolean;
  injectBattery: boolean;
  injectDevice: boolean;
  injectCalendar: boolean;
  anniversariesEnabled: boolean;
  cycleEnabled: boolean;
  pregnancyEnabled: boolean;
  customDeviceName: string;
  userName: string;
  characterName: string;
  countryCode: string;
  userBirthday: string;
  characterBirthday: string;
  anniversaries: AnniversarySetting[];
  userCycleStartDate: string;
  userCycleLength: number;
  userPeriodDuration: number;
  characterCycleStartDate: string;
  characterCycleLength: number;
  characterPeriodDuration: number;
  pregnancyOwner: CycleOwner;
  pregnancyStartDate: string;
  boundCharacterCardIds: string[];
  locationMode: LocationMode;
  manualAddress: string;
  usePreciseLocation: boolean;
  reverseGeocodingProvider: ReverseGeocodingProvider;
  weatherProvider: WeatherProvider;
};

export const DEFAULT_SETTINGS: EnvironmentInjectionSettings = {
  schemaVersion: 3, characterProfiles: {}, pendingLegacyCharacter: null,
  userPregnancyStartDate: "", characterPregnancyStartDate: "",
  masterEnabled: false,
  persistInjectedContent: true,
  injectionTimeoutSeconds: 10,
  weatherRefreshIntervalMinutes: 30,
  locationRefreshIntervalMinutes: 10,
  injectTime: true,
  injectDate: true,
  injectWeather: true,
  injectLocation: true,
  injectBattery: true,
  injectDevice: true,
  injectCalendar: true,
  anniversariesEnabled: true,
  cycleEnabled: false,
  pregnancyEnabled: false,
  customDeviceName: "",
  userName: "用户",
  characterName: "角色",
  countryCode: "CN",
  userBirthday: "",
  characterBirthday: "",
  anniversaries: [],
  userCycleStartDate: "",
  userCycleLength: 28,
  userPeriodDuration: 5,
  characterCycleStartDate: "",
  characterCycleLength: 28,
  characterPeriodDuration: 5,
  pregnancyOwner: "user",
  pregnancyStartDate: "",
  boundCharacterCardIds: [],
  locationMode: "auto",
  manualAddress: "武汉",
  usePreciseLocation: false,
  reverseGeocodingProvider: "auto",
  weatherProvider: "open-meteo",
};

export type LocationSnapshot = {
  latitude: number;
  longitude: number;
  label: string;
  city: string;
  region: string;
  country: string;
  accuracy: number | null;
  provider: string;
  timestamp: number | null;
  addressProvider: string;
  addressWarnings: string[];
};

function clampInteger(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
}

function clean(value: unknown, max = 160): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f<>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function normalizeDateInput(value: unknown): string {
  const text = String(value || "").trim();
  return /^(?:\d{4}-)?\d{2}-\d{2}$/.test(text) ? text : "";
}

function normalizeFullDate(value: unknown): string {
  const text = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

// Allocate against the current records; the clock alone is not a unique ID.
export function createAnniversaryId(anniversaries: readonly AnniversarySetting[]): string {
  const usedIds = new Set(anniversaries.map(event => event.id));
  const base = `event-${Date.now()}`;
  let id = base;
  for (let suffix = 1; usedIds.has(id); suffix++) id = `${base}-${suffix}`;
  return id;
}

function sanitizeAnniversaries(value: unknown, limit = 100): AnniversarySetting[] {
  return (Array.isArray(value) ? value : []).map((event: any, index: number) => ({
    id: clean(event?.id || `event-${index}`, 80),
    name: clean(event?.name, 80),
    date: normalizeDateInput(event?.date),
    type: event?.type === "birthday" ? "birthday" as const : "anniversary" as const,
  })).filter(event => event.name && event.date).slice(0, limit);
}

export function normalizeCharacterProfile(value?: Partial<CharacterProfile> | null): CharacterProfile {
  const p = { ...DEFAULT_CHARACTER_PROFILE, ...value };
  return {
    displayName: clean(p.displayName, 80),
    injectionMode: p.injectionMode === "off" ? "off" : p.injectionMode === "on" ? "on" : "default",
    birthdayEnabled: Boolean(p.birthdayEnabled), birthday: normalizeDateInput(p.birthday),
    cycleEnabled: Boolean(p.cycleEnabled), cycleStartDate: normalizeFullDate(p.cycleStartDate),
    cycleLength: clampInteger(p.cycleLength, 15, 60, 28), periodDuration: clampInteger(p.periodDuration, 1, 14, 5),
    pregnancyEnabled: Boolean(p.pregnancyEnabled), pregnancyStartDate: normalizeFullDate(p.pregnancyStartDate),
    anniversariesEnabled: Boolean(p.anniversariesEnabled), anniversaries: sanitizeAnniversaries(p.anniversaries),
    showUserBirthday: Boolean(p.showUserBirthday), showUserWellbeing: Boolean(p.showUserWellbeing),
  };
}
function normalizeProfiles(input: unknown): Record<string, CharacterProfile> {
  const result: Record<string, CharacterProfile> = Object.create(null);
  if (input && typeof input === "object" && !Array.isArray(input)) {
    for (const [id, profile] of Object.entries(input)) {
      if (id && id === id.trim() && profile && typeof profile === "object" && !Array.isArray(profile))
        result[id] = normalizeCharacterProfile(profile);
    }
  }
  return result;
}
function legacyCharacter(input?: Partial<EnvironmentInjectionSettings> | null): CharacterProfile | null {
  if (!input || Number(input.schemaVersion) >= 3) return input?.pendingLegacyCharacter ? normalizeCharacterProfile(input.pendingLegacyCharacter) : null;
  if (!input.characterBirthday && !input.characterCycleStartDate && !(input.pregnancyOwner === "character" && input.pregnancyStartDate)) return null;
  return normalizeCharacterProfile({
    displayName: input.characterName, birthday: input.characterBirthday,
    cycleEnabled: input.cycleEnabled, cycleStartDate: input.characterCycleStartDate,
    cycleLength: input.characterCycleLength, periodDuration: input.characterPeriodDuration,
    pregnancyEnabled: input.pregnancyOwner === "character" && input.pregnancyEnabled,
    pregnancyStartDate: input.pregnancyOwner === "character" ? input.pregnancyStartDate : "",
  });
}
function sanitizeSettings(input?: Partial<EnvironmentInjectionSettings> | null, anniversaryLimit = 100): EnvironmentInjectionSettings {
  const locationMode: LocationMode = input?.locationMode === "manual" ? "manual" : "auto";
  const reverse = String(input?.reverseGeocodingProvider || "");
  const weather = String(input?.weatherProvider || "");
  return {
    schemaVersion: 3,
    characterProfiles: normalizeProfiles(input?.characterProfiles),
    pendingLegacyCharacter: legacyCharacter(input),
    userPregnancyStartDate: normalizeFullDate(input?.userPregnancyStartDate ?? (input?.pregnancyOwner !== "character" ? input?.pregnancyStartDate : "")),
    characterPregnancyStartDate: normalizeFullDate(input?.characterPregnancyStartDate),
    masterEnabled: Boolean(input?.masterEnabled ?? DEFAULT_SETTINGS.masterEnabled),
    persistInjectedContent: Boolean(input?.persistInjectedContent ?? DEFAULT_SETTINGS.persistInjectedContent),
    injectionTimeoutSeconds: clampInteger(input?.injectionTimeoutSeconds, 3, 60, 10),
    weatherRefreshIntervalMinutes: clampInteger(input?.weatherRefreshIntervalMinutes, 5, 180, 30),
    locationRefreshIntervalMinutes: clampInteger(input?.locationRefreshIntervalMinutes, 5, 60, 10),
    injectTime: Boolean(input?.injectTime ?? DEFAULT_SETTINGS.injectTime),
    // Legacy injectTime controlled both time and date.
    injectDate: Boolean(input?.injectDate ?? input?.injectTime ?? DEFAULT_SETTINGS.injectDate),
    injectWeather: Boolean(input?.injectWeather ?? DEFAULT_SETTINGS.injectWeather),
    injectLocation: Boolean(input?.injectLocation ?? DEFAULT_SETTINGS.injectLocation),
    injectBattery: Boolean(input?.injectBattery ?? DEFAULT_SETTINGS.injectBattery),
    injectDevice: Boolean(input?.injectDevice ?? DEFAULT_SETTINGS.injectDevice),
    injectCalendar: Boolean(input?.injectCalendar ?? DEFAULT_SETTINGS.injectCalendar),
    anniversariesEnabled: Boolean(input?.anniversariesEnabled ?? DEFAULT_SETTINGS.anniversariesEnabled),
    cycleEnabled: Boolean(input?.cycleEnabled ?? DEFAULT_SETTINGS.cycleEnabled),
    pregnancyEnabled: Boolean(input?.pregnancyEnabled ?? DEFAULT_SETTINGS.pregnancyEnabled),
    customDeviceName: clean(input?.customDeviceName ?? DEFAULT_SETTINGS.customDeviceName, 80),
    userName: clean(input?.userName ?? DEFAULT_SETTINGS.userName, 80) || DEFAULT_SETTINGS.userName,
    characterName: clean(input?.characterName ?? DEFAULT_SETTINGS.characterName, 80) || DEFAULT_SETTINGS.characterName,
    countryCode: /^[A-Z]{2}$/.test(String(input?.countryCode || "").toUpperCase()) ? String(input?.countryCode).toUpperCase() : DEFAULT_SETTINGS.countryCode,
    userBirthday: normalizeDateInput(input?.userBirthday),
    characterBirthday: normalizeDateInput(input?.characterBirthday),
    anniversaries: sanitizeAnniversaries(input?.anniversaries, anniversaryLimit),
    userCycleStartDate: normalizeFullDate(input?.userCycleStartDate),
    userCycleLength: clampInteger(input?.userCycleLength, 15, 60, 28),
    userPeriodDuration: clampInteger(input?.userPeriodDuration, 1, 14, 5),
    characterCycleStartDate: normalizeFullDate(input?.characterCycleStartDate),
    characterCycleLength: clampInteger(input?.characterCycleLength, 15, 60, 28),
    characterPeriodDuration: clampInteger(input?.characterPeriodDuration, 1, 14, 5),
    pregnancyOwner: input?.pregnancyOwner === "character" ? "character" : "user",
    pregnancyStartDate: normalizeFullDate(input?.pregnancyStartDate),
    boundCharacterCardIds: Array.from(new Set((Array.isArray(input?.boundCharacterCardIds) ? input.boundCharacterCardIds : [])
      .filter(id => typeof id === "string" && id && id === id.trim()))).slice(0, 100),
    locationMode,
    manualAddress: clean(input?.manualAddress ?? DEFAULT_SETTINGS.manualAddress, 120),
    usePreciseLocation: Boolean(input?.usePreciseLocation ?? DEFAULT_SETTINGS.usePreciseLocation),
    reverseGeocodingProvider: (["auto", "nominatim", "bigdatacloud", "photon"].includes(reverse)
      ? reverse
      : DEFAULT_SETTINGS.reverseGeocodingProvider) as ReverseGeocodingProvider,
    weatherProvider: (["auto", "open-meteo", "met-norway", "wttr.in"].includes(weather)
      ? weather
      : DEFAULT_SETTINGS.weatherProvider) as WeatherProvider,
  };
}

const serialized = storageQueue();
// Kept in this runtime only. A Hook holds one immutable settings snapshot,
// but must not start fresh work under a policy that was revoked mid-read.
let settingsRevision = 0;
export function currentSettingsRevision(): number { return settingsRevision; }
// Only a genuinely absent key should receive first-run defaults. An explicit
// empty value, an array or a malformed bridge result is not a usable form.
const initialSettings = JSON.stringify(DEFAULT_SETTINGS);
const openSettings = (deadline: number) =>
  within(PluginConfig.use("environment", { settings: initialSettings, preV3: "" }), deadline);

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
export function isSettingsSnapshot(value: unknown): value is EnvironmentInjectionSettings {
  return record(value) && value.schemaVersion === 3 && record(value.characterProfiles) &&
    Object.values(value.characterProfiles).every(record) &&
    (value.pendingLegacyCharacter == null || record(value.pendingLegacyCharacter)) &&
    Array.isArray(value.boundCharacterCardIds) && Array.isArray(value.anniversaries) &&
    Object.entries(DEFAULT_SETTINGS).every(([key, sample]) =>
      key === "pendingLegacyCharacter" || typeof value[key] === typeof sample);
}
function decode(raw: string): EnvironmentInjectionSettings {
  if (typeof raw !== "string" || !raw.trim()) throw new Error("设置为空，请重试");
  const data: unknown = JSON.parse(raw);
  if (!record(data) || !Object.keys(DEFAULT_SETTINGS).some(k => k !== "schemaVersion" && k in data) ||
      (data.schemaVersion !== undefined && ![1, 2, 3].includes(Number(data.schemaVersion))) ||
      (Number(data.schemaVersion) === 3 && !isSettingsSnapshot(data))) throw new Error("设置格式无效，请重试");
  return sanitizeSettings(data);
}
export function loadSettings(): Promise<EnvironmentInjectionSettings> {
  return serialized(async deadline => decode((await openSettings(deadline)).settings));
}

// A single JSON value keeps profile IDs opaque, even when a key is "__proto__".
function changeSettings(change: (current: EnvironmentInjectionSettings) => Partial<EnvironmentInjectionSettings>) {
  return serialized(async deadline => {
    const config = await openSettings(deadline);
    ensureDeadline(deadline);
    const raw = config.settings;
    const current = decode(raw);
    const next = sanitizeSettings({ ...current, ...change(current) });
    // Retire jobs before the first write, including while a flush is pending.
    // Never let an A → B → A switch revive an older request.
    if (JSON.stringify(current) !== JSON.stringify(next)) settingsRevision++;
    if (geoKey(current) !== geoKey(next)) geoSession = undefined;
    if (current.masterEnabled !== next.masterEnabled || current.injectCalendar !== next.injectCalendar ||
        current.countryCode !== next.countryCode || current.injectionTimeoutSeconds !== next.injectionTimeoutSeconds) {
      resetInternationalCalendar();
    }
    if (raw && Number(JSON.parse(raw).schemaVersion || 0) < 3 && !config.preV3) {
      config.preV3 = raw;
      await PluginConfig.flush(config);
      ensureDeadline(deadline);
    }
    config.settings = JSON.stringify(next);
    try { await PluginConfig.flush(config); }
    catch (error) { config.settings = raw; throw error; }
    return next;
  });
}
function sameAnniversary(a: AnniversarySetting, b: AnniversarySetting | undefined) {
  return !!b && a.id === b.id && a.name === b.name && a.date === b.date && a.type === b.type;
}

// Positions are meaningful only within the exact list rendered by the caller.
// Compare fields in order, not just IDs (legacy IDs may repeat) or JSON key order.
function checkPublicList(current: readonly AnniversarySetting[], expected?: readonly AnniversarySetting[]) {
  if (!Array.isArray(expected) || current.length !== expected.length ||
      current.some((event, index) => !sameAnniversary(event, expected[index]))) {
    throw new Error("公共纪念日已变化，请记下草稿后重新打开设置页。");
  }
}

function checkEventDates(events?: readonly AnniversarySetting[], existing: readonly AnniversarySetting[] = []) {
  if (!events) return;
  if (events.length > 100) throw new Error("纪念日已达 100 条上限");
  // Old installs accepted impossible calendar dates. Allow users to fix or
  // remove them one row at a time, but never introduce another bad row.
  const retained = existing.slice();
  for (const event of events) {
    if (!event?.date || validCalendarDate(event.date)) continue;
    const index = retained.findIndex(e => sameAnniversary(e, event));
    if (index < 0) throw new Error("纪念日日期不存在");
    retained.splice(index, 1);
  }
}

// Compare only submitted fields, in the same queue turn as the write. Two
// settings surfaces can edit unrelated fields without invalidating each other.
export function saveSettings(patch: Partial<EnvironmentInjectionSettings>, expected: Partial<EnvironmentInjectionSettings> = {}) {
  return changeSettings(current => {
    checkEventDates(patch.anniversaries, current.anniversaries);
    for (const key of ["userBirthday", "userCycleStartDate", "userPregnancyStartDate"] as const) {
      const date = normalizeDateInput(patch[key]);
      if (date && date !== current[key] && !validCalendarDate(date, key !== "userBirthday")) throw new Error("日期不存在");
    }
    for (const key of Object.keys(expected) as (keyof EnvironmentInjectionSettings)[]) {
      if (key === "anniversaries") {
        // A repeated deletion must not report a second success just because
        // the stored list already equals the requested result.
        checkPublicList(current.anniversaries, expected.anniversaries);
        continue;
      }
      if (JSON.stringify(current[key]) !== JSON.stringify(expected[key]) &&
          JSON.stringify(current[key]) !== JSON.stringify(patch[key])) {
        throw new Error("设置已在其他页面更改，请重新打开设置页后再编辑。");
      }
    }
    return patch;
  });
}

export function toggleInjection() {
  return changeSettings(current => ({ masterEnabled: !current.masterEnabled }));
}

// Each checkbox expresses an intent, not a replacement list from the UI.
export function setEnvironmentBinding(cardId: string | null, checked: boolean) {
  return changeSettings(current => {
    if (cardId === null) return { boundCharacterCardIds: [] };
    if (!cardId || cardId !== cardId.trim()) throw new Error("无效的角色卡 ID");
    const ids = new Set(current.boundCharacterCardIds);
    if (checked) ids.add(cardId); else ids.delete(cardId);
    if (ids.size > 100) throw new Error("最多可绑定 100 张角色卡");
    return { boundCharacterCardIds: Array.from(ids) };
  });
}

export function saveCharacterProfile(id: string, profile: Partial<CharacterProfile> | null, expected?: CharacterProfile | null) {
  return changeSettings(settings => {
    if (!id || id !== id.trim()) throw new Error("无效的角色卡 ID");
    const profiles = normalizeProfiles(settings.characterProfiles);
    if (expected !== undefined && JSON.stringify(profiles[id] ?? null) !== JSON.stringify(expected && normalizeCharacterProfile(expected))) {
      throw new Error("角色档案已变化，请重新读取后编辑");
    }
    checkEventDates(profile?.anniversaries);
    for (const key of ["birthday", "cycleStartDate", "pregnancyStartDate"] as const) {
      const date = profile?.[key]?.trim();
      if (date && !validCalendarDate(date, key !== "birthday")) throw new Error("角色日期不存在");
    }
    if (profile === null) delete profiles[id];
    else profiles[id] = normalizeCharacterProfile(profile);
    return { characterProfiles: profiles };
  });
}
export function importLegacyCharacter(id: string, displayName: string) {
  return changeSettings(settings => {
    if (!id || id !== id.trim()) throw new Error("请先选择角色卡");
    if (!settings.pendingLegacyCharacter) throw new Error("没有待导入的旧角色资料");
    if (Object.prototype.hasOwnProperty.call(settings.characterProfiles, id)) throw new Error("目标已有档案，请先备份并清空后再导入");
    const profiles = normalizeProfiles(settings.characterProfiles);
    profiles[id] = normalizeCharacterProfile({ ...settings.pendingLegacyCharacter, displayName });
    return { characterProfiles: profiles, pendingLegacyCharacter: null };
  });
}
export function movePublicAnniversary(id: string, index: number, expected: readonly AnniversarySetting[]) {
  return changeSettings(settings => {
    if (!id || id !== id.trim()) throw new Error("请先选择目标角色卡");
    checkPublicList(settings.anniversaries, expected);
    if (!Number.isInteger(index) || index < 0 || index >= settings.anniversaries.length)
      throw new Error("无效的公共纪念日序号");
    const event = settings.anniversaries[index];
    const profiles = normalizeProfiles(settings.characterProfiles);
    const profile = normalizeCharacterProfile(Object.prototype.hasOwnProperty.call(profiles, id) ? profiles[id] : undefined);
    if (profile.anniversaries.length >= 100) throw new Error("本角色纪念日已达 100 条上限");
    checkEventDates([event]);
    profile.anniversaries.push({ ...event, id: createAnniversaryId(profile.anniversaries) });
    profiles[id] = profile;
    return { characterProfiles: profiles, anniversaries: settings.anniversaries.filter((_, i) => i !== index) };
  });
}
export function resolveCharacterSettings(settingsInput: EnvironmentInjectionSettings, activePrompt?: ActivePrompt | null): EnvironmentInjectionSettings {
  const settings = sanitizeSettings(settingsInput);
  const id = activePrompt?.type === "character_card" ? String(activePrompt.id || "").trim() : "";
  // A shared group message cannot enforce individual user-visibility choices.
  const personal = activePrompt?.type !== "character_group" && activePrompt?.type !== "unknown";
  const profile = id && Object.prototype.hasOwnProperty.call(settings.characterProfiles, id)
    ? settings.characterProfiles[id] : normalizeCharacterProfile();
  return {
    ...settings,
    masterEnabled: settings.masterEnabled && profile.injectionMode !== "off",
    characterName: id ? clean(activePrompt?.name, 80) || profile.displayName || "角色" : "角色",
    characterBirthday: id && profile.birthdayEnabled ? profile.birthday : "",
    characterCycleStartDate: id && profile.cycleEnabled ? profile.cycleStartDate : "",
    characterCycleLength: profile.cycleLength, characterPeriodDuration: profile.periodDuration,
    characterPregnancyStartDate: id && profile.pregnancyEnabled ? profile.pregnancyStartDate : "",
    userBirthday: personal && profile.showUserBirthday ? settings.userBirthday : "",
    userCycleStartDate: personal && profile.showUserWellbeing ? settings.userCycleStartDate : "",
    userPregnancyStartDate: personal && profile.showUserWellbeing ? settings.userPregnancyStartDate : "",
    anniversaries: [...settings.anniversaries, ...(id && profile.anniversariesEnabled ? profile.anniversaries : [])],
  };
}

// Main-runtime only. Keep one coordinate-bound sample, never a whole message,
// settings/role object or rendered attachment. A late job owns only its session.
type Sample<T> = { key: string; cachedAt: number; value: T };
type Weather = Awaited<ReturnType<typeof fetchOpenMeteo>> & { fallback?: string };
type GeoBlocks = { location: string; weather: string; failed?: "location" | "weather" };
type GeoSession = {
  key: string;
  location?: Sample<LocationSnapshot>;
  weather?: Sample<Weather>;
  pending?: { deadline: number; task: Promise<GeoBlocks> };
};
let geoSession: GeoSession | undefined;

function geoKey(s: EnvironmentInjectionSettings): string {
  return JSON.stringify([s.masterEnabled, s.injectLocation, s.injectWeather, s.injectionTimeoutSeconds,
    s.locationMode === "manual" ? manualLocationCacheKey(s) : [s.usePreciseLocation, s.reverseGeocodingProvider],
    s.injectWeather ? s.weatherProvider : null]);
}

// A host request may finish after its timer (e.g. after Android resumes).
// Never publish that response or continue the provider chain for a retired job.
function checkGeoJob(session: GeoSession, deadlineMs: number): void {
  if (session !== geoSession) throw new Error("定位设置已更新");
  ensureDeadline(deadlineMs);
}

function isFresh(sample: Sample<unknown>, minutes: number): boolean {
  const age = Date.now() - sample.cachedAt;
  return age >= 0 && age < minutes * 60_000;
}

function cached<T>(sample: Sample<T> | undefined, key: string, minutes: number): T | undefined {
  return sample?.key === key && isFresh(sample, minutes) ? sample.value : undefined;
}

function manualLocationCacheKey(settings: EnvironmentInjectionSettings): string {
  return `manual|${settings.manualAddress.trim().toLowerCase()}`;
}

function automaticLocationCacheKey(
  settings: EnvironmentInjectionSettings,
  latitude: number,
  longitude: number
): string {
  return `auto|${settings.usePreciseLocation ? "precise" : "balanced"}|${settings.reverseGeocodingProvider}|${latitude.toFixed(4)}|${longitude.toFixed(4)}`;
}

function weatherCacheKey(provider: WeatherProvider, location: LocationSnapshot): string {
  return `${provider}|${location.latitude.toFixed(4)}|${location.longitude.toFixed(4)}`;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&" + "quot;")
    .replace(/'/g, "&" + "apos;");
}

export function containsEnvironmentAttachment(input: string): boolean {
  return input.includes(`id="${ATTACHMENT_ID_PREFIX}`) || input.includes(`filename="${ATTACHMENT_FILE_PREFIX}`);
}

const pad = (n: number) => String(n).padStart(2, "0");
const dateText = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeText = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
function formatTimestamp(timestampMs: number): string {
  const date = new Date(timestampMs);
  return `${dateText(date)} ${timeText(date)}`;
}
function buildTimeBlock(now: Date): string {
  const offset = -now.getTimezoneOffset();
  const minutes = Math.abs(offset);
  const zone = `UTC${offset < 0 ? "-" : "+"}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  return ["【当前时间】", timeText(now), `时区: ${zone}`].join("\n");
}
function buildDateBlock(now: Date): string {
  return ["【当前日期】", dateText(now), `星期: 星期${"日一二三四五六"[now.getDay()]}`].join("\n");
}

type Device = Awaited<ReturnType<typeof Tools.System.getDeviceInfo>>;
function readBatteryBlock(info: Device): string {
  const level = info.batteryLevel;
  if (!Number.isFinite(level) || level < 0 || level > 100 || typeof info.batteryCharging !== "boolean")
    throw new Error("电池状态不可用");
  const state = info.batteryCharging ? level >= 100 ? "已充满" : "充电中" : "未充电";
  return ["【当前电量】", `电量: ${Math.round(level)}%`, `状态: ${state}`].join("\n");
}
function readDeviceBlock(info: Device, customDeviceName: string): string {
  const model = clean(info.model, 80);
  const deviceName = clean(customDeviceName, 80) || clean(info.additionalInfo?.deviceName, 80) ||
    [clean(info.manufacturer, 40), model].filter(Boolean).join(" ") || "未知设备";
  const version = clean(info.androidVersion, 30);
  return ["【设备信息】", `设备名称: ${deviceName}`, `设备型号: ${model || "-"}`,
    ...(version && info.sdkVersion > 0 ? [`平台: Android ${version}`] : [])].join("\n");
}

function errorBlock(title: string, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error || "unknown");
  return [title, `错误: ${clean(message, 240)}`].join("\n");
}

function secondsRemaining(deadlineMs: number): number {
  return Math.max(1, Math.ceil((deadlineMs - Date.now()) / 1000));
}

function ensureDeadline(deadlineMs: number): void {
  if (Date.now() >= deadlineMs) throw new Error("注入总超时");
}

async function httpJson(url: string, deadlineMs: number, timeoutCapSeconds = 5, headers: Record<string, string> = {}): Promise<any> {
  ensureDeadline(deadlineMs);
  const timeout = Math.max(1, Math.min(timeoutCapSeconds, secondsRemaining(deadlineMs)));
  let response;
  try {
    // Dispatch in the same turn as the caller's session check.
    response = await within(Tools.Net.http({
      url,
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "Operit-Environment-Context-Injection/1.0",
        ...headers,
      },
      connect_timeout: timeout,
      read_timeout: timeout,
      validateStatus: false,
    }), deadlineMs);
  } catch { throw new Error("网络请求失败或超时"); }
  const status = Number(response.statusCode);
  if (!Number.isFinite(status) || status < 200 || status >= 300) throw new Error(`HTTP ${status}`);
  const body = String(response.content || "").trim();
  if (!body) throw new Error("响应为空");
  try { return JSON.parse(body); } catch (error) {
    throw new Error("JSON 解析失败");
  }
}

function addressResult(provider: string, city: unknown, region: unknown, country: unknown, fallback = "") {
  const normalizedCity = clean(city, 80);
  const normalizedRegion = clean(region, 80);
  const normalizedCountry = clean(country, 80);
  const parts = Array.from(new Set([normalizedCity, normalizedRegion, normalizedCountry].filter(Boolean)));
  const label = parts.join(" / ") || clean(fallback, 160);
  if (!label) throw new Error(`${provider} 没有返回有效地址`);
  return { label, city: normalizedCity, region: normalizedRegion, country: normalizedCountry, provider };
}

async function geocodeManual(address: string, deadlineMs: number): Promise<LocationSnapshot> {
  if (!address.trim()) throw new Error("手动地址不能为空");
  const data = await httpJson(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(address)}&count=1&language=zh&format=json`,
    deadlineMs
  );
  const result = data?.results?.[0];
  const latitude = Number(result?.latitude);
  const longitude = Number(result?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error(`找不到地址“${address}”`);
  const resolved = addressResult("Open-Meteo Geocoding", result.name || address, result.admin1, result.country, address);
  return {
    latitude, longitude, label: resolved.label, city: resolved.city, region: resolved.region,
    country: resolved.country, accuracy: null, provider: "manual", timestamp: Date.now(),
    addressProvider: "open-meteo-geocoding", addressWarnings: [],
  };
}

async function reverseNominatim(latitude: number, longitude: number, deadlineMs: number) {
  const data = await httpJson(
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude.toFixed(6)}&lon=${longitude.toFixed(6)}&zoom=10&accept-language=zh-CN,zh`,
    deadlineMs
  );
  const a = data?.address || {};
  return addressResult("Nominatim", a.city || a.town || a.village || a.municipality || a.county, a.state || a.province, a.country, data?.display_name);
}

async function reverseBigDataCloud(latitude: number, longitude: number, deadlineMs: number) {
  const data = await httpJson(
    `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude.toFixed(6)}&longitude=${longitude.toFixed(6)}&localityLanguage=zh`,
    deadlineMs
  );
  return addressResult("BigDataCloud", data?.locality || data?.city, data?.principalSubdivision, data?.countryName);
}

async function reversePhoton(latitude: number, longitude: number, deadlineMs: number) {
  const data = await httpJson(
    `https://photon.komoot.io/reverse?lat=${latitude.toFixed(6)}&lon=${longitude.toFixed(6)}`,
    deadlineMs,
    5,
    { "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.5" }
  );
  const p = data?.features?.[0]?.properties || {};
  return addressResult("Photon", p.district || p.city || p.county, p.state, p.country, p.name);
}

async function reverseAddress(provider: ReverseGeocodingProvider, latitude: number, longitude: number, deadlineMs: number, session: GeoSession) {
  const loaders: Record<string, () => Promise<any>> = {
    nominatim: () => reverseNominatim(latitude, longitude, deadlineMs),
    bigdatacloud: () => reverseBigDataCloud(latitude, longitude, deadlineMs),
    photon: () => reversePhoton(latitude, longitude, deadlineMs),
  };
  if (provider !== "auto") return { ...(await loaders[provider]()), warnings: [] as string[] };
  const warnings: string[] = [];
  for (const name of ["nominatim", "bigdatacloud", "photon"]) {
    checkGeoJob(session, deadlineMs);
    try { return { ...(await loaders[name]()), warnings }; }
    catch (error) { warnings.push(`${name}: ${clean(error instanceof Error ? error.message : error, 100)}`); }
  }
  throw new Error(`所有反向地址解析服务失败: ${warnings.join("; ")}`);
}

async function resolveLocation(settings: EnvironmentInjectionSettings, session: GeoSession, deadlineMs: number): Promise<LocationSnapshot> {
  if (settings.locationMode === "manual") {
    const key = manualLocationCacheKey(settings);
    const hit = cached(session.location, key, settings.locationRefreshIntervalMinutes);
    if (hit) return hit;
    const location = await geocodeManual(settings.manualAddress, deadlineMs);
    checkGeoJob(session, deadlineMs);
    session.location = { key, cachedAt: Date.now(), value: location };
    return location;
  }

  ensureDeadline(deadlineMs);
  const timeout = Math.max(1, Math.min(secondsRemaining(deadlineMs), settings.injectionTimeoutSeconds));
  let raw;
  try { raw = await within(Tools.System.getLocation(settings.usePreciseLocation, timeout, false), deadlineMs); }
  catch { throw new Error("设备定位失败或超时，请检查定位权限"); }
  const latitude = Number(raw?.latitude);
  const longitude = Number(raw?.longitude);
  if (raw?.latitude == null || raw?.longitude == null || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180) throw new Error("定位坐标不可用");

  checkGeoJob(session, deadlineMs);
  const key = automaticLocationCacheKey(settings, latitude, longitude);
  // Invalidate immediately on movement, even while reverse geocoding is slow.
  if (session.location?.key !== key) {
    session.location = undefined;
    session.weather = undefined;
  }
  const rawSnapshot = {
    latitude,
    longitude,
    accuracy: Number.isFinite(Number(raw?.accuracy)) ? Number(raw.accuracy) : null,
    provider: clean(raw?.provider, 40) || "device",
    timestamp: Number.isFinite(Number(raw?.timestamp)) ? Number(raw.timestamp) : Date.now(),
  };
  if (session.location && isFresh(session.location, settings.locationRefreshIntervalMinutes)) {
    // A fresh fix must not extend the lifetime of an old address.
    session.location.value = { ...session.location.value, ...rawSnapshot };
    return session.location.value;
  }

  const address = await reverseAddress(settings.reverseGeocodingProvider, latitude, longitude, deadlineMs, session);
  checkGeoJob(session, deadlineMs);
  const location: LocationSnapshot = {
    ...rawSnapshot,
    label: address.label,
    city: address.city,
    region: address.region,
    country: address.country,
    addressProvider: address.provider,
    addressWarnings: address.warnings,
  };
  session.location = { key, cachedAt: Date.now(), value: location };
  return location;
}

function locationBlock(location: LocationSnapshot): string {
  return [
    "【当前位置】",
    `地址: ${location.label || "-"}`,
    `精度: ${location.accuracy && location.accuracy > 0 ? `${Math.round(location.accuracy)} m` : "-"}`,
    `定位源: ${location.provider || "-"}`,
    `地址源: ${location.addressProvider || "-"}`,
    ...(location.addressWarnings.length ? [`地址容错: ${location.addressWarnings.join("; ")}`] : []),
  ].join("\n");
}

const WMO_ZH: Record<number, string> = {0:"晴",1:"大部晴朗",2:"局部多云",3:"阴",45:"雾",48:"雾凇",51:"小毛毛雨",53:"中等毛毛雨",55:"浓毛毛雨",61:"小雨",63:"中雨",65:"大雨",71:"小雪",73:"中雪",75:"大雪",80:"小阵雨",81:"中阵雨",82:"强阵雨",85:"小阵雪",86:"强阵雪",95:"雷暴",96:"雷暴伴小冰雹",99:"雷暴伴强冰雹"};
const WTTR_ZH: Record<number, string> = {113:"晴",116:"局部多云",119:"多云",122:"阴",143:"薄雾",149:"烟霾",176:"局部可能有雨",179:"局部可能有雪",200:"局部可能有雷暴",227:"风吹雪",230:"暴雪",248:"有雾",260:"冻雾",263:"局部毛毛雨",266:"小毛毛雨",293:"局部小雨",296:"小雨",299:"间歇性中雨",302:"中雨",305:"间歇性大雨",308:"大雨",323:"局部小雪",326:"小雪",329:"局部中雪",332:"中雪",335:"局部大雪",338:"大雪",353:"小阵雨",356:"中到大阵雨",359:"暴雨",368:"小阵雪",371:"中到大阵雪",386:"局部小雨伴雷电",389:"中到大雨伴雷电",392:"局部小雪伴雷电",395:"中到大雪伴雷电"};
const MET_ZH: Record<string, string> = {clearsky:"晴",cloudy:"多云",fair:"晴间多云",fog:"雾",partlycloudy:"局部多云",lightrain:"小雨",rain:"雨",heavyrain:"大雨",lightrainshowers:"小阵雨",rainshowers:"阵雨",heavyrainshowers:"强阵雨",lightsnow:"小雪",snow:"雪",heavysnow:"大雪",lightsnowshowers:"小阵雪",snowshowers:"阵雪",heavysnowshowers:"强阵雪",sleet:"雨夹雪",rainandthunder:"雨伴雷暴",heavyrainandthunder:"大雨伴雷暴"};

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function direction(degrees: unknown): string {
  const value = numberOrNull(degrees);
  if (value === null) return "";
  const names = ["北", "东北", "东", "东南", "南", "西南", "西", "西北"];
  return names[Math.round((((value % 360) + 360) % 360) / 45) % 8];
}

async function fetchOpenMeteo(location: LocationSnapshot, deadlineMs: number) {
  const data = await httpJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude.toFixed(6)}&longitude=${location.longitude.toFixed(6)}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m&temperature_unit=celsius&wind_speed_unit=kmh&timezone=auto`,
    deadlineMs
  );
  const c = data?.current;
  if (!c) throw new Error("Open-Meteo 没有返回当前天气");
  return { condition: WMO_ZH[Number(c.weather_code)] || `天气代码 ${c.weather_code}`, temperature:numberOrNull(c.temperature_2m), feelsLike:numberOrNull(c.apparent_temperature), humidity:numberOrNull(c.relative_humidity_2m), windSpeed:numberOrNull(c.wind_speed_10m), windDirection:direction(c.wind_direction_10m), source:"Open-Meteo" };
}

async function fetchMetNorway(location: LocationSnapshot, deadlineMs: number) {
  const data = await httpJson(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${location.latitude.toFixed(4)}&lon=${location.longitude.toFixed(4)}`, deadlineMs);
  const current = data?.properties?.timeseries?.[0];
  if (!current) throw new Error("MET Norway 没有返回当前天气");
  const d = current.data?.instant?.details || {};
  const summary = current.data?.next_1_hours?.summary || current.data?.next_6_hours?.summary || {};
  const code = clean(summary.symbol_code, 80).replace(/_(day|night|polartwilight)$/, "");
  const wind = numberOrNull(d.wind_speed);
  return { condition:MET_ZH[code] || code || "未知", temperature:numberOrNull(d.air_temperature), feelsLike:null, humidity:numberOrNull(d.relative_humidity), windSpeed:wind === null ? null : wind * 3.6, windDirection:direction(d.wind_from_direction), source:"MET Norway" };
}

async function fetchWttr(location: LocationSnapshot, deadlineMs: number) {
  const data = await httpJson(`https://wttr.in/${location.latitude.toFixed(4)},${location.longitude.toFixed(4)}?format=j1&lang=zh-cn`, deadlineMs, 6);
  const c = data?.current_condition?.[0];
  if (!c) throw new Error("wttr.in 没有返回当前天气");
  const localized = clean(c?.["lang_zh-cn"]?.[0]?.value || c?.lang_zh?.[0]?.value || c?.lang_xx?.[0]?.value, 80);
  const english = clean(c?.weatherDesc?.[0]?.value, 80);
  const condition = /[\u3400-\u9fff]/.test(localized) ? localized : WTTR_ZH[Number(c.weatherCode)] || english || localized || "未知";
  return { condition, temperature:numberOrNull(c.temp_C), feelsLike:numberOrNull(c.FeelsLikeC), humidity:numberOrNull(c.humidity), windSpeed:numberOrNull(c.windspeedKmph), windDirection:clean(c.winddir16Point, 20), source:"wttr.in" };
}

async function fetchWeather(
  provider: WeatherProvider,
  location: LocationSnapshot,
  deadlineMs: number,
  session: GeoSession,
  refreshIntervalMinutes: number
): Promise<Weather> {
  const key = weatherCacheKey(provider, location);
  const hit = cached(session.weather, key, refreshIntervalMinutes);
  if (hit) return hit;
  const loaders = {
    "open-meteo": () => fetchOpenMeteo(location, deadlineMs),
    "met-norway": () => fetchMetNorway(location, deadlineMs),
    "wttr.in": () => fetchWttr(location, deadlineMs),
  } as const;
  let weather: Weather | undefined;
  if (provider === "auto") {
    const warnings: string[] = [];
    for (const name of ["open-meteo", "met-norway", "wttr.in"] as const) {
      try {
        const result = await loaders[name]();
        weather = warnings.length
          ? { ...result, fallback: `${warnings.join("; ")}; 已使用 ${result.source}` }
          : result;
        break;
      } catch (error) {
        warnings.push(`${name}: ${clean(error instanceof Error ? error.message : error, 160)}`);
        checkGeoJob(session, deadlineMs);
      }
    }
    if (!weather) throw new Error(`所有天气服务失败: ${warnings.join("; ")}`);
  } else if (provider === "open-meteo") {
    weather = await loaders[provider]();
  } else {
    try {
      weather = await loaders[provider]();
    } catch (error) {
      checkGeoJob(session, deadlineMs);
      const fallback = await loaders["open-meteo"]();
      weather = {
        ...fallback,
        fallback: `${provider}: ${clean(error instanceof Error ? error.message : error, 160)}; 已使用 Open-Meteo`,
      };
    }
  }
  checkGeoJob(session, deadlineMs);
  session.weather = { key, cachedAt: Date.now(), value: weather };
  return weather;
}

function weatherBlock(weather: Weather, location: LocationSnapshot): string {
  const temp = weather.temperature === null ? "-" : `${Number(weather.temperature).toFixed(Number.isInteger(weather.temperature) ? 0 : 1)}°C`;
  const feels = weather.feelsLike === null ? "" : ` (体感: ${Number(weather.feelsLike).toFixed(Number.isInteger(weather.feelsLike) ? 0 : 1)}°C)`;
  const humidity = weather.humidity === null ? "-" : `${Math.round(weather.humidity)}%`;
  const wind = weather.windSpeed === null ? "-" : `${Number(weather.windSpeed).toFixed(1).replace(/\.0$/, "")} km/h${weather.windDirection ? ` ${weather.windDirection}` : ""}`;
  return [
    "【当前天气】",
    `地点: ${location.label || "-"}`,
    `天气: ${weather.condition || "-"}`,
    `温度: ${temp}${feels}`,
    `湿度: ${humidity}`,
    `风速: ${wind}`,
    `来源: ${weather.source}`,
    ...(weather.fallback ? [`天气容错: ${weather.fallback}`] : []),
  ].join("\n");
}

// Freeze only what was available BEFORE this send. An address can be ready
// while the weather request is still in flight. Each has its own expiry.
function readyGeo(settings: EnvironmentInjectionSettings, session: GeoSession): GeoBlocks {
  const result = { location: "", weather: "" };
  const fix = session.location;
  if (!fix) return result;
  if (settings.injectLocation && isFresh(fix, settings.locationRefreshIntervalMinutes)) {
    result.location = locationBlock(fix.value);
  }
  if (settings.injectWeather) {
    const weather = cached(session.weather, weatherCacheKey(settings.weatherProvider, fix.value), settings.weatherRefreshIntervalMinutes);
    if (weather) result.weather = weatherBlock(weather, fix.value);
  }
  return result;
}

async function collectGeo(settings: EnvironmentInjectionSettings, session: GeoSession, deadlineMs: number): Promise<GeoBlocks> {
  const result = { location: "", weather: "" };
  let location: LocationSnapshot;
  try {
    location = await resolveLocation(settings, session, deadlineMs);
  } catch (error) {
    session.location = undefined;
    session.weather = undefined;
    if (settings.injectLocation) result.location = errorBlock("【当前位置】", error);
    if (settings.injectWeather) result.weather = errorBlock("【当前天气】", error);
    return { ...result, failed: "location" };
  }
  if (settings.injectLocation) result.location = locationBlock(location);
  if (settings.injectWeather && session === geoSession) {
    try {
      const weather = await fetchWeather(settings.weatherProvider, location, deadlineMs, session, settings.weatherRefreshIntervalMinutes);
      result.weather = weatherBlock(weather, location);
    } catch (error) {
      session.weather = undefined;
      return { ...result, weather: errorBlock("【当前天气】", error), failed: "weather" };
    }
  }
  return result;
}

// Like message_insert, never await a cache miss in either prompt hook. A
// preview may join the same bounded job; a manual test takes a fresh session.
function geoForTurn(settings: EnvironmentInjectionSettings, deadlineMs: number, force: boolean, sending: boolean): GeoBlocks | Promise<GeoBlocks> {
  const empty = { location: "", weather: "" };
  if (!settings.injectWeather && !settings.injectLocation) return empty;
  const key = geoKey(settings);
  if (force || geoSession?.key !== key) geoSession = { key };
  if (geoSession.pending && Date.now() >= geoSession.pending.deadline) {
    // The runtime may have suspended the old timer. Retire only that job.
    geoSession = { key, location: geoSession.location, weather: geoSession.weather };
  }
  const session = geoSession;
  const ready = readyGeo(settings, session);
  // Automatic mode still samples coordinates before reusing address/weather
  // data in each collection. The caller sees the previous completed sample.
  if (settings.locationMode === "manual" && (!settings.injectLocation || ready.location) &&
      (!settings.injectWeather || ready.weather)) return ready;
  if (!session.pending) {
    const task = collectGeo(settings, session, deadlineMs).finally(() => { session.pending = undefined; });
    session.pending = { deadline: deadlineMs, task };
    if (sending) {
      void task.then(blocks => {
        if (geoSession !== session) return;
        if (blocks.failed) console.warn(`environment: background ${blocks.failed} unavailable; retry on next send`);
        else console.verbose?.(3, "environment: background location/weather ready");
      }).catch(() => console.warn("environment: background collection failed"));
    }
  }
  return sending ? ready : session.pending.task;
}

function currentDateString(timestampMs: number): string { return dateText(new Date(timestampMs)); }

function calendarBlock(calendar: CalendarContext): string {
  return [
    `日历: 星期${calendar.weekDayName}｜${calendar.dayType}`,
    ...(calendar.holidayName ? [`今日节假日: ${calendar.holidayName}`] : []),
    ...(calendar.lunarDate ? [`农历: ${calendar.lunarDate}`] : []),
    ...(calendar.nextHoliday ? [`下个节假日: ${calendar.nextHoliday.name} ${calendar.nextHoliday.date}（还有${calendar.nextHoliday.daysUntil}天）`] : []),
    `日历来源: ${calendar.source}`,
  ].join("\n");
}

function anniversariesBlock(settings: EnvironmentInjectionSettings, today: string, userLabel: string, characterLabel: string): string {
  if (!settings.anniversariesEnabled) return "";
  const events = collectAnniversaries(settings, today, userLabel, characterLabel);
  if (!events.length) return "";
  return [
    "【生日和纪念日】",
    ...events.map(event => {
      if (event.isToday) {
        const suffix = event.years === null ? "" : event.type === "birthday" ? `（${event.years}岁）` : `（第${event.years}年）`;
        return `- 今天是${event.name}${suffix}`;
      }
      const suffix = event.years === null ? "" : event.type === "birthday" ? `，届时${event.years}岁` : `，届时第${event.years}年`;
      return `- ${event.name}，日期${event.date}，下次${event.nextDate}（还有${event.daysUntil}天${suffix}）`;
    }),
  ].join("\n");
}

function wellbeingBlock(settings: EnvironmentInjectionSettings, today: string, userLabel: string, characterLabel: string): string {
  const lines: string[] = [];
  const userPregnancy = settings.pregnancyEnabled ? calculatePregnancyStatus(settings.userPregnancyStartDate, today) : null;
  const characterPregnancy = settings.pregnancyEnabled ? calculatePregnancyStatus(settings.characterPregnancyStartDate, today) : null;
  if (settings.cycleEnabled) {
    for (const entry of collectCycleStatuses(settings, today, userLabel, characterLabel)) {
      if ((entry.owner === "user" && userPregnancy) || (entry.owner === "character" && characterPregnancy)) continue;
      lines.push(`- ${entry.label}: ${entry.status.description}；最近一次经期 ${entry.status.recentStartDate} 至 ${entry.status.recentEndDate}；下次预计月经来潮 ${entry.status.nextStartDate}；下次预计月经结束 ${entry.status.nextEndDate}`);
    }
  }
  for (const [label, pregnancy] of [[userLabel, userPregnancy], [characterLabel, characterPregnancy]] as const) {
    if (pregnancy) lines.push(`- ${label}: 孕${pregnancy.week}周，第${pregnancy.trimester}孕期；${pregnancy.statusText}；预产期 ${pregnancy.dueDate}`);
  }
  return lines.length ? ["【角色生理状态】", ...lines].join("\n") : "";
}

export async function buildEnvironmentContent(
  settingsInput?: EnvironmentInjectionSettings,
  forceRefresh = false,
  activeCharacterName = "",
  sampledAt = Date.now(),
  deadline?: number,
  purpose: "preview" | "send" = "preview"
): Promise<string> {
  const settings = sanitizeSettings(settingsInput || await loadSettings(), 200);
  // Background requests and previews keep the configured collection budget.
  // The send path only waits for local data, reserving time for the index.
  const deadlineMs = Date.now() + settings.injectionTimeoutSeconds * 1000;
  const deviceDeadline = deadline === undefined ? deadlineMs : deadline - 350;
  const sending = purpose === "send";
  const today = currentDateString(sampledAt);
  const userLabel = settings.userName || "用户";
  const characterLabel = clean(activeCharacterName, 80) || settings.characterName || "角色";
  // Use one instant for both blocks at midnight.
  const now = new Date(sampledAt);
  const timeContent = settings.injectTime ? buildTimeBlock(now) : "";
  const dateContent = settings.injectDate ? buildDateBlock(now) : "";
  const geo = geoForTurn(settings, deadlineMs, forceRefresh, sending);
  const calendar = settings.injectCalendar
    ? getCalendarContext(today, settings.countryCode, url => httpJson(url, deadlineMs, 8),
      { sending, force: forceRefresh, deadline: deadlineMs })
      .then(value => value ? calendarBlock(value) : "")
      .catch(error => `日历错误: ${clean(error instanceof Error ? error.message : error, 240)}`)
    : "";
  let batteryContent = "";
  let deviceContent = "";

  if (settings.injectBattery || settings.injectDevice) {
    try {
      ensureDeadline(deviceDeadline);
      const info = await within(Tools.System.getDeviceInfo(), Math.min(deviceDeadline, Date.now() + 2000));
      if (settings.injectDevice) deviceContent = readDeviceBlock(info, settings.customDeviceName);
      if (settings.injectBattery) batteryContent = readBatteryBlock(info);
    } catch (error) {
      if (settings.injectBattery) batteryContent = errorBlock("【当前电量】", "电池状态不可用");
      if (settings.injectDevice && !deviceContent) deviceContent = errorBlock("【设备信息】", "设备信息不可用");
    }
  }
  const { weather: weatherContent, location: locationContent } = await geo;
  const calendarContent = await calendar;

  const realityDetails = [timeContent, dateContent, calendarContent, weatherContent, locationContent, batteryContent, deviceContent]
    .filter(content => content.trim());
  const realityBlock = realityDetails.length ? ["【现实环境信息】", ...realityDetails].join("\n\n") : "";
  return [
    realityBlock,
    anniversariesBlock(settings, today, userLabel, characterLabel),
    wellbeingBlock(settings, today, userLabel, characterLabel),
  ].filter(content => content.trim()).join("\n\n");
}

export async function buildEnvironmentPreview(
  settingsInput?: EnvironmentInjectionSettings,
  forceRefresh = false,
  activePrompt?: ActivePrompt
): Promise<string> {
  const settings = resolveCharacterSettings(settingsInput || await loadSettings(), activePrompt);
  if (!settings.masterEnabled || !matchesBoundCharacterCard(settings, activePrompt)) return "";
  const content = await buildEnvironmentContent(settings, forceRefresh, settings.characterName);
  return content && settings.persistInjectedContent ? `${SNAPSHOT_NOTE}\n${content}` : content;
}

function buildAttachment(content: string, snapshotId?: string): string {
  const now = Date.now();
  const id = snapshotId || `${ATTACHMENT_ID_PREFIX}${now}`;
  const fileName = `${ATTACHMENT_FILE_PREFIX}${formatTimestamp(now).replace(/[: ]/g, "-")}`;
  return `<attachment id="${escapeXml(id)}" filename="${escapeXml(fileName)}" type="text/plain" size="${content.length}">${escapeXml(content)}</attachment>`;
}

export type CharacterCardOption = { id: string; name: string };

export function matchesBoundCharacterCard(
  settings: EnvironmentInjectionSettings,
  activePrompt?: ActivePrompt | null
): boolean {
  if (settings.boundCharacterCardIds.length === 0) return true;
  return Boolean(activePrompt && activePrompt.type === "character_card" && settings.boundCharacterCardIds.includes(String(activePrompt.id || "").trim()));
}

export async function appendEnvironmentToMessage(
  messageText: string,
  activePrompt?: ActivePrompt | null,
  settingsSnapshot?: EnvironmentInjectionSettings,
  persistentChatId?: string,
  deadline?: number
): Promise<string | null> {
  const input = String(messageText || "");
  const settings = resolveCharacterSettings(settingsSnapshot || await loadSettings(), activePrompt);
  if (!settings.masterEnabled || !matchesBoundCharacterCard(settings, activePrompt) || !input.trim() || containsEnvironmentAttachment(input)) return null;
  const activeCharacterName = activePrompt?.type === "character_card" ? clean(activePrompt.name, 80) : "";
  const sampledAt = Date.now();
  const content = await buildEnvironmentContent(settings, false, activeCharacterName, sampledAt, deadline, "send");
  if (!content.trim()) return null;
  // Build the whole attachment locally, before waiting on any index operation.
  // Only an explicit match can suppress it; missing/invalid statuses never become text.
  const persist = !!persistentChatId && typeof ToolPkg.registerChatMessageHook === "function";
  const body = persist ? `${SNAPSHOT_NOTE}\n${content}` : content;
  let id = "";
  if (persist) {
    try {
      const token = CryptoJS.binary.randomHex(16);
      if (typeof token === "string" && /^[a-f0-9]{32}$/i.test(token)) id = SNAPSHOT_PREFIX + token;
    } catch { /* no token: ordinary attachment, no comparison baseline */ }
  }
  const tag = buildAttachment(body, id);
  if (typeof tag !== "string" || !tag.startsWith(`<attachment id="${ATTACHMENT_ID_PREFIX}`) || !tag.endsWith("</attachment>")) {
    console.warn("environment: invalid attachment; input unchanged");
    return null;
  }
  const attached = `${input}${/\s$/.test(input) ? "" : " "}${tag}`;
  if (persist && persistentChatId) {
    const scope = JSON.stringify([activePrompt?.type || "", activePrompt?.id || ""]);
    const trace = new SnapshotTrace();
    try {
      // Reserve time for the already built attachment if the index stalls.
      const cutoff = Math.min((deadline ?? Infinity) - 50, Date.now() + 2000);
      if (!id) {
        console.warn("environment: snapshot id unavailable; sending full attachment");
        await within(discardSnapshot(persistentChatId, trace), cutoff);
        return attached;
      }
      const decision = await within(prepareSnapshot(persistentChatId, scope, content, sampledAt,
        currentDateString(sampledAt), id, tag, trace), cutoff);
      if (decision === "unchanged") {
        console.verbose?.(3, "environment: snapshot unchanged");
        return null;
      }
      if (decision === "pending") console.verbose?.(3, "environment: snapshot pending");
      else {
        invalidateSnapshot(persistentChatId, id);
        console.warn("environment: invalid snapshot status; sending full attachment");
      }
    } catch (error) {
      invalidateSnapshot(persistentChatId, id);
      console.warn(`environment: snapshot index unavailable; ${trace.failure(error)}; sending full attachment`);
    }
  }
  return attached;
}

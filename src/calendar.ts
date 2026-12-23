declare function require(path: string): any;

const chineseDays = require("../vendor/chinese-days.min.js");
const DAY_MS = 86_400_000;
const WEEKDAYS_ZH = ["日", "一", "二", "三", "四", "五", "六"];
const NAGER_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
type Holiday = { date: string; name: string };
type CalendarOptions = { sending: boolean; force: boolean; deadline: number };
type YearSample = { value?: Holiday[]; startedAt: number; expiresAt: number; task?: Promise<Holiday[]> };
const nagerCache = new Map<string, YearSample>();

export function resetInternationalCalendar(): void {
  nagerCache.clear();
}

export type CalendarContext = {
  date: string;
  countryCode: string;
  weekDayName: string;
  dayType: string;
  isHoliday: boolean;
  isWorkday: boolean;
  isAdjustedWorkday: boolean;
  holidayName: string;
  lunarDate: string;
  nextHoliday: { date: string; name: string; daysUntil: number } | null;
  source: string;
};

function safeText(value: unknown, maxLength = 120): string {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f<>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function parseDate(dateString: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateString || ""));
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[3])) return null;
  return date;
}

function formatDate(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function addDays(dateString: string, amount: number): string {
  const date = parseDate(dateString);
  return date ? formatDate(new Date(date.getTime() + amount * DAY_MS)) : "";
}

function dayDifference(from: string, to: string): number {
  const left = parseDate(from);
  const right = parseDate(to);
  return left && right ? Math.round((right.getTime() - left.getTime()) / DAY_MS) : 0;
}

function holidayNames(detail: any): { name: string; localName: string } {
  const raw = safeText(detail?.name || "", 160);
  if (!raw || /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/i.test(raw)) return { name: "", localName: "" };
  const parts = raw.split(",").map(item => safeText(item, 80)).filter(Boolean);
  return { name: parts[0] || raw, localName: parts[1] || parts[0] || raw };
}

function lunarText(dateString: string): string {
  try {
    const lunar = chineseDays?.getLunarDate?.(dateString);
    if (!lunar) return "";
    return `${lunar.isLeap ? "闰" : ""}${safeText(lunar.lunarMonCN || lunar.monthStr, 20)}${safeText(lunar.lunarDayCN || lunar.dayStr, 20)}`;
  } catch {
    return "";
  }
}

function chinaCalendar(dateString: string): CalendarContext {
  if (!chineseDays?.getDayDetail || !chineseDays?.getLunarDate) throw new Error("chinese-days 未加载");
  const date = parseDate(dateString);
  if (!date) throw new Error("日历日期无效");
  // chinese-days otherwise silently classifies unpublished years by weekday.
  const covered = !!holidayNames(chineseDays.getDayDetail(dateString.slice(0, 4) + "-01-01")).localName;
  const detail = chineseDays.getDayDetail(dateString) || {};
  const names = holidayNames(detail);
  const isWorkday = covered && Boolean(chineseDays.isWorkday?.(dateString));
  const isHoliday = covered && Boolean(chineseDays.isHoliday?.(dateString));
  const adjustedWorkday = isWorkday && Boolean(names.localName);
  const namedHoliday = isHoliday && Boolean(names.localName);
  let nextHoliday: CalendarContext["nextHoliday"] = null;
  for (let offset = 1; offset <= 90; offset += 1) {
    const candidate = addDays(dateString, offset);
    const candidateNames = holidayNames(chineseDays.getDayDetail(candidate) || {});
    if (chineseDays.isHoliday?.(candidate) && candidateNames.localName) {
      nextHoliday = { date: candidate, name: candidateNames.localName, daysUntil: offset };
      break;
    }
  }
  return {
    date: dateString,
    countryCode: "CN",
    weekDayName: WEEKDAYS_ZH[date.getUTCDay()],
    dayType: !covered ? "本年度节假日和调休安排尚未收录" :
      adjustedWorkday ? "调休工作日" : namedHoliday ? "节假日" : isWorkday ? "工作日" : "周末",
    isHoliday,
    isWorkday,
    isAdjustedWorkday: adjustedWorkday,
    holidayName: namedHoliday ? names.localName : "",
    lunarDate: lunarText(dateString),
    nextHoliday,
    source: "chinese-days",
  };
}

/** Start a bounded request on a miss. Only a preview waits for its result. */
function nagerYear(
  year: number,
  countryCode: string,
  httpJson: (url: string) => Promise<any>,
  options: CalendarOptions
): Holiday[] | Promise<Holiday[]> | undefined {
  const key = `${year}:${countryCode}`;
  const now = Date.now();
  const hit = nagerCache.get(key);
  if (!options.force && hit && now >= hit.startedAt && now < hit.expiresAt) {
    return hit.value ?? (options.sending ? undefined : hit.task);
  }
  const sample: YearSample = { startedAt: now, expiresAt: options.deadline };
  nagerCache.set(key, sample);
  const load = async (): Promise<Holiday[]> => {
    const data = await httpJson(`https://date.nager.at/api/v3/PublicHolidays/${year}/${countryCode}`);
    if (nagerCache.get(key) !== sample || Date.now() >= options.deadline) throw new Error("日历请求已过期");
    if (!Array.isArray(data)) throw new Error("Nager.Date 返回结构无效");
    const value = data.map(item => ({
      date: safeText(item?.date, 10), name: safeText(item?.localName || item?.name, 120),
    })).filter(item => item.name && parseDate(item.date)?.getUTCFullYear() === year)
      .sort((left, right) => left.date.localeCompare(right.date));
    sample.startedAt = Date.now();
    sample.expiresAt = sample.startedAt + NAGER_CACHE_TTL_MS;
    sample.value = value;
    sample.task = undefined;
    return value;
  };
  sample.task = load();
  sample.task.catch(() => {
    if (nagerCache.get(key) !== sample) return;
    nagerCache.delete(key);
    if (options.sending) console.warn("environment: background calendar unavailable");
  });
  return options.sending ? undefined : sample.task;
}

async function internationalCalendar(
  dateString: string,
  countryCode: string,
  httpJson: (url: string) => Promise<any>,
  options: CalendarOptions
): Promise<CalendarContext | undefined> {
  const date = parseDate(dateString);
  if (!date) throw new Error("日历日期无效");
  const year = date.getUTCFullYear();
  for (const key of nagerCache.keys()) {
    if (key !== `${year}:${countryCode}` && key !== `${year + 1}:${countryCode}`) nagerCache.delete(key);
  }
  // Capture both ready values before yielding. A missing following year does
  // not hide a current-year holiday. Never chain a second request after disable.
  const [current, following] = await Promise.all([
    nagerYear(year, countryCode, httpJson, options),
    Promise.resolve(nagerYear(year + 1, countryCode, httpJson, options)).catch(() => undefined),
  ]);
  if (!current) return undefined;
  const today = current.find(item => item.date === dateString);
  const next = current.find(item => item.date > dateString) ?? following?.[0];
  const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
  return {
    date: dateString,
    countryCode,
    weekDayName: WEEKDAYS_ZH[date.getUTCDay()],
    dayType: today ? "节假日" : weekend ? "周末" : "工作日",
    isHoliday: Boolean(today),
    isWorkday: !today && !weekend,
    isAdjustedWorkday: false,
    holidayName: today?.name || "",
    lunarDate: "",
    nextHoliday: next ? { ...next, daysUntil: dayDifference(dateString, next.date) } : null,
    source: "Nager.Date",
  };
}

export async function getCalendarContext(
  dateString: string,
  countryCode: string,
  httpJson: (url: string) => Promise<any>,
  options: CalendarOptions = { sending: false, force: false, deadline: Date.now() + 10000 }
): Promise<CalendarContext | undefined> {
  const normalizedDate = formatDate(parseDate(dateString) || new Date());
  const normalizedCountry = /^[A-Z]{2}$/.test(String(countryCode || "").toUpperCase()) ? String(countryCode).toUpperCase() : "CN";
  return normalizedCountry === "CN"
    ? chinaCalendar(normalizedDate)
    : internationalCalendar(normalizedDate, normalizedCountry, httpJson, options);
}

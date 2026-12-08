import { AppDatabase, Customer, WeekStartDay } from '../types';
import { formatDate, formatDateBnDigits, toBengaliDigits } from './dateUtils';
import { addDaysYmd, getWeekStartDate, parseYmd } from './duePeriodUtils';
import { calculateCustomerDueAllocation, naturalCompareDueNumbers, toEnglishDigits } from './dueUtils';

export type PromisedDateQuickPreset = 'today' | 'tomorrow' | '+3' | '+7' | '+15';
export type PromisedDateStatus = 'none' | 'overdue' | 'today' | 'upcoming';

/**
 * Validates and normalizes an ISO YYYY-MM-DD string, ensuring the calendar date exists.
 */
export function normalizePromisedDateYmd(value?: string | null): string | undefined {
  if (!value) return undefined;
  const eng = toEnglishDigits(String(value).trim()).slice(0, 10);
  const m = eng.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return undefined;
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const day = parseInt(m[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() + 1 !== month || dt.getDate() !== day) {
    return undefined;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Parses user-typed promised date strings in DD/MM/YYYY, DD-MM-YYYY, DD/MM/YY, or YYYY-MM-DD
 * (accepting both English and Bengali digits). Rejects invalid calendar dates like 31/02/2026.
 */
export function parsePromisedDateInput(raw: string): { valid: boolean; ymd?: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { valid: true, ymd: undefined };
  }

  const eng = toEnglishDigits(trimmed);

  // 1. YYYY-MM-DD or YYYY/MM/DD
  const ymdMatch = eng.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10);
    const month = parseInt(ymdMatch[2], 10);
    const day = parseInt(ymdMatch[3], 10);
    const normalized = buildValidatedYmd(year, month, day);
    return normalized ? { valid: true, ymd: normalized } : { valid: false };
  }

  // 2. DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY or DD-MM-YY
  const dmyMatch = eng.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2}|\d{4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10);
    let year = parseInt(dmyMatch[3], 10);
    if (dmyMatch[3].length === 2) {
      year = 2000 + year;
    }
    const normalized = buildValidatedYmd(year, month, day);
    return normalized ? { valid: true, ymd: normalized } : { valid: false };
  }

  return { valid: false };
}

function buildValidatedYmd(year: number, month: number, day: number): string | undefined {
  if (year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) {
    return undefined;
  }
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() + 1 !== month || dt.getDate() !== day) {
    return undefined;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Formats YYYY-MM-DD into DD/MM/YYYY (Latin digits) for compact inputs/tables.
 */
export function formatPromisedDateInput(ymd?: string | null): string {
  const clean = normalizePromisedDateYmd(ymd);
  return clean ? formatDate(clean) : '';
}

/**
 * Formats YYYY-MM-DD into Bengali-digit DD/MM/YYYY (e.g. ২৫/১১/২০২৬).
 */
export function formatPromisedDateBn(ymd?: string | null): string {
  const clean = normalizePromisedDateYmd(ymd);
  return clean ? formatDateBnDigits(clean) : '';
}

/**
 * Computes YYYY-MM-DD for quick promised date buttons relative to `todayYmd`.
 */
export function getQuickPromisedDate(todayYmd: string, preset: PromisedDateQuickPreset): string {
  const base = normalizePromisedDateYmd(todayYmd) || new Date().toISOString().slice(0, 10);
  switch (preset) {
    case 'today':
      return base;
    case 'tomorrow':
      return addDaysYmd(base, 1);
    case '+3':
      return addDaysYmd(base, 3);
    case '+7':
      return addDaysYmd(base, 7);
    case '+15':
      return addDaysYmd(base, 15);
  }
}

/**
 * Determines whether an outstanding due's promisedDate is overdue, due today, or upcoming.
 * Settled/paid dues NEVER carry overdue or today indicators.
 */
export function getPromisedDateStatus(
  promisedDate?: string | null,
  todayYmd?: string,
  isPaid: boolean = false
): PromisedDateStatus {
  if (isPaid) return 'none';
  const clean = normalizePromisedDateYmd(promisedDate);
  if (!clean) return 'none';
  const today = normalizePromisedDateYmd(todayYmd) || new Date().toISOString().slice(0, 10);
  if (clean < today) return 'overdue';
  if (clean === today) return 'today';
  return 'upcoming';
}

/**
 * Checks if `promisedDate` falls inside the current 7-day calendar week anchored at `weekStartDay`.
 */
export function isPromisedDateInThisWeek(
  promisedDate: string | undefined | null,
  todayYmd: string,
  weekStartDay: WeekStartDay = 'saturday',
  isPaid: boolean = false
): boolean {
  if (isPaid) return false;
  const clean = normalizePromisedDateYmd(promisedDate);
  if (!clean) return false;
  const today = normalizePromisedDateYmd(todayYmd) || new Date().toISOString().slice(0, 10);
  const p = parseYmd(today);
  if (!p) return false;
  const weekStart = getWeekStartDate(today, weekStartDay);
  const weekEnd = addDaysYmd(weekStart, 6);
  return clean >= weekStart && clean <= weekEnd;
}

export interface CustomerPromisedDueEntry {
  dueId: string;
  dueNo: string;
  rawDueNo: string;
  promisedDate: string;
  remainingAmount: number;
}

export interface CustomerPromisedDateSummary {
  earliestDate?: string;
  additionalCount: number;
  entries: CustomerPromisedDueEntry[];
  tooltipText: string;
}

/**
 * Computes the customer's earliest promised payment date across OUTSTANDING dues only,
 * plus the count of additional promised-date dues `(+N)` and a Bengali tooltip listing them all.
 */
export function getCustomerPromisedDateSummary(
  customer: Customer,
  db: AppDatabase
): CustomerPromisedDateSummary {
  if (!customer || (Number(customer.currentDue) || 0) <= 0) {
    return { earliestDate: undefined, additionalCount: 0, entries: [], tooltipText: '' };
  }

  const alloc = calculateCustomerDueAllocation(customer, db);
  const entries: CustomerPromisedDueEntry[] = [];

  for (const d of alloc.outstandingDues) {
    const clean = normalizePromisedDateYmd(d.promisedDate);
    if (!clean) continue;
    entries.push({
      dueId: d.id,
      dueNo: d.dueNo,
      rawDueNo: d.rawDueNo,
      promisedDate: clean,
      remainingAmount: d.remainingAmount,
    });
  }

  entries.sort((a, b) => {
    if (a.promisedDate !== b.promisedDate) {
      return a.promisedDate.localeCompare(b.promisedDate);
    }
    return naturalCompareDueNumbers(a.rawDueNo || a.dueNo, b.rawDueNo || b.dueNo);
  });

  if (entries.length === 0) {
    return { earliestDate: undefined, additionalCount: 0, entries: [], tooltipText: '' };
  }

  const currency = db.settings?.currency || '৳';
  const tooltipText = entries
    .map(
      (e) =>
        `${e.dueNo ? `বাকি নং ${toBengaliDigits(e.rawDueNo || e.dueNo)}: ` : ''}পরিশোধ ${formatDateBnDigits(e.promisedDate)} (${currency}${toBengaliDigits(e.remainingAmount.toLocaleString())})`
    )
    .join('\n');

  return {
    earliestDate: entries[0].promisedDate,
    additionalCount: Math.max(0, entries.length - 1),
    entries,
    tooltipText,
  };
}

/**
 * Comparator sorting records by promisedDate ascending (earliest first, empty/paid last).
 */
export function comparePromisedDatesAsc(
  dateA?: string | null,
  dateB?: string | null
): number {
  const a = normalizePromisedDateYmd(dateA);
  const b = normalizePromisedDateYmd(dateB);
  if (a && b) return a.localeCompare(b);
  if (a && !b) return -1;
  if (!a && b) return 1;
  return 0;
}

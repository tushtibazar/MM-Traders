import { StockTransaction } from '../types';
import { formatDateBnDigits, toBengaliDigits } from './dateUtils';

export interface ProductLastReceivedInfo {
  dateYmd: string;        // Canonical YYYY-MM-DD from tx.date
  formattedDate: string;  // DD/MM/YYYY in Bengali digits (e.g. ১২/১০/২০২৬)
  isOpening: boolean;     // True when falling back to Opening Stock (no Stock Added entry)
  ageDays: number | null; // Whole days elapsed from todayDateStr (null if future date)
  ageText: string;        // e.g. "আজ", "১ দিন আগে", "১ মাস ১৪ দিন আগে", "১ বছর ২ মাস আগে"
  ageLabel: string;       // e.g. "(আজ)", "(১ মাস ১৪ দিন আগে)"
  ageLabelNoAgo: string;  // e.g. "(আজ)", "(১ মাস ১৪ দিন)"
}

export interface CalendarAgeBreakdown {
  totalDays: number;
  years: number;
  months: number;
  days: number;
}

export const getLocalTodayYmd = (now: Date = new Date()): string => {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Normalizes a date string ("YYYY-MM-DD", ISO timestamp, or "DD/MM/YYYY")
 * into canonical "YYYY-MM-DD" for chronological date comparison.
 */
export const normalizeTxDateYmd = (raw?: string | null): string | null => {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;

  // YYYY-MM-DD or ISO YYYY-MM-DDTHH:mm...
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY
  const dmyMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (y >= 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return null;
};

const parseYmdParts = (ymd: string): { y: number; m: number; d: number; utcMs: number } | null => {
  const normalized = normalizeTxDateYmd(ymd);
  if (!normalized) return null;
  const parts = normalized.split('-');
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return { y, m, d, utcMs: Date.UTC(y, m - 1, d) };
};

/**
 * Pure calendar arithmetic between receivedYmd (R) and todayYmd (T), both treated at midnight
 * in the same calendar timezone:
 * - months = full calendar months between R and T, clamping month-end anchor to target month's last day
 * - days = remaining days from (R + months) to T
 * Returns null if R > T (future date).
 */
export const calculateCalendarAge = (
  receivedYmd: string,
  todayYmd: string
): CalendarAgeBreakdown | null => {
  const r = parseYmdParts(receivedYmd);
  const t = parseYmdParts(todayYmd);
  if (!r || !t) return null;
  if (r.utcMs > t.utcMs) return null;

  const totalDays = Math.round((t.utcMs - r.utcMs) / 86400000);
  const totalMonths = Math.max(0, (t.y - r.y) * 12 + (t.m - r.m) - (t.d < r.d ? 1 : 0));

  const anchorMonthTotal = r.y * 12 + (r.m - 1) + totalMonths;
  const anchorY = Math.floor(anchorMonthTotal / 12);
  const anchorM = (anchorMonthTotal % 12) + 1;
  const anchorMonthLastDay = new Date(Date.UTC(anchorY, anchorM, 0)).getUTCDate();
  const anchorD = Math.min(r.d, anchorMonthLastDay);
  const anchorUtcMs = Date.UTC(anchorY, anchorM - 1, anchorD);

  const days = Math.max(0, Math.round((t.utcMs - anchorUtcMs) / 86400000));
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  return { totalDays, years, months, days };
};

/**
 * Single shared helper for formatting age text between a received date and today:
 * - < 1 month: "আজ" (0d), "১ দিন আগে", "১৪ দিন আগে", ...
 * - 1..11 months: "১ মাস আগে" or "১ মাস ১৪ দিন আগে"
 * - >= 12 months: "১ বছর আগে" or "১ বছর ২ মাস আগে" (days omitted)
 * - Future dates: returns "" (never negative numbers)
 */
export const formatReceivedAgeText = (
  receivedYmd: string,
  todayYmd: string,
  options?: { includeAgo?: boolean }
): string => {
  const age = calculateCalendarAge(receivedYmd, todayYmd);
  if (!age) return '';

  const includeAgo = options?.includeAgo !== false;
  const suffix = includeAgo ? ' আগে' : '';
  const totalMonths = age.years * 12 + age.months;

  if (totalMonths >= 12) {
    if (age.months === 0) {
      return `${toBengaliDigits(age.years)} বছর${suffix}`;
    }
    return `${toBengaliDigits(age.years)} বছর ${toBengaliDigits(age.months)} মাস${suffix}`;
  }

  if (totalMonths >= 1) {
    if (age.days === 0) {
      return `${toBengaliDigits(age.months)} মাস${suffix}`;
    }
    return `${toBengaliDigits(age.months)} মাস ${toBengaliDigits(age.days)} দিন${suffix}`;
  }

  if (age.days === 0) {
    return 'আজ';
  }
  return `${toBengaliDigits(age.days)} দিন${suffix}`;
};

export const formatReceivedAgeLabel = (
  receivedYmd: string,
  todayYmd: string,
  options?: { includeAgo?: boolean; withParens?: boolean }
): string => {
  const text = formatReceivedAgeText(receivedYmd, todayYmd, {
    includeAgo: options?.includeAgo,
  });
  if (!text) return '';
  return options?.withParens === false ? text : `(${text})`;
};

/**
 * Conservative width estimator in mm for Bengali/digit strings rendered at fontPt,
 * used to fit the received-date print line cleanly without altering fixed row heights.
 */
export const estimateReceivedLineWidthMm = (text: string, fontPt: number): number => {
  let emWidth = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (ch === ' ') {
      emWidth += 0.28;
    } else if (ch === ':' || ch === '/' || ch === '(' || ch === ')' || ch === '-' || ch === '.') {
      emWidth += 0.35;
    } else if ((code >= 0x09e6 && code <= 0x09ef) || (code >= 0x0030 && code <= 0x0039)) {
      emWidth += 0.55;
    } else if (code === 0x09cd) {
      // Bengali hasanta joins consonants into conjuncts
      emWidth += 0.0;
    } else if (
      (code >= 0x09be && code <= 0x09cc) ||
      code === 0x09d7 ||
      (code >= 0x0981 && code <= 0x0983) ||
      code === 0x09bc
    ) {
      emWidth += 0.24;
    } else if (code >= 0x0985 && code <= 0x09df) {
      emWidth += 0.68;
    } else {
      emWidth += 0.55;
    }
  }
  const ptToMm = 0.352778;
  return emWidth * fontPt * ptToMm;
};

export interface FittedPrintReceivedLine {
  text: string;
  fontPt: number;
}

export const fitReceivedDatePrintLine = (
  info: ProductLastReceivedInfo,
  availableWidthMm: number
): FittedPrintReceivedLine => {
  const baseDate = `প্রাপ্তি: ${info.formattedDate}${info.isOpening ? ' (শুরু)' : ''}`;
  if (!info.ageLabel) {
    return { text: baseDate, fontPt: 7.5 };
  }

  const fullText = `${baseDate} ${info.ageLabel}`;
  const noAgoText =
    info.ageLabelNoAgo && info.ageLabelNoAgo !== info.ageLabel
      ? `${baseDate} ${info.ageLabelNoAgo}`
      : fullText;

  // 1. Try full text at standard 7.5pt -> slight shrink down to 7.0pt (never below 7pt)
  for (const pt of [7.5, 7.2, 7.0]) {
    if (estimateReceivedLineWidthMm(fullText, pt) <= availableWidthMm) {
      return { text: fullText, fontPt: pt };
    }
  }

  // 2. Drop "আগে" first if still too long at 7.0pt
  if (noAgoText !== fullText) {
    for (const pt of [7.2, 7.0]) {
      if (estimateReceivedLineWidthMm(noAgoText, pt) <= availableWidthMm) {
        return { text: noAgoText, fontPt: pt };
      }
    }
  }

  // 3. Fallback: show only the date
  return { text: baseDate, fontPt: 7.0 };
};

/**
 * Builds a fast O(N) lookup map: productId -> latest received date info.
 * - Uses Stock Added (নতুন মাল: type 'purchase' / 'in', positive qty) by tx.date (NOT createdAt).
 * - Ignores daily outgoing, returns, damage, void_reversal, adjustments, and voided/cancelled entries.
 * - Falls back to Opening Stock with isOpening=true if no Stock Added entry exists.
 */
export const buildLastReceivedDateMap = (
  stockTransactions: StockTransaction[] = [],
  todayDateStr?: string
): Map<string, ProductLastReceivedInfo> => {
  const latestAddedYmd = new Map<string, string>();
  const latestOpeningYmd = new Map<string, string>();

  for (const tx of stockTransactions) {
    if (!tx || !tx.productId) continue;

    // Ignore voided / cancelled entries
    const txMeta = tx as StockTransaction & {
      status?: string;
      voided?: boolean;
      isVoided?: boolean;
    };
    const rawStatus = String(txMeta.status ?? '').trim().toLowerCase();
    if (
      rawStatus === 'void' ||
      rawStatus === 'voided' ||
      rawStatus === 'cancelled' ||
      rawStatus === 'canceled' ||
      Boolean(txMeta.voided) ||
      Boolean(txMeta.isVoided)
    ) {
      continue;
    }

    // Must be stock-IN (positive quantity)
    if (!(Number(tx.quantity) > 0)) continue;

    const ymd = normalizeTxDateYmd(tx.date);
    if (!ymd) continue;

    const type = String(tx.type || '').trim().toLowerCase();
    const note = String(tx.note || '').trim().toLowerCase();
    const id = String(tx.id || '').trim().toLowerCase();

    // Ignore daily outgoing, returns, void reversals, damage, and stock adjustments
    if (
      type === 'sale' ||
      type === 'out' ||
      type === 'return' ||
      type === 'void_reversal' ||
      type === 'damage' ||
      type === 'adjustment'
    ) {
      continue;
    }

    // Opening Stock transaction check
    const isOpeningEntry =
      type === 'opening' ||
      id.startsWith('st-open-') ||
      note.includes('opening') ||
      note.includes('প্রারম্ভিক') ||
      note.includes('শুরুর স্টক');

    if (isOpeningEntry) {
      const prev = latestOpeningYmd.get(tx.productId);
      if (!prev || ymd > prev) {
        latestOpeningYmd.set(tx.productId, ymd);
      }
      continue;
    }

    // Stock Added ("নতুন মাল যোগ করুন") check
    if (type === 'purchase' || type === 'in') {
      const prev = latestAddedYmd.get(tx.productId);
      if (!prev || ymd > prev) {
        latestAddedYmd.set(tx.productId, ymd);
      }
    }
  }

  const todayYmd = normalizeTxDateYmd(todayDateStr) || getLocalTodayYmd();

  const result = new Map<string, ProductLastReceivedInfo>();
  const productIds = new Set<string>([
    ...latestAddedYmd.keys(),
    ...latestOpeningYmd.keys(),
  ]);

  for (const productId of productIds) {
    const addedYmd = latestAddedYmd.get(productId);
    const openingYmd = latestOpeningYmd.get(productId);
    const chosenYmd = addedYmd || openingYmd;
    if (!chosenYmd) continue;

    const isOpening = !addedYmd && Boolean(openingYmd);
    const age = calculateCalendarAge(chosenYmd, todayYmd);
    const ageDays = age ? age.totalDays : null;
    const ageText = formatReceivedAgeText(chosenYmd, todayYmd, { includeAgo: true });
    const ageLabel = ageText ? `(${ageText})` : '';
    const ageTextNoAgo = formatReceivedAgeText(chosenYmd, todayYmd, { includeAgo: false });
    const ageLabelNoAgo = ageTextNoAgo ? `(${ageTextNoAgo})` : '';

    result.set(productId, {
      dateYmd: chosenYmd,
      formattedDate: formatDateBnDigits(chosenYmd),
      isOpening,
      ageDays,
      ageText,
      ageLabel,
      ageLabelNoAgo,
    });
  }

  return result;
};

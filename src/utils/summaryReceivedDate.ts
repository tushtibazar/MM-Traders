import { StockTransaction } from '../types';
import { formatDateBnDigits, toBengaliDigits } from './dateUtils';

export interface ProductLastReceivedInfo {
  dateYmd: string;       // Canonical YYYY-MM-DD from tx.date
  formattedDate: string; // DD/MM/YYYY in Bengali digits (e.g. ১২/১০/২০২৬)
  isOpening: boolean;    // True when falling back to Opening Stock (no Stock Added entry)
  ageDays: number | null; // Whole days elapsed from todayDateStr (null if future date)
  ageLabel: string;      // e.g. "(আজ)", "(১ দিন আগে)", "(২০ দিন আগে)"
}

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

const parseYmdToUtcMs = (ymd: string): number | null => {
  const parts = ymd.split('-');
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return Date.UTC(y, m - 1, d);
};

export const formatReceivedAgeLabel = (ageDays: number | null): string => {
  if (ageDays === null || ageDays < 0 || !Number.isFinite(ageDays)) return '';
  if (ageDays === 0) return '(আজ)';
  if (ageDays === 1) return '(১ দিন আগে)';
  return `(${toBengaliDigits(ageDays)} দিন আগে)`;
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

  const todayYmd = normalizeTxDateYmd(todayDateStr) || new Date().toISOString().slice(0, 10);
  const todayUtcMs = parseYmdToUtcMs(todayYmd);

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
    const entryUtcMs = parseYmdToUtcMs(chosenYmd);
    let ageDays: number | null = null;
    if (todayUtcMs !== null && entryUtcMs !== null) {
      const diff = Math.round((todayUtcMs - entryUtcMs) / 86400000);
      ageDays = diff >= 0 ? diff : null;
    }

    result.set(productId, {
      dateYmd: chosenYmd,
      formattedDate: formatDateBnDigits(chosenYmd),
      isOpening,
      ageDays,
      ageLabel: formatReceivedAgeLabel(ageDays),
    });
  }

  return result;
};

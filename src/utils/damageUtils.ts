import {
  DailyAccountItem,
  DailyAccountSheet,
  DamageAdjustment,
  DamageAdjustmentType,
} from '../types';
import {
  addDaysYmd,
  daysInMonth,
  formatYmd,
  isDateInRange,
  parseYmd,
  subtractMonthsClamped,
} from './duePeriodUtils';

export type DamageAdjustmentPeriodFilter =
  | 'today'
  | 'this_month'
  | 'last_month'
  | 'last_3_months'
  | 'this_year'
  | 'all'
  | 'custom';

export interface DamageAdjustmentWithBalances extends DamageAdjustment {
  balanceBefore: number;
  balanceAfter: number;
  typeLabel: string;
}

export interface DamageFilterSummary {
  totalDecreased: number;
  totalIncreased: number;
  netAdjustment: number;
  activeCount: number;
  voidedCount: number;
  totalCount: number;
}

export interface DamageAccountSummary {
  totalDailyDamage: number;
  totalDailyPieces: number;
  netAdjustment: number;
  activeAdjustmentCount: number;
  currentBalance: number;
  targetMonth: string; // YYYY-MM
  selectedMonthDamage: number;
  selectedMonthAdjustment: number;
  adjustmentsWithBalancesNewestFirst: DamageAdjustmentWithBalances[];
}

export function getDamageAdjustmentTypeLabel(type?: DamageAdjustmentType | string | null): string {
  switch (type) {
    case 'sent_to_company':
      return 'কোম্পানিতে পাঠানো';
    case 'company_claim':
      return 'ক্লেম/ক্রেডিট পেয়েছি';
    case 'correction':
      return 'সংশোধন';
    case 'other':
      return 'অন্যান্য';
    case 'legacy':
      return 'পুরনো সমন্বয়';
    default:
      return 'পুরনো সমন্বয়';
  }
}

export function getSheetDamageValue(sheet: DailyAccountSheet): number {
  if ((sheet.status as string) === 'void') return 0;
  if (Array.isArray(sheet.damageItems) && sheet.damageItems.length > 0) {
    const itemsSum = sheet.damageItems.reduce((sum: number, it: DailyAccountItem) => {
      const qty = Number(it.damageQty) || Number(it.issuedQty) || 0;
      const rate = Number(it.sellingPrice) || 0;
      const val = Number(it.damageValue) || qty * rate || 0;
      return sum + val;
    }, 0);
    if (itemsSum > 0) return itemsSum;
  }
  return Number(sheet.totalDamageValue) || 0;
}

export function getSheetDamagePieces(sheet: DailyAccountSheet): number {
  if ((sheet.status as string) === 'void') return 0;
  if (Array.isArray(sheet.damageItems) && sheet.damageItems.length > 0) {
    const itemsPieces = sheet.damageItems.reduce((sum: number, it: DailyAccountItem) => {
      const qty = Number(it.damageQty) || Number(it.issuedQty) || 0;
      return sum + qty;
    }, 0);
    if (itemsPieces > 0) return itemsPieces;
  }
  return Number(sheet.totalDamageQty) || 0;
}

export function getTotalDailyDamageValue(sheets: DailyAccountSheet[] = []): number {
  return sheets.reduce((sum, s) => sum + getSheetDamageValue(s), 0);
}

export function getTotalDailyDamagePieces(sheets: DailyAccountSheet[] = []): number {
  return sheets.reduce((sum, s) => sum + getSheetDamagePieces(s), 0);
}

export function getTotalActiveDamageAdjustment(adjustments: DamageAdjustment[] = []): number {
  return adjustments
    .filter((a) => a.status === 'active')
    .reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
}

/**
 * Computes live damage KPIs and recalculates balanceBefore / balanceAfter
 * chronologically from active entries in date and creation order so voiding
 * an earlier entry keeps all later figures accurate.
 */
export function computeDamageAccountSummary(
  dailySheets: DailyAccountSheet[] = [],
  damageAdjustments: DamageAdjustment[] = [],
  todayDateStr: string,
  selectedMonthFilter: string = 'all'
): DamageAccountSummary {
  const targetMonth =
    selectedMonthFilter && selectedMonthFilter !== 'all'
      ? selectedMonthFilter
      : todayDateStr.slice(0, 7);

  // Build normalized list of daily sheet damage points (date, createdAt, value, pieces)
  interface SheetDamagePoint {
    date: string;
    createdAt: string;
    value: number;
    pieces: number;
  }

  const sheetPoints: SheetDamagePoint[] = [];
  let totalDailyDamage = 0;
  let totalDailyPieces = 0;
  let selectedMonthDamage = 0;

  for (const s of dailySheets || []) {
    if ((s.status as string) === 'void') continue;
    const val = getSheetDamageValue(s);
    const pcs = getSheetDamagePieces(s);
    totalDailyDamage += val;
    totalDailyPieces += pcs;

    const sDate = (s.date || '').slice(0, 10);
    if (targetMonth && sDate.startsWith(targetMonth)) {
      selectedMonthDamage += val;
    }

    if (val > 0) {
      sheetPoints.push({
        date: sDate,
        createdAt: s.createdAt || '',
        value: val,
        pieces: pcs,
      });
    }
  }

  // Sort sheet points by date ASC, createdAt ASC for fast pointer walk
  sheetPoints.sort((a, b) => {
    const dc = a.date.localeCompare(b.date);
    if (dc !== 0) return dc;
    return a.createdAt.localeCompare(b.createdAt);
  });

  // Sort adjustments chronologically (date ASC, createdAt ASC, id ASC)
  const sortedAsc = [...(damageAdjustments || [])].sort((a, b) => {
    const dc = (a.date || '').localeCompare(b.date || '');
    if (dc !== 0) return dc;
    const cc = (a.createdAt || '').localeCompare(b.createdAt || '');
    if (cc !== 0) return cc;
    return (a.id || '').localeCompare(b.id || '');
  });

  let sheetIdx = 0;
  let cumulativeDailyUpToAdj = 0;
  let runningActiveAdj = 0;
  let activeAdjustmentCount = 0;
  let selectedMonthAdjustment = 0;

  const computedAsc: DamageAdjustmentWithBalances[] = sortedAsc.map((adj) => {
    const adjDate = (adj.date || '').slice(0, 10);
    const adjCreated = adj.createdAt || '';

    // Advance pointer over daily sheet damage entries occurring up to this adjustment
    while (sheetIdx < sheetPoints.length) {
      const sp = sheetPoints[sheetIdx];
      const isBeforeDate = sp.date < adjDate;
      const isSameDayAndNotLater =
        sp.date === adjDate && (!sp.createdAt || !adjCreated || sp.createdAt <= adjCreated);

      if (isBeforeDate || isSameDayAndNotLater) {
        cumulativeDailyUpToAdj += sp.value;
        sheetIdx++;
      } else {
        break;
      }
    }

    const amt = Number(adj.amount) || 0;
    const balanceBefore = cumulativeDailyUpToAdj + runningActiveAdj;
    const balanceAfter = balanceBefore + amt;

    if (adj.status === 'active') {
      runningActiveAdj += amt;
      activeAdjustmentCount += 1;
      if (targetMonth && adjDate.startsWith(targetMonth)) {
        selectedMonthAdjustment += amt;
      }
    }

    return {
      ...adj,
      balanceBefore,
      balanceAfter,
      typeLabel: getDamageAdjustmentTypeLabel(adj.type),
    };
  });

  const netAdjustment = runningActiveAdj;
  const currentBalance = totalDailyDamage + netAdjustment;

  // Return newest first for UI & print display
  const adjustmentsWithBalancesNewestFirst = computedAsc.slice().reverse();

  return {
    totalDailyDamage,
    totalDailyPieces,
    netAdjustment,
    activeAdjustmentCount,
    currentBalance,
    targetMonth,
    selectedMonthDamage,
    selectedMonthAdjustment,
    adjustmentsWithBalancesNewestFirst,
  };
}

export function getDamageFilterDateBounds(
  filterType: DamageAdjustmentPeriodFilter,
  todayDateStr: string,
  customStartDate?: string,
  customEndDate?: string
): { startDate: string | null; endDate: string | null; label: string } {
  const p = parseYmd(todayDateStr) || { year: 2026, month: 1, day: 1 };

  switch (filterType) {
    case 'today':
      return { startDate: todayDateStr, endDate: todayDateStr, label: 'আজ' };
    case 'this_month': {
      const start = formatYmd(p.year, p.month, 1);
      return { startDate: start, endDate: todayDateStr, label: 'এই মাস' };
    }
    case 'last_month': {
      const thisFirst = formatYmd(p.year, p.month, 1);
      const prevFirst = subtractMonthsClamped(thisFirst, 1);
      const pp = parseYmd(prevFirst)!;
      const prevLast = formatYmd(pp.year, pp.month, daysInMonth(pp.year, pp.month));
      return { startDate: prevFirst, endDate: prevLast, label: 'গত মাস' };
    }
    case 'last_3_months': {
      const start = addDaysYmd(subtractMonthsClamped(todayDateStr, 3), 1);
      return { startDate: start, endDate: todayDateStr, label: 'গত ৩ মাস' };
    }
    case 'this_year': {
      const start = formatYmd(p.year, 1, 1);
      return { startDate: start, endDate: todayDateStr, label: 'এই বছর' };
    }
    case 'custom': {
      const sRaw = customStartDate || todayDateStr;
      const eRaw = customEndDate || todayDateStr;
      const start = sRaw <= eRaw ? sRaw : eRaw;
      const end = sRaw <= eRaw ? eRaw : sRaw;
      return { startDate: start, endDate: end, label: 'কাস্টম' };
    }
    case 'all':
    default:
      return { startDate: null, endDate: null, label: 'সব সময়' };
  }
}

export function filterDamageAdjustments(
  adjustments: DamageAdjustmentWithBalances[],
  filterType: DamageAdjustmentPeriodFilter,
  todayDateStr: string,
  customStartDate?: string,
  customEndDate?: string
): {
  filtered: DamageAdjustmentWithBalances[];
  summary: DamageFilterSummary;
  filterLabel: string;
  startDate: string | null;
  endDate: string | null;
} {
  const { startDate, endDate, label } = getDamageFilterDateBounds(
    filterType,
    todayDateStr,
    customStartDate,
    customEndDate
  );

  const filtered = adjustments.filter((adj) => isDateInRange(adj.date, startDate, endDate));

  let totalDecreased = 0;
  let totalIncreased = 0;
  let activeCount = 0;
  let voidedCount = 0;

  for (const adj of filtered) {
    if (adj.status === 'active') {
      activeCount++;
      const amt = Number(adj.amount) || 0;
      if (amt < 0) {
        totalDecreased += Math.abs(amt);
      } else if (amt > 0) {
        totalIncreased += amt;
      }
    } else {
      voidedCount++;
    }
  }

  return {
    filtered,
    summary: {
      totalDecreased,
      totalIncreased,
      netAdjustment: totalIncreased - totalDecreased,
      activeCount,
      voidedCount,
      totalCount: filtered.length,
    },
    filterLabel: label,
    startDate,
    endDate,
  };
}

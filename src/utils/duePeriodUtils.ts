import { AppDatabase, Customer, CustomerLedgerEntry, WeekStartDay } from '../types';
import { formatDate, toBengaliDigits } from './dateUtils';
import { naturalCompareDueNumbers, normalizeDueNumber } from './dueUtils';

export type PeriodId =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'last_3_months'
  | 'last_1_year'
  | 'all_time'
  | 'custom';

export interface PeriodSummaryRow {
  id: PeriodId;
  label: string;
  startDate: string | null; // YYYY-MM-DD (inclusive), null for all_time
  endDate: string | null; // YYYY-MM-DD (inclusive), null for all_time
  rangeLabel: string; // e.g., "28/11/2026" or "01/11/2026 — 28/11/2026"
  newDueCount: number;
  newDueAmount: number;
  collectedAmount: number;
  remainingAmount: number;
  collectionRatePct: number | null; // null when newDueAmount === 0 -> display "-"
  totalCashCollectedInPeriod: number;
}

export interface MonthlyDueRow {
  monthKey: string; // YYYY-MM
  label: string; // e.g., "নভেম্বর ২০২৬"
  startDate: string; // YYYY-MM-01
  endDate: string; // YYYY-MM-DD (last day of month or today if current month)
  newDueCount: number;
  newDueAmount: number;
  collectedAmount: number;
  remainingAmount: number;
}

export interface PeriodReconciliation {
  unlinkedAdjustmentNet: number; // Net of "সংশোধন" ledger entries belonging to no single due
  allTimeRemaining: number;
  pageTotalOutstanding: number; // Sum of customer.currentDue across filtered active customers
  reconciledSum: number; // allTimeRemaining + unlinkedAdjustmentNet
  difference: number; // pageTotalOutstanding - reconciledSum
  isMatched: boolean;
}

export interface PeriodAllocatedDueItem {
  id: string;
  customerId: string;
  rawDueNo: string;
  date: string; // YYYY-MM-DD
  originalAmount: number;
  remainingAmount: number;
  collectedAmount: number;
}

export interface DuesByPeriodResult {
  periods: PeriodSummaryRow[];
  monthlyRows: MonthlyDueRow[];
  monthlyTotals: {
    newDueCount: number;
    newDueAmount: number;
    collectedAmount: number;
    remainingAmount: number;
  };
  reconciliation: PeriodReconciliation;
  filteredCustomerCount: number;
}

export interface PeriodFilterSelection {
  id: string; // PeriodId or `month:${YYYY-MM}`
  label: string;
  startDate: string | null;
  endDate: string | null;
}

const BENGALI_MONTH_NAMES = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const WEEK_START_TO_DOW: Record<WeekStartDay, number> = {
  sunday: 0,
  monday: 1,
  saturday: 6,
};

// ---------------------------------------------------------------------------
// PURE LOCAL CALENDAR MATH (No timezone drift)
// ---------------------------------------------------------------------------

export function parseYmd(ymd: string): { year: number; month: number; day: number } | null {
  const m = String(ymd || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return null;
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const day = parseInt(m[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function daysInMonth(year: number, month1to12: number): number {
  return new Date(year, month1to12, 0).getDate();
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const p = parseYmd(ymd);
  if (!p) return ymd;
  const dt = new Date(p.year, p.month - 1, p.day + deltaDays);
  return formatYmd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
}

/**
 * Subtracts `monthsBack` calendar months from `ymd`, clamping day-of-month
 * to the last valid day of the target month (e.g., 2026-05-31 minus 3 months -> 2026-02-28).
 */
export function subtractMonthsClamped(ymd: string, monthsBack: number): string {
  const p = parseYmd(ymd);
  if (!p) return ymd;
  const totalMonths = p.year * 12 + (p.month - 1) - monthsBack;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);
  const targetDay = Math.min(p.day, maxDay);
  return formatYmd(targetYear, targetMonth, targetDay);
}

/**
 * Returns the week-start YYYY-MM-DD date on or before `todayYmd` for the given WeekStartDay.
 */
export function getWeekStartDate(todayYmd: string, weekStartDay: WeekStartDay = 'saturday'): string {
  const p = parseYmd(todayYmd);
  if (!p) return todayYmd;
  const dt = new Date(p.year, p.month - 1, p.day);
  const currentDow = dt.getDay(); // 0=Sun..6=Sat
  const targetDow = WEEK_START_TO_DOW[weekStartDay] ?? 6;
  const diff = (currentDow - targetDow + 7) % 7;
  return addDaysYmd(todayYmd, -diff);
}

export function formatPeriodRangeLabel(startDate: string | null, endDate: string | null): string {
  if (!startDate && !endDate) return 'শুরু থেকে আজ পর্যন্ত';
  if (startDate && endDate && startDate === endDate) {
    return formatDate(startDate);
  }
  const s = startDate ? formatDate(startDate) : '...';
  const e = endDate ? formatDate(endDate) : '...';
  return `${s} — ${e}`;
}

export interface PeriodRangeDefinition {
  id: PeriodId;
  label: string;
  startDate: string | null;
  endDate: string | null;
  rangeLabel: string;
}

export function getPeriodRangeDefinitions(
  todayYmd: string,
  weekStartDay: WeekStartDay = 'saturday',
  customStartYmd?: string,
  customEndYmd?: string,
  earliestDueDate?: string | null
): PeriodRangeDefinition[] {
  const p = parseYmd(todayYmd) || { year: 2026, month: 1, day: 1 };

  // 1. আজ
  const todayRange: PeriodRangeDefinition = {
    id: 'today',
    label: 'আজ',
    startDate: todayYmd,
    endDate: todayYmd,
    rangeLabel: formatDate(todayYmd),
  };

  // 2. এই সপ্তাহ (weekStartDay through today)
  const weekStart = getWeekStartDate(todayYmd, weekStartDay);
  const thisWeekRange: PeriodRangeDefinition = {
    id: 'this_week',
    label: 'এই সপ্তাহ',
    startDate: weekStart,
    endDate: todayYmd,
    rangeLabel: formatPeriodRangeLabel(weekStart, todayYmd),
  };

  // 3. এই মাস (1st of current month through today)
  const thisMonthStart = formatYmd(p.year, p.month, 1);
  const thisMonthRange: PeriodRangeDefinition = {
    id: 'this_month',
    label: 'এই মাস',
    startDate: thisMonthStart,
    endDate: todayYmd,
    rangeLabel: formatPeriodRangeLabel(thisMonthStart, todayYmd),
  };

  // 4. গত মাস (full previous calendar month)
  const prevMonthStartRaw = subtractMonthsClamped(thisMonthStart, 1);
  const prevP = parseYmd(prevMonthStartRaw)!;
  const prevMonthEnd = formatYmd(prevP.year, prevP.month, daysInMonth(prevP.year, prevP.month));
  const lastMonthRange: PeriodRangeDefinition = {
    id: 'last_month',
    label: 'গত মাস',
    startDate: prevMonthStartRaw,
    endDate: prevMonthEnd,
    rangeLabel: formatPeriodRangeLabel(prevMonthStartRaw, prevMonthEnd),
  };

  // 5. গত ৩ মাস: (today minus 3 months clamped) + 1 day through today
  const threeMonthsStart = addDaysYmd(subtractMonthsClamped(todayYmd, 3), 1);
  const last3MonthsRange: PeriodRangeDefinition = {
    id: 'last_3_months',
    label: 'গত ৩ মাস',
    startDate: threeMonthsStart,
    endDate: todayYmd,
    rangeLabel: formatPeriodRangeLabel(threeMonthsStart, todayYmd),
  };

  // 6. গত ১ বছর: (today minus 12 months clamped) + 1 day through today
  const oneYearStart = addDaysYmd(subtractMonthsClamped(todayYmd, 12), 1);
  const last1YearRange: PeriodRangeDefinition = {
    id: 'last_1_year',
    label: 'গত ১ বছর',
    startDate: oneYearStart,
    endDate: todayYmd,
    rangeLabel: formatPeriodRangeLabel(oneYearStart, todayYmd),
  };

  // 7. সব সময়
  const allTimeRange: PeriodRangeDefinition = {
    id: 'all_time',
    label: 'সব সময়',
    startDate: null,
    endDate: null,
    rangeLabel: earliestDueDate
      ? `${formatDate(earliestDueDate)} — ${formatDate(todayYmd)}`
      : 'সকল তারিখ (শুরু থেকে আজ)',
  };

  // 8. কাস্টম
  const rawCStart = customStartYmd && parseYmd(customStartYmd) ? customStartYmd : thisMonthStart;
  const rawCEnd = customEndYmd && parseYmd(customEndYmd) ? customEndYmd : todayYmd;
  const cStart = rawCStart <= rawCEnd ? rawCStart : rawCEnd;
  const cEnd = rawCStart <= rawCEnd ? rawCEnd : rawCStart;
  const customRange: PeriodRangeDefinition = {
    id: 'custom',
    label: 'কাস্টম',
    startDate: cStart,
    endDate: cEnd,
    rangeLabel: formatPeriodRangeLabel(cStart, cEnd),
  };

  return [
    todayRange,
    thisWeekRange,
    thisMonthRange,
    lastMonthRange,
    last3MonthsRange,
    last1YearRange,
    allTimeRange,
    customRange,
  ];
}

export interface MonthBucketDefinition {
  monthKey: string; // YYYY-MM
  label: string;
  startDate: string;
  endDate: string;
}

export function getLast12MonthsDefinitions(todayYmd: string): MonthBucketDefinition[] {
  const p = parseYmd(todayYmd) || { year: 2026, month: 1, day: 1 };
  const anchorFirst = formatYmd(p.year, p.month, 1);
  const months: MonthBucketDefinition[] = [];

  for (let i = 0; i < 12; i++) {
    const firstDay = subtractMonthsClamped(anchorFirst, i);
    const mp = parseYmd(firstDay)!;
    const monthKey = `${String(mp.year).padStart(4, '0')}-${String(mp.month).padStart(2, '0')}`;
    const lastDayNum = daysInMonth(mp.year, mp.month);
    const endDay = i === 0 ? todayYmd : formatYmd(mp.year, mp.month, lastDayNum);
    const label = `${BENGALI_MONTH_NAMES[mp.month - 1]} ${toBengaliDigits(mp.year)}`;
    months.push({
      monthKey,
      label,
      startDate: firstDay,
      endDate: endDay,
    });
  }

  return months;
}

export function isDateInRange(
  dateStr: string | undefined | null,
  startDate: string | null,
  endDate: string | null
): boolean {
  if (!startDate && !endDate) return true;
  if (!dateStr) return false;
  const ymd = String(dateStr).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  if (startDate && ymd < startDate) return false;
  if (endDate && ymd > endDate) return false;
  return true;
}

function isUnlinkedAdjustmentEntry(l: CustomerLedgerEntry): boolean {
  if (l.type !== 'adjustment') return false;
  if (l.dueNo || l.dueId || l.dueRowId) return false;
  const ref = (l.referenceId || '').trim();
  if (!ref) return true;
  if (ref.toUpperCase().startsWith('DUE-') || /^\d+$/.test(ref)) {
    return false;
  }
  return true;
}

function extractLedgerDueRef(l: CustomerLedgerEntry): string {
  if (l.dueNo) return l.dueNo;
  if (l.referenceId && (l.referenceId.startsWith('DUE-') || /^[A-Za-z0-9\-_]+$/.test(l.referenceId))) {
    return l.referenceId;
  }
  return '';
}

// ---------------------------------------------------------------------------
// SINGLE-PASS ENGINE: FAST O(C + L + S + P) ALLOCATION & PERIOD AGGREGATION
// ---------------------------------------------------------------------------

export interface ComputeDuesByPeriodOptions {
  todayDateStr: string;
  weekStartDay?: WeekStartDay;
  customStartDate?: string;
  customEndDate?: string;
  selectedSrFilter?: string;
  selectedRouteFilter?: string;
  customerRouteMap?: Map<string, Set<string>>;
  isOwner?: boolean;
  currentUserUsername?: string;
  currentUserRole?: 'owner' | 'sr';
}

export function computeDuesByPeriodSummary(
  db: AppDatabase,
  options: ComputeDuesByPeriodOptions
): DuesByPeriodResult {
  const {
    todayDateStr,
    weekStartDay = 'saturday',
    customStartDate,
    customEndDate,
    selectedSrFilter = 'all',
    selectedRouteFilter = 'all',
    customerRouteMap,
    isOwner = true,
    currentUserUsername,
    currentUserRole = 'owner',
  } = options;

  // 1. Filter active customers according to role, SR filter, and Route filter
  let activeCustomers = (db.customers || []).filter((c) => c.status === 'active');

  if (!isOwner && currentUserRole === 'sr' && currentUserUsername) {
    const matchSr = (db.salesRepresentatives || []).find((s) => s.username === currentUserUsername);
    if (matchSr) {
      activeCustomers = activeCustomers.filter((c) => !c.assignedSrId || c.assignedSrId === matchSr.id);
    }
  }

  if (selectedSrFilter && selectedSrFilter !== 'all') {
    activeCustomers = activeCustomers.filter((c) => c.assignedSrId === selectedSrFilter);
  }

  if (selectedRouteFilter && selectedRouteFilter !== 'all' && customerRouteMap) {
    if (selectedRouteFilter === 'no_route') {
      activeCustomers = activeCustomers.filter((c) => {
        const routes = customerRouteMap.get(c.id);
        return !routes || routes.size === 0;
      });
    } else {
      activeCustomers = activeCustomers.filter((c) => {
        const routes = customerRouteMap.get(c.id);
        return routes ? routes.has(selectedRouteFilter) : false;
      });
    }
  }

  const filteredCustomerMap = new Map<string, Customer>();
  const nameToCustomerId = new Map<string, string>();
  const shopToCustomerId = new Map<string, string>();
  let pageTotalOutstanding = 0;

  for (const c of activeCustomers) {
    filteredCustomerMap.set(c.id, c);
    pageTotalOutstanding += Number(c.currentDue) || 0;
    if (c.name) nameToCustomerId.set(c.name.trim().toLowerCase(), c.id);
    if (c.shopName) shopToCustomerId.set(c.shopName.trim().toLowerCase(), c.id);
  }

  // Also keep full active customer lookup (unfiltered) for resolving sheet rows safely
  const allActiveCustomerById = new Map<string, Customer>();
  const allShopToId = new Map<string, string>();
  const allNameToId = new Map<string, string>();
  for (const c of db.customers || []) {
    if (c.status !== 'active') continue;
    allActiveCustomerById.set(c.id, c);
    if (c.shopName) allShopToId.set(c.shopName.trim().toLowerCase(), c.id);
    if (c.name) allNameToId.set(c.name.trim().toLowerCase(), c.id);
  }

  const resolveCustomerId = (
    customerId?: string,
    shopName?: string,
    customerName?: string
  ): string | null => {
    if (customerId) {
      return filteredCustomerMap.has(customerId) ? customerId : null;
    }
    const shopKey = shopName?.trim().toLowerCase();
    const nameKey = customerName?.trim().toLowerCase();
    const globalId =
      (shopKey ? allShopToId.get(shopKey) : undefined) ||
      (nameKey ? allNameToId.get(nameKey) : undefined);
    if (globalId && filteredCustomerMap.has(globalId)) return globalId;
    if (shopKey && shopToCustomerId.has(shopKey)) return shopToCustomerId.get(shopKey)!;
    if (nameKey && nameToCustomerId.has(nameKey)) return nameToCustomerId.get(nameKey)!;
    return null;
  };

  // 2. Identify voided sales and voided payments in ONE pass
  const voidedSaleRefs = new Set<string>();
  for (const s of db.sales || []) {
    if (s.status === 'void') {
      if (s.memoNo) voidedSaleRefs.add(s.memoNo);
      if (s.id) voidedSaleRefs.add(s.id);
    }
  }

  const voidedPaymentRefs = new Set<string>();
  for (const p of db.payments || []) {
    if (p.status === 'void') {
      if (p.receiptNo) voidedPaymentRefs.add(p.receiptNo);
      if (p.id) voidedPaymentRefs.add(p.id);
    }
  }

  for (const l of db.customerLedgers || []) {
    if (l.type === 'void_sale' && l.referenceId) {
      voidedSaleRefs.add(l.referenceId);
    } else if (l.type === 'void_payment' && l.referenceId) {
      voidedPaymentRefs.add(l.referenceId);
    }
  }

  // 3. Bucket ledger dues, credits, settled traces, and unlinked adjustments by customerId in ONE pass
  interface InternalCandidateDue {
    id: string;
    customerId: string;
    rawDueNo: string;
    date: string;
    amount: number;
    remaining: number;
    isSettled: boolean;
  }

  const customerDuesMap = new Map<string, InternalCandidateDue[]>();
  const customerSeenNormDueNos = new Map<string, Set<string>>();
  const seenLedgerIds = new Set<string>();
  const customerVoidedDueNos = new Map<string, Set<string>>();

  const customerCreditsMap = new Map<string, Array<{ referenceId?: string; amount: number }>>();
  const customerSettledTraceCreditsMap = new Map<
    string,
    Array<{ referenceId?: string; amount: number }>
  >();

  let totalUnlinkedAdjustmentNet = 0;
  const customerUnlinkedAdjMap = new Map<string, number>();

  // First record voided due numbers per customer so sheet duplicates of voided dues don't sneak back in
  for (const l of db.customerLedgers || []) {
    if (!filteredCustomerMap.has(l.customerId)) continue;
    if (l.status === 'voided' || l.type === 'void_due') {
      const norm = normalizeDueNumber(l.dueNo || l.referenceId);
      if (norm) {
        let set = customerVoidedDueNos.get(l.customerId);
        if (!set) {
          set = new Set<string>();
          customerVoidedDueNos.set(l.customerId, set);
        }
        set.add(norm);
      }
    }
  }

  for (const l of db.customerLedgers || []) {
    if (!filteredCustomerMap.has(l.customerId)) continue;
    if (
      l.status === 'voided' ||
      l.type === 'void_due' ||
      l.type === 'void_sale' ||
      l.type === 'void_payment'
    ) {
      continue;
    }

    if (l.type === 'sale' && l.referenceId && voidedSaleRefs.has(l.referenceId)) {
      continue;
    }
    if (l.type === 'payment' && l.referenceId && voidedPaymentRefs.has(l.referenceId)) {
      continue;
    }

    // Unlinked "সংশোধন" adjustment (not tied to any single due)
    if (isUnlinkedAdjustmentEntry(l)) {
      const net = (Number(l.debit) || 0) - (Number(l.credit) || 0);
      totalUnlinkedAdjustmentNet += net;
      customerUnlinkedAdjMap.set(
        l.customerId,
        (customerUnlinkedAdjMap.get(l.customerId) || 0) + net
      );
      continue;
    }

    // Settled due trace: never spills over to other dues
    if (l.type === 'settled_due') {
      const creditAmt = Number(l.credit) || 0;
      if (creditAmt > 0) {
        let list = customerSettledTraceCreditsMap.get(l.customerId);
        if (!list) {
          list = [];
          customerSettledTraceCreditsMap.set(l.customerId, list);
        }
        list.push({ referenceId: l.dueNo || l.referenceId, amount: creditAmt });
      }
      continue;
    }

    const debitAmt = Number(l.debit) || 0;
    const creditAmt = Number(l.credit) || 0;

    if (debitAmt > 0) {
      const refNo = extractLedgerDueRef(l);
      const normRef = normalizeDueNumber(refNo);
      if (normRef) {
        let seenSet = customerSeenNormDueNos.get(l.customerId);
        if (!seenSet) {
          seenSet = new Set<string>();
          customerSeenNormDueNos.set(l.customerId, seenSet);
        }
        seenSet.add(normRef);
      }
      seenLedgerIds.add(l.id);

      const isSettled = l.status === 'settled';
      let duesList = customerDuesMap.get(l.customerId);
      if (!duesList) {
        duesList = [];
        customerDuesMap.set(l.customerId, duesList);
      }
      duesList.push({
        id: l.id,
        customerId: l.customerId,
        rawDueNo: refNo || l.id,
        date: (l.date || '').slice(0, 10),
        amount: debitAmt,
        remaining: isSettled ? 0 : debitAmt,
        isSettled,
      });
    }

    if (creditAmt > 0) {
      let credList = customerCreditsMap.get(l.customerId);
      if (!credList) {
        credList = [];
        customerCreditsMap.set(l.customerId, credList);
      }
      credList.push({
        referenceId: l.dueNo || l.referenceId,
        amount: creditAmt,
      });
    }
  }

  // 4. Add unsaved daily sheet todayDueEntries (if not already in ledgers or voided)
  for (const s of db.dailySheets || []) {
    if ((s.status as string) === 'void') continue;
    const sheetDate = (s.date || '').slice(0, 10);
    for (const e of s.todayDueEntries || []) {
      const custId = resolveCustomerId(e.customerId, e.shopName, e.customerName);
      if (!custId) continue;
      if (e.ledgerId && seenLedgerIds.has(e.ledgerId)) continue;

      const norm = normalizeDueNumber(e.dueNo);
      if (norm) {
        const voidSet = customerVoidedDueNos.get(custId);
        if (voidSet && voidSet.has(norm)) continue;
        let seenSet = customerSeenNormDueNos.get(custId);
        if (seenSet && seenSet.has(norm)) continue;
        if (!seenSet) {
          seenSet = new Set<string>();
          customerSeenNormDueNos.set(custId, seenSet);
        }
        seenSet.add(norm);
      } else if (!e.dueNo) {
        continue;
      }

      const amt = Number(e.amount) || 0;
      if (amt <= 0) continue;

      let duesList = customerDuesMap.get(custId);
      if (!duesList) {
        duesList = [];
        customerDuesMap.set(custId, duesList);
      }
      duesList.push({
        id: e.id || `sheet-${s.id}-${e.dueNo}`,
        customerId: custId,
        rawDueNo: e.dueNo || e.id,
        date: sheetDate,
        amount: amt,
        remaining: amt,
        isSettled: false,
      });
    }
  }

  // 5. Run FIFO + Targeted collection allocation per customer
  const allAllocatedDues: PeriodAllocatedDueItem[] = [];
  let earliestDueDate: string | null = null;

  for (const cust of activeCustomers) {
    const dues = customerDuesMap.get(cust.id) || [];
    const credits = customerCreditsMap.get(cust.id) || [];
    const settledTraces = customerSettledTraceCreditsMap.get(cust.id) || [];
    const unlinkedAdj = customerUnlinkedAdjMap.get(cust.id) || 0;

    // Fallback for legacy customers with currentDue > 0 and zero ledger/sheet records
    if (
      dues.length === 0 &&
      credits.length === 0 &&
      unlinkedAdj === 0 &&
      (Number(cust.currentDue) || 0) > 0
    ) {
      dues.push({
        id: `gen-open-${cust.id}`,
        customerId: cust.id,
        rawDueNo: '০১',
        date: (cust.createdAt || todayDateStr).slice(0, 10),
        amount: Number(cust.currentDue) || 0,
        remaining: Number(cust.currentDue) || 0,
        isSettled: false,
      });
    }

    if (dues.length === 0) continue;

    // Sort oldest first (date ASC, then natural due number ASC)
    dues.sort((a, b) => {
      const dateComp = (a.date || '').localeCompare(b.date || '');
      if (dateComp !== 0) return dateComp;
      return naturalCompareDueNumbers(a.rawDueNo, b.rawDueNo);
    });

    // Apply settled trace credits ONLY to their exact referenced due
    for (const tr of settledTraces) {
      if (!tr.referenceId) continue;
      const normRef = normalizeDueNumber(tr.referenceId);
      const target = dues.find(
        (d) => d.id === tr.referenceId || (normRef && normalizeDueNumber(d.rawDueNo) === normRef)
      );
      if (target && target.remaining > 0) {
        target.remaining = Math.max(0, target.remaining - tr.amount);
      }
    }

    // Targeted collections first (any excess spills to generalCredits)
    let generalCredits = 0;
    for (const cred of credits) {
      if (cred.amount <= 0) continue;
      const normRef = normalizeDueNumber(cred.referenceId);
      const targetDue = normRef
        ? dues.find((d) => normalizeDueNumber(d.rawDueNo) === normRef && d.remaining > 0)
        : undefined;

      if (targetDue && targetDue.remaining > 0) {
        const deduction = Math.min(targetDue.remaining, cred.amount);
        targetDue.remaining -= deduction;
        const leftover = cred.amount - deduction;
        if (leftover > 0) generalCredits += leftover;
      } else {
        generalCredits += cred.amount;
      }
    }

    // General credits FIFO oldest-first
    if (generalCredits > 0) {
      for (const d of dues) {
        if (d.remaining > 0) {
          const deduction = Math.min(d.remaining, generalCredits);
          d.remaining -= deduction;
          generalCredits -= deduction;
          if (generalCredits <= 0) break;
        }
      }
    }

    for (const d of dues) {
      const rem = Math.max(0, d.remaining);
      const col = Math.max(0, d.amount - rem);
      if (d.date && /^\d{4}-\d{2}-\d{2}$/.test(d.date)) {
        if (!earliestDueDate || d.date < earliestDueDate) {
          earliestDueDate = d.date;
        }
      }
      allAllocatedDues.push({
        id: d.id,
        customerId: d.customerId,
        rawDueNo: d.rawDueNo,
        date: d.date,
        originalAmount: d.amount,
        remainingAmount: rem,
        collectedAmount: col,
      });
    }
  }

  // 6. Gather all deduplicated cash collections ("এই সময়ে মোট জমা") in ONE pass
  // Sources:
  //   a) db.payments (status !== 'void')
  //   b) db.customerLedgers (type === 'payment', credit > 0, not voided, not already represented in db.payments)
  //   c) db.dailySheets[].dueCollectionEntries (sheet.status !== 'void', unsaved, not already represented)
  interface CashCollectionPoint {
    date: string;
    amount: number;
  }

  const cashCollections: CashCollectionPoint[] = [];
  const seenReceiptNos = new Set<string>();
  const paymentMultiplicity = new Map<string, number>();

  const bumpKey = (key: string) => {
    paymentMultiplicity.set(key, (paymentMultiplicity.get(key) || 0) + 1);
  };
  const consumeKey = (key: string): boolean => {
    const count = paymentMultiplicity.get(key) || 0;
    if (count > 0) {
      paymentMultiplicity.set(key, count - 1);
      return true;
    }
    return false;
  };

  for (const p of db.payments || []) {
    if (p.status === 'void') continue;
    const amt = Number(p.amount) || 0;
    if (amt <= 0) continue;
    const custId = resolveCustomerId(p.customerId, p.shopName, p.customerName);
    if (!custId) continue;

    const pDate = (p.date || '').slice(0, 10);
    cashCollections.push({ date: pDate, amount: amt });

    if (p.receiptNo) seenReceiptNos.add(p.receiptNo);
    bumpKey(`${custId}|${pDate}|${amt}`);
  }

  for (const l of db.customerLedgers || []) {
    if (l.type !== 'payment') continue;
    if (l.status === 'voided') continue;
    if (l.referenceId && voidedPaymentRefs.has(l.referenceId)) continue;
    if (!filteredCustomerMap.has(l.customerId)) continue;

    const amt = Number(l.credit) || 0;
    if (amt <= 0) continue;

    if (l.referenceId && seenReceiptNos.has(l.referenceId)) continue;

    const lDate = (l.date || '').slice(0, 10);
    const key = `${l.customerId}|${lDate}|${amt}`;
    if (consumeKey(key)) {
      // Matched an existing Payment record created alongside this ledger entry
      continue;
    }
    cashCollections.push({ date: lDate, amount: amt });
    bumpKey(key);
  }

  for (const s of db.dailySheets || []) {
    if ((s.status as string) === 'void') continue;
    const sDate = (s.date || '').slice(0, 10);
    for (const e of s.dueCollectionEntries || []) {
      const amt = Number(e.amount) || 0;
      if (amt <= 0) continue;
      if (e.isSavedToLedger || e.ledgerId) continue;

      const custId = resolveCustomerId(e.customerId, e.shopName, e.customerName);
      if (!custId) continue;

      const key = `${custId}|${sDate}|${amt}`;
      if (consumeKey(key)) continue;

      cashCollections.push({ date: sDate, amount: amt });
    }
  }

  // 7. Build period rows in a single loop over allAllocatedDues & cashCollections
  const periodDefs = getPeriodRangeDefinitions(
    todayDateStr,
    weekStartDay,
    customStartDate,
    customEndDate,
    earliestDueDate
  );

  const periodAccum = periodDefs.map(() => ({
    newDueCount: 0,
    newDueAmount: 0,
    collectedAmount: 0,
    remainingAmount: 0,
    totalCashCollectedInPeriod: 0,
  }));

  // Monthly accumulators (Last 12 months) indexed by YYYY-MM for O(1) lookup
  const monthDefs = getLast12MonthsDefinitions(todayDateStr);
  const monthIndexMap = new Map<string, number>();
  const monthAccum = monthDefs.map((m, idx) => {
    monthIndexMap.set(m.monthKey, idx);
    return {
      newDueCount: 0,
      newDueAmount: 0,
      collectedAmount: 0,
      remainingAmount: 0,
    };
  });

  let allTimeRemaining = 0;

  for (const due of allAllocatedDues) {
    allTimeRemaining += due.remainingAmount;

    for (let i = 0; i < periodDefs.length; i++) {
      const def = periodDefs[i];
      if (isDateInRange(due.date, def.startDate, def.endDate)) {
        const acc = periodAccum[i];
        acc.newDueCount += 1;
        acc.newDueAmount += due.originalAmount;
        acc.collectedAmount += due.collectedAmount;
        acc.remainingAmount += due.remainingAmount;
      }
    }

    const mKey = due.date ? due.date.slice(0, 7) : '';
    const mIdx = monthIndexMap.get(mKey);
    if (mIdx !== undefined) {
      const mAcc = monthAccum[mIdx];
      mAcc.newDueCount += 1;
      mAcc.newDueAmount += due.originalAmount;
      mAcc.collectedAmount += due.collectedAmount;
      mAcc.remainingAmount += due.remainingAmount;
    }
  }

  for (const col of cashCollections) {
    for (let i = 0; i < periodDefs.length; i++) {
      const def = periodDefs[i];
      if (isDateInRange(col.date, def.startDate, def.endDate)) {
        periodAccum[i].totalCashCollectedInPeriod += col.amount;
      }
    }
  }

  const periods: PeriodSummaryRow[] = periodDefs.map((def, idx) => {
    const acc = periodAccum[idx];
    const collectionRatePct =
      acc.newDueAmount > 0 ? Math.min(100, Math.max(0, (acc.collectedAmount / acc.newDueAmount) * 100)) : null;

    return {
      id: def.id,
      label: def.label,
      startDate: def.startDate,
      endDate: def.endDate,
      rangeLabel: def.rangeLabel,
      newDueCount: acc.newDueCount,
      newDueAmount: acc.newDueAmount,
      collectedAmount: acc.collectedAmount,
      remainingAmount: acc.remainingAmount,
      collectionRatePct,
      totalCashCollectedInPeriod: acc.totalCashCollectedInPeriod,
    };
  });

  const monthlyRows: MonthlyDueRow[] = monthDefs.map((def, idx) => {
    const acc = monthAccum[idx];
    return {
      monthKey: def.monthKey,
      label: def.label,
      startDate: def.startDate,
      endDate: def.endDate,
      newDueCount: acc.newDueCount,
      newDueAmount: acc.newDueAmount,
      collectedAmount: acc.collectedAmount,
      remainingAmount: acc.remainingAmount,
    };
  });

  const monthlyTotals = monthlyRows.reduce(
    (tot, r) => ({
      newDueCount: tot.newDueCount + r.newDueCount,
      newDueAmount: tot.newDueAmount + r.newDueAmount,
      collectedAmount: tot.collectedAmount + r.collectedAmount,
      remainingAmount: tot.remainingAmount + r.remainingAmount,
    }),
    { newDueCount: 0, newDueAmount: 0, collectedAmount: 0, remainingAmount: 0 }
  );

  const reconciledSum = allTimeRemaining + totalUnlinkedAdjustmentNet;
  const difference = pageTotalOutstanding - reconciledSum;

  return {
    periods,
    monthlyRows,
    monthlyTotals,
    reconciliation: {
      unlinkedAdjustmentNet: totalUnlinkedAdjustmentNet,
      allTimeRemaining,
      pageTotalOutstanding,
      reconciledSum,
      difference,
      isMatched: Math.abs(difference) < 0.01,
    },
    filteredCustomerCount: activeCustomers.length,
  };
}

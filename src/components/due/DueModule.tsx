import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Wallet,
  Search,
  Filter,
  ArrowUpDown,
  HandCoins,
  FileDown,
  BookOpen,
  Phone,
  Store,
  Calendar,
  AlertCircle,
  Coins,
  CheckCircle2,
  Trash2,
  History,
  ShieldCheck,
  Check,
  AlertTriangle,
  RotateCcw,
  MapPin,
  Eye,
  ImageDown,
  Printer,
  Plus,
  X,
  Edit,
  Share2,
  Hash,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DEFAULT_ROUTES } from '../../services/storage';
import { formatDate, toBengaliDigits } from '../../utils/dateUtils';
import {
  formatDueNumber,
  matchesDueNumber,
  normalizeDueNumber,
  toEnglishDigits,
  sanitizeDueNumberInput,
  findDueNumberDuplicate,
  getNextFreeAutomaticDueNumber,
  getNextSuggestedDueNumber,
  naturalCompareDueNumbers,
  isDueNumberInRange,
  getCustomerDueNumbersInfo,
  compareCustomersByLastDueNumber,
  getMostRecentSavedDue,
  formatShortDueNumber,
  formatCompactDueNumber,
  formatCustomerFullDisplayName,
  buildDueNumberSearchIndex,
  searchDueNumberIndex,
  searchCustomersAndDues,
  DueNumberIndexEntry,
  calculateCustomerDueAllocation,
} from '../../utils/dueUtils';
import {
  getCustomerPromisedDateSummary,
  getPromisedDateStatus,
  isPromisedDateInThisWeek,
  comparePromisedDatesAsc,
  formatPromisedDateBn,
  normalizePromisedDateYmd,
  CustomerPromisedDateSummary,
} from '../../utils/promisedDateUtils';
import { formatMessageDateTime } from '../../utils/shareUtils';
import { generateDueReportPDF } from '../../services/pdfGenerator';
import { Customer, CustomerLedgerEntry } from '../../types';
import { PinPromptModal } from '../modals/PinPromptModal';
import { PromisedDatePicker } from '../common/PromisedDatePicker';
import { DueSmartSearch, DueSearchResultItem } from '../common/DueSmartSearch';
import { DueCollectionConfirmModal } from '../modals/DueCollectionConfirmModal';
import { DuePrintPreviewModal } from './DuePrintPreviewModal';
import { DuesByPeriodPanel } from './DuesByPeriodPanel';
import { DuesByPeriodPrintModal } from './DuesByPeriodPrintModal';
import {
  computeDuesByPeriodSummary,
  isDateInRange,
  PeriodFilterSelection,
  parseYmd,
  formatYmd,
} from '../../utils/duePeriodUtils';
import { CustomerEditModal } from '../modals/CustomerEditModal';
import { DueShareModal } from '../modals/DueShareModal';
import { AllDuesShareModal, AllDuesPrintScopeParams } from '../modals/AllDuesShareModal';

interface DueModuleProps {
  onOpenQuickPayment: (customerId: string) => void;
  onOpenCustomerLedger: (customer: Customer) => void;
}

export const DueModule: React.FC<DueModuleProps> = ({
  onOpenQuickPayment,
  onOpenCustomerLedger,
}) => {
  const {
    db,
    currentUser,
    totalOutstandingDue,
    todayNewDue,
    todayCollection,
    customersWithDue,
    todayDateStr,
    todayLessAmount,
    totalOutstandingLess,
    recordCustomerDue,
    recordDueCollection,
    settleDueEntry,
    voidDueEntry,
    deleteCustomer,
    updateCustomer,
    updateDueNumber,
    updateDuePromisedDate,
  } = useApp();

  const isOwner = currentUser.role === 'owner';
  const currency = db.settings.currency || '৳';

  // Helper to generate next sequential Due Number using persistent counter & gap-free allocator
  const getNextDueNumber = () => {
    return getNextFreeAutomaticDueNumber(db);
  };

  // Manual Due Entry Modal State ("+ বাকি এন্ট্রি" - Add Existing/Opening Due)
  const [isAddDueModalOpen, setIsAddDueModalOpen] = useState<boolean>(false);
  const [addDueCustomerName, setAddDueCustomerName] = useState<string>('');
  const [addDueSelectedCustomer, setAddDueSelectedCustomer] = useState<Customer | null>(null);
  const [addDuePhone, setAddDuePhone] = useState<string>('');
  const [addDueWhatsappPhone, setAddDueWhatsappPhone] = useState<string>('');
  const [addDueFacebookProfile, setAddDueFacebookProfile] = useState<string>('');
  const [addDueRoute, setAddDueRoute] = useState<string>('');
  const [addDueAmount, setAddDueAmount] = useState<string>('');
  const [addDueNumberInput, setAddDueNumberInput] = useState<string>('');
  const [addDueNumberError, setAddDueNumberError] = useState<string>('');
  const [addDueDate, setAddDueDate] = useState<string>(todayDateStr);
  const [addDueNote, setAddDueNote] = useState<string>('');
  const [addDueSuccessMsg, setAddDueSuccessMsg] = useState<string>('');
  const [addDueErrorMsg, setAddDueErrorMsg] = useState<string>('');
  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState<boolean>(false);
  const [addDueFoundFromDueNo, setAddDueFoundFromDueNo] = useState<string | null>(null);
  const [addDueHighlightIndex, setAddDueHighlightIndex] = useState<number>(0);
  const addDueOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Due Number Edit Modal State for Due Vouchers (No PIN needed)
  const [voucherToEditDueNo, setVoucherToEditDueNo] = useState<CustomerLedgerEntry | null>(null);
  const [editDueNoInput, setEditDueNoInput] = useState<string>('');
  const [editDueNoError, setEditDueNoError] = useState<string>('');
  const [editDueNoSuccess, setEditDueNoSuccess] = useState<string>('');

  // Customer delete state
  const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(null);
  const [isDeleteCustomerPinModalOpen, setIsDeleteCustomerPinModalOpen] = useState<boolean>(false);

  // Customer edit state
  const [customerToEdit, setCustomerToEdit] = useState<Customer | null>(null);
  const [customerEditTargetDueNo, setCustomerEditTargetDueNo] = useState<string | undefined>(undefined);
  const [isCustomerEditModalOpen, setIsCustomerEditModalOpen] = useState<boolean>(false);

  const handleOpenCustomerEdit = (cust: Customer, targetDueNo?: string) => {
    setCustomerToEdit(cust);
    setCustomerEditTargetDueNo(targetDueNo);
    setIsCustomerEditModalOpen(true);
  };

  // Customer share due state
  const [shareCustomer, setShareCustomer] = useState<Customer | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);
  const [isAllDuesShareModalOpen, setIsAllDuesShareModalOpen] = useState<boolean>(false);
  const [printScopeOverride, setPrintScopeOverride] = useState<AllDuesPrintScopeParams | null>(null);

  // Sub-tabs: 'customers' | 'search_collect' | 'collection_history' | 'due_vouchers'
  const [activeTab, setActiveTab] = useState<
    'customers' | 'search_collect' | 'collection_history' | 'due_vouchers'
  >('customers');

  // Customer List Filters & View Modes
  const [activeCustomerViewMode, setActiveCustomerViewMode] = useState<'by_customer' | 'by_due'>('by_customer');
  const [customerSortBy, setCustomerSortBy] = useState<
    'due_no' | 'amount_desc' | 'amount_asc' | 'name' | 'promised_date'
  >('due_no');
  const [promisedDateFilter, setPromisedDateFilter] = useState<
    'all' | 'today' | 'this_week' | 'overdue' | 'no_date'
  >('all');
  const [showPaidDues, setShowPaidDues] = useState<boolean>(false);
  const [dueRangeMin, setDueRangeMin] = useState<string>('');
  const [dueRangeMax, setDueRangeMax] = useState<string>('');
  const [jumpDueInput, setJumpDueInput] = useState<string>('');
  const [highlightedDueNo, setHighlightedDueNo] = useState<string | null>(null);

  const handleJumpToDue = (target?: string) => {
    const raw = (target !== undefined ? target : jumpDueInput).trim();
    if (!raw) return;
    const clean = toEnglishDigits(raw).trim();
    setHighlightedDueNo(clean);

    // If in by_due mode, scroll to the flat due row
    if (activeCustomerViewMode === 'by_due') {
      const el = document.getElementById(`flat-due-row-${clean.toLowerCase().replace(/[^a-z0-9]/g, '-')}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    // In by_customer mode, find the customer containing this due number
    const targetCust = db.customers.find((c) => {
      const info = customerDueNumbersInfoMap.get(c.id);
      if (!info) return false;
      return info.dueNos.some((n) => matchesDueNumber(n, clean));
    });

    if (targetCust) {
      const el = document.getElementById(`customer-row-${targetCust.id}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSrFilter, setSelectedSrFilter] = useState<string>('all');
  const [selectedRouteFilter, setSelectedRouteFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  // "সময় অনুযায়ী বাকি" (Dues by Period) state & drill-down filter
  const defaultCustomStart = useMemo(() => {
    const p = parseYmd(todayDateStr);
    return p ? formatYmd(p.year, p.month, 1) : todayDateStr;
  }, [todayDateStr]);
  const [customPeriodStartDate, setCustomPeriodStartDate] = useState<string>(defaultCustomStart);
  const [customPeriodEndDate, setCustomPeriodEndDate] = useState<string>(todayDateStr);
  const [selectedPeriodFilter, setSelectedPeriodFilter] = useState<PeriodFilterSelection | null>(null);
  const [isPeriodPrintModalOpen, setIsPeriodPrintModalOpen] = useState<boolean>(false);
  const [includeCustomInPeriodPrint, setIncludeCustomInPeriodPrint] = useState<boolean>(false);

  // Configured & known routes list
  const availableRoutes = useMemo(() => {
    const baseRoutes =
      db.settings.customRoutes !== undefined && Array.isArray(db.settings.customRoutes)
        ? db.settings.customRoutes
        : DEFAULT_ROUTES;
    const srRoutes = db.salesRepresentatives
      .map((sr) => sr.territory)
      .filter((t): t is string => Boolean(t && t.trim()));
    const sheetRoutes = (db.dailySheets || [])
      .map((s) => s.routeOrVan)
      .filter((r): r is string => Boolean(r && r.trim()));
    return Array.from(new Set([...baseRoutes, ...srRoutes, ...sheetRoutes]));
  }, [db.salesRepresentatives, db.settings.customRoutes, db.dailySheets]);

  // Extract key area words from route string (e.g. 'চকবাজার', 'বেগম বাজার', etc.)
  const getRouteKeywords = (route: string): string[] => {
    if (!route) return [];
    const clean = route
      .replace(/^রুট\s*[\d০-৯\w]+[:\s\-]*/i, '')
      .replace(/^Route\s*[\d০-৯\w]+[:\s\-]*/i, '');
    return clean
      .split(/[\s,;&|/ও+]+/)
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length >= 2 && w !== 'বাজার' && w !== 'রোড' && w !== 'রুট');
  };

  // Customer Route mapping (routes associated with each customer through sheets, ledgers, SR, or address)
  const customerRouteMap = useMemo(() => {
    const map = new Map<string, Set<string>>();

    const addRouteToCustomer = (custId: string, route: string) => {
      if (!custId || !route) return;
      const trimmed = route.trim();
      if (!trimmed) return;
      let set = map.get(custId);
      if (!set) {
        set = new Set<string>();
        map.set(custId, set);
      }
      set.add(trimmed);
    };

    // 1. From past daily sheets (both todayDueEntries and dueCollectionEntries)
    (db.dailySheets || []).forEach((sheet) => {
      const sheetRoute = sheet.routeOrVan?.trim();
      if (!sheetRoute) return;

      (sheet.todayDueEntries || []).forEach((entry) => {
        if (entry.customerId) {
          addRouteToCustomer(entry.customerId, sheetRoute);
        } else {
          const matched = db.customers.find(
            (c) =>
              (entry.shopName && c.shopName.toLowerCase() === entry.shopName.toLowerCase()) ||
              (entry.customerName && c.name.toLowerCase() === entry.customerName.toLowerCase())
          );
          if (matched) addRouteToCustomer(matched.id, sheetRoute);
        }
      });

      (sheet.dueCollectionEntries || []).forEach((entry) => {
        if (entry.customerId) {
          addRouteToCustomer(entry.customerId, sheetRoute);
        } else {
          const matched = db.customers.find(
            (c) =>
              (entry.shopName && c.shopName.toLowerCase() === entry.shopName.toLowerCase()) ||
              (entry.customerName && c.name.toLowerCase() === entry.customerName.toLowerCase())
          );
          if (matched) addRouteToCustomer(matched.id, sheetRoute);
        }
      });
    });

    // 2. From customer ledgers (e.g. description containing route name or "(রুট: ...)")
    (db.customerLedgers || []).forEach((entry) => {
      if (!entry.customerId || !entry.description) return;
      const desc = entry.description;
      availableRoutes.forEach((route) => {
        if (desc.includes(route)) {
          addRouteToCustomer(entry.customerId, route);
        }
      });
    });

    // 3. Keyword and name matching in customer's address, shopName, notes, or assigned SR territory
    const routeKeywordMap = availableRoutes.map((r) => ({
      route: r,
      lowerRoute: r.toLowerCase(),
      keywords: getRouteKeywords(r),
    }));

    db.customers.forEach((c) => {
      const addr = (c.address || '').toLowerCase();
      const shop = (c.shopName || '').toLowerCase();
      const notes = (c.notes || '').toLowerCase();

      routeKeywordMap.forEach(({ route, lowerRoute, keywords }) => {
        if (addr.includes(lowerRoute) || shop.includes(lowerRoute) || notes.includes(lowerRoute)) {
          addRouteToCustomer(c.id, route);
        } else if (keywords.length > 0) {
          const match = keywords.some(
            (kw) => addr.includes(kw) || shop.includes(kw) || notes.includes(kw)
          );
          if (match) {
            addRouteToCustomer(c.id, route);
          }
        }
      });

      // 4. From customer's assigned SR territory
      if (c.assignedSrId) {
        const sr = db.salesRepresentatives.find((s) => s.id === c.assignedSrId);
        if (sr && sr.territory) {
          const terr = sr.territory.trim();
          if (terr) {
            const matchedRoute = availableRoutes.find(
              (r) =>
                r.toLowerCase() === terr.toLowerCase() ||
                terr.toLowerCase().includes(r.toLowerCase()) ||
                r.toLowerCase().includes(terr.toLowerCase())
            );
            if (matchedRoute) {
              addRouteToCustomer(c.id, matchedRoute);
            } else {
              addRouteToCustomer(c.id, terr);
            }
          }
        }
      }
    });

    // 5. Authoritative customer.route assignment
    // If a route is explicitly saved on the customer record, use that as the single source of truth
    db.customers.forEach((c) => {
      if (c.route !== undefined) {
        if (c.route.trim()) {
          map.set(c.id, new Set([c.route.trim()]));
        } else {
          map.set(c.id, new Set());
        }
      }
    });

    return map;
  }, [db.dailySheets, db.customerLedgers, db.customers, db.salesRepresentatives, availableRoutes]);

  // Live calculation of most recently saved due number across the database
  const lastSavedDueNo = useMemo(() => {
    const recent = getMostRecentSavedDue(db);
    return recent ? recent.dueNo : null;
  }, [db.customerLedgers, db.dailySheets]);

  // Customer Due Numbers Mapping: retrieves ALL due numbers in ascending order, with last/largest highlighted
  const customerDueNumbersInfoMap = useMemo(() => {
    const map = new Map<string, { dueNos: string[]; lastDueNo: string | null }>();
    db.customers.forEach((c) => {
      map.set(c.id, getCustomerDueNumbersInfo(c.id, db, showPaidDues));
    });
    return map;
  }, [db.customers, db.customerLedgers, db.dailySheets, showPaidDues]);

  // Fast lookups for legacy badges & chips
  const customerDueNumberMap = useMemo(() => {
    const map = new Map<string, string>();
    customerDueNumbersInfoMap.forEach((info, custId) => {
      if (info.lastDueNo) {
        map.set(custId, info.lastDueNo);
      }
    });
    return map;
  }, [customerDueNumbersInfoMap]);

  const customerDueNumbersListMap = useMemo(() => {
    const map = new Map<string, string[]>();
    customerDueNumbersInfoMap.forEach((info, custId) => {
      map.set(custId, info.dueNos);
    });
    return map;
  }, [customerDueNumbersInfoMap]);

  // Customer earliest promisedDate summary + FIFO paid set across outstanding dues
  const { customerPromisedSummaryMap, fifoPaidDueKeys } = useMemo(() => {
    const summaryMap = new Map<string, CustomerPromisedDateSummary>();
    const paidKeys = new Set<string>();
    db.customers.forEach((c) => {
      summaryMap.set(c.id, getCustomerPromisedDateSummary(c, db));
      const alloc = calculateCustomerDueAllocation(c, db);
      alloc.allDues.forEach((d) => {
        if (d.isPaid) {
          if (d.id) paidKeys.add(d.id);
          if (d.rawDueNo) paidKeys.add(`${c.id}::${normalizeDueNumber(d.rawDueNo)}`);
        }
      });
    });
    return { customerPromisedSummaryMap: summaryMap, fifoPaidDueKeys: paidKeys };
  }, [db]);

  // "সময় অনুযায়ী বাকি" live read-only single-pass summary (respects Route & SR filters, ignores search text)
  const duesByPeriodSummary = useMemo(() => {
    return computeDuesByPeriodSummary(db, {
      todayDateStr,
      weekStartDay: db.settings.weekStartDay || 'saturday',
      customStartDate: customPeriodStartDate,
      customEndDate: customPeriodEndDate,
      selectedSrFilter,
      selectedRouteFilter,
      customerRouteMap,
      isOwner,
      currentUserUsername: currentUser.username,
      currentUserRole: currentUser.role,
    });
  }, [
    db,
    todayDateStr,
    customPeriodStartDate,
    customPeriodEndDate,
    selectedSrFilter,
    selectedRouteFilter,
    customerRouteMap,
    isOwner,
    currentUser.username,
    currentUser.role,
  ]);

  const periodRouteFilterLabel = useMemo(() => {
    if (selectedRouteFilter === 'all') return 'সকল রুট';
    if (selectedRouteFilter === 'no_route') return 'রুট উল্লেখ নেই';
    return selectedRouteFilter;
  }, [selectedRouteFilter]);

  const periodSrFilterLabel = useMemo(() => {
    if (selectedSrFilter === 'all') return 'সকল এসআর';
    const match = db.salesRepresentatives.find((s) => s.id === selectedSrFilter);
    return match ? match.name : selectedSrFilter;
  }, [selectedSrFilter, db.salesRepresentatives]);

  // Customer IDs matching selected period filter (dues whose বাকির তারিখ falls inside range)
  const periodMatchingCustomerIds = useMemo(() => {
    if (!selectedPeriodFilter) return null;
    const set = new Set<string>();
    const voidedSaleRefs = new Set<string>();
    (db.sales || []).forEach((s) => {
      if (s.status === 'void') {
        if (s.memoNo) voidedSaleRefs.add(s.memoNo);
        if (s.id) voidedSaleRefs.add(s.id);
      }
    });
    (db.customerLedgers || []).forEach((l) => {
      if (l.type === 'void_sale' && l.referenceId) voidedSaleRefs.add(l.referenceId);
    });

    (db.customerLedgers || []).forEach((l) => {
      if (
        l.status === 'voided' ||
        l.type === 'void_due' ||
        l.type === 'void_sale' ||
        l.type === 'void_payment'
      ) {
        return;
      }
      if (l.type === 'sale' && l.referenceId && voidedSaleRefs.has(l.referenceId)) return;
      if (
        l.type === 'adjustment' &&
        !l.dueNo &&
        !l.dueId &&
        !l.dueRowId &&
        (!l.referenceId || (!l.referenceId.toUpperCase().startsWith('DUE-') && !/^\d+$/.test(l.referenceId.trim())))
      ) {
        return;
      }
      if (!showPaidDues && l.status === 'settled') return;
      if ((Number(l.debit) || 0) <= 0) return;
      if (isDateInRange(l.date, selectedPeriodFilter.startDate, selectedPeriodFilter.endDate)) {
        set.add(l.customerId);
      }
    });

    (db.dailySheets || []).forEach((s) => {
      if ((s.status as string) === 'void') return;
      if (!isDateInRange(s.date, selectedPeriodFilter.startDate, selectedPeriodFilter.endDate)) return;
      (s.todayDueEntries || []).forEach((e) => {
        if (e.customerId && (Number(e.amount) || 0) > 0) {
          set.add(e.customerId);
        }
      });
    });

    return set;
  }, [selectedPeriodFilter, db.sales, db.customerLedgers, db.dailySheets, showPaidDues]);

  const handleSelectPeriodDrillDown = (selection: PeriodFilterSelection) => {
    setSelectedPeriodFilter(selection);
    setActiveTab('customers');
    setTimeout(() => {
      const el = document.getElementById('due-list-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 50);
  };

  // 1. Base filtered customers (before promisedDateFilter & sorting)
  const baseFilteredCustomers = useMemo(() => {
    let list = db.customers.filter((c) => c.status === 'active');

    // SR restriction
    if (!isOwner && currentUser.role === 'sr') {
      const match = db.salesRepresentatives.find((s) => s.username === currentUser.username);
      if (match) {
        list = list.filter((c) => !c.assignedSrId || c.assignedSrId === match.id);
      }
    }

    if (selectedSrFilter !== 'all') {
      list = list.filter((c) => c.assignedSrId === selectedSrFilter);
    }

    // Route filter
    if (selectedRouteFilter !== 'all') {
      if (selectedRouteFilter === 'no_route') {
        list = list.filter((c) => {
          const routes = customerRouteMap.get(c.id);
          return !routes || routes.size === 0;
        });
      } else {
        list = list.filter((c) => {
          const routes = customerRouteMap.get(c.id);
          return routes ? routes.has(selectedRouteFilter) : false;
        });
      }
    }

    // Number-range filter: matches a customer if ANY of their dues falls in the range
    if (dueRangeMin.trim() || dueRangeMax.trim()) {
      list = list.filter((c) => {
        const info = customerDueNumbersInfoMap.get(c.id);
        if (!info || info.dueNos.length === 0) return false;
        return info.dueNos.some((no) => isDueNumberInRange(no, dueRangeMin, dueRangeMax));
      });
    }

    if (searchQuery.trim()) {
      const rawQuery = searchQuery.trim();
      const qLower = rawQuery.toLowerCase();
      list = list.filter((c) => {
        const directMatch =
          c.name.toLowerCase().includes(qLower) ||
          c.shopName.toLowerCase().includes(qLower) ||
          c.phone.includes(rawQuery) ||
          (c.address && c.address.toLowerCase().includes(qLower));
        if (directMatch) return true;

        const info = customerDueNumbersInfoMap.get(c.id);
        if (info && info.dueNos.some((no) => matchesDueNumber(no, rawQuery))) {
          return true;
        }

        const ledgerMatch = (db.customerLedgers || []).some(
          (l) => l.customerId === c.id && matchesDueNumber(l.referenceId, rawQuery)
        );
        if (ledgerMatch) return true;

        const sheetMatch = (db.dailySheets || []).some(
          (s) => (s.todayDueEntries || []).some((e) => e.customerId === c.id && matchesDueNumber(e.dueNo, rawQuery))
        );
        return sheetMatch;
      });
    }

    if (periodMatchingCustomerIds) {
      list = list.filter((c) => periodMatchingCustomerIds.has(c.id));
    }

    return list;
  }, [
    db.customers,
    isOwner,
    currentUser,
    selectedSrFilter,
    selectedRouteFilter,
    customerRouteMap,
    customerDueNumbersInfoMap,
    dueRangeMin,
    dueRangeMax,
    searchQuery,
    periodMatchingCustomerIds,
    db.customerLedgers,
    db.dailySheets,
    db.salesRepresentatives,
  ]);

  const weekStartDay = db.settings.weekStartDay || 'saturday';

  const filteredCustomers = useMemo(() => {
    let list = baseFilteredCustomers;
    if (promisedDateFilter !== 'all') {
      list = list.filter((c) => {
        if ((c.currentDue || 0) <= 0) return false;
        const summary = customerPromisedSummaryMap.get(c.id);
        if (promisedDateFilter === 'no_date') {
          return !summary?.earliestDate;
        }
        if (!summary || summary.entries.length === 0) return false;
        if (promisedDateFilter === 'today') {
          return summary.entries.some((e) => e.promisedDate === todayDateStr);
        }
        if (promisedDateFilter === 'this_week') {
          return summary.entries.some((e) =>
            isPromisedDateInThisWeek(e.promisedDate, todayDateStr, weekStartDay, false)
          );
        }
        if (promisedDateFilter === 'overdue') {
          return summary.entries.some((e) => e.promisedDate < todayDateStr);
        }
        return true;
      });
    }

    return [...list].sort((a, b) => {
      if (customerSortBy === 'promised_date') {
        const pA = a.currentDue > 0 ? customerPromisedSummaryMap.get(a.id)?.earliestDate : undefined;
        const pB = b.currentDue > 0 ? customerPromisedSummaryMap.get(b.id)?.earliestDate : undefined;
        const comp = comparePromisedDatesAsc(pA, pB);
        if (comp !== 0) return comp;
        if (b.currentDue !== a.currentDue) return b.currentDue - a.currentDue;
        return (a.shopName || a.name).localeCompare(b.shopName || b.name, 'bn');
      } else if (customerSortBy === 'due_no') {
        const infoA = customerDueNumbersInfoMap.get(a.id);
        const infoB = customerDueNumbersInfoMap.get(b.id);
        const lastA = infoA?.lastDueNo;
        const lastB = infoB?.lastDueNo;

        if (lastA && lastB) {
          const comp = naturalCompareDueNumbers(lastA, lastB);
          if (comp !== 0) return comp;
        } else if (lastA && !lastB) {
          return -1;
        } else if (!lastA && lastB) {
          return 1;
        }
        return (a.shopName || a.name).localeCompare(b.shopName || b.name, 'bn');
      } else if (customerSortBy === 'amount_desc') {
        return b.currentDue - a.currentDue;
      } else if (customerSortBy === 'amount_asc') {
        return a.currentDue - b.currentDue;
      } else if (customerSortBy === 'name') {
        return (a.shopName || a.name).localeCompare(b.shopName || b.name, 'bn');
      }
      return sortOrder === 'desc' ? b.currentDue - a.currentDue : a.currentDue - b.currentDue;
    });
  }, [
    baseFilteredCustomers,
    promisedDateFilter,
    customerPromisedSummaryMap,
    todayDateStr,
    weekStartDay,
    customerSortBy,
    customerDueNumbersInfoMap,
    sortOrder,
  ]);

  // 2. Base flat dues list (before promisedDateFilter & sorting)
  interface FlatDue {
    id: string;
    dueId?: string;
    sheetId?: string;
    dueRowId?: string;
    dueNo: string;
    rawDueNo: string;
    customerId: string;
    customerName: string;
    shopName: string;
    phone: string;
    address: string;
    assignedSrName: string;
    routes: string[];
    date?: string;
    promisedDate?: string;
    amount: number;
    isPaid: boolean;
    isEffectivelyPaid: boolean;
    ledgerId?: string;
  }

  const baseFlatDueList = useMemo(() => {
    const result: FlatDue[] = [];
    const custMap = new Map(db.customers.map((c) => [c.id, c]));

    // From customerLedgers
    (db.customerLedgers || []).forEach((l) => {
      if (l.status === 'voided') return;
      if (!l.debit || Number(l.debit) <= 0) return;
      const refNo = l.dueNo || (l.referenceId && (l.referenceId.startsWith('DUE-') || /^[A-Za-z0-9\-_]+$/.test(l.referenceId)) ? l.referenceId : '');
      if (!refNo) return;

      const cust = custMap.get(l.customerId);
      const routes = cust ? Array.from(customerRouteMap.get(cust.id) || []) : [];
      const isPaid = l.status === 'settled';
      if (!showPaidDues && isPaid) return;

      const isEffectivelyPaid =
        isPaid ||
        fifoPaidDueKeys.has(l.id) ||
        (cust ? fifoPaidDueKeys.has(`${cust.id}::${normalizeDueNumber(refNo)}`) || (cust.currentDue || 0) <= 0 : false);

      result.push({
        id: l.id,
        dueId: l.dueId || l.id,
        sheetId: l.sheetId,
        dueRowId: l.dueRowId,
        dueNo: formatDueNumber(refNo),
        rawDueNo: refNo,
        customerId: l.customerId,
        customerName: l.customerName || cust?.name || 'কাস্টমার',
        shopName: cust?.shopName || l.customerName || 'দোকান',
        phone: cust?.phone || '',
        address: cust?.address || '',
        assignedSrName: cust?.assignedSrName || '-',
        routes,
        date: l.date,
        promisedDate: normalizePromisedDateYmd(l.promisedDate),
        amount: Number(l.debit) || 0,
        isPaid,
        isEffectivelyPaid,
        ledgerId: l.id,
      });
    });

    // Also include daily sheets todayDueEntries not yet in ledgers
    (db.dailySheets || []).forEach((s) => {
      (s.todayDueEntries || []).forEach((e) => {
        if (!e.dueNo) return;
        const already = result.some((r) => normalizeDueNumber(r.rawDueNo) === normalizeDueNumber(e.dueNo));
        if (already) return;

        const cust = e.customerId ? custMap.get(e.customerId) : null;
        const routes = cust ? Array.from(customerRouteMap.get(cust.id) || []) : (s.routeOrVan ? [s.routeOrVan] : []);
        const isEffectivelyPaid = Boolean(
          cust && (fifoPaidDueKeys.has(`${cust.id}::${normalizeDueNumber(e.dueNo)}`) || (cust.currentDue || 0) <= 0)
        );

        result.push({
          id: e.id,
          dueId: e.dueId || e.id,
          sheetId: s.id,
          dueRowId: e.id,
          dueNo: formatDueNumber(e.dueNo),
          rawDueNo: e.dueNo,
          customerId: e.customerId || '',
          customerName: e.customerName || cust?.name || 'কাস্টমার',
          shopName: e.shopName || cust?.shopName || 'দোকান',
          phone: cust?.phone || '',
          address: cust?.address || '',
          assignedSrName: cust?.assignedSrName || '-',
          routes,
          date: s.date,
          promisedDate: normalizePromisedDateYmd(e.promisedDate),
          amount: Number(e.amount) || 0,
          isPaid: false,
          isEffectivelyPaid,
          ledgerId: e.ledgerId,
        });
      });
    });

    let filtered = result;

    if (selectedSrFilter !== 'all') {
      filtered = filtered.filter((d) => {
        const cust = custMap.get(d.customerId);
        return cust && cust.assignedSrId === selectedSrFilter;
      });
    }

    if (selectedRouteFilter !== 'all') {
      if (selectedRouteFilter === 'no_route') {
        filtered = filtered.filter((d) => d.routes.length === 0);
      } else {
        filtered = filtered.filter((d) => d.routes.includes(selectedRouteFilter));
      }
    }

    if (dueRangeMin.trim() || dueRangeMax.trim()) {
      filtered = filtered.filter((d) => isDueNumberInRange(d.rawDueNo, dueRangeMin, dueRangeMax));
    }

    if (searchQuery.trim()) {
      const raw = searchQuery.trim();
      const qLower = raw.toLowerCase();
      filtered = filtered.filter((d) =>
        d.customerName.toLowerCase().includes(qLower) ||
        d.shopName.toLowerCase().includes(qLower) ||
        d.phone.includes(raw) ||
        d.address.toLowerCase().includes(qLower) ||
        matchesDueNumber(d.rawDueNo, raw)
      );
    }

    if (selectedPeriodFilter) {
      filtered = filtered.filter((d) =>
        isDateInRange(d.date, selectedPeriodFilter.startDate, selectedPeriodFilter.endDate)
      );
    }

    return filtered;
  }, [
    db.customerLedgers,
    db.dailySheets,
    db.customers,
    customerRouteMap,
    fifoPaidDueKeys,
    showPaidDues,
    selectedSrFilter,
    selectedRouteFilter,
    dueRangeMin,
    dueRangeMax,
    searchQuery,
    selectedPeriodFilter,
  ]);

  const flatDueList = useMemo(() => {
    let filtered = baseFlatDueList;

    if (promisedDateFilter !== 'all') {
      filtered = filtered.filter((d) => {
        if (d.isEffectivelyPaid) return false;
        if (promisedDateFilter === 'today') return d.promisedDate === todayDateStr;
        if (promisedDateFilter === 'this_week') {
          return isPromisedDateInThisWeek(d.promisedDate, todayDateStr, weekStartDay, false);
        }
        if (promisedDateFilter === 'overdue') {
          return Boolean(d.promisedDate && d.promisedDate < todayDateStr);
        }
        if (promisedDateFilter === 'no_date') {
          return !d.promisedDate;
        }
        return true;
      });
    }

    const sorted = [...filtered];
    if (customerSortBy === 'promised_date') {
      sorted.sort((a, b) => {
        if (a.isEffectivelyPaid !== b.isEffectivelyPaid) {
          return a.isEffectivelyPaid ? 1 : -1;
        }
        const comp = comparePromisedDatesAsc(a.promisedDate, b.promisedDate);
        if (comp !== 0) return comp;
        return naturalCompareDueNumbers(a.rawDueNo, b.rawDueNo);
      });
    } else {
      sorted.sort((a, b) => naturalCompareDueNumbers(a.rawDueNo, b.rawDueNo));
    }

    return sorted;
  }, [baseFlatDueList, promisedDateFilter, todayDateStr, weekStartDay, customerSortBy]);

  const promisedFilterCounts = useMemo(() => {
    if (activeCustomerViewMode === 'by_due') {
      let today = 0;
      let thisWeek = 0;
      let overdue = 0;
      let noDate = 0;
      baseFlatDueList.forEach((d) => {
        if (d.isEffectivelyPaid) return;
        if (!d.promisedDate) {
          noDate++;
          return;
        }
        if (d.promisedDate === todayDateStr) today++;
        if (isPromisedDateInThisWeek(d.promisedDate, todayDateStr, weekStartDay, false)) thisWeek++;
        if (d.promisedDate < todayDateStr) overdue++;
      });
      return { today, thisWeek, overdue, noDate };
    }

    let today = 0;
    let thisWeek = 0;
    let overdue = 0;
    let noDate = 0;
    baseFilteredCustomers.forEach((c) => {
      if ((c.currentDue || 0) <= 0) return;
      const summary = customerPromisedSummaryMap.get(c.id);
      if (!summary?.earliestDate) {
        noDate++;
        return;
      }
      if (summary.entries.some((e) => e.promisedDate === todayDateStr)) today++;
      if (summary.entries.some((e) => isPromisedDateInThisWeek(e.promisedDate, todayDateStr, weekStartDay, false))) {
        thisWeek++;
      }
      if (summary.entries.some((e) => e.promisedDate < todayDateStr)) overdue++;
    });
    return { today, thisWeek, overdue, noDate };
  }, [
    activeCustomerViewMode,
    baseFlatDueList,
    baseFilteredCustomers,
    customerPromisedSummaryMap,
    todayDateStr,
    weekStartDay,
  ]);

  const totalFilteredDue = useMemo(() => {
    return filteredCustomers.reduce((sum, c) => sum + (c.currentDue || 0), 0);
  }, [filteredCustomers]);

  // Total Due for the Selected Route (all customers on this route)
  const totalRouteDue = useMemo(() => {
    if (selectedRouteFilter === 'all') return 0;
    const targetCustomers = db.customers.filter((c) => {
      if (c.status !== 'active') return false;
      const routes = customerRouteMap.get(c.id);
      if (selectedRouteFilter === 'no_route') {
        return !routes || routes.size === 0;
      }
      return routes ? routes.has(selectedRouteFilter) : false;
    });
    return targetCustomers.reduce((sum, c) => sum + (c.currentDue || 0), 0);
  }, [db.customers, customerRouteMap, selectedRouteFilter]);

  const totalRouteCustomersWithDueCount = useMemo(() => {
    if (selectedRouteFilter === 'all') return 0;
    return db.customers.filter((c) => {
      if (c.status !== 'active' || (c.currentDue || 0) <= 0) return false;
      const routes = customerRouteMap.get(c.id);
      if (selectedRouteFilter === 'no_route') {
        return !routes || routes.size === 0;
      }
      return routes ? routes.has(selectedRouteFilter) : false;
    }).length;
  }, [db.customers, customerRouteMap, selectedRouteFilter]);

  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printAction, setPrintAction] = useState<'png' | 'pdf' | null>(null);

  const handleOpenPrintPreview = (action?: 'png' | 'pdf' | null) => {
    setPrintScopeOverride(null);
    setPrintAction(action || null);
    setIsPrintModalOpen(true);
  };

  // Compute scoped customers & flatDues when opening Print Preview from AllDuesShareModal
  const scopedPrintPreviewData = useMemo(() => {
    if (!printScopeOverride) return null;
    const { routes, srIds, minAmount, search, combineByCustomer, sortBy } = printScopeOverride;
    const qLower = (search || '').trim().toLowerCase();

    const scopedFlatDues = flatDueList.filter((d) => {
      if (d.isPaid || d.amount <= 0) return false;
      if (routes.length > 0) {
        const hasNoRoute = d.routes.length === 0;
        const matchNoRoute = routes.includes('no_route') && hasNoRoute;
        const matchRoute = d.routes.some((r) => routes.includes(r));
        if (!matchNoRoute && !matchRoute) return false;
      }
      if (srIds.length > 0) {
        const cust = db.customers.find((c) => c.id === d.customerId);
        if (!cust || !cust.assignedSrId || !srIds.includes(cust.assignedSrId)) return false;
      }
      if (minAmount > 0 && d.amount < minAmount) return false;
      if (qLower) {
        const hit =
          d.customerName.toLowerCase().includes(qLower) ||
          d.shopName.toLowerCase().includes(qLower) ||
          d.phone.includes(search) ||
          d.address.toLowerCase().includes(qLower) ||
          matchesDueNumber(d.rawDueNo, search);
        if (!hit) return false;
      }
      return true;
    });

    if (sortBy === 'amount_desc') {
      scopedFlatDues.sort((a, b) => b.amount - a.amount);
    } else if (sortBy === 'name') {
      scopedFlatDues.sort((a, b) => a.customerName.localeCompare(b.customerName, 'bn'));
    } else {
      scopedFlatDues.sort((a, b) => naturalCompareDueNumbers(a.rawDueNo, b.rawDueNo));
    }

    const scopedCustomers = db.customers.filter((c) => {
      if ((c.currentDue || 0) <= 0) return false;
      if (routes.length > 0) {
        const cRoutes = customerRouteMap.get(c.id);
        const hasNoRoute = !cRoutes || cRoutes.size === 0;
        const matchNoRoute = routes.includes('no_route') && hasNoRoute;
        const matchRoute = cRoutes ? Array.from(cRoutes).some((r) => routes.includes(r)) : false;
        if (!matchNoRoute && !matchRoute) return false;
      }
      if (srIds.length > 0 && (!c.assignedSrId || !srIds.includes(c.assignedSrId))) {
        return false;
      }
      if (minAmount > 0 && (c.currentDue || 0) < minAmount) {
        return false;
      }
      if (qLower) {
        const custDueInfo = customerDueNumbersInfoMap.get(c.id);
        const matchDue = custDueInfo ? custDueInfo.dueNos.some((dn) => matchesDueNumber(dn, search)) : false;
        const hit =
          c.name.toLowerCase().includes(qLower) ||
          c.shopName.toLowerCase().includes(qLower) ||
          (c.phone || '').includes(search) ||
          (c.address || '').toLowerCase().includes(qLower) ||
          matchDue;
        if (!hit) return false;
      }
      return true;
    });

    if (sortBy === 'amount_desc') {
      scopedCustomers.sort((a, b) => (b.currentDue || 0) - (a.currentDue || 0));
    } else if (sortBy === 'name') {
      scopedCustomers.sort((a, b) => (a.shopName || a.name).localeCompare(b.shopName || b.name, 'bn'));
    } else {
      scopedCustomers.sort((a, b) => compareCustomersByLastDueNumber(a.id, b.id, db));
    }

    const totalDue = scopedCustomers.reduce((s, c) => s + (c.currentDue || 0), 0);
    const srFilterLabel =
      srIds.length === 0
        ? 'all'
        : srIds
            .map((id) => db.salesRepresentatives.find((s) => s.id === id)?.name || id)
            .join(', ');
    const routeFilterLabel =
      routes.length === 0
        ? 'all'
        : routes.map((r) => (r === 'no_route' ? 'রুট উল্লেখ নেই' : r)).join(', ');

    return {
      customers: scopedCustomers,
      flatDues: scopedFlatDues,
      totalDue,
      srFilter: srFilterLabel,
      routeFilter: routeFilterLabel,
      printViewMode: (combineByCustomer ? 'by_customer' : 'by_due') as 'by_customer' | 'by_due',
    };
  }, [printScopeOverride, flatDueList, db, customerRouteMap, customerDueNumbersInfoMap]);

  const handleDownloadPDF = () => {
    handleOpenPrintPreview('pdf');
  };

  const handleDownloadPNG = () => {
    handleOpenPrintPreview('png');
  };

  // -------------------------------------------------------------
  // MANUAL DUE ENTRY ("+ বাকি এন্ট্রি") LOGIC & HANDLERS
  // -------------------------------------------------------------
  const dueNumberSearchIndex = useMemo(() => buildDueNumberSearchIndex(db), [db]);

  const addDueCustomerSuggestions = useMemo(() => {
    const q = addDueCustomerName.trim().toLowerCase();
    const qEng = toEnglishDigits(q);
    if (!q || addDueSelectedCustomer) return [];
    return db.customers
      .filter((c) => {
        const phoneLower = (c.phone || '').toLowerCase();
        const phoneEng = toEnglishDigits(phoneLower);
        return (
          c.name.toLowerCase().includes(q) ||
          c.shopName.toLowerCase().includes(q) ||
          (c.address && c.address.toLowerCase().includes(q)) ||
          (c.phone && (phoneLower.includes(q) || (qEng && phoneEng.includes(qEng))))
        );
      })
      .slice(0, 6);
  }, [db.customers, addDueCustomerName, addDueSelectedCustomer]);

  const addDueDueNumberSuggestions = useMemo(() => {
    if (!addDueCustomerName.trim() || addDueSelectedCustomer) return [];
    return searchDueNumberIndex(dueNumberSearchIndex, addDueCustomerName, 8);
  }, [dueNumberSearchIndex, addDueCustomerName, addDueSelectedCustomer]);

  const addDueNavigableSuggestions = useMemo(() => {
    const items: Array<
      | { kind: 'customer'; customer: Customer }
      | { kind: 'due'; entry: DueNumberIndexEntry }
    > = [];
    for (const c of addDueCustomerSuggestions) {
      items.push({ kind: 'customer', customer: c });
    }
    for (const entry of addDueDueNumberSuggestions) {
      items.push({ kind: 'due', entry });
    }
    return items;
  }, [addDueCustomerSuggestions, addDueDueNumberSuggestions]);

  useEffect(() => {
    setAddDueHighlightIndex(0);
  }, [addDueCustomerName]);

  useEffect(() => {
    if (!showCustomerSuggestions || addDueNavigableSuggestions.length === 0) return;
    const el = addDueOptionRefs.current[addDueHighlightIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [addDueHighlightIndex, showCustomerSuggestions, addDueNavigableSuggestions.length]);

  const handleSelectCustomerSuggestion = (cust: Customer, foundDueNo?: string) => {
    setAddDueSelectedCustomer(cust);
    setAddDueCustomerName(cust.shopName || cust.name);
    setAddDueFoundFromDueNo(foundDueNo || null);
    setShowCustomerSuggestions(false);
    setAddDueErrorMsg('');
    // Auto-detect route if customer has one
    const custRoutes = customerRouteMap.get(cust.id);
    if (custRoutes && custRoutes.size > 0) {
      const firstRoute = Array.from(custRoutes)[0];
      setAddDueRoute(firstRoute);
    }
  };

  const handleClearSelectedCustomer = () => {
    setAddDueSelectedCustomer(null);
    setAddDueFoundFromDueNo(null);
    setAddDueCustomerName('');
    setAddDuePhone('');
    setAddDueRoute('');
    setAddDueErrorMsg('');
  };

  const handleSaveAddDue = (e: React.FormEvent) => {
    e.preventDefault();
    setAddDueErrorMsg('');
    setAddDueSuccessMsg('');

    const targetName = addDueSelectedCustomer
      ? addDueSelectedCustomer.name
      : addDueCustomerName.trim();
    const targetShop = addDueSelectedCustomer
      ? addDueSelectedCustomer.shopName
      : addDueCustomerName.trim();

    if (!targetName && !targetShop) {
      setAddDueErrorMsg('অনুগ্রহ করে কাস্টমার বা দোকানের নাম লিখুন');
      return;
    }

    const amt = parseFloat(addDueAmount);
    if (isNaN(amt) || amt <= 0) {
      setAddDueErrorMsg('অনুগ্রহ করে সঠিক বাকির পরিমাণ (টাকা) দিন');
      return;
    }

    if (!addDueDate) {
      setAddDueErrorMsg('অনুগ্রহ করে তারিখ নির্বাচন করুন');
      return;
    }

    let targetDueNo = '';
    let counterUsed: number | undefined = undefined;

    if (addDueNumberInput.trim()) {
      const sanitized = sanitizeDueNumberInput(addDueNumberInput);
      const dup = findDueNumberDuplicate(sanitized, db);
      if (dup.isDuplicate) {
        setAddDueNumberError(dup.message || 'এই নম্বরটি ইতিমধ্যে ব্যবহৃত হয়েছে');
        setAddDueErrorMsg(dup.message || 'এই বাকি নম্বরটি ইতিমধ্যে ব্যবহৃত হয়েছে');
        return;
      }
      targetDueNo = sanitized;
      counterUsed = undefined;
    } else {
      const freeAuto = getNextFreeAutomaticDueNumber(db);
      targetDueNo = freeAuto.dueNo;
      counterUsed = freeAuto.counterUsed;
    }

    const noteText = addDueNote.trim() || 'পূর্বের বকেয়া বাকি এন্ট্রি';

    try {
      const res = recordCustomerDue({
        dueNo: targetDueNo,
        counterUsed,
        customerId: addDueSelectedCustomer ? addDueSelectedCustomer.id : undefined,
        customerName: targetName,
        shopName: targetShop,
        phone: addDueSelectedCustomer ? addDueSelectedCustomer.phone : addDuePhone.trim(),
        amount: amt,
        date: addDueDate,
        routeOrVan: addDueRoute.trim() || undefined,
        note: noteText,
      });

      // If new customer created, save optional social contacts
      if (!addDueSelectedCustomer && (addDueWhatsappPhone.trim() || addDueFacebookProfile.trim())) {
        updateCustomer({
          ...res.customer,
          whatsappNumber: addDueWhatsappPhone.trim() || undefined,
          facebookProfile: addDueFacebookProfile.trim() || undefined,
          updatedAt: new Date().toISOString(),
        });
      }

      setAddDueSuccessMsg(
        `✅ বাকি এন্ট্রি সফল হয়েছে! ভাউচার #${targetDueNo} | কাস্টমার: ${res.customer.shopName || res.customer.name} | পরিমাণ: ${currency} ${amt.toLocaleString()}`
      );

      // Reset form
      setAddDueCustomerName('');
      setAddDueSelectedCustomer(null);
      setAddDueFoundFromDueNo(null);
      setAddDuePhone('');
      setAddDueWhatsappPhone('');
      setAddDueFacebookProfile('');
      setAddDueAmount('');
      setAddDueNumberInput('');
      setAddDueNumberError('');
      setAddDueRoute('');
      setAddDueDate(todayDateStr);
      setAddDueNote('');

      setTimeout(() => {
        setIsAddDueModalOpen(false);
        setAddDueSuccessMsg('');
      }, 2200);
    } catch (err: any) {
      setAddDueErrorMsg(`সংরক্ষণ করতে সমস্যা হয়েছে: ${err.message || 'অজানা ত্রুটি'}`);
    }
  };

  // -------------------------------------------------------------
  // VOUCHER DUE NUMBER EDIT HANDLERS (No PIN needed)
  // -------------------------------------------------------------
  const handleOpenEditVoucherDueNo = (entry: CustomerLedgerEntry) => {
    setVoucherToEditDueNo(entry);
    setEditDueNoInput(entry.referenceId || '');
    setEditDueNoError('');
    setEditDueNoSuccess('');
  };

  const handleSaveVoucherDueNo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!voucherToEditDueNo) return;
    const sanitized = sanitizeDueNumberInput(editDueNoInput);
    if (!sanitized) {
      setEditDueNoError('অনুগ্রহ করে বাকি নম্বর দিন');
      return;
    }
    const dup = findDueNumberDuplicate(sanitized, db, { excludeLedgerId: voucherToEditDueNo.id });
    if (dup.isDuplicate) {
      setEditDueNoError(dup.message || 'এই নম্বরটি ইতিমধ্যে ব্যবহৃত হয়েছে');
      return;
    }
    const result = updateDueNumber(
      { ledgerId: voucherToEditDueNo.id, oldDueNo: voucherToEditDueNo.referenceId },
      sanitized,
      'বাকি ভাউচার তালিকা থেকে পরিবর্তন'
    );
    if (!result.success) {
      setEditDueNoError(result.error || 'নম্বর পরিবর্তন করা যায়নি');
      return;
    }
    setEditDueNoSuccess(`বাকি নম্বর সফলভাবে '${sanitized}'-এ পরিবর্তন করা হয়েছে!`);
    setTimeout(() => {
      setVoucherToEditDueNo(null);
      setEditDueNoInput('');
      setEditDueNoError('');
      setEditDueNoSuccess('');
    }, 1200);
  };

  const handleAutoFillNextFreeForVoucher = () => {
    const free = getNextFreeAutomaticDueNumber(db);
    setEditDueNoInput(free.dueNo);
    setEditDueNoError('');
  };

  // -------------------------------------------------------------
  // TAB 2: SEARCH & DIRECT DUE COLLECTION STATE
  // -------------------------------------------------------------
  const [collectSearchQuery, setCollectSearchQuery] = useState<string>('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [collectDate, setCollectDate] = useState<string>(todayDateStr);
  const [collectDueNo, setCollectDueNo] = useState<string>('');
  const [collectAmount, setCollectAmount] = useState<string>('');
  const [collectMethod, setCollectMethod] = useState<'cash' | 'bank' | 'mobile'>('cash');
  const [collectNote, setCollectNote] = useState<string>('');
  const [collectSuccessMsg, setCollectSuccessMsg] = useState<string>('');
  const [isCollectPinModalOpen, setIsCollectPinModalOpen] = useState<boolean>(false);

  // Smart search modal state
  const [isDueConfirmModalOpen, setIsDueConfirmModalOpen] = useState<boolean>(false);
  const [modalCustomer, setModalCustomer] = useState<Customer | null>(null);
  const [modalDueId, setModalDueId] = useState<string | undefined>(undefined);
  const [modalDueNo, setModalDueNo] = useState<string | undefined>(undefined);
  const [modalDefaultAmount, setModalDefaultAmount] = useState<number | undefined>(undefined);

  // Step 5: Bottom date-wise collection list filter
  const [bottomCollectionDateFilter, setBottomCollectionDateFilter] = useState<string>('');

  const bottomFilteredCollections = useMemo(() => {
    return (db.payments || [])
      .filter((p) => p.status !== 'void')
      .filter((p) => {
        if (!bottomCollectionDateFilter) return true;
        return p.date === bottomCollectionDateFilter;
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [db.payments, bottomCollectionDateFilter]);

  const totalCollectedForPreview = useMemo(() => {
    return (db.payments || [])
      .filter((p) => p.status !== 'void')
      .reduce((sum, p) => sum + (p.amount || 0), 0);
  }, [db.payments]);

  const selectedCollectCustomer = useMemo(() => {
    return db.customers.find((c) => c.id === selectedCustomerId) || null;
  }, [db.customers, selectedCustomerId]);

  const eligibleCollectCustomers = useMemo(() => {
    if (!collectSearchQuery.trim()) {
      return db.customers.filter((c) => c.currentDue > 0).slice(0, 8);
    }
    const { customerMatches, dueMatches } = searchCustomersAndDues(
      collectSearchQuery,
      db.customers,
      dueNumberSearchIndex,
      { excludePaidDues: true, customerLimit: 10, dueLimit: 8 }
    );
    const seen = new Set<string>();
    const combined: Customer[] = [];
    for (const c of customerMatches) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        combined.push(c);
      }
    }
    for (const d of dueMatches) {
      if (!seen.has(d.customer.id)) {
        seen.add(d.customer.id);
        combined.push(d.customer);
      }
    }
    return combined.slice(0, 10);
  }, [db.customers, dueNumberSearchIndex, collectSearchQuery]);

  // Handler for smart search selection: automatically open confirmation popup
  const handleSelectSmartSearchItem = (item: DueSearchResultItem) => {
    setSelectedCustomerId(item.customer.id);
    setCollectDueNo(item.dueNo || '');
    setCollectAmount(item.totalDue.toString());

    setModalCustomer(item.customer);
    setModalDueId(item.dueId);
    setModalDueNo(item.dueNo);
    setModalDefaultAmount(item.totalDue);
    setIsDueConfirmModalOpen(true);
  };

  const handleExecuteConfirmedDueCollection = (collectionData: {
    customerId: string;
    dueId?: string;
    dueNo?: string;
    amount: number;
    date: string;
    note?: string;
  }) => {
    const cust = db.customers.find((c) => c.id === collectionData.customerId);
    if (!cust) return;

    try {
      const payment = recordDueCollection({
        customerId: collectionData.customerId,
        amount: collectionData.amount,
        date: collectionData.date,
        dueId: collectionData.dueId || undefined,
        dueNo: collectionData.dueNo || undefined,
        note: collectionData.note || `সরাসরি বাকি আদায় (${cust.shopName || cust.name})`,
        source: 'বাকি পেজ',
      });

      const updatedCust = db.customers.find((c) => c.id === cust.id);
      const remainingDue = updatedCust
        ? updatedCust.currentDue
        : Math.max(0, cust.currentDue - collectionData.amount);

      setCollectSuccessMsg(
        `✅ বাকি আদায় সফল! রশিদ #${payment.receiptNo} (${cust.shopName || cust.name}) — আদায়: ${currency} ${collectionData.amount.toLocaleString()} | অবশিষ্ট বকেয়া: ${currency} ${remainingDue.toLocaleString()}`
      );
      setCollectAmount('');
      setCollectNote('');
      setCollectDueNo('');
      setIsDueConfirmModalOpen(false);
      setModalCustomer(null);

      setTimeout(() => {
        setCollectSuccessMsg('');
      }, 8000);
    } catch (err: any) {
      alert(`কালেকশন সংরক্ষণ করতে ব্যর্থ হয়েছে: ${err.message || 'অজানা সমস্যা'}`);
    }
  };

  const handleInitiateCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      alert('অনুগ্রহ করে কাস্টমার নির্বাচন করুন');
      return;
    }
    const amt = parseFloat(collectAmount);
    if (isNaN(amt) || amt <= 0) {
      alert('সঠিক জমার পরিমাণ (টাকা) দিন');
      return;
    }
    
    // Open the comprehensive confirmation modal
    const cust = db.customers.find((c) => c.id === selectedCustomerId);
    if (cust) {
      setModalCustomer(cust);
      setModalDueNo(collectDueNo || undefined);
      setModalDefaultAmount(amt);
      setIsDueConfirmModalOpen(true);
    } else {
      setIsCollectPinModalOpen(true);
    }
  };

  const handleConfirmCollection = () => {
    const amt = parseFloat(collectAmount);
    if (!selectedCustomerId || isNaN(amt) || amt <= 0) return;

    recordDueCollection({
      customerId: selectedCustomerId,
      amount: amt,
      date: collectDate || todayDateStr,
      dueNo: collectDueNo.trim() || undefined,
      note: collectNote.trim() ? `${collectNote.trim()} [পদ্ধতি: ${collectMethod}]` : `বাকি জমা [পদ্ধতি: ${collectMethod}]`,
    });

    setCollectSuccessMsg(
      `সফলভাবে ${currency} ${amt.toLocaleString()} টাকা বাকি জমা হিসেবে রেকর্ড করা হয়েছে (তারিখ: ${collectDate})`
    );
    setCollectAmount('');
    setCollectNote('');
    setCollectDueNo('');
    setIsCollectPinModalOpen(false);

    setTimeout(() => {
      setCollectSuccessMsg('');
    }, 6000);
  };

  // -------------------------------------------------------------
  // TAB 3: DATE-WISE COLLECTION TRACKING STATE
  // -------------------------------------------------------------
  const [historyDateFilter, setHistoryDateFilter] = useState<string>(todayDateStr);
  const [historyShowAllDates, setHistoryShowAllDates] = useState<boolean>(false);
  const [historySearch, setHistorySearch] = useState<string>('');

  const dateWisePayments = useMemo(() => {
    let list = [...(db.payments || [])];

    if (!historyShowAllDates && historyDateFilter) {
      list = list.filter((p) => p.date === historyDateFilter);
    }

    if (historySearch.trim()) {
      const q = historySearch.toLowerCase();
      list = list.filter(
        (p) =>
          p.receiptNo.toLowerCase().includes(q) ||
          p.customerName.toLowerCase().includes(q) ||
          p.shopName.toLowerCase().includes(q) ||
          (p.note && p.note.toLowerCase().includes(q))
      );
    }

    return list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [db.payments, historyDateFilter, historyShowAllDates, historySearch]);

  const historyTotalAmount = useMemo(() => {
    return dateWisePayments.reduce((sum, p) => sum + (p.amount || 0), 0);
  }, [dateWisePayments]);

  // -------------------------------------------------------------
  // TAB 4: DUE ENTRIES & SETTLE / VOID AUDIT TRACE STATE
  // -------------------------------------------------------------
  const [dueVoucherFilter, setDueVoucherFilter] = useState<'all' | 'active' | 'settled' | 'voided'>('all');
  const [dueVoucherSearch, setDueVoucherSearch] = useState<string>('');

  // Settle / Void Action Modal State
  const [voucherActionType, setVoucherActionType] = useState<'settle' | 'void' | null>(null);
  const [voucherTarget, setVoucherTarget] = useState<CustomerLedgerEntry | null>(null);
  const [voucherActionNote, setVoucherActionNote] = useState<string>('');
  const [isVoucherPinModalOpen, setIsVoucherPinModalOpen] = useState<boolean>(false);

  // Extract all due entries (where debit > 0)
  const dueVoucherEntries = useMemo(() => {
    const list = (db.customerLedgers || []).filter((l) => {
      // Any record representing an addition of due (due sale, opening balance, daily sheet due)
      return (
        l.debit > 0 &&
        (l.type === 'sale' ||
          l.type === 'opening' ||
          l.type === 'adjustment' ||
          l.referenceId?.startsWith('DUE-') ||
          l.referenceId?.startsWith('MEMO-') ||
          l.referenceId?.startsWith('SALE-') ||
          l.referenceId === 'OPENING')
      );
    });

    let filtered = list;

    if (dueVoucherFilter === 'active') {
      filtered = filtered.filter((l) => !l.status || l.status === 'active');
    } else if (dueVoucherFilter === 'settled') {
      filtered = filtered.filter((l) => l.status === 'settled');
    } else if (dueVoucherFilter === 'voided') {
      filtered = filtered.filter((l) => l.status === 'voided');
    }

    if (dueVoucherSearch.trim()) {
      const rawQ = dueVoucherSearch.trim();
      const q = rawQ.toLowerCase();
      filtered = filtered.filter((l) => {
        const cust = db.customers.find((c) => c.id === l.customerId);
        return (
          matchesDueNumber(l.referenceId, rawQ) ||
          l.referenceId?.toLowerCase().includes(q) ||
          l.description?.toLowerCase().includes(q) ||
          (cust && (cust.shopName.toLowerCase().includes(q) || cust.name.toLowerCase().includes(q) || cust.phone.includes(rawQ)))
        );
      });
    }

    return filtered.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [db.customerLedgers, db.customers, dueVoucherFilter, dueVoucherSearch]);

  const openSettleModal = (item: CustomerLedgerEntry) => {
    setVoucherActionType('settle');
    setVoucherTarget(item);
    setVoucherActionNote('দোকানদারের সাথে সম্পূর্ণ সমন্বয় সম্পন্ন');
    setIsVoucherPinModalOpen(true);
  };

  const openVoidModal = (item: CustomerLedgerEntry) => {
    setVoucherActionType('void');
    setVoucherTarget(item);
    setVoucherActionNote('ভুলবশত এন্ট্রি রেকর্ড বাতিল করা হলো');
    setIsVoucherPinModalOpen(true);
  };

  const handleConfirmVoucherAction = () => {
    if (!voucherTarget || !voucherActionType) return;
    const refKey = voucherTarget.referenceId || voucherTarget.id;

    if (voucherActionType === 'settle') {
      settleDueEntry(refKey, voucherActionNote);
    } else if (voucherActionType === 'void') {
      voidDueEntry(refKey, voucherActionNote);
    }

    setIsVoucherPinModalOpen(false);
    setVoucherTarget(null);
    setVoucherActionType(null);
    setVoucherActionNote('');
  };

  return (
    <div id="due-module" className="space-y-6">
      {/* Top Header Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
              <Wallet className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 font-bengali">
                Due / বাকি খাতা ও বকেয়া ব্যবস্থাপনা
              </h1>
              <p className="text-xs text-slate-500">
                সকল কাস্টমারের বর্তমান বকেয়া পর্যবেক্ষণ, তারিখভিত্তিক আদায় ট্র্যাকিং ও ভাউচার নিষ্পত্তি
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {/* Primary Action Button: + বাকি জমা */}
            <button
              id="header-due-collection-btn"
              type="button"
              onClick={() => {
                setModalCustomer(null);
                setModalDueId(undefined);
                setModalDueNo(undefined);
                setModalDefaultAmount(undefined);
                setIsDueConfirmModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition-colors shadow-md shadow-emerald-900/15 cursor-pointer active:scale-[0.98]"
              title="নতুন বাকি জমা / আদায় এন্ট্রি করুন"
            >
              <HandCoins className="h-4 w-4" />
              <span>+ বাকি জমা</span>
            </button>

            <button
              id="add-manual-due-btn"
              type="button"
              onClick={() => {
                setAddDueErrorMsg('');
                setAddDueSuccessMsg('');
                setIsAddDueModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 transition-colors shadow-xs cursor-pointer active:scale-[0.98]"
              title="নতুন বা পূর্বের বকেয়া বাকি এন্ট্রি যোগ করুন"
            >
              <Plus className="h-4 w-4" />
              <span>+ বাকি এন্ট্রি</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenPrintPreview(null)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-900 hover:bg-sky-100 hover:border-sky-400 transition-colors shadow-xs cursor-pointer"
              title="প্রিন্ট প্রিভিউ দেখুন"
            >
              <Eye className="h-4 w-4 text-sky-600" />
              <span>প্রিন্ট প্রিভিউ</span>
            </button>

            <button
              type="button"
              onClick={() => setIsAllDuesShareModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 hover:border-emerald-400 transition-colors shadow-xs cursor-pointer"
              title="SR, DSR, TSM বা ম্যানেজারকে সকল বকেয়া তালিকা পাঠান"
            >
              <Share2 className="h-4 w-4 text-emerald-600" />
              <span>সকল বাকি শেয়ার</span>
            </button>
          </div>
        </div>
      </div>

      {/* Top Summary Cards (4 Primary Metrics) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 shadow-xs">
          <span className="text-xs font-medium text-rose-800">মোট বকেয়া (Total Outstanding)</span>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-rose-700 truncate">
            {currency} {totalOutstandingDue.toLocaleString()}
          </p>
          <span className="text-[11px] text-rose-600 font-medium">কাস্টমারদের নিকট পাওনা</span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <span className="text-xs font-medium text-slate-600">বাকি থাকা কাস্টমার</span>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-slate-800">
            {customersWithDue.length} <span className="text-xs font-normal text-slate-400">জন</span>
          </p>
          <span className="text-[11px] text-slate-500">মোট {db.customers.length} জন কাস্টমারের মধ্যে</span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <span className="text-xs font-medium text-slate-600">আজকের নতুন বাকি (New Due)</span>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-amber-600 truncate">
            {currency} {todayNewDue.toLocaleString()}
          </p>
          <span className="text-[11px] text-amber-600">আজকের বিক্রয় বকেয়া</span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <span className="text-xs font-medium text-slate-600">আজকের আদায় (Today's Collection)</span>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-emerald-600 truncate">
            {currency} {todayCollection.toLocaleString()}
          </p>
          <span className="text-[11px] text-emerald-600">আজকে ক্যাশ ও ব্যাংকে প্রাপ্তি</span>
        </div>
      </div>

      {/* Less / Owner Advance Reference Banner (Fully Independent Figure) */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-600 text-white shadow-xs shrink-0">
            <Coins className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-amber-950 font-bengali">
                লেস হিসাব রেফারেন্স (Owner Advance / Less)
              </span>
              <span className="rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold px-2 py-0.5 border border-amber-200">
                স্বতন্ত্র রেফারেন্স (বাকি/বিক্রির বাইরে)
              </span>
            </div>
            <p className="text-[11px] text-amber-800/80">
              মালিকের নিজস্ব পকেট থেকে পরিশোধিত অর্থ যা পরবর্তীতে ডিলার হতে সমন্বয়যোগ্য
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-white px-3 py-1.5 border border-amber-200 text-right shadow-2xs">
            <span className="text-[10px] font-medium text-amber-700 block">আজকের লেস</span>
            <span className="text-sm font-bold text-amber-900">
              {currency} {todayLessAmount.toLocaleString()}
            </span>
          </div>

          <div className="rounded-lg bg-white px-3 py-1.5 border border-rose-200 text-right shadow-2xs">
            <span className="text-[10px] font-medium text-rose-700 block">মোট বকেয়া লেস (ফেরত আসবে)</span>
            <span className="text-sm font-bold text-rose-900">
              {currency} {totalOutstandingLess.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* Collapsible "সময় অনুযায়ী বাকি" (Dues by Period) Summary Panel */}
      <DuesByPeriodPanel
        summary={duesByPeriodSummary}
        currency={currency}
        routeFilterLabel={periodRouteFilterLabel}
        srFilterLabel={periodSrFilterLabel}
        customStartDate={customPeriodStartDate}
        customEndDate={customPeriodEndDate}
        onChangeCustomStartDate={(val) => {
          setCustomPeriodStartDate(val);
          if (selectedPeriodFilter?.id === 'custom') {
            const cStart = val <= customPeriodEndDate ? val : customPeriodEndDate;
            const cEnd = val <= customPeriodEndDate ? customPeriodEndDate : val;
            setSelectedPeriodFilter({
              id: 'custom',
              label: `কাস্টম (${formatDate(cStart)} — ${formatDate(cEnd)})`,
              startDate: cStart,
              endDate: cEnd,
            });
          }
        }}
        onChangeCustomEndDate={(val) => {
          setCustomPeriodEndDate(val);
          if (selectedPeriodFilter?.id === 'custom') {
            const cStart = customPeriodStartDate <= val ? customPeriodStartDate : val;
            const cEnd = customPeriodStartDate <= val ? val : customPeriodStartDate;
            setSelectedPeriodFilter({
              id: 'custom',
              label: `কাস্টম (${formatDate(cStart)} — ${formatDate(cEnd)})`,
              startDate: cStart,
              endDate: cEnd,
            });
          }
        }}
        activePeriodFilter={selectedPeriodFilter}
        onSelectPeriodFilter={handleSelectPeriodDrillDown}
        onOpenPrintPreview={(includeCustom) => {
          setIncludeCustomInPeriodPrint(includeCustom);
          setIsPeriodPrintModalOpen(true);
        }}
      />

      {/* Global Success Notification Toast */}
      {collectSuccessMsg && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-900 text-xs sm:text-sm font-bold flex items-center justify-between gap-2 shadow-sm animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span>{collectSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setCollectSuccessMsg('')}
            className="text-emerald-700 hover:text-emerald-900 text-xs underline cursor-pointer"
          >
            বন্ধ করুন
          </button>
        </div>
      )}

      {/* Navigation Sub-Tabs */}
      <div id="due-list-section" className="flex border-b border-slate-200 bg-white rounded-t-xl px-2 pt-2 gap-1 overflow-x-auto scroll-mt-4">
        <button
          onClick={() => setActiveTab('customers')}
          className={`px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors flex items-center gap-2 ${
            activeTab === 'customers'
              ? 'border-rose-600 text-rose-700 bg-rose-50/50 rounded-t-lg'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-t-lg'
          }`}
        >
          <Wallet className="h-4 w-4" />
          <span>১. কাস্টমার বকেয়া তালিকা ({filteredCustomers.filter((c) => c.currentDue > 0).length})</span>
        </button>

        <button
          onClick={() => setActiveTab('search_collect')}
          className={`px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors flex items-center gap-2 ${
            activeTab === 'search_collect'
              ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50 rounded-t-lg'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-t-lg'
          }`}
        >
          <HandCoins className="h-4 w-4" />
          <span>২. বাকি সার্চ ও সরাসরি জমা (Due Collection)</span>
        </button>

        <button
          onClick={() => setActiveTab('collection_history')}
          className={`px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors flex items-center gap-2 ${
            activeTab === 'collection_history'
              ? 'border-blue-600 text-blue-700 bg-blue-50/50 rounded-t-lg'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-t-lg'
          }`}
        >
          <Calendar className="h-4 w-4" />
          <span>৩. তারিখভিত্তিক বাকি আদায় ({dateWisePayments.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('due_vouchers')}
          className={`px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors flex items-center gap-2 ${
            activeTab === 'due_vouchers'
              ? 'border-purple-600 text-purple-700 bg-purple-50/50 rounded-t-lg'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-t-lg'
          }`}
        >
          <History className="h-4 w-4" />
          <span>৪. বাকি ভাউচার ও নিষ্পত্তি ({dueVoucherEntries.length})</span>
        </button>
      </div>

      {/* ============================================================= */}
      {/* TAB 1: CUSTOMER DUE LIST */}
      {/* ============================================================= */}
      {activeTab === 'customers' && (
        <div className="space-y-4">
          {/* Filters and Search Bar */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                {/* Search Input */}
                <div className="relative w-full sm:w-72">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    id="due-search-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="কাস্টমার / দোকান / ফোন খুঁজুন..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-xs text-slate-900 focus:border-rose-500 focus:bg-white focus:outline-hidden"
                  />
                </div>

                {/* SR Filter (Owner only) */}
                {isOwner && (
                  <div className="flex items-center gap-2">
                    <Filter className="h-4 w-4 text-slate-400" />
                    <select
                      id="due-sr-filter"
                      value={selectedSrFilter}
                      onChange={(e) => setSelectedSrFilter(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-700 focus:border-rose-500 focus:bg-white focus:outline-hidden"
                    >
                      <option value="all">সকল এসআর (All SR)</option>
                      {db.salesRepresentatives.map((sr) => (
                        <option key={sr.id} value={sr.id}>
                          {sr.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Route Filter */}
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-slate-400" />
                  <select
                    id="due-route-filter"
                    value={selectedRouteFilter}
                    onChange={(e) => setSelectedRouteFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-700 focus:border-rose-500 focus:bg-white focus:outline-hidden"
                  >
                    <option value="all">সকল রুট (All Routes)</option>
                    {availableRoutes.map((route) => (
                      <option key={route} value={route}>
                        {route}
                      </option>
                    ))}
                    <option value="no_route">রুট উল্লেখ নেই (No Route Specified)</option>
                  </select>
                </div>
              </div>

              {/* Add Due Button, View Mode Toggle, Range & Jump */}
              <div className="flex flex-wrap items-center gap-2 self-stretch sm:self-auto justify-between sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setAddDueErrorMsg('');
                    setAddDueSuccessMsg('');
                    const auto = getNextSuggestedDueNumber(db);
                    setAddDueNumberInput(auto.suggestedDueNo);
                    setAddDueNumberError('');
                    setIsAddDueModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 transition-colors shadow-2xs cursor-pointer"
                  title="পূর্বের বা নতুন বাকি এন্ট্রি"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>+ বাকি এন্ট্রি</span>
                </button>

                {/* View Mode Toggle: কাস্টমার অনুযায়ী vs বাকি নং অনুযায়ী */}
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setActiveCustomerViewMode('by_customer')}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      activeCustomerViewMode === 'by_customer'
                        ? 'bg-white text-rose-700 shadow-2xs font-extrabold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    কাস্টমার অনুযায়ী
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveCustomerViewMode('by_due')}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      activeCustomerViewMode === 'by_due'
                        ? 'bg-white text-rose-700 shadow-2xs font-extrabold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    বাকি নং অনুযায়ী ({toBengaliDigits(flatDueList.length)})
                  </button>
                </div>
              </div>
            </div>

            {/* Second row of controls: Range filter, Quick Jump, Show Paid, and Sort */}
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                {/* Number-range filter */}
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
                  <span className="text-[11px] font-bold text-slate-600 font-bengali">বাকি নং রেঞ্জ:</span>
                  <input
                    type="text"
                    value={dueRangeMin}
                    onChange={(e) => setDueRangeMin(e.target.value)}
                    placeholder="হতে (যেমন ৫০১)"
                    className="w-20 px-1.5 py-0.5 bg-white border border-slate-200 rounded text-center text-xs font-mono font-bold text-slate-800 focus:outline-none focus:border-rose-500"
                  />
                  <span className="text-slate-400 font-bold">-</span>
                  <input
                    type="text"
                    value={dueRangeMax}
                    onChange={(e) => setDueRangeMax(e.target.value)}
                    placeholder="পর্যন্ত (যেমন ৫৪০)"
                    className="w-20 px-1.5 py-0.5 bg-white border border-slate-200 rounded text-center text-xs font-mono font-bold text-slate-800 focus:outline-none focus:border-rose-500"
                  />
                  {(dueRangeMin || dueRangeMax) && (
                    <button
                      type="button"
                      onClick={() => {
                        setDueRangeMin('');
                        setDueRangeMax('');
                      }}
                      className="text-[10px] text-rose-600 font-bold hover:underline ml-1"
                    >
                      রিসেট
                    </button>
                  )}
                </div>

                {/* Quick jump to due number */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleJumpToDue();
                  }}
                  className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1"
                >
                  <span className="text-[11px] font-bold text-slate-600 font-bengali">বাকি নং-এ যান:</span>
                  <input
                    type="text"
                    value={jumpDueInput}
                    onChange={(e) => setJumpDueInput(e.target.value)}
                    placeholder="যেমন ৫৪০"
                    className="w-16 px-1.5 py-0.5 bg-white border border-slate-200 rounded text-center text-xs font-mono font-bold text-slate-800 focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="submit"
                    className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded font-bold text-[11px] transition-colors cursor-pointer"
                  >
                    যান
                  </button>
                </form>

                {/* Show Paid Toggle */}
                <label className="flex items-center gap-1.5 cursor-pointer select-none text-slate-700 hover:text-slate-900">
                  <input
                    type="checkbox"
                    checked={showPaidDues}
                    onChange={(e) => setShowPaidDues(e.target.checked)}
                    className="rounded border-slate-300 text-rose-600 focus:ring-rose-500 h-3.5 w-3.5"
                  />
                  <span className="text-[11px] font-semibold">পরিশোধিত দেখান</span>
                </label>
              </div>

              {/* Sort Order Selector */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 font-medium">সাজান:</span>
                <select
                  value={customerSortBy}
                  onChange={(e) =>
                    setCustomerSortBy(
                      e.target.value as 'due_no' | 'amount_desc' | 'amount_asc' | 'name' | 'promised_date'
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 focus:border-rose-500 focus:outline-none"
                >
                  <option value="due_no">বাকি নং অনুযায়ী (শেষ নম্বর - ক্রমানুসারে)</option>
                  <option value="promised_date">পরিশোধের তারিখ অনুযায়ী</option>
                  <option value="amount_desc">সর্বোচ্চ বকেয়া আগে</option>
                  <option value="amount_asc">সর্বনিম্ন বকেয়া আগে</option>
                  <option value="name">কাস্টমারের নাম অনুযায়ী</option>
                </select>
              </div>
            </div>

            {/* Quick filter buttons for পরিশোধের তারিখ */}
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-slate-500 font-semibold mr-1 flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-amber-600" />
                পরিশোধের তারিখ:
              </span>
              {[
                { key: 'all' as const, label: 'সব' },
                { key: 'today' as const, label: `আজ পরিশোধ (${toBengaliDigits(promisedFilterCounts.today)})` },
                { key: 'this_week' as const, label: `এই সপ্তাহ (${toBengaliDigits(promisedFilterCounts.thisWeek)})` },
                { key: 'overdue' as const, label: `মেয়াদ পেরিয়েছে (${toBengaliDigits(promisedFilterCounts.overdue)})` },
                { key: 'no_date' as const, label: `তারিখ নেই (${toBengaliDigits(promisedFilterCounts.noDate)})` },
              ].map((btn) => {
                const isActive = promisedDateFilter === btn.key;
                const isOverdueBtn = btn.key === 'overdue';
                const isTodayBtn = btn.key === 'today';
                return (
                  <button
                    key={btn.key}
                    type="button"
                    onClick={() => setPromisedDateFilter(btn.key)}
                    className={`px-2.5 py-1 rounded-lg font-bold border transition-colors cursor-pointer ${
                      isActive
                        ? isOverdueBtn
                          ? 'bg-rose-600 text-white border-rose-700 shadow-2xs'
                          : isTodayBtn
                          ? 'bg-amber-600 text-white border-amber-700 shadow-2xs'
                          : 'bg-slate-800 text-white border-slate-900 shadow-2xs'
                        : isOverdueBtn && promisedFilterCounts.overdue > 0
                        ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                        : isTodayBtn && promisedFilterCounts.today > 0
                        ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Route Summary Banner ("এই রুটের মোট বাকি") */}
          {selectedRouteFilter !== 'all' && (
            <div
              id="route-due-summary-banner"
              className="rounded-xl border border-rose-200 bg-linear-to-r from-rose-50 via-white to-rose-50/70 p-4 shadow-xs"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs shrink-0">
                    <MapPin className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-rose-950 font-bengali">
                        {selectedRouteFilter === 'no_route'
                          ? 'রুটবিহীন কাস্টমারদের মোট বাকি'
                          : 'এই রুটের মোট বাকি'}
                      </span>
                      <span className="rounded-full bg-rose-100 text-rose-800 text-[10px] font-semibold px-2.5 py-0.5 border border-rose-200">
                        Total Due for this Route
                      </span>
                    </div>
                    <p className="text-xs text-rose-700/90 mt-1 flex flex-wrap items-center gap-2 font-medium">
                      <span>রুট:</span>
                      <strong className="text-rose-900 font-bold bg-white px-2 py-0.5 rounded border border-rose-200/80">
                        {selectedRouteFilter === 'no_route'
                          ? 'রুট উল্লেখ নেই (No Route Specified)'
                          : selectedRouteFilter}
                      </strong>
                      <span className="text-rose-400">•</span>
                      <span>
                        বকেয়া কাস্টমার:{' '}
                        <strong className="text-rose-900 font-bold">
                          {totalRouteCustomersWithDueCount} জন
                        </strong>
                      </span>
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-white px-4 py-2 border border-rose-200 text-right shadow-2xs self-start sm:self-auto shrink-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 block">
                    {selectedRouteFilter === 'no_route' ? 'রুটবিহীন মোট বকেয়া' : 'এই রুটের মোট বাকি'}
                  </span>
                  <p className="text-xl sm:text-2xl font-black text-rose-700">
                    {currency} {totalRouteDue.toLocaleString()}
                  </p>
                  {(selectedSrFilter !== 'all' || searchQuery.trim()) && (
                    <span className="block text-[10px] text-slate-500 mt-0.5">
                      ফিল্টার ভিউ: {currency} {totalFilteredDue.toLocaleString()}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Active Period Drill-Down Filter Chip */}
          {selectedPeriodFilter && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSelectedPeriodFilter(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 text-xs font-bold shadow-2xs transition-colors cursor-pointer"
                  title="সময় ফিল্টার সরান"
                >
                  <span>ফিল্টার: {selectedPeriodFilter.label}</span>
                  <span className="text-sm leading-none font-black">×</span>
                </button>
                {selectedPeriodFilter.startDate && selectedPeriodFilter.endDate && (
                  <span className="text-[11px] font-mono text-rose-900">
                    ({formatDate(selectedPeriodFilter.startDate)}
                    {selectedPeriodFilter.startDate !== selectedPeriodFilter.endDate
                      ? ` — ${formatDate(selectedPeriodFilter.endDate)}`
                      : ''}
                    )
                  </span>
                )}
              </div>
              <span className="text-[11px] text-rose-800 font-medium">
                {activeCustomerViewMode === 'by_due'
                  ? `মোট ${toBengaliDigits(flatDueList.length)}টি বাকি`
                  : `মোট ${toBengaliDigits(filteredCustomers.length)} জন কাস্টমার`}
              </span>
            </div>
          )}

          {/* Customer Due Table / By Due View */}
          {activeCustomerViewMode === 'by_customer' ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-2 text-center w-10 shrink-0">#</th>
                      <th className="py-3 px-4">কাস্টমার / দোকান</th>
                      <th className="py-3 px-3">যোগাযোগ ও ঠিকানা</th>
                      <th className="py-3 px-3">এসআর</th>
                      <th className="py-3 px-3">পরিশোধের তারিখ</th>
                      <th className="py-3 px-3 text-right">পূর্বের বকেয়া</th>
                      <th className="py-3 px-3 text-right">বর্তমান বকেয়া</th>
                      <th className="py-3 px-4 text-right">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCustomers.map((cust, idx) => {
                      const hasDue = cust.currentDue > 0;
                      const isHighDue = cust.currentDue > 10000;
                      const custRoutes = Array.from(customerRouteMap.get(cust.id) || []);
                      const info = customerDueNumbersInfoMap.get(cust.id);
                      const dueNos = info ? info.dueNos : [];
                      const lastDueNo = info?.lastDueNo;
                      const latestMessage = (db.dueMessages || []).find((m) => m.customerId === cust.id);

                      return (
                        <tr
                          key={cust.id}
                          id={`customer-row-${cust.id}`}
                          className={`hover:bg-slate-50/70 transition-colors ${
                            hasDue ? 'bg-white' : 'bg-slate-50/30'
                          }`}
                        >
                          {/* Index */}
                          <td className="py-3 px-2 text-center font-mono font-medium text-slate-400 text-xs w-10 shrink-0">
                            {toBengaliDigits(idx + 1)}
                          </td>

                          {/* Customer / Shop */}
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                              <Store className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              <span>{cust.shopName}</span>
                              {/* Clickable Due Number Chips (All ascending, last emphasized) */}
                              {dueNos.length > 0 && (
                                <div className="flex items-center gap-1 flex-wrap">
                                  {dueNos.map((no) => {
                                    const isLast = no === lastDueNo;
                                    const isHighlighted =
                                      highlightedDueNo &&
                                      no.toLowerCase().trim() === highlightedDueNo.toLowerCase().trim();

                                    return (
                                      <button
                                        key={no}
                                        type="button"
                                        onClick={() => handleOpenCustomerEdit(cust, no)}
                                        className={`inline-flex items-center font-mono text-[10px] px-1.5 py-0.5 rounded transition-all cursor-pointer ${
                                          isHighlighted
                                            ? 'bg-rose-200 text-rose-950 font-black border-2 border-rose-600 ring-2 ring-rose-400 scale-105 animate-pulse'
                                            : isLast
                                            ? 'bg-amber-200/90 text-amber-950 font-black border border-amber-500 shadow-2xs ring-1 ring-amber-300'
                                            : 'bg-amber-50 text-amber-800 font-semibold border border-amber-200 hover:bg-amber-100 hover:border-amber-400'
                                        }`}
                                        title={`বাকি নং ${formatDueNumber(no)}${
                                          isLast ? ' (সর্বশেষ নম্বর - সিরিয়াল নির্ধারণকারী)' : ''
                                        } — ক্লিক করে এডিট পপআপে যান`}
                                      >
                                        <span>{formatDueNumber(no)}</span>
                                        {isLast && dueNos.length > 1 && (
                                          <span className="ml-0.5 text-[9px] text-amber-800" title="সর্বশেষ বাকি">★</span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">{cust.name}</p>
                          </td>

                          {/* Contact & Address */}
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1 text-slate-600">
                              <Phone className="h-3 w-3 text-slate-400" />
                              <span>{cust.phone}</span>
                            </div>
                            {cust.address && (
                              <p className="text-[11px] text-slate-400 truncate max-w-[180px] mt-0.5">
                                {cust.address}
                              </p>
                            )}
                            {custRoutes.length > 0 ? (
                              <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-600 font-medium">
                                <MapPin className="h-3 w-3 text-rose-500 shrink-0" />
                                <span className="truncate max-w-[170px]" title={custRoutes.join(', ')}>
                                  {custRoutes[0]}
                                </span>
                              </div>
                            ) : (
                              <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                                <MapPin className="h-3 w-3 text-slate-300 shrink-0" />
                                <span>রুট উল্লেখ নেই</span>
                              </div>
                            )}
                            {latestMessage && (
                              <div className="mt-1 flex items-center gap-1 text-[9.5px] text-slate-500 font-medium">
                                <Share2 className="h-2.5 w-2.5 text-emerald-600 shrink-0" />
                                <span
                                  className="bg-slate-100 border border-slate-200 px-1.5 py-0.2 rounded font-sans"
                                  title={`সর্বশেষ মেসেজ পাঠানো হয়েছে: ${formatMessageDateTime(latestMessage.createdAt)} (${
                                    latestMessage.channel === 'whatsapp' ? 'WhatsApp' : latestMessage.channel === 'messenger' ? 'Messenger' : 'কপি'
                                  })`}
                                >
                                  মেসেজ: {formatMessageDateTime(latestMessage.createdAt).split(',')[0]} ({latestMessage.channel === 'whatsapp' ? 'WA' : latestMessage.channel === 'messenger' ? 'FB' : 'কপি'})
                                </span>
                              </div>
                            )}
                          </td>

                          {/* SR */}
                          <td className="py-3 px-3 text-slate-600 font-medium">
                            {cust.assignedSrName || '-'}
                          </td>

                          {/* পরিশোধের তারিখ (Earliest across outstanding dues + (+N)) */}
                          <td className="py-3 px-3 whitespace-nowrap">
                            {(() => {
                              const pSummary = hasDue ? customerPromisedSummaryMap.get(cust.id) : undefined;
                              const earliest = pSummary?.earliestDate;
                              if (!hasDue || !earliest) {
                                return <span className="text-slate-400 font-mono">-</span>;
                              }
                              const pStatus = getPromisedDateStatus(earliest, todayDateStr, !hasDue);
                              return (
                                <div className="flex items-center gap-1 flex-wrap" title={pSummary?.tooltipText || ''}>
                                  <span
                                    className={`font-mono text-xs ${
                                      pStatus === 'overdue'
                                        ? 'text-rose-700 font-bold'
                                        : pStatus === 'today'
                                        ? 'text-amber-800 font-bold'
                                        : 'text-slate-700 font-semibold'
                                    }`}
                                  >
                                    {formatPromisedDateBn(earliest)}
                                  </span>
                                  {pSummary && pSummary.additionalCount > 0 && (
                                    <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-1 py-0.2 rounded border border-slate-200">
                                      (+{toBengaliDigits(pSummary.additionalCount)})
                                    </span>
                                  )}
                                  {pStatus === 'overdue' && (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200 text-[9.5px] font-bold">
                                      মেয়াদ পেরিয়েছে
                                    </span>
                                  )}
                                  {pStatus === 'today' && (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9.5px] font-bold">
                                      আজ
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </td>

                          {/* Opening Balance */}
                          <td className="py-3 px-3 text-right text-slate-500">
                            {currency} {cust.openingBalance.toLocaleString()}
                          </td>

                          {/* Current Due */}
                          <td className="py-3 px-3 text-right">
                            <span
                              className={`font-bold text-sm ${
                                hasDue ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {currency} {cust.currentDue.toLocaleString()}
                            </span>
                            {isHighDue && (
                              <span className="block text-[10px] font-semibold text-rose-500">
                                উচ্চ বকেয়া
                              </span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => onOpenCustomerLedger(cust)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                title="খতিয়ান দেখুন"
                              >
                                <BookOpen className="h-3.5 w-3.5 text-slate-500" />
                                <span>খতিয়ান</span>
                              </button>

                              <button
                                id={`share-due-btn-${cust.id}`}
                                onClick={() => {
                                  setShareCustomer(cust);
                                  setIsShareModalOpen(true);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 hover:border-emerald-400 transition cursor-pointer"
                                title={`${cust.shopName || cust.name}-এর বাকি তথ্য WhatsApp/Messenger-এ পাঠান`}
                              >
                                <Share2 className="h-3.5 w-3.5 text-emerald-600" />
                                <span>শেয়ার</span>
                              </button>

                              <button
                                id={`collect-row-btn-${cust.id}`}
                                onClick={() => {
                                  setModalCustomer(cust);
                                  setModalDueNo(lastDueNo || undefined);
                                  setModalDefaultAmount(cust.currentDue > 0 ? cust.currentDue : undefined);
                                  setIsDueConfirmModalOpen(true);
                                }}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 shadow-xs cursor-pointer active:scale-95"
                                title={`${cust.shopName || cust.name}-এর বাকি জমা নিন`}
                              >
                                <HandCoins className="h-3.5 w-3.5" />
                                <span>জমা নিন</span>
                              </button>

                              <button
                                id={`edit-customer-btn-${cust.id}`}
                                onClick={() => {
                                  handleOpenCustomerEdit(cust);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 hover:border-amber-400 transition cursor-pointer"
                                title={`${cust.shopName || cust.name}-এর তথ্য ও হিসাব এডিট করুন`}
                              >
                                <Edit className="h-3.5 w-3.5 text-amber-600" />
                                <span>এডিট</span>
                              </button>

                              {isOwner && (
                                <button
                                  onClick={() => {
                                    setCustomerToDelete(cust);
                                    setIsDeleteCustomerPinModalOpen(true);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 hover:border-rose-300 transition"
                                  title="কাস্টমার ডিলিট করুন (মালিকের পিন আবশ্যক)"
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                                  <span className="hidden sm:inline">ডিলিট</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {filteredCustomers.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-slate-500 text-xs">
                          <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                            <div className="h-10 w-10 rounded-full bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600 mb-1">
                              <Wallet className="h-5 w-5" />
                            </div>
                            <p className="font-bold text-slate-700 text-sm">কোন কাস্টমারের বকেয়া তথ্য পাওয়া যায়নি</p>
                            <p className="text-[11px] text-slate-400 leading-relaxed">
                              সিস্টেম ব্যবহারের পূর্বের বকেয়া বাকি বা নতুন বাকি এন্ট্রি যোগ করতে নিচের বাটনে ক্লিক করুন।
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setAddDueErrorMsg('');
                                setAddDueSuccessMsg('');
                                setIsAddDueModalOpen(true);
                              }}
                              className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 transition-colors shadow-xs cursor-pointer"
                            >
                              <Plus className="h-4 w-4" />
                              <span>+ বাকি এন্ট্রি যোগ করুন</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* By Due View: one row per due number in natural numeric order */
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-2 text-center w-10 shrink-0">#</th>
                      <th className="py-3 px-3">বাকি নং</th>
                      <th className="py-3 px-4">কাস্টমার ও দোকান</th>
                      <th className="py-3 px-3">বাকির তারিখ</th>
                      <th className="py-3 px-3">পরিশোধের তারিখ</th>
                      <th className="py-3 px-3">রুট / ঠিকানা</th>
                      <th className="py-3 px-3 text-right">টাকা ({currency})</th>
                      <th className="py-3 px-3 text-center">অবস্থা</th>
                      <th className="py-3 px-4 text-right">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {flatDueList.map((item, idx) => {
                      const isHighlighted =
                        highlightedDueNo &&
                        item.rawDueNo.toLowerCase().trim() === highlightedDueNo.toLowerCase().trim();
                      const cust = db.customers.find((c) => c.id === item.customerId);

                      return (
                        <tr
                          key={`${item.customerId}-${item.rawDueNo}-${idx}`}
                          id={`flat-due-row-${item.rawDueNo.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                          className={`hover:bg-slate-50/70 transition-colors ${
                            isHighlighted
                              ? 'bg-rose-50 border-y-2 border-rose-500 font-semibold'
                              : item.isPaid
                              ? 'bg-slate-50/40 text-slate-400'
                              : 'bg-white'
                          }`}
                        >
                          <td className="py-3 px-2 text-center font-mono font-medium text-slate-400 text-xs w-10 shrink-0">
                            {toBengaliDigits(idx + 1)}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-flex items-center font-mono text-xs font-black px-2 py-0.5 rounded border ${
                                isHighlighted
                                  ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                                  : item.isPaid
                                  ? 'bg-slate-100 text-slate-600 border-slate-300'
                                  : 'bg-amber-100 text-amber-950 border-amber-300'
                              }`}
                            >
                              {formatDueNumber(item.rawDueNo)}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                              <Store className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              <span>{item.shopName}</span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">{item.customerName}</p>
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-700 text-xs font-semibold whitespace-nowrap">
                            {item.date ? formatDate(item.date) : '-'}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <PromisedDatePicker
                              variant="cell"
                              value={item.promisedDate}
                              todayDateStr={todayDateStr}
                              isPaid={item.isEffectivelyPaid}
                              onChange={(newYmd) => {
                                updateDuePromisedDate(
                                  {
                                    ledgerId: item.ledgerId,
                                    dueId: item.dueId || item.id,
                                    dueRowId: item.dueRowId,
                                    dueNo: item.rawDueNo,
                                    customerId: item.customerId,
                                    sheetId: item.sheetId,
                                  },
                                  newYmd,
                                  'বাকি তালিকা থেকে পরিশোধের তারিখ পরিবর্তন'
                                );
                              }}
                            />
                          </td>
                          <td className="py-3 px-3 text-slate-600 text-[11px] truncate max-w-[160px]">
                            {item.routes.length > 0 ? item.routes.join(', ') : '-'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold">
                            <span className={!item.isPaid ? 'text-rose-700' : 'text-slate-400'}>
                              {currency} {item.amount.toLocaleString()}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            {item.isPaid ? (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                <Check className="h-3 w-3" />
                                <span>পরিশোধিত</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                                <span>বকেয়া</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {cust && (
                                <>
                                  <button
                                    onClick={() => onOpenCustomerLedger(cust)}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                    title="খতিয়ান দেখুন"
                                  >
                                    <BookOpen className="h-3 w-3 text-slate-500" />
                                    <span>খতিয়ান</span>
                                  </button>
                                  <button
                                    onClick={() => {
                                      setShareCustomer(cust);
                                      setIsShareModalOpen(true);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                                    title="বাকির তথ্য শেয়ার করুন"
                                  >
                                    <Share2 className="h-3 w-3 text-emerald-600" />
                                    <span className="hidden sm:inline">শেয়ার</span>
                                  </button>
                                  {!item.isPaid && (
                                    <button
                                      onClick={() => {
                                        setModalCustomer(cust);
                                        setModalDueId(item.id);
                                        setModalDueNo(item.rawDueNo);
                                        setModalDefaultAmount(item.amount > 0 ? item.amount : undefined);
                                        setIsDueConfirmModalOpen(true);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-xs font-bold text-white hover:bg-emerald-700 shadow-xs cursor-pointer"
                                      title={`বাকি নং ${formatDueNumber(item.rawDueNo)}-এর টাকা জমা নিন`}
                                    >
                                      <HandCoins className="h-3 w-3" />
                                      <span>জমা</span>
                                    </button>
                                  )}
                                  <button
                                    onClick={() => handleOpenCustomerEdit(cust, item.rawDueNo)}
                                    className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                                    title="এডিট"
                                  >
                                    <Edit className="h-3 w-3 text-amber-600" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {flatDueList.length === 0 && (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-slate-400 text-xs">
                          কোন বাকি রেকর্ড পাওয়া যায়নি
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 5: DATE-WISE বাকি জমার তালিকা AT THE BOTTOM OF THE বাকি PAGE */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden mt-6">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                  <HandCoins className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 font-bengali">
                    বাকি জমার তালিকা (Due Collections)
                  </h3>
                  <p className="text-[11px] text-slate-500 font-bengali">
                    তারিখ অনুযায়ী আদায়কৃত বাকি জমার পূর্ণাঙ্গ বিবরণ ও হিসাব
                  </p>
                </div>
              </div>

              {/* Date Filter Controls */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-slate-500 font-medium">তারিখ ফিল্টার:</span>
                <input
                  type="date"
                  value={bottomCollectionDateFilter}
                  onChange={(e) => setBottomCollectionDateFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-emerald-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setBottomCollectionDateFilter(todayDateStr)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
                    bottomCollectionDateFilter === todayDateStr
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  আজকের জমা
                </button>
                <button
                  type="button"
                  onClick={() => setBottomCollectionDateFilter('')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
                    bottomCollectionDateFilter === ''
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  সব জমা
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700 border-collapse">
                <thead className="bg-slate-100/80 text-[11px] font-bold text-slate-600 border-b border-slate-200 uppercase tracking-wider font-bengali">
                  <tr>
                    <th className="py-2.5 px-3">তারিখ</th>
                    <th className="py-2.5 px-3">কাস্টমার ও দোকান</th>
                    <th className="py-2.5 px-3 text-right">জমার পরিমাণ</th>
                    <th className="py-2.5 px-3">উৎস</th>
                    <th className="py-2.5 px-3">নোট / বিবরণ</th>
                    <th className="py-2.5 px-3 text-right">রসিদ নং</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bottomFilteredCollections.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 font-bengali">
                        {bottomCollectionDateFilter
                          ? `${formatDate(bottomCollectionDateFilter)}-এ কোনো বাকি জমা পাওয়া যায়নি`
                          : 'কোনো বাকি জমার রেকর্ড পাওয়া যায়নি'}
                      </td>
                    </tr>
                  ) : (
                    bottomFilteredCollections.map((col) => (
                      <tr key={col.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-3 font-mono font-medium text-slate-800 whitespace-nowrap">
                          {formatDate(col.date)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-slate-900">{col.shopName || col.customerName}</span>
                            {col.dueNo && (
                              <span className="inline-flex items-center px-1.5 py-0.2 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 font-mono font-bold text-[10px]">
                                বাকি নং {formatCompactDueNumber(col.dueNo)}
                              </span>
                            )}
                          </div>
                          {col.shopName && col.shopName !== col.customerName && (
                            <span className="text-[11px] text-slate-500 font-normal block">({col.customerName})</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                          {currency} {col.amount.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              col.source === 'বাকি পেজ'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-blue-100 text-blue-800 border border-blue-200'
                            }`}
                          >
                            {col.source || (col.note?.includes('দৈনিক হিসাব') ? 'ডেইলি হিসাব' : 'বাকি পেজ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate">
                          {col.note || '-'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-500 text-[11px] whitespace-nowrap">
                          {col.receiptNo || '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {bottomFilteredCollections.length > 0 && (
                  <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-xs font-bengali">
                    <tr>
                      <td colSpan={2} className="py-2.5 px-3 text-slate-800">
                        মোট জমা ({bottomFilteredCollections.length}টি এন্ট্রি):
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-700 text-sm">
                        {currency}{' '}
                        {bottomFilteredCollections
                          .reduce((sum, c) => sum + (c.amount || 0), 0)
                          .toLocaleString()}
                      </td>
                      <td colSpan={3}></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* TAB 2: SEARCH & DIRECT DUE COLLECTION (WITH PIN) */}
      {/* ============================================================= */}
      {activeTab === 'search_collect' && (
        <div className="space-y-5">
          {collectSuccessMsg && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-800 text-xs font-bold flex items-center gap-2 shadow-xs">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <span>{collectSuccessMsg}</span>
            </div>
          )}

          {/* Unified Smart Search Section */}
          <div className="rounded-xl border border-emerald-200 bg-linear-to-r from-emerald-50/70 via-white to-emerald-50/40 p-5 shadow-xs">
            <div className="max-w-3xl">
              <div className="flex items-center gap-2 mb-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-xs">
                  <Search className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    স্মার্ট সার্চ বাকি আদায় (Unified Due Search)
                  </h3>
                  <p className="text-xs text-slate-600">
                    দোকানের নাম, কাস্টমারের নাম, ফোন নম্বর অথবা বাকি নম্বর লিখে সরাসরি সার্চ করুন
                  </p>
                </div>
              </div>

              <div className="mt-3">
                <DueSmartSearch
                  dueIndex={dueNumberSearchIndex}
                  placeholder="দোকান / কাস্টমার নাম, ফোন নম্বর বা বাকি নং লিখুন..."
                  onSelectRecord={handleSelectSmartSearchItem}
                />
              </div>

              <p className="text-[11px] text-emerald-800 mt-2 flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>সার্চ করে ক্লিক করলে সরাসরি পিন ভেরিফিকেশন ও পরিমাণ সম্পাদনার পপআপ ওপেন হবে।</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Left: Quick Select from Top Due Customers */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs lg:col-span-1 space-y-3">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Store className="h-4 w-4 text-slate-500" />
                  <span>বকেয়া কাস্টমার তালিকা</span>
                </span>
                <span className="text-[10px] text-slate-500 font-normal">
                  {eligibleCollectCustomers.length} জন
                </span>
              </h3>

              <div className="space-y-1.5 max-h-[360px] overflow-y-auto pt-1">
                {eligibleCollectCustomers.map((c) => {
                  const isSelected = c.id === selectedCustomerId;
                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => {
                        setSelectedCustomerId(c.id);
                        setCollectAmount(c.currentDue.toString());
                        // Also prepare for modal
                        setModalCustomer(c);
                        setModalDueNo(undefined);
                        setModalDefaultAmount(c.currentDue);
                      }}
                      className={`w-full text-left p-3 rounded-lg border transition-all text-xs flex items-center justify-between cursor-pointer ${
                        isSelected
                          ? 'border-emerald-500 bg-emerald-50/80 font-bold text-emerald-950 shadow-2xs'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div>
                        <p className="font-bold flex items-center gap-1">
                          <Store className="h-3.5 w-3.5 text-slate-400" />
                          <span>{c.shopName}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{c.name} {c.phone && `(${c.phone})`}</p>
                      </div>
                      <div className="text-right">
                        <span className="text-rose-700 font-bold block">
                          {currency} {c.currentDue.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-slate-400">বর্তমান বকেয়া</span>
                      </div>
                    </button>
                  );
                })}

                {eligibleCollectCustomers.length === 0 && (
                  <p className="text-center py-6 text-slate-400 text-xs">
                    কোন বকেয়া কাস্টমার পাওয়া যায়নি
                  </p>
                )}
              </div>
            </div>

            {/* Right: Selected Customer Details & Quick Confirm */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs lg:col-span-2 space-y-4">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <HandCoins className="h-4 w-4 text-emerald-600" />
                <span>নির্বাচিত কাস্টমারের বাকি আদায় ফর্ম</span>
              </h3>

              {selectedCollectCustomer ? (
                <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="text-blue-900 font-bold text-sm">
                      {selectedCollectCustomer.shopName} ({selectedCollectCustomer.name})
                    </p>
                    <p className="text-[11px] text-blue-700">
                      ফোন: {selectedCollectCustomer.phone || 'তথ্য নেই'} | ঠিকানা: {selectedCollectCustomer.address || 'তথ্য নেই'}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-blue-700 font-medium block">বর্তমান মোট বকেয়া</span>
                    <span className="text-base font-black text-rose-700">
                      {currency} {selectedCollectCustomer.currentDue.toLocaleString()}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50/60 p-4 text-center text-xs text-amber-800">
                  বাম পাশের তালিকা থেকে কাস্টমার বাছুন অথবা উপরের সার্চবারে নাম/ফোন/বাকি নং খুঁজুন
                </div>
              )}

              <form onSubmit={handleInitiateCollection} className="space-y-4 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Explicit Collection Date */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-emerald-600" />
                        <span>আদায়ের তারিখ (Collection Date) *</span>
                      </span>
                      <span className="text-[11px] font-bold font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                        {formatDate(collectDate)}
                      </span>
                    </label>
                    <input
                      type="date"
                      value={collectDate}
                      onChange={(e) => setCollectDate(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-hidden"
                    />
                  </div>

                  {/* Amount */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      এই আদায়ের পরিমাণ (টাকা) *
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">
                        {currency}
                      </span>
                      <input
                        type="number"
                        min="1"
                        step="any"
                        value={collectAmount}
                        onChange={(e) => setCollectAmount(e.target.value)}
                        required
                        placeholder="0"
                        className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-2 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-hidden font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* Note */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    মন্তব্য / নোট (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={collectNote}
                    onChange={(e) => setCollectNote(e.target.value)}
                    placeholder="আদায় সংক্রান্ত কোনো মন্তব্য থাকলে লিখুন..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-hidden"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-3">
                  <button
                    type="submit"
                    disabled={!selectedCustomerId || !collectAmount || parseFloat(collectAmount) <= 0}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-xs cursor-pointer"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>পপআপ ওপেন করে পিন দিয়ে আদায় নিশ্চিত করুন</span>
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Today's Collection Records Table with "আদায়কৃত" Status */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                আজকের সংগৃহীত বাকি আদায় (Today's Collections)
              </span>
              <span className="font-bold font-mono text-xs text-emerald-700">
                মোট আদায়: {currency} {todayCollection.toLocaleString()}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/50 text-slate-600 font-semibold">
                    <th className="py-2.5 px-2 text-center w-10">#</th>
                    <th className="py-2.5 px-3">রশিদ নং</th>
                    <th className="py-2.5 px-3">দোকান / কাস্টমার</th>
                    <th className="py-2.5 px-3">তারিখ</th>
                    <th className="py-2.5 px-3 text-right">আদায়ের পরিমাণ</th>
                    <th className="py-2.5 px-3 text-center">অবস্থা</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(db.payments || [])
                    .filter((p) => p.date === todayDateStr)
                    .map((p, idx) => (
                      <tr key={p.id} className="hover:bg-slate-50/60">
                        <td className="py-2 px-2 text-center font-mono font-medium text-slate-400 text-xs">
                          {toBengaliDigits(idx + 1)}
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-slate-700">{p.receiptNo}</td>
                        <td className="py-2 px-3 font-medium text-slate-900">{p.customerName}</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">{formatDate(p.date)}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                          {currency} {p.amount.toLocaleString()}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            আদায়কৃত
                          </span>
                        </td>
                      </tr>
                    ))}

                  {!(db.payments || []).some((p) => p.date === todayDateStr) && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400 text-xs">
                        আজকের তারিখে এখনো কোনো বাকি আদায় এন্ট্রি নেই
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* TAB 3: DATE-WISE COLLECTION TRACKING */}
      {/* ============================================================= */}
      {activeTab === 'collection_history' && (
        <div className="space-y-4">
          {/* Date Picker & Search Filter */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                {/* Date Picker */}
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-blue-600" />
                  <span className="text-xs font-bold text-slate-700">আদায়ের তারিখ:</span>
                  <input
                    type="date"
                    value={historyDateFilter}
                    disabled={historyShowAllDates}
                    onChange={(e) => {
                      setHistoryDateFilter(e.target.value);
                      setHistoryShowAllDates(false);
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden disabled:bg-slate-100 disabled:text-slate-400"
                  />
                  {!historyShowAllDates && historyDateFilter && (
                    <span className="text-[11px] font-bold font-mono text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                      {formatDate(historyDateFilter)}
                    </span>
                  )}
                </div>

                {/* Quick Date Buttons */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryDateFilter(todayDateStr);
                      setHistoryShowAllDates(false);
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold border ${
                      !historyShowAllDates && historyDateFilter === todayDateStr
                        ? 'border-blue-500 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    আজকের আদায়
                  </button>

                  <button
                    type="button"
                    onClick={() => setHistoryShowAllDates(!historyShowAllDates)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold border ${
                      historyShowAllDates
                        ? 'border-blue-500 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    সকল তারিখের আদায়
                  </button>
                </div>
              </div>

              {/* Search in History */}
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="রসিদ নং / দোকান / কাস্টমার..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:bg-white focus:outline-hidden"
                />
              </div>
            </div>

            {/* Date-wise Total Banner */}
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between text-xs text-slate-600">
              <span>
                ফিল্টার:{' '}
                <strong className="text-slate-900">
                  {historyShowAllDates ? 'সকল তারিখ' : `তারিখ: ${historyDateFilter}`}
                </strong>{' '}
                (মোট <strong className="text-slate-900">{dateWisePayments.length}</strong> টি আদায় রেকর্ড)
              </span>

              <span className="font-bold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-md border border-emerald-200">
                মোট আদায়: {currency} {historyTotalAmount.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Collection Records Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-2 text-center w-10">#</th>
                    <th className="py-3 px-4">আদায়ের তারিখ</th>
                    <th className="py-3 px-3">রসিদ নং / ভাউচার</th>
                    <th className="py-3 px-3">কাস্টমার ও দোকান</th>
                    <th className="py-3 px-3">মাধ্যম ও গ্রহণকারী</th>
                    <th className="py-3 px-3">নোট / বিবরণ</th>
                    <th className="py-3 px-4 text-right">আদায়ের পরিমাণ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dateWisePayments.map((p, idx) => (
                    <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-2 text-center font-mono font-medium text-slate-400 text-xs">
                        {toBengaliDigits(idx + 1)}
                      </td>

                      {/* Date */}
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800">
                        {formatDate(p.date)}
                      </td>

                      {/* Receipt No */}
                      <td className="py-3 px-3 font-mono font-bold text-blue-700">
                        <div>{p.receiptNo}</div>
                        {p.dueNo && (
                          <span className="inline-flex items-center mt-0.5 px-1.5 py-0.2 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 text-[10px]">
                            বাকি নং {formatCompactDueNumber(p.dueNo)}
                          </span>
                        )}
                      </td>

                      {/* Customer / Shop */}
                      <td className="py-3 px-3">
                        <span className="font-bold text-slate-900 block">{p.shopName}</span>
                        <span className="text-[11px] text-slate-500">{p.customerName}</span>
                      </td>

                      {/* Method & Received By */}
                      <td className="py-3 px-3 text-slate-600">
                        <span className="capitalize font-semibold">{p.paymentMethod}</span>
                        <span className="text-[11px] text-slate-400 block">
                          আদায়কারী: {p.receivedBy || '-'}
                        </span>
                      </td>

                      {/* Note */}
                      <td className="py-3 px-3 text-slate-500 max-w-[200px] truncate">
                        {p.note || '-'}
                      </td>

                      {/* Amount */}
                      <td className="py-3 px-4 text-right">
                        <span className="font-bold text-sm text-emerald-700 font-mono">
                          {currency} {p.amount.toLocaleString()}
                        </span>
                      </td>
                    </tr>
                  ))}

                  {dateWisePayments.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 text-xs">
                        নির্বাচিত তারিখে কোনো আদায়ের তথ্য পাওয়া যায়নি
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* TAB 4: DUE ENTRIES & SETTLE / VOID AUDIT TRACE */}
      {/* ============================================================= */}
      {activeTab === 'due_vouchers' && (
        <div className="space-y-4">
          {/* Filter and Search */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-700">অবস্থা ফিল্টার:</span>
                {(['all', 'active', 'settled', 'voided'] as const).map((filterVal) => {
                  const labels = {
                    all: 'সকল ভাউচার',
                    active: 'সক্রিয় বকেয়া',
                    settled: 'নিষ্পত্তি সম্পন্ন',
                    voided: 'বাতিলকৃত',
                  };
                  return (
                    <button
                      key={filterVal}
                      type="button"
                      onClick={() => setDueVoucherFilter(filterVal)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors ${
                        dueVoucherFilter === filterVal
                          ? 'border-purple-500 bg-purple-50 text-purple-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {labels[filterVal]}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={dueVoucherSearch}
                  onChange={(e) => setDueVoucherSearch(e.target.value)}
                  placeholder="ভাউচার নং / দোকান / কাস্টমার..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:bg-white focus:outline-hidden"
                />
              </div>
            </div>

            <p className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              * কোনো বাকি নিষ্পত্তি (Settled) বা বাতিল (Void) করলে ইতিহাস মুছে ফেলা হয় না; তারিখ ও নোটসহ অডিট রেকর্ড সংরক্ষিত থাকে।
            </p>
          </div>

          {/* Due Entries Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-2 text-center w-10">#</th>
                    <th className="py-3 px-4">তারিখ</th>
                    <th className="py-3 px-3">ভাউচার নং / রেফারেন্স</th>
                    <th className="py-3 px-3">কাস্টমার ও দোকান</th>
                    <th className="py-3 px-3 text-right">বাকির পরিমাণ</th>
                    <th className="py-3 px-3 text-center">স্ট্যাটাস</th>
                    <th className="py-3 px-3">অডিট বিবরণ ও নোট</th>
                    <th className="py-3 px-4 text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dueVoucherEntries.map((entry, idx) => {
                    const cust = db.customers.find((c) => c.id === entry.customerId);
                    const isSettled = entry.status === 'settled';
                    const isVoided = entry.status === 'voided';
                    const isActive = !isSettled && !isVoided;

                    return (
                      <tr key={entry.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-2 text-center font-mono font-medium text-slate-400 text-xs">
                          {toBengaliDigits(idx + 1)}
                        </td>

                        {/* Date */}
                        <td className="py-3 px-4 font-mono font-medium text-slate-700">
                          {formatDate(entry.date)}
                        </td>

                        {/* Voucher / Ref */}
                        <td className="py-3 px-3 font-mono font-bold text-slate-900">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="bg-slate-100 text-slate-900 px-1.5 py-0.5 rounded border border-slate-200">
                              {entry.referenceId ? formatDueNumber(entry.referenceId) : entry.id}
                            </span>
                            {isOwner && entry.referenceId && (
                              <button
                                type="button"
                                onClick={() => handleOpenEditVoucherDueNo(entry)}
                                className="p-1 rounded text-slate-400 hover:text-amber-700 hover:bg-amber-50 transition cursor-pointer"
                                title="বাকি নং পরিবর্তন করুন (কোনো পিন কোড প্রয়োজন নেই)"
                              >
                                <Edit className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Customer / Shop */}
                        <td className="py-3 px-3">
                          <span className="font-bold text-slate-900 block">
                            {cust?.shopName || 'অজানা দোকান'}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {cust?.name || 'কাস্টমার'}
                          </span>
                        </td>

                        {/* Due Amount */}
                        <td className="py-3 px-3 text-right font-bold font-mono text-rose-700">
                          {currency} {entry.debit.toLocaleString()}
                        </td>

                        {/* Status */}
                        <td className="py-3 px-3 text-center">
                          {isActive && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                              বকেয়া বিদ্যমান
                            </span>
                          )}
                          {isSettled && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                              নিষ্পত্তি সম্পন্ন
                            </span>
                          )}
                          {isVoided && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-300">
                              বাতিলকৃত
                            </span>
                          )}
                        </td>

                        {/* Audit Note */}
                        <td className="py-3 px-3 text-slate-600 max-w-[200px]">
                          {isSettled && (
                            <div className="text-[11px]">
                              <span className="font-semibold text-emerald-700 block">
                                তারিখ: {formatDate(entry.settledDate || entry.date)}
                              </span>
                              <span className="text-slate-500">{entry.settledNote || 'নিষ্পত্তি করা হয়েছে'}</span>
                            </div>
                          )}
                          {isVoided && (
                            <div className="text-[11px]">
                              <span className="font-semibold text-rose-700 block">
                                বাতিলের তারিখ: {formatDate(entry.settledDate || entry.date)}
                              </span>
                              <span className="text-slate-500">{entry.settledNote || 'এন্ট্রি বাতিল'}</span>
                            </div>
                          )}
                          {isActive && (
                            <span className="text-[11px] text-slate-400">
                              {entry.description || '-'}
                            </span>
                          )}
                        </td>

                        {/* Actions (Only active entries can be settled or voided by owner) */}
                        <td className="py-3 px-4 text-right">
                          {isActive && isOwner && (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openSettleModal(entry)}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 px-2 py-1 text-xs font-semibold transition"
                                title="সম্পূর্ণ নিষ্পত্তি করুন (পিন আবশ্যক)"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>নিষ্পত্তি</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => openVoidModal(entry)}
                                className="inline-flex items-center gap-1 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 px-2 py-1 text-xs font-semibold transition"
                                title="ভুল এন্ট্রি বাতিল/মুছুন (পিন আবশ্যক)"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>বাতিল</span>
                              </button>
                            </div>
                          )}

                          {(!isActive || !isOwner) && (
                            <span className="text-[11px] text-slate-400">
                              {isSettled ? 'নিষ্পন্ন' : isVoided ? 'বাতিল' : '-'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {dueVoucherEntries.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400 text-xs">
                        কোনো বাকি ভাউচার পাওয়া যায়নি
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* PIN CONFIRMATION MODALS */}
      {/* ============================================================= */}
      {/* 1. Due Collection Pin Modal */}
      {isCollectPinModalOpen && selectedCollectCustomer && (
        <PinPromptModal
          isOpen={isCollectPinModalOpen}
          title="বাকি জমা অনুমোদন"
          subtitle={`কাস্টমার '${selectedCollectCustomer.shopName}'-এর নিকট হতে ${currency} ${parseFloat(collectAmount || '0').toLocaleString()} টাকা বাকি জমা হিসেবে রেকর্ড করতে নিরাপত্তা পিন দিন (তারিখ: ${collectDate}):`}
          itemName={`${selectedCollectCustomer.shopName} (জমা: ${currency} ${collectAmount})`}
          confirmButtonText="বাকি জমা নিশ্চিত করুন"
          confirmButtonVariant="primary"
          correctPin={db.settings.securityPin || currentUser.pin || '1234'}
          onSuccess={handleConfirmCollection}
          onClose={() => setIsCollectPinModalOpen(false)}
        />
      )}

      {/* 2. Settle / Void Due Entry Pin Modal */}
      {isVoucherPinModalOpen && voucherTarget && (
        <PinPromptModal
          isOpen={isVoucherPinModalOpen}
          title={
            voucherActionType === 'settle'
              ? 'বাকি ভাউচার নিষ্পত্তি অনুমোদন'
              : 'বাকি ভাউচার বাতিল/মুছে ফেলার অনুমোদন'
          }
          subtitle={
            voucherActionType === 'settle'
              ? `ভাউচার #${voucherTarget.referenceId || voucherTarget.id} (${currency} ${voucherTarget.debit.toLocaleString()} টাকা) নিষ্পত্তি হিসেবে মার্ক করতে নিরাপত্তা পিন দিন। কাস্টমারের বকেয়া থেকে এই পরিমাণ কর্তন হবে এবং ইতিহাসে রেকর্ড অক্ষুণ্ণ থাকবে:`
              : `ভাউচার #${voucherTarget.referenceId || voucherTarget.id} (${currency} ${voucherTarget.debit.toLocaleString()} টাকা) ভুলবশত এন্ট্রি হিসেবে বাতিল করতে নিরাপত্তা পিন দিন। কাস্টমারের বকেয়া থেকে এই পরিমাণ কর্তন হবে এবং অডিট ট্রেইল সংরক্ষিত থাকবে:`
          }
          itemName={`ভাউচার #${voucherTarget.referenceId || voucherTarget.id} (টাকা: ${currency} ${voucherTarget.debit.toLocaleString()})`}
          confirmButtonText={voucherActionType === 'settle' ? 'নিষ্পত্তি নিশ্চিত করুন' : 'বাতিল নিশ্চিত করুন'}
          confirmButtonVariant={voucherActionType === 'settle' ? 'primary' : 'danger'}
          correctPin={db.settings.securityPin || currentUser.pin || '1234'}
          onSuccess={handleConfirmVoucherAction}
          onClose={() => {
            setIsVoucherPinModalOpen(false);
            setVoucherTarget(null);
            setVoucherActionType(null);
          }}
        />
      )}

      {/* 3. Delete Customer Pin Modal */}
      {isDeleteCustomerPinModalOpen && customerToDelete && (
        <PinPromptModal
          isOpen={isDeleteCustomerPinModalOpen}
          title="কাস্টমার মুছে ফেলা অনুমোদন"
          subtitle={
            customerToDelete.currentDue > 0
              ? `⚠️ সতর্কতা: ${customerToDelete.shopName}-এর ${currency} ${customerToDelete.currentDue.toLocaleString()} টাকা বকেয়া বাকি আছে! মুছে ফেললে কাস্টমার ডিরেক্টরি থেকে সরানো হবে। নিশ্চিত করতে নিরাপত্তা পিন দিন:`
              : (db.customerLedgers || []).some((l) => l.customerId === customerToDelete.id)
              ? `ℹ️ এই কাস্টমারের পূর্বের লেনদেনের হিসাব রয়েছে। মুছে ফেলতে মালিকের নিরাপত্তা পিন দিন:`
              : `কাস্টমার '${customerToDelete.shopName}' নিশ্চিতভাবে মুছে ফেলতে মালিকের নিরাপত্তা পিন দিন:`
          }
          itemName={`${customerToDelete.shopName} (${customerToDelete.name})`}
          confirmButtonText="কাস্টমার ডিলিট করুন"
          confirmButtonVariant="danger"
          correctPin={db.settings.securityPin || currentUser.pin || '1234'}
          onSuccess={() => {
            deleteCustomer(customerToDelete.id);
            setIsDeleteCustomerPinModalOpen(false);
            setCustomerToDelete(null);
          }}
          onClose={() => {
            setIsDeleteCustomerPinModalOpen(false);
            setCustomerToDelete(null);
          }}
        />
      )}

      {/* Customer Edit Modal */}
      <CustomerEditModal
        isOpen={isCustomerEditModalOpen}
        customer={customerToEdit}
        initialTargetDueNo={customerEditTargetDueNo}
        onClose={() => {
          setIsCustomerEditModalOpen(false);
          setCustomerToEdit(null);
          setCustomerEditTargetDueNo(undefined);
        }}
        onSuccess={(msg) => {
          setCollectSuccessMsg(msg);
          setTimeout(() => setCollectSuccessMsg(''), 6000);
        }}
      />

      {/* Due Share Modal (WhatsApp & Messenger) */}
      <DueShareModal
        isOpen={isShareModalOpen}
        customer={shareCustomer}
        onClose={() => {
          setIsShareModalOpen(false);
          setShareCustomer(null);
        }}
        onSuccess={(msg) => {
          setCollectSuccessMsg(msg);
          setTimeout(() => setCollectSuccessMsg(''), 6000);
        }}
      />

      {/* All Dues Share Modal ("সকল বাকি শেয়ার") */}
      <AllDuesShareModal
        isOpen={isAllDuesShareModalOpen}
        onClose={() => setIsAllDuesShareModalOpen(false)}
        availableRoutes={availableRoutes}
        customerRouteMap={customerRouteMap}
        initialRouteFilter={selectedRouteFilter}
        initialSrFilter={selectedSrFilter}
        initialSearchQuery={searchQuery}
        onOpenPrintPreviewWithScope={(params) => {
          setIsAllDuesShareModalOpen(false);
          setPrintScopeOverride(params);
          setPrintAction(null);
          setIsPrintModalOpen(true);
        }}
        onSuccess={(msg) => {
          setCollectSuccessMsg(msg);
          setTimeout(() => setCollectSuccessMsg(''), 6000);
        }}
      />

      {/* 4. Due Collection Confirmation & PIN Modal (New Unified Flow) */}
      <DueCollectionConfirmModal
        isOpen={isDueConfirmModalOpen}
        customer={modalCustomer}
        dueId={modalDueId}
        dueNo={modalDueNo}
        dueIndex={dueNumberSearchIndex}
        defaultAmount={modalDefaultAmount}
        defaultDate={collectDate || todayDateStr}
        currency={currency}
        correctPin={db.settings.securityPin || currentUser.pin || '1234'}
        allCustomers={db.customers}
        allLedgers={db.customerLedgers}
        onConfirm={handleExecuteConfirmedDueCollection}
        onClose={() => {
          setIsDueConfirmModalOpen(false);
          setModalCustomer(null);
          setModalDueId(undefined);
          setModalDueNo(undefined);
          setModalDefaultAmount(undefined);
        }}
      />

      {/* 5. Due Print & Export Preview Modal */}
      <DuePrintPreviewModal
        isOpen={isPrintModalOpen}
        onClose={() => {
          setIsPrintModalOpen(false);
          setPrintScopeOverride(null);
        }}
        settings={db.settings}
        currency={currency}
        customers={scopedPrintPreviewData ? scopedPrintPreviewData.customers : filteredCustomers}
        totalDue={scopedPrintPreviewData ? scopedPrintPreviewData.totalDue : totalFilteredDue}
        totalCollected={totalCollectedForPreview}
        srFilter={scopedPrintPreviewData ? scopedPrintPreviewData.srFilter : selectedSrFilter}
        routeFilter={scopedPrintPreviewData ? scopedPrintPreviewData.routeFilter : selectedRouteFilter}
        customerRouteMap={customerRouteMap}
        customerDueNumberMap={customerDueNumberMap}
        todayDateStr={todayDateStr}
        initialAction={printAction}
        printViewMode={scopedPrintPreviewData ? scopedPrintPreviewData.printViewMode : activeCustomerViewMode}
        flatDues={scopedPrintPreviewData ? scopedPrintPreviewData.flatDues : flatDueList}
      />

      {/* 5b. Dues By Period Single-Page A4 Print Preview Modal */}
      <DuesByPeriodPrintModal
        isOpen={isPeriodPrintModalOpen}
        onClose={() => setIsPeriodPrintModalOpen(false)}
        settings={db.settings}
        currency={currency}
        summary={duesByPeriodSummary}
        routeFilterLabel={periodRouteFilterLabel}
        srFilterLabel={periodSrFilterLabel}
        todayDateStr={todayDateStr}
        includeCustomRowInPrint={includeCustomInPeriodPrint}
      />

      {/* 6. Manual Due Entry Modal ("+ বাকি এন্ট্রি" - Add Existing/Opening Due) */}
      {isAddDueModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 my-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shadow-xs">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 font-bengali">
                    + বাকি এন্ট্রি (পূর্বের বা নতুন বকেয়া বাকি)
                  </h3>
                  <p className="text-[11px] text-slate-500 font-bengali">
                    সিস্টেম ব্যবহারের পূর্বের বকেয়া বাকি অথবা কাস্টমারের বকেয়া সরাসরি যোগ করুন
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddDueModalOpen(false);
                  setAddDueErrorMsg('');
                  setAddDueSuccessMsg('');
                  setAddDueFoundFromDueNo(null);
                }}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Success message */}
            {addDueSuccessMsg && (
              <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-start gap-2 animate-in fade-in">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="font-semibold font-bengali">{addDueSuccessMsg}</span>
              </div>
            )}

            {/* Error message */}
            {addDueErrorMsg && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2 animate-in fade-in">
                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="font-semibold font-bengali">{addDueErrorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSaveAddDue} className="space-y-4">
              {/* Field 1: Customer / Shop Name with Autocomplete */}
              <div className="relative">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700 font-bengali">
                    কাস্টমার / দোকানের নাম *
                  </label>
                  {addDueSelectedCustomer && (
                    <button
                      type="button"
                      onClick={handleClearSelectedCustomer}
                      className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 hover:underline cursor-pointer"
                    >
                      কাস্টমার পরিবর্তন করুন
                    </button>
                  )}
                </div>

                {addDueSelectedCustomer ? (
                  <div className="space-y-1.5">
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 flex items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <Store className="h-4 w-4 text-emerald-700 shrink-0" />
                          <span className="font-bold text-emerald-950 text-xs font-bengali">
                            {addDueSelectedCustomer.shopName}
                          </span>
                          {addDueSelectedCustomer.name !== addDueSelectedCustomer.shopName && (
                            <span className="text-[11px] text-emerald-800">
                              ({addDueSelectedCustomer.name})
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-emerald-800">
                          {addDueSelectedCustomer.phone && (
                            <span>ফোন: {addDueSelectedCustomer.phone}</span>
                          )}
                          <span>
                            বর্তমান বকেয়া: {currency} {addDueSelectedCustomer.currentDue.toLocaleString()}
                          </span>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-200 text-emerald-900 text-[10px] font-bold">
                        <Check className="h-3 w-3" />
                        তালিকাভুক্ত
                      </span>
                    </div>
                    {addDueFoundFromDueNo && (
                      <div className="flex items-center">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 text-[10.5px] font-semibold font-bengali">
                          <Hash className="h-3 w-3 text-sky-600 shrink-0" />
                          <span>বাকি নং {formatShortDueNumber(addDueFoundFromDueNo)} থেকে পাওয়া</span>
                          <button
                            type="button"
                            onClick={() => setAddDueFoundFromDueNo(null)}
                            className="ml-0.5 text-sky-500 hover:text-sky-900 cursor-pointer"
                            title="হিন্ট সরান"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="relative">
                    <div className="relative">
                      <input
                        type="text"
                        required
                        value={addDueCustomerName}
                        onChange={(e) => {
                          setAddDueCustomerName(e.target.value);
                          setShowCustomerSuggestions(true);
                          setAddDueErrorMsg('');
                        }}
                        onFocus={() => setShowCustomerSuggestions(true)}
                        onKeyDown={(e) => {
                          if (!showCustomerSuggestions || addDueNavigableSuggestions.length === 0) {
                            return;
                          }
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setAddDueHighlightIndex(
                              (prev) => (prev + 1) % addDueNavigableSuggestions.length
                            );
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setAddDueHighlightIndex(
                              (prev) =>
                                (prev - 1 + addDueNavigableSuggestions.length) %
                                addDueNavigableSuggestions.length
                            );
                          } else if (e.key === 'Enter' || e.key === 'Tab') {
                            const selected = addDueNavigableSuggestions[addDueHighlightIndex];
                            if (selected) {
                              e.preventDefault();
                              if (selected.kind === 'customer') {
                                handleSelectCustomerSuggestion(selected.customer);
                              } else {
                                handleSelectCustomerSuggestion(
                                  selected.entry.customer,
                                  selected.entry.rawDueNo
                                );
                              }
                            }
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setShowCustomerSuggestions(false);
                          }
                        }}
                        placeholder="কাস্টমার, দোকানের নাম বা বাকি নং লিখুন..."
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                      />
                      {addDueCustomerName && (
                        <button
                          type="button"
                          onClick={() => {
                            setAddDueCustomerName('');
                            setShowCustomerSuggestions(false);
                          }}
                          className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {/* Grouped Autocomplete Suggestions Dropdown ("কাস্টমার" & "বাকি নং") */}
                    {showCustomerSuggestions && addDueNavigableSuggestions.length > 0 && (
                      <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg py-1 text-xs">
                        {addDueCustomerSuggestions.length > 0 && (
                          <div>
                            <div className="px-3 py-1 text-[10px] font-bold text-slate-500 uppercase tracking-wider bg-slate-50 border-b border-slate-100 sticky top-0 z-10">
                              কাস্টমার ({toBengaliDigits(addDueCustomerSuggestions.length)})
                            </div>
                            {addDueCustomerSuggestions.map((cust, idx) => {
                              const isHighlighted = idx === addDueHighlightIndex;
                              return (
                                <button
                                  key={cust.id}
                                  ref={(el) => {
                                    addDueOptionRefs.current[idx] = el;
                                  }}
                                  type="button"
                                  onMouseEnter={() => setAddDueHighlightIndex(idx)}
                                  onClick={() => handleSelectCustomerSuggestion(cust)}
                                  className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 border-b border-slate-50 last:border-0 transition-colors cursor-pointer ${
                                    isHighlighted ? 'bg-rose-50' : 'hover:bg-rose-50/60'
                                  }`}
                                >
                                  <div>
                                    <span className="font-bold text-slate-900 block">
                                      {cust.shopName}
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                      {cust.name} {cust.phone ? `• ${cust.phone}` : ''}
                                    </span>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <span className="text-[10px] text-slate-400 block">বর্তমান বকেয়া</span>
                                    <span className="font-bold text-rose-600 text-xs">
                                      {currency} {cust.currentDue.toLocaleString()}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {addDueDueNumberSuggestions.length > 0 && (
                          <div>
                            <div className="px-3 py-1 text-[10px] font-bold text-sky-700 uppercase tracking-wider bg-sky-50/90 border-y border-sky-100 sticky top-0 z-10">
                              বাকি নং ({toBengaliDigits(addDueDueNumberSuggestions.length)})
                            </div>
                            {addDueDueNumberSuggestions.map((entry, idx) => {
                              const flatIdx = addDueCustomerSuggestions.length + idx;
                              const isHighlighted = flatIdx === addDueHighlightIndex;
                              const fullName = formatCustomerFullDisplayName(entry.customer);
                              return (
                                <button
                                  key={`${entry.id}-${entry.normalizedDueNo}`}
                                  ref={(el) => {
                                    addDueOptionRefs.current[flatIdx] = el;
                                  }}
                                  type="button"
                                  onMouseEnter={() => setAddDueHighlightIndex(flatIdx)}
                                  onClick={() =>
                                    handleSelectCustomerSuggestion(entry.customer, entry.rawDueNo)
                                  }
                                  className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 border-b border-slate-50 last:border-0 transition-colors cursor-pointer ${
                                    isHighlighted ? 'bg-sky-50' : 'hover:bg-sky-50/60'
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono font-bold text-[10px]">
                                      #{entry.shortDueNo}
                                    </span>
                                    <span className="font-bold text-slate-900 truncate">
                                      {fullName}
                                    </span>
                                  </div>
                                  <div className="shrink-0 text-right">
                                    {entry.isPaid ? (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[10.5px]">
                                        পরিশোধিত
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-mono font-bold text-[10.5px]">
                                        এখনো বাকি {currency}{toBengaliDigits(entry.remainingAmount.toLocaleString())}
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {addDueCustomerName.trim() && !addDueSelectedCustomer && (
                      <p className="mt-1 text-[11px] text-emerald-600 font-bengali flex items-center gap-1">
                        <Check className="h-3 w-3" />
                        <span>নতুন নাম দেওয়া হয়েছে — সেভ করার সাথে সাথে নতুন কাস্টমার হিসেবে তৈরি হবে।</span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Field 2: Phone Number (shown/used only when creating a new customer) */}
              {!addDueSelectedCustomer && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 font-bengali">
                      ফোন নম্বর (নতুন কাস্টমারের ক্ষেত্রে)
                    </label>
                    <input
                      type="tel"
                      value={addDuePhone}
                      onChange={(e) => setAddDuePhone(e.target.value)}
                      placeholder="যেমন: 017xxxxxxxx"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                    />
                    <p className="mt-0.5 text-[10.5px] text-slate-400">
                      বিদ্যমান কাস্টমারের ক্ষেত্রে ফোন নম্বর স্বয়ংক্রিয়ভাবে সংরক্ষিত থাকে।
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1 font-bengali">
                        WhatsApp নম্বর (ঐচ্ছিক)
                      </label>
                      <input
                        type="tel"
                        value={addDueWhatsappPhone}
                        onChange={(e) => setAddDueWhatsappPhone(e.target.value)}
                        placeholder="খালি রাখলে ফোন নম্বর ব্যবহৃত হবে"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1 font-bengali">
                        Facebook লিংক / ইউজারনেম (ঐচ্ছিক)
                      </label>
                      <input
                        type="text"
                        value={addDueFacebookProfile}
                        onChange={(e) => setAddDueFacebookProfile(e.target.value)}
                        placeholder="যেমন: facebook.com/username"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Field 3: Route (dropdown of configured routes) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 font-bengali">
                  রুট (Route)
                </label>
                <div className="relative">
                  <select
                    value={addDueRoute}
                    onChange={(e) => setAddDueRoute(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                  >
                    <option value="">-- কোনো নির্দিষ্ট রুট নেই / সাধারণ --</option>
                    {availableRoutes.map((route) => (
                      <option key={route} value={route}>
                        {route}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="mt-0.5 text-[10.5px] text-slate-400">
                  রুট নির্বাচন করলে রুটভিত্তিক ফিল্টারে এই কাস্টমারের বাকি সঠিকভাবে প্রতিফলিত হবে।
                </p>
              </div>

              {/* Field 4, 5 & 6: Amount, Due No and Date (in 3 cols on desktop) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Amount */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 font-bengali">
                    বাকির পরিমাণ ({currency}) *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="any"
                    value={addDueAmount}
                    onChange={(e) => setAddDueAmount(e.target.value)}
                    placeholder="যেমন: 5000"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-rose-700 focus:border-rose-500 focus:outline-none font-mono"
                  />
                  {addDueAmount && !isNaN(parseFloat(addDueAmount)) && (
                    <p className="mt-0.5 text-[11px] font-semibold text-rose-600">
                      {currency} {parseFloat(addDueAmount).toLocaleString()}
                    </p>
                  )}
                </div>

                {/* বাকি নং (Editable with 'অটো' placeholder & duplicate check) */}
                <div className="relative">
                  <label className="block text-xs font-bold text-slate-700 mb-1 font-bengali">
                    বাকি নং
                  </label>
                  <input
                    type="text"
                    maxLength={12}
                    value={addDueNumberInput}
                    onChange={(e) => {
                      const sanitized = sanitizeDueNumberInput(e.target.value);
                      setAddDueNumberInput(sanitized);
                      if (sanitized) {
                        const dup = findDueNumberDuplicate(sanitized, db);
                        setAddDueNumberError(dup.isDuplicate ? (dup.message || 'ডুপ্লিকেট নম্বর') : '');
                      } else {
                        setAddDueNumberError('');
                      }
                    }}
                    placeholder="অটো"
                    className={`w-full rounded-xl border px-3 py-2 text-xs font-mono font-bold focus:outline-none transition-colors ${
                      addDueNumberError
                        ? 'border-rose-500 bg-rose-50 text-rose-900 focus:ring-1 focus:ring-rose-500'
                        : 'border-slate-300 bg-white text-slate-800 placeholder-slate-400 focus:border-rose-500'
                    }`}
                  />
                  {addDueNumberError ? (
                    <div className="mt-1">
                      <p className="text-[10px] text-rose-600 font-semibold leading-tight mb-1">
                        {addDueNumberError}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          const free = getNextFreeAutomaticDueNumber(db);
                          setAddDueNumberInput(free.dueNo);
                          setAddDueNumberError('');
                        }}
                        className="text-[10px] font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 px-2 py-0.5 rounded border border-amber-300 cursor-pointer"
                      >
                        পরবর্তী ফাঁকা নম্বর বসান
                      </button>
                    </div>
                  ) : (
                    <p className="mt-0.5 text-[10px] text-slate-500 font-bengali flex items-center justify-between">
                      <span>খালি রাখলে স্বয়ংক্রিয় বসবে</span>
                      {lastSavedDueNo && (
                        <span className="font-mono text-slate-600 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200">
                          শেষ নম্বর: <strong>{toBengaliDigits(lastSavedDueNo)}</strong>
                        </span>
                      )}
                    </p>
                  )}
                </div>

                {/* Date */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700 font-bengali">
                      তারিখ *
                    </label>
                    <span className="text-[10px] font-bold font-mono text-rose-700 bg-rose-50 px-1 py-0.2 rounded border border-rose-200">
                      {formatDate(addDueDate)}
                    </span>
                  </div>
                  <input
                    type="date"
                    required
                    value={addDueDate}
                    onChange={(e) => setAddDueDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Field 6: Note (Optional) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 font-bengali">
                  নোট বা বিবরণ (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={addDueNote}
                  onChange={(e) => setAddDueNote(e.target.value)}
                  placeholder="যেমন: পূর্বের খাতার বকেয়া জের / উদ্বোধনী বাকি"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                />
              </div>

              {/* Informational banner about non-interference with daily reconciliation */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 leading-relaxed font-bengali">
                ℹ️ <strong>নোট:</strong> এই এন্ট্রিটি সরাসরি কেন্দ্রীয় কাস্টমার বকেয়া খতিয়ানে (Due Ledger) অন্তর্ভুক্ত হবে এবং কাস্টমারের মোট বাকি বৃদ্ধি পাবে। এটি কোনো নির্দিষ্ট দিনের Daily হিসাবের ক্যাশ বা সেলস রিকনসিলিয়েশন পরিবর্তন করবে না। কোনো পিন আবশ্যক নয়।
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddDueModalOpen(false);
                    setAddDueErrorMsg('');
                    setAddDueSuccessMsg('');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>বাকি সংরক্ষণ করুন</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. Due Number Edit Modal (No PIN needed, auto audit logged) */}
      {voucherToEditDueNo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
                  <Edit className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">বাকি নং পরিবর্তন (Edit Due No)</h3>
                  <p className="text-[11px] text-slate-500">কোনো পিন কোড প্রয়োজন নেই</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setVoucherToEditDueNo(null);
                  setEditDueNoInput('');
                  setEditDueNoError('');
                  setEditDueNoSuccess('');
                }}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editDueNoSuccess && (
              <div className="mb-3 rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{editDueNoSuccess}</span>
              </div>
            )}

            {editDueNoError && (
              <div className="mb-3 rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-800 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                <span>{editDueNoError}</span>
              </div>
            )}

            <form onSubmit={handleSaveVoucherDueNo} className="space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">বর্তমান বাকি নং:</span>
                  <span className="font-mono font-bold text-slate-800">
                    {formatDueNumber(voucherToEditDueNo.referenceId || voucherToEditDueNo.id)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">কাস্টমার:</span>
                  <span className="font-semibold text-slate-800">
                    {db.customers.find((c) => c.id === voucherToEditDueNo.customerId)?.shopName ||
                      voucherToEditDueNo.customerName ||
                      'কাস্টমার'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">বাকির পরিমাণ:</span>
                  <span className="font-mono font-bold text-rose-700">
                    {currency} {voucherToEditDueNo.debit.toLocaleString()}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  নতুন বাকি নং (New Due Number) *
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={12}
                    required
                    value={editDueNoInput}
                    onChange={(e) => {
                      const sanitized = sanitizeDueNumberInput(e.target.value);
                      setEditDueNoInput(sanitized);
                      if (sanitized) {
                        const dup = findDueNumberDuplicate(sanitized, db, {
                          excludeLedgerId: voucherToEditDueNo.id,
                        });
                        setEditDueNoError(dup.isDuplicate ? (dup.message || 'ডুপ্লিকেট নম্বর') : '');
                      } else {
                        setEditDueNoError('');
                      }
                    }}
                    placeholder="যেমন: 125, A-45, DUE-0125"
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAutoFillNextFreeForVoucher}
                    className="px-2.5 py-2 text-[11px] font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-xl border border-amber-300 transition whitespace-nowrap cursor-pointer"
                    title="পরবর্তী ফাঁকা স্বয়ংক্রিয় নম্বর বসান"
                  >
                    ফাঁকা নম্বর
                  </button>
                </div>
                <p className="mt-1 text-[10.5px] text-slate-400">
                  সর্বোচ্চ ১২ অক্ষর, স্পেস ছাড়া। বাংলা সংখ্যা লিখলে স্বয়ংক্রিয় ইংরেজি হবে।
                </p>
              </div>

              <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-2.5 text-[11px] text-amber-900">
                ℹ️ বাকি নম্বর পরিবর্তনে টাকার পরিমাণ পরিবর্তন হয় না। পরিবর্তনের সম্পূর্ণ ইতিহাস অডিট ট্রেইলে সংরক্ষিত থাকবে।
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setVoucherToEditDueNo(null);
                    setEditDueNoInput('');
                    setEditDueNoError('');
                    setEditDueNoSuccess('');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={Boolean(editDueNoError) || !editDueNoInput.trim()}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-xs transition disabled:opacity-40 cursor-pointer"
                >
                  নম্বর পরিবর্তন করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

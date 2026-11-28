import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertOctagon,
  Calendar,
  Search,
  Filter,
  Package,
  FileText,
  MapPin,
  User,
  ArrowRight,
  TrendingDown,
  Eye,
  SlidersHorizontal,
  History,
  Ban,
  Lock,
  AlertTriangle,
  CheckCircle2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DailyAccountSheet, DailyAccountItem } from '../../types';
import { DamagePrintPreviewModal } from './DamagePrintPreviewModal';
import { DamageAdjustmentModal } from './DamageAdjustmentModal';
import { formatDate } from '../../utils/dateUtils';
import { toEnglishDigits } from '../../utils/dueUtils';
import {
  computeDamageAccountSummary,
  filterDamageAdjustments,
  DamageAdjustmentPeriodFilter,
  DamageAdjustmentWithBalances,
} from '../../utils/damageUtils';

interface DamageModuleProps {
  onOpenDailySheet?: (sheetId: string) => void;
  onNavigateToDailySales?: () => void;
}

interface FlattenedDamageItem {
  sheetId: string;
  sheetNo: string;
  date: string;
  route: string;
  srName: string;
  notes?: string;
  item: DailyAccountItem;
}

const PERIOD_FILTERS: Array<{ id: DamageAdjustmentPeriodFilter; label: string }> = [
  { id: 'today', label: 'আজ' },
  { id: 'this_month', label: 'এই মাস' },
  { id: 'last_month', label: 'গত মাস' },
  { id: 'last_3_months', label: 'গত ৩ মাস' },
  { id: 'this_year', label: 'এই বছর' },
  { id: 'all', label: 'সব সময়' },
  { id: 'custom', label: 'কাস্টম' },
];

export const DamageModule: React.FC<DamageModuleProps> = ({
  onOpenDailySheet,
  onNavigateToDailySales,
}) => {
  const { db, todayDateStr, voidDamageAdjustment } = useApp();
  const currency = db.settings.currency || '৳';

  // Daily Damage Filters
  const currentMonthStr = todayDateStr.slice(0, 7); // "YYYY-MM"
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedRoute, setSelectedRoute] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Adjustment History Filters
  const [adjPeriodFilter, setAdjPeriodFilter] = useState<DamageAdjustmentPeriodFilter>('all');
  const [adjCustomStart, setAdjCustomStart] = useState<string>(todayDateStr);
  const [adjCustomEnd, setAdjCustomEnd] = useState<string>(todayDateStr);

  // Adjustment & Void Modal States
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<DamageAdjustmentWithBalances | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidPin, setVoidPin] = useState('');
  const [voidError, setVoidError] = useState('');
  const [toastMsg, setToastMsg] = useState<string>('');

  // Print Modal State
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? '' : prev));
    }, 4000);
  };

  // Compute live summary & chronological balances
  const damageSummary = useMemo(() => {
    return computeDamageAccountSummary(
      db.dailySheets || [],
      db.damageAdjustments || [],
      todayDateStr,
      selectedMonth
    );
  }, [db.dailySheets, db.damageAdjustments, todayDateStr, selectedMonth]);

  // Filtered adjustment history
  const adjHistoryResult = useMemo(() => {
    return filterDamageAdjustments(
      damageSummary.adjustmentsWithBalancesNewestFirst,
      adjPeriodFilter,
      todayDateStr,
      adjCustomStart,
      adjCustomEnd
    );
  }, [
    damageSummary.adjustmentsWithBalancesNewestFirst,
    adjPeriodFilter,
    todayDateStr,
    adjCustomStart,
    adjCustomEnd,
  ]);

  // Extract all damage records across all daily sheets (newest date first)
  const allDamageItems = useMemo<FlattenedDamageItem[]>(() => {
    const list: FlattenedDamageItem[] = [];
    (db.dailySheets || []).forEach((sheet: DailyAccountSheet) => {
      if ((sheet.status as string) === 'void') return;
      if (Array.isArray(sheet.damageItems) && sheet.damageItems.length > 0) {
        sheet.damageItems.forEach((it: DailyAccountItem) => {
          const qty = Number(it.damageQty) || Number(it.issuedQty) || 0;
          const val = Number(it.damageValue) || 0;
          if (qty > 0 || val > 0 || (it.productName && it.productName.trim() !== '')) {
            list.push({
              sheetId: sheet.id,
              sheetNo: sheet.sheetNo || sheet.id,
              date: sheet.date,
              route: sheet.routeOrVan || 'রুট উল্লেখ নেই',
              srName: sheet.srName || 'এসআর উল্লেখ নেই',
              notes: sheet.notes,
              item: it,
            });
          }
        });
      }
    });

    return list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [db.dailySheets]);

  // Unique routes for filter
  const availableRoutes = useMemo(() => {
    const set = new Set<string>();
    allDamageItems.forEach((item) => {
      if (item.route && item.route !== 'রুট উল্লেখ নেই') {
        set.add(item.route);
      }
    });
    return Array.from(set).sort();
  }, [allDamageItems]);

  // Unique months for filter
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    allDamageItems.forEach((item) => {
      if (item.date && item.date.length >= 7) {
        set.add(item.date.slice(0, 7));
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allDamageItems]);

  // Filtered daily damage items
  const filteredItems = useMemo(() => {
    return allDamageItems.filter((record) => {
      if (selectedMonth !== 'all' && !record.date.startsWith(selectedMonth)) {
        return false;
      }
      if (selectedRoute !== 'all' && record.route !== selectedRoute) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchProduct = record.item.productName.toLowerCase().includes(q);
        const matchSheet = record.sheetNo.toLowerCase().includes(q);
        const matchSr = record.srName.toLowerCase().includes(q);
        const matchRoute = record.route.toLowerCase().includes(q);
        if (!matchProduct && !matchSheet && !matchSr && !matchRoute) {
          return false;
        }
      }
      return true;
    });
  }, [allDamageItems, selectedMonth, selectedRoute, searchQuery]);

  const filteredTotalValue = useMemo(() => {
    return filteredItems.reduce((sum, r) => sum + (Number(r.item.damageValue) || 0), 0);
  }, [filteredItems]);

  const filteredTotalPieces = useMemo(() => {
    return filteredItems.reduce(
      (sum, r) => sum + (Number(r.item.damageQty) || Number(r.item.issuedQty) || 0),
      0
    );
  }, [filteredItems]);

  const handleOpenVoidModal = (adj: DamageAdjustmentWithBalances) => {
    setVoidTarget(adj);
    setVoidReason('');
    setVoidPin('');
    setVoidError('');
  };

  const handleConfirmVoid = (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget) return;
    setVoidError('');

    if (!voidReason.trim()) {
      setVoidError('বাতিল করার কারণ লিখুন।');
      return;
    }

    const cleanPin = toEnglishDigits(voidPin).trim();
    if (!cleanPin || cleanPin.length < 4 || cleanPin.length > 6) {
      setVoidError('সঠিক ৪–৬ ডিজিটের পিন দিন।');
      return;
    }

    const res = voidDamageAdjustment(voidTarget.id, voidReason.trim(), cleanPin);
    if (!res.success) {
      setVoidError(res.error || 'বাতিল করা যায়নি।');
      return;
    }

    setVoidTarget(null);
    setVoidReason('');
    setVoidPin('');
    showToast('ড্যামেজ সমন্বয় বাতিল করা হয়েছে');
  };

  const formatSignedMoney = (val: number) => {
    if (val === 0) return `${currency} 0`;
    const sign = val > 0 ? '+' : '−';
    return `${sign}${currency} ${Math.abs(val).toLocaleString()}`;
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-600 px-4 py-3 text-xs font-bold text-white shadow-xl">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-rose-50 text-rose-600 rounded-lg border border-rose-200">
              <AlertOctagon className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">ড্যামেজ হিসাব (Damage Account)</h1>
              <p className="text-xs text-slate-500 mt-0.5">
                ডেইলি হিসাব খাতা থেকে মার্কেট ড্যামেজ ও কোম্পানি সমন্বয়ের হিসাব
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsAdjustModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 transition shadow-xs cursor-pointer"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>সমন্বয় করুন</span>
          </button>

          <button
            type="button"
            onClick={() => setIsPrintModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-900 hover:bg-sky-100 hover:border-sky-400 transition shadow-xs cursor-pointer"
            title="ড্যামেজ হিসাব প্রিন্ট প্রিভিউ দেখুন"
          >
            <Eye className="h-4 w-4 text-sky-600" />
            <span>প্রিন্ট প্রিভিউ</span>
          </button>

          {onNavigateToDailySales && (
            <button
              onClick={onNavigateToDailySales}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold border border-slate-300 transition-colors cursor-pointer"
            >
              <span>ডেইলি হিসাব</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Summary Balance Cards + Action */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: মোট ড্যামেজ (দৈনিক এন্ট্রি, সব সময়) */}
        <div className="bg-white p-5 rounded-xl border border-rose-100 shadow-xs hover:border-rose-300 transition-colors">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-bold text-rose-700">
              মোট ড্যামেজ (দৈনিক এন্ট্রি, সব সময়)
            </span>
            <div className="p-2 bg-rose-50 text-rose-600 rounded-lg shrink-0">
              <TrendingDown className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {currency} {damageSummary.totalDailyDamage.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1.5">
            <Package className="w-3 h-3 text-slate-400" />
            <span>
              মোট {damageSummary.totalDailyPieces.toLocaleString()} পিস ({allDamageItems.length} টি আইটেম)
            </span>
          </p>
        </div>

        {/* Card 2: সমন্বয় (নিট) */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs hover:border-slate-300 transition-colors">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-bold text-slate-700">সমন্বয় (নিট)</span>
            <div className="p-2 bg-slate-100 text-slate-600 rounded-lg shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
          </div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums ${
              damageSummary.netAdjustment > 0
                ? 'text-emerald-700'
                : damageSummary.netAdjustment < 0
                ? 'text-rose-700'
                : 'text-slate-900'
            }`}
          >
            {formatSignedMoney(damageSummary.netAdjustment)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {damageSummary.activeAdjustmentCount > 0
              ? `${damageSummary.activeAdjustmentCount}টি সক্রিয় সমন্বয়ের নিট ফল`
              : 'এখনো কোনো সমন্বয় করা হয়নি'}
          </p>
        </div>

        {/* Card 3 (Highlighted): বর্তমান ড্যামেজ ব্যালেন্স + সমন্বয় করুন */}
        <div className="bg-gradient-to-br from-rose-600 to-rose-700 p-5 rounded-xl border border-rose-700 shadow-sm text-white flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-xs font-bold text-rose-100">
                বর্তমান ড্যামেজ ব্যালেন্স
              </span>
              <span className="text-[10px] font-semibold bg-white/15 px-2 py-0.5 rounded text-white">
                মোট + সমন্বয়
              </span>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums tracking-tight">
              {currency} {damageSummary.currentBalance.toLocaleString()}
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-white/20 flex items-center justify-between gap-2">
            <span className="text-[11px] text-rose-100">
              {damageSummary.currentBalance < 0 ? 'অতিরিক্ত সমন্বয়কৃত (ঋণাত্মক)' : 'বর্তমান অবশিষ্ট ড্যামেজ'}
            </span>
            <button
              type="button"
              onClick={() => setIsAdjustModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 transition shadow-xs cursor-pointer shrink-0"
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>সমন্বয় করুন</span>
            </button>
          </div>
        </div>

        {/* Card 4: Selected Month Small Figures */}
        <div className="bg-white p-5 rounded-xl border border-indigo-100 shadow-xs hover:border-indigo-300 transition-colors flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-bold text-indigo-700">
              মাসিক বিবরণ ({damageSummary.targetMonth})
            </span>
            <div className="p-2 bg-indigo-50 text-indigo-700 rounded-lg shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 font-medium">এই মাসের ড্যামেজ:</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {currency} {damageSummary.selectedMonthDamage.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 font-medium">এই মাসের সমন্বয়:</span>
              <span
                className={`font-mono tabular-nums font-bold ${
                  damageSummary.selectedMonthAdjustment > 0
                    ? 'text-emerald-700'
                    : damageSummary.selectedMonthAdjustment < 0
                    ? 'text-rose-700'
                    : 'text-slate-700'
                }`}
              >
                {formatSignedMoney(damageSummary.selectedMonthAdjustment)}
              </span>
            </div>
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
            উপরের মাস ফিল্টার অনুযায়ী নির্ধারিত
          </p>
        </div>
      </div>

      {/* Filter and Search Bar (Date-wise Daily Damage List) */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="পণ্যের নাম, শীট নং, রুট বা এসআর দিয়ে খুঁজুন..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-hidden focus:border-rose-500 focus:ring-1 focus:ring-rose-500 transition-colors"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Month Filter */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="bg-transparent border-none text-xs font-semibold focus:outline-hidden cursor-pointer"
              >
                <option value="all">সকল মাস</option>
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {m === currentMonthStr ? `${m} (চলতি মাস)` : m}
                  </option>
                ))}
              </select>
            </div>

            {/* Route Filter */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700">
              <MapPin className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={selectedRoute}
                onChange={(e) => setSelectedRoute(e.target.value)}
                className="bg-transparent border-none text-xs font-semibold focus:outline-hidden cursor-pointer max-w-[150px] truncate"
              >
                <option value="all">সকল রুট</option>
                {availableRoutes.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            {/* Clear Filter Button if active */}
            {(selectedMonth !== 'all' || selectedRoute !== 'all' || searchQuery.trim() !== '') && (
              <button
                onClick={() => {
                  setSelectedMonth('all');
                  setSelectedRoute('all');
                  setSearchQuery('');
                }}
                className="text-xs text-rose-600 hover:text-rose-800 font-semibold px-2 py-1 underline cursor-pointer"
              >
                ফিল্টার মুছুন
              </button>
            )}
          </div>
        </div>

        {/* Filter Summary Banner */}
        <div className="flex items-center justify-between bg-rose-50/60 border border-rose-100 rounded-lg px-3.5 py-2 text-xs text-rose-900">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-rose-600" />
            <span>
              ফিল্টারকৃত রেকর্ড:{' '}
              <strong className="font-bold">{filteredItems.length} টি পণ্য</strong>
            </span>
          </div>
          <div className="flex items-center gap-4 font-mono tabular-nums">
            <span>
              পিস:{' '}
              <strong className="font-bold text-slate-900">
                {filteredTotalPieces.toLocaleString()}
              </strong>
            </span>
            <span>
              মোট টাকা:{' '}
              <strong className="font-bold text-rose-700">
                {currency} {filteredTotalValue.toLocaleString()}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Date-wise Damage Items Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-3 text-center w-12">#</th>
                <th className="py-3 px-3">তারিখ ও শীট নং</th>
                <th className="py-3 px-3">রুট ও এসআর</th>
                <th className="py-3 px-3">ক্ষতিগ্রস্ত পণ্যের নাম</th>
                <th className="py-3 px-3 text-center">পরিমাণ ও ইউনিট</th>
                <th className="py-3 px-3 text-right">দর / রেট</th>
                <th className="py-3 px-3 text-right">ড্যামেজ মূল্য</th>
                <th className="py-3 px-3 text-center">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-sans">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <AlertOctagon className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <p className="font-medium text-slate-600 text-sm">
                      কোনো ড্যামেজ রেকর্ড পাওয়া যায়নি
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      ডেইলি বিক্রয় খাতায় ড্যামেজ পণ্য যোগ করলে তা এখানে স্বয়ংক্রিয়ভাবে প্রদর্শিত হবে
                    </p>
                  </td>
                </tr>
              ) : (
                filteredItems.map((record, index) => {
                  const it = record.item;
                  const rawQty = it.rawDamageQty !== undefined ? it.rawDamageQty : it.damageQty;
                  const unit = it.damageUnit === 'C' ? 'কার্টন' : 'পিস';
                  const pieces = it.damageQty || it.issuedQty || 0;
                  const rate = it.sellingPrice || 0;
                  const amount = it.damageValue || pieces * rate;

                  return (
                    <tr
                      key={`${record.sheetId}-${it.id || index}`}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3 px-3 text-center font-mono text-slate-400">
                        {index + 1}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-medium text-slate-900 font-mono">
                          {formatDate(record.date)}
                        </div>
                        <div className="text-[10px] font-mono text-indigo-600 flex items-center gap-1 mt-0.5">
                          <span>শীট: {record.sheetNo}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1 font-medium text-slate-800">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[130px]">{record.route}</span>
                        </div>
                        <div className="flex items-center gap-1 text-[10px] text-slate-500 mt-0.5">
                          <User className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[130px]">{record.srName}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">{it.productName}</div>
                        {it.packSize && (
                          <span className="text-[10px] text-slate-400">
                            প্যাক সাইজ: {it.packSize}
                          </span>
                        )}
                        {record.notes && (
                          <div className="text-[10px] text-slate-500 italic mt-0.5">
                            নোট: {record.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="font-semibold text-rose-700 font-mono">
                          {rawQty} {unit}
                        </div>
                        {it.damageUnit === 'C' && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            (= {pieces} পিস)
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap font-mono tabular-nums text-slate-600">
                        {currency} {rate.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="font-bold text-rose-600 font-mono tabular-nums text-sm">
                          {currency} {amount.toLocaleString()}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {onOpenDailySheet ? (
                          <button
                            type="button"
                            onClick={() => onOpenDailySheet(record.sheetId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded-md border border-indigo-200 transition-colors cursor-pointer"
                            title="ডেইলি খাতা দেখুন"
                          >
                            <span>শীট দেখুন</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredItems.length > 0 && (
              <tfoot className="bg-slate-50/80 font-bold border-t border-slate-200 text-xs">
                <tr>
                  <td colSpan={4} className="py-3 px-4 text-right text-slate-700">
                    ফিল্টারকৃত মোট ড্যামেজ ({filteredItems.length} টি পণ্য):
                  </td>
                  <td className="py-3 px-3 text-center font-mono tabular-nums text-rose-700">
                    {filteredTotalPieces.toLocaleString()} পিস
                  </td>
                  <td></td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-700 text-sm">
                    {currency} {filteredTotalValue.toLocaleString()}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* সমন্বয়ের ইতিহাস (Adjustment History) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Header & Period Filter */}
        <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-slate-100 text-slate-700">
                <History className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">সমন্বয়ের ইতিহাস</h2>
                <p className="text-xs text-slate-500">
                  কোম্পানিতে পাঠানো ড্যামেজ ও অন্যান্য ব্যালেন্স সমন্বয়ের পূর্ণাঙ্গ রেকর্ড
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsAdjustModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 transition cursor-pointer self-start sm:self-auto"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>নতুন সমন্বয়</span>
            </button>
          </div>

          {/* Period Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            {PERIOD_FILTERS.map((pf) => (
              <button
                key={pf.id}
                type="button"
                onClick={() => setAdjPeriodFilter(pf.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  adjPeriodFilter === pf.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {pf.label}
              </button>
            ))}

            {adjPeriodFilter === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 ml-0 sm:ml-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
                <input
                  type="date"
                  value={adjCustomStart}
                  onChange={(e) => setAdjCustomStart(e.target.value)}
                  className="text-xs font-mono text-slate-800 bg-transparent focus:outline-hidden"
                />
                <span className="text-xs text-slate-400">থেকে</span>
                <input
                  type="date"
                  value={adjCustomEnd}
                  onChange={(e) => setAdjCustomEnd(e.target.value)}
                  className="text-xs font-mono text-slate-800 bg-transparent focus:outline-hidden"
                />
              </div>
            )}
          </div>

          {/* Filter Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-50 border border-slate-200/80 rounded-lg p-3 text-xs">
            <div>
              <span className="text-slate-500 block text-[11px]">মোট কমানো</span>
              <span className="font-mono tabular-nums font-bold text-rose-700 text-sm">
                −{currency} {adjHistoryResult.summary.totalDecreased.toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">মোট বাড়ানো</span>
              <span className="font-mono tabular-nums font-bold text-emerald-700 text-sm">
                +{currency} {adjHistoryResult.summary.totalIncreased.toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">নিট সমন্বয়</span>
              <span
                className={`font-mono tabular-nums font-bold text-sm ${
                  adjHistoryResult.summary.netAdjustment > 0
                    ? 'text-emerald-700'
                    : adjHistoryResult.summary.netAdjustment < 0
                    ? 'text-rose-700'
                    : 'text-slate-800'
                }`}
              >
                {formatSignedMoney(adjHistoryResult.summary.netAdjustment)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">সংখ্যা</span>
              <span className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                {adjHistoryResult.summary.activeCount} টি সক্রিয়
                {adjHistoryResult.summary.voidedCount > 0 && (
                  <span className="text-[11px] font-normal text-slate-500 ml-1">
                    ({adjHistoryResult.summary.voidedCount} বাতিল)
                  </span>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* History Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
              <tr>
                <th className="py-3 px-3 whitespace-nowrap">তারিখ</th>
                <th className="py-3 px-3 whitespace-nowrap">ধরন</th>
                <th className="py-3 px-3 whitespace-nowrap">রেফারেন্স</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">আগের ব্যালেন্স</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">সমন্বয়</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">পরের ব্যালেন্স</th>
                <th className="py-3 px-3">নোট</th>
                <th className="py-3 px-3 whitespace-nowrap">কে করেছে</th>
                <th className="py-3 px-3 text-center whitespace-nowrap">অবস্থা</th>
                <th className="py-3 px-3 text-center whitespace-nowrap">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {adjHistoryResult.filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    <FileText className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                    <p className="text-sm font-medium text-slate-600">
                      এই সময়কালে কোনো সমন্বয় এন্ট্রি নেই
                    </p>
                  </td>
                </tr>
              ) : (
                adjHistoryResult.filtered.map((adj) => {
                  const isVoided = adj.status === 'voided';
                  const isPositive = adj.amount > 0;

                  return (
                    <tr
                      key={adj.id}
                      className={
                        isVoided
                          ? 'bg-slate-50/70 text-slate-400'
                          : 'hover:bg-slate-50/60 transition-colors'
                      }
                    >
                      <td
                        className={`py-3 px-3 whitespace-nowrap font-mono ${
                          isVoided ? 'line-through text-slate-400' : 'text-slate-900 font-medium'
                        }`}
                      >
                        {formatDate(adj.date)}
                      </td>
                      <td
                        className={`py-3 px-3 whitespace-nowrap font-semibold ${
                          isVoided ? 'line-through text-slate-400' : 'text-slate-800'
                        }`}
                      >
                        {adj.typeLabel}
                      </td>
                      <td
                        className={`py-3 px-3 whitespace-nowrap font-mono ${
                          isVoided ? 'line-through text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        {adj.reference || '—'}
                      </td>
                      <td
                        className={`py-3 px-3 text-right whitespace-nowrap font-mono tabular-nums ${
                          isVoided ? 'line-through text-slate-400' : 'text-slate-700'
                        }`}
                      >
                        {currency} {adj.balanceBefore.toLocaleString()}
                      </td>
                      <td
                        className={`py-3 px-3 text-right whitespace-nowrap font-mono tabular-nums font-bold ${
                          isVoided
                            ? 'line-through text-slate-400'
                            : isPositive
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {formatSignedMoney(adj.amount)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right whitespace-nowrap font-mono tabular-nums font-bold ${
                          isVoided ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {currency} {adj.balanceAfter.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 max-w-[200px]">
                        <span className={isVoided ? 'line-through text-slate-400' : 'text-slate-700'}>
                          {adj.note || '—'}
                        </span>
                        {isVoided && adj.voidReason && (
                          <div className="text-[10px] text-rose-500 mt-0.5 no-underline">
                            বাতিলের কারণ: {adj.voidReason}
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-3 px-3 whitespace-nowrap ${
                          isVoided ? 'line-through text-slate-400' : 'text-slate-700'
                        }`}
                      >
                        {adj.createdBy || '—'}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {isVoided ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                            বাতিল
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            সক্রিয়
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {!isVoided ? (
                          <button
                            type="button"
                            onClick={() => handleOpenVoidModal(adj)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-[11px] font-semibold transition-colors cursor-pointer"
                          >
                            <Ban className="w-3 h-3" />
                            <span>বাতিল করুন</span>
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400">
                            {adj.voidedBy ? `${adj.voidedBy}` : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Damage Adjustment Modal */}
      <DamageAdjustmentModal
        isOpen={isAdjustModalOpen}
        onClose={() => setIsAdjustModalOpen(false)}
        onSuccess={(msg) => showToast(msg)}
      />

      {/* Void Confirmation Modal */}
      {voidTarget &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-auto">
              <div className="flex items-center justify-between border-b border-slate-100 bg-rose-50 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-600 text-white">
                    <Ban className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">সমন্বয় বাতিল করুন</h3>
                    <p className="text-[11px] text-slate-600">
                      বাতিল করলে এন্ট্রিটি ইতিহাসে থাকবে, কিন্তু ব্যালেন্সে আর গণনা হবে না
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setVoidTarget(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmVoid} className="p-5 space-y-4">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">তারিখ ও ধরন:</span>
                    <span className="font-bold text-slate-800">
                      {formatDate(voidTarget.date)} • {voidTarget.typeLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">সমন্বয়ের পরিমাণ:</span>
                    <span
                      className={`font-mono tabular-nums font-bold ${
                        voidTarget.amount > 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatSignedMoney(voidTarget.amount)}
                    </span>
                  </div>
                  {voidTarget.reference && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">রেফারেন্স:</span>
                      <span className="font-mono text-slate-700">{voidTarget.reference}</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    বাতিল করার কারণ <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={voidReason}
                    onChange={(e) => {
                      setVoidReason(e.target.value);
                      setVoidError('');
                    }}
                    placeholder="যেমন: ভুল অঙ্ক লেখা হয়েছিল..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-rose-500 focus:outline-hidden"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                    <span className="flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5 text-slate-500" />
                      নিরাপত্তা পিন (PIN) <span className="text-rose-500">*</span>
                    </span>
                    <span className="text-[10px] text-slate-400">৪–৬ ডিজিট</span>
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={voidPin}
                    onChange={(e) => {
                      setVoidPin(toEnglishDigits(e.target.value));
                      setVoidError('');
                    }}
                    placeholder="••••"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono tracking-widest text-slate-900 focus:border-rose-500 focus:outline-hidden"
                  />
                </div>

                {voidError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs font-bold text-rose-800 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                    <span>{voidError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setVoidTarget(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    বন্ধ করুন
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-bold text-white shadow-xs cursor-pointer"
                  >
                    বাতিল নিশ্চিত করুন
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Damage Print Preview Modal */}
      <DamagePrintPreviewModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        settings={db.settings}
        currency={currency}
        damageItems={filteredItems}
        selectedMonth={selectedMonth}
        selectedRoute={selectedRoute}
        totalDamageValue={filteredTotalValue}
        totalDamageQty={filteredTotalPieces}
        todayDateStr={todayDateStr}
        damageSummary={damageSummary}
        adjustmentHistory={adjHistoryResult.filtered}
        adjustmentFilterLabel={adjHistoryResult.filterLabel}
        adjustmentSummary={adjHistoryResult.summary}
      />
    </div>
  );
};

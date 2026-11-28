import React, { useMemo } from 'react';
import { UniversalPrintPreviewModal } from '../modals/UniversalPrintPreviewModal';
import { BusinessSettings, DailyAccountItem } from '../../types';
import { formatDate, toBengaliDigits } from '../../utils/dateUtils';
import {
  DamageAccountSummary,
  DamageAdjustmentWithBalances,
  DamageFilterSummary,
} from '../../utils/damageUtils';

interface FlattenedDamageItem {
  sheetId: string;
  sheetNo: string;
  date: string;
  route: string;
  srName: string;
  notes?: string;
  item: DailyAccountItem;
}

interface DamagePrintPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: BusinessSettings;
  currency: string;
  damageItems: FlattenedDamageItem[];
  selectedMonth: string;
  selectedRoute: string;
  totalDamageValue: number;
  totalDamageQty: number;
  todayDateStr: string;
  damageSummary: DamageAccountSummary;
  adjustmentHistory: DamageAdjustmentWithBalances[];
  adjustmentFilterLabel: string;
  adjustmentSummary: DamageFilterSummary;
}

interface PageChunk {
  showSummaryCards: boolean;
  adjustmentsSlice: DamageAdjustmentWithBalances[];
  showAdjSectionHeader: boolean;
  showAdjSummaryStrip: boolean;
  damageSlice: FlattenedDamageItem[];
  showDamageSectionHeader: boolean;
  showDamageFooter: boolean;
  damageStartIdx: number;
}

export const DamagePrintPreviewModal: React.FC<DamagePrintPreviewModalProps> = ({
  isOpen,
  onClose,
  settings,
  currency,
  damageItems,
  selectedMonth,
  selectedRoute,
  totalDamageValue,
  totalDamageQty,
  todayDateStr,
  damageSummary,
  adjustmentHistory,
  adjustmentFilterLabel,
  adjustmentSummary,
}) => {
  const businessName = settings.businessName || 'মেসার্স এম এম ট্রেডার্স';

  const filterSummary = [
    selectedMonth !== 'all' ? `মাস: ${selectedMonth}` : 'সকল মাস',
    selectedRoute !== 'all' ? `রুট: ${selectedRoute}` : 'সকল রুট',
  ].join(' • ');

  const formatSignedMoney = (val: number) => {
    if (val === 0) return `${currency} 0`;
    const sign = val > 0 ? '+' : '−';
    return `${sign}${currency} ${Math.abs(val).toLocaleString()}`;
  };

  // Build explicit A4-safe pages so tables never clip or leave blank pages
  const pages = useMemo<PageChunk[]>(() => {
    const result: PageChunk[] = [];
    // Approximate line units per 271mm A4 page (~34 rows max on continued page; ~22 rows on page 1 due to header + cards)
    const FIRST_PAGE_UNITS = 20;
    const CONT_PAGE_UNITS = 30;

    let adjIdx = 0;
    let dmgIdx = 0;
    let isFirst = true;

    while (
      isFirst ||
      adjIdx < adjustmentHistory.length ||
      dmgIdx < damageItems.length
    ) {
      let remaining = isFirst ? FIRST_PAGE_UNITS : CONT_PAGE_UNITS;
      const chunk: PageChunk = {
        showSummaryCards: isFirst,
        adjustmentsSlice: [],
        showAdjSectionHeader: false,
        showAdjSummaryStrip: false,
        damageSlice: [],
        showDamageSectionHeader: false,
        showDamageFooter: false,
        damageStartIdx: dmgIdx,
      };

      // Reserve adjustment section on current page if there are adjustments remaining
      if (adjIdx < adjustmentHistory.length) {
        chunk.showAdjSectionHeader = true;
        chunk.showAdjSummaryStrip = adjIdx === 0;
        remaining -= adjIdx === 0 ? 4 : 2;
        const canFit = Math.max(1, remaining);
        const take = adjustmentHistory.slice(adjIdx, adjIdx + canFit);
        chunk.adjustmentsSlice = take;
        adjIdx += take.length;
        remaining -= take.length;
      }

      // Reserve daily damage rows if room remains (need at least 3 units for section header + 1 row)
      if (adjIdx >= adjustmentHistory.length && dmgIdx < damageItems.length && remaining >= 4) {
        chunk.showDamageSectionHeader = true;
        remaining -= 3;
        const canFit = Math.max(1, remaining);
        const take = damageItems.slice(dmgIdx, dmgIdx + canFit);
        chunk.damageSlice = take;
        dmgIdx += take.length;
        remaining -= take.length;
        if (dmgIdx >= damageItems.length) {
          chunk.showDamageFooter = true;
        }
      } else if (
        isFirst &&
        adjustmentHistory.length === 0 &&
        damageItems.length === 0
      ) {
        chunk.showDamageSectionHeader = true;
        chunk.showDamageFooter = true;
      }

      result.push(chunk);
      isFirst = false;

      if (adjIdx >= adjustmentHistory.length && dmgIdx >= damageItems.length) {
        break;
      }
    }

    // Ensure footer appears if damageItems was empty while adjustments filled pages
    if (damageItems.length === 0 && result.length > 0 && !result[result.length - 1].showDamageSectionHeader) {
      // Nothing extra needed if no damage items exist
    }

    return result;
  }, [adjustmentHistory, damageItems]);

  const totalPages = pages.length;

  return (
    <UniversalPrintPreviewModal
      isOpen={isOpen}
      onClose={onClose}
      title="ড্যামেজ হিসাব প্রিন্ট প্রিভিউ (A4)"
      subtitle={`${filterSummary} • সমন্বয়: ${adjustmentHistory.length}টি (${adjustmentFilterLabel}) • ড্যামেজ আইটেম: ${damageItems.length}টি`}
      fileNamePrefix={`Damage_Account_${selectedMonth !== 'all' ? selectedMonth : todayDateStr}`}
    >
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 12mm 10mm 14mm 10mm;
          }
          .printable-a4-page.damage-a4-page {
            width: 100% !important;
            max-width: 100% !important;
            min-height: 270mm !important;
            height: auto !important;
            padding: 0 !important;
            margin: 0 !important;
            box-shadow: none !important;
            border: none !important;
            border-radius: 0 !important;
            background: #ffffff !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .printable-a4-page.damage-a4-page:last-child {
            page-break-after: auto !important;
            break-after: auto !important;
          }
        }
      `}</style>

      {pages.map((page, pageIndex) => {
        const isFirstPage = pageIndex === 0;
        const isLastPage = pageIndex === totalPages - 1;

        return (
          <div
            key={pageIndex}
            className="printable-a4-page damage-a4-page bg-white text-slate-900 shadow-xl rounded-sm print:rounded-none print:shadow-none flex flex-col justify-between mb-6 print:mb-0"
            style={{
              width: '210mm',
              maxWidth: '100%',
              minHeight: '297mm',
              padding: '12mm 10mm 14mm 10mm',
              margin: '0 auto 24px auto',
              boxSizing: 'border-box',
              pageBreakAfter: isLastPage ? 'auto' : 'always',
              breakAfter: isLastPage ? 'auto' : 'page',
              fontFamily: "'Hind Siliguri', 'Noto Sans Bengali', system-ui, sans-serif",
            }}
          >
            <div className="space-y-3">
              {/* Header */}
              {isFirstPage ? (
                <div>
                  <div className="flex items-start justify-between gap-3 pb-2 border-b-2 border-slate-900">
                    <div>
                      <h1 className="text-lg font-black text-slate-950 leading-none">
                        {businessName}
                      </h1>
                      <p className="text-[11px] font-bold text-slate-700 mt-1">
                        ড্যামেজ হিসাব ও সমন্বয় খতিয়ান ({filterSummary})
                      </p>
                      <p className="text-[9.5px] text-slate-600 mt-0.5">
                        {settings.address || ''} {settings.phone ? `• মোবাইল: ${settings.phone}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block px-2.5 py-1 bg-slate-900 text-white text-[11px] font-bold rounded">
                        ড্যামেজ হিসাব বিবরণী
                      </span>
                      <p className="text-[9.5px] text-slate-500 font-mono mt-1">
                        তারিখ: {formatDate(todayDateStr)} • পাতা {toBengaliDigits(pageIndex + 1)}/{toBengaliDigits(totalPages)}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between border-b border-slate-300 pb-1.5 text-[10px] font-semibold text-slate-600">
                  <span className="font-bold text-slate-900">
                    {businessName} — ড্যামেজ হিসাব (চলমান)
                  </span>
                  <span>
                    তারিখ: {formatDate(todayDateStr)} • পাতা {toBengaliDigits(pageIndex + 1)}/{toBengaliDigits(totalPages)}
                  </span>
                </div>
              )}

              {/* Balance Summary Cards on Page 1 */}
              {page.showSummaryCards && (
                <div className="grid grid-cols-4 gap-2 text-[10px]">
                  <div className="border border-slate-300 rounded p-2 bg-slate-50">
                    <span className="text-slate-500 block leading-tight">
                      মোট ড্যামেজ (দৈনিক, সব সময়)
                    </span>
                    <span className="text-sm font-black font-mono tabular-nums text-slate-900 block mt-0.5">
                      {currency} {damageSummary.totalDailyDamage.toLocaleString()}
                    </span>
                    <span className="text-[9px] text-slate-500">
                      {damageSummary.totalDailyPieces.toLocaleString()} পিস
                    </span>
                  </div>

                  <div className="border border-slate-300 rounded p-2 bg-slate-50">
                    <span className="text-slate-500 block leading-tight">সমন্বয় (নিট)</span>
                    <span
                      className={`text-sm font-black font-mono tabular-nums block mt-0.5 ${
                        damageSummary.netAdjustment > 0
                          ? 'text-emerald-700'
                          : damageSummary.netAdjustment < 0
                          ? 'text-rose-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {formatSignedMoney(damageSummary.netAdjustment)}
                    </span>
                    <span className="text-[9px] text-slate-500">
                      {damageSummary.activeAdjustmentCount}টি সক্রিয় সমন্বয়
                    </span>
                  </div>

                  <div className="border-2 border-rose-700 rounded p-2 bg-rose-50">
                    <span className="text-rose-800 font-bold block leading-tight">
                      বর্তমান ড্যামেজ ব্যালেন্স
                    </span>
                    <span className="text-sm font-black font-mono tabular-nums text-rose-950 block mt-0.5">
                      {currency} {damageSummary.currentBalance.toLocaleString()}
                    </span>
                    <span className="text-[9px] text-rose-700">মোট ড্যামেজ + নিট সমন্বয়</span>
                  </div>

                  <div className="border border-slate-300 rounded p-2 bg-slate-50">
                    <span className="text-slate-500 block leading-tight">
                      মাসিক ({damageSummary.targetMonth})
                    </span>
                    <div className="flex justify-between mt-0.5">
                      <span className="text-slate-600">ড্যামেজ:</span>
                      <span className="font-mono font-bold text-slate-900">
                        {currency} {damageSummary.selectedMonthDamage.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">সমন্বয়:</span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatSignedMoney(damageSummary.selectedMonthAdjustment)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Adjustment History Section */}
              {page.showAdjSectionHeader && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-bold text-slate-900">
                      সমন্বয়ের ইতিহাস (ফিল্টার: {adjustmentFilterLabel})
                    </h2>
                    {page.showAdjSummaryStrip && (
                      <div className="flex items-center gap-3 text-[9.5px] font-mono tabular-nums text-slate-700">
                        <span>
                          কমানো:{' '}
                          <strong className="text-rose-700">
                            −{currency} {adjustmentSummary.totalDecreased.toLocaleString()}
                          </strong>
                        </span>
                        <span>
                          বাড়ানো:{' '}
                          <strong className="text-emerald-700">
                            +{currency} {adjustmentSummary.totalIncreased.toLocaleString()}
                          </strong>
                        </span>
                        <span>
                          নিট:{' '}
                          <strong>{formatSignedMoney(adjustmentSummary.netAdjustment)}</strong>
                        </span>
                        <span>সংখ্যা: {adjustmentSummary.activeCount}টি</span>
                      </div>
                    )}
                  </div>

                  <table className="w-full border-collapse border border-slate-300 text-[9.5px]">
                    <thead>
                      <tr className="bg-slate-800 text-white font-semibold">
                        <th className="py-1 px-1.5 text-left border border-slate-700">তারিখ</th>
                        <th className="py-1 px-1.5 text-left border border-slate-700">ধরন</th>
                        <th className="py-1 px-1.5 text-left border border-slate-700">রেফারেন্স</th>
                        <th className="py-1 px-1.5 text-right border border-slate-700">আগের ব্যালেন্স</th>
                        <th className="py-1 px-1.5 text-right border border-slate-700">সমন্বয়</th>
                        <th className="py-1 px-1.5 text-right border border-slate-700">পরের ব্যালেন্স</th>
                        <th className="py-1 px-1.5 text-left border border-slate-700">নোট</th>
                        <th className="py-1 px-1.5 text-center border border-slate-700">অবস্থা</th>
                      </tr>
                    </thead>
                    <tbody>
                      {page.adjustmentsSlice.map((adj) => {
                        const isVoided = adj.status === 'voided';
                        return (
                          <tr
                            key={adj.id}
                            className={isVoided ? 'bg-slate-50 text-slate-400 line-through' : ''}
                          >
                            <td className="py-1 px-1.5 font-mono border border-slate-200 whitespace-nowrap">
                              {formatDate(adj.date)}
                            </td>
                            <td className="py-1 px-1.5 font-semibold border border-slate-200">
                              {adj.typeLabel}
                            </td>
                            <td className="py-1 px-1.5 font-mono border border-slate-200">
                              {adj.reference || '—'}
                            </td>
                            <td className="py-1 px-1.5 text-right font-mono tabular-nums border border-slate-200 whitespace-nowrap">
                              {currency} {adj.balanceBefore.toLocaleString()}
                            </td>
                            <td
                              className={`py-1 px-1.5 text-right font-mono tabular-nums font-bold border border-slate-200 whitespace-nowrap ${
                                isVoided
                                  ? 'text-slate-400'
                                  : adj.amount > 0
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                              }`}
                            >
                              {formatSignedMoney(adj.amount)}
                            </td>
                            <td className="py-1 px-1.5 text-right font-mono tabular-nums font-bold border border-slate-200 whitespace-nowrap">
                              {currency} {adj.balanceAfter.toLocaleString()}
                            </td>
                            <td className="py-1 px-1.5 border border-slate-200">
                              {adj.note || '—'}
                            </td>
                            <td className="py-1 px-1.5 text-center border border-slate-200 whitespace-nowrap">
                              {isVoided ? 'বাতিল' : 'সক্রিয়'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Date-wise Daily Damage Items Section */}
              {page.showDamageSectionHeader && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-bold text-slate-900">
                      তারিখ অনুযায়ী দৈনিক ড্যামেজ তালিকা ({damageItems.length} টি আইটেম)
                    </h2>
                    <span className="text-[9.5px] font-mono text-slate-600">
                      মোট: {totalDamageQty.toLocaleString()} পিস • {currency}{' '}
                      {totalDamageValue.toLocaleString()}
                    </span>
                  </div>

                  <table className="w-full border-collapse border border-slate-300 text-[9.5px]">
                    <thead>
                      <tr className="bg-slate-800 text-white font-semibold">
                        <th className="py-1 px-1.5 text-center w-7 border border-slate-700">#</th>
                        <th className="py-1 px-1.5 text-left w-20 border border-slate-700">তারিখ</th>
                        <th className="py-1 px-1.5 text-left w-24 border border-slate-700">রুট / এসআর</th>
                        <th className="py-1 px-1.5 text-left border border-slate-700">পণ্যের বিবরণ</th>
                        <th className="py-1 px-1.5 text-center w-16 border border-slate-700">পরিমাণ</th>
                        <th className="py-1 px-1.5 text-right w-16 border border-slate-700">দর</th>
                        <th className="py-1 px-1.5 text-right w-20 border border-slate-700">ড্যামেজ মূল্য</th>
                      </tr>
                    </thead>
                    <tbody>
                      {page.damageSlice.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-400 border border-slate-200">
                            কোনো দৈনিক ড্যামেজ রেকর্ড পাওয়া যায়নি
                          </td>
                        </tr>
                      ) : (
                        page.damageSlice.map((rec, idx) => {
                          const globalIdx = page.damageStartIdx + idx + 1;
                          const qty = Number(rec.item.damageQty) || Number(rec.item.issuedQty) || 0;
                          const rate = Number(rec.item.sellingPrice) || 0;
                          const totalVal = Number(rec.item.damageValue) || qty * rate;

                          return (
                            <tr key={`${rec.sheetId}-${rec.item.id || idx}`}>
                              <td className="py-1 px-1.5 text-center font-mono text-slate-500 border border-slate-200">
                                {globalIdx}
                              </td>
                              <td className="py-1 px-1.5 font-mono text-slate-800 border border-slate-200 whitespace-nowrap">
                                {formatDate(rec.date)}
                              </td>
                              <td className="py-1 px-1.5 text-slate-700 border border-slate-200">
                                <span className="block truncate max-w-[95px] font-medium">{rec.route}</span>
                                <span className="block truncate max-w-[95px] text-[8.5px] text-slate-500">
                                  {rec.srName}
                                </span>
                              </td>
                              <td className="py-1 px-1.5 font-semibold text-slate-900 border border-slate-200">
                                {rec.item.productName}
                              </td>
                              <td className="py-1 px-1.5 text-center font-mono font-bold text-rose-700 border border-slate-200">
                                {qty}
                              </td>
                              <td className="py-1 px-1.5 text-right font-mono tabular-nums text-slate-700 border border-slate-200">
                                {rate > 0 ? `${currency} ${rate.toLocaleString()}` : '-'}
                              </td>
                              <td className="py-1 px-1.5 text-right font-mono tabular-nums font-bold text-rose-800 border border-slate-200">
                                {currency} {totalVal.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {page.showDamageFooter && damageItems.length > 0 && (
                      <tfoot>
                        <tr className="bg-rose-50 font-bold text-slate-900">
                          <td colSpan={4} className="py-1.5 px-2 text-right border border-slate-300">
                            ফিল্টারকৃত মোট দৈনিক ড্যামেজ:
                          </td>
                          <td className="py-1.5 px-1.5 text-center font-mono text-rose-800 border border-slate-300">
                            {totalDamageQty.toLocaleString()}
                          </td>
                          <td className="border border-slate-300"></td>
                          <td className="py-1.5 px-1.5 text-right font-mono text-rose-900 border border-slate-300">
                            {currency} {totalDamageValue.toLocaleString()}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              )}
            </div>

            {/* Bottom Signatures & Page Number */}
            <div className="mt-4 pt-3 border-t border-slate-300">
              {isLastPage && (
                <div className="flex items-end justify-between text-[10px] text-slate-600 mb-1.5 pt-4">
                  <div className="text-center w-36">
                    <div className="border-t border-slate-400 pt-1 font-semibold text-slate-700">
                      যাচাইকারী (এসআর/ম্যানেজার)
                    </div>
                  </div>
                  <div className="text-center text-[9.5px] text-slate-500 font-mono">
                    বর্তমান ড্যামেজ ব্যালেন্স: <strong>{currency} {damageSummary.currentBalance.toLocaleString()}</strong>
                  </div>
                  <div className="text-center w-36">
                    <div className="border-t border-slate-400 pt-1 font-semibold text-slate-700">
                      স্বত্বাধিকারী স্বাক্ষর
                    </div>
                  </div>
                </div>
              )}
              <div className="text-center text-[9px] text-slate-400">
                পৃষ্ঠা {toBengaliDigits(pageIndex + 1)} / {toBengaliDigits(totalPages)}
              </div>
            </div>
          </div>
        );
      })}
    </UniversalPrintPreviewModal>
  );
};

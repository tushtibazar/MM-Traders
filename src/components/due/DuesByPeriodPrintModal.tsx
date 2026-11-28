import React, { useMemo, useState, useEffect } from 'react';
import { Ruler, FileText } from 'lucide-react';
import { UniversalPrintPreviewModal } from '../modals/UniversalPrintPreviewModal';
import { BusinessSettings } from '../../types';
import { formatDate, toBengaliDigits } from '../../utils/dateUtils';
import { DuesByPeriodResult } from '../../utils/duePeriodUtils';
import {
  buildDuePrintPageCss,
  DUE_PRINT_DIALOG_TIP,
  resolvePrintMargins,
} from '../../utils/duePrintUtils';
import { MarginTestPrintPage } from './MarginTestPrintPage';

interface DuesByPeriodPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: BusinessSettings;
  currency: string;
  summary: DuesByPeriodResult;
  routeFilterLabel: string;
  srFilterLabel: string;
  todayDateStr: string;
  includeCustomRowInPrint?: boolean;
}

const cleanText = (val?: string | null): string => {
  if (!val) return '-';
  const s = String(val).trim();
  return s || '-';
};

export const DuesByPeriodPrintModal: React.FC<DuesByPeriodPrintModalProps> = ({
  isOpen,
  onClose,
  settings,
  currency,
  summary,
  routeFilterLabel,
  srFilterLabel,
  todayDateStr,
  includeCustomRowInPrint = false,
}) => {
  const [isMarginTestMode, setIsMarginTestMode] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setIsMarginTestMode(false);
    }
  }, [isOpen]);

  const margins = useMemo(
    () => resolvePrintMargins(settings.printMargins),
    [settings.printMargins]
  );
  const printPageCss = useMemo(
    () => buildDuePrintPageCss(margins, 'due-shared-a4-page'),
    [margins]
  );

  const businessName = settings.businessName || 'MM TRADERS';
  const subtitle = settings.subtitle || 'ডিস্ট্রিবিউটর ও পাইকারি বিক্রেতা';
  const { periods, monthlyRows, monthlyTotals, reconciliation } = summary;

  const printablePeriods = includeCustomRowInPrint
    ? periods
    : periods.filter((p) => p.id !== 'custom');

  const allTimeRow = periods.find((p) => p.id === 'all_time');
  const nowTimeStr = new Date().toLocaleTimeString('bn-BD', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const formatSignedMoney = (val: number): string => {
    const abs = Math.abs(val);
    const sign = val >= 0 ? '+' : '-';
    return `${sign}${currency}${abs.toLocaleString()}`;
  };

  return (
    <UniversalPrintPreviewModal
      isOpen={isOpen}
      onClose={onClose}
      title="সময় অনুযায়ী বাকি — প্রিন্ট প্রিভিউ (A4)"
      subtitle={`সকল সময়ের বকেয়া: ${currency} ${(allTimeRow?.remainingAmount || 0).toLocaleString()} • ১ পাতা`}
      fileNamePrefix={`Dues_By_Period_${todayDateStr}`}
      toolbarNotice={
        <span>
          {DUE_PRINT_DIALOG_TIP} (বর্তমান মার্জিন: উপরে {toBengaliDigits(margins.top)} / ডানে {toBengaliDigits(margins.right)} / নিচে {toBengaliDigits(margins.bottom)} / বামে {toBengaliDigits(margins.left)} মিমি)
        </span>
      }
      headerActions={
        <button
          type="button"
          onClick={() => setIsMarginTestMode((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
            isMarginTestMode
              ? 'bg-amber-500 text-slate-950 border-amber-400 hover:bg-amber-400'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-600'
          }`}
          title="কাগজের চারপাশের ফাঁকা মার্জিন পরীক্ষা করতে ১ পাতার টেস্ট প্রিন্ট দেখুন"
        >
          {isMarginTestMode ? (
            <>
              <FileText className="h-4 w-4" />
              <span>রিপোর্টে ফিরুন</span>
            </>
          ) : (
            <>
              <Ruler className="h-4 w-4 text-amber-400" />
              <span>মার্জিন পরীক্ষা</span>
            </>
          )}
        </button>
      }
    >
      <style>{printPageCss}</style>

      {isMarginTestMode ? (
        <MarginTestPrintPage margins={margins} businessName={businessName} />
      ) : (
      <div
        className="printable-a4-page due-shared-a4-page bg-white text-slate-900 shadow-xl rounded-sm print:rounded-none print:shadow-none print:m-0 flex flex-col justify-between"
        style={{
          width: '210mm',
          maxWidth: '100%',
          height: '296mm',
          minHeight: '296mm',
          maxHeight: '296mm',
          padding: `${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm`,
          margin: '0 auto',
          boxSizing: 'border-box',
          overflow: 'hidden',
          pageBreakAfter: 'auto',
          breakAfter: 'auto',
          fontFamily: "'Hind Siliguri', 'Noto Sans Bengali', system-ui, sans-serif",
        }}
      >
        <div>
          {/* Compact Letterhead */}
          <div className="flex items-start justify-between gap-3 pb-2">
            <div className="flex-1">
              <h1 className="text-lg font-black tracking-tight text-slate-950 font-bengali leading-none">
                {businessName}
              </h1>
              <p className="text-[10.5px] font-bold text-slate-700 mt-0.5 leading-tight">
                {subtitle}
              </p>
              <p className="text-[9.5px] text-slate-600 mt-0.5 leading-tight">
                ঠিকানা: {cleanText(settings.address)}
                {settings.phone ? ` • মোবাইল: ${cleanText(settings.phone)}` : ''}
              </p>
            </div>

            <div className="text-right shrink-0">
              <span className="inline-block px-3 py-1 bg-slate-900 text-white text-[11px] font-bold rounded">
                সময় অনুযায়ী বাকি
              </span>
              <p className="text-[9px] text-slate-500 font-mono mt-1">
                তারিখ: {formatDate(todayDateStr)} • সময়: {nowTimeStr}
              </p>
            </div>
          </div>

          <div className="border-b-2 border-slate-900 mb-2.5" />

          {/* Applied Filters Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5 mb-3 text-[10px]">
            <div className="flex items-center gap-3">
              <span>
                <span className="text-slate-500">ফিল্টারকৃত রুট:</span>{' '}
                <strong className="text-slate-900">{routeFilterLabel}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                <span className="text-slate-500">এসআর:</span>{' '}
                <strong className="text-slate-900">{srFilterLabel}</strong>
              </span>
            </div>
            <div>
              <span className="text-slate-500">সক্রিয় কাস্টমার:</span>{' '}
              <strong className="text-slate-900 font-mono">
                {toBengaliDigits(summary.filteredCustomerCount)} জন
              </strong>
            </div>
          </div>

          {/* Section 1: Period Summary Table */}
          <div className="mb-3">
            <h2 className="text-[11px] font-bold text-slate-900 mb-1 font-bengali">
              ১. সময়কাল অনুযায়ী বকেয়া ও আদায়ের সারসংক্ষেপ
            </h2>
            <div className="border border-slate-300 rounded-sm overflow-hidden">
              <table
                className="w-full text-left border-collapse"
                style={{ tableLayout: 'fixed', width: '100%', fontSize: '9.5px' }}
              >
                <thead className="bg-slate-100 border-b border-slate-300 text-slate-800 font-bold">
                  <tr>
                    <th className="py-1.5 px-2 w-[23%]">সময়কাল</th>
                    <th className="py-1.5 px-1.5 text-right w-[10%]">বাকি সংখ্যা</th>
                    <th className="py-1.5 px-2 text-right w-[14%]">নতুন বাকি ({currency})</th>
                    <th className="py-1.5 px-2 text-right w-[14%]">আদায় হয়েছে ({currency})</th>
                    <th className="py-1.5 px-2 text-right w-[14%]">এখনো বাকি ({currency})</th>
                    <th className="py-1.5 px-1.5 text-right w-[10%]">আদায়ের হার</th>
                    <th className="py-1.5 px-2 text-right w-[15%]">মোট জমা ({currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {printablePeriods.map((row) => {
                    const isAllTime = row.id === 'all_time';
                    return (
                      <tr
                        key={row.id}
                        className={isAllTime ? 'bg-slate-50 font-bold border-t border-slate-300' : 'bg-white'}
                      >
                        <td className="py-1.5 px-2 align-middle">
                          <div className="font-bold text-slate-900 leading-tight">{row.label}</div>
                          <div className="text-[8px] text-slate-500 font-mono leading-tight mt-0.5">
                            {row.rangeLabel}
                          </div>
                        </td>
                        <td className="py-1.5 px-1.5 text-right font-mono tabular-nums text-slate-800">
                          {toBengaliDigits(row.newDueCount)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-900 font-semibold">
                          {currency} {row.newDueAmount.toLocaleString()}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                          {currency} {row.collectedAmount.toLocaleString()}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums text-rose-700 font-bold">
                          {currency} {row.remainingAmount.toLocaleString()}
                        </td>
                        <td className="py-1.5 px-1.5 text-right font-mono tabular-nums text-slate-700">
                          {row.collectionRatePct === null
                            ? '-'
                            : `${toBengaliDigits(Math.round(row.collectionRatePct))}%`}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums text-sky-800 font-semibold">
                          {currency} {row.totalCashCollectedInPeriod.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Reconciliation Footnote */}
            <div className="mt-1.5 px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[8.5px] text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                {Math.abs(reconciliation.unlinkedAdjustmentNet) > 0.001 && (
                  <span>
                    সংশোধন সমন্বয় (কোনো নির্দিষ্ট বাকির নয়):{' '}
                    <strong className="font-mono text-slate-900">
                      {formatSignedMoney(reconciliation.unlinkedAdjustmentNet)}
                    </strong>
                  </span>
                )}
                <span>
                  এখনো বাকি + সমন্বয় ={' '}
                  <strong className="font-mono text-slate-900">
                    {currency} {reconciliation.reconciledSum.toLocaleString()}
                  </strong>{' '}
                  | বাকি পেজের মোট বকেয়া ={' '}
                  <strong className="font-mono text-slate-900">
                    {currency} {reconciliation.pageTotalOutstanding.toLocaleString()}
                  </strong>
                </span>
              </div>
              <span
                className={`font-bold ${
                  reconciliation.isMatched ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {reconciliation.isMatched
                  ? '✓ হিসাব মিলেছে'
                  : `⚠ পার্থক্য: ${formatSignedMoney(reconciliation.difference)}`}
              </span>
            </div>
          </div>

          {/* Section 2: Month-wise Table (Last 12 Months) */}
          <div>
            <h2 className="text-[11px] font-bold text-slate-900 mb-1 font-bengali">
              ২. মাস অনুযায়ী (গত ১২ মাস)
            </h2>
            <div className="border border-slate-300 rounded-sm overflow-hidden">
              <table
                className="w-full text-left border-collapse"
                style={{ tableLayout: 'fixed', width: '100%', fontSize: '9px' }}
              >
                <thead className="bg-slate-100 border-b border-slate-300 text-slate-800 font-bold">
                  <tr>
                    <th className="py-1 px-2 w-[28%]">মাস</th>
                    <th className="py-1 px-2 text-right w-[15%]">নতুন বাকির সংখ্যা</th>
                    <th className="py-1 px-2 text-right w-[19%]">নতুন বাকি ({currency})</th>
                    <th className="py-1 px-2 text-right w-[19%]">আদায় ({currency})</th>
                    <th className="py-1 px-2 text-right w-[19%]">এখনো বাকি ({currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {monthlyRows.map((m) => (
                    <tr key={m.monthKey} className="bg-white">
                      <td className="py-1 px-2 font-semibold text-slate-900">
                        {m.label}
                      </td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums text-slate-700">
                        {toBengaliDigits(m.newDueCount)}
                      </td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums text-slate-900">
                        {currency} {m.newDueAmount.toLocaleString()}
                      </td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums text-emerald-700">
                        {currency} {m.collectedAmount.toLocaleString()}
                      </td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums text-rose-700 font-bold">
                        {currency} {m.remainingAmount.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 font-bold border-t border-slate-400 text-slate-950">
                    <td className="py-1.5 px-2">সর্বমোট (গত ১২ মাস)</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                      {toBengaliDigits(monthlyTotals.newDueCount)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                      {currency} {monthlyTotals.newDueAmount.toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums text-emerald-800">
                      {currency} {monthlyTotals.collectedAmount.toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums text-rose-800">
                      {currency} {monthlyTotals.remainingAmount.toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Bottom Compact Footer */}
        <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[8.5px] text-slate-500">
          <span>{cleanText(settings.footerNote || `${businessName} — সময় অনুযায়ী বকেয়া হিসাব রিপোর্ট`)}</span>
          <span className="font-mono">
            তৈরির সময়: {formatDate(todayDateStr)} {nowTimeStr} • পাতা ১/১
          </span>
        </div>
      </div>
      )}
    </UniversalPrintPreviewModal>
  );
};

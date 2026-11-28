import React, { useState } from 'react';
import {
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Eye,
  Info,
  CheckCircle2,
  AlertTriangle,
  Calendar,
} from 'lucide-react';
import { toBengaliDigits } from '../../utils/dateUtils';
import {
  DuesByPeriodResult,
  PeriodFilterSelection,
  PeriodId,
} from '../../utils/duePeriodUtils';

interface DuesByPeriodPanelProps {
  summary: DuesByPeriodResult;
  currency: string;
  routeFilterLabel: string;
  srFilterLabel: string;
  customStartDate: string;
  customEndDate: string;
  onChangeCustomStartDate: (val: string) => void;
  onChangeCustomEndDate: (val: string) => void;
  activePeriodFilter: PeriodFilterSelection | null;
  onSelectPeriodFilter: (selection: PeriodFilterSelection) => void;
  onOpenPrintPreview: (includeCustom: boolean) => void;
}

export const DuesByPeriodPanel: React.FC<DuesByPeriodPanelProps> = ({
  summary,
  currency,
  routeFilterLabel,
  srFilterLabel,
  customStartDate,
  customEndDate,
  onChangeCustomStartDate,
  onChangeCustomEndDate,
  activePeriodFilter,
  onSelectPeriodFilter,
  onOpenPrintPreview,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [isMonthlyExpanded, setIsMonthlyExpanded] = useState<boolean>(false);
  const [highlightedRowId, setHighlightedRowId] = useState<PeriodId>('this_month');

  const { periods, monthlyRows, monthlyTotals, reconciliation } = summary;

  // Determine which row drives the top summary strip
  const selectedStripPeriod =
    periods.find((p) => p.id === (activePeriodFilter?.id as PeriodId)) ||
    periods.find((p) => p.id === highlightedRowId) ||
    periods.find((p) => p.id === 'this_month') ||
    periods[0];

  const selectedStripMonth =
    activePeriodFilter?.id.startsWith('month:')
      ? monthlyRows.find((m) => `month:${m.monthKey}` === activePeriodFilter.id)
      : undefined;

  const stripLabel = selectedStripMonth
    ? selectedStripMonth.label
    : selectedStripPeriod?.label || 'এই মাস';
  const stripNewDue = selectedStripMonth
    ? selectedStripMonth.newDueAmount
    : selectedStripPeriod?.newDueAmount || 0;
  const stripCollected = selectedStripMonth
    ? selectedStripMonth.collectedAmount
    : selectedStripPeriod?.collectedAmount || 0;
  const stripRemaining = selectedStripMonth
    ? selectedStripMonth.remainingAmount
    : selectedStripPeriod?.remainingAmount || 0;

  const formatSignedMoney = (val: number): string => {
    const abs = Math.abs(val);
    const sign = val >= 0 ? '+' : '-';
    return `${sign}${currency} ${abs.toLocaleString()}`;
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      {/* Collapsible Header */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setIsExpanded((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsExpanded((prev) => !prev);
          }
        }}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-slate-50/80 border-b border-slate-200 cursor-pointer select-none hover:bg-slate-100/70 transition-colors"
      >
        <div className="flex items-start sm:items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-600 text-white shrink-0 mt-0.5 sm:mt-0">
            <CalendarRange className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-slate-900 font-bengali">
                সময় অনুযায়ী বাকি
              </h2>
              <span className="text-[11px] font-medium text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                ফিল্টার: {routeFilterLabel} / {srFilterLabel}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              যে কোনো সময়কাল বা মাসে ক্লিক করলে নিচের তালিকায় ঐ সময়ের বাকিগুলো ফিল্টার হয়ে দেখাবে
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenPrintPreview(highlightedRowId === 'custom' || activePeriodFilter?.id === 'custom');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-900 hover:bg-sky-100 hover:border-sky-400 transition-colors shadow-2xs cursor-pointer"
            title="সময় অনুযায়ী বাকি প্রিন্ট প্রিভিউ (১ পাতা A4)"
          >
            <Eye className="h-3.5 w-3.5 text-sky-600" />
            <span>প্রিন্ট প্রিভিউ</span>
          </button>

          <span className="inline-flex items-center justify-center h-7 w-7 rounded-lg border border-slate-200 bg-white text-slate-500">
            {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </div>
      </div>

      {/* Panel Body */}
      {isExpanded && (
        <div className="p-4 space-y-3.5">
          {/* Highlighted Summary Strip above table */}
          <div className="rounded-xl border border-rose-200/80 bg-linear-to-r from-slate-50 via-white to-rose-50/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-700 font-bengali">
                নির্বাচিত সময়কাল:
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-rose-600 text-white text-xs font-bold">
                {stripLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-4 sm:gap-6 text-xs">
              <div className="text-right">
                <span className="text-[10.5px] text-slate-500 block">নতুন বাকি</span>
                <span className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                  {currency} {stripNewDue.toLocaleString()}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10.5px] text-emerald-700 block">আদায়</span>
                <span className="font-mono tabular-nums font-bold text-emerald-700 text-sm">
                  {currency} {stripCollected.toLocaleString()}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10.5px] text-rose-700 block">এখনো বাকি</span>
                <span className="font-mono tabular-nums font-black text-rose-700 text-sm">
                  {currency} {stripRemaining.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Period Rows Table */}
          <div className="rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 min-w-[165px]">সময়কাল</th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">নতুন বাকির সংখ্যা</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">নতুন বাকি ({currency})</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">আদায় হয়েছে ({currency})</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">এখনো বাকি ({currency})</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap min-w-[115px]">আদায়ের হার</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    <span
                      className="inline-flex items-center justify-end gap-1 cursor-help"
                      title="এই সময়ে নেওয়া জমা, বাকি যে সময়েরই হোক।"
                    >
                      <span>এই সময়ে মোট জমা ({currency})</span>
                      <Info className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {periods.map((row) => {
                  const isCustomRow = row.id === 'custom';
                  const isAllTime = row.id === 'all_time';
                  const isActiveFilter = activePeriodFilter?.id === row.id;
                  const isHighlighted = highlightedRowId === row.id;

                  return (
                    <React.Fragment key={row.id}>
                      <tr
                        onClick={() => {
                          setHighlightedRowId(row.id);
                          onSelectPeriodFilter({
                            id: row.id,
                            label: isCustomRow ? `কাস্টম (${row.rangeLabel})` : row.label,
                            startDate: row.startDate,
                            endDate: row.endDate,
                          });
                        }}
                        className={`cursor-pointer transition-colors ${
                          isActiveFilter
                            ? 'bg-rose-50/90 hover:bg-rose-100/70'
                            : isHighlighted
                            ? 'bg-amber-50/50 hover:bg-slate-50'
                            : isAllTime
                            ? 'bg-slate-50/70 hover:bg-slate-100/70 font-semibold'
                            : 'bg-white hover:bg-slate-50'
                        }`}
                        title={`ক্লিক করে "${row.label}" সময়ের বাকিগুলো নিচের তালিকায় দেখুন`}
                      >
                        <td className="py-2 px-3 align-middle">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-bold ${
                                isActiveFilter ? 'text-rose-800' : 'text-slate-900'
                              }`}
                            >
                              {row.label}
                            </span>
                            {isActiveFilter && (
                              <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-rose-600 text-white">
                                সক্রিয়
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                            {row.rangeLabel}
                          </div>
                        </td>

                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700 font-semibold">
                          {toBengaliDigits(row.newDueCount)}
                        </td>

                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900 font-semibold">
                          {currency} {row.newDueAmount.toLocaleString()}
                        </td>

                        <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                          {currency} {row.collectedAmount.toLocaleString()}
                        </td>

                        <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700 font-bold">
                          {currency} {row.remainingAmount.toLocaleString()}
                        </td>

                        <td className="py-2 px-3 text-right align-middle">
                          {row.collectionRatePct === null ? (
                            <span className="font-mono text-slate-400">-</span>
                          ) : (
                            <div className="flex flex-col items-end gap-1">
                              <span className="font-mono tabular-nums font-bold text-slate-800 text-[11px] leading-none">
                                {toBengaliDigits(Math.round(row.collectionRatePct))}%
                              </span>
                              <div className="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    row.collectionRatePct >= 75
                                      ? 'bg-emerald-500'
                                      : row.collectionRatePct >= 35
                                      ? 'bg-amber-500'
                                      : 'bg-rose-500'
                                  }`}
                                  style={{
                                    width: `${Math.min(100, Math.max(0, row.collectionRatePct))}%`,
                                  }}
                                />
                              </div>
                            </div>
                          )}
                        </td>

                        <td className="py-2 px-3 text-right font-mono tabular-nums text-sky-800 font-bold">
                          {currency} {row.totalCashCollectedInPeriod.toLocaleString()}
                        </td>
                      </tr>

                      {/* Separate Row for কাস্টম Date Pickers */}
                      {isCustomRow && (
                        <tr className="bg-slate-50/70 border-t border-slate-100">
                          <td colSpan={7} className="py-2 px-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-3">
                                <div className="flex items-center gap-1.5">
                                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                                  <label className="text-[11px] font-bold text-slate-700">
                                    শুরুর তারিখ:
                                  </label>
                                  <input
                                    type="date"
                                    value={customStartDate}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => {
                                      onChangeCustomStartDate(e.target.value);
                                      setHighlightedRowId('custom');
                                    }}
                                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-mono text-slate-900 focus:border-rose-500 focus:outline-none"
                                  />
                                </div>

                                <div className="flex items-center gap-1.5">
                                  <label className="text-[11px] font-bold text-slate-700">
                                    শেষের তারিখ:
                                  </label>
                                  <input
                                    type="date"
                                    value={customEndDate}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => {
                                      onChangeCustomEndDate(e.target.value);
                                      setHighlightedRowId('custom');
                                    }}
                                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-mono text-slate-900 focus:border-rose-500 focus:outline-none"
                                  />
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  setHighlightedRowId('custom');
                                  onSelectPeriodFilter({
                                    id: 'custom',
                                    label: `কাস্টম (${row.rangeLabel})`,
                                    startDate: row.startDate,
                                    endDate: row.endDate,
                                  });
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-900 text-white px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer"
                              >
                                কাস্টম তালিকা ফিল্টার করুন
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Reconciliation Footnote under "সব সময়" */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              {Math.abs(reconciliation.unlinkedAdjustmentNet) > 0.001 && (
                <span className="font-medium text-slate-700">
                  সংশোধন সমন্বয় (কোনো নির্দিষ্ট বাকির নয়):{' '}
                  <strong className="font-mono tabular-nums text-slate-900">
                    {formatSignedMoney(reconciliation.unlinkedAdjustmentNet)}
                  </strong>
                </span>
              )}

              <span className="text-slate-600">
                এখনো বাকি + সমন্বয় ={' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {currency} {reconciliation.reconciledSum.toLocaleString()}
                </strong>{' '}
                • বাকি পেজের মোট বকেয়া ={' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {currency} {reconciliation.pageTotalOutstanding.toLocaleString()}
                </strong>
              </span>
            </div>

            {reconciliation.isMatched ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>হিসাব সঠিক</span>
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-1 text-amber-800 font-bold cursor-help"
                title={`পার্থক্য: ${formatSignedMoney(reconciliation.difference)} (সর্বমোট এখনো বাকি + সমন্বয় বনাম কাস্টমারের বর্তমান বকেয়া)`}
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                <span>পার্থক্য: {formatSignedMoney(reconciliation.difference)}</span>
              </span>
            )}
          </div>

          {/* Collapsible "মাস অনুযায়ী (গত ১২ মাস)" Table */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setIsMonthlyExpanded((prev) => !prev)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100/80 text-xs font-bold text-slate-800 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span>মাস অনুযায়ী (গত ১২ মাস)</span>
                <span className="text-[10.5px] font-mono font-semibold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded">
                  মোট বাকি: {currency} {monthlyTotals.newDueAmount.toLocaleString()} • এখনো বাকি:{' '}
                  {currency} {monthlyTotals.remainingAmount.toLocaleString()}
                </span>
              </div>
              {isMonthlyExpanded ? (
                <ChevronUp className="h-4 w-4 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500" />
              )}
            </button>

            {isMonthlyExpanded && (
              <div className="overflow-x-auto border-t border-slate-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                    <tr>
                      <th className="py-2 px-3">মাস</th>
                      <th className="py-2 px-3 text-right">নতুন বাকির সংখ্যা</th>
                      <th className="py-2 px-3 text-right">নতুন বাকি ({currency})</th>
                      <th className="py-2 px-3 text-right">আদায় ({currency})</th>
                      <th className="py-2 px-3 text-right">এখনো বাকি ({currency})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyRows.map((m) => {
                      const monthFilterId = `month:${m.monthKey}`;
                      const isActiveMonth = activePeriodFilter?.id === monthFilterId;

                      return (
                        <tr
                          key={m.monthKey}
                          onClick={() =>
                            onSelectPeriodFilter({
                              id: monthFilterId,
                              label: m.label,
                              startDate: m.startDate,
                              endDate: m.endDate,
                            })
                          }
                          className={`cursor-pointer transition-colors ${
                            isActiveMonth
                              ? 'bg-rose-50/90 hover:bg-rose-100/70'
                              : 'bg-white hover:bg-slate-50'
                          }`}
                          title={`ক্লিক করে ${m.label} মাসের বাকিগুলো নিচের তালিকায় দেখুন`}
                        >
                          <td className="py-2 px-3 font-bold text-slate-900">
                            <span className="inline-flex items-center gap-1.5">
                              <span>{m.label}</span>
                              {isActiveMonth && (
                                <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-rose-600 text-white">
                                  সক্রিয়
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 font-semibold">
                            {toBengaliDigits(m.newDueCount)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900 font-semibold">
                            {currency} {m.newDueAmount.toLocaleString()}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                            {currency} {m.collectedAmount.toLocaleString()}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700 font-bold">
                            {currency} {m.remainingAmount.toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-100 font-bold border-t border-slate-300 text-slate-950">
                      <td className="py-2.5 px-3">সর্বমোট (গত ১২ মাস)</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {toBengaliDigits(monthlyTotals.newDueCount)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {currency} {monthlyTotals.newDueAmount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-800">
                        {currency} {monthlyTotals.collectedAmount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-800">
                        {currency} {monthlyTotals.remainingAmount.toLocaleString()}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Ruler } from 'lucide-react';
import { UniversalPrintPreviewModal } from '../modals/UniversalPrintPreviewModal';
import { MarginTestPrintPage } from '../due/MarginTestPrintPage';
import { BusinessSettings } from '../../types';
import { formatDate, toBengaliDigits } from '../../utils/dateUtils';
import {
  buildA4PrintPageCss,
  calculateMonthlySalesPrintRowCapacities,
  LANDSCAPE_PRINT_DIALOG_TIP,
  resolveLandscapePrintMargins,
} from '../../utils/duePrintUtils';

interface DailySummaryRow {
  date: string;
  salesAmount: number;
  salesCount: number;
  lessAmount: number;
  expenseAmount: number;
  shortAmount: number;
  damageAmount: number;
  cashAmount: number;
  dueCollection: number;
  totalCash: number;
  doAmount: number;
  isPending?: boolean;
}

interface MonthlySalesPrintPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: BusinessSettings;
  currency: string;
  monthNameBn: string;
  year: number;
  dailySales: { date: string; salesAmount: number; sheetCount: number }[];
  dailyLess: { date: string; lessAmount: number }[];
  dailyExpense: { date: string; expenseAmount: number }[];
  dailyShort?: { date: string; shortAmount: number }[];
  dailyDamage?: { date: string; damageAmount: number }[];
  dailyCash?: { date: string; cashAmount: number; dueCollection: number; totalCash: number; isPending?: boolean }[];
  dailyDO?: { date: string; doAmount: number }[];
  totalSales: number;
  totalLess: number;
  totalExpense: number;
  totalShort?: number;
  totalDamage?: number;
  totalCashOnly?: number;
  totalDueCollection?: number;
  totalCash?: number;
  totalDO?: number;
  initialAction?: 'png' | 'pdf' | null;
}

const A4_LANDSCAPE_WIDTH_PX = 1122.52;
const A4_LANDSCAPE_HEIGHT_PX = 791.81;

export const MonthlySalesPrintPreviewModal: React.FC<MonthlySalesPrintPreviewModalProps> = ({
  isOpen,
  onClose,
  settings,
  currency,
  monthNameBn,
  year,
  dailySales,
  dailyLess,
  dailyExpense,
  dailyShort = [],
  dailyDamage = [],
  dailyCash = [],
  dailyDO = [],
  totalSales,
  totalLess,
  totalExpense,
  totalShort = 0,
  totalDamage = 0,
  totalCashOnly = 0,
  totalDueCollection = 0,
  totalCash = 0,
  totalDO = 0,
  initialAction = null,
}) => {
  const [isMarginTestMode, setIsMarginTestMode] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  useEffect(() => {
    if (!isOpen) {
      setIsMarginTestMode(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const handleResize = () => setViewportWidth(window.innerWidth);
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isOpen]);

  const margins = useMemo(
    () => resolveLandscapePrintMargins(settings.landscapePrintMargins),
    [settings.landscapePrintMargins]
  );

  const capacities = useMemo(
    () => calculateMonthlySalesPrintRowCapacities(margins),
    [margins]
  );

  const printPageCss = useMemo(
    () => buildA4PrintPageCss(margins, 'monthly-sales-a4-page', 'landscape'),
    [margins]
  );

  // Combine all active dates in month
  const consolidatedRows = useMemo(() => {
    const map = new Map<string, DailySummaryRow>();

    const getOrInit = (date: string): DailySummaryRow =>
      map.get(date) || {
        date,
        salesAmount: 0,
        salesCount: 0,
        lessAmount: 0,
        expenseAmount: 0,
        shortAmount: 0,
        damageAmount: 0,
        cashAmount: 0,
        dueCollection: 0,
        totalCash: 0,
        doAmount: 0,
        isPending: false,
      };

    dailySales.forEach((s) => {
      const cur = getOrInit(s.date);
      cur.salesAmount += s.salesAmount;
      cur.salesCount += s.sheetCount;
      map.set(s.date, cur);
    });

    dailyLess.forEach((l) => {
      const cur = getOrInit(l.date);
      cur.lessAmount += l.lessAmount;
      map.set(l.date, cur);
    });

    dailyExpense.forEach((e) => {
      const cur = getOrInit(e.date);
      cur.expenseAmount += e.expenseAmount;
      map.set(e.date, cur);
    });

    (dailyShort || []).forEach((sh) => {
      const cur = getOrInit(sh.date);
      cur.shortAmount += sh.shortAmount;
      map.set(sh.date, cur);
    });

    (dailyDamage || []).forEach((dmg) => {
      const cur = getOrInit(dmg.date);
      cur.damageAmount += dmg.damageAmount;
      map.set(dmg.date, cur);
    });

    (dailyCash || []).forEach((c) => {
      const cur = getOrInit(c.date);
      cur.cashAmount += c.cashAmount;
      cur.dueCollection += c.dueCollection;
      cur.totalCash += c.totalCash;
      if (c.isPending) cur.isPending = true;
      map.set(c.date, cur);
    });

    (dailyDO || []).forEach((d) => {
      const cur = getOrInit(d.date);
      cur.doAmount += d.doAmount;
      map.set(d.date, cur);
    });

    const rows = Array.from(map.values());
    return rows.sort((a, b) => a.date.localeCompare(b.date));
  }, [dailySales, dailyLess, dailyExpense, dailyShort, dailyDamage, dailyCash, dailyDO]);

  // Dynamic pagination from physical printable height (209.5 - top - bottom)
  // At default 12mm margins, 31 dates + totals + signatures fit on 1 landscape page.
  // When large custom margins reduce usable height, overflows cleanly while keeping >= 2 rows with totals.
  const pages = useMemo(() => {
    const total = consolidatedRows.length;
    if (total === 0) return [[]];

    const { page1WithTotals, page1NoTotals, contWithTotals, contNoTotals } = capacities;

    if (total <= page1WithTotals) {
      return [consolidatedRows];
    }

    const result: DailySummaryRow[][] = [];
    let remaining = consolidatedRows.slice();
    let isFirst = true;

    while (remaining.length > 0) {
      if (isFirst) {
        const take = Math.max(1, Math.min(page1NoTotals, remaining.length - 2));
        result.push(remaining.slice(0, take));
        remaining = remaining.slice(take);
        isFirst = false;
      } else if (remaining.length <= contWithTotals) {
        result.push(remaining);
        remaining = [];
      } else {
        const take = Math.max(1, Math.min(contNoTotals, remaining.length - 2));
        result.push(remaining.slice(0, take));
        remaining = remaining.slice(take);
      }
    }

    return result;
  }, [consolidatedRows, capacities]);

  const pageStartIndices = useMemo(() => {
    const indices: number[] = [];
    let start = 1;
    pages.forEach((p) => {
      indices.push(start);
      start += p.length;
    });
    return indices;
  }, [pages]);

  const totalPages = pages.length;
  const netBalance = totalSales - totalLess - totalExpense;
  const businessName = settings.businessName || 'MM TRADERS';
  const printDateTimeStr = useMemo(
    () => `${formatDate(new Date())} • ${new Date().toLocaleTimeString('bn-BD')}`,
    [isOpen]
  );

  // On-screen fit-to-viewport scaling so wide 297mm landscape sheets stay centered on any screen,
  // while @media print enforces transform: none !important; zoom: 1 !important;
  const previewScale = useMemo(() => {
    const availableW = Math.max(320, viewportWidth - 64);
    return Math.min(1, Math.max(0.28, availableW / A4_LANDSCAPE_WIDTH_PX));
  }, [viewportWidth]);

  const renderedPageCount = isMarginTestMode ? 1 : totalPages;
  const scaledFrameWidthPx = Math.round(A4_LANDSCAPE_WIDTH_PX * previewScale);
  const gapPx = 28;
  const unscaledFrameHeightPx =
    renderedPageCount * A4_LANDSCAPE_HEIGHT_PX + Math.max(0, renderedPageCount - 1) * gapPx;
  const scaledFrameHeightPx = Math.round(unscaledFrameHeightPx * previewScale);

  const formatDateBn = (dateStr: string) => {
    try {
      const parts = dateStr.split('-');
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      const dateObj = new Date(y, m - 1, d);
      const daysBn = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
      return `${formatDate(dateStr)} (${daysBn[dateObj.getDay()]})`;
    } catch {
      return formatDate(dateStr);
    }
  };

  return (
    <UniversalPrintPreviewModal
      isOpen={isOpen}
      onClose={onClose}
      title="মাসিক বিক্রয় ও আর্থিক বিবরণী (A4 ল্যান্ডস্কেপ)"
      subtitle={`মাস: ${monthNameBn} ${year} • মোট বিক্রি: ${currency} ${totalSales.toLocaleString()} • মোট ক্যাশ: ${currency} ${totalCash.toLocaleString()} • মোট ডিও: ${currency} ${totalDO.toLocaleString()} • নিট ব্যালেন্স: ${currency} ${netBalance.toLocaleString()} • ${toBengaliDigits(totalPages)} পৃষ্ঠা`}
      fileNamePrefix={`Monthly_Sales_${monthNameBn}_${year}`}
      initialAction={initialAction}
      toolbarNotice={
        <span>
          {LANDSCAPE_PRINT_DIALOG_TIP} (বর্তমান মার্জিন: উপরে {toBengaliDigits(margins.top)} / ডানে {toBengaliDigits(margins.right)} / নিচে {toBengaliDigits(margins.bottom)} / বামে {toBengaliDigits(margins.left)} মিমি)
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
      {/* Unified A4 landscape print CSS from shared duePrintUtils */}
      <style>{printPageCss}</style>

      <div
        className="monthly-sales-preview-frame"
        style={{
          width: previewScale < 1 ? `${scaledFrameWidthPx}px` : '297mm',
          height: previewScale < 1 ? `${scaledFrameHeightPx}px` : 'auto',
          margin: '0 auto',
          overflow: 'visible',
        }}
      >
        <div
          className="monthly-sales-preview-scaler"
          style={{
            width: '297mm',
            transform: previewScale < 1 ? `scale(${previewScale})` : undefined,
            transformOrigin: 'top left',
          }}
        >
          {isMarginTestMode ? (
            <MarginTestPrintPage
              margins={margins}
              businessName={businessName}
              orientation="landscape"
              pageClassName="monthly-sales-a4-page"
            />
          ) : (
            pages.map((pageRows, pageIndex) => {
              const isFirstPage = pageIndex === 0;
              const isLastPage = pageIndex === totalPages - 1;
              const pageStartIdx = pageStartIndices[pageIndex] || 1;

              return (
                <div
                  key={pageIndex}
                  className="printable-a4-page monthly-sales-a4-page bg-white text-slate-900 shadow-2xl rounded-sm print:rounded-none print:shadow-none flex flex-col justify-between"
                  style={{
                    width: '297mm',
                    minWidth: '297mm',
                    maxWidth: '297mm',
                    height: '209.5mm',
                    minHeight: '209.5mm',
                    maxHeight: '209.5mm',
                    padding: `${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm`,
                    margin: isLastPage ? '0 auto' : '0 auto 28px auto',
                    boxSizing: 'border-box',
                    overflow: 'hidden',
                    pageBreakAfter: isLastPage ? 'auto' : 'always',
                    breakAfter: isLastPage ? 'auto' : 'page',
                    pageBreakInside: 'avoid',
                    breakInside: 'avoid',
                    fontFamily: "'Hind Siliguri', 'Noto Sans Bengali', system-ui, sans-serif",
                  }}
                >
                  {/* Top Content Area: Header + Centered 100% Fixed Table */}
                  <div style={{ width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>
                    {isFirstPage ? (
                      <div
                        className="border-b-2 border-slate-900 flex items-center justify-between gap-4"
                        style={{
                          height: `${capacities.page1HeaderMm}mm`,
                          maxHeight: `${capacities.page1HeaderMm}mm`,
                          paddingBottom: '1mm',
                          marginBottom: '0.8mm',
                          boxSizing: 'border-box',
                          overflow: 'hidden',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div className="flex items-baseline gap-2">
                            <h1
                              className="font-black tracking-tight text-slate-950 font-bengali"
                              style={{ fontSize: '12.5pt', lineHeight: 1.05 }}
                            >
                              {businessName}
                            </h1>
                            <span
                              className="font-bold text-slate-600"
                              style={{ fontSize: '8.5pt', lineHeight: 1.1 }}
                            >
                              {settings.subtitle || 'ডিস্ট্রিবিউটর ও পাইকারি বিক্রেতা'}
                            </span>
                          </div>
                          <p
                            className="text-slate-600 truncate"
                            style={{ fontSize: '8.5pt', lineHeight: 1.15 }}
                          >
                            {settings.proprietorName ? `স্বত্বাধিকারী: ${settings.proprietorName} • ` : ''}
                            ঠিকানা: {settings.address}
                            {settings.phone ? ` • মোবাইল: ${settings.phone}` : ''}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className="inline-block px-2 py-0.5 bg-slate-900 text-white font-bold rounded"
                            style={{ fontSize: '8.5pt', lineHeight: 1.15 }}
                          >
                            মাসিক বিক্রয় ও আর্থিক বিবরণী (ক্যাশ ও ডিও হিসাব সহ)
                          </span>
                          <p
                            className="font-semibold text-slate-700 mt-0.5"
                            style={{ fontSize: '8.5pt', lineHeight: 1.1 }}
                          >
                            মাস: {monthNameBn} {toBengaliDigits(year)} • পৃষ্ঠা: {toBengaliDigits(pageIndex + 1)}/{toBengaliDigits(totalPages)}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div
                        className="border-b border-slate-300 flex items-center justify-between font-semibold text-slate-700"
                        style={{
                          height: `${capacities.contHeaderMm}mm`,
                          maxHeight: `${capacities.contHeaderMm}mm`,
                          paddingBottom: '0.8mm',
                          marginBottom: '0.8mm',
                          fontSize: '8.5pt',
                          boxSizing: 'border-box',
                          overflow: 'hidden',
                        }}
                      >
                        <span className="font-bold text-slate-900">
                          {businessName} — মাসিক বিক্রয় ও আর্থিক বিবরণী (চলমান)
                        </span>
                        <span>
                          মাস: {monthNameBn} {toBengaliDigits(year)} • পৃষ্ঠা: {toBengaliDigits(pageIndex + 1)}/{toBengaliDigits(totalPages)}
                        </span>
                      </div>
                    )}

                    {/* 11-Column Centered Landscape Table (Exact 100% column sum) */}
                    <table
                      style={{
                        width: '100%',
                        tableLayout: 'fixed',
                        borderCollapse: 'collapse',
                        margin: '0 auto',
                        border: '1px solid #cbd5e1',
                        boxSizing: 'border-box',
                      }}
                    >
                      <thead>
                        <tr
                          className="bg-slate-100 text-slate-800 font-bold"
                          style={{
                            height: `${capacities.theadMm}mm`,
                            maxHeight: `${capacities.theadMm}mm`,
                            fontSize: '8.5pt',
                            borderBottom: '1.5px solid #94a3b8',
                            boxSizing: 'border-box',
                          }}
                        >
                          <th style={{ width: '3.5%', padding: '0 2px', textAlign: 'center', borderRight: '1px solid #cbd5e1' }}>
                            #
                          </th>
                          <th style={{ width: '13%', padding: '0 4px', textAlign: 'left', borderRight: '1px solid #cbd5e1' }}>
                            তারিখ ও বার
                          </th>
                          <th style={{ width: '9.5%', padding: '0 4px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>
                            বিক্রয়
                          </th>
                          <th style={{ width: '8%', padding: '0 3px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>
                            লেস
                          </th>
                          <th style={{ width: '8.5%', padding: '0 3px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>
                            খরচ
                          </th>
                          <th style={{ width: '8%', padding: '0 3px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>
                            শর্ট
                          </th>
                          <th style={{ width: '8%', padding: '0 3px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}>
                            ড্যামেজ
                          </th>
                          <th
                            className="bg-slate-50"
                            style={{ width: '10%', padding: '0 3px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}
                          >
                            ক্যাশ টাকা
                          </th>
                          <th
                            className="bg-slate-50"
                            style={{ width: '10%', padding: '0 3px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}
                          >
                            বাকি জমা
                          </th>
                          <th
                            className="bg-teal-50 text-teal-950"
                            style={{ width: '11%', padding: '0 4px', textAlign: 'right', borderRight: '1px solid #cbd5e1' }}
                          >
                            মোট ক্যাশ
                          </th>
                          <th
                            className="bg-indigo-50 text-indigo-950"
                            style={{ width: '10.5%', padding: '0 4px', textAlign: 'right' }}
                          >
                            ডিও (টাকা)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageRows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={11}
                              className="py-8 text-center text-slate-400"
                              style={{ fontSize: '9pt' }}
                            >
                              এই মাসে কোনো রেকর্ড পাওয়া যায়নি
                            </td>
                          </tr>
                        ) : (
                          pageRows.map((row, idx) => {
                            const globalIdx = pageStartIdx + idx;
                            return (
                              <tr
                                key={row.date}
                                className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}
                                style={{
                                  height: `${capacities.rowHeightMm}mm`,
                                  maxHeight: `${capacities.rowHeightMm}mm`,
                                  fontSize: '8.5pt',
                                  lineHeight: 1.1,
                                  borderBottom: '1px solid #e2e8f0',
                                  boxSizing: 'border-box',
                                }}
                              >
                                <td
                                  className="text-center font-mono text-slate-500"
                                  style={{ padding: '0 2px', borderRight: '1px solid #e2e8f0', verticalAlign: 'middle' }}
                                >
                                  {globalIdx}
                                </td>
                                <td
                                  className="font-medium truncate"
                                  style={{
                                    padding: '0 4px',
                                    borderRight: '1px solid #e2e8f0',
                                    verticalAlign: 'middle',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  <span className="font-mono text-slate-800">{formatDateBn(row.date)}</span>
                                  {row.isPending && (
                                    <span
                                      className="ml-1 font-bold text-amber-800"
                                      style={{ fontSize: '8.5pt' }}
                                    >
                                      • চলমান
                                    </span>
                                  )}
                                </td>
                                <td
                                  className="text-right font-mono font-bold text-slate-900"
                                  style={{ padding: '0 4px', borderRight: '1px solid #e2e8f0', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                                >
                                  {row.salesAmount > 0 ? `${currency} ${row.salesAmount.toLocaleString()}` : '-'}
                                </td>
                                <td
                                  className="text-right font-mono font-bold text-amber-700"
                                  style={{ padding: '0 3px', borderRight: '1px solid #e2e8f0', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                                >
                                  {row.lessAmount > 0 ? `${currency} ${row.lessAmount.toLocaleString()}` : '-'}
                                </td>
                                <td
                                  className="text-right font-mono font-bold text-rose-700"
                                  style={{ padding: '0 3px', borderRight: '1px solid #e2e8f0', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                                >
                                  {row.expenseAmount > 0 ? `${currency} ${row.expenseAmount.toLocaleString()}` : '-'}
                                </td>
                                <td
                                  className="text-right font-mono font-bold text-orange-700"
                                  style={{ padding: '0 3px', borderRight: '1px solid #e2e8f0', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                                >
                                  {row.shortAmount > 0 ? `${currency} ${row.shortAmount.toLocaleString()}` : '-'}
                                </td>
                                <td
                                  className="text-right font-mono font-bold text-purple-700"
                                  style={{ padding: '0 3px', borderRight: '1px solid #e2e8f0', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                                >
                                  {row.damageAmount > 0 ? `${currency} ${row.damageAmount.toLocaleString()}` : '-'}
                                </td>
                                <td
                                  className="text-right font-mono font-medium text-slate-800 bg-slate-50/30"
                                  style={{ padding: '0 3px', borderRight: '1px solid #e2e8f0', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                                >
                                  {row.cashAmount > 0 ? `${currency} ${row.cashAmount.toLocaleString()}` : '-'}
                                </td>
                                <td
                                  className="text-right font-mono font-medium text-emerald-800 bg-slate-50/30"
                                  style={{ padding: '0 3px', borderRight: '1px solid #e2e8f0', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                                >
                                  {row.dueCollection > 0 ? `${currency} ${row.dueCollection.toLocaleString()}` : '-'}
                                </td>
                                <td
                                  className="text-right font-mono font-bold text-teal-800 bg-teal-50/40"
                                  style={{ padding: '0 4px', borderRight: '1px solid #e2e8f0', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                                >
                                  {row.totalCash > 0 ? `${currency} ${row.totalCash.toLocaleString()}` : '-'}
                                </td>
                                <td
                                  className="text-right font-mono font-bold text-indigo-900 bg-indigo-50/40"
                                  style={{ padding: '0 4px', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                                >
                                  {row.doAmount > 0 ? `${currency} ${row.doAmount.toLocaleString()}` : '-'}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                      {isLastPage && (
                        <tfoot>
                          <tr
                            className="bg-slate-100 font-bold"
                            style={{
                              height: `${capacities.tfootMm}mm`,
                              maxHeight: `${capacities.tfootMm}mm`,
                              fontSize: '8.5pt',
                              borderTop: '2px solid #94a3b8',
                              boxSizing: 'border-box',
                            }}
                          >
                            <td
                              colSpan={2}
                              className="text-right text-slate-900 font-bold font-bengali"
                              style={{ padding: '0 4px', borderRight: '1px solid #cbd5e1', verticalAlign: 'middle' }}
                            >
                              সর্বমোট মাসিক যোগফল:
                            </td>
                            <td
                              className="text-right font-mono text-slate-900"
                              style={{ padding: '0 4px', borderRight: '1px solid #cbd5e1', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                            >
                              {currency} {totalSales.toLocaleString()}
                            </td>
                            <td
                              className="text-right font-mono text-amber-700"
                              style={{ padding: '0 3px', borderRight: '1px solid #cbd5e1', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                            >
                              {currency} {totalLess.toLocaleString()}
                            </td>
                            <td
                              className="text-right font-mono text-rose-700"
                              style={{ padding: '0 3px', borderRight: '1px solid #cbd5e1', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                            >
                              {currency} {totalExpense.toLocaleString()}
                            </td>
                            <td
                              className="text-right font-mono text-orange-700"
                              style={{ padding: '0 3px', borderRight: '1px solid #cbd5e1', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                            >
                              {currency} {totalShort.toLocaleString()}
                            </td>
                            <td
                              className="text-right font-mono text-purple-700"
                              style={{ padding: '0 3px', borderRight: '1px solid #cbd5e1', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                            >
                              {currency} {totalDamage.toLocaleString()}
                            </td>
                            <td
                              className="text-right font-mono text-slate-900 bg-slate-50"
                              style={{ padding: '0 3px', borderRight: '1px solid #cbd5e1', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                            >
                              {currency} {totalCashOnly.toLocaleString()}
                            </td>
                            <td
                              className="text-right font-mono text-emerald-800 bg-slate-50"
                              style={{ padding: '0 3px', borderRight: '1px solid #cbd5e1', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                            >
                              {currency} {totalDueCollection.toLocaleString()}
                            </td>
                            <td
                              className="text-right font-mono font-black text-teal-900 bg-teal-100/70"
                              style={{ padding: '0 4px', borderRight: '1px solid #5eead4', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                            >
                              {currency} {totalCash.toLocaleString()}
                            </td>
                            <td
                              className="text-right font-mono font-black text-indigo-950 bg-indigo-100/70"
                              style={{ padding: '0 4px', verticalAlign: 'middle', whiteSpace: 'nowrap' }}
                            >
                              {currency} {totalDO.toLocaleString()}
                            </td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>

                  {/* Bottom Signatures & Footer Inside Each Page's Padding */}
                  {isLastPage ? (
                    <div
                      className="border-t border-slate-300 flex flex-col justify-end"
                      style={{
                        height: `${capacities.footerAndSigMm}mm`,
                        maxHeight: `${capacities.footerAndSigMm}mm`,
                        paddingTop: '0.5mm',
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        className="grid grid-cols-3 gap-10 text-center text-slate-700 items-end"
                        style={{ height: '5.5mm', fontSize: '8.5pt', lineHeight: 1 }}
                      >
                        <div className="border-t border-slate-400 pt-0.5 font-semibold">
                          হিসাব রক্ষক স্বাক্ষর
                        </div>
                        <div className="border-t border-slate-400 pt-0.5 font-semibold">
                          অডিট অফিসার স্বাক্ষর
                        </div>
                        <div className="border-t border-slate-400 pt-0.5 font-bold text-slate-900">
                          স্বত্বাধিকারী / মালিকের স্বাক্ষর
                        </div>
                      </div>
                      <div
                        className="flex items-center justify-between text-slate-500 font-mono"
                        style={{ height: '3.0mm', fontSize: '8.5pt', lineHeight: 1 }}
                      >
                        <span>প্রিন্ট তারিখ/সময়: {printDateTimeStr}</span>
                        <span className="font-bengali text-slate-500">
                          {businessName} — মাসিক বিক্রয় ও আর্থিক বিবরণী
                        </span>
                        <span className="font-bold text-slate-700">
                          পৃষ্ঠা {toBengaliDigits(pageIndex + 1)} / {toBengaliDigits(totalPages)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div
                      className="border-t border-slate-200 flex items-center justify-between text-slate-500 font-mono"
                      style={{
                        height: `${capacities.contFooterMm}mm`,
                        maxHeight: `${capacities.contFooterMm}mm`,
                        fontSize: '8.5pt',
                        boxSizing: 'border-box',
                      }}
                    >
                      <span>প্রিন্ট তারিখ/সময়: {printDateTimeStr}</span>
                      <span className="font-bengali">পরবর্তী পৃষ্ঠায় সমাপনী হিসাব চলমান</span>
                      <span className="font-bold text-slate-700">
                        পৃষ্ঠা {toBengaliDigits(pageIndex + 1)} / {toBengaliDigits(totalPages)}
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </UniversalPrintPreviewModal>
  );
};

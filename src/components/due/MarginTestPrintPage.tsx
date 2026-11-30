import React from 'react';
import { PrintMargins } from '../../types';
import { toBengaliDigits } from '../../utils/dateUtils';
import {
  A4PrintOrientation,
  resolveLandscapePrintMargins,
  resolvePrintMargins,
} from '../../utils/duePrintUtils';

interface MarginTestPrintPageProps {
  margins?: Partial<PrintMargins> | null;
  businessName?: string;
  orientation?: A4PrintOrientation;
  pageClassName?: string;
}

export const MarginTestPrintPage: React.FC<MarginTestPrintPageProps> = ({
  margins,
  businessName = 'MM TRADERS',
  orientation = 'portrait',
  pageClassName,
}) => {
  const isLandscape = orientation === 'landscape';
  const m = isLandscape
    ? resolveLandscapePrintMargins(margins)
    : resolvePrintMargins(margins);
  const paperW = isLandscape ? 297 : 210;
  const paperH = isLandscape ? 209.5 : 296;
  const effectivePageClass =
    pageClassName || (isLandscape ? 'monthly-sales-a4-page' : 'due-shared-a4-page');
  const contentW = Math.round((paperW - m.left - m.right) * 10) / 10;
  const contentH = Math.round((paperH - m.top - m.bottom) * 10) / 10;

  return (
    <div
      className={`printable-a4-page ${effectivePageClass} bg-white text-slate-900 shadow-xl rounded-sm print:rounded-none print:shadow-none print:m-0 flex flex-col justify-between`}
      style={{
        width: `${paperW}mm`,
        maxWidth: `${paperW}mm`,
        height: `${paperH}mm`,
        minHeight: `${paperH}mm`,
        maxHeight: `${paperH}mm`,
        padding: `${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm`,
        margin: '0 auto',
        boxSizing: 'border-box',
        overflow: 'hidden',
        pageBreakAfter: 'auto',
        breakAfter: 'auto',
        fontFamily: "'Hind Siliguri', 'Noto Sans Bengali', system-ui, sans-serif",
      }}
    >
      <div className="w-full h-full border-2 border-dashed border-slate-800 flex flex-col justify-between p-4 box-border">
        {/* Top corner mm labels */}
        <div className="flex items-start justify-between gap-2 text-[10px] font-mono font-bold text-slate-700">
          <div className="bg-slate-100 border border-slate-300 rounded px-2 py-1">
            উপরে: {toBengaliDigits(m.top)} mm • বামে: {toBengaliDigits(m.left)} mm
          </div>
          <div className="bg-slate-100 border border-slate-300 rounded px-2 py-1 text-right">
            উপরে: {toBengaliDigits(m.top)} mm • ডানে: {toBengaliDigits(m.right)} mm
          </div>
        </div>

        {/* Center explanation */}
        <div className="text-center max-w-md mx-auto space-y-3 my-auto">
          <div className="inline-block px-3 py-1 bg-slate-900 text-white text-xs font-bold rounded">
            মার্জিন পরীক্ষা (Margin Test)
          </div>
          <h2 className="text-lg font-black text-slate-950 font-bengali">
            {businessName} — {isLandscape ? 'A4 ল্যান্ডস্কেপ প্রিন্ট মার্জিন সীমা' : 'A4 প্রিন্ট মার্জিন সীমা'}
          </h2>
          <p className="text-sm font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-4 py-2.5 font-bengali">
            ধারের ফাঁকা অংশে কিছু ছাপা হবে না
          </p>
          <p className="text-xs text-slate-600 leading-relaxed font-bengali">
            উপরের ড্যাশ করা বর্ডার লাইনটি ঠিক আপনার সেট করা মার্জিনের ভেতরের সীমা নির্দেশ করছে। এই বর্ডারের বাইরের সাদা অংশটুকু (উপরে {toBengaliDigits(m.top)} mm, ডানে {toBengaliDigits(m.right)} mm, নিচে {toBengaliDigits(m.bottom)} mm, বামে {toBengaliDigits(m.left)} mm) কাগজের প্রান্তে ফাঁকা থাকবে।
          </p>
          <div className="text-[11px] font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded px-3 py-1.5 inline-block">
            কাগজ: {toBengaliDigits(paperW)} × {toBengaliDigits(paperH)} mm ({isLandscape ? 'ল্যান্ডস্কেপ' : 'পোর্ট্রেট'}) | ছাপার এলাকা: {toBengaliDigits(contentW)} × {toBengaliDigits(contentH)} mm
          </div>
        </div>

        {/* Bottom corner mm labels */}
        <div className="flex items-end justify-between gap-2 text-[10px] font-mono font-bold text-slate-700">
          <div className="bg-slate-100 border border-slate-300 rounded px-2 py-1">
            নিচে: {toBengaliDigits(m.bottom)} mm • বামে: {toBengaliDigits(m.left)} mm
          </div>
          <div className="bg-slate-100 border border-slate-300 rounded px-2 py-1 text-right">
            নিচে: {toBengaliDigits(m.bottom)} mm • ডানে: {toBengaliDigits(m.right)} mm
          </div>
        </div>
      </div>
    </div>
  );
};

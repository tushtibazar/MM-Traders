import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, X } from 'lucide-react';
import {
  formatPromisedDateBn,
  formatPromisedDateInput,
  getPromisedDateStatus,
  getQuickPromisedDate,
  normalizePromisedDateYmd,
  parsePromisedDateInput,
  PromisedDateQuickPreset,
} from '../../utils/promisedDateUtils';

interface PromisedDatePickerProps {
  value?: string;
  todayDateStr: string;
  onChange: (newYmd: string | undefined) => void;
  disabled?: boolean;
  variant?: 'inline' | 'cell';
  isPaid?: boolean;
  placeholder?: string;
  inputRefCallback?: (el: HTMLInputElement | null) => void;
  onInputKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  title?: string;
  useBengaliDigits?: boolean;
}

const QUICK_BUTTONS: Array<{ preset: PromisedDateQuickPreset; label: string }> = [
  { preset: 'today', label: 'আজ' },
  { preset: 'tomorrow', label: 'কাল' },
  { preset: '+3', label: '+৩ দিন' },
  { preset: '+7', label: '+৭ দিন' },
  { preset: '+15', label: '+১৫ দিন' },
];

export const PromisedDatePicker: React.FC<PromisedDatePickerProps> = ({
  value,
  todayDateStr,
  onChange,
  disabled = false,
  variant = 'cell',
  isPaid = false,
  placeholder = 'পরিশোধ: __/__/__',
  inputRefCallback,
  onInputKeyDown,
  title,
  useBengaliDigits = true,
}) => {
  const normalizedValue = normalizePromisedDateYmd(value) || '';
  const [textInput, setTextInput] = useState<string>(() =>
    normalizedValue ? formatPromisedDateInput(normalizedValue) : ''
  );
  const [textError, setTextError] = useState<boolean>(false);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  const anchorRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const innerInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (variant === 'inline' && innerInputRef.current && document.activeElement === innerInputRef.current) {
      return;
    }
    setTextInput(normalizedValue ? formatPromisedDateInput(normalizedValue) : '');
    setTextError(false);
  }, [normalizedValue, variant]);

  const updatePosition = () => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popWidth = 256;
    const popHeight = 205;
    let left = rect.left;
    if (left + popWidth > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - popWidth - 8);
    }
    let top = rect.bottom + 4;
    if (top + popHeight > window.innerHeight - 8) {
      top = Math.max(8, rect.top - popHeight - 4);
    }
    setPopoverCoords({ top, left });
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
    const handleScrollOrResize = () => updatePosition();
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        anchorRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  const commitTypedText = (raw: string): boolean => {
    const parsed = parsePromisedDateInput(raw);
    if (!parsed.valid) {
      setTextError(true);
      return false;
    }
    setTextError(false);
    if ((parsed.ymd || '') !== normalizedValue) {
      onChange(parsed.ymd);
    }
    setTextInput(parsed.ymd ? formatPromisedDateInput(parsed.ymd) : '');
    return true;
  };

  const handleQuickSelect = (preset: PromisedDateQuickPreset) => {
    const ymd = getQuickPromisedDate(todayDateStr, preset);
    setTextError(false);
    setTextInput(formatPromisedDateInput(ymd));
    onChange(ymd);
    setIsOpen(false);
  };

  const handleClear = () => {
    setTextError(false);
    setTextInput('');
    onChange(undefined);
    setIsOpen(false);
  };

  const status = getPromisedDateStatus(normalizedValue, todayDateStr, isPaid);
  const formattedDisplay = normalizedValue
    ? useBengaliDigits
      ? formatPromisedDateBn(normalizedValue)
      : formatPromisedDateInput(normalizedValue)
    : '';

  const popoverPortal =
    isOpen && !disabled
      ? createPortal(
          <div
            ref={popoverRef}
            style={{
              position: 'fixed',
              top: popoverCoords.top,
              left: popoverCoords.left,
              width: 256,
              zIndex: 9999,
            }}
            className="rounded-xl border border-slate-200 bg-white p-3 shadow-xl text-xs space-y-2.5 animate-in fade-in zoom-in-95"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <span className="font-bold text-slate-800 text-[11px] font-bengali">
                পরিশোধের তারিখ নির্বাচন
              </span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-0.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                title="বন্ধ করুন"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Quick buttons */}
            <div className="grid grid-cols-3 gap-1.5">
              {QUICK_BUTTONS.map((btn) => (
                <button
                  key={btn.preset}
                  type="button"
                  onClick={() => handleQuickSelect(btn.preset)}
                  className="px-2 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-950 font-bold text-[11px] transition cursor-pointer"
                >
                  {btn.label}
                </button>
              ))}
              <button
                type="button"
                onClick={handleClear}
                className="px-2 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] transition cursor-pointer"
              >
                মুছুন
              </button>
            </div>

            {/* Calendar native date input */}
            <div className="space-y-1">
              <label className="block text-[10px] font-semibold text-slate-500">
                ক্যালেন্ডার থেকে বাছাই করুন:
              </label>
              <input
                type="date"
                value={normalizedValue}
                onChange={(e) => {
                  const val = normalizePromisedDateYmd(e.target.value);
                  setTextError(false);
                  setTextInput(val ? formatPromisedDateInput(val) : '');
                  onChange(val);
                  setIsOpen(false);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-900 focus:border-amber-500 focus:outline-none"
              />
            </div>

            {/* Direct DD/MM/YYYY input inside popover for cell mode convenience */}
            {variant === 'cell' && (
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold text-slate-500">
                  অথবা টাইপ করুন (দিন/মাস/বছর):
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={textInput}
                    placeholder="২৫/১১/২০২৬"
                    onChange={(e) => {
                      setTextInput(e.target.value);
                      setTextError(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (commitTypedText(textInput)) {
                          setIsOpen(false);
                        }
                      }
                    }}
                    className={`flex-1 rounded-lg border px-2 py-1 text-xs font-mono focus:outline-none ${
                      textError
                        ? 'border-rose-500 bg-rose-50 text-rose-900'
                        : 'border-slate-300 bg-white text-slate-900 focus:border-amber-500'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (commitTypedText(textInput)) {
                        setIsOpen(false);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] cursor-pointer"
                  >
                    ঠিক
                  </button>
                </div>
                {textError && (
                  <p className="text-[10px] text-rose-600 font-semibold">
                    সঠিক তারিখ লিখুন (যেমন 25/11/2026)
                  </p>
                )}
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  if (variant === 'inline') {
    return (
      <div ref={anchorRef} className="relative flex items-center w-full">
        <input
          ref={(el) => {
            innerInputRef.current = el;
            if (inputRefCallback) inputRefCallback(el);
          }}
          type="text"
          disabled={disabled}
          value={textInput}
          placeholder={placeholder}
          title={title || 'পরিশোধের তারিখ (দিন/মাস/বছর) অথবা ক্যালেন্ডার আইকনে ক্লিক করুন'}
          onChange={(e) => {
            const nextVal = e.target.value;
            setTextInput(nextVal);
            setTextError(false);
            const trimmed = nextVal.trim();
            if (!trimmed) {
              if (normalizedValue) onChange(undefined);
              return;
            }
            const english = trimmed.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
            const hasFourDigitYear = /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(english) || /^\d{1,2}[-/.]\d{1,2}[-/.]\d{4}$/.test(english);
            if (hasFourDigitYear) {
              const parsed = parsePromisedDateInput(trimmed);
              if (parsed.valid && parsed.ymd) {
                onChange(parsed.ymd);
              }
            }
          }}
          onBlur={() => {
            if (!textInput.trim()) {
              setTextError(false);
              if (normalizedValue) onChange(undefined);
              return;
            }
            const ok = commitTypedText(textInput);
            if (!ok) {
              // Revert invalid partial input back to previous committed valid value
              setTextInput(normalizedValue ? formatPromisedDateInput(normalizedValue) : '');
              setTextError(false);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && textInput.trim()) {
              commitTypedText(textInput);
            }
            if (onInputKeyDown) onInputKeyDown(e);
          }}
          className={`w-full rounded-lg border pl-2 pr-7 py-1.5 text-[11px] font-mono font-semibold whitespace-nowrap focus:outline-none transition-colors disabled:bg-slate-50 ${
            textError
              ? 'border-rose-500 bg-rose-50 text-rose-900'
              : status === 'overdue'
              ? 'border-rose-300 bg-rose-50/40 text-rose-700 focus:border-rose-500'
              : 'border-slate-300 bg-white text-slate-800 placeholder-slate-400 focus:border-amber-500 focus:ring-1 focus:ring-amber-500'
          }`}
        />
        <button
          type="button"
          disabled={disabled}
          tabIndex={-1}
          onClick={() => setIsOpen((prev) => !prev)}
          className="absolute right-1.5 p-1 text-slate-400 hover:text-amber-700 rounded transition-colors disabled:opacity-40 cursor-pointer"
          title="ক্যালেন্ডার ও দ্রুত তারিখ বাছাই"
        >
          <Calendar className="h-3.5 w-3.5" />
        </button>
        {popoverPortal}
      </div>
    );
  }

  // Cell clickable button variant
  return (
    <div ref={anchorRef} className="inline-flex items-center gap-1 flex-wrap">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        title={title || 'ক্লিক করে পরিশোধের তারিখ দিন বা পরিবর্তন করুন (পিন লাগবে না)'}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-mono whitespace-nowrap transition cursor-pointer disabled:opacity-60 ${
          status === 'overdue'
            ? 'border-rose-300 bg-rose-50 text-rose-700 font-bold hover:bg-rose-100'
            : status === 'today'
            ? 'border-amber-300 bg-amber-50 text-amber-900 font-bold hover:bg-amber-100'
            : normalizedValue
            ? 'border-slate-200 bg-slate-50 text-slate-800 font-semibold hover:bg-slate-100'
            : 'border-dashed border-slate-300 bg-white text-slate-400 hover:text-amber-800 hover:border-amber-300'
        }`}
      >
        <Calendar className="h-3 w-3 shrink-0 opacity-75" />
        <span>{formattedDisplay || 'তারিখ দিন'}</span>
      </button>

      {status === 'overdue' && (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200 text-[9.5px] font-bold whitespace-nowrap">
          মেয়াদ পেরিয়েছে
        </span>
      )}
      {status === 'today' && (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9.5px] font-bold whitespace-nowrap">
          আজ
        </span>
      )}

      {popoverPortal}
    </div>
  );
};

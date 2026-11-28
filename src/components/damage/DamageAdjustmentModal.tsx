import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Scale,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Lock,
  CheckCircle2,
  ArrowRight,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DamageAdjustmentType } from '../../types';
import { toEnglishDigits } from '../../utils/dueUtils';
import { formatDate } from '../../utils/dateUtils';

interface DamageAdjustmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (msg: string) => void;
}

const sanitizeNumericString = (raw: string): string => {
  const en = toEnglishDigits(raw).replace(/,/g, '');
  // Keep digits and at most one decimal point (allow leading minus only if typed? Wait: amounts in delta are positive; target balance could be 0+)
  let result = '';
  let hasDot = false;
  for (let i = 0; i < en.length; i++) {
    const ch = en[i];
    if (ch >= '0' && ch <= '9') {
      result += ch;
    } else if (ch === '.' && !hasDot) {
      hasDot = true;
      result += result === '' ? '0.' : '.';
    }
  }
  return result;
};

const formatCommaNumber = (rawNumeric: string): string => {
  if (!rawNumeric) return '';
  const parts = rawNumeric.split('.');
  const intPart = parts[0];
  const formattedInt = intPart ? Number(intPart).toLocaleString('en-US') : '0';
  if (parts.length > 1) {
    return `${formattedInt}.${parts[1]}`;
  }
  return formattedInt;
};

export const DamageAdjustmentModal: React.FC<DamageAdjustmentModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const {
    db,
    currentDamageBalance,
    todayDateStr,
    addDamageAdjustment,
  } = useApp();
  const currency = db.settings.currency || '৳';

  const [mode, setMode] = useState<'delta' | 'set_balance'>('delta');
  const [direction, setDirection] = useState<'decrease' | 'increase'>('decrease');
  const [deltaInput, setDeltaInput] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [adjType, setAdjType] = useState<DamageAdjustmentType>('sent_to_company');
  const [date, setDate] = useState(todayDateStr || new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const [confirmedLarge, setConfirmedLarge] = useState(false);
  const [confirmedNegative, setConfirmedNegative] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Reset modal form every time it opens
  useEffect(() => {
    if (isOpen) {
      setMode('delta');
      setDirection('decrease');
      setDeltaInput('');
      setTargetInput('');
      setAdjType('sent_to_company');
      setDate(todayDateStr || new Date().toISOString().slice(0, 10));
      setReference('');
      setNote('');
      setPin('');
      setConfirmedLarge(false);
      setConfirmedNegative(false);
      setErrorMessage('');
      setIsSubmitting(false);
    }
  }, [isOpen, todayDateStr]);

  // Adjust default type smoothly when direction changes
  const handleDirectionChange = (nextDir: 'decrease' | 'increase') => {
    setDirection(nextDir);
    setConfirmedNegative(false);
    setConfirmedLarge(false);
    setErrorMessage('');
    if (nextDir === 'decrease') {
      if (adjType === 'correction') {
        setAdjType('sent_to_company');
      }
    } else {
      if (adjType === 'sent_to_company' || adjType === 'company_claim') {
        setAdjType('correction');
      }
    }
  };

  const handleModeChange = (nextMode: 'delta' | 'set_balance') => {
    setMode(nextMode);
    setConfirmedNegative(false);
    setConfirmedLarge(false);
    setErrorMessage('');
    if (nextMode === 'set_balance') {
      setAdjType('correction');
    } else {
      setAdjType(direction === 'decrease' ? 'sent_to_company' : 'correction');
    }
  };

  // Compute diff & resulting balance
  const { diff, nextBalance, isValid, parsedTarget } = useMemo(() => {
    if (mode === 'delta') {
      const cleaned = sanitizeNumericString(deltaInput);
      if (!cleaned || isNaN(Number(cleaned)) || Number(cleaned) <= 0) {
        return {
          diff: 0,
          nextBalance: currentDamageBalance,
          isValid: false,
          parsedTarget: undefined as number | undefined,
        };
      }
      const amt = Math.round(Number(cleaned) * 100) / 100;
      const signedDiff = direction === 'decrease' ? -amt : amt;
      const resulting = Math.round((currentDamageBalance + signedDiff) * 100) / 100;
      return {
        diff: signedDiff,
        nextBalance: resulting,
        isValid: amt > 0,
        parsedTarget: undefined as number | undefined,
      };
    } else {
      const cleaned = sanitizeNumericString(targetInput);
      if (cleaned === '' || isNaN(Number(cleaned))) {
        return {
          diff: 0,
          nextBalance: currentDamageBalance,
          isValid: false,
          parsedTarget: undefined as number | undefined,
        };
      }
      const target = Math.round(Number(cleaned) * 100) / 100;
      const calculatedDiff = Math.round((target - currentDamageBalance) * 100) / 100;
      return {
        diff: calculatedDiff,
        nextBalance: target,
        isValid: calculatedDiff !== 0,
        parsedTarget: target,
      };
    }
  }, [mode, direction, deltaInput, targetInput, currentDamageBalance]);

  const isLargeAdjustment = Math.abs(diff) > 50000;
  const causesNegativeBalance = diff < 0 && nextBalance < 0;

  // Type options filtered/appropriate for direction
  const typeOptions: Array<{ value: DamageAdjustmentType; label: string }> = useMemo(() => {
    if (mode === 'delta' && direction === 'increase') {
      return [
        { value: 'correction', label: 'সংশোধন' },
        { value: 'other', label: 'অন্যান্য' },
      ];
    }
    if (mode === 'set_balance' && diff > 0) {
      return [
        { value: 'correction', label: 'সংশোধন' },
        { value: 'other', label: 'অন্যান্য' },
      ];
    }
    return [
      { value: 'sent_to_company', label: 'কোম্পানিতে পাঠানো' },
      { value: 'company_claim', label: 'ক্লেম/ক্রেডিট পেয়েছি' },
      { value: 'correction', label: 'সংশোধন' },
      { value: 'other', label: 'অন্যান্য' },
    ];
  }, [mode, direction, diff]);

  // Keep adjType valid when typeOptions change
  useEffect(() => {
    if (!typeOptions.some((opt) => opt.value === adjType)) {
      setAdjType(typeOptions[0].value);
    }
  }, [typeOptions, adjType]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!isValid || diff === 0) {
      setErrorMessage('সঠিক সমন্বয় পরিমাণ দিন। শূন্য সমন্বয় সেভ করা যাবে না।');
      return;
    }

    if (isLargeAdjustment && !confirmedLarge) {
      setErrorMessage('৫০,০০০ টাকার বেশি সমন্বয়ের জন্য "আপনি কি নিশ্চিত?" টিক দিন।');
      return;
    }

    if (causesNegativeBalance && !confirmedNegative) {
      setErrorMessage('ব্যালেন্স ঋণাত্মক হবে—নিশ্চিতকরণ বক্সে টিক দিয়ে এগিয়ে যান।');
      return;
    }

    const cleanPin = toEnglishDigits(pin).trim();
    if (!cleanPin || cleanPin.length < 4 || cleanPin.length > 6) {
      setErrorMessage('অনুগ্রহ করে ৪–৬ ডিজিটের নিরাপত্তা পিন দিন।');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = addDamageAdjustment({
        date,
        amount: diff,
        type: adjType,
        mode,
        targetBalance: mode === 'set_balance' ? parsedTarget : undefined,
        reference: reference.trim() || undefined,
        note: note.trim() || undefined,
        pin: cleanPin,
      });

      if (!res.success) {
        setErrorMessage(res.error || 'সমন্বয় সেভ করা যায়নি।');
        setIsSubmitting(false);
        return;
      }

      if (onSuccess) {
        onSuccess('ড্যামেজ সমন্বয় সেভ হয়েছে');
      }
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'ড্যামেজ সমন্বয় সেভ করতে সমস্যা হয়েছে।');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const canSubmit =
    !isSubmitting &&
    isValid &&
    diff !== 0 &&
    toEnglishDigits(pin).trim().length >= 4 &&
    (!isLargeAdjustment || confirmedLarge) &&
    (!causesNegativeBalance || confirmedNegative);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-rose-50 via-amber-50/40 to-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">ড্যামেজ ব্যালেন্স সমন্বয়</h3>
              <p className="text-xs text-slate-500">
                কোম্পানিতে পাঠানো ড্যামেজ বাদ দিন বা ব্যালেন্স ঠিক করুন
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Current Balance Banner */}
        <div className="bg-slate-50 border-b border-slate-200/80 px-5 py-3 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600">
            বর্তমান ড্যামেজ ব্যালেন্স:
          </span>
          <span
            className={`text-base font-black font-mono tabular-nums ${
              currentDamageBalance < 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {currency} {currentDamageBalance.toLocaleString()}
          </span>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => handleModeChange('delta')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition-all cursor-pointer ${
                mode === 'delta'
                  ? 'bg-white text-rose-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingDown className="h-3.5 w-3.5" />
              <span>কমান / বাড়ান</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('set_balance')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition-all cursor-pointer ${
                mode === 'set_balance'
                  ? 'bg-white text-rose-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              <span>ব্যালেন্স ঠিক করুন</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Mode 1: কমান / বাড়ান */}
          {mode === 'delta' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  সমন্বয়ের দিক <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleDirectionChange('decrease')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border p-2.5 text-xs font-bold transition-all cursor-pointer ${
                      direction === 'decrease'
                        ? 'border-rose-500 bg-rose-50/90 text-rose-800 ring-2 ring-rose-500/20'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <TrendingDown className="h-4 w-4 text-rose-600" />
                    <span>কমান (−)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDirectionChange('increase')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border p-2.5 text-xs font-bold transition-all cursor-pointer ${
                      direction === 'increase'
                        ? 'border-emerald-500 bg-emerald-50/90 text-emerald-800 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <TrendingUp className="h-4 w-4 text-emerald-600" />
                    <span>বাড়ান (+)</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  টাকার পরিমাণ <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                    {currency}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={deltaInput}
                    onChange={(e) => {
                      const clean = sanitizeNumericString(e.target.value);
                      setDeltaInput(formatCommaNumber(clean));
                      setConfirmedLarge(false);
                      setConfirmedNegative(false);
                      setErrorMessage('');
                    }}
                    placeholder="যেমন: 20,000"
                    className="w-full rounded-xl border border-slate-300 pl-8 pr-4 py-2.5 text-base font-bold font-mono tabular-nums text-slate-900 focus:border-rose-500 focus:outline-hidden focus:ring-2 focus:ring-rose-500/20"
                    autoFocus
                  />
                </div>
              </div>
            </div>
          )}

          {/* Mode 2: ব্যালেন্স ঠিক করুন */}
          {mode === 'set_balance' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  বাস্তব / লক্ষ্য ড্যামেজ ব্যালেন্স <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                    {currency}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={targetInput}
                    onChange={(e) => {
                      const clean = sanitizeNumericString(e.target.value);
                      setTargetInput(formatCommaNumber(clean));
                      setConfirmedLarge(false);
                      setConfirmedNegative(false);
                      setErrorMessage('');
                    }}
                    placeholder="যেমন: 1,500 বা 0"
                    className="w-full rounded-xl border border-slate-300 pl-8 pr-4 py-2.5 text-base font-bold font-mono tabular-nums text-slate-900 focus:border-rose-500 focus:outline-hidden focus:ring-2 focus:ring-rose-500/20"
                    autoFocus
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  বর্তমান ব্যালেন্স ও আপনার দেওয়া ব্যালেন্সের পার্থক্য অনুযায়ী একটি সমন্বয় এন্ট্রি তৈরি হবে
                </p>
              </div>
            </div>
          )}

          {/* Live Preview Box */}
          {mode === 'set_balance' && targetInput.trim() !== '' && parsedTarget !== undefined && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">বর্তমান ব্যালেন্স:</span>
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {currency} {currentDamageBalance.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">আপনার দেওয়া ব্যালেন্স:</span>
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {currency} {parsedTarget.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1.5 border-t border-slate-200">
                <span className="font-bold text-slate-700">সমন্বয়ের পার্থক্য:</span>
                {diff === 0 ? (
                  <span className="font-mono tabular-nums font-bold text-slate-500">
                    ০ (কোনো পরিবর্তন নেই)
                  </span>
                ) : (
                  <span
                    className={`font-mono tabular-nums font-black ${
                      diff > 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {diff > 0 ? '+' : '−'}
                    {currency} {Math.abs(diff).toLocaleString()}
                  </span>
                )}
              </div>
            </div>
          )}

          {isValid && diff !== 0 && (
            <div
              className={`rounded-xl border p-3 text-xs ${
                diff < 0
                  ? 'border-rose-200 bg-rose-50/70 text-rose-950'
                  : 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-700">আগের ব্যালেন্স → পরের ব্যালেন্স:</span>
                <div className="flex items-center gap-1.5 font-mono tabular-nums font-black text-sm">
                  <span>{currency} {currentDamageBalance.toLocaleString()}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                  <span className={nextBalance < 0 ? 'text-rose-700' : 'text-slate-900'}>
                    {currency} {nextBalance.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Common fields: Type & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                ধরন <span className="text-rose-500">*</span>
              </label>
              <select
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as DamageAdjustmentType)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-rose-500 focus:outline-hidden"
              >
                {typeOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                তারিখ <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono text-slate-800 focus:border-rose-500 focus:outline-hidden"
              />
              <span className="text-[10px] text-slate-500 mt-0.5 block font-mono">
                {formatDate(date)}
              </span>
            </div>
          </div>

          {/* Reference & Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                রেফারেন্স / চালান নং (ঐচ্ছিক)
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="যেমন: CH-1042"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-rose-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                নোট (ঐচ্ছিক)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="যেমন: কোম্পানিতে রিটার্ন..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-rose-500 focus:outline-hidden"
              />
            </div>
          </div>

          {/* Negative balance warning */}
          {causesNegativeBalance && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-950 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-rose-900">
                    ব্যালেন্সের চেয়ে বেশি কমানো হচ্ছে, ব্যালেন্স ঋণাত্মক হবে
                  </p>
                  <p className="text-[11px] text-rose-800 mt-0.5 font-mono tabular-nums">
                    নতুন ব্যালেন্স হবে: {currency} {nextBalance.toLocaleString()}
                  </p>
                </div>
              </div>
              <label className="flex items-center gap-2 pt-1.5 border-t border-rose-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmedNegative}
                  onChange={(e) => {
                    setConfirmedNegative(e.target.checked);
                    setErrorMessage('');
                  }}
                  className="rounded border-rose-400 text-rose-600 focus:ring-rose-500 h-4 w-4"
                />
                <span className="text-xs font-bold text-rose-950">
                  ব্যালেন্স ঋণাত্মক হলেও আমি নিশ্চিত
                </span>
              </label>
            </div>
          )}

          {/* Large Adjustment Warning (> 50,000) */}
          {isLargeAdjustment && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-amber-900">
                    বড় অঙ্কের সমন্বয় ({currency} {Math.abs(diff).toLocaleString()}) — ৫০,০০০ টাকার বেশি!
                  </p>
                  <p className="text-[11px] text-amber-800 mt-0.5">আপনি কি নিশ্চিত?</p>
                </div>
              </div>
              <label className="flex items-center gap-2 pt-1.5 border-t border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmedLarge}
                  onChange={(e) => {
                    setConfirmedLarge(e.target.checked);
                    setErrorMessage('');
                  }}
                  className="rounded border-amber-400 text-amber-600 focus:ring-amber-500 h-4 w-4"
                />
                <span className="text-xs font-bold text-amber-950">
                  আপনি কি নিশ্চিত? (হ্যাঁ, সঠিক)
                </span>
              </label>
            </div>
          )}

          {/* Security PIN */}
          <div>
            <label className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1.5">
              <span className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-slate-500" />
                মালিকের নিরাপত্তা পিন (PIN) <span className="text-rose-500">*</span>
              </span>
              <span className="text-[10px] text-slate-400">৪–৬ ডিজিট</span>
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => {
                setPin(toEnglishDigits(e.target.value));
                setErrorMessage('');
              }}
              placeholder="••••"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono tracking-widest text-slate-900 focus:border-rose-500 focus:outline-hidden"
            />
          </div>

          {/* Inline Error */}
          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs font-bold text-rose-800 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className={`rounded-xl px-5 py-2 text-xs font-bold text-white shadow-xs flex items-center gap-1.5 transition-all ${
                canSubmit
                  ? 'bg-rose-600 hover:bg-rose-700 cursor-pointer'
                  : 'bg-slate-300 text-slate-500 cursor-not-allowed'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{isSubmitting ? 'সংরক্ষণ হচ্ছে...' : 'সমন্বয় সেভ করুন'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

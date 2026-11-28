import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Store, User, MapPin, Search, Hash, X } from 'lucide-react';
import { Customer } from '../../types';
import {
  DueNumberIndexEntry,
  formatCompactDueNumber,
  formatCustomerFullDisplayName,
  formatShortDueNumber,
  searchCustomersAndDues,
} from '../../utils/dueUtils';
import { formatDate, toBengaliDigits } from '../../utils/dateUtils';

interface CustomerAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onSelectCustomer: (customer: Customer) => void;
  customers: Customer[];
  dueIndex?: DueNumberIndexEntry[];
  onSelectDueNumberMatch?: (entry: DueNumberIndexEntry) => void;
  excludePaidDues?: boolean;
  allowNewCustomerHint?: boolean;
  foundFromDueNo?: string;
  onClearFoundFromDueNo?: () => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  currency?: string;
  selectedCustomer?: Customer | null;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  inputRefCallback?: (el: HTMLInputElement | null) => void;
}

type NavigableSuggestion =
  | { kind: 'customer'; customer: Customer }
  | { kind: 'due'; entry: DueNumberIndexEntry };

export const CustomerAutocomplete: React.FC<CustomerAutocompleteProps> = ({
  value,
  onChange,
  onSelectCustomer,
  customers,
  dueIndex,
  onSelectDueNumberMatch,
  excludePaidDues = false,
  allowNewCustomerHint = true,
  foundFromDueNo,
  onClearFoundFromDueNo,
  placeholder = 'দোকানের নাম / ব্যক্তির নাম / বাকি নং...',
  disabled = false,
  className = '',
  currency = '৳',
  selectedCustomer,
  onKeyDown,
  inputRefCallback,
}) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);

  const query = value.trim().toLowerCase();

  const { customerMatches, dueMatches, paidDueMatches } = useMemo(() => {
    if (!query) {
      return { customerMatches: [], dueMatches: [], paidDueMatches: [] };
    }
    return searchCustomersAndDues(value, customers, dueIndex || [], {
      excludePaidDues,
      customerLimit: 10,
      dueLimit: 8,
    });
  }, [value, query, customers, dueIndex, excludePaidDues]);

  const navigableItems: NavigableSuggestion[] = useMemo(() => {
    const list: NavigableSuggestion[] = [];
    for (const customer of customerMatches) {
      list.push({ kind: 'customer', customer });
    }
    for (const entry of dueMatches) {
      list.push({ kind: 'due', entry });
    }
    return list;
  }, [customerMatches, dueMatches]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [query]);

  // Ensure keyboard-highlighted item stays visible inside scrollable dropdown
  useEffect(() => {
    if (!isOpen || navigableItems.length === 0) return;
    const el = optionRefs.current[highlightedIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex, isOpen, navigableItems.length]);

  // Handle outside click to close dropdown
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleSelectCustomer = (customer: Customer) => {
    onChange(customer.shopName || customer.name);
    onSelectCustomer(customer);
    setIsOpen(false);
  };

  const handleSelectDueMatch = (entry: DueNumberIndexEntry) => {
    onChange(entry.customer.shopName || entry.customer.name);
    if (onSelectDueNumberMatch) {
      onSelectDueNumberMatch(entry);
    } else {
      onSelectCustomer(entry.customer);
    }
    setIsOpen(false);
  };

  const handleSelectNavigable = (item: NavigableSuggestion) => {
    if (item.kind === 'customer') {
      handleSelectCustomer(item.customer);
    } else {
      handleSelectDueMatch(item.entry);
    }
  };

  const showPaidNotice = excludePaidDues && dueMatches.length === 0 && paidDueMatches.length > 0;
  const hasDropdownContent = navigableItems.length > 0 || showPaidNotice;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (isOpen && navigableItems.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % navigableItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex(
          (prev) => (prev - 1 + navigableItems.length) % navigableItems.length
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        if (navigableItems[highlightedIndex]) {
          e.preventDefault();
          handleSelectNavigable(navigableItems[highlightedIndex]);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
        return;
      }
    } else if (e.key === 'ArrowDown' && hasDropdownContent) {
      e.preventDefault();
      setIsOpen(true);
      return;
    }

    if (onKeyDown) {
      onKeyDown(e);
    }
  };

  const hasBothGroups = customerMatches.length > 0 && dueMatches.length > 0;
  const dueOffset = customerMatches.length;

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative">
        <input
          ref={(el) => {
            (inputRef as any).current = el;
            if (inputRefCallback) inputRefCallback(el);
          }}
          type="text"
          disabled={disabled}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => {
            if (query.length > 0 && hasDropdownContent) {
              setIsOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 focus:outline-none disabled:bg-slate-50 transition-colors ${className}`}
        />
        {selectedCustomer && (
          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 pointer-events-none">
            বাকি: {currency} {selectedCustomer.currentDue.toLocaleString()}
          </span>
        )}
      </div>

      {/* Tiny removable hint chip when customer was found via due number search */}
      {foundFromDueNo && (
        <div className="mt-1 flex items-center pl-0.5">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 text-[10px] font-semibold font-bengali">
            <Hash className="h-2.5 w-2.5 text-sky-600 shrink-0" />
            <span>বাকি নং {formatShortDueNumber(foundFromDueNo)} থেকে পাওয়া</span>
            {!disabled && onClearFoundFromDueNo && (
              <button
                type="button"
                onClick={onClearFoundFromDueNo}
                className="ml-0.5 text-sky-500 hover:text-sky-900 cursor-pointer"
                title="হিন্ট সরান"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            )}
          </span>
        </div>
      )}

      {/* Autocomplete Dropdown */}
      {isOpen && hasDropdownContent && !disabled && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl py-1 text-xs">
          {/* Group 1: Customers */}
          {customerMatches.length > 0 && (
            <div>
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50 border-b border-slate-100 flex items-center justify-between sticky top-0 z-10">
                <span>কাস্টমার ({toBengaliDigits(customerMatches.length)})</span>
                {!hasBothGroups && (
                  <span className="text-[9px] font-normal lowercase text-slate-400">
                    ↑↓ নেভিগেশন | Enter/Tab নির্বাচন
                  </span>
                )}
              </div>

              {customerMatches.map((customer, idx) => {
                const isHighlighted = idx === highlightedIndex;
                return (
                  <div
                    key={customer.id}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectCustomer(customer);
                    }}
                    className={`px-3 py-2 cursor-pointer transition-colors border-b border-slate-50 last:border-0 ${
                      isHighlighted
                        ? 'bg-amber-50/90 text-slate-900'
                        : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Store
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isHighlighted ? 'text-amber-600' : 'text-slate-400'
                          }`}
                        />
                        <span className="font-bold text-xs truncate text-slate-900">
                          {customer.shopName}
                        </span>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="font-mono font-bold text-[11px] text-amber-800 bg-amber-100/70 border border-amber-200 px-1.5 py-0.5 rounded">
                          বাকি: {currency} {customer.currentDue.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 mt-0.5 text-[11px] text-slate-500 pl-5">
                      <span className="flex items-center gap-1 truncate">
                        <User className="h-3 w-3 text-slate-400" />
                        {customer.name}
                      </span>
                      {customer.address && (
                        <span className="flex items-center gap-1 truncate text-slate-400">
                          <MapPin className="h-2.5 w-2.5 text-slate-300" />
                          {customer.address}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Group 2: Due Numbers ("বাকি নং") */}
          {dueMatches.length > 0 && (
            <div>
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-sky-700 bg-sky-50/90 border-y border-sky-100 flex items-center justify-between sticky top-0 z-10">
                <span>বাকি নং ({toBengaliDigits(dueMatches.length)})</span>
                <span className="text-[9px] font-normal lowercase text-sky-600">
                  ↑↓ নেভিগেশন | Enter/Tab নির্বাচন
                </span>
              </div>

              {dueMatches.map((entry, idx) => {
                const flatIdx = dueOffset + idx;
                const isHighlighted = flatIdx === highlightedIndex;
                const fullName = formatCustomerFullDisplayName(entry.customer);
                return (
                  <div
                    key={`${entry.id}-${entry.normalizedDueNo}`}
                    ref={(el) => {
                      optionRefs.current[flatIdx] = el;
                    }}
                    onMouseEnter={() => setHighlightedIndex(flatIdx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectDueMatch(entry);
                    }}
                    className={`px-3 py-2 cursor-pointer transition-colors border-b border-slate-50 last:border-0 ${
                      isHighlighted
                        ? 'bg-sky-50 text-slate-900'
                        : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono font-bold text-[10px]">
                          #{excludePaidDues ? formatCompactDueNumber(entry.rawDueNo) : entry.shortDueNo}
                        </span>
                        <span className="font-bold text-xs text-slate-900 truncate">
                          {fullName}
                        </span>
                      </div>
                      <div className="shrink-0 text-right flex items-center gap-1.5">
                        {entry.date && (
                          <span className="text-[10px] font-mono text-slate-500">
                            {formatDate(entry.date)}
                          </span>
                        )}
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
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Non-selectable paid-due notice when owner types a paid due number */}
          {showPaidNotice && (
            <div
              onMouseDown={(e) => e.preventDefault()}
              className="px-3 py-2 bg-slate-50 text-slate-500 text-xs flex items-center justify-between gap-2 cursor-default select-none border-t border-slate-100"
            >
              <span className="font-medium">
                বাকি নং {formatCompactDueNumber(paidDueMatches[0].rawDueNo)} পরিশোধিত হয়ে গেছে
              </span>
              <span className="text-[11px] text-slate-400 truncate max-w-[45%]">
                {formatCustomerFullDisplayName(paidDueMatches[0].customer)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* No match found indicator */}
      {isOpen && query.length >= 2 && !hasDropdownContent && !disabled && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 rounded-xl border border-slate-200 bg-white shadow-xl p-3 text-xs text-slate-600">
          <div className="flex items-center gap-2 text-slate-500">
            <Search className="h-4 w-4 text-slate-400 shrink-0" />
            {allowNewCustomerHint ? (
              <span>
                কোন কাস্টমার বা বাকি নং মিলেনি। সেভ করলে এটি <strong>নতুন কাস্টমার</strong> হিসেবে স্বয়ংক্রিয়ভাবে যুক্ত হবে।
              </span>
            ) : (
              <span>কোনো বকেয়া কাস্টমার বা বাকি নং মিলেনি।</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

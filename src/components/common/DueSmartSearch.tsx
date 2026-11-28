import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, Store, Phone, ChevronRight, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Customer } from '../../types';
import {
  buildDueNumberSearchIndex,
  DueNumberIndexEntry,
  formatCompactDueNumber,
  formatCustomerFullDisplayName,
  searchCustomersAndDues,
} from '../../utils/dueUtils';
import { formatDate, toBengaliDigits } from '../../utils/dateUtils';

export interface DueSearchResultItem {
  customer: Customer;
  dueNo?: string;
  dueId?: string;
  totalDue: number;
}

interface DueSmartSearchProps {
  placeholder?: string;
  onSelectRecord: (record: DueSearchResultItem) => void;
  dueIndex?: DueNumberIndexEntry[];
  disabled?: boolean;
}

export const DueSmartSearch: React.FC<DueSmartSearchProps> = ({
  placeholder = 'দোকান/কাস্টমার নাম, ফোন নম্বর বা বাকি নম্বর দিয়ে খুঁজুন...',
  onSelectRecord,
  dueIndex: externalDueIndex,
  disabled = false,
}) => {
  const { db } = useApp();
  const currency = db.settings.currency || '৳';

  const [query, setQuery] = useState<string>('');
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const resolvedDueIndex = useMemo(
    () => externalDueIndex || buildDueNumberSearchIndex(db),
    [externalDueIndex, db]
  );

  const { customerMatches, dueMatches, paidDueMatches } = useMemo(() => {
    if (!query.trim()) {
      return { customerMatches: [], dueMatches: [], paidDueMatches: [] };
    }
    return searchCustomersAndDues(query, db.customers, resolvedDueIndex, {
      excludePaidDues: true,
      excludeInactiveCustomers: true,
      customerLimit: 10,
      dueLimit: 8,
    });
  }, [query, db.customers, resolvedDueIndex]);

  const sortedCustomers = useMemo(() => {
    return [...customerMatches].sort((a, b) => {
      const aDue = Number(a.currentDue) || 0;
      const bDue = Number(b.currentDue) || 0;
      if (aDue > 0 && bDue <= 0) return -1;
      if (aDue <= 0 && bDue > 0) return 1;
      return bDue - aDue;
    });
  }, [customerMatches]);

  const showPaidNotice = dueMatches.length === 0 && paidDueMatches.length > 0;
  const totalCount = sortedCustomers.length + dueMatches.length;

  const handleSelectCustomer = (customer: Customer) => {
    onSelectRecord({
      customer,
      totalDue: Number(customer.currentDue) || 0,
    });
    setQuery('');
    setIsOpen(false);
  };

  const handleSelectDue = (entry: DueNumberIndexEntry) => {
    onSelectRecord({
      customer: entry.customer,
      dueNo: entry.rawDueNo,
      dueId: entry.dueId || entry.id,
      totalDue: entry.remainingAmount > 0 ? entry.remainingAmount : entry.customer.currentDue || 0,
    });
    setQuery('');
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-emerald-700 pointer-events-none" />
        <input
          type="text"
          disabled={disabled}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => {
            if (query.trim()) setIsOpen(true);
          }}
          placeholder={placeholder}
          className="w-full rounded-xl border border-emerald-300 bg-emerald-50/40 pl-9 pr-8 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none transition shadow-2xs"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setIsOpen(false);
            }}
            className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Results Dropdown */}
      {isOpen && query.trim().length > 0 && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl animate-in fade-in zoom-in-95 duration-100">
          {sortedCustomers.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50 rounded-t-lg border-b border-slate-100 flex items-center justify-between">
                <span>কাস্টমার ({toBengaliDigits(sortedCustomers.length)})</span>
                <span>{toBengaliDigits(totalCount)} টি পাওয়া গেছে</span>
              </div>
              <div className="divide-y divide-slate-100">
                {sortedCustomers.map((customer) => {
                  const totalDue = Number(customer.currentDue) || 0;
                  const hasDue = totalDue > 0;
                  return (
                    <button
                      key={customer.id}
                      type="button"
                      onClick={() => handleSelectCustomer(customer)}
                      className="w-full text-left p-2.5 hover:bg-emerald-50/80 rounded-lg transition-colors flex items-center justify-between gap-3 group cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs truncate">
                          <Store className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                          <span className="truncate">{customer.shopName}</span>
                          <span className="text-[11px] font-normal text-slate-500">
                            ({customer.name})
                          </span>
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-500">
                          <span className="flex items-center gap-1">
                            <Phone className="h-3 w-3 text-slate-400" />
                            <span className="font-mono">{customer.phone}</span>
                          </span>
                          {customer.address && (
                            <span className="truncate text-slate-400">{customer.address}</span>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0 flex items-center gap-2">
                        <div>
                          <span className={`text-xs font-bold font-mono block ${hasDue ? 'text-rose-700' : 'text-slate-500'}`}>
                            {currency} {totalDue.toLocaleString()}
                          </span>
                          <span className="text-[10px] text-slate-400 block">
                            {hasDue ? 'মোট বাকি' : 'বকেয়া নেই'}
                          </span>
                        </div>
                        <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-emerald-700 transition-colors" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {dueMatches.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-sky-700 bg-sky-50/90 border-y border-sky-100 flex items-center justify-between">
                <span>বাকি নং ({toBengaliDigits(dueMatches.length)})</span>
              </div>
              <div className="divide-y divide-slate-100">
                {dueMatches.map((entry) => (
                  <button
                    key={`${entry.id}-${entry.normalizedDueNo}`}
                    type="button"
                    onClick={() => handleSelectDue(entry)}
                    className="w-full text-left p-2.5 hover:bg-sky-50/80 rounded-lg transition-colors flex items-center justify-between gap-2 group cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono font-bold text-[10px]">
                        #{formatCompactDueNumber(entry.rawDueNo)}
                      </span>
                      <span className="font-bold text-xs text-slate-900 truncate">
                        {formatCustomerFullDisplayName(entry.customer)}
                      </span>
                    </div>
                    <div className="shrink-0 flex items-center gap-1.5">
                      {entry.date && (
                        <span className="text-[10px] font-mono text-slate-500">
                          {formatDate(entry.date)}
                        </span>
                      )}
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-mono font-bold text-[10.5px]">
                        এখনো বাকি {currency}{toBengaliDigits(entry.remainingAmount.toLocaleString())}
                      </span>
                      <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-sky-700 transition-colors" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {showPaidNotice && (
            <div className="px-3 py-2 bg-slate-50 text-slate-500 text-xs flex items-center justify-between gap-2 rounded-lg select-none">
              <span className="font-medium">
                বাকি নং {formatCompactDueNumber(paidDueMatches[0].rawDueNo)} পরিশোধিত হয়ে গেছে
              </span>
              <span className="text-[11px] text-slate-400 truncate max-w-[45%]">
                {formatCustomerFullDisplayName(paidDueMatches[0].customer)}
              </span>
            </div>
          )}

          {totalCount === 0 && !showPaidNotice && (
            <div className="py-6 text-center text-xs text-slate-400">
              "{query}" দিয়ে কোনো দোকান, ফোন নম্বর বা বাকি রেকর্ড পাওয়া যায়নি
            </div>
          )}
        </div>
      )}
    </div>
  );
};

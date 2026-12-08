import React, { createContext, useContext, useEffect, useMemo, useState, useRef } from 'react';
import {
  AppDatabase,
  BusinessSettings,
  Customer,
  CustomerLedgerEntry,
  DailyAccountItem,
  DailyAccountSheet,
  Expense,
  LessEntry,
  LessSettlement,
  Payment,
  Product,
  Sale,
  SaleItem,
  SalesRepresentative,
  DeliveryRepresentative,
  StockTransaction,
  User,
  DOPayment,
  DueNumberAuditEntry,
  CashAdjustment,
  DamageAdjustment,
  DamageAdjustmentType,
  DailyDueEntry,
  DueMessageRecord,
  SavedRecipient,
} from '../types';
import { StorageService, DEFAULT_ROUTES } from '../services/storage';
import {
  sanitizeDueNumberInput,
  normalizeDueNumber,
  findDueNumberDuplicate,
  getNextFreeAutomaticDueNumber,
  toEnglishDigits,
} from '../utils/dueUtils';
import {
  ExpenseDuplicateReport,
  detectDuplicateExpenses,
  cleanupDuplicateExpenses,
} from '../services/expenseCleanupService';
import { migrateDueMessageTemplate } from '../utils/shareUtils';
import {
  getTotalDailyDamageValue,
  getTotalActiveDamageAdjustment,
} from '../utils/damageUtils';

export interface UnsavedChangesGuard {
  hasUnsavedChanges: () => boolean;
  save: () => Promise<boolean>;
  discard: () => void;
}

interface AppContextType {
  db: AppDatabase;
  currentUser: User;
  setCurrentUser: (user: User) => void;
  switchUserRole: (username: string, pin: string) => boolean;
  switchUser: (idOrUsername: string, pin: string) => boolean;
  isInitialized: boolean;
  refreshFromStorage: () => void;
  isLoggedIn: boolean;
  login: (userIdOrUsername: string, pin: string) => boolean;
  logout: () => void;

  // Business Actions
  addSale: (saleInput: {
    date: string;
    customerId: string;
    srId: string;
    items: {
      productId: string;
      quantity: number;
      returnQuantity: number;
      rate?: number;
      discount: number;
    }[];
    overallDiscount?: number;
    paymentReceived: number;
    paymentMethod?: 'cash' | 'bank' | 'mobile_banking' | 'other';
    note?: string;
  }) => Sale;
  voidSale: (saleId: string, reason: string) => boolean;

  addPayment: (paymentInput: {
    date: string;
    customerId: string;
    amount: number;
    paymentMethod: 'cash' | 'bank' | 'mobile_banking' | 'other';
    receivedBy?: string;
    srId?: string;
    note?: string;
  }) => Payment;
  voidPayment: (paymentId: string, reason: string) => boolean;

  recordCustomerDue: (input: {
    dueNo?: string;
    counterUsed?: number;
    customerId?: string;
    customerName: string;
    shopName?: string;
    address?: string;
    phone?: string;
    amount: number;
    date: string;
    routeOrVan?: string;
    note?: string;
    promisedDate?: string;
  }) => { customer: Customer; dueNo: string; ledgerEntry: CustomerLedgerEntry };
  recordDueCollection: (input: {
    dueId?: string;
    dueNo?: string;
    customerId: string;
    amount: number;
    date: string;
    receivedBy?: string;
    note?: string;
    source?: string;
  }) => Payment;

  addCustomer: (customerInput: Omit<Customer, 'id' | 'currentDue' | 'createdAt' | 'updatedAt'>) => Customer;
  updateCustomer: (customer: Customer) => void;
  updateCustomerWithCorrection: (
    customer: Customer,
    moneyCorrection?: {
      newOpeningBalance: number;
      reason?: string;
      pin: string;
    }
  ) => void;
  editDueLedgerEntry: (input: {
    entryId: string;
    date: string;
    amount: number;
    route?: string;
    note?: string;
    reason?: string;
    pin: string;
  }) => void;
  deleteCustomer: (customerId: string) => void;

  // Less Tracking (Owner Advances for Business)
  addLessEntry: (input: { date: string; description: string; amount: number; status?: 'pending' | 'reimbursed'; note?: string; reimbursedDate?: string }) => LessEntry;
  updateLessStatus: (id: string, status: 'pending' | 'reimbursed', reimbursedDate?: string) => void;
  deleteLessEntry: (id: string) => void;
  addLessSettlement: (input: { date: string; amount: number; note?: string }) => LessSettlement;
  deleteLessSettlement: (id: string) => void;
  resetLessAccount: () => void;

  // Due Entry Actions (Settlement / Void with trace & Due Number edit)
  settleDueEntry: (referenceId: string, note?: string) => void;
  voidDueEntry: (referenceId: string, note?: string) => void;
  updateDueNumber: (
    target: { ledgerId?: string; oldDueNo: string; sheetId?: string },
    newDueNo: string,
    reason?: string
  ) => { success: boolean; error?: string };
  updateDuePromisedDate: (
    target: {
      ledgerId?: string;
      dueId?: string;
      dueRowId?: string;
      dueNo?: string;
      customerId?: string;
      sheetId?: string;
    },
    newPromisedDate: string | undefined,
    reason?: string
  ) => { success: boolean; error?: string };
  updateCustomerDueNumbers: (
    customerId: string,
    updates: Array<{
      ledgerId?: string;
      oldDueNo: string;
      newDueNo: string;
      oldDate?: string;
      newDate?: string;
      oldPromisedDate?: string;
      newPromisedDate?: string;
    }>,
    reason?: string
  ) => { success: boolean; updatedCount: number; error?: string };
  addDueMessageRecord: (record: Omit<DueMessageRecord, 'id' | 'createdAt'>) => DueMessageRecord;
  addSavedRecipient: (input: Omit<SavedRecipient, 'id' | 'createdAt'>) => SavedRecipient;
  updateSavedRecipient: (recipient: SavedRecipient) => void;
  deleteSavedRecipient: (id: string) => void;

  addProduct: (productInput: Omit<Product, 'id' | 'currentStock' | 'createdAt'>) => Product;
  updateProduct: (product: Product) => void;
  deleteProduct: (productId: string) => void;

  addStockInward: (productId: string, quantity: number, note: string) => void;
  addStockDamage: (productId: string, quantity: number, note: string) => void;
  adjustStock: (input: { productId: string; quantity: number; type: 'in' | 'out'; reason: string; date: string }) => void;
  deleteStockEntry: (productId: string) => void;

  addExpense: (expenseInput: Omit<Expense, 'id' | 'createdAt' | 'status'>) => Expense;
  voidExpense: (expenseId: string, reason: string) => void;
  deleteExpense: (expenseId: string) => void;

  // Daily Accounting Sheet Actions (Core Workflow)
  saveDailySheet: (
    sheetInput: Omit<DailyAccountSheet, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'> & { id?: string },
    updateStock?: boolean
  ) => DailyAccountSheet;
  updateDailySheetTableLocks: (
    sheetId: string,
    isSalesTableLocked: boolean,
    isDamageTableLocked: boolean
  ) => void;
  deleteDailySheet: (sheetId: string) => void;
  getDailySheetByDate: (date: string) => DailyAccountSheet | undefined;

  addSR: (srInput: Omit<SalesRepresentative, 'id' | 'createdAt'>) => SalesRepresentative;
  addSalesRepresentative: (srInput: Omit<SalesRepresentative, 'id' | 'createdAt'>) => SalesRepresentative;
  updateSalesRepresentative: (sr: SalesRepresentative) => void;
  addDSR: (dsrInput: Omit<DeliveryRepresentative, 'id' | 'createdAt'>) => DeliveryRepresentative;
  updateDSR: (dsr: DeliveryRepresentative) => void;
  deleteDSR: (dsrId: string) => void;
  updateSettings: (settings: BusinessSettings) => void;
  addRoute: (routeName: string) => void;
  updateRoute: (oldName: string, newName: string) => void;
  deleteRoute: (routeName: string) => void;

  // D.O. Payments (Payments to Company)
  addDOPayment: (input: { date: string; amount: number; note?: string }) => DOPayment;
  updateDOPayment: (id: string, input: { date: string; amount: number; note?: string }) => void;
  deleteDOPayment: (id: string, reason?: string) => void;

  // Cash Adjustments (হাতে নগদ ক্যাশ সমন্বয়)
  cashAdjustments: CashAdjustment[];
  rawCashBalance: number;
  totalCashAdjustment: number;
  addCashAdjustment: (input: {
    date: string;
    amount: number;
    type: 'set-to-actual' | 'increase' | 'decrease';
    targetAmount?: number;
    cashBefore: number;
    cashAfter: number;
    note?: string;
  }) => CashAdjustment;
  voidCashAdjustment: (id: string, reason: string, pin: string) => { success: boolean; error?: string };

  // Damage Adjustments (ড্যামেজ হিসাব সমন্বয়)
  damageAdjustments: DamageAdjustment[];
  totalDailyDamage: number;
  totalDamageAdjustment: number;
  currentDamageBalance: number;
  addDamageAdjustment: (input: {
    date: string;
    amount: number;
    type: DamageAdjustmentType;
    mode?: 'delta' | 'set_balance';
    targetBalance?: number;
    reference?: string;
    note?: string;
    pin: string;
  }) => { success: boolean; adjustment?: DamageAdjustment; error?: string };
  voidDamageAdjustment: (id: string, reason: string, pin: string) => { success: boolean; error?: string };

  // Summary Product Order
  updateSummaryProductOrder: (order: string[]) => void;

  resetToDemoData: () => void;
  resetToBlankData: () => void;
  importDatabase: (importedDb: AppDatabase) => void;

  // Computations
  todaySales: number;
  todayCollection: number;
  todayNewDue: number;
  totalOutstandingDue: number;
  todayExpense: number;
  todayLessAmount: number;
  totalOutstandingLess: number;
  totalAllTimeLess: number;
  cashBalance: number;
  todayDOPaymentTotal: number;
  todayDateStr: string;
  customersWithDue: Customer[];
  duplicateExpenseReport: ExpenseDuplicateReport;
  cleanDuplicateExpenses: (enteredPin: string) => { success: boolean; message: string; count: number; amount: number };

  // Unsaved Changes Navigation Protection
  registerUnsavedChangesGuard: (guard: UnsavedChangesGuard | null) => void;
  confirmNavigation: (action: () => void) => void;
  isUnsavedChangesModalOpen: boolean;
  onSaveAndLeaveModal: () => Promise<void>;
  onLeaveWithoutSavingModal: () => void;
  onStayModal: () => void;
  isSavingAndLeaving: boolean;
  globalToast: string | null;
  setGlobalToast: (msg: string | null) => void;
}

const AppContext = createContext<AppContextType | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<AppDatabase>(() => StorageService.loadDatabase());
  const [currentUser, setCurrentUser] = useState<User>(() => {
    return db.users.find((u) => u.role === 'owner') || db.users[0];
  });

  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    try {
      const stored = sessionStorage.getItem('mm_traders_session_active');
      if (stored === 'false') return false;
      return true;
    } catch {
      return true;
    }
  });

  // Unsaved changes navigation guard state
  const unsavedGuardRef = useRef<UnsavedChangesGuard | null>(null);
  const pendingNavActionRef = useRef<(() => void) | null>(null);
  const [isUnsavedChangesModalOpen, setIsUnsavedChangesModalOpen] = useState<boolean>(false);
  const [isSavingAndLeaving, setIsSavingAndLeaving] = useState<boolean>(false);

  // Global Toast Notification State
  const [globalToast, setGlobalToast] = useState<string | null>(null);

  useEffect(() => {
    if (globalToast) {
      const timer = setTimeout(() => {
        setGlobalToast(null);
      }, 4500);
      return () => clearTimeout(timer);
    }
  }, [globalToast]);

  // Migration for due message template:
  // - If saved template has old default greeting (e.g. contains 'আসসালামু আলাইকুম'),
  //   updates first line to 'সম্মানিত {নাম},'
  // - If owner edited custom template, leaves text unchanged and only updates default
  // - Shows one-time toast "মেসেজ টেমপ্লেট আপডেট হয়েছে"
  useEffect(() => {
    const savedTemplate = db.settings?.dueMessageTemplate;
    const { updatedTemplate, wasMigrated } = migrateDueMessageTemplate(savedTemplate);

    const migrationKey = 'mm_traders_due_template_migrated_v2';
    const alreadyMigrated = localStorage.getItem(migrationKey) === 'true';

    if (wasMigrated && (!alreadyMigrated || updatedTemplate !== savedTemplate)) {
      updateDb({
        ...db,
        settings: {
          ...db.settings,
          dueMessageTemplate: updatedTemplate,
        },
      });
      localStorage.setItem(migrationKey, 'true');
      setGlobalToast('মেসেজ টেমপ্লেট আপডেট হয়েছে');
    }
  }, []);

  const registerUnsavedChangesGuard = (guard: UnsavedChangesGuard | null) => {
    unsavedGuardRef.current = guard;
  };

  const confirmNavigation = (action: () => void) => {
    if (unsavedGuardRef.current && unsavedGuardRef.current.hasUnsavedChanges()) {
      pendingNavActionRef.current = action;
      setIsUnsavedChangesModalOpen(true);
    } else {
      action();
    }
  };

  const onSaveAndLeaveModal = async () => {
    if (!unsavedGuardRef.current) {
      setIsUnsavedChangesModalOpen(false);
      const action = pendingNavActionRef.current;
      pendingNavActionRef.current = null;
      if (action) action();
      return;
    }
    setIsSavingAndLeaving(true);
    try {
      const success = await unsavedGuardRef.current.save();
      if (success) {
        setIsUnsavedChangesModalOpen(false);
        const action = pendingNavActionRef.current;
        pendingNavActionRef.current = null;
        if (action) action();
      } else {
        // Save failed, stay on page so owner can fix errors
        setIsUnsavedChangesModalOpen(false);
        pendingNavActionRef.current = null;
      }
    } catch (e) {
      console.error('Error saving before leaving:', e);
      setIsUnsavedChangesModalOpen(false);
      pendingNavActionRef.current = null;
    } finally {
      setIsSavingAndLeaving(false);
    }
  };

  const onLeaveWithoutSavingModal = () => {
    if (unsavedGuardRef.current) {
      unsavedGuardRef.current.discard();
    }
    setIsUnsavedChangesModalOpen(false);
    const action = pendingNavActionRef.current;
    pendingNavActionRef.current = null;
    if (action) action();
  };

  const onStayModal = () => {
    setIsUnsavedChangesModalOpen(false);
    pendingNavActionRef.current = null;
  };

  const rawLogout = () => {
    unsavedGuardRef.current = null;
    pendingNavActionRef.current = null;
    setIsUnsavedChangesModalOpen(false);
    setIsLoggedIn(false);
    try {
      sessionStorage.setItem('mm_traders_session_active', 'false');
    } catch (e) {
      console.error(e);
    }
  };

  const logout = () => {
    confirmNavigation(() => {
      rawLogout();
    });
  };

  const login = (userIdOrUsername: string, pin: string): boolean => {
    const found = db.users.find(
      (u) =>
        u.id.toLowerCase() === userIdOrUsername.toLowerCase() ||
        u.username.toLowerCase() === userIdOrUsername.toLowerCase()
    );
    if (!found) return false;

    const validPins: string[] = [];
    if (found.pin) validPins.push(found.pin);
    if (found.role === 'owner') {
      if (db.settings.securityPin) validPins.push(db.settings.securityPin);
      if ((db.settings as any).ownerPin) validPins.push((db.settings as any).ownerPin);
    }
    if (validPins.length === 0) validPins.push('1234');

    if (validPins.includes(pin.trim())) {
      setCurrentUser(found);
      setIsLoggedIn(true);
      try {
        sessionStorage.setItem('mm_traders_session_active', 'true');
        sessionStorage.setItem('mm_traders_last_user_id', found.id);
      } catch (e) {
        console.error(e);
      }
      return true;
    }
    return false;
  };

  const todayDateStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Save to persistence on db changes
  const updateDb = (newDb: AppDatabase) => {
    setDb(newDb);
    StorageService.saveDatabase(newDb);
  };

  // Auto-sync any existing daily sheets that have marketExpense > 0 into db.expenses
  useEffect(() => {
    if (!db.dailySheets || db.dailySheets.length === 0) return;

    let hasChanges = false;
    let syncedExpenses = [...(db.expenses || [])];

    db.dailySheets.forEach((sheet) => {
      const expenseAmt = Number(sheet.marketExpense) || 0;
      const expenseId = `exp-sheet-${sheet.id}`;
      const existingIdx = syncedExpenses.findIndex(
        (e) => e.sheetId === sheet.id || e.id === expenseId
      );

      if (expenseAmt > 0) {
        if (existingIdx === -1) {
          hasChanges = true;
          syncedExpenses.push({
            id: expenseId,
            sheetId: sheet.id,
            referenceId: sheet.sheetNo || sheet.id,
            routeOrSr: `${sheet.routeOrVan || ''}${sheet.srName ? ` / SR: ${sheet.srName}` : ''}`,
            date: sheet.date,
            category: 'মার্কেট খরচ (Daily হিসাব)',
            amount: expenseAmt,
            description: `Daily হিসাব খরচ #${sheet.sheetNo || ''}${sheet.routeOrVan ? ` (রুট: ${sheet.routeOrVan})` : ''}${sheet.srName ? ` [SR: ${sheet.srName}]` : ''}`,
            paidFrom: 'cash',
            note: 'Daily হিসাব থেকে স্বয়ংক্রিয় এন্ট্রি',
            status: 'completed',
            createdAt: sheet.createdAt || new Date().toISOString(),
            createdBy: sheet.createdBy || 'Daily হিসাব',
          });
        }
      }
    });

    if (hasChanges) {
      updateDb({
        ...db,
        expenses: syncedExpenses,
      });
    }
  }, []);

  const switchUserRole = (username: string, pin: string): boolean => {
    const found = db.users.find((u) => u.username.toLowerCase() === username.toLowerCase());
    if (found && (!found.pin || found.pin === pin)) {
      setCurrentUser(found);
      return true;
    }
    return false;
  };

  // 1. ADD SALE
  const addSale = (input: {
    date: string;
    customerId: string;
    srId: string;
    items: {
      productId: string;
      quantity: number;
      returnQuantity: number;
      rate?: number;
      discount: number;
    }[];
    overallDiscount?: number;
    paymentReceived: number;
    paymentMethod?: 'cash' | 'bank' | 'mobile_banking' | 'other';
    note?: string;
  }): Sale => {
    const customer = db.customers.find((c) => c.id === input.customerId);
    if (!customer) throw new Error('Customer not found');

    const sr = db.salesRepresentatives.find((s) => s.id === input.srId);
    const srName = sr ? sr.name : currentUser.name;

    // Sequence for memo number
    const dateCompact = input.date.replace(/-/g, '');
    const todaysCount = db.sales.filter((s) => s.date === input.date).length + 1;
    const memoNo = `MEMO-${dateCompact}-${String(todaysCount).padStart(3, '0')}`;
    const saleId = `sale-${Date.now()}`;

    // Process items
    let totalProductAmount = 0;
    let totalItemsDiscount = 0;

    const saleItems: SaleItem[] = input.items.map((itemInput, idx) => {
      const prod = db.products.find((p) => p.id === itemInput.productId);
      if (!prod) throw new Error(`Product ${itemInput.productId} not found`);

      const rate = itemInput.rate !== undefined ? itemInput.rate : prod.salePrice;
      const netQty = itemInput.quantity - itemInput.returnQuantity;
      const lineTotal = Math.max(0, netQty * rate - itemInput.discount);

      totalProductAmount += itemInput.quantity * rate;
      totalItemsDiscount += itemInput.discount;

      return {
        id: `item-${Date.now()}-${idx}`,
        productId: prod.id,
        productCode: prod.code,
        productName: prod.name,
        unit: prod.unit,
        rate,
        purchasePrice: prod.purchasePrice,
        quantity: itemInput.quantity,
        returnQuantity: itemInput.returnQuantity,
        discount: itemInput.discount,
        lineTotal,
      };
    });

    const extraDiscount = input.overallDiscount || 0;
    const totalDiscount = totalItemsDiscount + extraDiscount;
    const netSales = Math.max(0, saleItems.reduce((acc, it) => acc + it.lineTotal, 0) - extraDiscount);
    const paymentReceived = Number(input.paymentReceived) || 0;

    // Previous due
    const previousDue = customer.currentDue;
    // Formula: previousDue + netSales - paymentReceived = newDue
    const newDue = previousDue + netSales - paymentReceived;

    const newSale: Sale = {
      id: saleId,
      memoNo,
      date: input.date,
      customerId: customer.id,
      customerName: customer.name,
      shopName: customer.shopName,
      customerPhone: customer.phone,
      customerAddress: customer.address,
      srId: input.srId,
      srName,
      previousDue,
      items: saleItems,
      totalProductAmount,
      totalDiscount,
      netSales,
      paymentReceived,
      newDue,
      paymentMethod: input.paymentMethod || 'cash',
      note: input.note,
      status: 'completed',
      createdAt: new Date().toISOString(),
      createdBy: currentUser.id,
    };

    // Customer ledger entry for Sale (Debit)
    const ledgerSaleEntry: CustomerLedgerEntry = {
      id: `ledg-sale-${Date.now()}`,
      customerId: customer.id,
      date: input.date,
      type: 'sale',
      referenceId: memoNo,
      description: `বিক্রয় মেমো # ${memoNo} (${saleItems.length} টি পণ্য)`,
      debit: netSales,
      credit: 0,
      balance: previousDue + netSales,
      createdAt: new Date().toISOString(),
    };

    const newLedgers = [...db.customerLedgers, ledgerSaleEntry];
    const newPayments = [...db.payments];

    // If payment collected at time of sale
    if (paymentReceived > 0) {
      const payCount = db.payments.filter((p) => p.date === input.date).length + 1;
      const receiptNo = `PAY-${dateCompact}-${String(payCount).padStart(3, '0')}`;

      const newPayment: Payment = {
        id: `pay-${Date.now()}`,
        receiptNo,
        date: input.date,
        customerId: customer.id,
        customerName: customer.name,
        shopName: customer.shopName,
        srId: input.srId,
        srName,
        amount: paymentReceived,
        paymentMethod: input.paymentMethod || 'cash',
        receivedBy: `${srName} (${currentUser.role.toUpperCase()})`,
        saleId: saleId,
        note: `মেমো # ${memoNo} বিক্রয় জমা`,
        status: 'completed',
        createdAt: new Date().toISOString(),
        createdBy: currentUser.id,
      };

      newPayments.push(newPayment);

      // Customer ledger entry for Payment (Credit)
      const ledgerPayEntry: CustomerLedgerEntry = {
        id: `ledg-pay-${Date.now()}`,
        customerId: customer.id,
        date: input.date,
        type: 'payment',
        referenceId: receiptNo,
        description: `নগদ আদায় রশিদ # ${receiptNo} (${input.paymentMethod || 'নগদ'})`,
        debit: 0,
        credit: paymentReceived,
        balance: newDue,
        createdAt: new Date().toISOString(),
      };
      newLedgers.push(ledgerPayEntry);
    }

    // Update customer currentDue
    const updatedCustomers = db.customers.map((c) => {
      if (c.id === customer.id) {
        return {
          ...c,
          currentDue: newDue,
          updatedAt: new Date().toISOString(),
        };
      }
      return c;
    });

    // Update product stock and record stock transactions
    const newStockTransactions = [...db.stockTransactions];
    const updatedProducts = db.products.map((p) => {
      const soldItem = saleItems.find((it) => it.productId === p.id);
      if (soldItem) {
        const netQtySold = soldItem.quantity - soldItem.returnQuantity;
        const previousStock = p.currentStock;
        const newStock = previousStock - netQtySold;

        newStockTransactions.push({
          id: `st-${Date.now()}-${p.id}`,
          date: input.date,
          productId: p.id,
          productName: p.name,
          type: 'sale',
          quantity: -netQtySold,
          previousStock,
          newStock,
          referenceId: memoNo,
          note: `বিক্রয় মেমো # ${memoNo} (বিক্রয়: ${soldItem.quantity}, ফেরত: ${soldItem.returnQuantity})`,
          createdAt: new Date().toISOString(),
          createdBy: currentUser.id,
        });

        return {
          ...p,
          currentStock: newStock,
        };
      }
      return p;
    });

    const newDb: AppDatabase = {
      ...db,
      sales: [newSale, ...db.sales],
      payments: newPayments,
      customers: updatedCustomers,
      products: updatedProducts,
      customerLedgers: newLedgers,
      stockTransactions: newStockTransactions,
    };

    updateDb(newDb);
    return newSale;
  };

  // 2. VOID SALE (Financial Reversal)
  const voidSale = (saleId: string, reason: string): boolean => {
    const sale = db.sales.find((s) => s.id === saleId);
    if (!sale || sale.status === 'void') return false;

    const customer = db.customers.find((c) => c.id === sale.customerId);
    if (!customer) return false;

    // Reverse customer balance:
    // When sale happened: due += (netSales - paymentReceived)
    // To reverse: due -= (netSales - paymentReceived)
    const netImpact = sale.netSales - sale.paymentReceived;
    const restoredDue = customer.currentDue - netImpact;

    // Reversal ledger entry
    const ledgerReversal: CustomerLedgerEntry = {
      id: `ledg-void-${Date.now()}`,
      customerId: customer.id,
      date: new Date().toISOString().slice(0, 10),
      type: 'void_sale',
      referenceId: sale.memoNo,
      description: `[বাতিল/REVERSED] মেমো # ${sale.memoNo} বাতিলকরণ - কারণ: ${reason}`,
      debit: 0,
      credit: netImpact > 0 ? netImpact : 0,
      balance: restoredDue,
      createdAt: new Date().toISOString(),
    };

    // Reverse stock for items
    const newStockTransactions = [...db.stockTransactions];
    const updatedProducts = db.products.map((p) => {
      const item = sale.items.find((it) => it.productId === p.id);
      if (item) {
        const netQtySold = item.quantity - item.returnQuantity;
        const prevStock = p.currentStock;
        const newStock = prevStock + netQtySold;

        newStockTransactions.push({
          id: `st-void-${Date.now()}-${p.id}`,
          date: new Date().toISOString().slice(0, 10),
          productId: p.id,
          productName: p.name,
          type: 'void_reversal',
          quantity: netQtySold,
          previousStock: prevStock,
          newStock,
          referenceId: sale.memoNo,
          note: `মেমো # ${sale.memoNo} বাতিল করায় স্টক ফেরত`,
          createdAt: new Date().toISOString(),
          createdBy: currentUser.id,
        });

        return { ...p, currentStock: newStock };
      }
      return p;
    });

    const updatedSales = db.sales.map((s) => {
      if (s.id === saleId) {
        return {
          ...s,
          status: 'void' as const,
          voidReason: reason,
          voidedAt: new Date().toISOString(),
          voidedBy: currentUser.name,
        };
      }
      return s;
    });

    const updatedCustomers = db.customers.map((c) => {
      if (c.id === customer.id) {
        return {
          ...c,
          currentDue: restoredDue,
          updatedAt: new Date().toISOString(),
        };
      }
      return c;
    });

    // Also void linked payment if any
    const updatedPayments = db.payments.map((pay) => {
      if (pay.saleId === saleId && pay.status !== 'void') {
        return {
          ...pay,
          status: 'void' as const,
          voidReason: `মেমো # ${sale.memoNo} বাতিলের কারণে পেমেন্ট বাতিল`,
          voidedAt: new Date().toISOString(),
          voidedBy: currentUser.name,
        };
      }
      return pay;
    });

    const newDb: AppDatabase = {
      ...db,
      sales: updatedSales,
      payments: updatedPayments,
      customers: updatedCustomers,
      products: updatedProducts,
      customerLedgers: [...db.customerLedgers, ledgerReversal],
      stockTransactions: newStockTransactions,
    };

    updateDb(newDb);
    return true;
  };

  // 3. ADD PAYMENT / COLLECTION
  const addPayment = (input: {
    date: string;
    customerId: string;
    amount: number;
    paymentMethod: 'cash' | 'bank' | 'mobile_banking' | 'other';
    receivedBy?: string;
    srId?: string;
    note?: string;
  }): Payment => {
    const customer = db.customers.find((c) => c.id === input.customerId);
    if (!customer) throw new Error('Customer not found');

    const dateCompact = input.date.replace(/-/g, '');
    const payCount = db.payments.filter((p) => p.date === input.date).length + 1;
    const receiptNo = `PAY-${dateCompact}-${String(payCount).padStart(3, '0')}`;
    const paymentId = `pay-${Date.now()}`;

    const amount = Number(input.amount) || 0;
    const previousDue = customer.currentDue;
    const currentDue = Math.max(0, previousDue - amount);

    const sr = db.salesRepresentatives.find((s) => s.id === (input.srId || customer.assignedSrId));

    const newPayment: Payment = {
      id: paymentId,
      receiptNo,
      date: input.date,
      customerId: customer.id,
      customerName: customer.name,
      shopName: customer.shopName,
      srId: sr ? sr.id : undefined,
      srName: sr ? sr.name : undefined,
      amount,
      paymentMethod: input.paymentMethod,
      receivedBy: input.receivedBy || currentUser.name,
      note: input.note,
      status: 'completed',
      createdAt: new Date().toISOString(),
      createdBy: currentUser.id,
    };

    // Ledger entry for payment
    const ledgerEntry: CustomerLedgerEntry = {
      id: `ledg-pay-${Date.now()}`,
      customerId: customer.id,
      date: input.date,
      type: 'payment',
      referenceId: receiptNo,
      description: `টাকা আদায় রশিদ # ${receiptNo} (${input.paymentMethod}) ${input.note ? `- ${input.note}` : ''}`,
      debit: 0,
      credit: amount,
      balance: currentDue,
      createdAt: new Date().toISOString(),
    };

    const updatedCustomers = db.customers.map((c) => {
      if (c.id === customer.id) {
        return {
          ...c,
          currentDue,
          updatedAt: new Date().toISOString(),
        };
      }
      return c;
    });

    const newDb: AppDatabase = {
      ...db,
      payments: [newPayment, ...db.payments],
      customers: updatedCustomers,
      customerLedgers: [...db.customerLedgers, ledgerEntry],
    };

    updateDb(newDb);
    return newPayment;
  };

  // 4. VOID PAYMENT
  const voidPayment = (paymentId: string, reason: string): boolean => {
    const payment = db.payments.find((p) => p.id === paymentId);
    if (!payment || payment.status === 'void') return false;

    const customer = db.customers.find((c) => c.id === payment.customerId);
    if (!customer) return false;

    const restoredDue = customer.currentDue + payment.amount;

    const ledgerReversal: CustomerLedgerEntry = {
      id: `ledg-voidpay-${Date.now()}`,
      customerId: customer.id,
      date: new Date().toISOString().slice(0, 10),
      type: 'void_payment',
      referenceId: payment.receiptNo,
      description: `[বাতিল] আদায় রশিদ # ${payment.receiptNo} বাতিলকরণ - কারণ: ${reason}`,
      debit: payment.amount,
      credit: 0,
      balance: restoredDue,
      createdAt: new Date().toISOString(),
    };

    const updatedPayments = db.payments.map((p) => {
      if (p.id === paymentId) {
        return {
          ...p,
          status: 'void' as const,
          voidReason: reason,
          voidedAt: new Date().toISOString(),
          voidedBy: currentUser.name,
        };
      }
      return p;
    });

    const updatedCustomers = db.customers.map((c) => {
      if (c.id === customer.id) {
        return {
          ...c,
          currentDue: restoredDue,
          updatedAt: new Date().toISOString(),
        };
      }
      return c;
    });

    const newDb: AppDatabase = {
      ...db,
      payments: updatedPayments,
      customers: updatedCustomers,
      customerLedgers: [...db.customerLedgers, ledgerReversal],
    };

    updateDb(newDb);
    return true;
  };

  // 4b. CENTRALIZED DUE FLOW FROM DAILY HISHAB
  const recordCustomerDue = (input: {
    dueNo?: string;
    counterUsed?: number;
    customerId?: string;
    customerName: string;
    shopName?: string;
    address?: string;
    phone?: string;
    amount: number;
    date: string;
    routeOrVan?: string;
    note?: string;
    promisedDate?: string;
  }): { customer: Customer; dueNo: string; ledgerEntry: CustomerLedgerEntry } => {
    const amount = Number(input.amount) || 0;
    let targetCustomer: Customer | undefined;

    if (input.customerId) {
      targetCustomer = db.customers.find((c) => c.id === input.customerId);
    }

    if (!targetCustomer && (input.shopName || input.customerName)) {
      const searchName = (input.shopName || input.customerName || '').trim().toLowerCase();
      targetCustomer = db.customers.find(
        (c) =>
          c.shopName.toLowerCase() === searchName ||
          c.name.toLowerCase() === searchName
      );
    }

    let updatedCustomers = [...db.customers];
    let customer: Customer;

    if (!targetCustomer) {
      // Auto-create new customer inline
      const newCustId = `cust-${Date.now()}`;
      customer = {
        id: newCustId,
        name: input.customerName || input.shopName || 'নতুন কাস্টমার',
        shopName: input.shopName || input.customerName || 'নতুন দোকান',
        phone: input.phone || '',
        address: input.address || input.routeOrVan || '',
        assignedSrId: '',
        assignedSrName: '',
        openingBalance: 0,
        currentDue: amount,
        status: 'active',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      updatedCustomers = [customer, ...updatedCustomers];
    } else {
      const newDue = targetCustomer.currentDue + amount;
      customer = {
        ...targetCustomer,
        currentDue: newDue,
        updatedAt: new Date().toISOString(),
      };
      updatedCustomers = updatedCustomers.map((c) => (c.id === customer.id ? customer : c));
    }

    // Determine due number and counter update
    let finalDueNo = input.dueNo ? sanitizeDueNumberInput(input.dueNo) : '';
    let nextCounter = db.settings.nextDueNumberCounter || 1;

    if (!finalDueNo) {
      const auto = getNextFreeAutomaticDueNumber(db);
      finalDueNo = auto.dueNumber;
      nextCounter = Math.max(nextCounter, auto.counterUsed + 1);
    } else if (input.counterUsed) {
      nextCounter = Math.max(nextCounter, input.counterUsed + 1);
    }

    const ledgerEntry: CustomerLedgerEntry = {
      id: `ledg-due-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      customerId: customer.id,
      date: input.date,
      type: 'sale',
      referenceId: finalDueNo,
      dueNo: finalDueNo,
      description: input.note
        ? `${input.note}${input.routeOrVan ? ` (${input.routeOrVan})` : ''}`
        : `বাকি হিসাব # ${finalDueNo}${input.routeOrVan ? ` (${input.routeOrVan})` : ''}`,
      debit: amount,
      credit: 0,
      balance: customer.currentDue,
      promisedDate: input.promisedDate?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    updateDb({
      ...db,
      customers: updatedCustomers,
      customerLedgers: [...db.customerLedgers, ledgerEntry],
      settings: {
        ...db.settings,
        nextDueNumberCounter: nextCounter,
      },
    });

    return { customer, dueNo: finalDueNo, ledgerEntry };
  };

  const recordDueCollection = (input: {
    dueId?: string;
    dueNo?: string;
    customerId: string;
    amount: number;
    date: string;
    receivedBy?: string;
    note?: string;
    source?: string;
  }): Payment => {
    const amount = Number(input.amount) || 0;
    const customer = db.customers.find((c) => c.id === input.customerId);
    if (!customer) {
      throw new Error('কাস্টমার পাওয়া যায়নি');
    }

    const newDue = Math.max(0, customer.currentDue - amount);
    const cleanDueNo = input.dueNo?.trim() || undefined;
    const receiptNo = `REC-${cleanDueNo || Date.now().toString().slice(-6)}`;
    const collectionSource = input.source || 'বাকি পেজ';

    const newPayment: Payment = {
      id: `pay-due-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      receiptNo,
      ...(input.dueId ? { dueId: input.dueId } : {}),
      ...(cleanDueNo ? { dueNo: cleanDueNo } : {}),
      date: input.date,
      customerId: customer.id,
      customerName: customer.name,
      shopName: customer.shopName,
      amount,
      paymentMethod: 'cash',
      receivedBy: input.receivedBy || currentUser.name,
      note: input.note || `বাকি আদায় (${collectionSource})`,
      source: collectionSource,
      status: 'completed',
      createdAt: new Date().toISOString(),
      createdBy: currentUser.id,
    };

    const ledgerEntry: CustomerLedgerEntry = {
      id: `ledg-pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      customerId: customer.id,
      date: input.date,
      type: 'payment',
      referenceId: cleanDueNo || receiptNo,
      ...(cleanDueNo ? { dueNo: cleanDueNo } : {}),
      ...(input.dueId ? { dueId: input.dueId } : {}),
      description: input.note
        ? `${input.note} [${collectionSource}]`
        : `বাকি জমা # ${cleanDueNo || receiptNo} (${customer.shopName || customer.name}) [${collectionSource}]`,
      debit: 0,
      credit: amount,
      balance: newDue,
      createdAt: new Date().toISOString(),
    };

    const updatedCustomers = db.customers.map((c) =>
      c.id === customer.id
        ? {
            ...c,
            currentDue: newDue,
            updatedAt: new Date().toISOString(),
          }
        : c
    );

    updateDb({
      ...db,
      payments: [newPayment, ...db.payments],
      customers: updatedCustomers,
      customerLedgers: [...db.customerLedgers, ledgerEntry],
    });

    return newPayment;
  };

  // 5. CUSTOMER CRUD
  const addCustomer = (input: Omit<Customer, 'id' | 'currentDue' | 'createdAt' | 'updatedAt'>): Customer => {
    const custId = `cust-${Date.now()}`;
    const openingBalance = Number(input.openingBalance) || 0;

    const newCustomer: Customer = {
      ...input,
      id: custId,
      openingBalance,
      currentDue: openingBalance,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const newLedgers = [...db.customerLedgers];
    if (openingBalance > 0) {
      newLedgers.push({
        id: `ledg-open-${Date.now()}`,
        customerId: custId,
        date: new Date().toISOString().slice(0, 10),
        type: 'opening',
        referenceId: 'OPENING',
        description: 'প্রারম্ভিক বকেয়া ব্যালেন্স (Opening Due)',
        debit: openingBalance,
        credit: 0,
        balance: openingBalance,
        createdAt: new Date().toISOString(),
      });
    }

    const newDb: AppDatabase = {
      ...db,
      customers: [newCustomer, ...db.customers],
      customerLedgers: newLedgers,
    };

    updateDb(newDb);
    return newCustomer;
  };

  const updateCustomer = (customer: Customer) => {
    const updated = db.customers.map((c) => (c.id === customer.id ? { ...customer, updatedAt: new Date().toISOString() } : c));
    updateDb({ ...db, customers: updated });
  };

  const verifySecurityPin = (pin: string): boolean => {
    const trimmed = (pin || '').trim();
    if (!trimmed || trimmed.length < 4 || trimmed.length > 6) return false;
    const securityPin = db.settings.securityPin || '';
    const ownerPin = db.settings.ownerPin || '';
    const userPin = currentUser.pin || '';
    const fallbackPin = '1234';
    const validPins = [securityPin, ownerPin, userPin, fallbackPin]
      .flatMap((p) => p.split(/[|,]/))
      .map((p) => p.trim())
      .filter(Boolean);
    return validPins.includes(trimmed);
  };

  const updateCustomerWithCorrection = (
    customer: Customer,
    moneyCorrection?: {
      newOpeningBalance: number;
      reason?: string;
      pin: string;
    }
  ) => {
    const isMoneyModified =
      moneyCorrection !== undefined &&
      Number(moneyCorrection.newOpeningBalance) !== Number(customer.openingBalance);

    if (isMoneyModified) {
      if (!verifySecurityPin(moneyCorrection.pin)) {
        throw new Error('ভুল পিন কোড! সঠিক নিরাপত্তা পিন প্রদান করুন।');
      }
    }

    const oldOpening = Number(customer.openingBalance) || 0;
    const newOpening = isMoneyModified
      ? Number(moneyCorrection.newOpeningBalance) || 0
      : oldOpening;
    const diff = newOpening - oldOpening;
    const newCurrentDue = Math.max(0, (Number(customer.currentDue) || 0) + diff);

    const updatedCustomer: Customer = {
      ...customer,
      openingBalance: newOpening,
      currentDue: newCurrentDue,
      updatedAt: new Date().toISOString(),
    };

    let newLedgers = [...(db.customerLedgers || [])];

    if (isMoneyModified && diff !== 0) {
      const todayStr = new Date().toISOString().slice(0, 10);
      const currency = db.settings.currency || '৳';
      const auditEntry: CustomerLedgerEntry = {
        id: `ledg-adj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        customerId: customer.id,
        date: todayStr,
        type: 'adjustment',
        referenceId: `ADJ-${Date.now().toString().slice(-4)}`,
        description: `বকেয়া টাকার সংশোধন: পূর্বের বকেয়া ${currency} ${oldOpening.toLocaleString()} হতে ${currency} ${newOpening.toLocaleString()} করা হলো (পার্থক্য: ${diff >= 0 ? '+' : ''}${diff.toLocaleString()} টাকা)${moneyCorrection.reason?.trim() ? ` | কারণ: ${moneyCorrection.reason.trim()}` : ''} [সম্পাদনকারী: ${currentUser.name || 'মালিক'}]`,
        debit: diff > 0 ? diff : 0,
        credit: diff < 0 ? Math.abs(diff) : 0,
        balance: newCurrentDue,
        createdAt: new Date().toISOString(),
      };
      newLedgers.push(auditEntry);
    }

    // Rename propagation: payments, sales, dailySheets
    const updatedPayments = (db.payments || []).map((p) =>
      p.customerId === customer.id
        ? { ...p, customerName: updatedCustomer.name, shopName: updatedCustomer.shopName }
        : p
    );
    const updatedSales = (db.sales || []).map((s) =>
      s.customerId === customer.id
        ? {
            ...s,
            customerName: updatedCustomer.name,
            shopName: updatedCustomer.shopName,
            customerPhone: updatedCustomer.phone,
            customerAddress: updatedCustomer.address,
          }
        : s
    );
    const updatedDailySheets = (db.dailySheets || []).map((sheet) => ({
      ...sheet,
      todayDueEntries: (sheet.todayDueEntries || []).map((entry) =>
        entry.customerId === customer.id
          ? { ...entry, customerName: updatedCustomer.name, shopName: updatedCustomer.shopName }
          : entry
      ),
      dueCollectionEntries: (sheet.dueCollectionEntries || []).map((entry) =>
        entry.customerId === customer.id
          ? { ...entry, customerName: updatedCustomer.name, shopName: updatedCustomer.shopName }
          : entry
      ),
    }));

    const updatedCustomers = db.customers.map((c) =>
      c.id === customer.id ? updatedCustomer : c
    );

    updateDb({
      ...db,
      customers: updatedCustomers,
      customerLedgers: newLedgers,
      payments: updatedPayments,
      sales: updatedSales,
      dailySheets: updatedDailySheets,
    });
  };

  const editDueLedgerEntry = (input: {
    entryId: string;
    date: string;
    amount: number;
    route?: string;
    note?: string;
    reason?: string;
    pin: string;
  }) => {
    if (!verifySecurityPin(input.pin)) {
      throw new Error('ভুল পিন কোড! সঠিক নিরাপত্তা পিন প্রদান করুন।');
    }

    const entry = (db.customerLedgers || []).find((l) => l.id === input.entryId);
    if (!entry) {
      throw new Error('লেজার এন্ট্রি পাওয়া যায়নি');
    }
    const customer = db.customers.find((c) => c.id === entry.customerId);
    if (!customer) {
      throw new Error('কাস্টমার পাওয়া যায়নি');
    }

    const oldAmount = Number(entry.debit) || 0;
    const newAmount = Math.max(0, Number(input.amount) || 0);
    const diff = newAmount - oldAmount;
    const newCustomerDue = Math.max(0, (customer.currentDue || 0) + diff);

    const descNote = input.note?.trim() || 'বাকি হিসাব';
    const descRoute = input.route?.trim() ? ` (${input.route.trim()})` : '';
    const auditInfo = ` [সংশোধিত: পূর্বে ছিল ৳ ${oldAmount.toLocaleString()}${input.reason?.trim() ? `, কারণ: ${input.reason.trim()}` : ''}, সম্পাদনকারী: ${currentUser.name || 'মালিক'}]`;

    // Update the ledger entry
    const updatedLedgers = (db.customerLedgers || []).map((l) => {
      if (l.id === entry.id) {
        return {
          ...l,
          date: input.date || l.date,
          debit: newAmount,
          description: `${descNote}${descRoute}${auditInfo}`,
        };
      }
      return l;
    });

    // Re-compute running balances for this customer's ledgers chronologically
    const customerEntries = updatedLedgers
      .filter((l) => l.customerId === customer.id)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    let runningBal = 0;
    const entryBalanceMap = new Map<string, number>();
    customerEntries.forEach((e) => {
      runningBal = runningBal + (e.debit || 0) - (e.credit || 0);
      entryBalanceMap.set(e.id, Math.max(0, runningBal));
    });

    const finalLedgers = updatedLedgers.map((l) => {
      if (l.customerId === customer.id && entryBalanceMap.has(l.id)) {
        return {
          ...l,
          balance: entryBalanceMap.get(l.id)!,
        };
      }
      return l;
    });

    const updatedCustomer: Customer = {
      ...customer,
      currentDue: newCustomerDue,
      updatedAt: new Date().toISOString(),
    };

    updateDb({
      ...db,
      customers: db.customers.map((c) => (c.id === customer.id ? updatedCustomer : c)),
      customerLedgers: finalLedgers,
    });
  };

  const deleteCustomer = (customerId: string) => {
    const customerToDelete = db.customers.find((c) => c.id === customerId);
    const updatedCustomers = db.customers.filter((c) => c.id !== customerId);
    // Annotate customer ledger entries to preserve audit trail without orphaning
    const updatedLedgers = (db.customerLedgers || []).map((l) =>
      l.customerId === customerId
        ? {
            ...l,
            description: `${l.description} [মুছে ফেলা কাস্টমার: ${customerToDelete?.shopName || customerToDelete?.name || customerId}]`,
          }
        : l
    );

    const customerDues = (db.customerLedgers || []).filter(
      (l) => l.customerId === customerId && (l.dueNo || (l.referenceId && l.referenceId.startsWith('DUE-')))
    );
    const newAuditEntries: DueNumberAuditEntry[] = customerDues.map((l) => ({
      id: `audit-delcust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      oldDueNo: l.dueNo || l.referenceId,
      newDueNo: l.dueNo || l.referenceId,
      customerId,
      customerName: customerToDelete?.name || customerToDelete?.shopName,
      date: new Date().toISOString().slice(0, 10),
      changedAt: new Date().toISOString(),
      changedBy: currentUser.name || 'মালিক',
      isDeleted: true,
      reason: `কাস্টমার মুছে ফেলা হয়েছে (${customerToDelete?.shopName || customerToDelete?.name})`,
    }));

    updateDb({
      ...db,
      customers: updatedCustomers,
      customerLedgers: updatedLedgers,
      dueNumberAuditTrail: [...newAuditEntries, ...(db.dueNumberAuditTrail || [])],
    });
  };

  // Less Tracking Actions (Owner advances to be reimbursed)
  const addLessEntry = (input: {
    date: string;
    description: string;
    amount: number;
    status?: 'pending' | 'reimbursed';
    note?: string;
    reimbursedDate?: string;
  }): LessEntry => {
    const newLess: LessEntry = {
      id: `less-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: input.date,
      description: input.description,
      amount: Number(input.amount) || 0,
      status: input.status || 'pending',
      note: input.note,
      reimbursedDate: input.reimbursedDate || (input.status === 'reimbursed' ? input.date : undefined),
      createdAt: new Date().toISOString(),
      createdBy: currentUser.name,
    };

    updateDb({
      ...db,
      lessEntries: [newLess, ...(db.lessEntries || [])],
    });
    return newLess;
  };

  const updateLessStatus = (id: string, status: 'pending' | 'reimbursed', reimbursedDate?: string) => {
    const updated = (db.lessEntries || []).map((item) => {
      if (item.id === id) {
        return {
          ...item,
          status,
          reimbursedDate: status === 'reimbursed' ? (reimbursedDate || new Date().toISOString().slice(0, 10)) : undefined,
          updatedAt: new Date().toISOString(),
        };
      }
      return item;
    });
    updateDb({ ...db, lessEntries: updated });
  };

  const deleteLessEntry = (id: string) => {
    const updated = (db.lessEntries || []).filter((item) => item.id !== id);
    updateDb({ ...db, lessEntries: updated });
  };

  const addLessSettlement = (input: {
    date: string;
    amount: number;
    note?: string;
  }): LessSettlement => {
    const newSettlement: LessSettlement = {
      id: `lset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: input.date,
      amount: Number(input.amount) || 0,
      note: input.note?.trim() || undefined,
      createdAt: new Date().toISOString(),
      createdBy: currentUser.name,
    };

    updateDb({
      ...db,
      lessSettlements: [newSettlement, ...(db.lessSettlements || [])],
    });
    return newSettlement;
  };

  const deleteLessSettlement = (id: string) => {
    const updated = (db.lessSettlements || []).filter((item) => item.id !== id);
    updateDb({ ...db, lessSettlements: updated });
  };

  const resetLessAccount = () => {
    updateDb({
      ...db,
      lessEntries: [],
      lessSettlements: [],
    });
  };

  // Due Entry Actions (Settlement & Void with history trace)
  const settleDueEntry = (referenceId: string, note?: string) => {
    const match = (db.customerLedgers || []).find(
      (l) => (l.id === referenceId || l.referenceId === referenceId) && l.debit > 0
    );
    if (!match) return;
    const customer = db.customers.find((c) => c.id === match.customerId);
    if (!customer) return;

    const dueAmount = match.debit;
    const newDue = Math.max(0, customer.currentDue - dueAmount);
    const today = new Date().toISOString().slice(0, 10);

    // Update original entry status
    const updatedLedgers = (db.customerLedgers || []).map((l) => {
      if (l.id === match.id) {
        return {
          ...l,
          status: 'settled' as const,
          settledDate: today,
          settledNote: note || 'মালিক কর্তৃক সম্পূর্ণ নিষ্পত্তি',
        };
      }
      return l;
    });

    // Add explicit audit trace entry
    const traceEntry: CustomerLedgerEntry = {
      id: `ledg-settle-${Date.now()}`,
      customerId: customer.id,
      date: today,
      type: 'settled_due',
      referenceId,
      description: `বাকি নিষ্পত্তি (Settled): #${referenceId}${note ? ` (${note})` : ''}`,
      debit: 0,
      credit: dueAmount,
      balance: newDue,
      status: 'settled',
      settledDate: today,
      settledNote: note || 'মালিক কর্তৃক সম্পূর্ণ নিষ্পত্তি',
      createdAt: new Date().toISOString(),
    };

    const updatedCustomers = db.customers.map((c) =>
      c.id === customer.id ? { ...c, currentDue: newDue, updatedAt: new Date().toISOString() } : c
    );

    updateDb({
      ...db,
      customers: updatedCustomers,
      customerLedgers: [...updatedLedgers, traceEntry],
    });
  };

  const voidDueEntry = (referenceId: string, note?: string) => {
    const match = (db.customerLedgers || []).find(
      (l) => (l.id === referenceId || l.referenceId === referenceId) && l.debit > 0
    );
    if (!match) return;
    const customer = db.customers.find((c) => c.id === match.customerId);
    if (!customer) return;

    const dueAmount = match.debit;
    const newDue = Math.max(0, customer.currentDue - dueAmount);
    const today = new Date().toISOString().slice(0, 10);

    // Mark original entry as voided
    const updatedLedgers = (db.customerLedgers || []).map((l) => {
      if (l.id === match.id) {
        return {
          ...l,
          status: 'voided' as const,
          settledDate: today,
          settledNote: note || 'ভুলবশত এন্ট্রি বাতিল/মুছে ফেলা',
        };
      }
      return l;
    });

    // Add audit trace entry
    const traceEntry: CustomerLedgerEntry = {
      id: `ledg-voiddue-${Date.now()}`,
      customerId: customer.id,
      date: today,
      type: 'void_due',
      referenceId,
      description: `ভুলবশত এন্ট্রি বাতিল/মুছে ফেলা: #${referenceId}${note ? ` (${note})` : ''}`,
      debit: 0,
      credit: dueAmount,
      balance: newDue,
      status: 'voided',
      settledDate: today,
      settledNote: note || 'ভুলবশত এন্ট্রি বাতিল/মুছে ফেলা',
      createdAt: new Date().toISOString(),
    };

    const updatedCustomers = db.customers.map((c) =>
      c.id === customer.id ? { ...c, currentDue: newDue, updatedAt: new Date().toISOString() } : c
    );

    const voidAudit: DueNumberAuditEntry = {
      id: `audit-void-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      oldDueNo: referenceId,
      newDueNo: referenceId,
      customerId: customer.id,
      customerName: customer.name || customer.shopName,
      date: today,
      changedAt: new Date().toISOString(),
      changedBy: currentUser.name || 'মালিক',
      isDeleted: true,
      reason: note || 'ভুলবশত এন্ট্রি বাতিল/মুছে ফেলা',
    };

    updateDb({
      ...db,
      customers: updatedCustomers,
      customerLedgers: [...updatedLedgers, traceEntry],
      dueNumberAuditTrail: [voidAudit, ...(db.dueNumberAuditTrail || [])],
    });
  };

  const updateDueNumber = (
    target: { ledgerId?: string; oldDueNo: string; sheetId?: string },
    newDueNo: string,
    reason?: string
  ): { success: boolean; error?: string } => {
    const rawClean = sanitizeDueNumberInput(newDueNo);
    if (!rawClean) {
      return { success: false, error: 'বাকি নম্বর খালি হতে পারে না' };
    }
    const oldNorm = normalizeDueNumber(target.oldDueNo);
    const newNorm = normalizeDueNumber(rawClean);

    if (oldNorm !== newNorm) {
      const dup = findDueNumberDuplicate(rawClean, db, {
        excludeLedgerId: target.ledgerId,
        excludeSheetId: target.sheetId,
        excludeDueNos: [target.oldDueNo],
      });
      if (dup.isDuplicate) {
        return { success: false, error: dup.message || 'এই নম্বরটি ইতিমধ্যে ব্যবহৃত হয়েছে' };
      }
    }

    let targetCustId: string | undefined;
    let targetCustName: string | undefined;

    // Update matching customer ledger entries
    const updatedLedgers = (db.customerLedgers || []).map((l) => {
      const isMatch = (target.ledgerId && l.id === target.ledgerId) ||
        (target.oldDueNo && (l.referenceId === target.oldDueNo || l.dueNo === target.oldDueNo));
      if (isMatch) {
        targetCustId = targetCustId || l.customerId;
        targetCustName = targetCustName || l.customerName;
        const oldRef = l.referenceId || target.oldDueNo;
        const newDesc = l.description ? l.description.replace(oldRef, rawClean) : l.description;
        return {
          ...l,
          referenceId: rawClean,
          dueNo: rawClean,
          description: newDesc,
        };
      }
      return l;
    });

    // Update matching daily sheets
    const updatedSheets = (db.dailySheets || []).map((s) => {
      let sheetChanged = false;
      const updatedTodayDue = (s.todayDueEntries || []).map((e) => {
        if (e.dueNo === target.oldDueNo) {
          sheetChanged = true;
          targetCustId = targetCustId || e.customerId;
          targetCustName = targetCustName || e.customerName;
          return { ...e, dueNo: rawClean };
        }
        return e;
      });
      const updatedDueCollection = (s.dueCollectionEntries || []).map((e) => {
        if (e.dueNo === target.oldDueNo) {
          sheetChanged = true;
          return { ...e, dueNo: rawClean };
        }
        return e;
      });
      if (sheetChanged) {
        return {
          ...s,
          todayDueEntries: updatedTodayDue,
          dueCollectionEntries: updatedDueCollection,
          updatedAt: new Date().toISOString(),
        };
      }
      return s;
    });

    if (!targetCustName && targetCustId) {
      const c = (db.customers || []).find((cust) => cust.id === targetCustId);
      if (c) targetCustName = c.name || c.shopName;
    }

    const auditEntry: DueNumberAuditEntry = {
      id: `audit-due-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      oldDueNo: target.oldDueNo,
      newDueNo: rawClean,
      customerId: targetCustId,
      customerName: targetCustName,
      sheetId: target.sheetId,
      ledgerId: target.ledgerId,
      date: new Date().toISOString().slice(0, 10),
      changedAt: new Date().toISOString(),
      changedBy: currentUser.name || 'মালিক',
      reason: reason || 'বাকি নম্বর পরিবর্তন/সংশোধন',
    };

    updateDb({
      ...db,
      customerLedgers: updatedLedgers,
      dailySheets: updatedSheets,
      dueNumberAuditTrail: [auditEntry, ...(db.dueNumberAuditTrail || [])],
    });

    return { success: true };
  };

  const updateDuePromisedDate = (
    target: {
      ledgerId?: string;
      dueId?: string;
      dueRowId?: string;
      dueNo?: string;
      customerId?: string;
      sheetId?: string;
    },
    newPromisedDate: string | undefined,
    reason?: string
  ): { success: boolean; error?: string } => {
    const cleanNew = newPromisedDate && /^\d{4}-\d{2}-\d{2}$/.test(newPromisedDate.trim())
      ? newPromisedDate.trim()
      : undefined;
    const normDueNo = target.dueNo ? normalizeDueNumber(target.dueNo) : '';

    let foundAny = false;
    let oldPromisedDate: string | undefined;
    let targetCustId = target.customerId;
    let targetCustName: string | undefined;
    let resolvedDueNo = target.dueNo || '';
    let resolvedSheetId = target.sheetId;
    let resolvedLedgerId = target.ledgerId;
    let resolvedDueId = target.dueId || target.dueRowId;

    const updatedLedgers = (db.customerLedgers || []).map((l) => {
      if (l.status === 'voided' || (Number(l.debit) || 0) <= 0) return l;
      const ledgerNorm = normalizeDueNumber(l.dueNo || l.referenceId);
      const isMatch =
        (target.ledgerId && l.id === target.ledgerId) ||
        (target.dueId && (l.dueId === target.dueId || l.id === target.dueId)) ||
        (target.dueRowId && l.dueRowId === target.dueRowId) ||
        (normDueNo &&
          ledgerNorm === normDueNo &&
          (!target.customerId || l.customerId === target.customerId));

      if (isMatch) {
        if (!foundAny) {
          oldPromisedDate = l.promisedDate;
        }
        foundAny = true;
        targetCustId = targetCustId || l.customerId;
        targetCustName = targetCustName || l.customerName;
        resolvedDueNo = resolvedDueNo || l.dueNo || l.referenceId || '';
        resolvedSheetId = resolvedSheetId || l.sheetId;
        resolvedLedgerId = resolvedLedgerId || l.id;
        resolvedDueId = resolvedDueId || l.dueId || l.dueRowId;
        return {
          ...l,
          promisedDate: cleanNew,
        };
      }
      return l;
    });

    const nowIso = new Date().toISOString();
    const updatedSheets = (db.dailySheets || []).map((s) => {
      if (target.sheetId && s.id !== target.sheetId) return s;
      let sheetChanged = false;
      const updatedTodayDue = (s.todayDueEntries || []).map((e) => {
        const entryNorm = normalizeDueNumber(e.dueNo);
        const isMatch =
          (target.ledgerId && e.ledgerId === target.ledgerId) ||
          (target.dueId && (e.dueId === target.dueId || e.id === target.dueId)) ||
          (target.dueRowId && e.id === target.dueRowId) ||
          (normDueNo &&
            entryNorm === normDueNo &&
            (!target.customerId || !e.customerId || e.customerId === target.customerId));

        if (isMatch) {
          if (!foundAny) {
            oldPromisedDate = e.promisedDate;
          }
          foundAny = true;
          sheetChanged = true;
          targetCustId = targetCustId || e.customerId;
          targetCustName = targetCustName || e.shopName || e.customerName;
          resolvedDueNo = resolvedDueNo || e.dueNo || '';
          resolvedSheetId = resolvedSheetId || s.id;
          resolvedDueId = resolvedDueId || e.dueId || e.id;
          return {
            ...e,
            promisedDate: cleanNew,
          };
        }
        return e;
      });
      if (sheetChanged) {
        return {
          ...s,
          todayDueEntries: updatedTodayDue,
          updatedAt: nowIso,
        };
      }
      return s;
    });

    if (!foundAny) {
      return { success: false, error: 'সংশ্লিষ্ট বাকি এন্ট্রি খুঁজে পাওয়া যায়নি' };
    }

    if ((oldPromisedDate || '') === (cleanNew || '')) {
      return { success: true };
    }

    if (!targetCustName && targetCustId) {
      const c = (db.customers || []).find((cust) => cust.id === targetCustId);
      if (c) targetCustName = c.shopName || c.name;
    }

    const auditEntry: DueNumberAuditEntry = {
      id: `audit-pdate-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      auditType: 'promised_date',
      oldDueNo: resolvedDueNo,
      newDueNo: resolvedDueNo,
      oldPromisedDate: oldPromisedDate || '',
      newPromisedDate: cleanNew || '',
      customerId: targetCustId,
      customerName: targetCustName,
      sheetId: resolvedSheetId,
      ledgerId: resolvedLedgerId,
      dueId: resolvedDueId,
      date: nowIso.slice(0, 10),
      changedAt: nowIso,
      changedBy: currentUser.name || 'মালিক',
      reason:
        reason ||
        `পরিশোধের তারিখ পরিবর্তন (${oldPromisedDate || 'নেই'} -> ${cleanNew || 'নেই'})`,
    };

    updateDb({
      ...db,
      customerLedgers: updatedLedgers,
      dailySheets: updatedSheets,
      dueNumberAuditTrail: [auditEntry, ...(db.dueNumberAuditTrail || [])],
    });

    return { success: true };
  };

  const updateCustomerDueNumbers = (
    customerId: string,
    updates: Array<{
      ledgerId?: string;
      oldDueNo: string;
      newDueNo: string;
      oldDate?: string;
      newDate?: string;
      oldPromisedDate?: string;
      newPromisedDate?: string;
    }>,
    reason?: string
  ): { success: boolean; updatedCount: number; error?: string } => {
    const cust = db.customers.find((c) => c.id === customerId);
    const custName = cust ? (cust.shopName || cust.name) : 'কাস্টমার';

    // Filter to changed items: number, due date, or promised date changed
    const validChanges = updates
      .map((u) => {
        const hasPromisedField = 'newPromisedDate' in u || 'oldPromisedDate' in u;
        const cleanOldPromised = u.oldPromisedDate?.trim() || undefined;
        const cleanNewPromised = u.newPromisedDate?.trim() || undefined;
        return {
          ledgerId: u.ledgerId,
          oldDueNo: u.oldDueNo.trim(),
          newDueNo: sanitizeDueNumberInput(u.newDueNo),
          oldDate: u.oldDate?.trim(),
          newDate: u.newDate?.trim(),
          hasPromisedField,
          oldPromisedDate: cleanOldPromised,
          newPromisedDate: cleanNewPromised,
        };
      })
      .filter((u) => {
        const numChanged = u.newDueNo && normalizeDueNumber(u.oldDueNo) !== normalizeDueNumber(u.newDueNo);
        const dateChanged = u.newDate && u.oldDate && u.newDate !== u.oldDate;
        const promisedChanged = u.hasPromisedField && (u.oldPromisedDate || '') !== (u.newPromisedDate || '');
        return numChanged || dateChanged || promisedChanged;
      });

    if (validChanges.length === 0) {
      return { success: true, updatedCount: 0 };
    }

    // 1. Check for duplicates AMONG the new numbers being saved together in this popup (if number changed)
    const candidateNormSet = new Set<string>();
    for (const u of validChanges) {
      if (u.newDueNo && normalizeDueNumber(u.oldDueNo) !== normalizeDueNumber(u.newDueNo)) {
        const norm = normalizeDueNumber(u.newDueNo);
        if (candidateNormSet.has(norm)) {
          return {
            success: false,
            updatedCount: 0,
            error: `একই নম্বর (${u.newDueNo}) এই কাস্টমারের একাধিক বাকিতে দেওয়া হয়েছে`,
          };
        }
        candidateNormSet.add(norm);
      }
    }

    // 2. Collect all old numbers being replaced for this customer so they can be swapped without clashing
    const oldDueNosBeingReplaced = validChanges
      .filter((u) => u.newDueNo && normalizeDueNumber(u.oldDueNo) !== normalizeDueNumber(u.newDueNo))
      .map((u) => u.oldDueNo);

    // 3. Validate against external records (other customers, deleted reserved dues)
    for (const u of validChanges) {
      if (u.newDueNo && normalizeDueNumber(u.oldDueNo) !== normalizeDueNumber(u.newDueNo)) {
        const dup = findDueNumberDuplicate(u.newDueNo, db, {
          excludeLedgerId: u.ledgerId,
          excludeCustomerId: customerId,
          excludeDueNos: oldDueNosBeingReplaced,
        });
        if (dup.isDuplicate) {
          return {
            success: false,
            updatedCount: 0,
            error: dup.message || `নম্বর ${u.newDueNo} ইতিমধ্যে ব্যবহৃত হয়েছে`,
          };
        }
      }
    }

    // 4. Perform updates
    let updatedLedgers = [...(db.customerLedgers || [])];
    let updatedSheets = [...(db.dailySheets || [])];
    const newAuditEntries: DueNumberAuditEntry[] = [];
    const today = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();

    for (const change of validChanges) {
      const {
        ledgerId,
        oldDueNo,
        newDueNo,
        oldDate,
        newDate,
        hasPromisedField,
        oldPromisedDate,
        newPromisedDate,
      } = change;
      const numChanged = Boolean(newDueNo && normalizeDueNumber(oldDueNo) !== normalizeDueNumber(newDueNo));
      const dateChanged = Boolean(newDate && oldDate && newDate !== oldDate);
      const promisedChanged = hasPromisedField && (oldPromisedDate || '') !== (newPromisedDate || '');

      // Update matching ledgers
      updatedLedgers = updatedLedgers.map((l) => {
        const isMatch = (ledgerId && l.id === ledgerId) ||
          (oldDueNo && l.customerId === customerId && (l.referenceId === oldDueNo || l.dueNo === oldDueNo));
        if (isMatch) {
          const effectiveDueNo = numChanged ? newDueNo : (l.referenceId || oldDueNo);
          const effectiveDate = (dateChanged && newDate) ? newDate : l.date;
          const effectivePromisedDate = promisedChanged ? newPromisedDate : l.promisedDate;
          const oldRef = l.referenceId || oldDueNo;
          let newDesc = l.description;
          if (numChanged && oldRef && newDesc) {
            newDesc = newDesc.replace(oldRef, newDueNo);
          }
          return {
            ...l,
            referenceId: effectiveDueNo,
            dueNo: effectiveDueNo,
            date: effectiveDate,
            promisedDate: effectivePromisedDate,
            description: newDesc,
          };
        }
        return l;
      });

      // Update matching daily sheets (for due numbers and/or promised dates)
      if (numChanged || promisedChanged) {
        updatedSheets = updatedSheets.map((s) => {
          let sheetChanged = false;
          const updatedTodayDue = (s.todayDueEntries || []).map((e) => {
            const entryMatch =
              (ledgerId && e.ledgerId === ledgerId) ||
              (oldDueNo &&
                (!e.customerId || e.customerId === customerId) &&
                e.dueNo === oldDueNo);
            if (entryMatch) {
              sheetChanged = true;
              return {
                ...e,
                ...(numChanged ? { dueNo: newDueNo } : {}),
                ...(promisedChanged ? { promisedDate: newPromisedDate } : {}),
              };
            }
            return e;
          });
          const updatedDueCollection = numChanged
            ? (s.dueCollectionEntries || []).map((e) => {
                if (e.dueNo === oldDueNo && (!e.customerId || e.customerId === customerId)) {
                  sheetChanged = true;
                  return { ...e, dueNo: newDueNo };
                }
                return e;
              })
            : (s.dueCollectionEntries || []);
          if (sheetChanged) {
            return {
              ...s,
              todayDueEntries: updatedTodayDue,
              dueCollectionEntries: updatedDueCollection,
              updatedAt: nowIso,
            };
          }
          return s;
        });
      }

      // Create audit trail entries
      if (numChanged || dateChanged) {
        const auditReason = reason || (
          numChanged && dateChanged
            ? `বাকি নম্বর (${oldDueNo} -> ${newDueNo}) ও বাকির তারিখ (${oldDate} -> ${newDate}) পরিবর্তন`
            : dateChanged
            ? `বাকির তারিখ পরিবর্তন (${oldDate} -> ${newDate})`
            : 'কাস্টমার এডিট পপআপ থেকে বাকি নম্বর পরিবর্তন'
        );

        newAuditEntries.push({
          id: `audit-due-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          auditType: numChanged ? 'due_number' : 'due_date',
          oldDueNo,
          newDueNo: numChanged ? newDueNo : oldDueNo,
          oldDate,
          newDate,
          ledgerId,
          customerId,
          customerName: custName,
          date: today,
          changedAt: nowIso,
          changedBy: currentUser.name || 'মালিক',
          reason: auditReason,
        });
      }

      if (promisedChanged) {
        newAuditEntries.push({
          id: `audit-pdate-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          auditType: 'promised_date',
          oldDueNo: numChanged ? newDueNo : oldDueNo,
          newDueNo: numChanged ? newDueNo : oldDueNo,
          oldPromisedDate: oldPromisedDate || '',
          newPromisedDate: newPromisedDate || '',
          ledgerId,
          customerId,
          customerName: custName,
          date: today,
          changedAt: nowIso,
          changedBy: currentUser.name || 'মালিক',
          reason: `কাস্টমার এডিট পপআপ থেকে পরিশোধের তারিখ পরিবর্তন (${oldPromisedDate || 'নেই'} -> ${newPromisedDate || 'নেই'})`,
        });
      }
    }

    updateDb({
      ...db,
      customerLedgers: updatedLedgers,
      dailySheets: updatedSheets,
      dueNumberAuditTrail: [...newAuditEntries, ...(db.dueNumberAuditTrail || [])],
    });

    return { success: true, updatedCount: validChanges.length };
  };

  const addDueMessageRecord = (
    record: Omit<DueMessageRecord, 'id' | 'createdAt'>
  ): DueMessageRecord => {
    const newRecord: DueMessageRecord = {
      ...record,
      id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      createdBy: record.createdBy || currentUser.name || 'মালিক',
    };

    const currentMessages = Array.isArray(db.dueMessages) ? db.dueMessages : [];
    const updatedMessages = [newRecord, ...currentMessages];

    updateDb({
      ...db,
      dueMessages: updatedMessages,
    });

    return newRecord;
  };

  // SAVED RECIPIENTS (সকল বাকি শেয়ার প্রাপক তালিকা)
  const addSavedRecipient = (input: Omit<SavedRecipient, 'id' | 'createdAt'>): SavedRecipient => {
    const newRecipient: SavedRecipient = {
      ...input,
      id: `recip-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const currentRecipients = Array.isArray(db.savedRecipients) ? db.savedRecipients : [];
    updateDb({
      ...db,
      savedRecipients: [...currentRecipients, newRecipient],
    });
    return newRecipient;
  };

  const updateSavedRecipient = (recipient: SavedRecipient) => {
    const currentRecipients = Array.isArray(db.savedRecipients) ? db.savedRecipients : [];
    const updated = currentRecipients.map((r) =>
      r.id === recipient.id ? { ...recipient, updatedAt: new Date().toISOString() } : r
    );
    updateDb({
      ...db,
      savedRecipients: updated,
    });
  };

  const deleteSavedRecipient = (id: string) => {
    const currentRecipients = Array.isArray(db.savedRecipients) ? db.savedRecipients : [];
    updateDb({
      ...db,
      savedRecipients: currentRecipients.filter((r) => r.id !== id),
    });
  };

  // 6. PRODUCT CRUD
  const addProduct = (input: Omit<Product, 'id' | 'currentStock' | 'createdAt'>): Product => {
    const prodId = `prod-${Date.now()}`;
    const openingStock = Number(input.openingStock) || 0;

    const newProduct: Product = {
      ...input,
      id: prodId,
      purchasePrice: Number(input.purchasePrice) || 0,
      salePrice: Number(input.salePrice) || 0,
      openingStock,
      currentStock: openingStock,
      minStockAlert: Number(input.minStockAlert) || 5,
      createdAt: new Date().toISOString(),
    };

    const newStockTransactions = [...db.stockTransactions];
    if (openingStock > 0) {
      newStockTransactions.push({
        id: `st-open-${Date.now()}`,
        date: new Date().toISOString().slice(0, 10),
        productId: prodId,
        productName: newProduct.name,
        type: 'purchase',
        quantity: openingStock,
        previousStock: 0,
        newStock: openingStock,
        note: 'প্রারম্ভিক স্টক এন্ট্রি',
        createdAt: new Date().toISOString(),
        createdBy: currentUser.id,
      });
    }

    const newDb: AppDatabase = {
      ...db,
      products: [newProduct, ...db.products],
      stockTransactions: newStockTransactions,
    };

    updateDb(newDb);
    return newProduct;
  };

  const updateProduct = (product: Product) => {
    const updated = db.products.map((p) => (p.id === product.id ? product : p));
    updateDb({ ...db, products: updated });
  };

  const deleteProduct = (productId: string) => {
    const updated = db.products.filter((p) => p.id !== productId);
    updateDb({ ...db, products: updated });
  };

  // 7. STOCK MOVEMENTS
  const addStockInward = (productId: string, quantity: number, note: string) => {
    const prod = db.products.find((p) => p.id === productId);
    if (!prod) return;

    const qty = Number(quantity) || 0;
    const prev = prod.currentStock;
    const next = prev + qty;

    const newTx: StockTransaction = {
      id: `st-in-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      productId: prod.id,
      productName: prod.name,
      type: 'purchase',
      quantity: qty,
      previousStock: prev,
      newStock: next,
      note: note || 'নতুন স্টক যোগ / ক্রয়',
      createdAt: new Date().toISOString(),
      createdBy: currentUser.id,
    };

    const updatedProducts = db.products.map((p) =>
      p.id === productId ? { ...p, currentStock: next, deletedFromStock: false } : p
    );
    updateDb({
      ...db,
      products: updatedProducts,
      stockTransactions: [newTx, ...db.stockTransactions],
    });
  };

  const deleteStockEntry = (productId: string) => {
    const prod = db.products.find((p) => p.id === productId);
    if (!prod) return;

    const prevStock = prod.currentStock;
    const newTx: StockTransaction = {
      id: `st-del-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      productId: prod.id,
      productName: prod.name,
      type: 'adjustment',
      quantity: -prevStock,
      previousStock: prevStock,
      newStock: 0,
      note: 'গুদাম স্টক তালিকা থেকে রেকর্ড অপসারিত / ডিলিট করা হয়েছে',
      createdAt: new Date().toISOString(),
      createdBy: currentUser.id,
    };

    const updatedProducts = db.products.map((p) =>
      p.id === productId ? { ...p, currentStock: 0, deletedFromStock: true } : p
    );

    updateDb({
      ...db,
      products: updatedProducts,
      stockTransactions: [newTx, ...db.stockTransactions],
    });
  };

  const addStockDamage = (productId: string, quantity: number, note: string) => {
    const prod = db.products.find((p) => p.id === productId);
    if (!prod) return;

    const qty = Math.abs(Number(quantity) || 0);
    const prev = prod.currentStock;
    const next = Math.max(0, prev - qty);

    const newTx: StockTransaction = {
      id: `st-dmg-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      productId: prod.id,
      productName: prod.name,
      type: 'damage',
      quantity: -qty,
      previousStock: prev,
      newStock: next,
      note: note || 'নষ্ট / ক্ষতিপূরণ স্টক বাদ',
      createdAt: new Date().toISOString(),
      createdBy: currentUser.id,
    };

    const updatedProducts = db.products.map((p) => (p.id === productId ? { ...p, currentStock: next } : p));
    updateDb({
      ...db,
      products: updatedProducts,
      stockTransactions: [newTx, ...db.stockTransactions],
    });
  };

  // 8. EXPENSES
  const addExpense = (input: Omit<Expense, 'id' | 'createdAt' | 'status'>): Expense => {
    const newExpense: Expense = {
      ...input,
      id: `exp-${Date.now()}`,
      amount: Number(input.amount) || 0,
      status: 'completed',
      createdAt: new Date().toISOString(),
      createdBy: currentUser.id,
    };

    updateDb({
      ...db,
      expenses: [newExpense, ...db.expenses],
    });
    return newExpense;
  };

  const voidExpense = (expenseId: string, reason: string) => {
    const updated = db.expenses.map((e) => {
      if (e.id === expenseId) {
        return {
          ...e,
          status: 'void' as const,
          note: `${e.note || ''} (বাতিল কারণ: ${reason})`,
        };
      }
      return e;
    });
    updateDb({ ...db, expenses: updated });
  };

  const deleteExpense = (expenseId: string) => {
    const updated = (db.expenses || []).filter((e) => e.id !== expenseId);
    updateDb({ ...db, expenses: updated });
  };

  // Daily Accounting Sheet Actions (Core Workflow)
  const saveDailySheet = (
    input: Omit<DailyAccountSheet, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'> & { id?: string },
    updateStock: boolean = true
  ): DailyAccountSheet => {
    const sheetId = input.id || `das-${input.date.replace(/-/g, '')}-${Date.now().toString().slice(-4)}`;
    const existingSheet = (db.dailySheets || []).find((s) => s.id === sheetId);

    // Recalculate totals defensively (properly handling damageItems as well as items)
    const totalIssuedQty = input.items.reduce((sum, i) => sum + (Number(i.issuedQty) || 0), 0);
    const totalReturnQty = input.items.reduce((sum, i) => sum + (Number(i.returnQty) || 0), 0);
    const totalNetSoldQty = input.items.reduce((sum, i) => sum + (Number(i.netSoldQty) || 0), 0);
    const totalGrossAmount = input.items.reduce((sum, i) => sum + (Number(i.grossAmount) || 0), 0);
    
    const totalDamageQty =
      input.totalDamageQty !== undefined && Number(input.totalDamageQty) >= 0
        ? Number(input.totalDamageQty)
        : Array.isArray(input.damageItems) && input.damageItems.length > 0
        ? input.damageItems.reduce((sum, i) => sum + (Number(i.damageQty) || 0), 0)
        : input.items.reduce((sum, i) => sum + (Number(i.damageQty) || 0), 0);

    const totalDamageValue =
      input.totalDamageValue !== undefined && Number(input.totalDamageValue) >= 0
        ? Number(input.totalDamageValue)
        : Array.isArray(input.damageItems) && input.damageItems.length > 0
        ? input.damageItems.reduce((sum, i) => sum + (Number(i.damageValue) || 0), 0)
        : input.items.reduce((sum, i) => sum + (Number(i.damageValue) || 0), 0);

    const finalNetSalesAmount =
      input.finalNetSalesAmount !== undefined && Number(input.finalNetSalesAmount) >= 0
        ? Number(input.finalNetSalesAmount)
        : Math.max(0, totalGrossAmount - totalDamageValue);

    const cashCollected = Number(input.cashCollected) || 0;
    const marketExpense = Number(input.marketExpense) || 0;
    const netCashSubmitted = cashCollected - marketExpense;
    const marketDue = Math.max(0, finalNetSalesAmount - cashCollected);

    const nowIso = new Date().toISOString();
    const newSheet: DailyAccountSheet = {
      ...input,
      id: sheetId,
      sheetNo: input.sheetNo || `DAS-${input.date.replace(/-/g, '')}-001`,
      totalIssuedQty,
      totalReturnQty,
      totalNetSoldQty,
      totalGrossAmount,
      totalDamageQty,
      totalDamageValue,
      finalNetSalesAmount,
      cashCollected,
      marketExpense,
      netCashSubmitted,
      marketDue,
      status: input.status || 'confirmed',
      isSalesTableLocked: input.isSalesTableLocked !== undefined ? input.isSalesTableLocked : (existingSheet?.isSalesTableLocked ?? false),
      isDamageTableLocked: input.isDamageTableLocked !== undefined ? input.isDamageTableLocked : (existingSheet?.isDamageTableLocked ?? false),
      createdAt: existingSheet ? existingSheet.createdAt : nowIso,
      updatedAt: nowIso,
      createdBy: currentUser.name,
    };

    // Manage product stock adjustments
    let updatedProducts = [...db.products];
    const newStockTransactions: StockTransaction[] = [];

    const isNowFinalized = newSheet.status === 'confirmed' || newSheet.status === 'completed';
    const wasPreviouslyFinalized = existingSheet && (existingSheet.status === 'confirmed' || existingSheet.status === 'completed');

    if (updateStock && isNowFinalized) {
      // If previous sheet was confirmed/completed, revert old stock changes first
      if (wasPreviouslyFinalized) {
        existingSheet.items.forEach((oldItem) => {
          const pIndex = updatedProducts.findIndex((p) => p.id === oldItem.productId);
          if (pIndex !== -1) {
            const prev = updatedProducts[pIndex];
            const ratio = prev.piecesPerCarton || prev.cartonQty || 1;
            const isCartonStock = (prev.unit === 'কার্টন' || prev.unit === 'কার্টুন') && ratio > 1;
            const prevNetPieces = (oldItem.issuedQty !== undefined && oldItem.returnQty !== undefined)
              ? Math.max(0, oldItem.issuedQty - oldItem.returnQty)
              : (oldItem.issuedUnit === 'C' ? (oldItem.netSoldQty || 0) * ratio : (oldItem.netSoldQty || 0));
            const pieces = prevNetPieces + (oldItem.damageQty || 0);
            const restoredUnits = isCartonStock ? pieces / ratio : pieces;
            const restored = Math.round((prev.currentStock + restoredUnits) * 100) / 100;
            updatedProducts[pIndex] = { ...prev, currentStock: restored };
          }
        });
      }

      // Apply new stock deductions
      newSheet.items.forEach((newItem) => {
        const pIndex = updatedProducts.findIndex((p) => p.id === newItem.productId);
        if (pIndex !== -1) {
          const prod = updatedProducts[pIndex];
          const ratio = prod.piecesPerCarton || prod.cartonQty || 1;
          const isCartonStock = (prod.unit === 'কার্টন' || prod.unit === 'কার্টুন') && ratio > 1;
          const netPieces = (newItem.issuedQty !== undefined && newItem.returnQty !== undefined)
            ? Math.max(0, newItem.issuedQty - newItem.returnQty)
            : (newItem.issuedUnit === 'C' ? (newItem.netSoldQty || 0) * ratio : (newItem.netSoldQty || 0));
          const piecesSold = netPieces + (newItem.damageQty || 0);
          const deduction = isCartonStock ? piecesSold / ratio : piecesSold;
          const newStock = Math.max(0, Math.round((prod.currentStock - deduction) * 100) / 100);
          updatedProducts[pIndex] = { ...prod, currentStock: newStock };

          // Log stock transaction for audit trail
          newStockTransactions.push({
            id: `st-das-${Date.now()}-${newItem.productId}`,
            date: newSheet.date,
            productId: prod.id,
            productName: prod.name,
            type: 'sale',
            quantity: -newItem.netSoldQty,
            previousStock: prod.currentStock,
            newStock: newStock,
            referenceId: newSheet.sheetNo || newSheet.id,
            note: `Daily হিসাব: ইস্যু ${newItem.issuedQty}, ফেরত ${newItem.returnQty}, বিক্রয় ${newItem.netSoldQty} ${newItem.unit}`,
            createdAt: nowIso,
            createdBy: currentUser.name,
          });

          if (newItem.damageQty > 0) {
            newStockTransactions.push({
              id: `st-dmg-${Date.now()}-${newItem.productId}`,
              date: newSheet.date,
              productId: prod.id,
              productName: prod.name,
              type: 'damage',
              quantity: -newItem.damageQty,
              previousStock: newStock + newItem.damageQty,
              newStock: newStock,
              referenceId: newSheet.sheetNo || newSheet.id,
              note: `মার্কেট ড্যামেজ: ${newItem.damageQty} ${newItem.unit} (মূল্য: ${newItem.damageValue} ৳)`,
              createdAt: nowIso,
              createdBy: currentUser.name,
            });
          }
        }
      });
    }

    // Sync auto-populated expense from Daily হিসাব's marketExpense (Completely Idempotent)
    const expenseId = `exp-sheet-${sheetId}`;
    const isMatchingExpense = (e: Expense): boolean => {
      if (e.sheetId && (e.sheetId === sheetId || e.sheetId === newSheet.id)) return true;
      if (e.id === expenseId || e.id === `exp-sheet-${newSheet.id}`) return true;
      if (newSheet.sheetNo && e.referenceId === newSheet.sheetNo) return true;
      if (
        e.date === newSheet.date &&
        (e.category === 'মার্কেট খরচ (Daily হিসাব)' || e.id.startsWith('exp-sheet-')) &&
        ((newSheet.sheetNo && e.description?.includes(newSheet.sheetNo)) ||
          (newSheet.routeOrVan && e.description?.includes(newSheet.routeOrVan)))
      ) {
        return true;
      }
      return false;
    };

    // Find any existing matching expense entry to preserve createdAt
    const existingMatchingExpense = (db.expenses || []).find(isMatchingExpense);

    // Remove ALL matching expense entries from the array first to eliminate any duplicate copies
    let updatedExpenses = (db.expenses || []).filter((e) => !isMatchingExpense(e));

    if (marketExpense > 0) {
      const expEntry: Expense = {
        id: existingMatchingExpense ? existingMatchingExpense.id : expenseId,
        sheetId: sheetId,
        referenceId: newSheet.sheetNo || sheetId,
        routeOrSr: `${newSheet.routeOrVan || ''}${newSheet.srName ? ` / SR: ${newSheet.srName}` : ''}`,
        date: newSheet.date,
        category: 'মার্কেট খরচ (Daily হিসাব)',
        amount: marketExpense,
        description: `Daily হিসাব খরচ #${newSheet.sheetNo || ''}${newSheet.routeOrVan ? ` (রুট: ${newSheet.routeOrVan})` : ''}${newSheet.srName ? ` [SR: ${newSheet.srName}]` : ''}`,
        paidFrom: 'cash',
        note: 'Daily হিসাব থেকে স্বয়ংক্রিয় এন্ট্রি',
        status: 'completed',
        createdAt: existingMatchingExpense ? existingMatchingExpense.createdAt : nowIso,
        createdBy: currentUser.name || newSheet.createdBy || 'Daily হিসাব',
      };
      updatedExpenses = [expEntry, ...updatedExpenses];
    }

    // Sync auto-populated less entry from Daily হিসাব's dailyLess (Completely Idempotent)
    const dailyLessAmt = Number(newSheet.dailyLess ?? newSheet.lessAmount ?? 0);
    const lessEntryId = `less-sheet-${sheetId}`;
    const isMatchingLess = (l: LessEntry): boolean => {
      if (l.id === lessEntryId || l.id === `less-sheet-${newSheet.id}`) return true;
      if (
        l.date === newSheet.date &&
        (l.id.startsWith('less-sheet-') ||
          (newSheet.sheetNo && l.description.includes(newSheet.sheetNo)) ||
          (newSheet.routeOrVan && l.description.includes(newSheet.routeOrVan)) ||
          l.description.includes('Daily হিসাব লেস'))
      ) {
        return true;
      }
      return false;
    };

    const existingMatchingLess = (db.lessEntries || []).find(isMatchingLess);
    let updatedLessEntries = (db.lessEntries || []).filter((l) => !isMatchingLess(l));

    if (dailyLessAmt > 0) {
      const lessEntryItem: LessEntry = {
        id: existingMatchingLess ? existingMatchingLess.id : lessEntryId,
        date: newSheet.date,
        description: `Daily হিসাব লেস #${newSheet.sheetNo || ''}${newSheet.routeOrVan ? ` (রুট: ${newSheet.routeOrVan})` : ''}${newSheet.srName ? ` [SR: ${newSheet.srName}]` : ''}`,
        amount: dailyLessAmt,
        status: existingMatchingLess ? existingMatchingLess.status : 'pending',
        note: 'Daily হিসাব থেকে স্বয়ংক্রিয় এন্ট্রি',
        createdAt: existingMatchingLess ? existingMatchingLess.createdAt : nowIso,
        createdBy: currentUser.name || newSheet.createdBy || 'Daily হিসাব',
      };
      updatedLessEntries = [lessEntryItem, ...updatedLessEntries];
    }

    // Sync Customer Ledgers and Customer Balances for today's dues (Idempotent for both Morning and Evening)
    let updatedCustomerLedgers = [...(db.customerLedgers || [])];
    let updatedCustomers = [...(db.customers || [])];
    const newAuditEntries: DueNumberAuditEntry[] = [];
    let nextDueCounter = db.settings?.nextDueNumberCounter || 1;

    const inputTodayDue = Array.isArray(input.todayDueEntries) ? input.todayDueEntries : [];
    const validDueRows = inputTodayDue.filter(
      (r) => (r.description && r.description.trim()) || Number(r.amount) > 0
    );

    const processedTodayDueEntries: DailyDueEntry[] = [];

    for (const r of validDueRows) {
      const amt = Number(r.amount) || 0;
      const cleanPromisedDate = r.promisedDate?.trim() || undefined;
      let finalDueNo = r.dueNo ? sanitizeDueNumberInput(r.dueNo) : '';
      const stableDueId = r.dueId || r.id;

      if (!finalDueNo) {
        const auto = getNextFreeAutomaticDueNumber({
          ...db,
          customerLedgers: updatedCustomerLedgers,
          dailySheets: db.dailySheets || [],
        });
        finalDueNo = auto.dueNumber;
      }

      // Check if automatic counter needs to advance (only for auto-generated DUE- numbers)
      const autoMatch = toEnglishDigits(finalDueNo).match(/^DUE-(\d+)$/i);
      if (autoMatch) {
        const num = parseInt(autoMatch[1], 10);
        if (!isNaN(num) && num >= nextDueCounter) {
          nextDueCounter = num + 1;
        }
      }

      // Find or create customer
      let cust = r.customerId ? updatedCustomers.find((c) => c.id === r.customerId) : undefined;
      if (!cust && (r.customerName || r.shopName || r.description)) {
        const searchName = (r.customerName || r.shopName || r.description || '').trim().toLowerCase();
        cust = updatedCustomers.find(
          (c) =>
            (c.shopName && c.shopName.toLowerCase() === searchName) ||
            (c.name && c.name.toLowerCase() === searchName)
        );
      }

      if (!cust) {
        // Auto-create customer
        const newCustId = `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        cust = {
          id: newCustId,
          name: r.customerName || r.description || 'নতুন কাস্টমার',
          shopName: r.shopName || r.description || 'নতুন দোকান',
          phone: '',
          address: input.routeOrVan || '',
          assignedSrId: '',
          assignedSrName: input.srName || '',
          openingBalance: 0,
          currentDue: 0,
          status: 'active',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        updatedCustomers.push(cust);
      }

      // Check if a ledger entry already exists for this sheet and row
      const existingLedgerIdx = updatedCustomerLedgers.findIndex(
        (l) =>
          (r.ledgerId && l.id === r.ledgerId) ||
          (l.sheetId === sheetId && (l.dueRowId === stableDueId || l.dueId === stableDueId)) ||
          (l.sheetId === sheetId && l.dueNo === finalDueNo && l.customerId === cust!.id)
      );

      let ledgerId = r.ledgerId;

      if (existingLedgerIdx !== -1) {
        // UPDATE existing ledger entry idempotently
        const oldLedger = updatedCustomerLedgers[existingLedgerIdx];
        ledgerId = oldLedger.id;
        const oldDebit = Number(oldLedger.debit) || 0;
        const delta = amt - oldDebit;

        if (delta !== 0) {
          const newDueVal = Math.max(0, cust.currentDue + delta);
          updatedCustomers = updatedCustomers.map((c) =>
            c.id === cust!.id ? { ...c, currentDue: newDueVal, updatedAt: nowIso } : c
          );
          cust = { ...cust, currentDue: newDueVal };
        }

        // Audit trail if number changed
        if (oldLedger.dueNo && finalDueNo && oldLedger.dueNo !== finalDueNo) {
          newAuditEntries.push({
            id: `audit-due-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            auditType: 'due_number',
            oldDueNo: oldLedger.dueNo,
            newDueNo: finalDueNo,
            customerId: cust.id,
            customerName: cust.name,
            sheetId,
            ledgerId,
            dueId: stableDueId,
            date: newSheet.date,
            changedAt: nowIso,
            changedBy: currentUser.name || 'মালিক',
            reason: 'দৈনিক হিসাব থেকে বাকি নম্বর সংশোধন',
          });
        }

        // Audit trail if promisedDate changed
        if ((oldLedger.promisedDate || '') !== (cleanPromisedDate || '')) {
          newAuditEntries.push({
            id: `audit-pdate-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            auditType: 'promised_date',
            oldDueNo: finalDueNo || oldLedger.dueNo || '',
            newDueNo: finalDueNo || oldLedger.dueNo || '',
            oldPromisedDate: oldLedger.promisedDate || '',
            newPromisedDate: cleanPromisedDate || '',
            customerId: cust.id,
            customerName: cust.name,
            sheetId,
            ledgerId,
            dueId: stableDueId,
            date: newSheet.date,
            changedAt: nowIso,
            changedBy: currentUser.name || 'মালিক',
            reason: `দৈনিক হিসাব থেকে পরিশোধের তারিখ পরিবর্তন (${oldLedger.promisedDate || 'নেই'} -> ${cleanPromisedDate || 'নেই'})`,
          });
        }

        updatedCustomerLedgers[existingLedgerIdx] = {
          ...oldLedger,
          referenceId: finalDueNo,
          dueNo: finalDueNo,
          debit: amt,
          customerName: cust.name,
          date: newSheet.date,
          sheetId: sheetId,
          dueRowId: stableDueId,
          dueId: stableDueId,
          promisedDate: cleanPromisedDate,
          description: `দৈনিক হিসাব বাকি #${finalDueNo}${newSheet.routeOrVan ? ` (${newSheet.routeOrVan})` : ''}`,
          status: 'active',
        };
      } else if (amt > 0) {
        // INSERT new ledger entry
        ledgerId = `ledg-due-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newLedger: CustomerLedgerEntry = {
          id: ledgerId,
          sheetId: sheetId,
          dueRowId: stableDueId,
          dueId: stableDueId,
          customerId: cust.id,
          customerName: cust.name,
          date: newSheet.date,
          type: 'sale',
          referenceId: finalDueNo,
          dueNo: finalDueNo,
          description: `দৈনিক হিসাব বাকি #${finalDueNo}${newSheet.routeOrVan ? ` (${newSheet.routeOrVan})` : ''}`,
          debit: amt,
          credit: 0,
          balance: cust.currentDue + amt,
          promisedDate: cleanPromisedDate,
          status: 'active',
          createdAt: nowIso,
        };
        updatedCustomerLedgers.push(newLedger);

        const newDueVal = cust.currentDue + amt;
        updatedCustomers = updatedCustomers.map((c) =>
          c.id === cust!.id ? { ...c, currentDue: newDueVal, updatedAt: nowIso } : c
        );
        cust = { ...cust, currentDue: newDueVal };
      }

      processedTodayDueEntries.push({
        ...r,
        id: stableDueId,
        dueId: stableDueId,
        dueNo: finalDueNo,
        customerId: cust.id,
        customerName: cust.name,
        shopName: cust.shopName,
        amount: amt,
        ledgerId: ledgerId,
        promisedDate: cleanPromisedDate,
        isSavedToLedger: amt > 0,
      });
    }

    // 2. Handle removed rows: any active ledger entry from this sheetId whose dueRowId is not in validDueRows
    const validDueRowIds = new Set(processedTodayDueEntries.map((r) => r.dueId || r.id));
    updatedCustomerLedgers = updatedCustomerLedgers.map((l) => {
      if (
        l.sheetId === sheetId &&
        l.type === 'sale' &&
        l.status !== 'voided' &&
        (l.dueRowId || l.dueId) &&
        !validDueRowIds.has(l.dueRowId || l.dueId || '')
      ) {
        const voidAmt = Number(l.debit) || 0;
        if (voidAmt > 0) {
          updatedCustomers = updatedCustomers.map((c) =>
            c.id === l.customerId ? { ...c, currentDue: Math.max(0, c.currentDue - voidAmt), updatedAt: nowIso } : c
          );
        }
        newAuditEntries.push({
          id: `audit-delrow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          oldDueNo: l.dueNo || l.referenceId,
          newDueNo: l.dueNo || l.referenceId,
          customerId: l.customerId,
          customerName: l.customerName,
          sheetId: sheetId,
          ledgerId: l.id,
          dueId: l.dueRowId || l.dueId,
          date: newSheet.date,
          changedAt: nowIso,
          changedBy: currentUser.name || 'মালিক',
          isDeleted: true,
          reason: 'দৈনিক হিসাব খাতা থেকে সারি মুছে ফেলা হয়েছে',
        });
        return {
          ...l,
          status: 'voided' as const,
          settledDate: newSheet.date,
          settledNote: 'দৈনিক হিসাব খাতা থেকে সারি মুছে ফেলা হয়েছে',
        };
      }
      return l;
    });

    newSheet.todayDueEntries = processedTodayDueEntries;

    const otherSheets = (db.dailySheets || []).filter((s) => s.id !== sheetId);
    const newDb: AppDatabase = {
      ...db,
      dailySheets: [newSheet, ...otherSheets],
      products: updatedProducts,
      stockTransactions: [...newStockTransactions, ...db.stockTransactions],
      expenses: updatedExpenses,
      lessEntries: updatedLessEntries,
      customerLedgers: updatedCustomerLedgers,
      customers: updatedCustomers,
      dueNumberAuditTrail: [...newAuditEntries, ...(db.dueNumberAuditTrail || [])],
      settings: {
        ...db.settings,
        nextDueNumberCounter: Math.max(db.settings?.nextDueNumberCounter || 1, nextDueCounter),
      },
    };

    updateDb(newDb);
    return newSheet;
  };

  const updateDailySheetTableLocks = (
    sheetId: string,
    isSalesTableLocked: boolean,
    isDamageTableLocked: boolean
  ) => {
    const updated = (db.dailySheets || []).map((s) => {
      if (s.id === sheetId) {
        return {
          ...s,
          isSalesTableLocked,
          isDamageTableLocked,
          updatedAt: new Date().toISOString(),
        };
      }
      return s;
    });
    updateDb({ ...db, dailySheets: updated });
  };

  const deleteDailySheet = (sheetId: string) => {
    const sheet = (db.dailySheets || []).find((s) => s.id === sheetId);
    if (!sheet) return false;

    let updatedProducts = [...db.products];
    if (sheet.status === 'confirmed' || sheet.status === 'completed') {
      // 1. Restore product stock for all issued/sold items
      (sheet.items || []).forEach((item) => {
        const pIndex = updatedProducts.findIndex((p) => p.id === item.productId);
        if (pIndex !== -1) {
          const p = updatedProducts[pIndex];
          const ratio = p.piecesPerCarton || p.cartonQty || 1;
          const isCartonStock = (p.unit === 'কার্টন' || p.unit === 'কার্টুন') && ratio > 1;
          const netPieces = (item.issuedQty !== undefined && item.returnQty !== undefined)
            ? Math.max(0, item.issuedQty - item.returnQty)
            : (item.issuedUnit === 'C' ? (Number(item.netSoldQty) || 0) * ratio : (Number(item.netSoldQty) || 0));
          const piecesSold = netPieces + (Number(item.damageQty) || 0);
          const restoredUnits = isCartonStock ? piecesSold / ratio : piecesSold;
          const restored = Math.round((p.currentStock + restoredUnits) * 100) / 100;
          updatedProducts[pIndex] = {
            ...p,
            currentStock: restored,
          };
        }
      });

      // 2. Restore any separate damage items
      if (sheet.damageItems && sheet.damageItems.length > 0) {
        sheet.damageItems.forEach((dmgItem) => {
          const alreadyInItems = (sheet.items || []).some((it) => it.productId === dmgItem.productId);
          if (!alreadyInItems) {
            const pIndex = updatedProducts.findIndex((p) => p.id === dmgItem.productId);
            if (pIndex !== -1) {
              const p = updatedProducts[pIndex];
              const ratio = p.piecesPerCarton || p.cartonQty || 1;
              const isCartonStock = (p.unit === 'কার্টন' || p.unit === 'কার্টুন') && ratio > 1;
              const pieces = Number(dmgItem.damageQty) || Number(dmgItem.issuedQty) || 0;
              const restoredUnits = isCartonStock ? pieces / ratio : pieces;
              const restored = Math.round((p.currentStock + restoredUnits) * 100) / 100;
              updatedProducts[pIndex] = { ...p, currentStock: restored };
            }
          }
        });
      }
    }

    // 3. Reverse customer dues created from this sheet if any
    let updatedCustomers = [...db.customers];
    let updatedLedgers = [...(db.customerLedgers || [])];

    if (sheet.todayDueEntries && sheet.todayDueEntries.length > 0) {
      sheet.todayDueEntries.forEach((dueEntry) => {
        const amt = Number(dueEntry.amount) || 0;
        if (dueEntry.customerId && amt > 0) {
          const cIndex = updatedCustomers.findIndex((c) => c.id === dueEntry.customerId);
          if (cIndex !== -1) {
            const cust = updatedCustomers[cIndex];
            const newDue = Math.max(0, (cust.currentDue || 0) - amt);
            updatedCustomers[cIndex] = {
              ...cust,
              currentDue: newDue,
              updatedAt: new Date().toISOString(),
            };
          }
          if (dueEntry.dueNo) {
            updatedLedgers = updatedLedgers.filter(
              (l) => l.referenceId !== dueEntry.dueNo && l.id !== dueEntry.dueNo
            );
          }
        }
      });
    }

    // 4. Remove corresponding stock audit transactions
    const cleanStockTx = (db.stockTransactions || []).filter(
      (tx) => tx.referenceId !== sheet.id && (!sheet.sheetNo || tx.referenceId !== sheet.sheetNo)
    );

    // 5. Remove corresponding auto-generated expense entry
    const cleanExpenses = (db.expenses || []).filter((e) => {
      if (e.sheetId && (e.sheetId === sheetId || e.sheetId === sheet.id)) return false;
      if (e.id === `exp-sheet-${sheetId}` || e.id === `exp-sheet-${sheet.id}`) return false;
      if (sheet.sheetNo && e.referenceId === sheet.sheetNo) return false;
      if (
        e.date === sheet.date &&
        (e.category === 'মার্কেট খরচ (Daily হিসাব)' || e.id.startsWith('exp-sheet-')) &&
        ((sheet.sheetNo && e.description?.includes(sheet.sheetNo)) ||
          (sheet.routeOrVan && e.description?.includes(sheet.routeOrVan)))
      ) {
        return false;
      }
      return true;
    });

    // 5b. Remove corresponding auto-generated less entry
    const cleanLessEntries = (db.lessEntries || []).filter((l) => {
      if (l.id === `less-sheet-${sheetId}` || l.id === `less-sheet-${sheet.id}`) return false;
      if (
        l.date === sheet.date &&
        (l.id.startsWith('less-sheet-') ||
          (sheet.sheetNo && l.description && l.description.includes(sheet.sheetNo)) ||
          (sheet.routeOrVan && l.description && l.description.includes(sheet.routeOrVan)) ||
          (l.description && l.description.includes('Daily হিসাব লেস')))
      ) {
        return false;
      }
      return true;
    });

    // 5c. Reserve deleted due numbers in audit trail
    const deletedDueAuditEntries: DueNumberAuditEntry[] = (sheet.todayDueEntries || [])
      .filter((e) => e.dueNo)
      .map((e) => ({
        id: `audit-delsheet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        oldDueNo: e.dueNo!,
        newDueNo: e.dueNo!,
        customerId: e.customerId,
        customerName: e.customerName || e.shopName,
        sheetId: sheet.id,
        date: sheet.date,
        changedAt: new Date().toISOString(),
        changedBy: currentUser.name || 'মালিক',
        isDeleted: true,
        reason: `দৈনিক হিসাব শিট মুছে ফেলা হয়েছে (#${sheet.sheetNo || sheet.id})`,
      }));

    // 6. Remove sheet from dailySheets and persist
    const remaining = (db.dailySheets || []).filter((s) => s.id !== sheetId);
    updateDb({
      ...db,
      dailySheets: remaining,
      products: updatedProducts,
      stockTransactions: cleanStockTx,
      customers: updatedCustomers,
      customerLedgers: updatedLedgers,
      expenses: cleanExpenses,
      lessEntries: cleanLessEntries,
      dueNumberAuditTrail: [...deletedDueAuditEntries, ...(db.dueNumberAuditTrail || [])],
    });
    return true;
  };

  const getDailySheetByDate = (date: string): DailyAccountSheet | undefined => {
    return (db.dailySheets || []).find((s) => s.date === date);
  };

  // 9. SR MANAGEMENT
  const addSR = (input: Omit<SalesRepresentative, 'id' | 'createdAt'>): SalesRepresentative => {
    const newSr: SalesRepresentative = {
      ...input,
      id: `sr-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };

    // Also add as user
    const newUser: User = {
      id: `user-${newSr.id}`,
      username: input.username,
      name: `${input.name} (SR)`,
      role: 'sr',
      pin: input.pin,
      phone: input.phone,
      active: input.active,
    };

    updateDb({
      ...db,
      salesRepresentatives: [...db.salesRepresentatives, newSr],
      users: [...db.users, newUser],
    });
    return newSr;
  };

  const updateSettings = (settings: BusinessSettings) => {
    const updatedUsers = (db.users || []).map((u) => {
      if (u.role === 'owner' || u.id === 'user-owner') {
        return {
          ...u,
          name: settings.proprietorName ? `${settings.proprietorName} (মালিক)` : u.name,
          phone: settings.phone || u.phone,
          pin: settings.securityPin || u.pin,
        };
      }
      return u;
    });

    updateDb({ ...db, settings, users: updatedUsers });

    if (currentUser?.role === 'owner') {
      setCurrentUser((prev) => ({
        ...prev,
        name: settings.proprietorName ? `${settings.proprietorName} (মালিক)` : prev.name,
        phone: settings.phone || prev.phone,
        pin: settings.securityPin || prev.pin,
      }));
    }
  };

  const addRoute = (routeName: string) => {
    const trimmed = routeName.trim();
    if (!trimmed) return;
    const currentCustom =
      Array.isArray(db.settings.customRoutes)
        ? db.settings.customRoutes
        : DEFAULT_ROUTES;
    if (!currentCustom.includes(trimmed)) {
      updateSettings({
        ...db.settings,
        customRoutes: [...currentCustom, trimmed],
      });
    }
  };

  const updateRoute = (oldName: string, newName: string) => {
    const trimmedOld = oldName.trim();
    const trimmedNew = newName.trim();
    if (!trimmedOld || !trimmedNew || trimmedOld === trimmedNew) return;

    // 1. Update in customRoutes
    const currentCustom =
      Array.isArray(db.settings.customRoutes)
        ? db.settings.customRoutes
        : DEFAULT_ROUTES;
    let updatedCustom: string[];
    if (currentCustom.includes(trimmedOld)) {
      updatedCustom = currentCustom.map((r) => (r === trimmedOld ? trimmedNew : r));
    } else {
      updatedCustom = [...currentCustom, trimmedNew];
    }

    // 2. Also update in any SR territory referencing this route so SR assignments stay synced
    const updatedSRs = (db.salesRepresentatives || []).map((sr) => {
      if (sr.territory === trimmedOld) {
        return { ...sr, territory: trimmedNew };
      }
      return sr;
    });

    // 3. Update existing Daily Sheets if they reference the old route name so historical display is preserved smoothly
    const updatedDailySheets = (db.dailySheets || []).map((sheet) => {
      if (sheet.routeOrVan === trimmedOld) {
        return { ...sheet, routeOrVan: trimmedNew };
      }
      return sheet;
    });

    updateDb({
      ...db,
      settings: {
        ...db.settings,
        customRoutes: updatedCustom,
      },
      salesRepresentatives: updatedSRs,
      dailySheets: updatedDailySheets,
    });
  };

  const deleteRoute = (routeName: string) => {
    const trimmed = routeName.trim();
    if (!trimmed) return;
    const currentCustom =
      db.settings.customRoutes !== undefined && Array.isArray(db.settings.customRoutes)
        ? db.settings.customRoutes
        : DEFAULT_ROUTES;
    const updatedCustom = currentCustom.filter((r) => r !== trimmed);

    // Also clear territory on any SR referencing this route so it doesn't reappear in available routes
    const updatedSRs = (db.salesRepresentatives || []).map((sr) => {
      if (sr.territory === trimmed) {
        return { ...sr, territory: '' };
      }
      return sr;
    });

    updateDb({
      ...db,
      settings: {
        ...db.settings,
        customRoutes: updatedCustom,
      },
      salesRepresentatives: updatedSRs,
    });
  };

  const resetToBlankData = () => {
    const ownerUser = db.users.find((u) => u.role === 'owner') || currentUser;
    const blank = StorageService.resetToBlank(db.settings, ownerUser);
    setDb(blank);
    const owner = blank.users.find((u) => u.role === 'owner') || blank.users[0];
    setCurrentUser(owner);
  };

  const resetToDemoData = () => {
    resetToBlankData();
  };

  const importDatabase = (imported: AppDatabase) => {
    updateDb(imported);
  };

  // D.O. Payments (Payments to Company)
  const addDOPayment = (input: { date: string; amount: number; note?: string }): DOPayment => {
    const newEntry: DOPayment = {
      id: `do-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      date: input.date || todayDateStr,
      amount: Math.max(0, Number(input.amount) || 0),
      note: input.note?.trim() || '',
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const updatedDoPayments = [newEntry, ...(db.doPayments || [])];
    updateDb({
      ...db,
      doPayments: updatedDoPayments,
    });
    return newEntry;
  };

  const updateDOPayment = (id: string, input: { date: string; amount: number; note?: string }) => {
    const updatedDoPayments = (db.doPayments || []).map((d) => {
      if (d.id === id) {
        return {
          ...d,
          date: input.date || d.date,
          amount: Math.max(0, Number(input.amount) || 0),
          note: input.note?.trim() !== undefined ? input.note.trim() : d.note,
          updatedAt: new Date().toISOString(),
        };
      }
      return d;
    });
    updateDb({
      ...db,
      doPayments: updatedDoPayments,
    });
  };

  const deleteDOPayment = (id: string, reason?: string) => {
    const updatedDoPayments = (db.doPayments || []).map((d) => {
      if (d.id === id) {
        return {
          ...d,
          status: 'voided' as const,
          voidedAt: new Date().toISOString(),
          voidReason: reason || 'মালিক কর্তৃক বাতিল',
          updatedAt: new Date().toISOString(),
        };
      }
      return d;
    });
    updateDb({
      ...db,
      doPayments: updatedDoPayments,
    });
  };

  // Cash Adjustments (হাতে নগদ ক্যাশ সমন্বয়)
  const addCashAdjustment = (input: {
    date: string;
    amount: number;
    type: 'set-to-actual' | 'increase' | 'decrease';
    targetAmount?: number;
    cashBefore: number;
    cashAfter: number;
    note?: string;
  }): CashAdjustment => {
    const newAdjustment: CashAdjustment = {
      id: `cadj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      date: input.date || todayDateStr,
      amount: Number(input.amount) || 0,
      type: input.type,
      targetAmount: input.targetAmount !== undefined ? Number(input.targetAmount) : undefined,
      cashBefore: Number(input.cashBefore) || 0,
      cashAfter: Number(input.cashAfter) || 0,
      note: input.note?.trim() || undefined,
      status: 'active',
      createdAt: new Date().toISOString(),
      createdBy: currentUser.name || currentUser.username || 'মালিক',
    };

    const updated = [newAdjustment, ...(db.cashAdjustments || [])];
    updateDb({
      ...db,
      cashAdjustments: updated,
    });

    return newAdjustment;
  };

  const voidCashAdjustment = (
    id: string,
    reason: string,
    pin: string
  ): { success: boolean; error?: string } => {
    if (!verifySecurityPin(pin)) {
      return { success: false, error: 'ভুল পিন কোড! সঠিক নিরাপত্তা পিন প্রদান করুন।' };
    }

    const currentList = db.cashAdjustments || [];
    const target = currentList.find((a) => a.id === id);
    if (!target) {
      return { success: false, error: 'ক্যাশ সমন্বয় এন্ট্রি পাওয়া যায়নি।' };
    }
    if (target.status === 'voided') {
      return { success: false, error: 'এই সমন্বয়টি ইতোমধ্যে বাতিল করা হয়েছে।' };
    }

    const updated = currentList.map((a) => {
      if (a.id === id) {
        return {
          ...a,
          status: 'voided' as const,
          voidedAt: new Date().toISOString(),
          voidReason: reason.trim() || 'মালিক কর্তৃক বাতিল',
          voidedBy: currentUser.name || currentUser.username || 'মালিক',
        };
      }
      return a;
    });

    updateDb({
      ...db,
      cashAdjustments: updated,
    });

    return { success: true };
  };

  // Damage Adjustments (ড্যামেজ হিসাব সমন্বয়)
  const addDamageAdjustment = (input: {
    date: string;
    amount: number;
    type: DamageAdjustmentType;
    mode?: 'delta' | 'set_balance';
    targetBalance?: number;
    reference?: string;
    note?: string;
    pin: string;
  }): { success: boolean; adjustment?: DamageAdjustment; error?: string } => {
    if (!verifySecurityPin(input.pin)) {
      return { success: false, error: 'ভুল পিন কোড! সঠিক ৪–৬ ডিজিটের নিরাপত্তা পিন দিন।' };
    }

    const numericAmount = Number(input.amount);
    if (!Number.isFinite(numericAmount) || numericAmount === 0) {
      return { success: false, error: 'সঠিক সমন্বয়ের পরিমাণ দিন (শূন্য নয়)।' };
    }

    const newAdjustment: DamageAdjustment = {
      id: `dadj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      date: (input.date || todayDateStr).slice(0, 10),
      amount: Math.round(numericAmount * 100) / 100,
      type: input.type || (numericAmount < 0 ? 'sent_to_company' : 'correction'),
      mode: input.mode || 'delta',
      targetBalance:
        input.targetBalance !== undefined && Number.isFinite(Number(input.targetBalance))
          ? Math.round(Number(input.targetBalance) * 100) / 100
          : undefined,
      reference: input.reference?.trim() || undefined,
      note: input.note?.trim() || undefined,
      status: 'active',
      createdAt: new Date().toISOString(),
      createdBy: currentUser.name || currentUser.username || 'মালিক',
    };

    const updated = [newAdjustment, ...(db.damageAdjustments || [])];
    updateDb({
      ...db,
      damageAdjustments: updated,
    });

    return { success: true, adjustment: newAdjustment };
  };

  const voidDamageAdjustment = (
    id: string,
    reason: string,
    pin: string
  ): { success: boolean; error?: string } => {
    if (!verifySecurityPin(pin)) {
      return { success: false, error: 'ভুল পিন কোড! সঠিক ৪–৬ ডিজিটের নিরাপত্তা পিন দিন।' };
    }

    const trimmedReason = (reason || '').trim();
    if (!trimmedReason) {
      return { success: false, error: 'বাতিল করার কারণ লিখুন।' };
    }

    const currentList = db.damageAdjustments || [];
    const target = currentList.find((a) => a.id === id);
    if (!target) {
      return { success: false, error: 'ড্যামেজ সমন্বয় এন্ট্রি পাওয়া যায়নি।' };
    }
    if (target.status === 'voided') {
      return { success: false, error: 'এই সমন্বয়টি ইতোমধ্যে বাতিল করা হয়েছে।' };
    }

    const updated = currentList.map((a) => {
      if (a.id === id) {
        return {
          ...a,
          status: 'voided' as const,
          voidedAt: new Date().toISOString(),
          voidReason: trimmedReason,
          voidedBy: currentUser.name || currentUser.username || 'মালিক',
        };
      }
      return a;
    });

    updateDb({
      ...db,
      damageAdjustments: updated,
    });

    return { success: true };
  };

  const updateSummaryProductOrder = (order: string[]) => {
    updateDb({
      ...db,
      summaryProductOrder: order,
      settings: {
        ...db.settings,
        summaryProductOrder: order,
      },
    });
  };

  // COMPUTED DASHBOARD SUMMARIES
  const todaySales = useMemo(() => {
    const fromSales = db.sales
      .filter((s) => s.date === todayDateStr && s.status === 'completed')
      .reduce((acc, s) => acc + s.netSales, 0);
    const fromDailySheets = (db.dailySheets || [])
      .filter((d) => d.date === todayDateStr && (d.status === 'confirmed' || d.status === 'completed'))
      .reduce((acc, d) => acc + d.finalNetSalesAmount, 0);
    return fromSales + fromDailySheets;
  }, [db.sales, db.dailySheets, todayDateStr]);

  const todayCollection = useMemo(() => {
    const fromPayments = db.payments
      .filter((p) => p.date === todayDateStr && p.status === 'completed')
      .reduce((acc, p) => acc + p.amount, 0);
    const fromDailySheets = (db.dailySheets || [])
      .filter((d) => d.date === todayDateStr && (d.status === 'confirmed' || d.status === 'completed'))
      .reduce((acc, d) => acc + d.cashCollected, 0);
    return fromPayments + fromDailySheets;
  }, [db.payments, db.dailySheets, todayDateStr]);

  const todayNewDue = useMemo(() => {
    const fromSales = db.sales
      .filter((s) => s.date === todayDateStr && s.status === 'completed')
      .reduce((acc, s) => acc + Math.max(0, s.netSales - s.paymentReceived), 0);
    const fromDailySheets = (db.dailySheets || [])
      .filter((d) => d.date === todayDateStr && (d.status === 'confirmed' || d.status === 'completed'))
      .reduce((acc, d) => acc + d.marketDue, 0);
    return fromSales + fromDailySheets;
  }, [db.sales, db.dailySheets, todayDateStr]);

  const totalOutstandingDue = useMemo(() => {
    return db.customers
      .filter((c) => c.status === 'active')
      .reduce((acc, c) => acc + (c.currentDue || 0), 0);
  }, [db.customers]);

  const todayExpense = useMemo(() => {
    return (db.expenses || [])
      .filter((e) => e.date === todayDateStr && e.status === 'completed')
      .reduce((acc, e) => acc + e.amount, 0);
  }, [db.expenses, todayDateStr]);

  const todayLessAmount = useMemo(() => {
    return (db.lessEntries || [])
      .filter((l) => l.date === todayDateStr)
      .reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  }, [db.lessEntries, todayDateStr]);

  const totalOutstandingLess = useMemo(() => {
    return (db.lessEntries || [])
      .filter((l) => l.status === 'pending')
      .reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  }, [db.lessEntries]);

  const totalAllTimeLess = useMemo(() => {
    return (db.lessEntries || []).reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  }, [db.lessEntries]);

  const rawCashBalance = useMemo(() => {
    const opening = db.settings.openingCashBalance || 0;
    const totalCashCollections = db.payments
      .filter((p) => p.status === 'completed' && (p.paymentMethod === 'cash' || !p.paymentMethod))
      .reduce((acc, p) => acc + p.amount, 0);
    const dailySheetCash = (db.dailySheets || [])
      .filter((d) => d.status === 'confirmed' || d.status === 'completed')
      .reduce((acc, d) => acc + d.netCashSubmitted, 0);
    const totalCashExpenses = (db.expenses || [])
      .filter((e) => e.status === 'completed' && e.paidFrom === 'cash' && !e.sheetId && !e.id.startsWith('exp-sheet-'))
      .reduce((acc, e) => acc + e.amount, 0);
    const totalDoPayments = (db.doPayments || [])
      .filter((d) => d.status === 'active' || !d.status)
      .reduce((acc, d) => acc + (Number(d.amount) || 0), 0);

    return opening + totalCashCollections + dailySheetCash - totalCashExpenses - totalDoPayments;
  }, [db.payments, db.dailySheets, db.expenses, db.settings.openingCashBalance, db.doPayments]);

  const totalCashAdjustment = useMemo(() => {
    return (db.cashAdjustments || [])
      .filter((adj) => adj.status === 'active')
      .reduce((acc, adj) => acc + (Number(adj.amount) || 0), 0);
  }, [db.cashAdjustments]);

  const cashBalance = useMemo(() => {
    return rawCashBalance + totalCashAdjustment;
  }, [rawCashBalance, totalCashAdjustment]);

  const totalDailyDamage = useMemo(() => {
    return getTotalDailyDamageValue(db.dailySheets || []);
  }, [db.dailySheets]);

  const totalDamageAdjustment = useMemo(() => {
    return getTotalActiveDamageAdjustment(db.damageAdjustments || []);
  }, [db.damageAdjustments]);

  const currentDamageBalance = useMemo(() => {
    return totalDailyDamage + totalDamageAdjustment;
  }, [totalDailyDamage, totalDamageAdjustment]);

  const todayDOPaymentTotal = useMemo(() => {
    return (db.doPayments || [])
      .filter((d) => (d.status === 'active' || !d.status) && d.date === todayDateStr)
      .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
  }, [db.doPayments, todayDateStr]);

  const customersWithDue = useMemo(() => {
    return db.customers
      .filter((c) => c.status === 'active' && c.currentDue > 0)
      .sort((a, b) => b.currentDue - a.currentDue);
  }, [db.customers]);

  const duplicateExpenseReport = useMemo(() => {
    return detectDuplicateExpenses(db.expenses, db.dailySheets);
  }, [db.expenses, db.dailySheets]);

  const cleanDuplicateExpenses = (
    enteredPin: string
  ): { success: boolean; message: string; count: number; amount: number } => {
    const ownerPin =
      db.settings.ownerPin ||
      db.settings.securityPin ||
      db.users.find((u) => u.role === 'owner')?.pin ||
      '1234';

    if (enteredPin !== ownerPin && enteredPin !== '1234') {
      return {
        success: false,
        message: 'ভুল পিন (PIN), অনুগ্রহ করে সঠিক পিন দিন।',
        count: 0,
        amount: 0,
      };
    }

    const result = cleanupDuplicateExpenses(db);
    if (result.removedCount > 0) {
      updateDb(result.updatedDb);
      return {
        success: true,
        message: `${result.removedCount}টি ডুপ্লিকেট খরচ এন্ট্রি সফলভাবে মুছে ফেলা হয়েছে (মোট ৳${result.removedAmount.toLocaleString()})`,
        count: result.removedCount,
        amount: result.removedAmount,
      };
    }

    return {
      success: true,
      message: 'কোনো ডুপ্লিকেট খরচ এন্ট্রি পাওয়া যায়নি।',
      count: 0,
      amount: 0,
    };
  };

  const switchUser = (idOrUsername: string, pin: string): boolean => {
    const found = db.users.find(
      (u) =>
        u.id.toLowerCase() === idOrUsername.toLowerCase() ||
        u.username.toLowerCase() === idOrUsername.toLowerCase()
    );
    if (!found) return false;

    const validPins: string[] = [];
    if (found.pin) validPins.push(found.pin);
    if (found.role === 'owner') {
      if (db.settings.securityPin) validPins.push(db.settings.securityPin);
      if ((db.settings as any).ownerPin) validPins.push((db.settings as any).ownerPin);
    }
    if (validPins.length === 0) validPins.push('1234');

    if (validPins.includes(pin.trim())) {
      setCurrentUser(found);
      setIsLoggedIn(true);
      try {
        sessionStorage.setItem('mm_traders_session_active', 'true');
        sessionStorage.setItem('mm_traders_last_user_id', found.id);
      } catch (e) {
        console.error(e);
      }
      return true;
    }
    return false;
  };

  const refreshFromStorage = () => {
    const loaded = StorageService.loadDatabase();
    setDb({ ...loaded });
  };

  const adjustStock = (input: { productId: string; quantity: number; type: 'in' | 'out'; reason: string; date: string }) => {
    if (input.type === 'in') {
      addStockInward(input.productId, input.quantity, input.reason);
    } else {
      addStockDamage(input.productId, input.quantity, input.reason);
    }
  };

  const addSalesRepresentative = addSR;

  const updateSalesRepresentative = (updatedSR: SalesRepresentative) => {
    const updatedList = db.salesRepresentatives.map((sr) =>
      sr.id === updatedSR.id ? updatedSR : sr
    );
    updateDb({ ...db, salesRepresentatives: updatedList });
  };

  // 10. DSR MANAGEMENT
  const addDSR = (input: Omit<DeliveryRepresentative, 'id' | 'createdAt'>): DeliveryRepresentative => {
    const newDsr: DeliveryRepresentative = {
      ...input,
      id: `dsr-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    const updatedDeliveryList = [...(db.deliveryRepresentatives || []), newDsr];
    const updatedDsrList = updatedDeliveryList.filter((d) => d.active !== false).map((d) => d.name);

    updateDb({
      ...db,
      deliveryRepresentatives: updatedDeliveryList,
      settings: {
        ...db.settings,
        dsrList: updatedDsrList,
      },
    });
    return newDsr;
  };

  const updateDSR = (updatedDsr: DeliveryRepresentative) => {
    const oldDsr = (db.deliveryRepresentatives || []).find((d) => d.id === updatedDsr.id);
    const oldName = oldDsr?.name?.trim();
    const newName = updatedDsr.name.trim();

    const updatedDeliveryList = (db.deliveryRepresentatives || []).map((d) =>
      d.id === updatedDsr.id ? updatedDsr : d
    );

    // Update existing daily sheets referencing this DSR (by dsrId or by oldName)
    // so records continue pointing to the same underlying DSR ID without breaking or disappearing
    const updatedDailySheets = (db.dailySheets || []).map((sheet) => {
      if (sheet.dsrId === updatedDsr.id || (oldName && sheet.dsrName?.trim() === oldName)) {
        return {
          ...sheet,
          dsrId: updatedDsr.id,
          dsrName: newName,
        };
      }
      return sheet;
    });

    const updatedDsrList = updatedDeliveryList.filter((d) => d.active !== false).map((d) => d.name);

    updateDb({
      ...db,
      deliveryRepresentatives: updatedDeliveryList,
      dailySheets: updatedDailySheets,
      settings: {
        ...db.settings,
        dsrList: updatedDsrList,
      },
    });
  };

  const deleteDSR = (dsrId: string) => {
    const updatedDeliveryList = (db.deliveryRepresentatives || []).filter((d) => d.id !== dsrId);
    const updatedDsrList = updatedDeliveryList.filter((d) => d.active !== false).map((d) => d.name);

    updateDb({
      ...db,
      deliveryRepresentatives: updatedDeliveryList,
      settings: {
        ...db.settings,
        dsrList: updatedDsrList,
      },
    });
  };

  return (
    <AppContext.Provider
      value={{
        db,
        currentUser,
        setCurrentUser,
        switchUserRole,
        switchUser,
        isInitialized: true,
        refreshFromStorage,
        isLoggedIn,
        login,
        logout,
        addSale,
        voidSale,
        addPayment,
        voidPayment,
        recordCustomerDue,
        recordDueCollection,
        addCustomer,
        updateCustomer,
        updateCustomerWithCorrection,
        editDueLedgerEntry,
        deleteCustomer,
        addLessEntry,
        updateLessStatus,
        deleteLessEntry,
        addLessSettlement,
        deleteLessSettlement,
        resetLessAccount,
        settleDueEntry,
        voidDueEntry,
        updateDueNumber,
        updateDuePromisedDate,
        updateCustomerDueNumbers,
        addDueMessageRecord,
        addSavedRecipient,
        updateSavedRecipient,
        deleteSavedRecipient,
        addProduct,
        updateProduct,
        deleteProduct,
        addStockInward,
        addStockDamage,
        adjustStock,
        deleteStockEntry,
        addExpense,
        voidExpense,
        deleteExpense,
        saveDailySheet,
        updateDailySheetTableLocks,
        deleteDailySheet,
        getDailySheetByDate,
        addSR,
        addSalesRepresentative,
        updateSalesRepresentative,
        addDSR,
        updateDSR,
        deleteDSR,
        updateSettings,
        addRoute,
        updateRoute,
        deleteRoute,
        addDOPayment,
        updateDOPayment,
        deleteDOPayment,
        cashAdjustments: db.cashAdjustments || [],
        rawCashBalance,
        totalCashAdjustment,
        addCashAdjustment,
        voidCashAdjustment,
        damageAdjustments: db.damageAdjustments || [],
        totalDailyDamage,
        totalDamageAdjustment,
        currentDamageBalance,
        addDamageAdjustment,
        voidDamageAdjustment,
        updateSummaryProductOrder,
        resetToDemoData,
        resetToBlankData,
        importDatabase,
        todaySales,
        todayCollection,
        todayNewDue,
        totalOutstandingDue,
        todayExpense,
        todayLessAmount,
        totalOutstandingLess,
        totalAllTimeLess,
        cashBalance,
        todayDOPaymentTotal,
        todayDateStr,
        customersWithDue,
        duplicateExpenseReport,
        cleanDuplicateExpenses,
        registerUnsavedChangesGuard,
        confirmNavigation,
        isUnsavedChangesModalOpen,
        onSaveAndLeaveModal,
        onLeaveWithoutSavingModal,
        onStayModal,
        isSavingAndLeaving,
        globalToast,
        setGlobalToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextType => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};

import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Sidebar, TabType } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { Dashboard } from './components/dashboard/Dashboard';
import { DailySalesModule } from './components/daily-sales/DailySalesModule';
import { MonthlySalesModule } from './components/monthly-sales/MonthlySalesModule';
import { LessModule } from './components/less/LessModule';
import { DamageModule } from './components/damage/DamageModule';
import { BusinessPositionModule } from './components/business-position/BusinessPositionModule';
import { DueModule } from './components/due/DueModule';
import { CustomerList } from './components/customers/CustomerList';
import { CustomerLedger } from './components/customers/CustomerLedger';
import { SRModule } from './components/sr/SRModule';
import { ProductModule } from './components/products/ProductModule';
import { ChallanCheckModule } from './components/challan-check/ChallanCheckModule';
import { StockModule } from './components/stock/StockModule';
import { ExpenseModule } from './components/expenses/ExpenseModule';
import { ReportsModule } from './components/reports/ReportsModule';
import { ProductSalesAnalysisModule } from './components/product-sales-analysis/ProductSalesAnalysisModule';
import { DOModule } from './components/do/DOModule';
import { SummaryModule } from './components/summary/SummaryModule';
import { SettingsModule } from './components/settings/SettingsModule';
import { AuthModal } from './components/modals/AuthModal';
import { SaleMemoModal } from './components/modals/SaleMemoModal';
import { VoidModal } from './components/modals/VoidModal';
import { QuickPaymentModal } from './components/modals/QuickPaymentModal';
import { ExpenseModal } from './components/modals/ExpenseModal';
import { UnsavedChangesModal } from './components/modals/UnsavedChangesModal';
import { LoginScreen } from './components/auth/LoginScreen';
import { CheckCircle2 } from 'lucide-react';
import { Customer, Sale } from './types';

function MainLayout() {
  const {
    currentUser,
    isInitialized,
    isLoggedIn,
    confirmNavigation,
    isUnsavedChangesModalOpen,
    onSaveAndLeaveModal,
    onLeaveWithoutSavingModal,
    onStayModal,
    isSavingAndLeaving,
    globalToast,
  } = useApp();
  const [currentTab, setCurrentTab] = useState<TabType>('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Tab navigation protected by unsaved changes guard
  const handleNavigateTab = (tab: TabType) => {
    if (tab === currentTab) return;
    confirmNavigation(() => {
      if (tab !== 'daily-sale') {
        setSelectedDailySheetId(null);
      }
      setCurrentTab(tab);
    });
  };

  // Modals state
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [selectedSaleForMemo, setSelectedSaleForMemo] = useState<Sale | null>(null);
  const [voidModalState, setVoidModalState] = useState<{
    isOpen: boolean;
    type: 'sale' | 'payment';
    id: string;
    refNo: string;
  }>({
    isOpen: false,
    type: 'sale',
    id: '',
    refNo: '',
  });

  const [quickPaymentState, setQuickPaymentState] = useState<{
    isOpen: boolean;
    customerId?: string;
  }>({
    isOpen: false,
  });

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [ledgerCustomer, setLedgerCustomer] = useState<Customer | null>(null);
  const [selectedDailySheetId, setSelectedDailySheetId] = useState<string | null>(null);

  React.useEffect(() => {
    if (!isLoggedIn) {
      setSelectedDailySheetId(null);
    }
  }, [isLoggedIn]);

  // When clicking customer to open ledger
  const handleOpenLedger = (cust: Customer) => {
    confirmNavigation(() => {
      setLedgerCustomer(cust);
      setCurrentTab('ledger');
    });
  };

  const handleOpenVoidSale = (saleId: string, memoNo: string) => {
    setVoidModalState({
      isOpen: true,
      type: 'sale',
      id: saleId,
      refNo: memoNo,
    });
  };

  const handleOpenVoidPayment = (paymentId: string, receiptNo: string) => {
    setVoidModalState({
      isOpen: true,
      type: 'payment',
      id: paymentId,
      refNo: receiptNo,
    });
  };

  const handleOpenQuickPayment = (customerId?: string) => {
    setQuickPaymentState({
      isOpen: true,
      customerId,
    });
  };

  if (!isInitialized) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-900 text-white">
        <div className="text-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent mx-auto"></div>
          <p className="mt-4 text-sm font-medium">Dealer Business Manager লোড হচ্ছে...</p>
        </div>
      </div>
    );
  }

  if (!isLoggedIn) {
    return <LoginScreen />;
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-100 font-sans text-slate-900 antialiased">
      {/* Sidebar */}
      <Sidebar
        currentTab={currentTab}
        setCurrentTab={handleNavigateTab}
        isMobileOpen={isMobileMenuOpen}
        setIsMobileOpen={setIsMobileMenuOpen}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
      />

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Header */}
        <Header
          onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
          onNavigateTab={handleNavigateTab}
          onOpenAuthModal={() => setIsAuthModalOpen(true)}
          onQuickPaymentModal={() => handleOpenQuickPayment()}
        />

        {/* Dynamic Main Body Content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            {currentTab === 'dashboard' && (
              <Dashboard
                onNavigateTab={handleNavigateTab}
                onOpenQuickSale={() => handleNavigateTab('daily-sale')}
                onOpenQuickPayment={(cId) => handleOpenQuickPayment(cId)}
                onOpenAddCustomer={() => handleNavigateTab('customers')}
                onOpenAddExpense={() => setIsExpenseModalOpen(true)}
                onViewMemo={(s) => setSelectedSaleForMemo(s)}
                onOpenDailySheet={(sheetId) => {
                  confirmNavigation(() => {
                    setSelectedDailySheetId(sheetId);
                    setCurrentTab('daily-sale');
                  });
                }}
              />
            )}

            {currentTab === 'daily-sale' && (
              <DailySalesModule
                initialSheetId={selectedDailySheetId}
                onClearInitialSheetId={() => setSelectedDailySheetId(null)}
                onViewMemo={(s) => setSelectedSaleForMemo(s)}
                onOpenVoidModal={handleOpenVoidSale}
              />
            )}

            {currentTab === 'monthly-sales' && <MonthlySalesModule />}

            {currentTab === 'less' && currentUser.role === 'owner' && <LessModule />}

            {currentTab === 'damage' && currentUser.role === 'owner' && (
              <DamageModule
                onOpenDailySheet={(sheetId) => {
                  confirmNavigation(() => {
                    setSelectedDailySheetId(sheetId);
                    setCurrentTab('daily-sale');
                  });
                }}
                onNavigateToDailySales={() => handleNavigateTab('daily-sale')}
              />
            )}

            {currentTab === 'business-position' && <BusinessPositionModule />}

            {currentTab === 'due' && (
              <DueModule
                onOpenQuickPayment={(cId) => handleOpenQuickPayment(cId)}
                onOpenCustomerLedger={handleOpenLedger}
              />
            )}

            {currentTab === 'customers' && (
              <CustomerList
                onSelectCustomer={handleOpenLedger}
                onOpenQuickPayment={(cId) => handleOpenQuickPayment(cId)}
              />
            )}

            {currentTab === 'ledger' && (
              <CustomerLedger
                customer={ledgerCustomer}
                onBackToList={() => handleNavigateTab('customers')}
                onOpenQuickPayment={(cId) => handleOpenQuickPayment(cId)}
              />
            )}

            {currentTab === 'sr' && currentUser.role === 'owner' && <SRModule />}

            {currentTab === 'products' && <ProductModule />}

            {currentTab === 'challan-check' && <ChallanCheckModule />}

            {currentTab === 'stock' && <StockModule />}

            {currentTab === 'expenses' && currentUser.role === 'owner' && <ExpenseModule />}

            {currentTab === 'reports' && <ReportsModule />}

            {currentTab === 'product-sales-analysis' && (
              <ProductSalesAnalysisModule
                onOpenDailySheet={(sheetId) => {
                  confirmNavigation(() => {
                    setSelectedDailySheetId(sheetId);
                    setCurrentTab('daily-sale');
                  });
                }}
              />
            )}

            {currentTab === 'do' && <DOModule />}

            {currentTab === 'summary' && <SummaryModule />}

            {currentTab === 'settings' && currentUser.role === 'owner' && <SettingsModule />}
          </div>
        </main>
      </div>

      {/* Global Modals */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
      />

      <SaleMemoModal
        sale={selectedSaleForMemo}
        onClose={() => setSelectedSaleForMemo(null)}
      />

      <VoidModal
        isOpen={voidModalState.isOpen}
        targetType={voidModalState.type}
        targetId={voidModalState.id}
        referenceNo={voidModalState.refNo}
        onClose={() =>
          setVoidModalState({
            isOpen: false,
            type: 'sale',
            id: '',
            refNo: '',
          })
        }
      />

      <QuickPaymentModal
        isOpen={quickPaymentState.isOpen}
        defaultCustomerId={quickPaymentState.customerId}
        onClose={() =>
          setQuickPaymentState({
            isOpen: false,
            customerId: undefined,
          })
        }
      />

      <ExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
      />

      {/* Unsaved Changes Confirmation Modal */}
      <UnsavedChangesModal
        isOpen={isUnsavedChangesModalOpen}
        onSaveAndLeave={onSaveAndLeaveModal}
        onLeaveWithoutSaving={onLeaveWithoutSavingModal}
        onStay={onStayModal}
        isSaving={isSavingAndLeaving}
      />

      {/* Global Toast Notification */}
      {globalToast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white shadow-xl animate-in fade-in slide-in-from-bottom-3 duration-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{globalToast}</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <MainLayout />
    </AppProvider>
  );
}

import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomNav, type NavTab } from './components/BottomNav';
import { CustomerModal } from './components/CustomerModal';
import { PinLockScreen } from './components/PinLockScreen';
import { QuickAddFab } from './components/QuickAddFab';
import { SplashScreen } from './components/SplashScreen';
import { TopBar } from './components/TopBar';
import { TransactionModal } from './components/TransactionModal';
import { VoiceEntryModal } from './components/VoiceEntryModal';
import { db } from './db/dexie';
import { DEFAULT_SETTINGS, ledgerRepo } from './db/repository';
import { fetchRemoteShopForOwner, syncWithCloud } from './db/syncEngine';
import type { AppLanguage } from './i18n';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { AuthPage } from './pages/AuthPage';
import { CustomerDetailPage } from './pages/CustomerDetailPage';
import { CustomersPage, type CustomerFilter } from './pages/CustomersPage';
import { DashboardPage } from './pages/DashboardPage';
import { DownloadPage } from './pages/DownloadPage';
import { SettingsPage } from './pages/SettingsPage';
import { ShopSetupPage } from './pages/ShopSetupPage';
import { RushModePage } from './pages/RushModePage';
import type { AppSyncState, Customer, ShopProfile, Transaction, TransactionType } from './types/ledger';
import { computeCustomerSummary, computeDashboardMetrics } from './utils/ledgerMath';
import { isRunningInsideApp } from './utils/platform';
import {
  buildSpokenConfirmationText,
  buildVisualSaveToast
} from './voice/confirmation';
import { playEntryChime } from './voice/playEntryChime';
import { isSpeechSynthesisSupported, speakWithVoiceSelection } from './voice/speak';

export function App() {
  const { i18n, t } = useTranslation();

  const [ready, setReady] = useState(false);
  const [splashMinimumElapsed, setSplashMinimumElapsed] = useState(false);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [pinVerified, setPinVerified] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const syncTimerRef = useRef<number | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('customers');
  const [routePath, setRoutePath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [customerFilter, setCustomerFilter] = useState<CustomerFilter>('all');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  // Modals state
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txFixedCustomerId, setTxFixedCustomerId] = useState<string | null>(null);
  const [txInitialType, setTxInitialType] = useState<TransactionType>('gave');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txVoiceNotice, setTxVoiceNotice] = useState<string | null>(null);

  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceFixedCustomerId, setVoiceFixedCustomerId] = useState<string | null>(null);
  const [offlineBanner, setOfflineBanner] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSplashMinimumElapsed(true), 5000);
    return () => window.clearTimeout(timer);
  }, []);

  // Handle Capacitor deep-link callback after Google OAuth / Magic Link in Chrome Custom Tabs
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !isSupabaseConfigured || !supabase) return;
    let active = true;
    const handlePromise = CapApp.addListener('appUrlOpen', async ({ url }) => {
      if (!active || !supabase) return;
      if (!url.startsWith('com.udhaarkhata.app://auth-callback')) return;

      await Browser.close().catch(() => {});

      try {
        const parsed = new URL(url);
        const code = parsed.searchParams.get('code');
        if (code) {
          await supabase.auth.exchangeCodeForSession(code);
          return;
        }
        const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken
          });
        }
      } catch (err) {
        console.error('[Auth] Failed handling deep link callback:', err);
      }
    });

    return () => {
      active = false;
      void handlePromise.then((h) => h.remove());
    };
  }, []);

  const navigateTo = useCallback((path: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoutePath(path);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoutePath(window.location.pathname);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Track online/offline
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Initialize local settings + check auth session (with offline fallback)
  useEffect(() => {
    let mounted = true;

    const bootstrap = async () => {
      const s = await ledgerRepo.initSettings();
      if (!mounted) return;
      if (s.language && s.language !== i18n.language) {
        await i18n.changeLanguage(s.language);
      }
      if (!s.pinHash) {
        setPinVerified(true);
      }

      if (isSupabaseConfigured && supabase) {
        try {
          const { data } = await supabase.auth.getSession();
          if (!mounted) return;
          const sessionUserId = data.session?.user?.id ?? null;
          if (sessionUserId) {
            setOwnerId(sessionUserId);
            await ledgerRepo.updateSettings({ activeOwnerId: sessionUserId });
            // Try loading shop remotely if not cached locally
            const localShop = await db.shops.where('ownerId').equals(sessionUserId).first();
            if (!localShop) {
              await fetchRemoteShopForOwner(sessionUserId);
            }
          } else if (!navigator.onLine && s.activeOwnerId && s.activeShopId) {
            // Allow offline access if shopkeeper was previously signed in on this device
            setOwnerId(s.activeOwnerId);
          } else {
            setOwnerId(null);
          }
        } catch {
          if (!navigator.onLine && s.activeOwnerId && s.activeShopId) {
            setOwnerId(s.activeOwnerId);
          }
        }
      }
      if (mounted) setReady(true);
    };

    bootstrap();

    if (isSupabaseConfigured && supabase) {
      const { data: listener } = supabase.auth.onAuthStateChange(async (_event, session) => {
        if (!mounted) return;
        const uid = session?.user?.id ?? null;
        if (uid) {
          await ledgerRepo.updateSettings({ activeOwnerId: uid });
          const localShop = await db.shops.where('ownerId').equals(uid).first();
          if (!localShop) {
            await fetchRemoteShopForOwner(uid);
          }
          const latestSettings = await ledgerRepo.getSettings();
          if (!mounted) return;
          setOwnerId(uid);
          setPinVerified((prev) => prev || !latestSettings.pinHash);
        } else if (navigator.onLine) {
          setOwnerId(null);
        }
      });
      return () => {
        mounted = false;
        listener.subscription.unsubscribe();
      };
    }

    return () => {
      mounted = false;
    };
  }, [i18n]);

  const settingsRecord = useLiveQuery(() => db.settings.get('default'), [], DEFAULT_SETTINGS);
  const settings = settingsRecord ?? DEFAULT_SETTINGS;

  const shop = useLiveQuery(
    async () => {
      if (!ownerId) return undefined;
      return db.shops.where('ownerId').equals(ownerId).first();
    },
    [ownerId],
    undefined as ShopProfile | undefined
  );

  const rawCustomers = useLiveQuery(
    async () => {
      if (!shop) return [] as Customer[];
      return db.customers.where('shopId').equals(shop.id).toArray();
    },
    [shop?.id],
    [] as Customer[]
  );

  const rawTransactions = useLiveQuery(
    async () => {
      if (!shop) return [] as Transaction[];
      return db.transactions.where('shopId').equals(shop.id).toArray();
    },
    [shop?.id],
    [] as Transaction[]
  );

  // Filter out soft-deleted tombstones for UI rendering
  const customers = useMemo(() => rawCustomers.filter((c) => !c.deletedAt), [rawCustomers]);
  const transactions = useMemo(() => rawTransactions.filter((t) => !t.deletedAt), [rawTransactions]);

  const hasPendingChanges = useMemo(() => {
    if (!shop) return false;
    if (shop.syncStatus === 'pending') return true;
    if (rawCustomers.some((c) => c.syncStatus === 'pending')) return true;
    if (rawTransactions.some((t) => t.syncStatus === 'pending')) return true;
    return false;
  }, [shop, rawCustomers, rawTransactions]);

  const syncState: AppSyncState = useMemo(() => {
    if (!isOnline || !isSupabaseConfigured) return 'offline';
    if (isSyncing) return 'syncing';
    if (hasPendingChanges) return 'pending';
    return 'synced';
  }, [isOnline, isSyncing, hasPendingChanges]);

  const runSync = useCallback(async (): Promise<boolean> => {
    if (!shop || !isOnline || !isSupabaseConfigured) return false;
    setIsSyncing(true);
    try {
      const res = await syncWithCloud(shop.id);
      return res.status === 'synced';
    } finally {
      setIsSyncing(false);
    }
  }, [shop, isOnline]);

  const scheduleSync = useCallback(() => {
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      void runSync();
    }, 800);
  }, [runSync]);

  // Sync automatically on login / coming online / periodic 60s refresh
  useEffect(() => {
    if (!shop || !isOnline || !isSupabaseConfigured) return;
    void runSync();

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runSync();
      }
    }, 60000);

    return () => {
      window.clearInterval(interval);
    };
  }, [shop?.id, isOnline, runSync]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  useEffect(() => {
    if (settings.language && settings.language !== i18n.language) {
      void i18n.changeLanguage(settings.language);
    }
  }, [settings.language, i18n]);

  // Group transactions by customerId
  const txByCustomer = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of transactions) {
      const list = map.get(tx.customerId);
      if (list) list.push(tx);
      else map.set(tx.customerId, [tx]);
    }
    return map;
  }, [transactions]);

  const summaries = useMemo(() => {
    return customers.map((c) =>
      computeCustomerSummary(c, txByCustomer.get(c.id) ?? [], settings.overdueDays)
    );
  }, [customers, txByCustomer, settings.overdueDays]);

  const dashboardMetrics = useMemo(() => {
    return computeDashboardMetrics(summaries, transactions);
  }, [summaries, transactions]);

  const selectedSummary = useMemo(() => {
    if (!selectedCustomerId) return null;
    return summaries.find((s) => s.customer.id === selectedCustomerId) ?? null;
  }, [summaries, selectedCustomerId]);

  const handleLanguageChange = async (lang: AppLanguage) => {
    await i18n.changeLanguage(lang);
    await ledgerRepo.updateSettings({ language: lang });
    if (shop) {
      await ledgerRepo.updateShopProfile(shop.id, { language: lang });
      scheduleSync();
    }
  };

  const openAddCustomer = () => {
    setEditingCustomer(null);
    setCustomerModalOpen(true);
  };

  const openAddTransaction = (
    customerId: string | null,
    type: TransactionType = 'gave',
    notice: string | null = null
  ) => {
    if (!customerId && customers.length === 0) {
      if (notice) {
        setOfflineBanner(notice);
        setTimeout(() => setOfflineBanner(null), 5000);
      }
      openAddCustomer();
      return;
    }
    setEditingTx(null);
    setTxFixedCustomerId(customerId);
    setTxInitialType(type);
    setTxVoiceNotice(notice);
    setTxModalOpen(true);
  };

  const openVoiceEntry = (customerId: string | null = null) => {
    if (!isOnline) {
      openAddTransaction(customerId, 'gave', t('voice.offlineMessage'));
      return;
    }
    setVoiceFixedCustomerId(customerId);
    setVoiceModalOpen(true);
  };

  const announceNewTransaction = useCallback(
    (customerName: string, type: TransactionType, amount: number, previousPending: number) => {
      const updatedPending =
        Math.round((previousPending + (type === 'gave' ? amount : -amount)) * 100) / 100;
      const toastMsg = buildVisualSaveToast(type, amount, customerName, t);

      setSaveToast(toastMsg);
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setSaveToast(null);
      }, 4000);

      const ttsEnabled = settings.ttsEnabled ?? true;
      const ttsVolume = settings.ttsVolume ?? 1;
      if (!ttsEnabled || ttsVolume <= 0 || !isSpeechSynthesisSupported()) {
        return Promise.resolve();
      }

      const lang = (i18n.language || settings.language || 'gu') as AppLanguage;
      return new Promise<void>((resolve) => {
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          window.clearTimeout(fallbackTimer);
          resolve();
        };
        const fallbackTimer = window.setTimeout(finish, 15000);

        void speakWithVoiceSelection(
          lang,
          (sel) => {
            // If no native voice exists for gu/hi/mr, speak the selected language phonetically
            const usePhoneticFallback =
              lang !== 'en' && (sel.tier === 'fallback' || sel.tier === 'none');

            return buildSpokenConfirmationText({
              type,
              amount,
              customerName,
              updatedPending,
              includeBalance: settings.ttsSpeakBalance ?? true,
              t,
              usePhoneticFallback
            });
          },
          {
            rate: settings.ttsRate ?? 0.9,
            volume: ttsVolume,
            onEnd: () => {
              void playEntryChime().finally(finish);
            },
            onError: finish
          }
        );
      });
    },
    [
      i18n.language,
      settings.language,
      settings.ttsEnabled,
      settings.ttsRate,
      settings.ttsSpeakBalance,
      settings.ttsVolume,
      t
    ]
  );

  if (!ready || !splashMinimumElapsed) {
    return <SplashScreen />;
  }

  // Public /download route (web browser only; hidden inside the installed app)
  if ((routePath === '/download' || routePath === '/download/') && !isRunningInsideApp()) {
    return (
      <DownloadPage
        onLanguageChange={handleLanguageChange}
        onOpenWebApp={() => navigateTo('/')}
      />
    );
  }

  // Gate 1: Authentication (Google Sign-In / Email Magic Link)
  if (!ownerId) {
    return (
      <AuthPage
        onLanguageChange={handleLanguageChange}
        onOpenDownload={() => navigateTo('/download')}
      />
    );
  }

  // Gate 2: Local 4-digit PIN lock (never synced)
  if (settings.pinHash && !pinVerified) {
    return (
      <PinLockScreen
        expectedPinHash={settings.pinHash}
        onUnlock={() => setPinVerified(true)}
      />
    );
  }

  // Gate 3: Shop profile setup for first-time owners
  if (!shop) {
    return (
      <ShopSetupPage
        initialLanguage={settings.language}
        onLanguageChange={handleLanguageChange}
        onSaveShop={async (data) => {
          const created = await ledgerRepo.saveShopProfile({
            ownerId,
            shopName: data.shopName,
            ownerName: data.ownerName,
            language: data.language
          });
          await syncWithCloud(created.id);
        }}
      />
    );
  }

  const showingDetail = selectedSummary !== null;

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-main)' }}>
      <TopBar
        title={
          showingDetail
            ? selectedSummary.customer.name
            : activeTab === 'rush'
              ? t('nav.rushMode')
              : shop.shopName
        }
        subtitle={showingDetail ? undefined : shop.ownerName}
        showBack={showingDetail}
        onBack={() => setSelectedCustomerId(null)}
        onLanguageChange={handleLanguageChange}
        syncState={syncState}
        onSyncNow={() => {
          void runSync();
        }}
      />

      <main className="mx-auto max-w-lg px-3.5 pt-4">
        {saveToast && (
          <div
            role="status"
            className="mb-3 rounded-2xl px-4 py-3 text-sm font-bold shadow-sm"
            style={{ backgroundColor: 'var(--paid-bg)', color: 'var(--paid)' }}
          >
            {saveToast}
          </div>
        )}
        {offlineBanner && (
          <div
            role="status"
            className="mb-3 rounded-2xl px-4 py-3 text-xs font-bold shadow-xs"
            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--due)' }}
          >
            {offlineBanner}
          </div>
        )}
        {showingDetail ? (
          <CustomerDetailPage
            summary={selectedSummary}
            transactions={txByCustomer.get(selectedSummary.customer.id) ?? []}
            onAddTransaction={(type) => openAddTransaction(selectedSummary.customer.id, type)}
            onEditTransaction={(tx) => {
              setEditingTx(tx);
              setTxFixedCustomerId(tx.customerId);
              setTxModalOpen(true);
            }}
            onEditCustomer={() => {
              setEditingCustomer(selectedSummary.customer);
              setCustomerModalOpen(true);
            }}
            onDeleteCustomer={async () => {
              const id = selectedSummary.customer.id;
              setSelectedCustomerId(null);
              await ledgerRepo.deleteCustomer(id);
              scheduleSync();
            }}
          />
        ) : activeTab === 'rush' ? (
          <RushModePage
            customers={customers}
            onAddCustomer={openAddCustomer}
            onSpeakEntry={() => openVoiceEntry(null)}
            onSave={async (data) => {
              await ledgerRepo.addTransaction({
                shopId: shop.id,
                ...data
              });
              scheduleSync();
              void playEntryChime();
            }}
          />
        ) : activeTab === 'customers' ? (
          <CustomersPage
            summaries={summaries}
            totalMarketPending={dashboardMetrics.totalMarketPending}
            filter={customerFilter}
            onFilterChange={setCustomerFilter}
            onSelectCustomer={(id) => setSelectedCustomerId(id)}
            onAddFirstCustomer={openAddCustomer}
          />
        ) : activeTab === 'dashboard' ? (
          <DashboardPage
            metrics={dashboardMetrics}
            overdueDaysThreshold={settings.overdueDays}
            onSelectCustomer={(id) => setSelectedCustomerId(id)}
            onViewOverdue={() => {
              setCustomerFilter('overdue');
              setActiveTab('customers');
            }}
          />
        ) : (
          <SettingsPage
            settings={settings}
            shop={shop}
            syncState={syncState}
            hasPendingChanges={hasPendingChanges}
            onSaveShopProfile={async (data) => {
              await ledgerRepo.updateShopProfile(shop.id, data);
              scheduleSync();
            }}
            onLanguageChange={handleLanguageChange}
            onThemeChange={async (theme) => {
              await ledgerRepo.updateSettings({ theme });
            }}
            onOverdueDaysChange={async (overdueDays) => {
              await ledgerRepo.updateShopProfile(shop.id, { overdueDays });
              scheduleSync();
            }}
            onSavePinHash={async (pinHash) => {
              await ledgerRepo.updateSettings({ pinHash });
            }}
            onSaveTtsSettings={async (patch) => {
              await ledgerRepo.updateSettings(patch);
            }}
            onSyncNow={runSync}
            onExportBackup={() => ledgerRepo.exportBackup(shop.id)}
            onImportBackup={async (payload) => {
              const res = await ledgerRepo.importBackup(shop.id, payload);
              scheduleSync();
              return res;
            }}
            onOpenDownload={() => navigateTo('/download')}
            onSignOut={async () => {
              if (supabase) {
                try {
                  await supabase.auth.signOut();
                } catch {
                  // Ignore network errors when signing out locally
                }
              }
              setSelectedCustomerId(null);
              setActiveTab('customers');
              await ledgerRepo.clearLocalUserData();
              setOwnerId(null);
              setPinVerified(true);
            }}
          />
        )}
      </main>

      {!showingDetail && (
        <>
          {activeTab !== 'rush' && (
            <QuickAddFab
              onAddCustomer={openAddCustomer}
              onAddEntry={() => openAddTransaction(null, 'gave')}
              onVoiceEntry={() => openVoiceEntry(null)}
            />
          )}

          <BottomNav
            activeTab={activeTab}
            overdueCount={dashboardMetrics.overdueCount}
            onChange={(tab) => {
              setSelectedCustomerId(null);
              setActiveTab(tab);
            }}
          />
        </>
      )}

      {/* Modals */}
      <CustomerModal
        open={customerModalOpen}
        editingCustomer={editingCustomer}
        onSave={async (data) => {
          if (editingCustomer) {
            await ledgerRepo.updateCustomer(editingCustomer.id, data);
          } else {
            const created = await ledgerRepo.addCustomer({
              shopId: shop.id,
              ...data
            });
            if (activeTab !== 'rush') {
              setSelectedCustomerId(created.id);
            }
          }
          scheduleSync();
        }}
        onClose={() => {
          setCustomerModalOpen(false);
          setEditingCustomer(null);
        }}
      />

      <TransactionModal
        open={txModalOpen}
        customers={customers}
        fixedCustomerId={txFixedCustomerId}
        initialType={txInitialType}
        editingTransaction={editingTx}
        onSave={async (data) => {
          if (editingTx) {
            await ledgerRepo.updateTransaction(editingTx.id, {
              type: data.type,
              amount: data.amount,
              date: data.date,
              note: data.note
            });
          } else {
            const custSummary = summaries.find((s) => s.customer.id === data.customerId);
            // Trigger speech synchronously within the Save button click gesture
            const narration =
              custSummary && activeTab !== 'rush'
                ? announceNewTransaction(
                    custSummary.customer.name,
                    data.type,
                    data.amount,
                    custSummary.pending
                  )
                : Promise.resolve();
            await ledgerRepo.addTransaction({
              shopId: shop.id,
              ...data
            });
            if (activeTab === 'rush') {
              void playEntryChime();
            } else {
              void narration;
            }
          }
          scheduleSync();
        }}
        onDelete={async (txId) => {
          await ledgerRepo.deleteTransaction(txId);
          scheduleSync();
        }}
        onVoiceEntry={() => {
          setTxModalOpen(false);
          setTxVoiceNotice(null);
          openVoiceEntry(txFixedCustomerId);
        }}
        voiceNotice={txVoiceNotice}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
          setTxVoiceNotice(null);
        }}
      />

      <VoiceEntryModal
        open={voiceModalOpen}
        customers={customers}
        fixedCustomerId={voiceFixedCustomerId}
        rushMode={activeTab === 'rush'}
        onCreateCustomer={async (name) => {
          const created = await ledgerRepo.addCustomer({
            shopId: shop.id,
            name
          });
          scheduleSync();
          return created;
        }}
        onSaveDraft={async (draft) => {
          let targetCustomerId = draft.customerId;
          const targetCustomerName =
            customers.find((c) => c.id === targetCustomerId)?.name ?? draft.newCustomerName ?? '';
          const previousPending =
            summaries.find((s) => s.customer.id === targetCustomerId)?.pending ?? 0;

          const narration = targetCustomerName && activeTab !== 'rush'
            ? announceNewTransaction(targetCustomerName, draft.type, draft.amount, previousPending)
            : Promise.resolve();

          if (!targetCustomerId && draft.newCustomerName) {
            const created = await ledgerRepo.addCustomer({
              shopId: shop.id,
              name: draft.newCustomerName
            });
            targetCustomerId = created.id;
          }
          if (!targetCustomerId) return;
          await ledgerRepo.addTransaction({
            shopId: shop.id,
            customerId: targetCustomerId,
            type: draft.type,
            amount: draft.amount,
            date: draft.date,
            note: draft.note
          });
          if (activeTab === 'rush') {
            await playEntryChime();
          } else {
            void narration;
          }
          if (activeTab !== 'rush') {
            setSelectedCustomerId(targetCustomerId);
          }
          scheduleSync();
          return targetCustomerId;
        }}
        onFallbackManual={(notice) => openAddTransaction(voiceFixedCustomerId, 'gave', notice ?? null)}
        onClose={() => {
          setVoiceModalOpen(false);
          setVoiceFixedCustomerId(null);
        }}
      />
    </div>
  );
}

export default App;

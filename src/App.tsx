import { OperatorCredit } from './components/Branding';
import { pendingPayee, saveShopPayee } from './db/payees';
import { formatINR } from './utils/format';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, RotateCcw, X } from 'lucide-react';
import { Activity, useLayoutEffect, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomNav, type NavTab } from './components/BottomNav';
import { CustomerModal } from './components/CustomerModal';
import { PinLockScreen } from './components/PinLockScreen';
import { QuickAddFab } from './components/QuickAddFab';
import { SideNav } from './components/SideNav';
import { SplashScreen } from './components/SplashScreen';
import { TopBar } from './components/TopBar';
import { TransactionModal } from './components/TransactionModal';
import { VoiceEntryModal } from './components/VoiceEntryModal';
import { db } from './db/dexie';
import { DEFAULT_SETTINGS, ledgerRepo } from './db/repository';
import { fetchRemoteShopForOwner, syncWithCloud } from './db/syncEngine';
import {useShopAccess} from './useShopAccess';
import type { AppLanguage } from './i18n';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { AuthPage } from './pages/AuthPage';
import { CustomerDetailPage } from './pages/CustomerDetailPage';
import { CustomersPage, type CustomerFilter } from './pages/CustomersPage';
import { ShopSetupPage } from './pages/ShopSetupPage';
import type { AppSettings, AppSyncState, Customer, ShopProfile, Transaction, TransactionType } from './types/ledger';
import { useLedger } from './utils/useLedger';
import {
  buildSpokenConfirmationText,
  buildVisualSaveToast
} from './voice/confirmation';
import { playEntryChime } from './voice/playEntryChime';
import { isSpeechSynthesisSupported, speakWithVoiceSelection } from './voice/speak';

const DashboardPage = lazy(() => import('./pages/DashboardPage').then(module => ({ default: module.DashboardPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then(module => ({ default: module.SettingsPage })));
const RushModePage = lazy(() => import('./pages/RushModePage').then(module => ({ default: module.RushModePage })));

type UndoableAction =
  | { kind: 'create'; tx: Transaction }
  | { kind: 'edit'; prev: Transaction };

function useMinimumWidth(width: number) {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= width : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: ' + width + 'px)');
    const onChange = () => {
      if (!window.matchMedia('print').matches) setMatches(mq.matches);
    };
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [width]);

  return matches;
}

export function App() {
  const { i18n, t } = useTranslation();
  const isMdUp = useMinimumWidth(768);
  const isDesktop = useMinimumWidth(1024);

  const [settingsReady, setSettingsReady] = useState(false);
  const [ready, setReady] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [startupAttempt, setStartupAttempt] = useState(0);
  const [splashIntroDone, setSplashIntroDone] = useState(false);
  const [splashExiting, setSplashExiting] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const access=useShopAccess(ownerId);
  const [pinVerified, setPinVerified] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const syncTimerRef = useRef<number | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('customers');
  const [customerFilter, setCustomerFilter] = useState<CustomerFilter>('all');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  // Modals state
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [directQr, setDirectQr] = useState(false);
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txFixedCustomerId, setTxFixedCustomerId] = useState<string | null>(null);
  const [txInitialType, setTxInitialType] = useState<TransactionType>('gave');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txVoiceNotice, setTxVoiceNotice] = useState<string | null>(null);

  const scrollPositions = useRef(new Map<string, number>());
  const scrollKey = activeTab === 'customers' && selectedCustomerId && !isMdUp ? 'detail' : activeTab;
  useLayoutEffect(() => {
    const key = ownerId + '/' + scrollKey;
    window.scrollTo(0, scrollKey === 'detail' ? 0 : scrollPositions.current.get(key) ?? 0);
    const remember = () => scrollPositions.current.set(key, window.scrollY);
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
  }, [ownerId, scrollKey]);
  const [listVersion, setListVersion] = useState(0);
  const [rushCustomer, setRushCustomer] = useState<string | null>(null);
  const switchTab = (tab: NavTab) => {
    if (tab === activeTab) window.scrollTo(0, 0);
    else setSaveToast(null);
    if (tab !== 'customers') setSelectedCustomerId(null);
    setActiveTab(tab);
  };

  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceFixedCustomerId, setVoiceFixedCustomerId] = useState<string | null>(null);
  const [offlineBanner, setOfflineBanner] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [undoAction, setUndoAction] = useState<UndoableAction | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!settingsReady) return;
    const timer = window.setTimeout(() => setSplashIntroDone(true), 160);
    return () => window.clearTimeout(timer);
  }, [settingsReady]);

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

  // Initialize local settings + verify auth session ownership before rendering any cached data
  useEffect(() => {
    let mounted = true;

    const verifyOfflineCachedOwner = async (cachedOwnerId: string | null, cachedShopId: string | null) => {
      if (!cachedOwnerId || !cachedShopId) return null;
      const ownedShop = await db.shops.where('ownerId').equals(cachedOwnerId).first();
      if (ownedShop && ownedShop.id === cachedShopId && ownedShop.ownerId === cachedOwnerId) {
        return cachedOwnerId;
      }
      return null;
    };

    const bootstrap = async () => {
      try {
        setStartupError(null);
        const s = await ledgerRepo.initSettings();
        if (!mounted) return;
        if (s.language && s.language !== i18n.language) {
          await i18n.changeLanguage(s.language);
        }
        if (!mounted) return;
        setSettingsReady(true);
        if (!s.pinHash) {
          setPinVerified(true);
        }

        if (isSupabaseConfigured && supabase) {
          try {
            const { data } = await supabase.auth.getSession();
            if (!mounted) return;
            const sessionUserId = data.session?.user?.id ?? null;
            if (sessionUserId) {
              // Never expose cached records belonging to a different user
              if (s.activeOwnerId && s.activeOwnerId !== sessionUserId) {
                await ledgerRepo.clearLocalUserData();
              }
              setOwnerId(sessionUserId);
              await ledgerRepo.updateSettings({ activeOwnerId: sessionUserId });
              const localShop = await db.shops.where('ownerId').equals(sessionUserId).first();
              if (!localShop) {
                await fetchRemoteShopForOwner(sessionUserId);
              }
            } else if (!navigator.onLine) {
              const verifiedOwner = await verifyOfflineCachedOwner(s.activeOwnerId, s.activeShopId);
              if (!mounted) return;
              setOwnerId(verifiedOwner);
            } else {
              setOwnerId(null);
            }
          } catch {
            if (!navigator.onLine) {
              const verifiedOwner = await verifyOfflineCachedOwner(s.activeOwnerId, s.activeShopId);
              if (!mounted) return;
              setOwnerId(verifiedOwner);
            } else {
              setOwnerId(null);
            }
          }
        }
        if (mounted) setReady(true);
      } catch (err) {
        console.error('[Startup] Failed to initialize app:', err);
        if (mounted) {
          setSettingsReady(true);
          setStartupError(t('splash.startupError'));
        }
      }
    };

    void bootstrap();

    if (isSupabaseConfigured && supabase) {
      const { data: listener } = supabase.auth.onAuthStateChange(async (_event, session) => {
        if (!mounted) return;
        const uid = session?.user?.id ?? null;
        if (uid) {
          const existingSettings = await ledgerRepo.getSettings();
          if (existingSettings.activeOwnerId && existingSettings.activeOwnerId !== uid) {
            await ledgerRepo.clearLocalUserData();
            setSelectedCustomerId(null);
          }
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
          setSelectedCustomerId(null);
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
  }, [i18n, startupAttempt, t]);

  const settingsRecord = useLiveQuery(
    () => db.settings.get('default'),
    [],
    undefined as AppSettings | undefined
  );
  const settings = settingsRecord ?? DEFAULT_SETTINGS;

  // Distinguish loading (`undefined`) from missing (`null`) so cached UI renders immediately after check
  const shop = useLiveQuery(
    async (): Promise<ShopProfile | null> => {
      if (!ownerId) return null;
      const found = await db.shops.where('ownerId').equals(ownerId).first();
      return found ?? null;
    },
    [ownerId],
    undefined as ShopProfile | null | undefined
  );

  const rawCustomers = useLiveQuery(
    async () => {
      if (!shop) return [] as Customer[];
      return db.customers.where('shopId').equals(shop.id).toArray();
    },
    [shop?.id],
    undefined as Customer[] | undefined
  );

  const rawTransactions = useLiveQuery(
    async () => {
      if (!shop) return [] as Transaction[];
      return db.transactions.where('shopId').equals(shop.id).toArray();
    },
    [shop?.id],
    undefined as Transaction[] | undefined
  );

  const isLedgerLoading = rawCustomers === undefined || rawTransactions === undefined;
  const isBootReady = ready && !startupError && (!ownerId || shop !== undefined);

  useEffect(() => {
    if (!isBootReady || !splashIntroDone || splashDone) return;
    setSplashExiting(true);
    const timer = window.setTimeout(() => {
      setSplashDone(true);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [isBootReady, splashIntroDone, splashDone]);

  // Filter out soft-deleted tombstones for UI rendering
  const customers = useMemo(
    () => (rawCustomers ?? []).filter((c) => !c.deletedAt),
    [rawCustomers]
  );
  const transactions = useMemo(
    () => (rawTransactions ?? []).filter((t) => !t.deletedAt),
    [rawTransactions]
  );

  const hasPendingChanges = useMemo(() => {
    if (!shop) return false;
    if (shop.syncStatus === 'pending' || pendingPayee(settings, shop.id)) return true;
    if ((rawCustomers ?? []).some((c) => c.syncStatus === 'pending')) return true;
    if ((rawTransactions ?? []).some((t) => t.syncStatus === 'pending')) return true;
    return false;
  }, [shop, settings, rawCustomers, rawTransactions]);

  const syncState: AppSyncState = useMemo(() => {
    if (!isOnline || !isSupabaseConfigured) return 'offline';
    if (isSyncing) return 'syncing';
    if (syncError) return 'failed';
    if (hasPendingChanges) return 'pending';
    return 'synced';
  }, [isOnline, isSyncing, syncError, hasPendingChanges]);

  const runSync = useCallback(async (): Promise<boolean> => {
    if (access!=='allowed'||!shop || !isOnline || !isSupabaseConfigured) return false;
    setIsSyncing(true);
    try {
      const res = await syncWithCloud(shop.id);
      if (res.status === 'synced') {
        setSyncError(null);
        return true;
      }
      if (res.status === 'error') {
        setSyncError(res.errorMessage ?? 'Sync failed');
      }
      return false;
    } finally {
      setIsSyncing(false);
    }
  }, [shop, isOnline, access]);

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
    if (typeof document === 'undefined' || !settingsRecord) return;
    const isDark = settingsRecord.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('udhaar_khata_theme', settingsRecord.theme);
    } catch {
      // Ignore storage errors
    }
  }, [settingsRecord]);

  useEffect(() => {
    if (settingsRecord?.language && settingsRecord.language !== i18n.language) {
      void i18n.changeLanguage(settingsRecord.language);
    }
  }, [settingsRecord?.language, i18n]);

  const { txByCustomer, summaries, dashboardMetrics } = useLedger(customers, transactions, settings.overdueDays);

  const selectedSummary = useMemo(() => {
    if (!selectedCustomerId) return null;
    return summaries.find((s) => s.customer.id === selectedCustomerId) ?? null;
  }, [summaries, selectedCustomerId]);

  const showToastWithUndo = useCallback((message: string, undo: UndoableAction | null = null) => {
    setSaveToast(message);
    setUndoAction(undo);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setSaveToast(null);
      setUndoAction(null);
    }, 6000);
  }, []);

  const handleUndoLastTransaction = useCallback(async () => {
    if (!undoAction) return;
    const action = undoAction;
    setUndoAction(null);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }

    if (action.kind === 'create') {
      await ledgerRepo.deleteTransaction(action.tx.id);
    } else {
      await ledgerRepo.updateTransaction(action.prev.id, {
        type: action.prev.type,
        amount: action.prev.amount,
        date: action.prev.date,
        note: action.prev.note
      });
    }
    scheduleSync();
    showToastWithUndo(t('actions.undone'), null);
  }, [undoAction, scheduleSync, showToastWithUndo, t]);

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
    (
      customerName: string,
      type: TransactionType,
      amount: number,
      previousPending: number,
      undo?: UndoableAction
    ) => {
      const updatedPending =
        Math.round((previousPending + (type === 'gave' ? amount : -amount)) * 100) / 100;
      const toastMsg = buildVisualSaveToast(type, amount, customerName, t);
      showToastWithUndo(toastMsg + ' · ' + t(updatedPending < 0 ? 'customers.advanceTag' : 'tools.balance') + ' ' + formatINR(Math.abs(updatedPending)), undo ?? null);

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
      showToastWithUndo,
      t
    ]
  );

  // Only build screen content once auth ownership & shop resolution finish (never expose cached data early)
  let screenContent: React.ReactNode = null;

  if (isBootReady) {
    if (!ownerId) {
      screenContent = (
        <AuthPage
          onLanguageChange={handleLanguageChange}
        />
      );
    } else if(access!=='allowed'){
      screenContent=<main className="mx-auto max-w-md p-8">
        <h1 className="text-2xl font-bold">{access==='paused'?'Shop paused':access==='checking'?'Checking shop access…':'Unable to check shop access'}</h1>
        <p className="my-4">{access==='paused'?'Your records are saved. Contact Autocept to restore access.':'Connect to the internet to continue.'}</p>
        <button className="rounded-xl bg-teal-700 p-3 text-white" onClick={()=>location.reload()}>Check again</button>
        <button className="p-3" onClick={()=>void supabase?.auth.signOut({scope:'local'})}>Sign out</button>
      </main>
    } else if (settings.pinHash && !pinVerified) {
      screenContent = (
        <PinLockScreen
          biometric={settings.biometric}
          expectedPinHash={settings.pinHash}
          onUnlock={() => setPinVerified(true)}
        />
      );
    } else if (!shop) {
      screenContent = (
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
    } else {
      const showingMobileDetail = activeTab === 'customers' && !isMdUp && selectedSummary !== null;

      const renderDetailContent = (summary: NonNullable<typeof selectedSummary>) => (
        <CustomerDetailPage
          key={summary.customer.id}
          shopName={shop.shopName}
          sync={scheduleSync}
          deleted={(rawTransactions ?? []).filter(tx => tx.deletedAt && tx.customerId === summary.customer.id)}
          summary={summary}
          transactions={txByCustomer.get(summary.customer.id) ?? []}
          payee={settings.upiPayee?.shopId === shop.id ? settings.upiPayee : undefined}
          qr={settings.upiQr?.shopId === shop.id ? settings.upiQr.image : undefined}
          onCollect={() => {
            openAddTransaction(summary.customer.id, 'received');
            setDirectQr(true);
          }}
          onAddTransaction={(type) => openAddTransaction(summary.customer.id, type)}
          onEditTransaction={(tx) => {
            setEditingTx(tx);
            setTxFixedCustomerId(tx.customerId);
            setTxModalOpen(true);
          }}
          onEditCustomer={() => {
            setEditingCustomer(summary.customer);
            setCustomerModalOpen(true);
          }}
          onDeleteCustomer={async () => {
            const id = summary.customer.id;
            setSelectedCustomerId(null);
            await ledgerRepo.deleteCustomer(id);
            scheduleSync();
          }}
        />
      );

      screenContent = (
        <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-main)' }}>
      <TopBar
        title={showingMobileDetail ? selectedSummary.customer.name : shop.shopName}
        subtitle={showingMobileDetail ? undefined : shop.ownerName}
        showBack={showingMobileDetail}
        onBack={() => setSelectedCustomerId(null)}
        onLanguageChange={handleLanguageChange}
        syncState={syncState}
        onSyncNow={() => {
          void runSync();
        }}
      />

      <div className="mx-auto flex max-w-7xl">
        {/* Tablet (768px) rail & Desktop (1024px+) sidebar */}
        <SideNav
          activeTab={activeTab}
          overdueCount={dashboardMetrics.overdueCount}
          onChange={switchTab}
          onAddCustomer={openAddCustomer}
          onAddEntry={() => openAddTransaction(selectedCustomerId, 'gave')}
          onVoiceEntry={() => openVoiceEntry(selectedCustomerId)}
        />

        <main key={shop.id} className="ledger-main min-w-0 flex-1 px-3 pt-2.5 md:px-5 md:pt-4">
          {saveToast && (activeTab === 'customers' || activeTab === 'rush') && (
            <div
              role="status"
              className="save-notice mb-2.5 flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-base font-bold shadow-sm"
              style={{
                backgroundColor: 'var(--paid-bg)',
                color: 'var(--paid)',
                border: '1px solid color-mix(in srgb, var(--paid) 30%, transparent)'
              }}
            >
              <span className="min-w-0 flex-1">{saveToast}</span>
              {undoAction && (
                <button
                  type="button"
                  onClick={() => void handleUndoLastTransaction()}
                  className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-extrabold text-white transition active:scale-95"
                  style={{ backgroundColor: 'var(--primary)' }}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>{t('actions.undo')}</span>
                </button>
              )}
            </div>
          )}

          {offlineBanner && (
            <div
              role="status"
              className="mb-2.5 rounded-2xl px-4 py-3 text-sm font-bold shadow-xs"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--due)' }}
            >
              {offlineBanner}
            </div>
          )}

          {showingMobileDetail && renderDetailContent(selectedSummary)}
          <Activity mode={activeTab === 'rush' ? 'visible' : 'hidden'}>
            <div className="tab-page mx-auto max-w-xl">
              <RushModePage
                newCustomerId={rushCustomer}
                consumeCustomer={setRushCustomer}
                summaries={summaries}
                customers={customers}
                onAddCustomer={openAddCustomer}
                onSpeakEntry={() => openVoiceEntry(null)}
                onSave={async (data) => {
                  const created = await ledgerRepo.addTransaction({
                    shopId: shop.id,
                    ...data
                  });
                  scheduleSync();
                  void playEntryChime();
                  showToastWithUndo(t('transaction.rushSaved'), { kind: 'create', tx: created });
                }}
              />
            </div>
          </Activity>
          <Activity mode={activeTab === 'customers' && !showingMobileDetail ? 'visible' : 'hidden'}>
            <div className="tab-page lg:grid lg:grid-cols-[minmax(360px,460px)_1fr] lg:items-start lg:gap-5">
              <CustomersPage key={listVersion}
                summaries={summaries}
                totalMarketPending={dashboardMetrics.totalMarketPending}
                todayGiven={dashboardMetrics.todayGiven}
                todayCollections={dashboardMetrics.todayCollections}
                filter={customerFilter}
                selectedCustomerId={isMdUp ? selectedCustomerId : null}
                isLoading={isLedgerLoading}
                syncState={syncState}
                onSyncRetry={() => {
                  void runSync();
                }}
                onFilterChange={setCustomerFilter}
                onSelectCustomer={(id) => setSelectedCustomerId(id)}
                onAddEntryForCustomer={(id) => openAddTransaction(id, 'gave')}
                onAddFirstCustomer={openAddCustomer}
              />

              {/* Desktop (1024px+) right-hand split pane */}
              <aside className="hidden lg:sticky lg:top-[76px] lg:block lg:max-h-[calc(100vh-92px)] lg:overflow-y-auto">
                {isDesktop && selectedSummary ? (
                  renderDetailContent(selectedSummary)
                ) : (
                  <div
                    className="flex min-h-80 flex-col items-center justify-center rounded-3xl p-8 text-center"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)'
                    }}
                  >
                    <div
                      className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl"
                      style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--primary)' }}
                    >
                      <BookOpen className="h-7 w-7" aria-hidden="true" />
                    </div>
                    <p className="max-w-sm text-base font-bold" style={{ color: 'var(--text-muted)' }}>
                      {t('customers.selectToView')}
                    </p>
                  </div>
                )}
              </aside>
            </div>
          </Activity>
          <Activity mode={activeTab === 'dashboard' ? 'visible' : 'hidden'}>
            <div className="tab-page mx-auto max-w-5xl">
              <DashboardPage
                summaries={summaries}
                rows={transactions}
                metrics={dashboardMetrics}
                overdueDaysThreshold={settings.overdueDays}
                onSelectCustomer={(id) => {
                  setCustomerFilter('all');
                  setSelectedCustomerId(id);
                  setActiveTab('customers');
                }}
                onViewOverdue={() => {
                  setSelectedCustomerId(null);
                  setListVersion(v => v + 1);
                  scrollPositions.current.delete(ownerId + '/customers');
                  setCustomerFilter('overdue');
                  setActiveTab('customers');
                }}
              />
            </div>
          </Activity>
          <Activity mode={activeTab === 'settings' ? 'visible' : 'hidden'}>
            <div className="tab-page mx-auto max-w-5xl">
              <SettingsPage
                onPayeeChange={async upiPayee => { await saveShopPayee(shop.id, upiPayee); scheduleSync(); }}
                onBiometric={async biometric => { await ledgerRepo.updateSettings({ biometric }); }}
                onQrChange={async (image) => {
                  await ledgerRepo.updateSettings({ upiQr: image ? { shopId: shop.id, image } : undefined });
                }}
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
                  await ledgerRepo.updateSettings({ pinHash, biometric: false });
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
                onSignOut={async () => {
                  if (hasPendingChanges) return;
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
            </div>
          </Activity>
          {!showingMobileDetail && (
            <footer className={activeTab === 'customers' ? 'site-credit with-actions' : 'site-credit'}>
              <OperatorCredit />
            </footer>
          )}
        </main>
      </div>

      {/* Tablet (768px - 1023px) slide-over detail panel */}
      {isMdUp && !isDesktop && selectedSummary && activeTab === 'customers' && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/45 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={selectedSummary.customer.name}
        >
          <div className="flex-1" onClick={() => setSelectedCustomerId(null)} aria-hidden="true" />
          <div
            className="h-full w-full max-w-md overflow-y-auto p-4 shadow-2xl"
            style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-main)' }}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="truncate text-lg font-extrabold">{selectedSummary.customer.name}</h2>
              <button
                type="button"
                onClick={() => setSelectedCustomerId(null)}
                aria-label={t('actions.close')}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
              >
                <X className="h-6 w-6" />
              </button>
            </div>
            {renderDetailContent(selectedSummary)}
          </div>
        </div>
      )}

      {!showingMobileDetail && (
        <>
          {activeTab === 'customers' && (
            <QuickAddFab
              onAddCustomer={openAddCustomer}
              onAddEntry={() => openAddTransaction(null, 'gave')}
              onVoiceEntry={() => openVoiceEntry(null)}
            />
          )}

          <BottomNav
            activeTab={activeTab}
            overdueCount={dashboardMetrics.overdueCount}
            onChange={switchTab}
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
            if (activeTab === 'rush') setRushCustomer(created.id);
            else setSelectedCustomerId(created.id);
          }
          scheduleSync();
        }}
        onClose={() => {
          setCustomerModalOpen(false);
          setEditingCustomer(null);
        }}
      />

      <TransactionModal
        directQr={directQr}
        savePayee={async upiPayee => { await saveShopPayee(shop.id, upiPayee); scheduleSync(); }}
        payee={settings.upiPayee?.shopId === shop.id ? settings.upiPayee : undefined}
        qr={settings.upiQr?.shopId === shop.id ? settings.upiQr.image : undefined}
        summaries={summaries}
        open={txModalOpen}
        customers={customers}
        fixedCustomerId={txFixedCustomerId}
        initialType={txInitialType}
        editingTransaction={editingTx}
        onSave={async (data) => {
          if (editingTx) {
            const prevSnapshot = { ...editingTx };
            await ledgerRepo.updateTransaction(editingTx.id, {
              type: data.type,
              amount: data.amount,
              date: data.date,
              note: data.note
            });
            const custName =
              customers.find((c) => c.id === data.customerId)?.name ?? '';
            showToastWithUndo(
              buildVisualSaveToast(data.type, data.amount, custName, t),
              { kind: 'edit', prev: prevSnapshot }
            );
          } else {
            const custSummary = summaries.find((s) => s.customer.id === data.customerId);
            const created = await ledgerRepo.addTransaction({
              shopId: shop.id,
              ...data
            });
            const undo: UndoableAction = { kind: 'create', tx: created };
            if (activeTab === 'rush') {
              void playEntryChime();
              showToastWithUndo(t('transaction.rushSaved'), undo);
            } else if (custSummary) {
              void announceNewTransaction(
                custSummary.customer.name,
                data.type,
                data.amount,
                custSummary.pending,
                undo
              );
            }
          }
          scheduleSync();
        }}
        onDelete={async (txId) => {
          await ledgerRepo.deleteTransaction(txId);
          scheduleSync();
        }}
        onVoiceEntry={() => {
          setDirectQr(false);
          setTxModalOpen(false);
          setTxVoiceNotice(null);
          openVoiceEntry(txFixedCustomerId);
        }}
        voiceNotice={txVoiceNotice}
        onClose={() => {
          setDirectQr(false);
          setTxModalOpen(false);
          setEditingTx(null);
          setTxVoiceNotice(null);
        }}
      />

      <VoiceEntryModal
        summaries={summaries}
        todayCollections={dashboardMetrics.todayCollections}
        speakAnswers={settings.ttsEnabled}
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

          if (!targetCustomerId && draft.newCustomerName) {
            const created = await ledgerRepo.addCustomer({
              shopId: shop.id,
              name: draft.newCustomerName
            });
            targetCustomerId = created.id;
          }
          if (!targetCustomerId) return;
          const createdTx = await ledgerRepo.addTransaction({
            shopId: shop.id,
            customerId: targetCustomerId,
            type: draft.type,
            amount: draft.amount,
            date: draft.date,
            note: draft.note
          });
          const undo: UndoableAction = { kind: 'create', tx: createdTx };
          if (activeTab === 'rush') {
            await playEntryChime();
            showToastWithUndo(t('transaction.rushSaved'), undo);
          } else if (targetCustomerName) {
            void announceNewTransaction(
              targetCustomerName,
              draft.type,
              draft.amount,
              previousPending,
              undo
            );
          }
          if (activeTab !== 'rush' && !isMdUp) {
            setSelectedCustomerId(targetCustomerId);
          } else if (activeTab !== 'rush') {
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
  }

  return (
    <>
      <Suspense fallback={<div className="p-6" role="status">{t('splash.loading')}</div>}>
        {screenContent}
      </Suspense>
      {settingsReady && !splashDone && (
        <SplashScreen
          exiting={splashExiting}
          errorMessage={startupError}
          onRetry={() => {
            setStartupError(null);
            setStartupAttempt((n) => n + 1);
          }}
        />
      )}
    </>
  );
}

export default App;

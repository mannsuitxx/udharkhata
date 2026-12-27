import type { AppLanguage } from '../i18n';

export type RecordSyncStatus = 'synced' | 'pending';
export type AppSyncState = 'synced' | 'pending' | 'offline' | 'syncing' | 'failed';

export type TransactionType = 'gave' | 'received';

export interface ShopProfile {
  id: string;
  ownerId: string;
  shopName: string;
  ownerName: string;
  language: AppLanguage;
  overdueDays: number;
  createdAt: number;
  updatedAt: number;
  syncStatus: RecordSyncStatus;
}

export interface Customer {
  creditLimit?: number;
  promisedOn?: string;
  id: string;
  shopId: string;
  name: string;
  phone?: string;
  note?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
  syncStatus: RecordSyncStatus;
}

export interface Transaction {
  id: string;
  shopId: string;
  customerId: string;
  type: TransactionType;
  amount: number;
  note?: string;
  /** Local date formatted as YYYY-MM-DD */
  date: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
  syncStatus: RecordSyncStatus;
}

export interface AppSettings {
  id: 'default';
  language: AppLanguage;
  /** Local-only PIN hash, never synced to cloud */
  pinHash: string | null;
  overdueDays: number;
  theme: 'light' | 'dark';
  ttsEnabled: boolean;
  ttsSpeakBalance: boolean;
  ttsRate: number;
  ttsVolume: number;
  activeShopId: string | null;
  activeOwnerId: string | null;
  biometric?: boolean;
  payeeSync?: { shopId: string; pending: boolean; revision: string };
  upiPayee?: { shopId: string; id: string; name: string };
  upiQr?: { shopId: string; image: string };
  pullCursors?: { shopId: string; customers: string | null; transactions: string | null };
  lastServerCursor: string | null;
}

export type CustomerStatus = 'overdue' | 'pending' | 'paid' | 'advance';

export interface CustomerSummary {
  customer: Customer;
  totalGave: number;
  totalReceived: number;
  /** Positive means customer owes shopkeeper; negative means advance paid */
  pending: number;
  oldestUnpaidDate: string | null;
  oldestUnpaidDays: number;
  isOverdue: boolean;
  status: CustomerStatus;
  lastTransactionDate: string | null;
}

export interface DashboardMetrics {
  totalMarketPending: number;
  todayCollections: number;
  todayGiven: number;
  overdueCount: number;
  top5Dues: CustomerSummary[];
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  customers: Customer[];
  transactions: Transaction[];
  settings?: Partial<Pick<AppSettings, 'language' | 'overdueDays' | 'theme'>>;
}

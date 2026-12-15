import type {
  Order,
  Product,
  Category,
  Customer,
  Offer,
  ComboOffer,
  StoreSettings,
} from '../types';

// ======================================================
// CONNECTION STATUS
// ======================================================

export type ConnectionStatus =
  | 'online'
  | 'offline'
  | 'checking'
  | 'backend-unavailable'
  | 'database-unavailable';

// ======================================================
// SYNCHRONIZATION STATUS
// ======================================================

export type SyncStatus =
  | 'pending'
  | 'syncing'
  | 'synced'
  | 'failed'
  | 'conflict'
  | 'authentication-required';

// ======================================================
// OFFLINE CASHIER
// ======================================================

export interface OfflineCashier {
  id: string;
  name: string;
  role: string;
  permissions: string[];
  verifiedAt: string;
  expiresAt: string;
}

// ======================================================
// OFFLINE ORDER
// ======================================================

export interface OfflineOrder {
  id: string;
  order: Order;

  cashierId: string;
  cashierName: string;
  deviceId: string;

  syncStatus: SyncStatus;

  createdAt: string;
  updatedAt: string;
  syncedAt?: string;

  retryCount: number;
  lastAttemptAt?: string;
  lastError?: string;
  nextRetryAt?: string;
}

// ======================================================
// BILLING CACHE
// ======================================================

export interface BillingCache {
  id: string;

  products: Product[];
  categories: Category[];
  customers: Customer[];
  offers: Offer[];
  combos: ComboOffer[];

  settings: StoreSettings;
  cashier: OfflineCashier;

  cachedAt: string;
  updatedAt: string;
}

// ======================================================
// SYNCHRONIZATION RESPONSE
// ======================================================

export interface OrderSyncResponse {
  success: boolean;
  duplicate: boolean;
  orderId: string;
  message?: string;
}

// ======================================================
// SYNCHRONIZATION SUMMARY
// ======================================================

export interface SyncSummary {
  pending: number;
  syncing: number;
  synced: number;
  failed: number;
  conflicts: number;
  authenticationRequired: number;

  lastSyncAt?: string;
  isSyncing: boolean;
}

// ======================================================
// DATABASE HEALTH RESPONSE
// ======================================================

export interface DatabaseHealthResponse {
  ok: boolean;
  database: 'connected' | 'disconnected';
  timestamp: string;
}

// ======================================================
// DEVICE INFORMATION
// ======================================================

export interface OfflineDevice {
  id: string;
  createdAt: string;
  lastOnlineAt?: string;
  lastSyncAt?: string;
}
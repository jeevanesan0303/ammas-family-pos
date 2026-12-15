import {
  offlineDb,
  initializeOfflineDatabase,
} from './database';

import type {
  BillingCache,
  OfflineCashier,
} from './types';

// ======================================================
// AMMA FAMILY RESTAURANT
// OFFLINE BILLING CACHE
// ======================================================

type BillingCacheInput = Omit<
  BillingCache,
  'id' | 'cachedAt' | 'updatedAt'
>;

// ======================================================
// CACHE IDENTIFICATION
// ======================================================

function getCacheId(cashierId: string): string {
  return `billing-cache:${cashierId}`;
}

// ======================================================
// CASHIER PERMISSION VALIDATION
// ======================================================

export function canUseOfflineBilling(
  cashier: OfflineCashier
): boolean {
  if (!cashier?.id) {
    return false;
  }

  const hasPermission =
    cashier.role === 'Admin' ||
    cashier.permissions.includes('pos');

  if (!hasPermission) {
    return false;
  }

  const expiresAt = Date.parse(cashier.expiresAt);

  return (
    Number.isFinite(expiresAt) &&
    expiresAt > Date.now()
  );
}

// ======================================================
// SAVE BILLING CACHE
// ======================================================

export async function saveBillingCache(
  input: BillingCacheInput
): Promise<BillingCache> {
  await initializeOfflineDatabase();

  if (!canUseOfflineBilling(input.cashier)) {
    throw new Error(
      'Cashier is not authorized for offline billing.'
    );
  }

  if (
    !Array.isArray(input.products) ||
    !Array.isArray(input.categories) ||
    !Array.isArray(input.customers) ||
    !Array.isArray(input.offers) ||
    !Array.isArray(input.combos) ||
    !input.settings
  ) {
    throw new Error(
      'Incomplete billing cache data.'
    );
  }

  const now = new Date().toISOString();

  const cache: BillingCache = {
    ...input,

    id: getCacheId(input.cashier.id),

    cachedAt: now,

    updatedAt: now,
  };

  await offlineDb.billingCache.put(cache);

  console.info(
    '[Offline Billing] Billing cache saved.'
  );

  return cache;
}

// ======================================================
// LOAD BILLING CACHE
// ======================================================

export async function getBillingCache(
  cashierId: string
): Promise<BillingCache | null> {
  await initializeOfflineDatabase();

  if (!cashierId) {
    return null;
  }

  const cache = await offlineDb.billingCache.get(
    getCacheId(cashierId)
  );

  if (!cache) {
    return null;
  }

  if (cache.cashier.id !== cashierId) {
    return null;
  }

  if (!canUseOfflineBilling(cache.cashier)) {
    return null;
  }

  return cache;
}

// ======================================================
// CHECK CACHE AVAILABILITY
// ======================================================

export async function hasBillingCache(
  cashierId: string
): Promise<boolean> {
  const cache = await getBillingCache(cashierId);

  return cache !== null;
}

// ======================================================
// GET CACHE INFORMATION
// ======================================================

export async function getBillingCacheInfo(
  cashierId: string
) {
  const cache = await getBillingCache(cashierId);

  if (!cache) {
    return {
      available: false,
      products: 0,
      categories: 0,
      customers: 0,
      offers: 0,
      combos: 0,
      cachedAt: null,
    };
  }

  return {
    available: true,

    products: cache.products.length,

    categories: cache.categories.length,

    customers: cache.customers.length,

    offers: cache.offers.length,

    combos: cache.combos.length,

    cachedAt: cache.cachedAt,
  };
}

// ======================================================
// REMOVE CASHIER CACHE
// Does not delete pending offline orders.
// ======================================================

export async function clearBillingCache(
  cashierId: string
): Promise<void> {
  await initializeOfflineDatabase();

  if (!cashierId) {
    return;
  }

  await offlineDb.billingCache.delete(
    getCacheId(cashierId)
  );
}
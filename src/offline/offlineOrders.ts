import type { Order } from '../types';

import {
  offlineDb,
  initializeOfflineDatabase,
  getOfflineDevice,
} from './database';

import {
  canUseOfflineBilling,
} from './billingCache';

import type {
  OfflineOrder,
  OfflineCashier,
  SyncStatus,
  SyncSummary,
} from './types';

// ======================================================
// AMMA FAMILY RESTAURANT
// OFFLINE ORDER MANAGEMENT
// ======================================================

// ======================================================
// GENERATE UNIQUE ORDER NUMBER
// ======================================================

export function generateOfflineOrderId(): string {
  return `ORD-${crypto.randomUUID()}`;
}

// ======================================================
// VALIDATE ORDER
// ======================================================

function validateOrder(order: Order): void {
  if (!order.id) {
    throw new Error('Order ID is required.');
  }

  if (
    !Array.isArray(order.items) ||
    order.items.length === 0 || order.items.length > 500
  ) {
    throw new Error('The order is empty.');
  }

  if (
    !Number.isFinite(order.total) ||
    order.total < 0
  ) {
    throw new Error('Invalid order total.');
  }

  if (
    !order.createdAt ||
    !Number.isFinite(Date.parse(order.createdAt))
  ) {
    throw new Error('Invalid order date.');
  }

  for (const item of order.items) {
    if (
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0 || item.quantity > 1000
    ) {
      throw new Error('Invalid product quantity.');
    }

    if (
      !Number.isFinite(item.price) ||
      item.price < 0
    ) {
      throw new Error('Invalid product price.');
    }
  }
}

// ======================================================
// SAVE ORDER LOCALLY
// ======================================================

export async function saveOfflineOrder(
  order: Order,
  cashier: OfflineCashier
): Promise<OfflineOrder> {
  await initializeOfflineDatabase();

  if (!canUseOfflineBilling(cashier)) {
    throw new Error(
      'Cashier authorization has expired.'
    );
  }

  validateOrder(order);

  const device = await getOfflineDevice();

  const now = new Date().toISOString();

  const record: OfflineOrder = {
    id: order.id,

    order: {
      ...order,
      cashierName: cashier.name,
    },

    cashierId: cashier.id,

    cashierName: cashier.name,

    deviceId: device.id,

    syncStatus: 'pending',

    createdAt: order.createdAt,

    updatedAt: now,

    retryCount: 0,
  };

  return offlineDb.transaction(
    'rw',
    offlineDb.orders,
    async () => {
      const existing = await offlineDb.orders.get(
        record.id
      );

      if (existing) {
        if (
          existing.cashierId !== record.cashierId ||
          JSON.stringify(existing.order) !==
            JSON.stringify(record.order)
        ) {
          throw new Error(
            'Order ID already exists with different billing information.'
          );
        }

        return existing;
      }

      await offlineDb.orders.add(record);

      console.info(
        '[Offline Billing] Order saved:',
        record.id
      );

      return record;
    }
  );
}

// ======================================================
// GET SINGLE OFFLINE ORDER
// ======================================================

export async function getOfflineOrder(
  orderId: string
): Promise<OfflineOrder | null> {
  await initializeOfflineDatabase();

  const order = await offlineDb.orders.get(
    orderId
  );

  return order ?? null;
}

// ======================================================
// GET ALL LOCAL ORDERS
// ======================================================

export async function getOfflineOrders(): Promise<
  OfflineOrder[]
> {
  await initializeOfflineDatabase();

  return offlineDb.orders
    .orderBy('createdAt')
    .reverse()
    .toArray();
}

// ======================================================
// GET CASHIER ORDERS
// ======================================================

export async function getCashierOfflineOrders(
  cashierId: string
): Promise<OfflineOrder[]> {
  await initializeOfflineDatabase();

  return offlineDb.orders
    .where('cashierId')
    .equals(cashierId)
    .reverse()
    .sortBy('createdAt');
}

// ======================================================
// GET ORDERS WAITING FOR SYNCHRONIZATION
// ======================================================

export async function getPendingOfflineOrders(
  cashierId: string
): Promise<OfflineOrder[]> {
  await initializeOfflineDatabase();

  const now = Date.now();

  return offlineDb.orders
    .where('cashierId')
    .equals(cashierId)
    .filter((record) => {
      const eligible =
        record.syncStatus === 'pending' ||
        record.syncStatus === 'failed';

      if (!eligible) {
        return false;
      }

      if (!record.nextRetryAt) {
        return true;
      }

      return Date.parse(record.nextRetryAt) <= now;
    })
    .sortBy('createdAt');
}

// ======================================================
// MARK ORDER AS SYNCHRONIZING
// ======================================================

export async function markOrderSyncing(
  orderId: string
): Promise<boolean> {
  await initializeOfflineDatabase();

  return offlineDb.transaction(
    'rw',
    offlineDb.orders,
    async () => {
      const record = await offlineDb.orders.get(
        orderId
      );

      if (
        !record ||
        !['pending', 'failed'].includes(
          record.syncStatus
        )
      ) {
        return false;
      }

      const now = new Date().toISOString();

      await offlineDb.orders.update(orderId, {
        syncStatus: 'syncing',

        lastAttemptAt: now,

        updatedAt: now,

        retryCount: record.retryCount + 1,
      });

      return true;
    }
  );
}

// ======================================================
// MARK ORDER AS SYNCHRONIZED
// ======================================================

export async function markOrderSynced(
  orderId: string
): Promise<void> {
  await initializeOfflineDatabase();

  const now = new Date().toISOString();

  await offlineDb.orders.update(orderId, {
    syncStatus: 'synced',

    syncedAt: now,

    updatedAt: now,

    lastError: undefined,

    nextRetryAt: undefined,
  });
}

// ======================================================
// MARK SYNCHRONIZATION FAILURE
// ======================================================

export async function markOrderSyncFailed(
  orderId: string,
  errorMessage: string
): Promise<void> {
  await initializeOfflineDatabase();

  await offlineDb.transaction(
    'rw',
    offlineDb.orders,
    async () => {
      const record = await offlineDb.orders.get(
        orderId
      );

      if (
        !record ||
        record.syncStatus !== 'syncing'
      ) {
        return;
      }

      // Retry delay increases gradually.
      // Maximum retry interval: 5 minutes.

      const delay = Math.min(
        5000 * Math.pow(
          2,
          Math.min(record.retryCount, 6)
        ),
        300000
      );

      await offlineDb.orders.update(orderId, {
        syncStatus: 'failed',

        lastError: errorMessage,

        updatedAt: new Date().toISOString(),

        nextRetryAt: new Date(
          Date.now() + delay
        ).toISOString(),
      });
    }
  );
}

// ======================================================
// MARK ORDER CONFLICT
// ======================================================

export async function markOrderConflict(
  orderId: string,
  message: string
): Promise<void> {
  await initializeOfflineDatabase();

  await offlineDb.orders.update(orderId, {
    syncStatus: 'conflict',

    lastError: message,

    updatedAt: new Date().toISOString(),

    nextRetryAt: undefined,
  });
}

// ======================================================
// MARK AUTHENTICATION REQUIRED
// ======================================================

export async function markAuthenticationRequired(
  orderId: string
): Promise<void> {
  await initializeOfflineDatabase();

  await offlineDb.orders.update(orderId, {
    syncStatus: 'authentication-required',

    lastError:
      'Sign in using the original cashier account.',

    updatedAt: new Date().toISOString(),

    nextRetryAt: undefined,
  });
}

// ======================================================
// RESUME ORDERS AFTER CASHIER LOGIN
// ======================================================

export async function resumeCashierOrders(
  cashierId: string
): Promise<number> {
  await initializeOfflineDatabase();

  return offlineDb.orders
    .where('[cashierId+syncStatus]')
    .equals([
      cashierId,
      'authentication-required',
    ])
    .modify({
      syncStatus: 'pending',

      lastError: undefined,

      nextRetryAt: undefined,

      updatedAt: new Date().toISOString(),
    });
}

// ======================================================
// RECOVER INTERRUPTED SYNCHRONIZATION
// ======================================================

export async function recoverInterruptedOrders(): Promise<number> {
  await initializeOfflineDatabase();

  const cutoff = Date.now() - 120000;

  return offlineDb.orders
    .where('syncStatus')
    .equals('syncing')
    .filter((record) => {
      const attemptedAt = Date.parse(
        record.lastAttemptAt ?? record.updatedAt
      );

      return attemptedAt < cutoff;
    })
    .modify({
      syncStatus: 'pending',

      updatedAt: new Date().toISOString(),

      nextRetryAt: undefined,
    });
}

// ======================================================
// GET SYNCHRONIZATION SUMMARY
// ======================================================

export async function getSyncSummary(): Promise<SyncSummary> {
  await initializeOfflineDatabase();

  const statuses: SyncStatus[] = [
    'pending',
    'syncing',
    'synced',
    'failed',
    'conflict',
    'authentication-required',
  ];

  const counts = await Promise.all(
    statuses.map((status) =>
      offlineDb.orders
        .where('syncStatus')
        .equals(status)
        .count()
    )
  );

  const synchronizedOrders =
    await offlineDb.orders
      .where('syncStatus')
      .equals('synced')
      .toArray();

  const lastSyncAt = synchronizedOrders
    .map((record) => record.syncedAt ?? '')
    .filter(Boolean)
    .sort()
    .pop();

  return {
    pending: counts[0],

    syncing: counts[1],

    synced: counts[2],

    failed: counts[3],

    conflicts: counts[4],

    authenticationRequired: counts[5],

    lastSyncAt,

    isSyncing: counts[1] > 0,
  };
}

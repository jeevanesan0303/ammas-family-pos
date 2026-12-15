import Dexie, { type Table } from 'dexie';

import type {
  OfflineOrder,
  BillingCache,
  OfflineDevice,
} from './types';

// ======================================================
// AMMA FAMILY RESTAURANT
// OFFLINE BILLING DATABASE
// ======================================================

const DATABASE_NAME = 'AmmaFamilyPOSOffline';

const DATABASE_VERSION = 1;

// ======================================================
// DATABASE STRUCTURE
// ======================================================

class AmmaOfflineDatabase extends Dexie {
  orders!: Table<OfflineOrder, string>;

  billingCache!: Table<BillingCache, string>;

  devices!: Table<OfflineDevice, string>;

  constructor() {
    super(DATABASE_NAME);

    this.version(DATABASE_VERSION).stores({
      orders: [
        'id',
        'syncStatus',
        'cashierId',
        'deviceId',
        'createdAt',
        'updatedAt',
        'nextRetryAt',
        '[cashierId+syncStatus]',
      ].join(', '),

      billingCache: 'id, cachedAt, updatedAt',

      devices: 'id, createdAt',
    });
  }
}

// ======================================================
// DATABASE INSTANCE
// ======================================================

export const offlineDb = new AmmaOfflineDatabase();

// ======================================================
// INITIALIZE DATABASE
// ======================================================

export async function initializeOfflineDatabase(): Promise<void> {
  if (offlineDb.isOpen()) {
    return;
  }

  try {
    await offlineDb.open();

    console.info(
      '[Offline Billing] Database initialized successfully.'
    );
  } catch (error) {
    console.error(
      '[Offline Billing] Database initialization failed:',
      error
    );

    throw new Error(
      'Unable to initialize offline billing storage.'
    );
  }
}

// ======================================================
// REQUEST PERSISTENT STORAGE
// ======================================================

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) {
      return false;
    }

    if (await navigator.storage.persisted()) {
      return true;
    }

    return await navigator.storage.persist();
  } catch (error) {
    console.warn(
      '[Offline Billing] Persistent storage unavailable:',
      error
    );

    return false;
  }
}

// ======================================================
// DEVICE IDENTIFICATION
// ======================================================

export async function getOfflineDevice(): Promise<OfflineDevice> {
  await initializeOfflineDatabase();

  return offlineDb.transaction(
    'rw',
    offlineDb.devices,
    async () => {
      const existingDevice =
        await offlineDb.devices.toCollection().first();

      if (existingDevice) {
        return existingDevice;
      }

      const device: OfflineDevice = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      };

      await offlineDb.devices.add(device);

      return device;
    }
  );
}

// ======================================================
// DATABASE STORAGE INFORMATION
// ======================================================

export async function getOfflineStorageInfo() {
  try {
    const estimate =
      await navigator.storage?.estimate?.();

    const usage = estimate?.usage ?? 0;

    const quota = estimate?.quota ?? 0;

    return {
      usage,
      quota,

      usageMB: Number(
        (usage / 1024 / 1024).toFixed(2)
      ),

      quotaMB: Number(
        (quota / 1024 / 1024).toFixed(2)
      ),

      persistent:
        (await navigator.storage?.persisted?.()) ??
        false,
    };
  } catch {
    return {
      usage: 0,
      quota: 0,
      usageMB: 0,
      quotaMB: 0,
      persistent: false,
    };
  }
}

// ======================================================
// COUNT UNSYNCHRONIZED ORDERS
// ======================================================

export async function getUnsyncedOrderCount(): Promise<number> {
  await initializeOfflineDatabase();

  return offlineDb.orders
    .where('syncStatus')
    .anyOf([
      'pending',
      'syncing',
      'failed',
      'conflict',
      'authentication-required',
    ])
    .count();
}
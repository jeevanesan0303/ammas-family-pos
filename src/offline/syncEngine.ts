import {
  getPendingOfflineOrders,
  markOrderSyncing,
  markOrderSynced,
  markOrderSyncFailed,
  markOrderConflict,
  markAuthenticationRequired,
  recoverInterruptedOrders,
  resumeCashierOrders,
  getSyncSummary,
} from './offlineOrders';

import {
  initializeOfflineDatabase,
} from './database';

import {
  isBillingOnline,
  subscribeNetwork,
} from './networkMonitor';

import type {
  OfflineOrder,
  OrderSyncResponse,
  SyncSummary,
} from './types';

// ======================================================
// AMMA FAMILY RESTAURANT
// AUTOMATIC OFFLINE BILLING SYNCHRONIZATION
// ======================================================

const SYNC_ENDPOINT = '/api/orders/sync';

const SYNC_INTERVAL = 15000;

const REQUEST_TIMEOUT = 30000;

// ======================================================
// ENGINE STATE
// ======================================================

type SyncListener = (summary: SyncSummary) => void;

const listeners = new Set<SyncListener>();

let currentCashierId: string | null = null;

let intervalId: ReturnType<typeof setInterval> | null = null;

let unsubscribeNetwork: (() => void) | null = null;

let activeSync: Promise<void> | null = null;

let activeController: AbortController | null = null;

let generation = 0;

// ======================================================
// SYNCHRONIZATION ERROR
// ======================================================

class SyncRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);

    this.name = 'SyncRequestError';
  }
}

// ======================================================
// NOTIFY SYNCHRONIZATION LISTENERS
// ======================================================

async function notifyListeners(): Promise<void> {
  try {
    const summary = await getSyncSummary();

    for (const listener of listeners) {
      try {
        listener(summary);
      } catch (error) {
        console.error(
          '[Sync Engine] Listener error:',
          error
        );
      }
    }
  } catch (error) {
    console.error(
      '[Sync Engine] Summary error:',
      error
    );
  }
}

// ======================================================
// SEND INDIVIDUAL ORDER TO BACKEND
// ======================================================

async function uploadOrder(
  record: OfflineOrder
): Promise<OrderSyncResponse> {
  const controller = new AbortController();

  activeController = controller;

  const timeoutId = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT);

  try {
    const response = await fetch(SYNC_ENDPOINT, {
      method: 'POST',

      credentials: 'same-origin',

      cache: 'no-store',

      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },

      body: JSON.stringify({
        order: record.order,

        cashierId: record.cashierId,

        deviceId: record.deviceId,
      }),

      signal: controller.signal,
    });

    let data: any = null;

    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      throw new SyncRequestError(
        data?.error ||
          `Synchronization failed (${response.status}).`,
        response.status
      );
    }

    if (
      data?.success !== true ||
      data.orderId !== record.id
    ) {
      throw new SyncRequestError(
        'Invalid synchronization confirmation.',
        502
      );
    }

    return data as OrderSyncResponse;
  } finally {
    clearTimeout(timeoutId);

    if (activeController === controller) {
      activeController = null;
    }
  }
}

// ======================================================
// SYNCHRONIZE INDIVIDUAL ORDER
// ======================================================

async function synchronizeOrder(
  record: OfflineOrder
): Promise<boolean> {
  const claimed = await markOrderSyncing(
    record.id
  );

  if (!claimed) {
    return true;
  }

  await notifyListeners();

  try {
    const result = await uploadOrder(record);

    await markOrderSynced(record.id);

    console.info(
      '[Sync Engine] Order synchronized:',
      record.id,
      result.duplicate
        ? '(Already synchronized)'
        : '(New order)'
    );

    return true;
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Unknown synchronization error.';

    const status =
      error instanceof SyncRequestError
        ? error.status
        : 0;

    // Authentication or permission problem.

    if (status === 401 || status === 403) {
      await markAuthenticationRequired(
        record.id
      );

      return false;
    }

    // Invalid order or conflicting database record.

    if (
      status === 400 ||
      status === 409 ||
      status === 422
    ) {
      await markOrderConflict(
        record.id,
        message
      );

      return true;
    }

    // Temporary network, database or server error.

    await markOrderSyncFailed(
      record.id,
      message
    );

    console.warn(
      '[Sync Engine] Synchronization delayed:',
      record.id,
      message
    );

    return false;
  } finally {
    await notifyListeners();
  }
}

// ======================================================
// PROCESS PENDING ORDERS
// ======================================================

async function processPendingOrders(): Promise<void> {
  const cashierId = currentCashierId;

  const runGeneration = generation;

  if (!cashierId || !isBillingOnline()) {
    return;
  }

  await initializeOfflineDatabase();

  await recoverInterruptedOrders();

  const orders = await getPendingOfflineOrders(
    cashierId
  );

  for (const record of orders) {
    // Stop if the connection or cashier changes.

    if (
      !isBillingOnline() ||
      currentCashierId !== cashierId ||
      generation !== runGeneration
    ) {
      break;
    }

    const shouldContinue =
      await synchronizeOrder(record);

    if (!shouldContinue) {
      break;
    }
  }

  await notifyListeners();
}

// ======================================================
// PREVENT OVERLAPPING SYNCHRONIZATION
// ======================================================

export function synchronizePendingOrders(): Promise<void> {
  if (activeSync) {
    return activeSync;
  }

  if (!currentCashierId || !isBillingOnline()) {
    return Promise.resolve();
  }

  activeSync = processPendingOrders()
    .catch((error) => {
      console.error(
        '[Sync Engine] Synchronization error:',
        error
      );
    })
    .finally(() => {
      activeSync = null;
    });

  return activeSync;
}

// ======================================================
// START AUTOMATIC SYNCHRONIZATION
// Call only after successful authentication.
// ======================================================

export async function startSyncEngine(
  cashierId: string
): Promise<void> {
  if (!cashierId) {
    throw new Error(
      'Cashier ID is required.'
    );
  }

  stopSyncEngine();

  currentCashierId = cashierId;

  const startGeneration = generation;

  await initializeOfflineDatabase();

  await recoverInterruptedOrders();

  if (
    generation !== startGeneration ||
    currentCashierId !== cashierId
  ) {
    return;
  }

  await resumeCashierOrders(cashierId);

  if (
    generation !== startGeneration ||
    currentCashierId !== cashierId
  ) {
    return;
  }

  // Synchronize when connectivity becomes available.

  unsubscribeNetwork = subscribeNetwork(
    (network) => {
      if (network.status === 'online') {
        void synchronizePendingOrders();
      } else {
        activeController?.abort();
      }
    }
  );

  // Periodically retry pending orders.

  intervalId = setInterval(() => {
    if (isBillingOnline()) {
      void synchronizePendingOrders();
    }
  }, SYNC_INTERVAL);

  await notifyListeners();

  console.info(
    '[Sync Engine] Automatic synchronization started.'
  );
}

// ======================================================
// STOP AUTOMATIC SYNCHRONIZATION
// Does not delete any pending orders.
// ======================================================

export function stopSyncEngine(): void {
  generation += 1;

  currentCashierId = null;

  activeController?.abort();

  if (intervalId !== null) {
    clearInterval(intervalId);

    intervalId = null;
  }

  if (unsubscribeNetwork) {
    unsubscribeNetwork();

    unsubscribeNetwork = null;
  }
}

// ======================================================
// SUBSCRIBE TO SYNCHRONIZATION STATUS
// ======================================================

export function subscribeSyncStatus(
  listener: SyncListener
): () => void {
  listeners.add(listener);

  void notifyListeners();

  return () => {
    listeners.delete(listener);
  };
}

// ======================================================
// MANUAL SYNCHRONIZATION
// ======================================================

export async function syncNow(): Promise<SyncSummary> {
  await synchronizePendingOrders();

  return getSyncSummary();
}

// ======================================================
// CHECK ENGINE STATUS
// ======================================================

export function isSyncEngineRunning(): boolean {
  return intervalId !== null;
}

export function isSynchronizationInProgress(): boolean {
  return activeSync !== null;
}
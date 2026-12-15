import type {
  ConnectionStatus,
  DatabaseHealthResponse,
} from './types';

// ======================================================
// AMMA FAMILY RESTAURANT
// OFFLINE BILLING NETWORK MONITOR
// ======================================================

const HEALTH_ENDPOINT = '/api/health/database';

const CHECK_INTERVAL = 10000;

const REQUEST_TIMEOUT = 5000;

// ======================================================
// NETWORK STATE
// ======================================================

export interface NetworkState {
  status: ConnectionStatus;

  internetConnected: boolean;

  backendConnected: boolean;

  databaseConnected: boolean;

  lastCheckedAt: string | null;

  lastOnlineAt: string | null;
}

type NetworkListener = (
  state: NetworkState
) => void;

// ======================================================
// INITIAL STATE
// ======================================================

let state: NetworkState = {
  status: 'checking',

  internetConnected: navigator.onLine,

  backendConnected: false,

  databaseConnected: false,

  lastCheckedAt: null,

  lastOnlineAt: null,
};

const listeners = new Set<NetworkListener>();

let intervalId: ReturnType<typeof setInterval> | null = null;

let activeCheck: Promise<NetworkState> | null = null;

// ======================================================
// UPDATE NETWORK STATE
// ======================================================

function updateState(
  updates: Partial<NetworkState>
): NetworkState {
  state = {
    ...state,
    ...updates,
  };

  const snapshot = { ...state };

  listeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch (error) {
      console.error(
        '[Network Monitor] Listener error:',
        error
      );
    }
  });

  return snapshot;
}

// ======================================================
// GET CURRENT NETWORK STATE
// ======================================================

export function getNetworkState(): NetworkState {
  return { ...state };
}

// ======================================================
// CHECK ONLINE STATUS
// ======================================================

export function isBillingOnline(): boolean {
  return (
    state.status === 'online' &&
    state.internetConnected &&
    state.backendConnected &&
    state.databaseConnected
  );
}

// ======================================================
// CHECK BACKEND AND DATABASE
// ======================================================

async function performConnectionCheck(): Promise<NetworkState> {
  const checkedAt = new Date().toISOString();

  // Browser reports no network connection.

  if (!navigator.onLine) {
    return updateState({
      status: 'offline',

      internetConnected: false,

      backendConnected: false,

      databaseConnected: false,

      lastCheckedAt: checkedAt,
    });
  }

  const controller = new AbortController();

  const timeoutId = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT);

  try {
    const response = await fetch(
      HEALTH_ENDPOINT,
      {
        method: 'GET',

        credentials: 'same-origin',

        cache: 'no-store',

        headers: {
          Accept: 'application/json',
        },

        signal: controller.signal,
      }
    );

    let data: DatabaseHealthResponse | null = null;

    try {
      data = await response.json();
    } catch {
      data = null;
    }

    // Connection may have changed during the request.

    if (!navigator.onLine) {
      return updateState({
        status: 'offline',

        internetConnected: false,

        backendConnected: false,

        databaseConnected: false,

        lastCheckedAt: checkedAt,
      });
    }

    // Backend responded but database is unavailable.

    if (
      response.status === 503 &&
      data?.database === 'disconnected'
    ) {
      return updateState({
        status: 'database-unavailable',

        internetConnected: true,

        backendConnected: true,

        databaseConnected: false,

        lastCheckedAt: checkedAt,
      });
    }

    // Invalid or unsuccessful backend response.

    if (
      !response.ok ||
      data?.ok !== true ||
      data.database !== 'connected'
    ) {
      return updateState({
        status: 'backend-unavailable',

        internetConnected: true,

        backendConnected: false,

        databaseConnected: false,

        lastCheckedAt: checkedAt,
      });
    }

    // All connections are available.

    return updateState({
      status: 'online',

      internetConnected: true,

      backendConnected: true,

      databaseConnected: true,

      lastCheckedAt: checkedAt,

      lastOnlineAt: new Date().toISOString(),
    });
  } catch {
    const internetConnected = navigator.onLine;

    return updateState({
      status: internetConnected
        ? 'backend-unavailable'
        : 'offline',

      internetConnected,

      backendConnected: false,

      databaseConnected: false,

      lastCheckedAt: checkedAt,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

// ======================================================
// PREVENT OVERLAPPING HEALTH CHECKS
// ======================================================

export function checkNetworkConnection(): Promise<NetworkState> {
  if (activeCheck) {
    return activeCheck;
  }

  activeCheck = performConnectionCheck().finally(() => {
    activeCheck = null;
  });

  return activeCheck;
}

// ======================================================
// BROWSER ONLINE EVENT
// ======================================================

function handleOnline(): void {
  void checkNetworkConnection();
}

// ======================================================
// BROWSER OFFLINE EVENT
// ======================================================

function handleOffline(): void {
  updateState({
    status: 'offline',

    internetConnected: false,

    backendConnected: false,

    databaseConnected: false,

    lastCheckedAt: new Date().toISOString(),
  });
}

// ======================================================
// WINDOW FOCUS EVENT
// ======================================================

function handleFocus(): void {
  void checkNetworkConnection();
}

// ======================================================
// START NETWORK MONITOR
// ======================================================

export function startNetworkMonitor(): void {
  if (intervalId !== null) {
    return;
  }

  window.addEventListener(
    'online',
    handleOnline
  );

  window.addEventListener(
    'offline',
    handleOffline
  );

  window.addEventListener(
    'focus',
    handleFocus
  );

  void checkNetworkConnection();

  intervalId = setInterval(() => {
    void checkNetworkConnection();
  }, CHECK_INTERVAL);

  console.info(
    '[Network Monitor] Monitoring started.'
  );
}

// ======================================================
// STOP NETWORK MONITOR
// ======================================================

export function stopNetworkMonitor(): void {
  if (intervalId !== null) {
    clearInterval(intervalId);

    intervalId = null;
  }

  window.removeEventListener(
    'online',
    handleOnline
  );

  window.removeEventListener(
    'offline',
    handleOffline
  );

  window.removeEventListener(
    'focus',
    handleFocus
  );
}

// ======================================================
// SUBSCRIBE TO CONNECTION CHANGES
// ======================================================

export function subscribeNetwork(
  listener: NetworkListener
): () => void {
  listeners.add(listener);

  listener(getNetworkState());

  return () => {
    listeners.delete(listener);
  };
}

// ======================================================
// CONNECTION STATUS LABEL
// ======================================================

export function getConnectionLabel(
  status: ConnectionStatus = state.status
): string {
  switch (status) {
    case 'online':
      return 'Online';

    case 'offline':
      return 'Offline';

    case 'backend-unavailable':
      return 'Server Unavailable';

    case 'database-unavailable':
      return 'Database Unavailable';

    case 'checking':
    default:
      return 'Checking Connection';
  }
}
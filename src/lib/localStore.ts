/* =========================================================
   CUSTOM API ERROR
========================================================= */

export class ApiError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);

    this.name = 'ApiError';
    this.status = status;
  }
}

/* =========================================================
   ASYNCHRONOUS API ADAPTER
   Recommended for all new API requests.
========================================================= */

export async function apiAsync<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal
): Promise<T> {
  const cleanPath = path.replace(/^\/+/, '');
  const requestMethod = method.toUpperCase();

  let response: Response;

  try {
    response = await fetch(`/api/${cleanPath}`, {
      method: requestMethod,

      credentials: 'same-origin',

      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },

      cache: 'no-store',

      body:
        body === undefined ||
        requestMethod === 'GET' ||
        requestMethod === 'HEAD'
          ? undefined
          : JSON.stringify(body),

      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw error;
    }

    throw new ApiError(
      'Unable to connect to the backend.',
      0
    );
  }

  // An unauthenticated session is not an application error.
  if (
    response.status === 401 &&
    cleanPath === 'auth/me' &&
    requestMethod === 'GET'
  ) {
    return null as T;
  }

  const responseText = await response.text();

  let result: any = null;

  try {
    result = responseText
      ? JSON.parse(responseText)
      : null;
  } catch {
    throw new ApiError(
      'Invalid response from the backend.',
      response.status
    );
  }

  if (!response.ok) {
    throw new ApiError(
      result?.error ||
        result?.message ||
        `Request failed (${response.status}).`,
      response.status
    );
  }

  return result as T;
}

/* =========================================================
   ASYNCHRONOUS COLLECTION READER
========================================================= */

export async function readLocalAsync<T>(
  key: string,
  fallback: T,
  signal?: AbortSignal
): Promise<T> {
  const result = await apiAsync<T | null>(
    `collections/${encodeURIComponent(key)}`,
    'GET',
    undefined,
    signal
  );

  return (
    result ??
    (Array.isArray(fallback)
      ? ([] as T)
      : fallback)
  );
}

/* =========================================================
   ASYNCHRONOUS COLLECTION WRITER
========================================================= */

export async function writeLocalAsync<T>(
  key: string,
  value: T,
  expectedValue?: T
): Promise<void> {
  await apiAsync(
    `collections/${encodeURIComponent(key)}`,
    'PUT',
    { value, ...(expectedValue === undefined ? {} : { expectedValue }) }
  );
}

/* =========================================================
   LEGACY SYNCHRONOUS API ADAPTER

   Temporarily retained for compatibility with existing
   POS services. Migrate callers before removing it.
========================================================= */

export function api<T>(
  path: string,
  method = 'GET',
  body?: unknown
): T {
  const cleanPath = path.replace(/^\/+/, '');
  const requestMethod = method.toUpperCase();

  const xhr = new XMLHttpRequest();

  xhr.open(
    requestMethod,
    `/api/${cleanPath}`,
    false
  );

  xhr.setRequestHeader(
    'Content-Type',
    'application/json'
  );

  try {
    xhr.send(
      body === undefined
        ? null
        : JSON.stringify(body)
    );
  } catch {
    throw new ApiError(
      'Unable to connect to the backend.',
      0
    );
  }

  if (
    xhr.status === 401 &&
    cleanPath === 'auth/me' &&
    requestMethod === 'GET'
  ) {
    return null as T;
  }

  let result: any = null;

  try {
    result = JSON.parse(
      xhr.responseText || 'null'
    );
  } catch {
    throw new ApiError(
      'Invalid response from the backend.',
      xhr.status
    );
  }

  if (xhr.status < 200 || xhr.status >= 300) {
    throw new ApiError(
      result?.error ||
        result?.message ||
        `Request failed (${xhr.status}).`,
      xhr.status
    );
  }

  return result as T;
}

/* =========================================================
   LEGACY COLLECTION READER
========================================================= */

export function readLocal<T>(
  key: string,
  fallback: T
): T {
  const result = api<T | null>(
    `collections/${encodeURIComponent(key)}`
  );

  return (
    result ??
    (Array.isArray(fallback)
      ? ([] as T)
      : fallback)
  );
}

/* =========================================================
   LEGACY COLLECTION WRITER
========================================================= */

export function writeLocal<T>(
  key: string,
  value: T,
  expectedValue?: T
): void {
  api(
    `collections/${encodeURIComponent(key)}`,
    'PUT',
    { value, ...(expectedValue === undefined ? {} : { expectedValue }) }
  );
}

/* =========================================================
   UNIQUE RECORD IDENTIFIER
========================================================= */

export function generateLocalId(
  prefix: string
): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

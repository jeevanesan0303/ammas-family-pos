import { INITIAL_ORDERS } from '../data/mockData';
import { generateLocalId, readLocal, writeLocal } from '../lib/localStore';
import type { Order, Product } from '../types';

export const SALES_TIME_ZONE = 'Asia/Colombo';
const SESSIONS_KEY = 'sales_sessions';

export interface ClosingOrder {
  record_id: string;
  order_number: string;
  created_at: string;
  order_type: Order['type'];
  payment_method: Order['paymentMethod'];
  payment_status: Order['paymentStatus'];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
}

export interface ClosingSnapshot {
  version: number;
  timestamp_basis: string;
  timezone: string;
  captured_at: string;
  completed_orders: number;
  paid_orders: number;
  pending_orders: number;
  refunded_orders: number;
  paid_revenue: number;
  discount: number;
  orders: ClosingOrder[];
}

export interface SalesSession {
  id: string;
  business_date: string;
  opened_at: string;
  closed_at: string | null;
  opened_by: string;
  closed_by: string | null;
  closing_snapshot: ClosingSnapshot | null;
}

export const formatSalesTimestamp = (value: string): string =>
  new Date(value).toLocaleString('en-GB', {
    timeZone: SALES_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

export const sriLankaDate = (value: string): string => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: SALES_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

export const suggestedOpeningTime = (): string => {
  const now = new Date();
  let date = sriLankaDate(now.toISOString());
  if (now.getTime() < new Date(`${date}T16:00:00+05:30`).getTime()) {
    date = sriLankaDate(new Date(now.getTime() - 86400000).toISOString());
  }
  return `${date}T16:00`;
};

export const openingTimeToISO = (localValue: string): string => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localValue)) {
    throw new Error('Choose a valid opening date and time.');
  }
  const parsed = new Date(`${localValue}:00+05:30`);
  if (!Number.isFinite(parsed.getTime())) throw new Error('Invalid opening time.');
  return parsed.toISOString();
};

export async function getSalesSessions(): Promise<SalesSession[]> {
  const sessions = readLocal<SalesSession[]>(SESSIONS_KEY, []);
  return [...sessions].sort(
    (a, b) => new Date(b.opened_at).getTime() - new Date(a.opened_at).getTime()
  );
}

export async function openSalesDay(localOpening: string): Promise<SalesSession> {
  const sessions = readLocal<SalesSession[]>(SESSIONS_KEY, []);
  if (sessions.some((s) => !s.closed_at)) {
    throw new Error('A sales day is already open. Close it before opening a new one.');
  }
  const openedAt = openingTimeToISO(localOpening);
  if (new Date(openedAt).getTime() > Date.now()) {
    throw new Error('Opening time cannot be in the future.');
  }
  const session: SalesSession = {
    id: generateLocalId('sess'),
    business_date: sriLankaDate(openedAt),
    opened_at: openedAt,
    closed_at: null,
    opened_by: 'Staff',
    closed_by: null,
    closing_snapshot: null,
  };
  writeLocal(SESSIONS_KEY, [session, ...sessions]);
  return session;
}

export async function closeSalesDay(sessionId: string): Promise<SalesSession> {
  const sessions = readLocal<SalesSession[]>(SESSIONS_KEY, []);
  const idx = sessions.findIndex((s) => s.id === sessionId);
  if (idx === -1) throw new Error('Sales session not found.');
  const session = sessions[idx];
  if (session.closed_at) throw new Error('This sales session is already closed.');

  const closedAt = new Date().toISOString();
  const orders = readLocal<Order[]>('orders', INITIAL_ORDERS).filter(
    (o) =>
      o.status === 'Completed' &&
      o.createdAt >= session.opened_at &&
      o.createdAt < closedAt
  );

  const snapshot: ClosingSnapshot = {
    version: 1,
    timestamp_basis: 'created_at',
    timezone: SALES_TIME_ZONE,
    captured_at: closedAt,
    completed_orders: orders.length,
    paid_orders: orders.filter((o) => o.paymentStatus === 'Paid').length,
    pending_orders: orders.filter((o) => o.paymentStatus === 'Pending').length,
    refunded_orders: orders.filter((o) => o.paymentStatus === 'Refunded').length,
    paid_revenue: orders
      .filter((o) => o.paymentStatus === 'Paid')
      .reduce((sum, o) => sum + Number(o.total || 0), 0),
    discount: orders.reduce((sum, o) => sum + Number(o.discount || 0), 0),
    orders: orders.map((o) => ({
      record_id: o.id,
      order_number: o.id,
      created_at: o.createdAt,
      order_type: o.type,
      payment_method: o.paymentMethod,
      payment_status: o.paymentStatus,
      subtotal: Number(o.subtotal),
      discount: Number(o.discount),
      tax: Number(o.tax),
      total: Number(o.total),
    })),
  };

  const updated: SalesSession = {
    ...session,
    closed_at: closedAt,
    closed_by: 'Staff',
    closing_snapshot: snapshot,
  };
  const next = [...sessions];
  next[idx] = updated;
  writeLocal(SESSIONS_KEY, next);
  return updated;
}

export async function getSalesOrders(
  _products: Product[],
  openedAt?: string,
  closedAt?: string
): Promise<Order[]> {
  const orders = readLocal<Order[]>('orders', INITIAL_ORDERS);
  return orders
    .filter((o) => {
      if (o.status !== 'Completed') return false;
      if (openedAt && o.createdAt < openedAt) return false;
      if (closedAt && o.createdAt >= closedAt) return false;
      return true;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getClosingOrders(session: SalesSession): Order[] {
  if (!session.closed_at || !session.closing_snapshot || !Array.isArray(session.closing_snapshot.orders)) {
    throw new Error('The closing snapshot is missing. No live totals have been substituted.');
  }
  return session.closing_snapshot.orders.map((row) => ({
    id: row.order_number,
    customerName: 'Not stored in closing snapshot',
    cashierName: '',
    items: [],
    subtotal: Number(row.subtotal),
    discount: Number(row.discount),
    tax: Number(row.tax),
    total: Number(row.total),
    type: row.order_type,
    status: 'Completed',
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    createdAt: row.created_at,
    date: new Date(row.created_at).toLocaleDateString('en-GB', {
      timeZone: SALES_TIME_ZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    time: new Date(row.created_at).toLocaleTimeString('en-GB', {
      timeZone: SALES_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
  }));
}

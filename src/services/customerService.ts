import { INITIAL_CUSTOMERS } from '../data/mockData';
import { generateLocalId, readLocalAsync, readLocal, writeLocal } from '../lib/localStore';
import { Customer } from '../types';

const KEY = 'customers';

export interface CustomerCreateInput {
  name: string;
  mobile: string;
  email?: string;
  dob?: string;
  gender?: string;
  address?: string;
  photo?: string;
  status: 'Active' | 'Inactive';
  notes?: string;
}

export interface CustomerUpdateInput {
  name?: string;
  mobile?: string;
  email?: string;
  dob?: string;
  gender?: string;
  address?: string;
  photo?: string;
  walletBalance?: number;
  totalOrders?: number;
  totalSpent?: number;
  status?: 'Active' | 'Inactive';
  notes?: string;
}

const loadAll = (): Customer[] => readLocal<Customer[]>(KEY, INITIAL_CUSTOMERS);

export const customerService = {
  async getAll(): Promise<Customer[]> {
    return readLocalAsync<Customer[]>(KEY, INITIAL_CUSTOMERS);
  },

  async getById(id: string): Promise<Customer> {
    const found = loadAll().find((c) => c.id === id);
    if (!found) throw new Error('Customer not found.');
    return found;
  },

  async create(input: CustomerCreateInput): Promise<Customer> {
    const items = loadAll();
    const now = new Date().toISOString();
    const created: Customer = {
      id: generateLocalId('cust'),
      name: input.name.trim(),
      mobile: input.mobile.trim(),
      email: input.email?.trim() || undefined,
      dob: input.dob || undefined,
      gender: input.gender || undefined,
      address: input.address?.trim() || undefined,
      photo: input.photo || undefined,
      walletBalance: 0,
      totalOrders: 0,
      totalSpent: 0,
      status: input.status,
      notes: input.notes?.trim() || undefined,
      createdAt: now.slice(0, 10),
      updatedAt: now,
    };
    writeLocal(KEY, [created, ...items], items);
    return created;
  },

  async update(id: string, input: CustomerUpdateInput): Promise<Customer> {
    const items = loadAll();
    const idx = items.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Customer not found.');

    const updated: Customer = {
      ...items[idx],
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.mobile !== undefined ? { mobile: input.mobile.trim() } : {}),
      ...(input.email !== undefined ? { email: input.email.trim() || undefined } : {}),
      ...(input.dob !== undefined ? { dob: input.dob || undefined } : {}),
      ...(input.gender !== undefined ? { gender: input.gender || undefined } : {}),
      ...(input.address !== undefined ? { address: input.address.trim() || undefined } : {}),
      ...(input.photo !== undefined ? { photo: input.photo || undefined } : {}),
      ...(input.walletBalance !== undefined ? { walletBalance: Number(input.walletBalance) } : {}),
      ...(input.totalOrders !== undefined ? { totalOrders: Number(input.totalOrders) } : {}),
      ...(input.totalSpent !== undefined ? { totalSpent: Number(input.totalSpent) } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.notes !== undefined ? { notes: input.notes.trim() || undefined } : {}),
      updatedAt: new Date().toISOString(),
    };
    const next = [...items];
    next[idx] = updated;
    writeLocal(KEY, next, items);
    return updated;
  },

  async remove(id: string): Promise<void> {
    const items = loadAll();
    writeLocal(KEY, items.filter((c) => c.id !== id), items);
  },
};

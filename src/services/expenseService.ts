import { INITIAL_EXPENSES } from '../data/mockData';
import { generateLocalId, readLocalAsync, readLocal, writeLocal } from '../lib/localStore';
import { CreateExpenseInput, Expense, UpdateExpenseInput } from '../types';

const KEY = 'expenses';

const loadAll = (): Expense[] => readLocal<Expense[]>(KEY, INITIAL_EXPENSES);

export const expenseService = {
  async getAll(): Promise<Expense[]> {
    return readLocalAsync<Expense[]>(KEY, INITIAL_EXPENSES);
  },

  async create(input: CreateExpenseInput): Promise<Expense> {
    const items = loadAll();
    const created: Expense = {
      id: generateLocalId('exp'),
      category: input.category,
      amount: Number(input.amount),
      date: input.date,
      notes: input.notes?.trim() || undefined,
      createdAt: new Date().toISOString(),
      addedBy: input.addedBy || 'Admin',
    };
    writeLocal(KEY, [created, ...items]);
    return created;
  },

  async update(id: string, input: UpdateExpenseInput): Promise<Expense> {
    const items = loadAll();
    const idx = items.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error('Expense not found.');

    const updated: Expense = {
      ...items[idx],
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.amount !== undefined ? { amount: Number(input.amount) } : {}),
      ...(input.date !== undefined ? { date: input.date } : {}),
      ...(input.notes !== undefined ? { notes: input.notes?.trim() || undefined } : {}),
    };
    const next = [...items];
    next[idx] = updated;
    writeLocal(KEY, next);
    return updated;
  },

  async remove(id: string): Promise<void> {
    const items = loadAll();
    writeLocal(KEY, items.filter((e) => e.id !== id));
  },
};

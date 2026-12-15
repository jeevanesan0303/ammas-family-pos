import { INITIAL_SALARIES } from '../data/mockData';
import { generateLocalId, readLocalAsync, readLocal, writeLocal } from '../lib/localStore';
import { CreateSalaryInput, SalaryRecord, UpdateSalaryInput } from '../types';

const KEY = 'salaries';

const loadAll = (): SalaryRecord[] => readLocal<SalaryRecord[]>(KEY, INITIAL_SALARIES);

export const salaryService = {
  async getAll(): Promise<SalaryRecord[]> {
    return [...await readLocalAsync<SalaryRecord[]>(KEY, INITIAL_SALARIES)].sort((a, b) => b.date.localeCompare(a.date));
  },

  async create(input: CreateSalaryInput): Promise<SalaryRecord> {
    const items = loadAll();
    const created: SalaryRecord = {
      id: generateLocalId('sal'),
      employeeId: input.employeeId,
      employeeName: input.employeeName.trim(),
      amount: Number(input.amount),
      date: input.date,
      notes: input.notes?.trim() || undefined,
      createdBy: 'Admin',
      createdAt: new Date().toISOString(),
    };
    writeLocal(KEY, [created, ...items]);
    return created;
  },

  async update(id: string, input: UpdateSalaryInput): Promise<SalaryRecord> {
    if (!id) throw new Error('Salary payment ID is required.');
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new Error('Salary amount must be greater than zero.');
    }
    if (!input.date) throw new Error('Payment date is required.');

    const items = loadAll();
    const idx = items.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error('Salary record not found.');

    const updated: SalaryRecord = {
      ...items[idx],
      amount: Number(input.amount),
      date: input.date,
      notes: input.notes?.trim() || undefined,
    };
    const next = [...items];
    next[idx] = updated;
    writeLocal(KEY, next);
    return updated;
  },

  async remove(id: string): Promise<void> {
    const items = loadAll();
    writeLocal(KEY, items.filter((s) => s.id !== id));
  },
};

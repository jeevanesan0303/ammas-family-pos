import { INITIAL_CATEGORIES } from '../data/mockData';
import { generateLocalId, readLocalAsync, readLocal, writeLocal } from '../lib/localStore';
import { Category } from '../types';

const KEY = 'categories';

export interface CategoryCreateInput {
  name: string;
  description: string;
  image: string;
}

export interface CategoryUpdateInput {
  name?: string;
  description?: string;
  image?: string;
}

const loadAll = (): Category[] => readLocal<Category[]>(KEY, INITIAL_CATEGORIES);

export const categoryService = {
  async getAll(): Promise<Category[]> {
    return [...await readLocalAsync<Category[]>(KEY, INITIAL_CATEGORIES)].sort((a, b) => a.name.localeCompare(b.name));
  },

  async getById(id: string): Promise<Category> {
    if (!id) throw new Error('Category ID is required.');
    const found = loadAll().find((c) => c.id === id);
    if (!found) throw new Error('Category not found.');
    return found;
  },

  async create(input: CategoryCreateInput): Promise<Category> {
    const items = loadAll();
    const trimmedName = input.name.trim();
    if (items.some((c) => c.name.toLowerCase() === trimmedName.toLowerCase())) {
      throw new Error('A category with this name already exists.');
    }
    const now = new Date().toISOString();
    const created: Category = {
      id: generateLocalId('cat'),
      name: trimmedName,
      description: input.description.trim(),
      image: input.image || '',
      productsCount: 0,
      status: 'Active',
      createdAt: now.slice(0, 10),
      updatedAt: now,
    };
    writeLocal(KEY, [...items, created]);
    return created;
  },

  async update(id: string, input: CategoryUpdateInput): Promise<Category> {
    const items = loadAll();
    const idx = items.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Category not found.');

    const updated: Category = {
      ...items[idx],
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description.trim() } : {}),
      ...(input.image !== undefined ? { image: input.image } : {}),
      updatedAt: new Date().toISOString(),
    };
    const next = [...items];
    next[idx] = updated;
    writeLocal(KEY, next);
    return updated;
  },

  async remove(id: string): Promise<void> {
    const items = loadAll();
    writeLocal(KEY, items.filter((c) => c.id !== id));
  },
};

import { INITIAL_COMBOS } from '../data/mockData';
import { generateLocalId, readLocalAsync, readLocal, writeLocal } from '../lib/localStore';
import { ComboOffer } from '../types';

const KEY = 'combos';

export type CreateComboInput = Omit<ComboOffer, 'id'>;
export type UpdateComboInput = Partial<Omit<ComboOffer, 'id'>>;

const loadAll = (): ComboOffer[] => readLocal<ComboOffer[]>(KEY, INITIAL_COMBOS);

export const getCombos = async (): Promise<ComboOffer[]> => readLocalAsync<ComboOffer[]>(KEY, INITIAL_COMBOS);

export const createCombo = async (input: CreateComboInput): Promise<ComboOffer> => {
  const items = loadAll();
  const created: ComboOffer = {
    ...input,
    id: generateLocalId('combo'),
    name: input.name.trim(),
  };
  writeLocal(KEY, [created, ...items]);
  return created;
};

export const updateComboById = async (
  id: string,
  input: UpdateComboInput
): Promise<ComboOffer> => {
  const items = loadAll();
  const idx = items.findIndex((c) => c.id === id);
  if (idx === -1) throw new Error('Combo deal not found.');

  const updated: ComboOffer = {
    ...items[idx],
    ...input,
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
  };
  const next = [...items];
  next[idx] = updated;
  writeLocal(KEY, next);
  return updated;
};

export const deleteComboById = async (id: string): Promise<void> => {
  const items = loadAll();
  writeLocal(KEY, items.filter((c) => c.id !== id));
};

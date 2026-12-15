import { INITIAL_OFFERS } from '../data/mockData';
import { generateLocalId, readLocalAsync, readLocal, writeLocal } from '../lib/localStore';
import { Offer } from '../types';

const KEY = 'offers';

export type CreateOfferInput = Omit<Offer, 'id'>;
export type UpdateOfferInput = Partial<Omit<Offer, 'id'>>;

const loadAll = (): Offer[] => readLocal<Offer[]>(KEY, INITIAL_OFFERS);

export const getOffers = async (): Promise<Offer[]> => readLocalAsync<Offer[]>(KEY, INITIAL_OFFERS);

export const createOffer = async (input: CreateOfferInput): Promise<Offer> => {
  const items = loadAll();
  const created: Offer = {
    ...input,
    id: generateLocalId('offer'),
    name: input.name.trim(),
  };
  writeLocal(KEY, [created, ...items]);
  return created;
};

export const updateOfferById = async (
  id: string,
  input: UpdateOfferInput
): Promise<Offer> => {
  const items = loadAll();
  const idx = items.findIndex((o) => o.id === id);
  if (idx === -1) throw new Error('Offer not found.');

  const updated: Offer = {
    ...items[idx],
    ...input,
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
  };
  const next = [...items];
  next[idx] = updated;
  writeLocal(KEY, next);
  return updated;
};

export const deleteOfferById = async (id: string): Promise<void> => {
  const items = loadAll();
  writeLocal(KEY, items.filter((o) => o.id !== id));
};

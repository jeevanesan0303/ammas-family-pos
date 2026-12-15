import { DEFAULT_SETTINGS } from '../data/mockData';
import { readLocalAsync, readLocal, writeLocal } from '../lib/localStore';
import { StoreSettings } from '../types';

const KEY = 'store_settings';

export const settingsService = {
  async get(): Promise<StoreSettings> {
    return readLocalAsync<StoreSettings>(KEY, DEFAULT_SETTINGS);
  },

  async update(input: StoreSettings): Promise<StoreSettings> {
    const updated: StoreSettings = {
      ...input,
      storeName: input.storeName.trim(),
      address: input.address.trim(),
      phone: input.phone.trim(),
      email: input.email.trim().toLowerCase(),
      logo: input.logo?.trim() || '',
      banner: input.banner?.trim() || '',
      receiptFooter: input.receiptFooter || 'Thank You! Visit Again',
      printerName: input.printerName?.trim() || '',
      receiptHeaderTitle: input.receiptHeaderTitle?.trim() || '',
      receiptHeaderTagline: input.receiptHeaderTagline?.trim() || '',
    };
    writeLocal(KEY, updated);
    return updated;
  },
};

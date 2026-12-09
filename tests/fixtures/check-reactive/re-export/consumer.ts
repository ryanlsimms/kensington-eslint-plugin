import { effect, signal } from 'kensington';
import { rowHelper } from './index.js';

const items = signal<{ id: string }[]>([], 'items');
export const rows = effect(rowHelper);

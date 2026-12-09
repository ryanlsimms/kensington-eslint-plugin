import { effect, signal } from 'kensington';
import { rowHelper } from './helper.mjs';

const items = signal([], 'items');
export const rows = effect(() => rowHelper(items.get()[0]));

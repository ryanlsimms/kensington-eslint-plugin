import { effect, signal } from 'kensington';
import { cell } from './cell.js';

const addresses = signal<string[]>([], 'addrs');

export const body = effect(() => addresses.get().map(a => cell(a)));

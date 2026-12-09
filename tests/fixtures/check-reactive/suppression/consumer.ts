import { effect, signal } from 'kensington';
import { getOrCreateRowState } from './state.js';

const ids = signal<string[]>([], 'ids');

// Calls getOrCreateRowState from inside a standalone effect. Without the
// suppression comments in state.ts, every lazy signal() there would be flagged.
export const rows = effect(() => ids.get().map(id => getOrCreateRowState(id)));

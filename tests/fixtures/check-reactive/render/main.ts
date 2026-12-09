import { signal } from 'kensington';
import { renderPage } from './page.js';

const state = signal({ title: 'SKU' });
export const view = state.transform(renderPage);

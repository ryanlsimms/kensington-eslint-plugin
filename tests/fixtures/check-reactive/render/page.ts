import { computed, signal, t } from 'kensington';

export function renderPage(page: { title: string }) {
  const open = signal(false);
  const title = computed(() => open.get() ? page.title : 'Closed');
  return t.h2(title);
}

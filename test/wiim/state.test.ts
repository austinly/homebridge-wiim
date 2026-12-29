import { expect, it, vi } from 'vitest';

import { StateStore } from '../../src/wiim/state.js';

it('reports only the fields that changed', () => {
  const store = new StateStore();
  store.update({ online: true, volume: 40 });
  const listener = vi.fn();
  store.onChange(listener);

  store.update({ online: true, volume: 41 });

  expect(listener).toHaveBeenCalledExactlyOnceWith({ volume: 41 }, store.current);
});

it('stays quiet when nothing changed or after unsubscribing', () => {
  const store = new StateStore();
  const listener = vi.fn();
  const unsubscribe = store.onChange(listener);

  store.update({ online: false });
  unsubscribe();
  store.update({ online: true });

  expect(listener).not.toHaveBeenCalled();
});

import { useEffect, useMemo, useState } from 'react';
import { CatalogController, emptyCatalog, queueFor, searchKey } from './catalog';

export function useCatalog() {
  const [controller] = useState(() => new CatalogController());
  const [, render] = useState(0);
  useEffect(() => {
    let active = true;
    const unsubscribe = controller.subscribe(() => { if (active) render(n => n + 1); });
    void controller.initialize();
    return () => { active = false; unsubscribe(); controller.dispose(); };
  }, [controller]);
  const state = controller.state;
  const fallback = useMemo(emptyCatalog, []);
  const current = state || fallback;
  const queue = useMemo(() => state ? queueFor(state) : [], [state]);
  const sequence = current.sequences[searchKey(current.settings)];
  useEffect(() => {
    if (!controller.ready || controller.saving || controller.fetching || controller.storageError) return;
    if (controller.needsHydration && !controller.hydrationError) {
      void controller.hydrateReferences();
      return;
    }
    if (controller.error) return;
    if (current.source === 'seed_and_live' && !sequence?.complete
      && (current.downloadAll || !sequence || queue.length < 12)) {
      void controller.fetchNext();
    }
  }, [controller, state, controller.ready, controller.saving, controller.fetching, controller.error, controller.storageError, current, sequence, queue.length]);
  return { controller, state: current, queue, sequence };
}

import React from 'react';
import { CatalogController, CatalogState, ResultDirection, ResultOrder, SCRYFALL_SORTS, Sequence } from '../utils/catalog';
import { DiscoveryMode } from '../types/commander';

export function CatalogStatus({ controller }: { controller: CatalogController }) {
  return (
    <div className="space-y-2 text-xs text-secondary">
      <div role="status" aria-live="polite">
        {!controller.ready ? 'Restoring saved browser data…' : controller.saving ? 'Saving…'
          : controller.storageError ? 'Not saved — previous committed data retained' : 'Saved on this browser'}
        {controller.fetching && ' · Downloading / resolving saved details…'}
      </div>
      {(controller.error || controller.storageError || controller.hydrationError) && (
        <div role="alert" className="p-3 rounded border border-rose-500 text-rose-700 dark:text-rose-300">
          {[controller.storageError, controller.error, controller.hydrationError].filter(Boolean).map(message => <p key={message}>{message}</p>)}
          <button type="button" className="underline mt-2" onClick={() => { void controller.retry(); }}>Retry</button>
        </div>
      )}
    </div>
  );
}

export function CatalogControls({ controller, state, sequence, eligibleCount }: {
  controller: CatalogController; state: CatalogState; sequence?: Sequence; eligibleCount: number;
}) {
  const live = state.source === 'seed_and_live';
  return (
    <section aria-label="Persistent catalog settings" className="space-y-4 text-xs">
      <CatalogStatus controller={controller} />
      {controller.ready && <>
        <p>
          {live ? `Catalog: ${sequence?.ids.length || 0} / ${sequence?.total ?? '?'} downloaded in this ordering`
            : `Custom dataset: ${state.customIds.length} cards`}
          {' · '}{Object.keys(state.swipes).length} reviewed · {eligibleCount} eligible unreviewed
          {live && !sequence?.complete && ' · Partial search/filter results'}
          {sequence?.complete && ' · Snapshot download complete'}
        </p>
        {live && !sequence && <p>Temporary starter dataset only — downloading the Scryfall catalog automatically.</p>}
        <div className="flex flex-wrap gap-3 items-center">
          <label>Discovery Mode{' '}
            <select aria-label="Discovery Mode" disabled={controller.saving}
              className="p-2 rounded bg-subtle"
              value={state.filter.discoveryMode}
              onChange={event => {
                const mode = event.target.value as DiscoveryMode;
                void controller.mutate(draft => {
                  draft.filter.discoveryMode = mode;
                  draft.activeId = null;
                  if (mode === 'shuffle') draft.shuffleSeed = Math.floor(Math.random() * 100000);
                });
              }}>
              <option value="scryfall">Scryfall Order</option>
              <option value="popular">Popular Picks</option>
              <option value="hidden_gems">Hidden Gems</option>
              <option value="shuffle">Shuffle Queue</option>
            </select>
          </label>
          {state.filter.discoveryMode === 'shuffle' && (
            <button type="button" className="p-2 rounded border" disabled={controller.saving}
              onClick={() => { void controller.mutate(draft => {
                draft.shuffleSeed = Math.floor(Math.random() * 100000);
                draft.activeId = null;
              }); }}>Reshuffle queue</button>
          )}
          <label>Scryfall result sort{' '}
            <select aria-label="Scryfall result sort" disabled={!live || controller.saving}
              className="p-2 rounded bg-subtle"
              value={state.settings.order}
              onChange={event => { void controller.changeSearch({ ...state.settings, order: event.target.value as ResultOrder }); }}>
              {SCRYFALL_SORTS.map(([label, order]) => <option key={order} value={order}>{label}</option>)}
            </select>
          </label>
          <label>Direction{' '}
            <select aria-label="Scryfall sort direction" disabled={!live || controller.saving}
              className="p-2 rounded bg-subtle"
              value={state.settings.direction}
              onChange={event => { void controller.changeSearch({ ...state.settings, direction: event.target.value as ResultDirection }); }}>
              <option value="auto">Auto</option><option value="asc">Ascending</option><option value="desc">Descending</option>
            </select>
          </label>
          <button className="p-2 rounded border" disabled={!live || controller.saving || sequence?.complete}
            onClick={() => { void controller.toggleDownloadAll(); }}>
            {state.downloadAll && !sequence?.complete ? 'Pause download-all' : 'Download all commanders'}
          </button>
          <button className="p-2 rounded border" disabled={!live || controller.saving}
            onClick={() => { void controller.refresh(); }}>Check for new commanders</button>
          <button className="p-2 rounded border" onClick={() => { void controller.requestPersistence(); }}>Request persistent storage</button>
        </div>
        <p>Discovery: {SCRYFALL_SORTS.find(([, order]) => order === state.settings.order)?.[0]} / {state.settings.direction}
          {state.filter.discoveryMode !== 'scryfall' ? ` · Local override: ${state.filter.discoveryMode} (cached cards only)` : ' · API order preserved'}.
          {sequence?.refreshedAt && ` Snapshot updated ${new Date(sequence.refreshedAt).toLocaleString()}.`}
        </p>
        <p>Server restarts do not affect browser data. Clearing site storage, private browsing, a different origin or device can.
          Export backups regularly. Card images are not downloaded; offline images are not guaranteed.
          Rankings can move between pages: complete a fresh “Check for new commanders” traversal to reconcile additions without resetting decisions.</p>
      </>}
      {!!state.unresolved.length && <p role="status" className="text-accent">
        {state.unresolved.length} legacy identities awaiting Scryfall resolution; retained, never discarded.
        {' '}{state.unresolved.slice(0, 5).join(', ')}{state.unresolved.length > 5 ? '…' : ''}
      </p>}
    </section>
  );
}

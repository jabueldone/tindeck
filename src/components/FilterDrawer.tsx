import React from 'react';
import {
  Search,
  RotateCcw,
  SlidersHorizontal,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  ColorMatchMode,
  FilterState,
  MtgColor,
  PricePreset,
} from '../types/commander';
import { ManaSymbolBadge } from './ManaSymbols';

interface FilterDrawerProps {
  filter: FilterState;
  onChangeFilter: (updater: (prev: FilterState) => FilterState) => void;
  onResetFilters: () => void;
  onResetIgnored: () => void;
  ignoredCount: number;
  matchingCount: number;
  onFetchMoreScryfall: () => void;
  isFetchingScryfall: boolean;
  onCloseMobile?: () => void;
}

const COLOR_OPTIONS: { code: MtgColor; name: string }[] = [
  { code: 'W', name: 'White' },
  { code: 'U', name: 'Blue' },
  { code: 'B', name: 'Black' },
  { code: 'R', name: 'Red' },
  { code: 'G', name: 'Green' },
  { code: 'C', name: 'Colorless' },
];

const PRICE_PRESETS: { id: PricePreset; label: string; sub: string }[] = [
  { id: 'any', label: 'Any Price', sub: 'No limit' },
  { id: 'budget', label: 'Budget', sub: '< PHP 100' },
  { id: 'mid', label: 'Mid', sub: '< PHP 500' },
  { id: 'high', label: 'High', sub: '< PHP 1,000' },
];

const QUICK_SEARCH_CHIPS = ['Dragon', 'Treasure', 'Graveyard', 'Goblin', 'Angel', 'Elf'];

export const FilterDrawer: React.FC<FilterDrawerProps> = ({
  filter,
  onChangeFilter,
  onResetFilters,
  onResetIgnored,
  ignoredCount,
  matchingCount,
  onFetchMoreScryfall,
  isFetchingScryfall,
  onCloseMobile,
}) => {
  const toggleColor = (c: MtgColor) => {
    onChangeFilter((prev) => {
      const exists = prev.colors.includes(c);
      const nextColors = exists
        ? prev.colors.filter((item) => item !== c)
        : [...prev.colors, c];
      return { ...prev, colors: nextColors };
    });
  };

  return (
    <aside
      aria-label="Discovery Queue Filters"
      className="bg-surface border border-outline rounded-2xl p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-accent" />
          <h3 className="text-sm font-semibold text-foreground">
            Discovery Queue Filters
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono-tabular text-secondary">
            {matchingCount} available
          </span>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close Filter Drawer"
              className="lg:hidden p-1.5 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-secondary hover:bg-subtle"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Text Search */}
      <div className="space-y-2">
        <label
          htmlFor="commander-search-input"
          className="block text-xs font-medium text-secondary"
        >
          Search Name, Rules Text, or Subtype
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="commander-search-input"
            type="text"
            value={filter.search}
            onChange={(e) =>
              onChangeFilter((prev) => ({ ...prev, search: e.target.value }))
            }
            placeholder="e.g. Dragon, treasure, graveyard..."
            className="w-full pl-9 pr-8 py-2.5 min-h-[42px] text-sm rounded-xl bg-subtle border border-outline text-foreground placeholder:text-muted focus:outline-none focus:border-accent"
          />
          {filter.search && (
            <button
              type="button"
              onClick={() => onChangeFilter((prev) => ({ ...prev, search: '' }))}
              aria-label="Clear search query"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-secondary"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {/* Quick Theme Search Buttons */}
        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
          {QUICK_SEARCH_CHIPS.map((term) => {
            const active = filter.search.toLowerCase() === term.toLowerCase();
            return (
              <button
                key={term}
                type="button"
                onClick={() =>
                  onChangeFilter((prev) => ({
                    ...prev,
                    search: active ? '' : term,
                  }))
                }
                className={`px-2.5 py-1 text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-accent/15 border-accent/50 text-accent font-medium'
                    : 'bg-page border-outline text-secondary hover:text-foreground'
                }`}
              >
                {term}
              </button>
            );
          })}
        </div>
      </div>

      {/* Color Identity Filter */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-secondary">
            Color Identity
          </span>
          <div
            role="group"
            aria-label="Color Identity Match Mode"
            className="inline-flex p-0.5 rounded-lg bg-subtle border border-outline"
          >
            {(['includes', 'exact'] as ColorMatchMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() =>
                  onChangeFilter((prev) => ({ ...prev, colorMatchMode: mode }))
                }
                className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter.colorMatchMode === mode
                    ? 'bg-surface text-foreground shadow-xs'
                    : 'text-secondary hover:text-foreground'
                }`}
              >
                {mode === 'includes' ? 'Includes' : 'Exact Match'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-6 gap-1.5">
          {COLOR_OPTIONS.map(({ code, name }) => {
            const isSelected = filter.colors.includes(code);
            return (
              <button
                key={code}
                type="button"
                onClick={() => toggleColor(code)}
                aria-pressed={isSelected}
                aria-label={`Filter color ${name}`}
                className={`flex flex-col items-center justify-center py-2 px-1 min-h-[44px] rounded-xl border transition-all ${
                  isSelected
                    ? 'bg-accent/15 border-accent text-foreground ring-1 ring-accent/40'
                    : 'bg-page border-outline opacity-75 hover:opacity-100'
                }`}
              >
                <ManaSymbolBadge symbol={code} size="md" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Price Cap Presets (PHP) */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-secondary">
          Market Price Cap (PHP)
        </span>
        <div className="grid grid-cols-2 gap-2">
          {PRICE_PRESETS.map((preset) => {
            const active = filter.pricePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onChangeFilter((prev) => ({
                    ...prev,
                    pricePreset: preset.id,
                    maxPhpPrice: null,
                  }))
                }
                className={`flex flex-col items-start px-3 py-2 min-h-[44px] rounded-xl border text-left transition-colors ${
                  active
                    ? 'bg-accent/15 border-accent/60 text-foreground'
                    : 'bg-page border-outline text-secondary hover:border-outline'
                }`}
              >
                <span className="text-xs font-semibold whitespace-nowrap">
                  {preset.label}
                </span>
                <span className="text-[11px] font-mono-tabular text-secondary">
                  {preset.sub}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mana Value (CMC) Range */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <label
            htmlFor="max-cmc-slider"
            className="font-medium text-secondary"
          >
            Max Mana Value (CMC)
          </label>
          <span className="font-mono-tabular text-secondary">
            {filter.minCmc} – {filter.maxCmc >= 12 ? '12+' : filter.maxCmc}
          </span>
        </div>
        <input
          id="max-cmc-slider"
          type="range"
          min={1}
          max={12}
          value={Math.min(12, filter.maxCmc)}
          onChange={(e) => {
            const val = Number(e.target.value);
            onChangeFilter((prev) => ({
              ...prev,
              maxCmc: val === 12 ? 16 : val,
            }));
          }}
          className="w-full accent-accent cursor-pointer"
        />
      </div>

      {/* Queue Maintenance Actions */}
      <div className="pt-3 border-t border-outline space-y-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onResetFilters}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border border-outline text-xs font-medium text-secondary hover:bg-subtle transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filters</span>
          </button>

          {ignoredCount > 0 && (
            <button
              type="button"
              onClick={onResetIgnored}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border border-accent/40 bg-accent/10 text-xs font-medium text-accent hover:bg-accent-hover/20 transition-colors whitespace-nowrap"
            >
              <span>Restore {ignoredCount} Passed</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onFetchMoreScryfall}
          disabled={isFetchingScryfall}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[40px] rounded-xl bg-subtle hover:bg-subtle text-xs font-medium text-secondary transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isFetchingScryfall ? 'animate-spin' : ''}`}
          />
          <span>
            {isFetchingScryfall
              ? 'Syncing Scryfall API...'
              : 'Load More from Scryfall API'}
          </span>
        </button>
      </div>
    </aside>
  );
};

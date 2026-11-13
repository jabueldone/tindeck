import React, { useState, useMemo } from 'react';
import {
  History,
  Heart,
  Star,
  XCircle,
  Search,
} from 'lucide-react';
import { CommanderCard, SwipeRecord, SwipeStatus } from '../types/commander';
import { ColorIdentityPips } from './ManaSymbols';
import { formatPhpPrice } from '../utils/commanderLogic';

interface HistoryViewProps {
  cardsById: Map<string, CommanderCard>;
  history: SwipeRecord[];
  swipes: Record<string, SwipeRecord>;
  onChangeStatus: (cardId: string, newStatus: SwipeStatus) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  cardsById,
  history,
  swipes,
  onChangeStatus,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SwipeStatus>('all');

  const filteredHistory = useMemo(() => {
    // Deduplicate by cardId keeping most recent swipe entry
    const seen = new Set<string>();
    const recentList: SwipeRecord[] = [];
    for (let i = history.length - 1; i >= 0; i--) {
      const item = history[i];
      if (!seen.has(item.cardId)) {
        seen.add(item.cardId);
        // Use current status from swipes map
        const current = swipes[item.cardId] || item;
        recentList.push(current);
      }
    }

    return recentList.filter((rec) => {
      if (statusFilter !== 'all' && rec.status !== statusFilter) return false;
      const card = cardsById.get(rec.cardId);
      if (!card) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          card.name.toLowerCase().includes(q) ||
          card.type_line.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [history, swipes, cardsById, searchQuery, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-outline">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
            Swipe History
          </h1>
          <p className="text-sm text-secondary mt-1">
            Chronological log of every decision. Rescue accidentally passed commanders with one click.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search swiped cards..."
              aria-label="Search swipe history"
              className="w-full pl-9 pr-3 py-2 min-h-[40px] text-xs rounded-xl bg-subtle border border-outline text-foreground"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-subtle border border-outline">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'superliked', label: 'Super Liked' },
                { id: 'liked', label: 'Liked' },
                { id: 'passed', label: 'Passed' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-surface text-foreground shadow-xs'
                    : 'text-secondary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filteredHistory.length === 0 ? (
        <div className="rounded-2xl border border-outline bg-surface p-12 text-center max-w-xl mx-auto">
          <History className="w-10 h-10 text-muted mx-auto mb-3" />
          <h2 className="font-display text-lg font-bold text-foreground">
            No Swipe Decisions Recorded Yet
          </h2>
          <p className="text-sm text-secondary mt-1">
            Every card you Like, Super Like, or Pass in Discover will appear here with timestamps.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-outline bg-surface divide-y divide-outline overflow-hidden">
          {filteredHistory.map((rec) => {
            const card = cardsById.get(rec.cardId);
            if (!card) return null;
            const timeString = new Date(rec.timestamp).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div
                key={`${rec.cardId}-${rec.timestamp}`}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-page/60 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={card.image_uri}
                    alt={card.name}
                    referrerPolicy="no-referrer"
                    className="w-12 h-16 object-contain bg-scrim rounded-lg border border-outline shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-display text-sm sm:text-base font-bold text-foreground truncate">
                        {card.name}
                      </h3>
                      <ColorIdentityPips colors={card.color_identity} size="sm" />
                    </div>
                    <div className="flex items-center gap-2 text-xs text-secondary mt-1">
                      <span>{card.type_line}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        {formatPhpPrice(card.php_price)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{timeString}</span>
                    </div>
                  </div>
                </div>

                {/* Status Indicator & One-Click Rescue / Change Actions */}
                <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                  <button
                    type="button"
                    onClick={() => onChangeStatus(card.id, 'superliked')}
                    aria-label={`Set ${card.name} to Super Liked`}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                      rec.status === 'superliked'
                        ? 'bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300 font-semibold'
                        : 'border-outline text-secondary hover:text-amber-400'
                    }`}
                  >
                    <Star className="w-3.5 h-3.5" />
                    <span>Super Like</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onChangeStatus(card.id, 'liked')}
                    aria-label={`Rescue or set ${card.name} to Favorites`}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                      rec.status === 'liked'
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-semibold'
                        : 'border-outline text-secondary hover:text-emerald-400'
                    }`}
                  >
                    <Heart className="w-3.5 h-3.5" />
                    <span>Favorite</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onChangeStatus(card.id, 'passed')}
                    aria-label={`Set ${card.name} to Passed`}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                      rec.status === 'passed'
                        ? 'bg-rose-500/15 border-rose-500/60 text-rose-600 dark:text-rose-400 font-semibold'
                        : 'border-outline text-secondary hover:text-rose-400'
                    }`}
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Pass</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

import React, { useState, useMemo } from 'react';
import {
  Star,
  Heart,
  Trash2,
  Download,
  Copy,
  Check,
  Plus,
  ExternalLink,
  Search,
  NotebookPen,
  X,
} from 'lucide-react';
import {
  CommanderAnnotation,
  CommanderCard,
  SwipeRecord,
  SwipeStatus,
} from '../types/commander';
import {
  ColorIdentityPips,
  FormattedOracleText,
  ManaCostRow,
  ManaSymbolBadge,
} from './ManaSymbols';
import {
  exportShortlistText,
  formatPhpPrice,
  matchesColorFilter,
  toggleSelectedColors,
} from '../utils/commanderLogic';

interface MatchesViewProps {
  cards: CommanderCard[];
  swipes: Record<string, SwipeRecord>;
  annotations: Record<string, CommanderAnnotation>;
  onUpdateStatus: (cardId: string, status: SwipeStatus) => void;
  onUpdateAnnotation: (cardId: string, tags: string[], notes: string) => void;
  onNavigateDiscover: () => void;
}

const PRESET_TAGS = ['Build Next', 'Budget', 'Gimmick', 'High Power', 'Tribal', 'Spellslinger'];

type SortByOption = 'priority' | 'date' | 'price_asc' | 'price_desc' | 'cmc_asc' | 'color';
type ManaFilterValue = 'W' | 'U' | 'B' | 'R' | 'G' | 'C';

const MANA_FILTERS: Array<{ value: ManaFilterValue; title: string }> = [
  { value: 'W', title: 'White' },
  { value: 'U', title: 'Blue' },
  { value: 'B', title: 'Black' },
  { value: 'R', title: 'Red' },
  { value: 'G', title: 'Green' },
  { value: 'C', title: 'Colorless' },
];

export const MatchesView: React.FC<MatchesViewProps> = ({
  cards,
  swipes,
  annotations,
  onUpdateStatus,
  onUpdateAnnotation,
  onNavigateDiscover,
}) => {
  const [tierFilter, setTierFilter] = useState<'all' | 'superliked' | 'liked'>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortByOption>('priority');
  const [manaFilter, setManaFilter] = useState<ManaFilterValue[]>([]);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [customTagInput, setCustomTagInput] = useState('');
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportFormat, setExportFormat] = useState<'moxfield' | 'detailed'>('moxfield');
  const [copiedExport, setCopiedExport] = useState(false);
  const [previewCard, setPreviewCard] = useState<CommanderCard | null>(null);

  const matchedCards = useMemo(() => {
    const list = cards.filter((c) => {
      const rec = swipes[c.id];
      if (!rec) return false;
      if (rec.status !== 'liked' && rec.status !== 'superliked') return false;
      if (tierFilter !== 'all' && rec.status !== tierFilter) return false;

      const noteObj = annotations[c.id];
      if (tagFilter !== 'all') {
        if (!noteObj?.tags?.includes(tagFilter)) return false;
      }

      if (manaFilter.length > 0) {
        if (!matchesColorFilter(c.color_identity, manaFilter, 'exact')) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const inName = c.name.toLowerCase().includes(q);
        const inType = c.type_line.toLowerCase().includes(q);
        const inNote = noteObj?.notes?.toLowerCase().includes(q) ?? false;
        const inTags = noteObj?.tags?.some((t) => t.toLowerCase().includes(q)) ?? false;
        if (!inName && !inType && !inNote && !inTags) return false;
      }

      return true;
    });

    list.sort((a, b) => {
      const recA = swipes[a.id];
      const recB = swipes[b.id];
      if (sortBy === 'priority') {
        const pA = recA?.status === 'superliked' ? 0 : 1;
        const pB = recB?.status === 'superliked' ? 0 : 1;
        if (pA !== pB) return pA - pB;
        return (recB?.timestamp || 0) - (recA?.timestamp || 0);
      }
      if (sortBy === 'date') {
        return (recB?.timestamp || 0) - (recA?.timestamp || 0);
      }
      if (sortBy === 'price_asc') return a.php_price - b.php_price;
      if (sortBy === 'price_desc') return b.php_price - a.php_price;
      if (sortBy === 'cmc_asc') return a.cmc - b.cmc;
      if (sortBy === 'color') {
        return a.color_identity.join('').localeCompare(b.color_identity.join(''));
      }
      return 0;
    });

    return list;
  }, [cards, swipes, annotations, tierFilter, tagFilter, searchQuery, sortBy, manaFilter]);

  const allUsedTags = useMemo(() => {
    const set = new Set<string>(PRESET_TAGS);
    (Object.values(annotations) as CommanderAnnotation[]).forEach((a) => {
      a.tags?.forEach((t) => set.add(t));
    });
    return Array.from(set);
  }, [annotations]);

  const exportText = useMemo(
    () => exportShortlistText(cards, swipes, annotations, exportFormat),
    [cards, swipes, annotations, exportFormat]
  );

  const handleCopyExport = () => {
    navigator.clipboard?.writeText(exportText).catch(() => {});
    setCopiedExport(true);
    setTimeout(() => setCopiedExport(false), 2000);
  };

  const toggleManaFilter = (value: ManaFilterValue) => {
    setManaFilter((current) => toggleSelectedColors(current, value));
  };

  const toggleTagOnCard = (cardId: string, tag: string) => {
    const current = annotations[cardId] || { cardId, tags: [], notes: '', updatedAt: 0 };
    const exists = current.tags.includes(tag);
    const nextTags = exists
      ? current.tags.filter((t) => t !== tag)
      : [...current.tags, tag];
    onUpdateAnnotation(cardId, nextTags, current.notes);
  };

  const handleAddCustomTag = (cardId: string) => {
    const trimmed = customTagInput.trim();
    if (!trimmed) return;
    const current = annotations[cardId] || { cardId, tags: [], notes: '', updatedAt: 0 };
    if (!current.tags.includes(trimmed)) {
      onUpdateAnnotation(cardId, [...current.tags, trimmed], current.notes);
    }
    setCustomTagInput('');
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-outline">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
            Commander Shortlist
          </h1>
          <p className="text-sm text-secondary mt-1">
            Curate your Super Liked priority builds and Liked commanders with deck notes.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            disabled={matchedCards.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 hover:text-on-accent-hover"
          >
            <Download className="w-4 h-4" />
            <span>Export Shortlist ({matchedCards.length})</span>
          </button>
        </div>
      </div>

      {/* Filter & Sort Toolbar */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-subtle border border-outline self-start">
            {(
              [
                { id: 'all', label: 'All Shortlisted' },
                { id: 'superliked', label: 'Super Liked' },
                { id: 'liked', label: 'Liked' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTierFilter(tab.id)}
                className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  tierFilter === tab.id
                    ? 'bg-surface text-foreground shadow-xs'
                    : 'text-secondary hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {MANA_FILTERS.map((filter) => {
              const active = manaFilter.includes(filter.value);
              return (
                <button
                  key={filter.value}
                  type="button"
                  onClick={() => toggleManaFilter(filter.value)}
                  aria-label={`${filter.title} filter`}
                  aria-pressed={active}
                  title={filter.title}
                  className={`w-9 h-9 inline-flex items-center justify-center rounded-lg border transition-colors ${
                    active
                      ? 'bg-surface border-outline shadow-xs'
                      : 'bg-subtle border-outline text-secondary hover:text-foreground'
                  }`}
                >
                  <ManaSymbolBadge symbol={filter.value} size="sm" />
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Search Shortlist */}
          <div className="relative flex-1 sm:w-60">
            <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter shortlist or notes..."
              aria-label="Search shortlist"
              className="w-full pl-9 pr-3 py-2 min-h-[40px] text-xs rounded-xl bg-subtle border border-outline text-foreground"
            />
          </div>

          {/* Tag Filter Select */}
          <select
            aria-label="Filter by Tag"
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="px-3 py-2 min-h-[40px] text-xs rounded-xl bg-subtle border border-outline text-secondary"
          >
            <option value="all">All Tags</option>
            {allUsedTags.map((t) => (
              <option key={t} value={t}>
                Tag: {t}
              </option>
            ))}
          </select>

          {/* Sort Select */}
          <select
            aria-label="Sort Shortlist"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortByOption)}
            className="px-3 py-2 min-h-[40px] text-xs rounded-xl bg-subtle border border-outline text-secondary"
          >
            <option value="priority">Sort: Priority (Super Likes First)</option>
            <option value="date">Sort: Recently Added</option>
            <option value="price_asc">Sort: Price (Low to High)</option>
            <option value="price_desc">Sort: Price (High to Low)</option>
            <option value="cmc_asc">Sort: Mana Value (CMC)</option>
            <option value="color">Sort: Color Identity</option>
          </select>
        </div>
      </div>

      {/* Empty State */}
      {matchedCards.length === 0 ? (
        <div className="rounded-2xl border border-outline bg-surface p-12 text-center max-w-xl mx-auto my-6">
          <Heart className="w-10 h-10 text-accent mx-auto mb-3 opacity-80" />
          <h2 className="font-display text-xl font-bold text-foreground">
            No Commanders found
          </h2>
          <p className="text-sm text-secondary mt-2 mb-6">
            Swipe right to Favorite or swipe up to Super Like commanders in the Discover queue.
          </p>
          <button
            type="button"
            onClick={onNavigateDiscover}
            className="inline-flex items-center justify-center px-5 py-2.5 min-h-[44px] rounded-xl bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs transition-colors hover:text-on-accent-hover"
          >
            Browse Commanders
          </button>
        </div>
      ) : (
        /* Grid of Shortlisted Commanders */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {matchedCards.map((card) => {
            const rec = swipes[card.id];
            const isSuper = rec?.status === 'superliked';
            const noteObj = annotations[card.id] || {
              cardId: card.id,
              tags: [],
              notes: '',
              updatedAt: 0,
            };
            const isEditing = editingCardId === card.id;

            return (
              <article
                key={card.id}
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  const target = e.target as HTMLElement;
                  if (target.closest('button, a, input, textarea, select')) return;
                  setPreviewCard(card);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPreviewCard(card);
                  }
                }}
                className={`rounded-2xl bg-surface border cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent/60 ${
                  isSuper
                    ? 'border-amber-500/60 dark:border-amber-400/50'
                    : 'border-outline'
                } overflow-hidden flex flex-col justify-between transition-colors`}
              >
                <div>
                  {/* Card Header Row with Thumbnail + Metadata */}
                  <div className="p-4 flex gap-4">
                    <div className="w-24 aspect-[63/88] rounded-xl overflow-hidden shrink-0 border border-outline bg-scrim">
                      <img
                        src={card.image_uri}
                        alt={card.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover scale-[1.015]"
                      />
                    </div>
                    <div className="min-w-0 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              isSuper
                                ? 'text-amber-600 dark:text-amber-300'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {isSuper ? (
                              <>
                                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                <span>Super Liked</span>
                              </>
                            ) : (
                              <>
                                <Heart className="w-3.5 h-3.5 fill-emerald-500 text-emerald-500" />
                                <span>Liked</span>
                              </>
                            )}
                          </span>

                          <span className="font-mono-tabular text-xs font-semibold text-secondary">
                            {formatPhpPrice(card.php_price)}
                          </span>
                        </div>

                        <h3 className="font-display text-base font-bold text-foreground leading-snug">
                          {card.name}
                        </h3>
                        <p className="text-xs text-secondary truncate mt-0.5">
                          {card.type_line}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 text-xs text-secondary">
                        <div className="flex items-center gap-1.5">
                          <ColorIdentityPips colors={card.color_identity} size="sm" />
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">CMC {card.cmc}</span>
                        </div>
                        <ManaCostRow manaCost={card.mana_cost} size="sm" />
                      </div>
                    </div>
                  </div>

                  {/* Active Tags & Personal Deck Idea Notes Display */}
                  <div className="px-4 pb-3 space-y-2">
                    {noteObj.tags.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap text-xs text-accent">
                        {noteObj.tags.map((t, i) => (
                          <React.Fragment key={t}>
                            {i > 0 && <span aria-hidden="true">·</span>}
                            <span className="font-medium">#{t}</span>
                          </React.Fragment>
                        ))}
                      </div>
                    )}

                    {noteObj.notes && !isEditing && (
                      <p className="text-xs text-secondary bg-page p-2.5 rounded-xl border border-outline">
                        {noteObj.notes}
                      </p>
                    )}
                  </div>

                  {/* Expandable Tag & Deck Note Editor */}
                  {isEditing && (
                    <div className="px-4 pb-4 pt-2 border-t border-outline space-y-3 bg-page/50">
                      <div>
                        <span className="block text-[11px] font-medium text-secondary mb-1.5">
                          Toggle Deck Tags
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {allUsedTags.map((tag) => {
                            const active = noteObj.tags.includes(tag);
                            return (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => toggleTagOnCard(card.id, tag)}
                                className={`px-2.5 py-1 text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                                  active
                                    ? 'bg-accent text-on-accent border-accent font-semibold'
                                    : 'bg-surface border-outline text-secondary'
                                }`}
                              >
                                {tag}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-1.5 mt-2">
                          <input
                            type="text"
                            value={customTagInput}
                            onChange={(e) => setCustomTagInput(e.target.value)}
                            placeholder="Add custom tag..."
                            aria-label={`Add custom tag for ${card.name}`}
                            className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-subtle border border-outline text-foreground"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddCustomTag(card.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-subtle text-xs font-medium text-foreground hover:bg-subtle"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={`notes-${card.id}`}
                          className="block text-[11px] font-medium text-secondary mb-1"
                        >
                          Personal Deck-Idea Notes
                        </label>
                        <textarea
                          id={`notes-${card.id}`}
                          rows={2}
                          value={noteObj.notes}
                          onChange={(e) =>
                            onUpdateAnnotation(card.id, noteObj.tags, e.target.value)
                          }
                          placeholder="Win-con ideas, key synergies, budget target..."
                          className="w-full p-2.5 text-xs rounded-xl bg-subtle border border-outline text-foreground"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Card Action Bar */}
                <div className="px-4 py-2.5 bg-page border-t border-outline flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingCardId(isEditing ? null : card.id)
                      }
                      aria-label={`Edit tags and deck notes for ${card.name}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium text-secondary hover:bg-subtle/70 transition-colors whitespace-nowrap"
                    >
                      <NotebookPen className="w-3.5 h-3.5" />
                      <span>{isEditing ? 'Done' : 'Tags & Notes'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateStatus(
                          card.id,
                          isSuper ? 'liked' : 'superliked'
                        )
                      }
                      aria-label={
                        isSuper
                          ? `Move ${card.name} to standard Favorites`
                          : `Promote ${card.name} to Super Liked Priority`
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium text-secondary hover:bg-subtle/70 transition-colors whitespace-nowrap"
                    >
                      {isSuper ? (
                        <Heart className="w-3.5 h-3.5 text-rose-400" />
                      ) : (
                        <Star className="w-3.5 h-3.5 amber-400 text-amber-400" />
                      )}
                      <span>{isSuper ? 'Demote' : 'Promote'}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <a
                      href={card.edhrec_uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${card.name} on EDHREC`}
                      className="p-2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-secondary hover:text-foreground"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(card.id, 'passed')}
                      aria-label={`Remove ${card.name} from shortlist`}
                      className="p-2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-muted hover:text-rose-500 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Card Preview Modal */}
      {previewCard && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-card-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setPreviewCard(null)}
        >
          <div
            className="relative w-full max-w-2xl rounded-3xl border border-outline bg-surface shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-outline px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-medium text-secondary">Commander Preview</span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCard(null)}
                aria-label="Close commander preview"
                className="p-2 rounded-lg text-secondary hover:text-foreground hover:bg-subtle"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[80vh] overflow-y-auto p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row gap-5 sm:items-start">
                <div className="w-full max-w-[220px] mx-auto sm:mx-0 shrink-0 overflow-hidden rounded-2xl border border-outline bg-scrim">
                  <img
                    src={previewCard.image_uri}
                    alt={previewCard.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-auto object-cover scale-[1.015]"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 id="preview-card-title" className="font-display text-2xl font-bold text-foreground leading-tight">
                        {previewCard.name}
                      </h2>
                      <p className="text-sm text-secondary mt-1">{previewCard.type_line}</p>
                    </div>
                    <span className="font-mono-tabular text-sm font-semibold text-secondary">
                      {formatPhpPrice(previewCard.php_price)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <ColorIdentityPips colors={previewCard.color_identity} size="md" />
                    <span aria-hidden="true" className="text-secondary">·</span>
                    <span className="font-mono-tabular text-sm text-secondary">
                      CMC {previewCard.cmc}
                    </span>
                    <span aria-hidden="true" className="text-secondary">·</span>
                    <span className="text-secondary text-sm">{previewCard.set_name}</span>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl border border-outline bg-subtle px-3 py-2 text-sm">
                    <span className="font-medium text-secondary capitalize">{previewCard.rarity}</span>
                    <span aria-hidden="true" className="text-secondary">·</span>
                    <span className="font-medium text-secondary">{previewCard.power}/{previewCard.toughness}</span>
                    <span aria-hidden="true" className="text-secondary">·</span>
                    <ManaCostRow manaCost={previewCard.mana_cost} size="md" />
                  </div>

                  <div className="rounded-xl border border-outline bg-page p-3">
                    <FormattedOracleText text={previewCard.oracle_text} />
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <a
                      href={previewCard.scryfall_uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-3 py-2 min-h-[36px] rounded-xl border border-outline bg-subtle text-xs font-medium text-foreground hover:bg-subtle/80 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>View on Scryfall</span>
                    </a>
                    <a
                      href={previewCard.edhrec_uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-3 py-2 min-h-[36px] rounded-xl border border-outline bg-subtle text-xs font-medium text-foreground hover:bg-subtle/80 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>View on EDHREC</span>
                    </a>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-secondary">
                    {previewCard.loyalty && (
                      <div>
                        Loyalty: {previewCard.loyalty}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Export Shortlist Modal */}
      {showExportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl bg-surface border border-outline p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2
                id="export-modal-title"
                className="font-display text-lg font-bold text-foreground"
              >
                Export Commander Shortlist
              </h2>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="text-xs text-secondary hover:text-foreground px-2 py-1"
              >
                Close
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setExportFormat('moxfield')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-medium border ${
                  exportFormat === 'moxfield'
                    ? 'bg-accent/15 border-accent text-accent'
                    : 'border-outline text-secondary'
                }`}
              >
                Moxfield / Archidekt Format
              </button>
              <button
                type="button"
                onClick={() => setExportFormat('detailed')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-medium border ${
                  exportFormat === 'detailed'
                    ? 'bg-accent/15 border-accent text-accent'
                    : 'border-outline text-secondary'
                }`}
              >
                Export as CSV
              </button>
            </div>

            <textarea
              readOnly
              rows={8}
              value={exportText}
              aria-label="Exported shortlist text"
              className="w-full p-3 rounded-xl bg-subtle border border-outline font-mono-tabular text-xs text-foreground"
            />

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={handleCopyExport}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs transition-colors hover:text-on-accent-hover"
              >
                {copiedExport ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Copied to Clipboard</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Shortlist</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

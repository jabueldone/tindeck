/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Flame,
  Heart,
  Star,
  X,
  Undo2,
  SlidersHorizontal,
  Settings,
  Sparkles,
  RotateCcw,
  Layers,
  History as HistoryIcon,
  BarChart3,
  Menu,
} from 'lucide-react';
import {
  CommanderCard,
  FilterState,
  SwipeRecord,
  SwipeStatus,
} from './types/commander';
import {
  formatPhpPrice,
} from './utils/commanderLogic';
import {
  DEFAULT_FILTER, discoveryCards, recordDecision, resetPassed, undoDecision,
} from './utils/catalog';
import { useCatalog } from './utils/useCatalog';
import { CatalogControls, CatalogStatus } from './components/CatalogControls';
import { SettingsModal } from './components/SettingsModal';
import { soundEngine } from './utils/sound';
import { CommanderCardProfile } from './components/CommanderCardProfile';
import { FilterDrawer } from './components/FilterDrawer';
import { MatchesView } from './components/MatchesView';
import { HistoryView } from './components/HistoryView';
import { StatsAndDataView } from './components/StatsAndDataView';

type ActiveTab = 'discover' | 'matches' | 'history' | 'stats';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('discover');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('tindeck_theme');
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });
  const [soundMuted, setSoundMuted] = useState<boolean>(() =>
    soundEngine.isMuted()
  );

  const { controller, state, queue: discoveryQueue, sequence } = useCatalog();
  const { swipes, history, annotations, filter: committedFilter, source: dataSourceMode } = state;
  const [filter, setLocalFilter] = useState<FilterState>(DEFAULT_FILTER);
  useEffect(() => {
    if (!controller.saving) setLocalFilter(committedFilter);
  }, [committedFilter, controller.saving]);
  const cards = useMemo(() => Object.values(state.cards), [state.cards]);
  const isFetchingScryfall = controller.fetching;
  const [localImageMap, setLocalImageMap] = useState<Record<string, string>>({});
  const setFilter = (value: FilterState | ((previous: FilterState) => FilterState)) => {
    // Evaluate input updaters before the DOM event target can change during an async save.
    const next = typeof value === 'function' ? value(filter) : value;
    setLocalFilter(next);
    void controller.mutate(draft => {
      draft.filter = next;
      draft.activeId = null;
    });
  };
  const [isCardExpanded, setIsCardExpanded] = useState<boolean>(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState<boolean>(false);
  const [mobileFilterClosing, setMobileFilterClosing] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Optional Quick Note Prompt for Super Liked Commander
  const [recentSuperLikeCard, setRecentSuperLikeCard] =
    useState<CommanderCard | null>(null);
  const [superLikeQuickNote, setSuperLikeQuickNote] = useState<string>('');

  // Sync Dark/Light mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = darkMode ? 'dark' : 'light';
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('tindeck_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  const cardsById = useMemo(
    () => new Map(cards.map((c) => [c.id, c])),
    [cards]
  );

  const activeCommander = discoveryQueue[0] || null;
  const hasUnreviewedInSource = useMemo(
    () => discoveryCards(state).some(card => !swipes[card.id]),
    [state, swipes]
  );
  const stackCommanders = useMemo(
    () => discoveryQueue.slice(0, 6),
    [discoveryQueue]
  );

  const ignoredCount = useMemo(
    () =>
      (Object.values(swipes) as SwipeRecord[]).filter((r) => r.status === 'passed').length,
    [swipes]
  );

  const shortlistCount = useMemo(
    () =>
      (Object.values(swipes) as SwipeRecord[]).filter(
        (r) => r.status === 'liked' || r.status === 'superliked'
      ).length,
    [swipes]
  );

  const handleSwipe = useCallback(
    async (status: SwipeStatus) => {
      if (!activeCommander || controller.saving || !controller.ready || controller.storageError
        || controller.state?.activeId !== activeCommander.id) return false;
      const saved = await controller.mutate(draft => recordDecision(draft, activeCommander.id, status));
      if (!saved) return false;

      if (status === 'passed') soundEngine.playPass();
      else if (status === 'liked') soundEngine.playLike();
      else if (status === 'superliked') soundEngine.playSuperLike();

      setIsCardExpanded(false);

      if (status === 'superliked') {
        setRecentSuperLikeCard(activeCommander);
        setSuperLikeQuickNote('');
      } else {
        setRecentSuperLikeCard(null);
      }
      return true;
    },
    [activeCommander, controller]
  );

  const handleUndo = useCallback(async () => {
    if (history.length === 0 || controller.saving) return;
    if (!await controller.mutate(undoDecision)) return;
    soundEngine.playUndo();
    setRecentSuperLikeCard(null);
  }, [history, controller]);

  // Global Keyboard Shortcuts when on Discover View
  useEffect(() => {
    if (activeTab !== 'discover' || settingsOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT'
      ) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSwipe('passed');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSwipe('liked');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleSwipe('superliked');
      } else if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        handleUndo();
      } else if (e.key === ' ') {
        e.preventDefault();
        soundEngine.playFlip();
        setIsCardExpanded((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, settingsOpen, handleSwipe, handleUndo]);

  const handleFetchMoreScryfall = () => { void controller.retry(); };

  const closeMobileFilter = useCallback(() => {
    if (!mobileFilterOpen) return;
    setMobileFilterClosing(true);
    window.setTimeout(() => {
      setMobileFilterOpen(false);
      setMobileFilterClosing(false);
    }, 200);
  }, [mobileFilterOpen]);

  const handleResetIgnored = () => {
    void controller.mutate(resetPassed);
  };

  const handleUpdateStatus = (cardId: string, newStatus: SwipeStatus) => {
    void controller.mutate(draft => recordDecision(draft, cardId, newStatus));
  };

  const handleUpdateAnnotation = (
    cardId: string,
    tags: string[],
    notes: string
  ) => {
    return controller.mutate(draft => {
      draft.annotations[cardId] = {
        cardId,
        tags,
        notes,
        updatedAt: Date.now(),
      };
    });
  };

  const handleSaveSuperLikeQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recentSuperLikeCard) return;
    const trimmed = superLikeQuickNote.trim();
    if (trimmed) {
      const existing = annotations[recentSuperLikeCard.id] || {
        cardId: recentSuperLikeCard.id,
        tags: ['Build Next'],
        notes: '',
        updatedAt: Date.now(),
      };
      if (!await handleUpdateAnnotation(
        recentSuperLikeCard.id,
        existing.tags,
        trimmed
      )) return;
    }
    setRecentSuperLikeCard(null);
    setSuperLikeQuickNote('');
  };

  return (
    <div className="min-h-screen flex flex-col bg-page text-foreground pb-20 md:pb-8">
      {/* Top Navigation Bar (Strict 3-Zone Top Bar Contract) */}
      <header className="sticky top-0 z-30 bg-surface/90 backdrop-blur-md border-b border-outline">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8 px-4 sm:px-6 h-14">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-outline bg-surface text-secondary hover:border-outline transition-colors"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            {/* Zone 1: Single text element wordmark */}
            <a
              href="#discover"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('discover');
                setMobileMenuOpen(false);
              }}
              className="font-display text-lg font-bold tracking-tight text-foreground whitespace-nowrap shrink-0"
            >
              TinDeck
            </a>
          </div>

          {/* Zone 2: 4 Single-line Navigation Links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => setActiveTab('discover')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'discover'
                  ? 'text-accent underline underline-offset-8 decoration-2'
                  : 'text-secondary hover:text-foreground'
              }`}
            >
              Discover ({discoveryQueue.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('matches')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'matches'
                  ? 'text-accent underline underline-offset-8 decoration-2'
                  : 'text-secondary hover:text-foreground'
              }`}
            >
              Matches ({shortlistCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'history'
                  ? 'text-accent underline underline-offset-8 decoration-2'
                  : 'text-secondary hover:text-foreground'
              }`}
            >
              History
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('stats')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'stats'
                  ? 'text-accent underline underline-offset-8 decoration-2'
                  : 'text-secondary hover:text-foreground'
              }`}
            >
              Stats & Data
            </button>
          </nav>

          {/* Zone 3: Filter + Settings controls */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {activeTab === 'discover' && (
              <button
                type="button"
                onClick={() => {
                  setMobileFilterClosing(false);
                  setMobileFilterOpen(true);
                }}
                aria-label="Open filters"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-outline bg-surface text-secondary hover:border-outline transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-accent" />
                <span>Filters</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open settings"
              aria-haspopup="dialog"
              aria-expanded={settingsOpen}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-outline bg-surface text-secondary hover:border-outline transition-colors whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Settings</span>
            </button>
          </div>
        </div>
      </header>

      <div
        className={`md:hidden fixed inset-y-0 left-0 z-40 w-[82vw] max-w-[290px] transform transition-transform duration-200 ease-out ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-full border-r border-outline bg-surface/95 backdrop-blur-md shadow-2xl">
          <div className="flex items-center justify-between border-b border-outline px-4 h-14">
            <span className="font-display text-lg font-bold tracking-tight text-foreground">TinDeck</span>
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-secondary hover:bg-subtle"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <nav className="flex flex-col gap-1 p-3">
            <button
              type="button"
              onClick={() => {
                setActiveTab('discover');
                setMobileMenuOpen(false);
              }}
              className={`px-3 py-2.5 rounded-lg text-left text-sm font-medium ${
                activeTab === 'discover' ? 'bg-accent/10 text-accent' : 'text-secondary hover:bg-subtle'
              }`}
            >
              Discover ({discoveryQueue.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('matches');
                setMobileMenuOpen(false);
              }}
              className={`px-3 py-2.5 rounded-lg text-left text-sm font-medium ${
                activeTab === 'matches' ? 'bg-accent/10 text-accent' : 'text-secondary hover:bg-subtle'
              }`}
            >
              Matches ({shortlistCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('history');
                setMobileMenuOpen(false);
              }}
              className={`px-3 py-2.5 rounded-lg text-left text-sm font-medium ${
                activeTab === 'history' ? 'bg-accent/10 text-accent' : 'text-secondary hover:bg-subtle'
              }`}
            >
              History
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('stats');
                setMobileMenuOpen(false);
              }}
              className={`px-3 py-2.5 rounded-lg text-left text-sm font-medium ${
                activeTab === 'stats' ? 'bg-accent/10 text-accent' : 'text-secondary hover:bg-subtle'
              }`}
            >
              Stats & Data
            </button>
          </nav>
        </div>
      </div>

      {mobileMenuOpen && (
        <button
          type="button"
          aria-label="Close navigation overlay"
          onClick={() => setMobileMenuOpen(false)}
          className="md:hidden fixed inset-0 z-30 bg-scrim/50"
        />
      )}

      {activeTab === 'discover' && mobileFilterOpen && (
        <div
          className={`mobile-filter-backdrop md:hidden fixed inset-0 z-40 bg-scrim/50 ${mobileFilterClosing ? 'mobile-filter-backdrop-closing' : ''}`}
          onClick={closeMobileFilter}
        >
          <div
            className={`mobile-filter-panel absolute inset-y-0 left-0 w-[92vw] max-w-[420px] overflow-y-auto border-r border-outline bg-surface p-4 shadow-2xl ${mobileFilterClosing ? 'mobile-filter-panel-closing' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <FilterDrawer
              filter={filter}
              onChangeFilter={setFilter}
              onResetFilters={() => setFilter(DEFAULT_FILTER)}
              onResetIgnored={handleResetIgnored}
              ignoredCount={ignoredCount}
              matchingCount={discoveryQueue.length}
              onFetchMoreScryfall={handleFetchMoreScryfall}
              isFetchingScryfall={isFetchingScryfall}
              onCloseMobile={closeMobileFilter}
            />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-3 sm:py-6 pb-20 md:pb-6">
        <div className="mb-3">
          <CatalogStatus controller={controller} />
        </div>
        {controller.ready && activeTab === 'discover' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left / Center Column (7 cols on desktop): Active Card Stack & Tactile Swipe Controls */}
            <div className="lg:col-span-7 flex flex-col items-center">
              {/* Optional Quick Note Banner right after Super Liking a Commander */}
              {recentSuperLikeCard && (
                <form
                  onSubmit={handleSaveSuperLikeQuickNote}
                  className="w-full max-w-[430px] mb-4 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/40 flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  <input
                    type="text"
                    value={superLikeQuickNote}
                    onChange={(e) => setSuperLikeQuickNote(e.target.value)}
                    placeholder={`Add quick deck note for ${recentSuperLikeCard.name.split(',')[0]}...`}
                    aria-label="Quick note for Super Liked commander"
                    className="flex-1 bg-transparent text-xs text-foreground placeholder:text-muted focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-lg bg-accent hover:bg-accent-hover text-on-accent hover:text-on-accent-hover font-semibold text-xs whitespace-nowrap"
                  >
                    Save Note
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecentSuperLikeCard(null)}
                    aria-label="Dismiss quick note"
                    className="p-1 text-muted hover:text-foreground"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}

              {activeCommander ? (
                <>
                  <CommanderCardProfile
                    card={activeCommander}
                    stackCards={stackCommanders}
                    isExpanded={isCardExpanded}
                    onToggleExpand={() => setIsCardExpanded((prev) => !prev)}
                    onSwipe={(status) => handleSwipe(status)}
                    swipingDisabled={controller.saving || !!controller.storageError}
                    localImageMap={localImageMap}
                  />

                  {/* Tactile Swipe Action Bar */}
                  <div
                    role="group"
                    aria-label="Commander Swipe Actions"
                    className="mt-3.5 sm:mt-5 flex items-center justify-center gap-3 sm:gap-4 w-full max-w-[430px]"
                  >
                    {/* Undo / Rewind Button */}
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={history.length === 0 || controller.saving || !!controller.storageError}
                      aria-label="Undo Last Swipe (Z)"
                      title="Undo Last Swipe (Z)"
                      className="w-12 h-12 rounded-2xl border border-outline bg-surface hover:bg-subtle text-secondary flex items-center justify-center shadow-sm transition-transform active:scale-95 disabled:opacity-35"
                    >
                      <Undo2 className="w-5 h-5" />
                    </button>

                    {/* Pass / Swipe Left Button */}
                    <button
                      type="button"
                      onClick={() => handleSwipe('passed')}
                      disabled={controller.saving || !!controller.storageError}
                      aria-label="Pass Commander (Left Arrow)"
                      title="Pass Commander (Left Arrow)"
                      className="flex-1 h-13 px-4 rounded-2xl border border-rose-500/30 bg-surface hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 font-semibold text-xs inline-flex items-center justify-center gap-2 shadow-sm transition-transform active:scale-95 whitespace-nowrap"
                    >
                      <X className="w-5 h-5" />
                      <span>Pass</span>
                    </button>

                    {/* Super Like / Swipe Up Button */}
                    <button
                      type="button"
                      onClick={() => handleSwipe('superliked')}
                      disabled={controller.saving || !!controller.storageError}
                      aria-label="Super Like Commander (Up Arrow)"
                      title="Super Like Commander (Up Arrow)"
                      className="w-14 h-14 rounded-2xl border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 flex flex-col items-center justify-center shadow-md transition-transform active:scale-95 shrink-0"
                    >
                      <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
                      <span className="text-[10px] font-bold mt-0.5">Super</span>
                    </button>

                    {/* Favorite / Swipe Right Button */}
                    <button
                      type="button"
                      onClick={() => handleSwipe('liked')}
                      disabled={controller.saving || !!controller.storageError}
                      aria-label="Favorite Commander (Right Arrow)"
                      title="Favorite Commander (Right Arrow)"
                      className="flex-1 h-13 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs inline-flex items-center justify-center gap-2 shadow-md transition-transform active:scale-95 whitespace-nowrap"
                    >
                      <Heart className="w-5 h-5 fill-white" />
                      <span>Favorite</span>
                    </button>
                  </div>
                </>
              ) : (
                /* Empty Queue State */
                <div className="w-full max-w-[430px] rounded-2xl bg-surface border border-outline p-10 text-center space-y-4 my-4">
                  <Sparkles className="w-10 h-10 text-accent mx-auto" />
                  <h2 className="font-display text-xl font-bold text-foreground">
                    {isFetchingScryfall ? 'Loading commanders…' : controller.error ? 'Catalog unavailable / offline'
                      : dataSourceMode === 'seed_and_live' && !sequence?.complete ? 'No cached matches yet'
                      : hasUnreviewedInSource ? 'No filter matches' : 'All available commanders reviewed'}
                  </h2>
                  <p className="text-sm text-secondary">
                    {dataSourceMode === 'seed_and_live' && !sequence?.complete
                      ? 'Results are partial. Download more commanders or retry when online; filtered-out cards remain unreviewed.'
                      : 'No eligible unreviewed cards in this snapshot. Change filters, revisit passed cards, or check for new commanders.'}
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setFilter(DEFAULT_FILTER)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs transition-colors hover:text-on-accent-hover"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Active Filters</span>
                    </button>

                    {ignoredCount > 0 && (
                      <button
                        type="button"
                        onClick={handleResetIgnored}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl border border-outline text-xs font-medium text-secondary hover:bg-subtle"
                      >
                        <span>Revisit {ignoredCount} Passed Cards</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column (5 cols on desktop, Drawer on Mobile): Live Queue Filters & Active Queue Insights */}
            <div className="hidden lg:block lg:col-span-5">
              <FilterDrawer
                filter={filter}
                onChangeFilter={setFilter}
                onResetFilters={() => setFilter(DEFAULT_FILTER)}
                onResetIgnored={handleResetIgnored}
                ignoredCount={ignoredCount}
                matchingCount={discoveryQueue.length}
                onFetchMoreScryfall={handleFetchMoreScryfall}
                isFetchingScryfall={isFetchingScryfall}
              />

              {/* Up Next Preview List on Desktop */}
              {discoveryQueue.length > 1 && (
                <div className="mt-5 rounded-2xl bg-surface border border-outline p-4">
                  <div className="flex items-center justify-between text-xs text-secondary mb-3">
                    <span className="font-semibold text-secondary">
                      Up Next in Queue
                    </span>
                    <span className="font-mono-tabular">
                      {discoveryQueue.length - 1} waiting
                    </span>
                  </div>
                  <div className="space-y-2">
                    {discoveryQueue.slice(1, 4).map((upcoming) => (
                      <div
                        key={upcoming.id}
                        className="flex items-center justify-between gap-3 py-1.5 text-xs border-b last:border-b-0 border-outline"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-foreground truncate">
                            {upcoming.name}
                          </div>
                          <div className="text-[11px] text-secondary truncate">
                            {upcoming.type_line}
                          </div>
                        </div>
                        <span className="font-mono-tabular text-secondary shrink-0">
                          {formatPhpPrice(upcoming.php_price)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {controller.ready && activeTab === 'matches' && (
          <MatchesView
            cards={cards}
            swipes={swipes}
            annotations={annotations}
            onUpdateStatus={handleUpdateStatus}
            onUpdateAnnotation={handleUpdateAnnotation}
            onNavigateDiscover={() => setActiveTab('discover')}
          />
        )}

        {controller.ready && activeTab === 'history' && (
          <HistoryView
            cardsById={cardsById}
            history={history}
            swipes={swipes}
            onChangeStatus={handleUpdateStatus}
          />
        )}

        {controller.ready && activeTab === 'stats' && (
          <StatsAndDataView
            cards={cards}
            cardsById={cardsById}
            swipes={swipes}
            history={history}
            annotations={annotations}
            dataSourceMode={dataSourceMode}
            onImportLocalDataset={async imported => { await controller.setSource(imported); if (controller.storageError) throw new Error(controller.storageError); }}
            onClearLocalDataset={() => { void controller.setSource(); }}
            onImportLocalImages={(map) =>
              setLocalImageMap((prev) => ({ ...prev, ...map }))
            }
            onFetchMoreScryfall={handleFetchMoreScryfall}
            isFetchingScryfall={isFetchingScryfall}
            onExportBackup={() => controller.exportBackup()}
            onRestoreBackup={async backup => { if (!await controller.restoreBackup(backup)) throw new Error(controller.storageError); }}
            onResetAllUserData={async () => {
              if (!await controller.mutate(draft => {
                draft.swipes = {}; draft.history = []; draft.annotations = {}; draft.activeId = null;
              })) throw new Error(controller.storageError);
            }}
          />
        )}
      </main>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)}
        darkMode={darkMode} onToggleTheme={() => setDarkMode(previous => !previous)}
        soundMuted={soundMuted} onToggleSound={() => {
          const nextMute = !soundMuted;
          setSoundMuted(nextMute);
          soundEngine.setMuted(nextMute);
        }}>
        <CatalogControls controller={controller} state={state} sequence={sequence} eligibleCount={discoveryQueue.length} />
      </SettingsModal>

    </div>
  );
}

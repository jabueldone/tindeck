import React, { useRef, useState } from 'react';
import {
  BarChart3,
  Database,
  Upload,
  Download,
  RefreshCw,
  Trash2,
  CheckCircle2,
  FolderOpen,
} from 'lucide-react';
import {
  CommanderAnnotation,
  CommanderCard,
  MtgColor,
  SwipeRecord,
  TinDeckBackup,
} from '../types/commander';
import {
  calculateCommanderStats,
  formatPhpPrice,
} from '../utils/commanderLogic';
import { ManaSymbolBadge } from './ManaSymbols';
import {
  parseImportedCommandersJson,
} from '../utils/storage';

interface StatsAndDataViewProps {
  cards: CommanderCard[];
  cardsById: Map<string, CommanderCard>;
  swipes: Record<string, SwipeRecord>;
  history: SwipeRecord[];
  annotations: Record<string, CommanderAnnotation>;
  dataSourceMode: 'seed_and_live' | 'local_dataset';
  onImportLocalDataset: (cards: CommanderCard[]) => Promise<void>;
  onClearLocalDataset: () => void;
  onImportLocalImages: (map: Record<string, string>) => void;
  onFetchMoreScryfall: () => void;
  isFetchingScryfall: boolean;
  onRestoreBackup: (backup: TinDeckBackup) => Promise<void>;
  onExportBackup: () => Promise<TinDeckBackup>;
  onResetAllUserData: () => Promise<void>;
}

const COLOR_BAR_META: {
  code: MtgColor;
  label: string;
  barClass: string;
}[] = [
  { code: 'W', label: 'White (Plains)', barClass: 'bg-amber-300' },
  { code: 'U', label: 'Blue (Island)', barClass: 'bg-sky-500' },
  { code: 'B', label: 'Black (Swamp)', barClass: 'bg-purple-500' },
  { code: 'R', label: 'Red (Mountain)', barClass: 'bg-rose-500' },
  { code: 'G', label: 'Green (Forest)', barClass: 'bg-emerald-500' },
  { code: 'C', label: 'Colorless (Wastes)', barClass: 'bg-muted' },
];

export const StatsAndDataView: React.FC<StatsAndDataViewProps> = ({
  cards,
  cardsById,
  swipes,
  history,
  annotations,
  dataSourceMode,
  onImportLocalDataset,
  onClearLocalDataset,
  onImportLocalImages,
  onFetchMoreScryfall,
  isFetchingScryfall,
  onRestoreBackup,
  onExportBackup,
  onResetAllUserData,
}) => {
  const stats = calculateCommanderStats(cardsById, swipes);
  const datasetInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const imagesInputRef = useRef<HTMLInputElement>(null);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const maxColorCount = Math.max(
    1,
    ...Object.values(stats.colorDistribution)
  );

  const handleDatasetFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportedCommandersJson(text);
      if (imported.length === 0) {
        setStatusMessage('No valid commander records found in JSON file.');
        return;
      }
      await onImportLocalDataset(imported);
      setStatusMessage(
        `Loaded ${imported.length.toLocaleString()} commanders from ${file.name} into offline storage.`
      );
    } catch (error) {
      setStatusMessage(`Dataset import failed: ${String(error)}`);
    }
  };

  const handleLocalImagesFolder = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const map: Record<string, string> = {};
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const baseName = f.name.replace(/\.[^.]+$/, '');
      map[baseName] = URL.createObjectURL(f);
    }
    onImportLocalImages(map);
    setStatusMessage(
      `Mapped ${Object.keys(map).length} local card image files for offline rendering.`
    );
  };

  const handleExportBackup = async () => {
    try {
    const payload = await onExportBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tindeck-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage('Exported TinDeck collection & swipe backup JSON.');
    } catch (error) { setStatusMessage(`Backup export failed: ${String(error)}`); }
  };

  const handleImportBackup = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as TinDeckBackup;
      if (!parsed || typeof parsed.swipes !== 'object') {
        setStatusMessage('Invalid TinDeck backup JSON format.');
        return;
      }
      await onRestoreBackup(parsed);
      setStatusMessage('Restored collection, history, and notes from backup.');
    } catch (error) {
      setStatusMessage(`Backup NOT restored: ${String(error)}`);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="pb-5 border-b border-outline">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
          Brewer Profile Insights & Data Vault
        </h1>
        <p className="text-sm text-secondary mt-1">
          Analyze your color identity affinities, mana curve habits, estimated shortlist budget, and local Scryfall datasets.
        </p>
      </div>

      {/* Top 4 KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-surface border border-outline p-5">
          <div className="text-xs font-medium text-secondary">
            Total Commanders Swiped
          </div>
          <div className="font-mono-tabular text-3xl font-bold text-foreground mt-2">
            {stats.totalSwiped}
          </div>
          <div className="flex items-center gap-2 text-xs text-secondary mt-2">
            <span>{stats.superLikedCount} Super</span>
            <span aria-hidden="true">·</span>
            <span>{stats.likedCount} Liked</span>
            <span aria-hidden="true">·</span>
            <span>{stats.passedCount} Passed</span>
          </div>
        </div>

        <div className="rounded-2xl bg-surface border border-outline p-5">
          <div className="text-xs font-medium text-secondary">
            Like-to-Pass Ratio
          </div>
          <div className="font-mono-tabular text-3xl font-bold text-emerald-600 dark:text-emerald-400 mt-2">
            {stats.likeRatioPercent}%
          </div>
          <div className="text-xs text-secondary mt-2">
            Shortlist selectivity rate
          </div>
        </div>

        <div className="rounded-2xl bg-surface border border-outline p-5">
          <div className="text-xs font-medium text-secondary">
            Average Shortlist CMC
          </div>
          <div className="font-mono-tabular text-3xl font-bold text-accent mt-2">
            {stats.averageCmc}
          </div>
          <div className="text-xs text-secondary mt-2">
            Top affinity: {stats.topGuildOrColorName}
          </div>
        </div>

        <div className="rounded-2xl bg-surface border border-outline p-5">
          <div className="text-xs font-medium text-secondary">
            Shortlist Singles Value
          </div>
          <div className="font-mono-tabular text-3xl font-bold text-foreground mt-2">
            {formatPhpPrice(stats.totalEstimatedPhp)}
          </div>
          <div className="text-xs text-secondary mt-2">
            Est. market price of {stats.likedCount + stats.superLikedCount} commanders
          </div>
        </div>
      </div>

      {/* Two-Column Split: Color Identity Breakdown + Local Dataset & Backup Vault */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7 Cols: Color Identity Breakdown Chart */}
        <section className="lg:col-span-7 rounded-2xl bg-surface border border-outline p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <BarChart3 className="w-4 h-4 text-accent" />
              <h2 className="font-display text-lg font-bold text-foreground">
                Color Identity Breakdown (Shortlisted)
              </h2>
            </div>
            <p className="text-xs text-secondary mb-6">
              Distribution of W/U/B/R/G/C pips across all Favorited and Super Liked commanders.
            </p>

            <div className="space-y-4">
              {COLOR_BAR_META.map((item) => {
                const count = stats.colorDistribution[item.code] || 0;
                const widthPct = Math.round((count / maxColorCount) * 100);
                return (
                  <div key={item.code} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <ManaSymbolBadge symbol={item.code} size="sm" />
                        <span className="font-medium text-secondary">
                          {item.label}
                        </span>
                      </div>
                      <span className="font-mono-tabular font-semibold text-secondary">
                        {count} {count === 1 ? 'commander' : 'commanders'}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-subtle overflow-hidden">
                      <div
                        style={{ width: `${count > 0 ? Math.max(6, widthPct) : 0}%` }}
                        className={`h-full rounded-full ${item.barClass} transition-all duration-300`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-outline flex items-center justify-between text-xs text-secondary">
            <span>Total Pool Loaded: {cards.length.toLocaleString()} Commanders</span>
            <span>Exchange Rate: 1 USD ≈ 58.50 PHP</span>
          </div>
        </section>

        {/* Right 5 Cols: Data Source & Backup Vault */}
        <section className="lg:col-span-5 rounded-2xl bg-surface border border-outline p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-accent" />
              <h2 className="font-display text-lg font-bold text-foreground">
                Data Source & Backup Settings
              </h2>
            </div>

            <div className="p-3.5 rounded-xl bg-page border border-outline text-xs space-y-1">
              <div className="font-semibold text-foreground">
                Active Mode:{' '}
                {dataSourceMode === 'local_dataset'
                  ? 'Local Offline Dataset (commanders.json)'
                  : 'Persistent paginated Scryfall catalog'}
              </div>
              <p className="text-secondary">
                Load a local <code className="font-mono">commanders.json</code> export for offline browsing, or resume the live catalog using the settings above. Sources stay separate; decisions and saved details are shared.
              </p>
            </div>

            {statusMessage && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{statusMessage}</span>
              </div>
            )}

            {/* Local Dataset Import Controls */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-secondary">
                1. Local Dataset & Offline Images
              </div>
              <input
                ref={datasetInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleDatasetFileChange}
                className="hidden"
              />
              <input
                ref={imagesInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleLocalImagesFolder}
                className="hidden"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => datasetInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[42px] rounded-xl border border-outline hover:bg-page text-xs font-medium text-secondary transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5 text-accent" />
                  <span>Import commanders.json</span>
                </button>

                <button
                  type="button"
                  onClick={() => imagesInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[42px] rounded-xl border border-outline hover:bg-page text-xs font-medium text-secondary transition-colors whitespace-nowrap"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-accent" />
                  <span>Map Local images/</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onFetchMoreScryfall}
                  disabled={isFetchingScryfall}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 min-h-[40px] rounded-xl bg-subtle hover:bg-subtle text-xs font-medium text-secondary transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isFetchingScryfall ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {isFetchingScryfall
                      ? 'Fetching Scryfall...'
                      : 'Fetch Next Scryfall Page'}
                  </span>
                </button>

                {dataSourceMode === 'local_dataset' && (
                  <button
                    type="button"
                    onClick={onClearLocalDataset}
                    className="px-3 py-2 min-h-[40px] rounded-xl border border-outline text-xs text-secondary hover:text-rose-500 whitespace-nowrap"
                  >
                    Unload JSON
                  </button>
                )}
              </div>
            </div>

            {/* Backup Export / Import */}
            <div className="space-y-2 pt-2 border-t border-outline">
              <div className="text-xs font-medium text-secondary">
                2. Collection & Swipe History Backup (JSON)
              </div>
              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportBackup}
                className="hidden"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[42px] rounded-xl bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs transition-colors whitespace-nowrap hover:text-on-accent-hover"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Backup</span>
                </button>
                <button
                  type="button"
                  onClick={() => backupInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[42px] rounded-xl border border-outline hover:bg-page text-xs font-medium text-secondary transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Backup</span>
                </button>
              </div>
            </div>
          </div>

          {/* Danger Zone: Reset All */}
          <div className="pt-3 border-t border-outline flex items-center justify-between">
            <span className="text-xs text-muted">
              Clear all local swipes & notes
            </span>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-rose-500 hover:text-rose-400"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Reset Data</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await onResetAllUserData();
                      setConfirmReset(false);
                      setStatusMessage('Cleared all swipe history and annotations.');
                    } catch (error) { setStatusMessage(`Reset NOT saved: ${String(error)}`); }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-xs text-secondary"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

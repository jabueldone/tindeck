import { CommanderAnnotation, CommanderCard, FilterState, SwipeRecord, SwipeStatus, TinDeckBackup } from '../types/commander';
import { SEED_COMMANDERS } from '../data/seedCommanders';
import { filterAndSortCommanders, mapScryfallCardToCommander } from './commanderLogic';

export const SCRYFALL_SORTS = [
  ['Name', 'name'], ['Release Date', 'released'], ['Set/ Number', 'set'],
  ['Rarity', 'rarity'], ['Color', 'color'], ['Price', 'usd'],
  ['Mana Value', 'cmc'], ['Power', 'power'], ['Toughness', 'toughness'],
  ['Artist Name', 'artist'], ['EDHREC Rank', 'edhrec'], ['Set Review', 'review'],
] as const;
export type ResultOrder = typeof SCRYFALL_SORTS[number][1];
export type ResultDirection = 'auto' | 'asc' | 'desc';
export interface SearchSettings {
  query: string;
  unique: 'cards';
  order: ResultOrder;
  direction: ResultDirection;
}
export const DEFAULT_SEARCH: SearchSettings = {
  query: 'is:commander legal:commander', unique: 'cards', order: 'edhrec', direction: 'asc',
};
export const DEFAULT_FILTER: FilterState = {
  search: '', colors: [], colorMatchMode: 'includes', minCmc: 0, maxCmc: 16,
  pricePreset: 'any', maxPhpPrice: null, discoveryMode: 'scryfall',
};
export interface Sequence {
  settings: SearchSettings;
  ids: string[];
  next: string | null;
  complete: boolean;
  total: number | null;
  refreshedAt: string | null;
}
export interface CatalogState {
  version: 2;
  revision?: number;
  cards: Record<string, CommanderCard>;
  aliases: Record<string, string>;
  sequences: Record<string, Sequence>;
  settings: SearchSettings;
  source: 'seed_and_live' | 'local_dataset';
  customIds: string[];
  swipes: Record<string, SwipeRecord>;
  history: SwipeRecord[];
  annotations: Record<string, CommanderAnnotation>;
  filter: FilterState;
  shuffleSeed: number;
  activeId: string | null;
  downloadAll: boolean;
  unresolved: string[];
}
export const searchKey = (s: SearchSettings) => JSON.stringify([s.query, s.unique, s.order, s.direction]);
export function searchUrl(s: SearchSettings): string {
  const url = new URL('https://api.scryfall.com/cards/search');
  url.search = new URLSearchParams({ q: s.query, unique: s.unique, order: s.order, dir: s.direction }).toString();
  return url.href;
}
export const newSequence = (settings: SearchSettings): Sequence => ({
  settings: { ...settings }, ids: [], next: searchUrl(settings), complete: false, total: null, refreshedAt: null,
});
export function emptyCatalog(): CatalogState {
  return {
    version: 2, cards: {}, aliases: {}, sequences: {}, settings: { ...DEFAULT_SEARCH },
    source: 'seed_and_live', customIds: [], swipes: {}, history: [], annotations: {},
    filter: { ...DEFAULT_FILTER }, shuffleSeed: 42, activeId: null, downloadAll: false, unresolved: [],
  };
}
const nameKey = (name: string) => `name:${name.trim().toLowerCase()}`;
export function canonicalId(card: CommanderCard): string {
  return card.oracle_id || (card.id.startsWith('name:') ? card.id : nameKey(card.name));
}
export function resolveId(state: CatalogState, id: string): string {
  const seen = new Set<string>();
  while (state.aliases[id] && state.aliases[id] !== id && !seen.has(id)) {
    seen.add(id);
    id = state.aliases[id];
  }
  return id;
}

/** Re-key all user records together; unresolved legacy IDs remain intact. */
export function reconcileIdentities(state: CatalogState): void {
  const swipes: CatalogState['swipes'] = {};
  for (const [key, record] of Object.entries(state.swipes)) {
    const id = resolveId(state, key);
    if (!swipes[id] || swipes[id].timestamp <= record.timestamp) swipes[id] = { ...record, cardId: id };
  }
  const annotations: CatalogState['annotations'] = {};
  for (const [key, note] of Object.entries(state.annotations)) {
    const id = resolveId(state, key);
    const previous = annotations[id];
    annotations[id] = previous ? {
      ...note, cardId: id,
      tags: [...new Set([...previous.tags, ...note.tags])],
      notes: [...new Set([previous.notes, note.notes].filter(Boolean))].join('\n\n'),
      updatedAt: Math.max(previous.updatedAt, note.updatedAt),
    } : { ...note, cardId: id };
  }
  state.swipes = swipes;
  state.annotations = annotations;
  state.history = state.history.map(r => ({ ...r, cardId: resolveId(state, r.cardId) }));
  for (const sequence of Object.values(state.sequences)) {
    sequence.ids = [...new Set(sequence.ids.map(id => resolveId(state, id)))];
  }
  state.customIds = [...new Set(state.customIds.map(id => resolveId(state, id)))];
  if (state.activeId) state.activeId = resolveId(state, state.activeId);
  state.unresolved = [...new Set([
    ...Object.keys(state.swipes), ...state.history.map(r => r.cardId), ...Object.keys(state.annotations),
  ])].filter(id => !state.cards[resolveId(state, id)] || !state.cards[resolveId(state, id)].oracle_id);
}

export function mergeCards(state: CatalogState, cards: CommanderCard[]): string[] {
  const ids: string[] = [];
  for (const card of cards) {
    assertCommanderCard(card);
    const byName = state.aliases[nameKey(card.name)];
    const id = card.oracle_id || (byName ? resolveId(state, byName) : canonicalId(card));
    const aliases = [card.id, card.printing_id, nameKey(card.name), canonicalId(card), byName].filter(Boolean) as string[];
    const previous = state.cards[id];
    // Keep details for retired shortlist entries, but replace seed/printing aliases with oracle identity.
    for (const alias of aliases) {
      const old = resolveId(state, alias);
      if (old !== id && state.cards[old]) delete state.cards[old];
      if (alias !== id) state.aliases[alias] = id;
    }
    state.cards[id] = { ...card, id, oracle_id: card.oracle_id || previous?.oracle_id,
      printing_id: card.printing_id || previous?.printing_id };
    ids.push(id);
  }
  reconcileIdentities(state);
  return [...new Set(ids)];
}
export function discoveryCards(state: CatalogState): CommanderCard[] {
  const sequence = state.sequences[searchKey(state.settings)];
  // Seeds are a temporary starter source only, never appended to another result order.
  const ids = state.source === 'local_dataset' ? state.customIds
    : sequence?.ids.length ? sequence.ids
    : !sequence && searchKey(state.settings) === searchKey(DEFAULT_SEARCH)
      ? SEED_COMMANDERS.map(c => resolveId(state, c.id)) : [];
  return ids.map(id => state.cards[id]).filter(Boolean);
}
export function queueFor(state: CatalogState): CommanderCard[] {
  const queue = filterAndSortCommanders(discoveryCards(state), new Set(Object.keys(state.swipes)), state.filter, state.shuffleSeed);
  const index = queue.findIndex(c => c.id === state.activeId);
  if (index > 0) queue.unshift(...queue.splice(index, 1));
  return queue;
}
export function settleActive(state: CatalogState): void {
  state.activeId = queueFor(state)[0]?.id || null;
}
export function recordDecision(state: CatalogState, cardId: string, status: SwipeStatus): void {
  cardId = resolveId(state, cardId);
  const rec: SwipeRecord = { cardId, status, timestamp: Date.now(), previousAnnotation: state.annotations[cardId] || null };
  state.swipes[cardId] = rec;
  state.history.push(rec);
  if (status === 'superliked') {
    const old = state.annotations[cardId];
    state.annotations[cardId] = {
      cardId, tags: [...new Set(['Build Next', ...(old?.tags || [])])],
      notes: old?.notes || '', updatedAt: Date.now(),
    };
  }
  state.activeId = null;
}
export function undoDecision(state: CatalogState): void {
  const last = state.history.pop();
  if (!last) return;
  const previous = [...state.history].reverse().find(r => r.cardId === last.cardId);
  if (previous) state.swipes[last.cardId] = previous;
  else delete state.swipes[last.cardId];
  if ('previousAnnotation' in last && last.status === 'superliked') {
    const current = state.annotations[last.cardId];
    if (current && !last.previousAnnotation?.tags.includes('Build Next')) {
      const tags = current.tags.filter(tag => tag !== 'Build Next');
      if (!last.previousAnnotation && !tags.length && !current.notes) delete state.annotations[last.cardId];
      else state.annotations[last.cardId] = { ...current, tags, updatedAt: Date.now() };
    }
  }
  state.activeId = last.cardId;
}
export function resetPassed(state: CatalogState): void {
  const passed = new Set(Object.values(state.swipes).filter(r => r.status === 'passed').map(r => r.cardId));
  for (const id of passed) delete state.swipes[id];
  state.history = state.history.filter(r => !passed.has(r.cardId));
  state.activeId = null;
}

export interface CatalogPage { cards: CommanderCard[]; next: string | null; total: number }
export function safeScryfallUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.origin !== 'https://api.scryfall.com' || parsed.pathname !== '/cards/search') {
    throw new Error('Invalid Scryfall pagination URL. Refresh this ordering to restart safely.');
  }
  return parsed.href;
}
function urlSettings(url: string): SearchSettings {
  const params = new URL(safeScryfallUrl(url)).searchParams;
  return {
    query: params.get('q') || '', unique: (params.get('unique') || 'cards') as 'cards',
    order: (params.get('order') || 'name') as ResultOrder,
    // Scryfall omits dir=auto in its real next_page URLs.
    direction: (params.get('dir') || 'auto') as ResultDirection,
  };
}
export function parsePage(raw: any, currentUrl: string): CatalogPage {
  if (!raw || !Array.isArray(raw.data) || !raw.data.length || typeof raw.has_more !== 'boolean'
    || !Number.isInteger(raw.total_cards) || raw.total_cards < raw.data.length) {
    throw new Error('Malformed Scryfall page; checkpoint unchanged. Retry or refresh the catalog.');
  }
  const cards = raw.data.map((item: any) => {
    if (!item || typeof item.id !== 'string' || typeof item.oracle_id !== 'string' || typeof item.name !== 'string'
      || !item.name.trim() || !Number.isFinite(item.cmc) || typeof item.type_line !== 'string'
      || !Array.isArray(item.color_identity)
      || !(typeof item.oracle_text === 'string' || (Array.isArray(item.card_faces) && item.card_faces.length))) {
      throw new Error('Unsupported Scryfall card; no cards or checkpoint saved from this page.');
    }
    const card = mapScryfallCardToCommander(item);
    if (!card) throw new Error('Card conversion failed; checkpoint unchanged.');
    assertCommanderCard(card);
    return card;
  });
  const next = raw.has_more ? safeScryfallUrl(raw.next_page) : null;
  if (next === currentUrl) throw new Error('Scryfall repeated the current page; checkpoint unchanged.');
  if (next && searchKey(urlSettings(next)) !== searchKey(urlSettings(currentUrl))) {
    throw new Error('Scryfall pagination changed ordering; checkpoint unchanged.');
  }
  return { cards, next, total: raw.total_cards };
}
export function applyPage(state: CatalogState, key: string, requestedUrl: string, page: CatalogPage): void {
  const sequence = state.sequences[key];
  if (!sequence || sequence.next !== requestedUrl) throw new Error('Obsolete page; checkpoint unchanged.');
  const ids = mergeCards(state, page.cards);
  sequence.ids = [...new Set([...sequence.ids, ...ids])];
  sequence.next = page.next;
  sequence.complete = page.next === null;
  sequence.total = page.total;
  sequence.refreshedAt = new Date().toISOString();
}

export interface CatalogRepository {
  load(): Promise<CatalogState | null>;
  commit(next: CatalogState, previous: CatalogState | null): Promise<void>;
  legacyDataset(): Promise<CommanderCard[] | null>;
}
const DB_NAME = 'TinDeckLocalDB';
export class IndexedCatalogRepository implements CatalogRepository {
  private db?: Promise<IDBDatabase>;
  private open(): Promise<IDBDatabase> {
    if (!this.db) this.db = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable. Enable browser storage before reviewing.'));
      const req = indexedDB.open(DB_NAME, 2);
      req.onupgradeneeded = () => {
        for (const store of ['datasets', 'cards', 'metadata', 'progress']) {
          if (!req.result.objectStoreNames.contains(store)) req.result.createObjectStore(store);
        }
      };
      req.onsuccess = () => {
        req.result.onversionchange = () => req.result.close();
        resolve(req.result);
      };
      req.onerror = () => { this.db = undefined; reject(req.error); };
      req.onblocked = () => { this.db = undefined; reject(new Error('Storage upgrade blocked. Close other TinDeck tabs and retry.')); };
    });
    return this.db;
  }
  async load(): Promise<CatalogState | null> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['cards', 'metadata', 'progress'], 'readonly');
      const cards = tx.objectStore('cards').getAll();
      const meta = tx.objectStore('metadata').get('state');
      const progress = tx.objectStore('progress').get('state');
      tx.oncomplete = () => resolve(meta.result ? {
        ...meta.result, ...progress.result,
        cards: Object.fromEntries((cards.result as CommanderCard[]).map(c => [c.id, c])),
      } : null);
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('Could not read saved catalog.'));
    });
  }
  async commit(next: CatalogState, previous: CatalogState | null): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      // Cards, decisions and pagination move together, only after transaction completion.
      const tx = db.transaction(['cards', 'metadata', 'progress'], 'readwrite', { durability: 'strict' });
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('Storage write aborted; progress not saved.'));
      const current = tx.objectStore('metadata').get('state');
      current.onsuccess = () => {
        try {
          if ((current.result && !previous) || (current.result?.revision || 0) !== (previous?.revision || 0)) {
            throw new Error('Another tab changed saved data. Reload this tab before editing to avoid overwriting newer progress.');
          }
          next.revision = (previous?.revision || 0) + 1;
          const store = tx.objectStore('cards');
          for (const id of Object.keys(previous?.cards || {})) if (!next.cards[id]) store.delete(id);
          for (const card of Object.values(next.cards)) {
            if (!previous?.cards[card.id] || JSON.stringify(previous.cards[card.id]) !== JSON.stringify(card)) store.put(card, card.id);
          }
          const { cards: _, swipes, history, annotations, ...meta } = next;
          tx.objectStore('metadata').put(meta, 'state');
          tx.objectStore('progress').put({ swipes, history, annotations }, 'state');
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
    });
  }
  async legacyDataset(): Promise<CommanderCard[] | null> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('datasets', 'readonly');
      const req = tx.objectStore('datasets').get('custom_commanders_dataset');
      tx.oncomplete = () => resolve(Array.isArray(req.result) ? req.result : null);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  }
}

function isObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function validateProgress(raw: any): void {
  if (!isObject(raw.swipes) || !Array.isArray(raw.history) || !isObject(raw.annotations)) throw new Error('Invalid backup progress.');
  const validAnnotation = (a: any) => isObject(a) && validId(a.cardId)
      && typeof a.notes === 'string' && Array.isArray(a.tags) && a.tags.every((t: any) => typeof t === 'string')
      && Number.isFinite(a.updatedAt);
  const validSwipe = (r: any) => isObject(r) && validId(r.cardId)
    && ['liked', 'superliked', 'passed'].includes(r.status) && Number.isFinite(r.timestamp)
    && (r.previousAnnotation === undefined || r.previousAnnotation === null || validAnnotation(r.previousAnnotation));
  if (!Object.entries(raw.swipes).every(([id, r]) => validId(id) && validSwipe(r) && (r as SwipeRecord).cardId === id)
    || !raw.history.every(validSwipe)
    || !Object.entries(raw.annotations).every(([id, a]) => validId(id) && validAnnotation(a) && (a as CommanderAnnotation).cardId === id)) {
    throw new Error('Invalid swipe, history, or annotation in backup.');
  }
}
const validId = (id: any): id is string => typeof id === 'string' && !!id
  && !['__proto__', 'prototype', 'constructor'].includes(id);
export function assertCommanderCard(card: any): asserts card is CommanderCard {
  if (!isObject(card) || !validId(card.id) || typeof card.name !== 'string' || !card.name.trim()
    || !Array.isArray(card.color_identity) || !card.color_identity.every((c: any) => ['W', 'U', 'B', 'R', 'G', 'C'].includes(c))
    || !Array.isArray(card.subtypes) || !card.subtypes.every((s: any) => typeof s === 'string')
    || !Array.isArray(card.keywords) || !card.keywords.every((s: any) => typeof s === 'string')
    || !Number.isFinite(card.cmc) || !Number.isFinite(card.php_price) || !Number.isFinite(card.usd_price)
    || !['common', 'uncommon', 'rare', 'mythic'].includes(card.rarity)
    || !isObject(card.legalities) || !['legal', 'not_legal', 'banned', 'restricted'].includes(card.legalities.commander)
    || (card.oracle_id !== undefined && !validId(card.oracle_id))
    || (card.printing_id !== undefined && !validId(card.printing_id))
    || (card.edhrec_rank !== undefined && !Number.isFinite(card.edhrec_rank))
    || (card.card_faces !== undefined && (!Array.isArray(card.card_faces)
      || !card.card_faces.every((face: any) => isObject(face)
        && ['name', 'mana_cost', 'type_line', 'oracle_text', 'image_uri'].every(k => typeof face[k] === 'string'))))
    || !['mana_cost', 'type_line', 'oracle_text', 'image_uri', 'set', 'set_name', 'scryfall_uri', 'edhrec_uri'].every(k => typeof card[k] === 'string')) {
    throw new Error('Invalid commander details; no partial catalog changes were saved.');
  }
}
function validateSettings(settings: any): void {
  if (!isObject(settings) || settings.query !== DEFAULT_SEARCH.query || settings.unique !== 'cards'
    || !SCRYFALL_SORTS.some(([, order]) => order === settings.order)
    || !['auto', 'asc', 'desc'].includes(settings.direction)) throw new Error('Invalid catalog sort settings.');
}
export function parseBackup(raw: any, current = emptyCatalog()): CatalogState {
  if (!isObject(raw) || ![1, 2].includes(raw.version)) throw new Error('Unsupported TinDeck backup version.');
  validateProgress(raw);
  let state = structuredClone(current);
  if (raw.version === 2) {
    const snap = raw.snapshot;
    if (!isObject(snap) || snap.version !== 2 || !isObject(snap.cards) || !isObject(snap.sequences)
      || (snap.revision !== undefined && (!Number.isInteger(snap.revision) || snap.revision < 0))
      || !isObject(snap.aliases) || !Object.entries(snap.aliases).every(([id, target]) => validId(id) && validId(target))
      || !Array.isArray(snap.customIds) || !snap.customIds.every((id: any) => typeof id === 'string')
      || !['seed_and_live', 'local_dataset'].includes(snap.source)
      || !(snap.activeId === null || typeof snap.activeId === 'string')
      || !Number.isFinite(snap.shuffleSeed) || typeof snap.downloadAll !== 'boolean') throw new Error('Invalid catalog backup.');
    validateSettings(snap.settings);
    validateProgress(snap);
    const f = snap.filter;
    if (!isObject(f) || typeof f.search !== 'string' || !Array.isArray(f.colors)
      || !f.colors.every((c: any) => ['W', 'U', 'B', 'R', 'G', 'C'].includes(c))
      || !['includes', 'exact'].includes(f.colorMatchMode)
      || !['any', 'budget', 'mid', 'high'].includes(f.pricePreset)
      || !['scryfall', 'popular', 'shuffle', 'hidden_gems'].includes(f.discoveryMode)
      || !Number.isFinite(f.minCmc) || !Number.isFinite(f.maxCmc) || f.minCmc > f.maxCmc
      || !(f.maxPhpPrice === null || Number.isFinite(f.maxPhpPrice))) throw new Error('Invalid saved filters.');
    for (const [id, card] of Object.entries(snap.cards) as [string, any][]) {
      assertCommanderCard(card);
      if (!validId(id) || card.id !== id) throw new Error('Invalid saved card identity.');
    }
    state = structuredClone(snap) as CatalogState;
    for (const id of Object.keys(state.aliases)) {
      const seen = new Set<string>();
      let next = id;
      while (state.aliases[next]) {
        if (seen.has(next)) throw new Error('Circular identity aliases in backup.');
        seen.add(next);
        next = state.aliases[next];
      }
    }
    for (const [key, sequence] of Object.entries(state.sequences)) {
      validateSettings(sequence.settings);
      if (searchKey(sequence.settings) !== key || !Array.isArray(sequence.ids)
        || !sequence.ids.every(id => typeof id === 'string') || typeof sequence.complete !== 'boolean'
        || !(sequence.total === null || (Number.isInteger(sequence.total) && sequence.total >= 0))
        || !(sequence.next === null || typeof sequence.next === 'string')) throw new Error('Invalid pagination checkpoint.');
      if (sequence.next) {
        if (searchKey(urlSettings(sequence.next)) !== searchKey(sequence.settings)) {
          throw new Error('Checkpoint does not match its saved ordering.');
        }
      }
      if (!sequence.ids.length || sequence.ids.some(id => !state.cards[id])) state.sequences[key] = newSequence(sequence.settings);
      else if (sequence.complete !== (sequence.next === null)) throw new Error('Inconsistent completion checkpoint.');
    }
    if (state.customIds.some(id => !state.cards[id])) throw new Error('Custom dataset details missing.');
  }
  state.swipes = structuredClone(raw.swipes);
  state.history = structuredClone(raw.history);
  state.annotations = structuredClone(raw.annotations);
  mergeCards(state, SEED_COMMANDERS.filter(c => !state.cards[resolveId(state, c.id)]
    && !state.cards[resolveId(state, nameKey(c.name))]));
  settleActive(state);
  return state;
}
export function createCatalogBackup(state: CatalogState): TinDeckBackup {
  return {
    version: 2, exportedAt: new Date().toISOString(),
    swipes: structuredClone(state.swipes), history: structuredClone(state.history),
    annotations: structuredClone(state.annotations), snapshot: structuredClone(state),
  };
}
export function migrateLegacy(raw: { swipes: any; history: any; annotations: any }, cards: CommanderCard[] = []): CatalogState {
  validateProgress(raw);
  const state = emptyCatalog();
  state.swipes = raw.swipes;
  state.history = raw.history;
  state.annotations = raw.annotations;
  mergeCards(state, [...SEED_COMMANDERS, ...cards]);
  return state;
}

export class ScryfallHttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export class ScryfallClient {
  private chain: Promise<unknown> = Promise.resolve();
  private nextTime = 0;
  constructor(private fetcher: typeof fetch = fetch, private interval = 500) {}
  request(url: string, signal: AbortSignal): Promise<any> {
    const operation = this.chain.catch(() => {}).then(async () => {
      signal.throwIfAborted();
      const delay = Math.max(0, this.nextTime - Date.now());
      if (delay) await new Promise<void>((resolve, reject) => {
        const abort = () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); };
        const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, delay);
        signal.addEventListener('abort', abort, { once: true });
      });
      signal.throwIfAborted();
      this.nextTime = Date.now() + this.interval;
      const fetcher = this.fetcher;
      const response = await fetcher(url, { signal, headers: { Accept: 'application/json' } });
      if (!response.ok) {
        const retry = response.headers.get('Retry-After');
        const detail = await response.json().then(body => typeof body?.details === 'string' ? ` ${body.details}` : '').catch(() => '');
        if (response.status === 429) {
          const wait = retry ? (/^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()) : 10000;
          this.nextTime = Date.now() + Math.max(1000, Number.isFinite(wait) ? wait : 10000);
        }
        throw new ScryfallHttpError(response.status, `Scryfall ${response.status}${retry ? `; retry after ${retry}` : ''}.${detail} Check your connection and Retry. Saved checkpoint unchanged.`);
      }
      return response.json();
    });
    this.chain = operation;
    return operation;
  }
}

export class CatalogController {
  state: CatalogState | null = null;
  ready = false;
  saving = false;
  fetching = false;
  error = '';
  storageError = '';
  hydrationError = '';
  private listeners = new Set<() => void>();
  private writes: Promise<unknown> = Promise.resolve();
  private requestAbort?: AbortController;
  private generation = 0;
  private pendingWrites = 0;
  private retryWrite?: () => Promise<boolean>;
  private hydrationSignature = '';
  get needsHydration(): boolean {
    return !!this.state?.unresolved.length && JSON.stringify(this.state.unresolved) !== this.hydrationSignature;
  }
  constructor(public repository: CatalogRepository = new IndexedCatalogRepository(), private client = new ScryfallClient()) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private emit() { this.listeners.forEach(fn => fn()); }
  async initialize(): Promise<void> {
    try {
      let state = await this.repository.load();
      if (!state) {
        const read = (key: string, fallback: any) => {
          const text = localStorage.getItem(key);
          return text ? JSON.parse(text) : fallback;
        };
        const custom = await this.repository.legacyDataset();
        const cached = read('tindeck_scryfall_cache_v1', []);
        state = migrateLegacy({
          swipes: read('tindeck_swipes_v1', {}), history: read('tindeck_history_v1', []),
          annotations: read('tindeck_annotations_v1', {}),
        }, [...(Array.isArray(cached) ? cached : []), ...(custom || [])]);
        if (custom?.length) {
          state.customIds = mergeCards(state, custom);
          state.source = 'local_dataset';
        }
        settleActive(state);
        await this.repository.commit(state, null);
        // Original localStorage is intentionally retained as a migration safety copy.
      }
      this.state = state;
      this.ready = true;
      this.storageError = '';
    } catch (error) {
      this.storageError = `Could not restore saved data: ${String(error)}. Originals retained. Enable storage and Retry; do not clear site data.`;
    }
    this.emit();
  }
  mutate(change: (draft: CatalogState) => void, retryable = true): Promise<boolean> {
    if (!this.state) return Promise.resolve(false);
    this.pendingWrites++;
    this.saving = true;
    this.emit();
    const operation = this.writes.catch(() => {}).then(async () => {
      try {
        const previous = this.state!;
        const next = structuredClone(previous);
        change(next);
        settleActive(next);
        await this.repository.commit(next, previous);
        this.state = next;
        this.storageError = '';
        this.retryWrite = undefined;
        return true;
      } catch (error) {
        this.storageError = `Save failed: ${String(error)}. Change NOT saved; previous progress retained. Retry or export a committed backup.`;
        if (retryable) this.retryWrite = () => this.mutate(change);
        return false;
      } finally {
        this.pendingWrites--;
        this.saving = this.pendingWrites > 0;
        this.emit();
      }
    });
    this.writes = operation;
    return operation;
  }
  async retry(): Promise<void> {
    this.error = '';
    this.hydrationError = '';
    this.hydrationSignature = '';
    if (!this.ready) return this.initialize();
    if (this.retryWrite) { await this.retryWrite(); return; }
    this.storageError = '';
    this.emit();
    await this.fetchNext();
    await this.hydrateReferences();
  }
  cancel(): void {
    this.generation++;
    this.requestAbort?.abort();
    this.hydrationSignature = '';
  }
  dispose(): void { this.cancel(); }
  async changeSearch(settings: SearchSettings): Promise<void> {
    validateSettings(settings);
    this.cancel();
    this.error = '';
    await this.mutate(state => {
      state.settings = settings;
      state.activeId = null;
      const key = searchKey(settings);
      state.sequences[key] ||= newSequence(settings);
    });
  }
  async refresh(): Promise<void> {
    this.cancel();
    this.error = '';
    await this.mutate(state => {
      state.sequences[searchKey(state.settings)] = newSequence(state.settings);
      state.activeId = null;
    });
  }
  async toggleDownloadAll(): Promise<void> {
    this.error = '';
    await this.mutate(state => { state.downloadAll = !state.downloadAll; });
  }
  async fetchNext(): Promise<void> {
    if (!this.state || this.fetching || this.storageError || this.state.source !== 'seed_and_live') return;
    const key = searchKey(this.state.settings);
    const generation = this.generation;
    const abort = new AbortController();
    this.requestAbort = abort;
    this.fetching = true;
    this.error = '';
    this.emit();
    try {
      let sequence = this.state.sequences[key];
      if (!sequence) {
        if (!await this.mutate(state => {
          if (generation === this.generation) state.sequences[key] ||= newSequence(state.settings);
        })) return;
        sequence = this.state!.sequences[key];
      }
      if (generation !== this.generation || !sequence || sequence.complete || !sequence.next) return;
      const url = sequence.next;
      const raw = await this.client.request(url, abort.signal);
      const page = parsePage(raw, url);
      if (generation !== this.generation || abort.signal.aborted) return;
      await this.mutate(state => {
        if (generation !== this.generation || searchKey(state.settings) !== key) throw new Error('Ordering changed; page cancelled.');
        applyPage(state, key, url, page);
      }, false);
    } catch (error) {
      if (!abort.signal.aborted && generation === this.generation && searchKey(this.state!.settings) === key) {
        this.error = `Catalog download failed: ${String(error)}`;
      }
    } finally {
      this.fetching = false;
      this.emit();
    }
  }
  async hydrateReferences(): Promise<void> {
    if (!this.state || this.fetching || this.storageError || !this.state.unresolved.length) return;
    const signature = JSON.stringify(this.state.unresolved);
    if (signature === this.hydrationSignature) return;
    this.hydrationSignature = signature;
    const generation = this.generation;
    const abort = new AbortController();
    this.requestAbort = abort;
    this.fetching = true;
    this.emit();
    try {
      for (const unresolvedId of this.state.unresolved) {
        if (generation !== this.generation) break;
        const card = this.state.cards[resolveId(this.state, unresolvedId)];
        const uuid = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(unresolvedId);
        if (!card && !uuid) continue;
        const url = uuid ? `https://api.scryfall.com/cards/${encodeURIComponent(unresolvedId)}`
          : `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(card.name)}`;
        let raw: any;
        try {
          raw = await this.client.request(url, abort.signal);
        } catch (error) {
          if (!(error instanceof ScryfallHttpError) || error.status !== 404) throw error;
          if (!uuid) {
            this.hydrationError = `Some saved commanders were not found on Scryfall, including ${unresolvedId}. Original records and available details are retained.`;
            continue;
          }
          // Legacy print IDs use /cards/:id; canonical IDs from detail-less backups use oracleid search.
          try {
            const result = await this.client.request(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(`oracleid:${unresolvedId}`)}&unique=cards&order=name&dir=auto`, abort.signal);
            raw = result?.data?.[0];
          } catch (lookupError) {
            if (!(lookupError instanceof ScryfallHttpError) || lookupError.status !== 404) throw lookupError;
            this.hydrationError = `Some saved identities could not be resolved, including ${unresolvedId}. Original records are retained; restore a backup with details if available.`;
            continue;
          }
        }
        const detail = mapScryfallCardToCommander(raw);
        if (!detail?.oracle_id) throw new Error(`Could not resolve saved commander ${unresolvedId}`);
        if (generation !== this.generation || abort.signal.aborted) break;
        if (!await this.mutate(state => {
          const ids = mergeCards(state, [detail]);
          if (unresolvedId !== ids[0]) state.aliases[unresolvedId] = ids[0];
          reconcileIdentities(state);
        }, false)) break;
      }
    } catch (error) {
      if (!abort.signal.aborted) this.hydrationError = `Saved detail lookup failed: ${String(error)}. Your records are retained; Retry when online.`;
    } finally { this.fetching = false; this.emit(); }
  }
  async exportBackup(): Promise<TinDeckBackup> {
    await this.writes;
    if (!this.state) throw new Error('No restored state available. Original legacy storage is unchanged.');
    return createCatalogBackup(this.state);
  }
  async restoreBackup(raw: unknown): Promise<boolean> {
    // Validate before cancelling or touching any committed data.
    const next = parseBackup(raw, this.state || emptyCatalog());
    this.cancel();
    return this.mutate(state => Object.assign(state, next));
  }
  async setSource(cards?: CommanderCard[]): Promise<void> {
    this.cancel();
    this.error = '';
    await this.mutate(state => {
      if (cards) {
        state.customIds = mergeCards(state, cards);
        state.source = 'local_dataset';
      } else state.source = 'seed_and_live';
      state.activeId = null;
    });
  }
  async requestPersistence(): Promise<void> {
    try {
      const granted = await navigator.storage?.persist?.();
      this.hydrationError = granted ? 'Browser persistent storage granted. Backups are still recommended.'
        : 'Persistent storage was not granted by this browser. Keep regular backups.';
    } catch (error) { this.hydrationError = `Storage persistence request failed: ${String(error)}`; }
    this.emit();
  }
}

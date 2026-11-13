import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPage, CatalogController, CatalogRepository, CatalogState, createCatalogBackup,
  DEFAULT_SEARCH, discoveryCards, emptyCatalog, mergeCards, migrateLegacy, newSequence,
  parseBackup, parsePage, queueFor, recordDecision, resetPassed, SCRYFALL_SORTS, searchKey,
  searchUrl, settleActive, ScryfallClient, undoDecision,
} from './catalog';
import { mapScryfallCardToCommander } from './commanderLogic';
import { SEED_COMMANDERS } from '../data/seedCommanders';
import { parseImportedCommandersJson } from './storage';

const uuid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const rawCard = (n: number, printing = n) => ({
  id: uuid(printing + 100000), oracle_id: uuid(n), name: `Commander ${n}`,
  cmc: n % 8, type_line: 'Legendary Creature — Human', color_identity: ['U'],
  oracle_text: 'Draw a card.', prices: { usd: '1.00' },
});
const card = (n: number, printing = n) => mapScryfallCardToCommander(rawCard(n, printing))!;
const firstUrl = searchUrl(DEFAULT_SEARCH);
const pageUrl = (page: number) => `${firstUrl}&page=${page}`;
function stateWithSequence() {
  const state = emptyCatalog();
  state.sequences[searchKey(DEFAULT_SEARCH)] = newSequence(DEFAULT_SEARCH);
  return state;
}
function fixturePage(numbers: number[], next: string | null, total = 4) {
  return { cards: numbers.map(n => card(n)), next, total };
}
class MemoryRepository implements CatalogRepository {
  value: CatalogState | null;
  fail = false;
  commits = 0;
  constructor(value: CatalogState | null = null) { this.value = value ? structuredClone(value) : null; }
  async load() { return structuredClone(this.value); }
  async legacyDataset() { return null; }
  async commit(next: CatalogState) {
    if (this.fail) throw new Error('QuotaExceededError');
    this.value = structuredClone(next);
    this.commits++;
  }
}
const clientWith = (handler: (url: string, signal?: AbortSignal | null) => Promise<Response>) =>
  new ScryfallClient(((url, options) => handler(String(url), options?.signal)) as typeof fetch, 0);
const response = (numbers: number[], next: string | null, total = 4) => new Response(JSON.stringify({
  data: numbers.map(n => rawCard(n)), has_more: next !== null, next_page: next, total_cards: total,
}), { status: 200 });

test('all 12 approved sorts and three directions map to distinct full checkpoints', () => {
  assert.deepEqual(SCRYFALL_SORTS, [
    ['Name', 'name'], ['Release Date', 'released'], ['Set/ Number', 'set'], ['Rarity', 'rarity'],
    ['Color', 'color'], ['Price', 'usd'], ['Mana Value', 'cmc'], ['Power', 'power'],
    ['Toughness', 'toughness'], ['Artist Name', 'artist'], ['EDHREC Rank', 'edhrec'], ['Set Review', 'review'],
  ]);
  assert.equal(DEFAULT_SEARCH.order, 'edhrec');
  assert.equal(DEFAULT_SEARCH.direction, 'asc');
  const keys = new Set<string>();
  for (const [, order] of SCRYFALL_SORTS) for (const direction of ['auto', 'asc', 'desc'] as const) {
    const settings = { ...DEFAULT_SEARCH, order, direction };
    const url = new URL(searchUrl(settings));
    assert.equal(url.searchParams.get('q'), DEFAULT_SEARCH.query);
    assert.equal(url.searchParams.get('unique'), 'cards');
    assert.equal(url.searchParams.get('order'), order);
    assert.equal(url.searchParams.get('dir'), direction);
    keys.add(searchKey(settings));
    const state = stateWithSequence();
    state.settings = settings;
    const restored = parseBackup(createCatalogBackup(state));
    assert.deepEqual(restored.settings, settings);
  }
  assert.equal(keys.size, 36);
});

test('API order is preserved; duplicates merge by oracle identity across printings', () => {
  const state = stateWithSequence();
  const key = searchKey(state.settings);
  applyPage(state, key, firstUrl, fixturePage([3, 1, 2], pageUrl(2)));
  applyPage(state, key, pageUrl(2), { cards: [card(2, 99), card(4)], next: null, total: 4 });
  assert.deepEqual(queueFor(state).map(c => c.id), [3, 1, 2, 4].map(uuid));
  assert.equal(state.sequences[key].complete, true);
  assert.equal(state.cards[uuid(2)].printing_id, uuid(100099));
  assert.equal(Object.keys(state.cards).length, 4);
});

test('real Scryfall next_page URLs omit dir=auto and still round-trip safely', () => {
  const state = stateWithSequence();
  state.settings.direction = 'auto';
  state.sequences = { [searchKey(state.settings)]: newSequence(state.settings) };
  const first = searchUrl(state.settings);
  const next = 'https://api.scryfall.com/cards/search?format=json&include_extras=false&include_multilingual=false&include_variations=false&order=edhrec&page=2&q=is%3Acommander+legal%3Acommander&unique=cards';
  const page = parsePage({ data: [rawCard(1)], has_more: true, total_cards: 3754, next_page: next }, first);
  applyPage(state, searchKey(state.settings), first, page);
  const restored = parseBackup(createCatalogBackup(state));
  assert.equal(restored.sequences[searchKey(state.settings)].next, next);
  assert.throws(() => parsePage({
    data: [rawCard(2)], has_more: true, total_cards: 3754,
    next_page: next.replace('order=edhrec', 'order=name'),
  }, first), /changed ordering/);
});

test('partial-page active card, filters, shuffle seed, notes and undo survive reload', async () => {
  const repo = new MemoryRepository(stateWithSequence());
  const controller = new CatalogController(repo);
  await controller.initialize();
  await controller.mutate(state => applyPage(state, searchKey(state.settings), firstUrl, fixturePage([1, 2, 3], pageUrl(2))));
  await controller.mutate(state => recordDecision(state, uuid(1), 'superliked'));
  await controller.mutate(state => {
    state.annotations[uuid(1)].notes = 'Keep this full detail offline';
    state.activeId = uuid(3);
    state.filter.search = 'Commander';
    state.shuffleSeed = 583;
  });
  const reloaded = new CatalogController(repo);
  await reloaded.initialize();
  assert.equal(queueFor(reloaded.state!)[0].id, uuid(3));
  assert.equal(reloaded.state!.filter.search, 'Commander');
  assert.equal(reloaded.state!.shuffleSeed, 583);
  assert.equal(reloaded.state!.cards[uuid(1)].oracle_text, 'Draw a card.');
  assert.equal(reloaded.state!.annotations[uuid(1)].notes, 'Keep this full detail offline');
  await reloaded.mutate(undoDecision);
  const again = new CatalogController(repo);
  await again.initialize();
  assert.equal(queueFor(again.state!)[0].id, uuid(1));
  assert.equal(again.state!.swipes[uuid(1)], undefined);
  assert.equal(again.state!.history.length, 0);
});

test('undo status changes restores the prior decision rather than removing all progress', () => {
  const state = stateWithSequence();
  mergeCards(state, [card(1)]);
  recordDecision(state, uuid(1), 'liked');
  recordDecision(state, uuid(1), 'superliked');
  undoDecision(state);
  assert.equal(state.swipes[uuid(1)].status, 'liked');
  assert.equal(state.annotations[uuid(1)], undefined);
});

test('undo removes automatic superlike tags without discarding subsequently edited notes/tags', () => {
  const state = stateWithSequence();
  mergeCards(state, [card(1)]);
  recordDecision(state, uuid(1), 'superliked');
  state.annotations[uuid(1)].notes = 'Keep manual notes after undo';
  state.annotations[uuid(1)].tags.push('Tribal');
  undoDecision(state);
  assert.equal(state.annotations[uuid(1)].notes, 'Keep manual notes after undo');
  assert.deepEqual(state.annotations[uuid(1)].tags, ['Tribal']);
});

test('failed page write never advances durable cards/checkpoint; retry requests same URL', async () => {
  const repo = new MemoryRepository(stateWithSequence());
  const requests: string[] = [];
  const controller = new CatalogController(repo, clientWith(async url => {
    requests.push(url);
    return response([1, 2], pageUrl(2));
  }));
  await controller.initialize();
  repo.fail = true;
  await controller.fetchNext();
  assert.match(controller.storageError, /NOT saved/);
  assert.equal(repo.value!.sequences[searchKey(DEFAULT_SEARCH)].next, firstUrl);
  assert.equal(Object.keys(repo.value!.cards).length, 0);
  repo.fail = false;
  await controller.retry();
  assert.deepEqual(requests, [firstUrl, firstUrl]);
  assert.equal(repo.value!.sequences[searchKey(DEFAULT_SEARCH)].next, pageUrl(2));
});

test('concurrent fetch triggers initialize a missing checkpoint once and request only one page', async () => {
  const repo = new MemoryRepository(emptyCatalog());
  let requests = 0;
  const controller = new CatalogController(repo, clientWith(async () => {
    requests++;
    return response([1, 2], pageUrl(2));
  }));
  await controller.initialize();
  await Promise.all([controller.fetchNext(), controller.fetchNext(), controller.fetchNext()]);
  assert.equal(requests, 1);
  assert.equal(controller.state!.sequences[searchKey(DEFAULT_SEARCH)].next, pageUrl(2));
  assert.equal(controller.storageError, '');
});

test('failed decision remains visible as unreviewed and retry commits decision+history+annotation together', async () => {
  const state = stateWithSequence();
  applyPage(state, searchKey(state.settings), firstUrl, fixturePage([1, 2], null));
  const repo = new MemoryRepository(state);
  const controller = new CatalogController(repo);
  await controller.initialize();
  repo.fail = true;
  assert.equal(await controller.mutate(draft => recordDecision(draft, uuid(1), 'superliked')), false);
  assert.equal(queueFor(controller.state!)[0].id, uuid(1));
  assert.equal(repo.value!.history.length, 0);
  repo.fail = false;
  await controller.retry();
  assert.equal(repo.value!.swipes[uuid(1)].status, 'superliked');
  assert.equal(repo.value!.history.length, 1);
  assert.deepEqual(repo.value!.annotations[uuid(1)].tags, ['Build Next']);
});

test('network/429/malformed responses leave checkpoint unchanged with actionable errors', async () => {
  for (const handler of [
    async () => { throw new TypeError('Failed to fetch (offline)'); },
    async () => new Response('', { status: 429, headers: { 'Retry-After': '1' } }),
    async () => new Response(JSON.stringify({ data: [], has_more: false, total_cards: 4 })),
    async () => new Response(JSON.stringify({ data: [rawCard(1), { name: 'unsupported' }], has_more: false, total_cards: 2 })),
    async () => new Response(JSON.stringify({ data: [{ id: uuid(1), oracle_id: uuid(2), name: 'Incomplete conversion' }], has_more: false, total_cards: 1 })),
  ]) {
    const repo = new MemoryRepository(stateWithSequence());
    const controller = new CatalogController(repo, clientWith(handler));
    await controller.initialize();
    await controller.fetchNext();
    assert.match(controller.error, /failed/i);
    assert.equal(repo.value!.sequences[searchKey(DEFAULT_SEARCH)].next, firstUrl);
    assert.equal(Object.keys(repo.value!.cards).length, 0);
  }
  assert.throws(() => parsePage({ data: [rawCard(1)], has_more: true, total_cards: 1, next_page: firstUrl }, firstUrl), /repeated/);
  assert.throws(() => parsePage({ data: [rawCard(1)], has_more: true, total_cards: 1, next_page: 'https://other.invalid/cards/search' }, firstUrl), /Invalid/);
});

test('switching sort during a request discards stale response and resumes only that ordering', async () => {
  const state = stateWithSequence();
  applyPage(state, searchKey(state.settings), firstUrl, fixturePage([3, 2], pageUrl(2)));
  recordDecision(state, uuid(3), 'liked');
  const repo = new MemoryRepository(state);
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  const controller = new CatalogController(repo, clientWith(async () => { await delayed; return response([1, 4], null); }));
  await controller.initialize();
  const pending = controller.fetchNext();
  await controller.changeSearch({ ...DEFAULT_SEARCH, order: 'name', direction: 'auto' });
  assert.equal(queueFor(controller.state!).length, 0);
  release();
  await pending;
  assert.equal(controller.state!.sequences[searchKey(DEFAULT_SEARCH)].next, pageUrl(2));
  assert.equal(controller.state!.cards[uuid(4)], undefined);
  assert.equal(controller.state!.swipes[uuid(3)].status, 'liked');
  await controller.changeSearch(DEFAULT_SEARCH);
  assert.deepEqual(queueFor(controller.state!).map(c => c.id), [uuid(2)]);
  assert.equal(controller.state!.sequences[searchKey(DEFAULT_SEARCH)].next, pageUrl(2));
});

test('offline new sort has no leaked queue; cached previous sort and progress remain usable', async () => {
  const state = stateWithSequence();
  applyPage(state, searchKey(state.settings), firstUrl, fixturePage([2, 1], null));
  const controller = new CatalogController(new MemoryRepository(state), clientWith(async () => { throw new Error('offline'); }));
  await controller.initialize();
  await controller.changeSearch({ ...DEFAULT_SEARCH, order: 'released', direction: 'desc' });
  await controller.fetchNext();
  assert.equal(queueFor(controller.state!).length, 0);
  assert.match(controller.error, /offline/);
  await controller.changeSearch(DEFAULT_SEARCH);
  assert.deepEqual(queueFor(controller.state!).map(c => c.id), [2, 1].map(uuid));
});

test('seed and printing migration keeps notes/history and excludes every canonical printing', () => {
  const seed = SEED_COMMANDERS[0];
  const printing = uuid(90000);
  const state = migrateLegacy({
    swipes: {
      [seed.id]: { cardId: seed.id, status: 'liked', timestamp: 1 },
      [printing]: { cardId: printing, status: 'superliked', timestamp: 2 },
      missing: { cardId: 'missing', status: 'passed', timestamp: 3 },
    },
    history: [{ cardId: seed.id, status: 'liked', timestamp: 1 }],
    annotations: {
      [seed.id]: { cardId: seed.id, tags: ['old'], notes: 'seed note', updatedAt: 1 },
      [printing]: { cardId: printing, tags: ['new'], notes: 'printing note', updatedAt: 2 },
    },
  }, []);
  const live = mapScryfallCardToCommander({ ...rawCard(1), name: seed.name, id: printing })!;
  mergeCards(state, [live]);
  assert.equal(state.swipes[uuid(1)].status, 'superliked');
  assert.equal(state.history[0].cardId, uuid(1));
  assert.deepEqual(state.annotations[uuid(1)].tags.sort(), ['new', 'old']);
  assert.match(state.annotations[uuid(1)].notes, /seed note/);
  assert.match(state.annotations[uuid(1)].notes, /printing note/);
  assert.equal(state.swipes.missing.status, 'passed');
  assert.ok(state.unresolved.includes('missing'));
  state.sequences[searchKey(DEFAULT_SEARCH)] = { ...newSequence(DEFAULT_SEARCH), ids: [uuid(1)] };
  assert.equal(queueFor(state).length, 0);
});

test('legacy migration commits before readiness and never edits original localStorage', async () => {
  const legacy: Record<string, string> = {
    tindeck_swipes_v1: JSON.stringify({ [SEED_COMMANDERS[0].id]: { cardId: SEED_COMMANDERS[0].id, status: 'liked', timestamp: 1 } }),
  };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: (key: string) => legacy[key] || null, setItem: () => { throw new Error('Legacy must not be overwritten'); } },
  });
  const before = JSON.stringify(legacy);
  const repo = new MemoryRepository();
  repo.fail = true;
  const controller = new CatalogController(repo);
  await controller.initialize();
  assert.equal(controller.ready, false);
  assert.equal(controller.state, null);
  assert.equal(JSON.stringify(legacy), before);
  repo.fail = false;
  await controller.retry();
  assert.equal(controller.ready, true);
  assert.equal(Object.keys(repo.value!.swipes).length, 1);
  assert.equal(JSON.stringify(legacy), before);
});

test('backfill resolves saved printing details independently of discovery and survives reload', async () => {
  const state = stateWithSequence();
  const printing = uuid(100001);
  state.swipes[printing] = { cardId: printing, status: 'liked', timestamp: 1 };
  state.history = [state.swipes[printing]];
  state.unresolved = [printing];
  const repo = new MemoryRepository(state);
  const controller = new CatalogController(repo, clientWith(async url => {
    assert.equal(url, `https://api.scryfall.com/cards/${printing}`);
    return new Response(JSON.stringify(rawCard(1)));
  }));
  await controller.initialize();
  await controller.hydrateReferences();
  const restored = await repo.load();
  assert.equal(restored!.swipes[uuid(1)].status, 'liked');
  assert.equal(restored!.history[0].cardId, uuid(1));
  assert.equal(restored!.cards[uuid(1)].name, 'Commander 1');
  assert.equal(restored!.sequences[searchKey(DEFAULT_SEARCH)].ids.length, 0);
});

test('backups preserve details/settings; legacy backups accepted; uncached checkpoints restart safely', () => {
  const state = stateWithSequence();
  applyPage(state, searchKey(state.settings), firstUrl, fixturePage([1, 2], pageUrl(2)));
  recordDecision(state, uuid(1), 'liked');
  state.filter.search = 'Draw';
  state.activeId = uuid(2);
  const backup = createCatalogBackup(state);
  const restored = parseBackup(JSON.parse(JSON.stringify(backup)));
  assert.equal(restored.cards[uuid(1)].oracle_text, 'Draw a card.');
  assert.equal(restored.sequences[searchKey(DEFAULT_SEARCH)].next, pageUrl(2));
  assert.equal(restored.activeId, uuid(2));
  assert.equal(restored.filter.search, 'Draw');
  delete backup.snapshot!.cards[uuid(1)];
  const missingDetails = parseBackup(backup);
  assert.equal(missingDetails.sequences[searchKey(DEFAULT_SEARCH)].next, firstUrl);
  assert.equal(missingDetails.sequences[searchKey(DEFAULT_SEARCH)].ids.length, 0);
  assert.equal(missingDetails.swipes[uuid(1)].status, 'liked');
  const legacy = parseBackup({ version: 1, exportedAt: '', swipes: state.swipes, history: state.history, annotations: state.annotations }, restored);
  assert.equal(legacy.swipes[uuid(1)].status, 'liked');
});

test('invalid backups fail before replacement, including wrong checkpoints and malformed annotations', async () => {
  const state = stateWithSequence();
  const repo = new MemoryRepository(state);
  const controller = new CatalogController(repo);
  await controller.initialize();
  for (const change of [
    (backup: any) => { backup.swipes = null; },
    (backup: any) => { backup.snapshot.settings.order = 'not-a-sort'; },
    (backup: any) => { backup.snapshot.sequences[searchKey(DEFAULT_SEARCH)].next = 'https://other.invalid/cards/search'; },
    (backup: any) => { backup.snapshot.filter.colors = ['invalid']; },
    (backup: any) => { backup.history = [{ cardId: 'one', status: 'liked', timestamp: 1, previousAnnotation: {} }]; },
  ]) {
    const backup = createCatalogBackup(state);
    change(backup);
    await assert.rejects(() => controller.restoreBackup(backup));
    assert.deepEqual(repo.value, state);
  }
});

test('refresh and source switching preserve decisions/details but not unordered catalog leakage', async () => {
  const state = stateWithSequence();
  applyPage(state, searchKey(state.settings), firstUrl, fixturePage([1, 2], null));
  recordDecision(state, uuid(1), 'liked');
  const controller = new CatalogController(new MemoryRepository(state));
  await controller.initialize();
  await controller.setSource([card(7)]);
  assert.deepEqual(discoveryCards(controller.state!).map(c => c.id), [uuid(7)]);
  assert.equal(controller.state!.cards[uuid(1)].name, 'Commander 1');
  await controller.setSource();
  assert.deepEqual(queueFor(controller.state!).map(c => c.id), [uuid(2)]);
  await controller.refresh();
  assert.equal(controller.state!.swipes[uuid(1)].status, 'liked');
  assert.equal(queueFor(controller.state!).length, 0);
  await controller.mutate(draft => applyPage(draft, searchKey(DEFAULT_SEARCH), firstUrl, fixturePage([2, 1, 4], null)));
  assert.deepEqual(queueFor(controller.state!).map(c => c.id), [2, 4].map(uuid));
});

test('filtered empty queue never consumes records or changes download checkpoint', () => {
  const state = stateWithSequence();
  applyPage(state, searchKey(state.settings), firstUrl, fixturePage([1, 2], pageUrl(2)));
  state.filter.search = 'no such commander';
  assert.equal(queueFor(state).length, 0);
  assert.equal(Object.keys(state.swipes).length, 0);
  assert.equal(state.sequences[searchKey(DEFAULT_SEARCH)].complete, false);
  assert.equal(state.sequences[searchKey(DEFAULT_SEARCH)].next, pageUrl(2));
  state.filter.search = '';
  assert.equal(queueFor(state).length, 2);
});

test('reset passed survives reload without clearing likes, annotations, or catalog checkpoints', async () => {
  const state = stateWithSequence();
  applyPage(state, searchKey(state.settings), firstUrl, fixturePage([1, 2], null));
  recordDecision(state, uuid(1), 'passed');
  recordDecision(state, uuid(2), 'liked');
  state.annotations[uuid(1)] = { cardId: uuid(1), notes: 'Keep notes', tags: [], updatedAt: 1 };
  const repo = new MemoryRepository(state);
  const controller = new CatalogController(repo);
  await controller.initialize();
  await controller.mutate(resetPassed);
  const reloaded = new CatalogController(repo);
  await reloaded.initialize();
  assert.deepEqual(queueFor(reloaded.state!).map(c => c.id), [uuid(1)]);
  assert.equal(reloaded.state!.swipes[uuid(2)].status, 'liked');
  assert.equal(reloaded.state!.annotations[uuid(1)].notes, 'Keep notes');
  assert.equal(reloaded.state!.history.length, 1);
  assert.equal(reloaded.state!.sequences[searchKey(DEFAULT_SEARCH)].complete, true);
});

test('sequential request stream never overlaps requests', async () => {
  let active = 0;
  let maximum = 0;
  const client = clientWith(async () => {
    active++;
    maximum = Math.max(maximum, active);
    await new Promise(resolve => setTimeout(resolve, 3));
    active--;
    return response([1], null, 1);
  });
  await Promise.all([1, 2, 3].map(() => client.request(firstUrl, new AbortController().signal)));
  assert.equal(maximum, 1);
});

test('fetch is invoked without a receiver, as browser native fetch requires', async () => {
    const client = new ScryfallClient((async function (this: unknown) {
      assert.equal(this, undefined);
      return response([1], null, 1);
    }) as typeof fetch, 0);
    await client.request(firstUrl, new AbortController().signal);
  });

test('detail-less backup oracle IDs can hydrate retired shortlist cards outside legal discovery', async () => {
    const state = stateWithSequence();
    state.swipes[uuid(1)] = { cardId: uuid(1), status: 'liked', timestamp: 1 };
    state.unresolved = [uuid(1)];
    const urls: string[] = [];
    const controller = new CatalogController(new MemoryRepository(state), clientWith(async url => {
      urls.push(url);
      if (urls.length === 1) return new Response('', { status: 404 });
      return response([1], null, 1);
    }));
    await controller.initialize();
    await controller.hydrateReferences();
    assert.equal(urls.length, 2);
    assert.match(new URL(urls[1]).searchParams.get('q')!, /oracleid:/);
    assert.equal(controller.state!.cards[uuid(1)].name, 'Commander 1');
    assert.equal(controller.state!.swipes[uuid(1)].status, 'liked');
    assert.equal(controller.state!.sequences[searchKey(DEFAULT_SEARCH)].ids.length, 0);
    assert.doesNotThrow(() => parseBackup(createCatalogBackup(controller.state!)));
  });

test('3,207 canonical commanders across interrupted multipage traversal reviewed exactly once', async () => {
  const total = 3207;
  const repo = new MemoryRepository(stateWithSequence());
  let state = (await repo.load())!;
  const reviewed = new Set<string>();
  let page = 1;
  for (let start = 1; start <= total; start += 175) {
    const end = Math.min(total, start + 174);
    const numbers = Array.from({ length: end - start + 1 }, (_, index) => start + index);
    if (start > 1) numbers.unshift(start - 1); // Duplicate boundary response.
    const next = end < total ? pageUrl(page + 1) : null;
    applyPage(state, searchKey(DEFAULT_SEARCH), page === 1 ? firstUrl : pageUrl(page), fixturePage(numbers, next, total));
    settleActive(state);
    // Interrupt midway through each downloaded page, then restore the committed snapshot.
    for (let i = 0; i < 53 && queueFor(state).length; i++) {
      const current = queueFor(state)[0];
      assert.equal(reviewed.has(current.id), false);
      reviewed.add(current.id);
      recordDecision(state, current.id, 'passed');
      settleActive(state);
    }
    await repo.commit(state);
    state = (await repo.load())!;
    while (queueFor(state).length) {
      const current = queueFor(state)[0];
      assert.equal(reviewed.has(current.id), false);
      reviewed.add(current.id);
      recordDecision(state, current.id, 'liked');
      settleActive(state);
    }
    page++;
  }
  await repo.commit(state);
  state = (await repo.load())!;
  assert.equal(reviewed.size, total);
  assert.equal(Object.keys(state.swipes).length, total);
  assert.equal(state.history.length, total);
  assert.equal(state.sequences[searchKey(DEFAULT_SEARCH)].complete, true);
  assert.equal(queueFor(state).length, 0);
  undoDecision(state);
  assert.equal(queueFor(state).length, 1);
  recordDecision(state, queueFor(state)[0].id, 'liked');
  assert.equal(Object.keys(state.swipes).length, total);
});

test('custom dataset importer rejects partial or malformed entries', () => {
  assert.equal(parseImportedCommandersJson(JSON.stringify({ data: [rawCard(1)] })).length, 1);
  assert.throws(() => parseImportedCommandersJson(JSON.stringify([rawCard(1), null])), /Invalid commander/);
});

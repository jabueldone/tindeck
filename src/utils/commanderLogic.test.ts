import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertUsdToPhp,
  normalizeColorIdentity,
  extractSubtypes,
  matchesColorFilter,
  filterAndSortCommanders,
  calculateCommanderStats,
  exportShortlistText,
  mapScryfallCardToCommander,
  toggleSelectedColors,
} from './commanderLogic';
import { CommanderCard, FilterState, SwipeRecord } from '../types/commander';

const mockCards: CommanderCard[] = [
  {
    id: 'atraxa-1',
    name: "Atraxa, Praetors' Voice",
    mana_cost: '{G}{W}{U}{B}',
    cmc: 4,
    type_line: 'Legendary Creature — Phyrexian Angel Horror',
    oracle_text: 'Flying, vigilance, deathtouch, lifelink\nAt the beginning of your end step, proliferate.',
    color_identity: ['W', 'U', 'B', 'G'],
    set: 'CM2',
    set_name: 'Commander Anthology Volume II',
    rarity: 'mythic',
    usd_price: 18.0,
    php_price: 1053,
    edhrec_rank: 1,
    legalities: { commander: 'legal' },
    image_uri: 'https://example.com/atraxa.jpg',
    scryfall_uri: 'https://scryfall.com/card/cm2/10',
    edhrec_uri: 'https://edhrec.com/commanders/atraxa-praetors-voice',
    subtypes: ['Phyrexian', 'Angel', 'Horror'],
    keywords: ['Flying', 'Vigilance', 'Deathtouch', 'Lifelink', 'Proliferate'],
  },
  {
    id: 'zada-2',
    name: 'Zada, Hedron Grinder',
    mana_cost: '{3}{R}',
    cmc: 4,
    type_line: 'Legendary Creature — Goblin Ally',
    oracle_text: 'Whenever you cast an instant or sorcery spell that targets only Zada, Hedron Grinder, copy that spell for each other creature you control that the spell could target.',
    color_identity: ['R'],
    set: 'BFZ',
    set_name: 'Battle for Zendikar',
    rarity: 'rare',
    usd_price: 0.5,
    php_price: 29,
    edhrec_rank: 680,
    legalities: { commander: 'legal' },
    image_uri: 'https://example.com/zada.jpg',
    scryfall_uri: 'https://scryfall.com/card/bfz/162',
    edhrec_uri: 'https://edhrec.com/commanders/zada-hedron-grinder',
    subtypes: ['Goblin', 'Ally'],
    keywords: [],
  },
  {
    id: 'zhulodok-3',
    name: 'Zhulodok, Void Gorger',
    mana_cost: '{5}{C}',
    cmc: 6,
    type_line: 'Legendary Creature — Eldrazi',
    oracle_text: 'Colorless spells you cast from your hand with mana value 7 or greater have "Cascade, cascade."',
    color_identity: ['C'],
    set: 'CMM',
    set_name: 'Commander Masters',
    rarity: 'mythic',
    usd_price: 7.5,
    php_price: 439,
    edhrec_rank: 95,
    legalities: { commander: 'legal' },
    image_uri: 'https://example.com/zhulodok.jpg',
    scryfall_uri: 'https://scryfall.com/card/cmm/704',
    edhrec_uri: 'https://edhrec.com/commanders/zhulodok-void-gorger',
    subtypes: ['Eldrazi'],
    keywords: ['Cascade'],
  },
];

test('convertUsdToPhp converts USD prices to realistic PHP integers', () => {
  assert.equal(convertUsdToPhp(1), 59);
  assert.equal(convertUsdToPhp('10.00'), 585);
  assert.equal(convertUsdToPhp(null), 60);
});

test('normalizeColorIdentity handles empty array as Colorless C and orders WUBRG', () => {
  assert.deepEqual(normalizeColorIdentity([]), ['C']);
  assert.deepEqual(normalizeColorIdentity(['G', 'W', 'U']), ['W', 'U', 'G']);
});

test('extractSubtypes parses single and double-faced type lines accurately', () => {
  assert.deepEqual(
    extractSubtypes('Legendary Creature — Phyrexian Angel Horror'),
    ['Phyrexian', 'Angel', 'Horror']
  );
  assert.deepEqual(
    extractSubtypes('Legendary Creature — God // Legendary Enchantment'),
    ['God']
  );
});

test('matchesColorFilter supports both includes and exact modes', () => {
  assert.equal(matchesColorFilter(['W', 'U', 'B', 'G'], ['W', 'U'], 'includes'), true);
  assert.equal(matchesColorFilter(['W', 'U', 'B', 'G'], ['W', 'U'], 'exact'), false);
  assert.equal(matchesColorFilter(['R'], ['R'], 'exact'), true);
  assert.equal(matchesColorFilter(['W', 'R'], ['W'], 'exact'), false);
  assert.equal(matchesColorFilter(['W', 'R'], ['W', 'R'], 'exact'), true);
});

test('toggleSelectedColors keeps mana filters explicit and additive', () => {
  assert.deepEqual(toggleSelectedColors([], 'W'), ['W']);
  assert.deepEqual(toggleSelectedColors(['W'], 'W'), []);
  assert.deepEqual(toggleSelectedColors(['W'], 'R'), ['W', 'R']);
  assert.deepEqual(toggleSelectedColors(['W', 'R'], 'R'), ['W']);
});

test('filterAndSortCommanders filters by swiped IDs, price preset, text search, and sorts by mode', () => {
  const defaultFilter: FilterState = {
    search: '',
    colors: [],
    colorMatchMode: 'includes',
    minCmc: 0,
    maxCmc: 16,
    pricePreset: 'budget', // < PHP 100
    maxPhpPrice: null,
    discoveryMode: 'popular',
  };

  const budgetResults = filterAndSortCommanders(mockCards, new Set(), defaultFilter);
  assert.equal(budgetResults.length, 1);
  assert.equal(budgetResults[0].id, 'zada-2');

  const popularResults = filterAndSortCommanders(mockCards, new Set(['zada-2']), {
    ...defaultFilter,
    pricePreset: 'any',
    discoveryMode: 'popular',
  });
  assert.equal(popularResults.length, 2);
  assert.equal(popularResults[0].id, 'atraxa-1');
  assert.equal(popularResults[1].id, 'zhulodok-3');
});

test('calculateCommanderStats computes accurate ratio, average CMC, and PHP total', () => {
  const map = new Map(mockCards.map((c) => [c.id, c]));
  const swipes: Record<string, SwipeRecord> = {
    'atraxa-1': { cardId: 'atraxa-1', status: 'superliked', timestamp: 1000 },
    'zada-2': { cardId: 'zada-2', status: 'liked', timestamp: 2000 },
    'zhulodok-3': { cardId: 'zhulodok-3', status: 'passed', timestamp: 3000 },
  };

  const stats = calculateCommanderStats(map, swipes);
  assert.equal(stats.totalSwiped, 3);
  assert.equal(stats.superLikedCount, 1);
  assert.equal(stats.likedCount, 1);
  assert.equal(stats.passedCount, 1);
  assert.equal(stats.likeRatioPercent, 67);
  assert.equal(stats.averageCmc, 4);
  assert.equal(stats.totalEstimatedPhp, 1053 + 29);
});

test('exportShortlistText formats Moxfield and CSV-style shortlist exports properly', () => {
  const swipes: Record<string, SwipeRecord> = {
    'zada-2': { cardId: 'zada-2', status: 'superliked', timestamp: 2000 },
  };
  const mox = exportShortlistText(mockCards, swipes, {}, 'moxfield');
  assert.equal(mox, '1 Zada, Hedron Grinder (BFZ)');

  const csv = exportShortlistText(mockCards, swipes, {
    'zada-2': { cardId: 'zada-2', tags: ['Budget', 'Gimmick'], notes: 'Test', updatedAt: 2000 },
  }, 'detailed');
  assert.equal(csv, 'Name,Vote,Tags\n1 Zada, Hedron Grinder (BFZ),Super Like,Budget, Gimmick');
});

test('mapScryfallCardToCommander handles double-faced Scryfall objects cleanly', () => {
  const rawDfc = {
    id: 'esika-dfc',
    name: 'Esika, God of the Tree // The Prismatic Bridge',
    cmc: 3,
    color_identity: ['W', 'U', 'B', 'R', 'G'],
    set: 'khm',
    rarity: 'mythic',
    prices: { usd: '14.00' },
    card_faces: [
      {
        name: 'Esika, God of the Tree',
        mana_cost: '{1}{G}{G}',
        type_line: 'Legendary Creature — God',
        oracle_text: 'Vigilance',
        image_uris: { normal: 'https://example.com/esika-front.jpg' },
      },
      {
        name: 'The Prismatic Bridge',
        mana_cost: '{W}{U}{B}{R}{G}',
        type_line: 'Legendary Enchantment',
        oracle_text: 'At the beginning of your upkeep, reveal cards...',
        image_uris: { normal: 'https://example.com/esika-back.jpg' },
      },
    ],
  };

  const mapped = mapScryfallCardToCommander(rawDfc);
  assert.ok(mapped);
  assert.equal(mapped.card_faces?.length, 2);
  assert.equal(mapped.image_uri, 'https://example.com/esika-front.jpg');
  assert.deepEqual(mapped.subtypes, ['God']);
});

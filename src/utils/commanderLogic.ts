import {
  CommanderCard,
  CommanderAnnotation,
  FilterState,
  MtgColor,
  SwipeRecord,
  CardFace,
} from '../types/commander';

export const USD_TO_PHP_RATE = 58.5;

/**
 * Converts USD string or number to approximate PHP integer price.
 */
export function convertUsdToPhp(usd: number | string | null | undefined): number {
  if (usd === null || usd === undefined || usd === '') return 60;
  const numeric = typeof usd === 'string' ? parseFloat(usd) : usd;
  if (Number.isNaN(numeric) || numeric <= 0) return 55;
  return Math.max(15, Math.round(numeric * USD_TO_PHP_RATE));
}

/**
 * Formats PHP price nicely with tabular clarity.
 */
export function formatPhpPrice(php: number): string {
  return `PHP ${php.toLocaleString('en-PH')}`;
}

/**
 * Normalizes color identity from Scryfall array (empty array becomes ['C'] for Colorless).
 */
export function normalizeColorIdentity(colors: string[] | undefined): MtgColor[] {
  if (!colors || colors.length === 0) return ['C'];
  const validOrder: MtgColor[] = ['W', 'U', 'B', 'R', 'G'];
  const filtered = validOrder.filter((c) => colors.includes(c));
  return filtered.length > 0 ? filtered : ['C'];
}

/**
 * Extracts creature/planeswalker subtypes from a standard MTG type line.
 */
export function extractSubtypes(typeLine: string): string[] {
  if (!typeLine) return [];
  const faces = typeLine.split('//');
  const subtypesSet = new Set<string>();
  for (const face of faces) {
    const dashIndex = face.indexOf('—');
    const hyphenIndex = dashIndex === -1 ? face.indexOf('-') : dashIndex;
    if (hyphenIndex !== -1) {
      const rightSide = face.slice(hyphenIndex + 1).trim();
      rightSide
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((s) => subtypesSet.add(s));
    }
  }
  return Array.from(subtypesSet);
}

/**
 * Checks if a card's color identity matches the selected color filter.
 */
export function matchesColorFilter(
  cardColors: MtgColor[],
  selectedColors: MtgColor[],
  mode: 'includes' | 'exact'
): boolean {
  if (selectedColors.length === 0) return true;

  const cardSet = new Set(cardColors);
  const selectedSet = new Set(selectedColors);

  if (mode === 'exact') {
    if (cardSet.size !== selectedSet.size) return false;
    for (const c of selectedSet) {
      if (!cardSet.has(c)) return false;
    }
    return true;
  }

  // 'includes' mode: every selected color must be present in the card's color identity
  for (const c of selectedSet) {
    if (!cardSet.has(c)) return false;
  }
  return true;
}

/**
 * Toggles a single mana color in a list without adding any implicit colors.
 * Clicking White selects just White; clicking Red afterward keeps White and adds Red.
 */
export function toggleSelectedColors<T extends string>(current: T[], value: T): T[] {
  if (current.includes(value)) {
    return current.filter((item) => item !== value);
  }

  return [...current, value];
}

/**
 * Returns the maximum PHP price threshold for a given preset or custom cap.
 */
export function getEffectiveMaxPhp(filter: Pick<FilterState, 'pricePreset' | 'maxPhpPrice'>): number | null {
  if (filter.maxPhpPrice !== null && filter.maxPhpPrice > 0) {
    return filter.maxPhpPrice;
  }
  switch (filter.pricePreset) {
    case 'budget':
      return 100;
    case 'mid':
      return 500;
    case 'high':
      return 1000;
    case 'any':
    default:
      return null;
  }
}

/**
 * Deterministic hash function for stable pseudo-random ordering when shuffling by seed.
 */
export function hashString(str: string, seed = 42): number {
  let h = seed ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return (h >>> 0) / 4294967296;
}

/**
 * Filters and sorts the commander pool according to active filters and already-swiped IDs.
 */
export function filterAndSortCommanders(
  cards: CommanderCard[],
  swipedIds: Set<string>,
  filter: FilterState,
  shuffleSeed = 42
): CommanderCard[] {
  const query = filter.search.trim().toLowerCase();
  const maxPhp = getEffectiveMaxPhp(filter);

  const filtered = cards.filter((card) => {
    if (swipedIds.has(card.id)) return false;

    // CMC filter
    if (card.cmc < filter.minCmc || card.cmc > filter.maxCmc) return false;

    // Price cap filter
    if (maxPhp !== null && card.php_price > maxPhp) return false;

    // Color identity filter
    if (!matchesColorFilter(card.color_identity, filter.colors, filter.colorMatchMode)) {
      return false;
    }

    // Text search across name, type_line, oracle_text, subtypes, keywords, and card_faces
    if (query.length > 0) {
      const inName = card.name.toLowerCase().includes(query);
      const inType = card.type_line.toLowerCase().includes(query);
      const inOracle = card.oracle_text.toLowerCase().includes(query);
      const inSubtypes = card.subtypes.some((s) => s.toLowerCase().includes(query));
      const inKeywords = card.keywords.some((k) => k.toLowerCase().includes(query));
      const inFaces =
        card.card_faces?.some(
          (f) =>
            f.name.toLowerCase().includes(query) ||
            f.type_line.toLowerCase().includes(query) ||
            f.oracle_text.toLowerCase().includes(query)
        ) ?? false;

      if (!inName && !inType && !inOracle && !inSubtypes && !inKeywords && !inFaces) {
        return false;
      }
    }

    return true;
  });

  // Sort according to DiscoveryMode
  const sorted = [...filtered];
  if (filter.discoveryMode === 'popular') {
    sorted.sort((a, b) => (a.edhrec_rank ?? 99999) - (b.edhrec_rank ?? 99999));
  } else if (filter.discoveryMode === 'hidden_gems') {
    // Hidden gems: prioritize EDHREC rank >= 600 (underrated / spicy commanders)
    // sorted by sweetest spot around rank 750–4500 first, then higher ranks
    sorted.sort((a, b) => {
      const rankA = a.edhrec_rank ?? 2500;
      const rankB = b.edhrec_rank ?? 2500;
      const isGemA = rankA >= 500 && rankA <= 6000 ? 0 : 1;
      const isGemB = rankB >= 500 && rankB <= 6000 ? 0 : 1;
      if (isGemA !== isGemB) return isGemA - isGemB;
      return b.edhrec_rank && a.edhrec_rank ? b.edhrec_rank - a.edhrec_rank : 0;
    });
  } else if (filter.discoveryMode === 'shuffle') {
    // 'shuffle' mode using deterministic seed
    sorted.sort((a, b) => hashString(a.id, shuffleSeed) - hashString(b.id, shuffleSeed));
  }

  return sorted;
}

/**
 * Computes profile insights & statistics for the Stats dashboard.
 */
export interface CommanderStats {
  totalSwiped: number;
  likedCount: number;
  superLikedCount: number;
  passedCount: number;
  likeRatioPercent: number;
  averageCmc: number;
  totalEstimatedPhp: number;
  colorDistribution: Record<MtgColor, number>;
  topGuildOrColorName: string;
}

export function calculateCommanderStats(
  cardsById: Map<string, CommanderCard>,
  swipes: Record<string, SwipeRecord>
): CommanderStats {
  const records = Object.values(swipes);
  let likedCount = 0;
  let superLikedCount = 0;
  let passedCount = 0;

  let totalShortlistCmc = 0;
  let shortlistCardCount = 0;
  let totalEstimatedPhp = 0;

  const colorDistribution: Record<MtgColor, number> = {
    W: 0,
    U: 0,
    B: 0,
    R: 0,
    G: 0,
    C: 0,
  };

  for (const rec of records) {
    if (rec.status === 'liked') likedCount++;
    else if (rec.status === 'superliked') superLikedCount++;
    else if (rec.status === 'passed') passedCount++;

    if (rec.status === 'liked' || rec.status === 'superliked') {
      const card = cardsById.get(rec.cardId);
      if (card) {
        shortlistCardCount++;
        totalShortlistCmc += card.cmc;
        totalEstimatedPhp += card.php_price;
        for (const c of card.color_identity) {
          colorDistribution[c] = (colorDistribution[c] || 0) + 1;
        }
      }
    }
  }

  const totalSwiped = likedCount + superLikedCount + passedCount;
  const positiveCount = likedCount + superLikedCount;
  const likeRatioPercent =
    totalSwiped > 0 ? Math.round((positiveCount / totalSwiped) * 100) : 0;
  const averageCmc =
    shortlistCardCount > 0
      ? Number((totalShortlistCmc / shortlistCardCount).toFixed(2))
      : 0;

  const colorNames: Record<MtgColor, string> = {
    W: 'White (Plains)',
    U: 'Blue (Island)',
    B: 'Black (Swamp)',
    R: 'Red (Mountain)',
    G: 'Green (Forest)',
    C: 'Colorless (Wastes)',
  };

  let topColor: MtgColor = 'U';
  let maxCount = -1;
  (Object.keys(colorDistribution) as MtgColor[]).forEach((c) => {
    if (colorDistribution[c] > maxCount) {
      maxCount = colorDistribution[c];
      topColor = c;
    }
  });

  return {
    totalSwiped,
    likedCount,
    superLikedCount,
    passedCount,
    likeRatioPercent,
    averageCmc,
    totalEstimatedPhp,
    colorDistribution,
    topGuildOrColorName: maxCount > 0 ? colorNames[topColor] : 'Unaligned',
  };
}

/**
 * Formats shortlisted commanders into Moxfield/Archidekt or Annotated Plain Text format.
 */
export function exportShortlistText(
  cards: CommanderCard[],
  swipes: Record<string, SwipeRecord>,
  annotations: Record<string, CommanderAnnotation>,
  format: 'moxfield' | 'detailed'
): string {
  const shortlisted = cards.filter((c) => {
    const s = swipes[c.id]?.status;
    return s === 'superliked' || s === 'liked';
  });

  // Sort superliked first
  shortlisted.sort((a, b) => {
    const sa = swipes[a.id]?.status === 'superliked' ? 0 : 1;
    const sb = swipes[b.id]?.status === 'superliked' ? 0 : 1;
    if (sa !== sb) return sa - sb;
    return a.name.localeCompare(b.name);
  });

  if (format === 'moxfield') {
    return shortlisted
      .map((c) => `1 ${c.name.split(' // ')[0]} (${c.set.toUpperCase()})`)
      .join('\n');
  }

  return [
    'Name,Vote,Tags',
    ...shortlisted.map((c) => {
      const status = swipes[c.id]?.status === 'superliked' ? 'Super Like' : 'Like';
      const noteObj = annotations[c.id];
      const safeName = c.name.split(' // ')[0].trim();
      const moxfieldName = `1 ${safeName} (${c.set.toUpperCase()})`;
      const tags = noteObj?.tags?.length ? noteObj.tags.join(', ') : '';
      return `"${moxfieldName}","${status}","${tags.replace(/"/g, '""')}"`;
    }),
  ].join('\n');
}

/**
 * Maps a raw Scryfall API card object (or local commanders.json entry) to a normalized CommanderCard.
 */
export function mapScryfallCardToCommander(raw: Record<string, any>): CommanderCard | null {
  if (!raw || typeof raw.name !== 'string') return null;

  const id = String(raw.oracle_id || raw.id || raw.name);
  const name = raw.name;

  // Handle double-faced cards
  let cardFaces: CardFace[] | undefined;
  if (Array.isArray(raw.card_faces) && raw.card_faces.length > 0) {
    cardFaces = raw.card_faces.map((f: Record<string, any>) => ({
      name: f.name || name,
      mana_cost: f.mana_cost || '',
      type_line: f.type_line || raw.type_line || '',
      oracle_text: f.oracle_text || '',
      flavor_text: f.flavor_text,
      power: f.power,
      toughness: f.toughness,
      loyalty: f.loyalty,
      image_uri:
        f.image_uris?.normal ||
        f.image_uris?.large ||
        raw.image_uris?.normal ||
        raw.image_uris?.large ||
        '',
    }));
  }

  const primaryFace = cardFaces?.[0];
  const imageUri =
    raw.image_uri ||
    raw.image_uris?.normal ||
    raw.image_uris?.large ||
    primaryFace?.image_uri ||
    '';

  const usdPriceRaw =
    raw.usd_price ??
    raw.prices?.usd ??
    raw.prices?.usd_foil ??
    raw.prices?.usd_etched ??
    1.25;
  const usdPrice = typeof usdPriceRaw === 'string' ? parseFloat(usdPriceRaw) || 1.25 : usdPriceRaw;
  const phpPrice =
    typeof raw.php_price === 'number' ? raw.php_price : convertUsdToPhp(usdPrice);

  const manaCost = raw.mana_cost ?? primaryFace?.mana_cost ?? '';
  const typeLine = raw.type_line ?? primaryFace?.type_line ?? 'Legendary Creature';
  const oracleText =
    raw.oracle_text ??
    (cardFaces ? cardFaces.map((f) => `${f.name}:\n${f.oracle_text}`).join('\n\n—\n\n') : '');

  const colorIdentity = normalizeColorIdentity(raw.color_identity);

  return {
    id,
    oracle_id: raw.oracle_id,
    printing_id: raw.printing_id || (raw.oracle_id ? raw.id : undefined),
    name,
    mana_cost: manaCost,
    cmc: typeof raw.cmc === 'number' ? raw.cmc : 3,
    type_line: typeLine,
    oracle_text: oracleText,
    flavor_text: raw.flavor_text ?? primaryFace?.flavor_text,
    power: raw.power ?? primaryFace?.power,
    toughness: raw.toughness ?? primaryFace?.toughness,
    loyalty: raw.loyalty ?? primaryFace?.loyalty,
    color_identity: colorIdentity,
    set: (raw.set || 'cmd').toUpperCase(),
    set_name: raw.set_name || 'Commander Series',
    rarity: (['common', 'uncommon', 'rare', 'mythic'].includes(raw.rarity)
      ? raw.rarity
      : 'mythic') as CommanderCard['rarity'],
    usd_price: usdPrice,
    php_price: phpPrice,
    edhrec_rank: typeof raw.edhrec_rank === 'number' ? raw.edhrec_rank : undefined,
    legalities: {
      commander: raw.legalities?.commander || 'legal',
      brawl: raw.legalities?.brawl || 'legal',
      legacy: raw.legalities?.legacy || 'legal',
      vintage: raw.legalities?.vintage || 'legal',
    },
    image_uri: imageUri,
    art_crop_uri: raw.image_uris?.art_crop,
    scryfall_uri:
      raw.scryfall_uri ||
      `https://scryfall.com/search?q=${encodeURIComponent(`!"${name}"`)}`,
    edhrec_uri:
      raw.related_uris?.edhrec ||
      raw.edhrec_uri ||
      `https://edhrec.com/commanders/${name
        .split(' // ')[0]
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')}`,
    card_faces: cardFaces,
    subtypes: Array.isArray(raw.subtypes) ? raw.subtypes : extractSubtypes(typeLine),
    keywords: Array.isArray(raw.keywords) ? raw.keywords : [],
  };
}

export type MtgColor = 'W' | 'U' | 'B' | 'R' | 'G' | 'C';

export type SwipeStatus = 'liked' | 'superliked' | 'passed';

export type DiscoveryMode = 'scryfall' | 'shuffle' | 'hidden_gems' | 'popular';

export type ColorMatchMode = 'includes' | 'exact';

export type PricePreset = 'any' | 'budget' | 'mid' | 'high';

export interface CardFace {
  name: string;
  mana_cost: string;
  type_line: string;
  oracle_text: string;
  flavor_text?: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  image_uri: string;
}

export interface CommanderCard {
  id: string;
  oracle_id?: string;
  printing_id?: string;
  name: string;
  mana_cost: string;
  cmc: number;
  type_line: string;
  oracle_text: string;
  flavor_text?: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  color_identity: MtgColor[];
  set: string;
  set_name: string;
  rarity: 'common' | 'uncommon' | 'rare' | 'mythic';
  usd_price: number;
  php_price: number;
  edhrec_rank?: number;
  legalities: {
    commander: 'legal' | 'not_legal' | 'banned' | 'restricted';
    brawl?: string;
    legacy?: string;
    vintage?: string;
  };
  image_uri: string;
  art_crop_uri?: string;
  scryfall_uri: string;
  edhrec_uri: string;
  card_faces?: CardFace[];
  subtypes: string[];
  keywords: string[];
}

export interface SwipeRecord {
  cardId: string;
  status: SwipeStatus;
  timestamp: number;
  previousAnnotation?: CommanderAnnotation | null;
}

export interface CommanderAnnotation {
  cardId: string;
  tags: string[];
  notes: string;
  updatedAt: number;
}

export interface FilterState {
  search: string;
  colors: MtgColor[];
  colorMatchMode: ColorMatchMode;
  minCmc: number;
  maxCmc: number;
  pricePreset: PricePreset;
  maxPhpPrice: number | null;
  discoveryMode: DiscoveryMode;
}

export interface TinDeckBackup {
  version: number;
  exportedAt: string;
  swipes: Record<string, SwipeRecord>;
  history: SwipeRecord[];
  annotations: Record<string, CommanderAnnotation>;
  snapshot?: import('../utils/catalog').CatalogState;
}

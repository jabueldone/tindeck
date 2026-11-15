import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CommanderCardProfile } from './CommanderCardProfile';
import type { CommanderCard } from '../types/commander';

const sampleCard: CommanderCard = {
  id: 'test-card',
  name: 'Maha, Its Feathers Night',
  mana_cost: '{2}{R}{G}{W}',
  cmc: 5,
  type_line: 'Legendary Creature — Elemental Bird',
  oracle_text: 'Flying. {T}: Add {R}{G}{W}.',
  color_identity: ['R', 'G', 'W'],
  set: 'MKM',
  set_name: 'Modern Horizons 3',
  rarity: 'mythic',
  usd_price: 12.5,
  php_price: 750,
  legalities: { commander: 'legal' },
  image_uri: 'https://example.com/card.jpg',
  scryfall_uri: 'https://scryfall.com/card/mkm/1',
  edhrec_uri: 'https://edhrec.com/commanders',
  subtypes: ['Elemental', 'Bird'],
  keywords: ['Flying'],
};

test('commander card shows a copy button for the card name', () => {
  const html = renderToStaticMarkup(
    <CommanderCardProfile
      card={sampleCard}
      isExpanded={false}
      onToggleExpand={() => {}}
      onSwipe={async () => true}
    />
  );

  assert.match(html, /Copy commander name/i);
  assert.match(html, /aria-label="Copy commander name"/i);
});

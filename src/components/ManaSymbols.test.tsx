import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ColorIdentityPips,
  FormattedOracleText,
  ManaCostRow,
  ManaSymbolBadge,
} from './ManaSymbols';
import { MtgColor } from '../types/commander';

const colors: MtgColor[] = ['W', 'U', 'B', 'R', 'G', 'C'];

test('basic mana uses the supplied images with accessible labels at both sizes', () => {
  const labels = ['White', 'Blue', 'Black', 'Red', 'Green', 'Colorless'];
  for (const [index, color] of colors.entries()) {
    for (const size of ['sm', 'md'] as const) {
      const markup = renderToStaticMarkup(<ManaSymbolBadge symbol={`{${color.toLowerCase()}}`} size={size} />);
      assert.match(markup, new RegExp(`src="/mana/${color}\\.webp"`));
      assert.ok(markup.includes(`alt="${labels[index]} mana"`));
      assert.ok(markup.includes(`width="${size === 'sm' ? 16 : 20}"`));
      assert.ok(markup.includes(`height="${size === 'sm' ? 16 : 20}"`));
      assert.ok(markup.includes('draggable="false"'));
    }
  }
});

test('Phyrexian mana symbols render their dedicated image assets', () => {
  for (const [color, label] of [
    ['W', 'White'],
    ['U', 'Blue'],
    ['B', 'Black'],
    ['R', 'Red'],
    ['G', 'Green'],
  ] as const) {
    const markup = renderToStaticMarkup(<ManaSymbolBadge symbol={`{${color}/P}`} />);
    assert.match(markup, new RegExp(`src="/mana/${color}P\\.webp"`));
    assert.ok(markup.includes(`alt="${label} mana"`));
  }
});

test('numeric, variable, and other hybrid symbols retain their labels', () => {
  for (const symbol of ['2', 'X', 'W/U', 'T', 'S']) {
    const markup = renderToStaticMarkup(<ManaSymbolBadge symbol={`{${symbol}}`} />);
    assert.ok(markup.includes(`>${symbol}</span>`));
    assert.ok(!markup.includes('<img'));
  }
});

test('mana costs, color identities, and Oracle text share the image renderer', () => {
  const tokens = colors.map((color) => `{${color}}`).join('');
  const displays = [
    renderToStaticMarkup(<ManaCostRow manaCost={`{2}${tokens}`} />),
    renderToStaticMarkup(<ColorIdentityPips colors={colors} />),
    renderToStaticMarkup(<FormattedOracleText text={`{T}: Add ${tokens}.`} />),
  ];
  for (const markup of displays) {
    for (const color of colors) {
      assert.ok(markup.includes(`src="/mana/${color}.webp"`));
    }
  }
  assert.equal(renderToStaticMarkup(<ManaCostRow manaCost="" />), '');
});

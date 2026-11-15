import React from 'react';
import { MtgColor } from '../types/commander';

const MANA_IMAGES: Partial<Record<string, string>> = {
  W: '/mana/W.webp',
  U: '/mana/U.webp',
  B: '/mana/B.webp',
  R: '/mana/R.webp',
  G: '/mana/G.webp',
  C: '/mana/C.webp',
  'W/P': '/mana/WP.webp',
  'U/P': '/mana/UP.webp',
  'B/P': '/mana/BP.webp',
  'R/P': '/mana/RP.webp',
  'G/P': '/mana/GP.webp',
};

const COLOR_STYLES: Record<
  string,
  { bg: string; text: string; border: string; label: string }
> = {
  W: {
    bg: 'bg-amber-100 dark:bg-amber-100/95',
    text: 'text-slate-900',
    border: 'border-amber-300 dark:border-amber-200',
    label: 'White',
  },
  U: {
    bg: 'bg-sky-500/90 dark:bg-sky-500',
    text: 'text-white',
    border: 'border-sky-400',
    label: 'Blue',
  },
  B: {
    bg: 'bg-slate-800 dark:bg-slate-900',
    text: 'text-purple-200',
    border: 'border-purple-500/50',
    label: 'Black',
  },
  R: {
    bg: 'bg-rose-600 dark:bg-rose-600',
    text: 'text-white',
    border: 'border-rose-400',
    label: 'Red',
  },
  G: {
    bg: 'bg-emerald-600 dark:bg-emerald-600',
    text: 'text-white',
    border: 'border-emerald-400',
    label: 'Green',
  },
  C: {
    bg: 'bg-subtle',
    text: 'text-foreground',
    border: 'border-outline',
    label: 'Colorless',
  },
};

export const ManaSymbolBadge: React.FC<{ symbol: string; size?: 'sm' | 'md' }> = ({
  symbol,
  size = 'md',
}) => {
  const clean = symbol.replace(/[{}]/g, '').toUpperCase();
  const baseKey = clean.includes('/') ? clean.split('/')[0] : clean;
  const style = COLOR_STYLES[baseKey] || {
    bg: 'bg-subtle',
    text: 'text-foreground',
    border: 'border-outline',
    label: clean,
  };

  const dims =
    size === 'sm'
      ? 'w-4 h-4 text-[10px]'
      : 'w-5 h-5 text-[11px]';

  const image = MANA_IMAGES[clean];
  if (image) {
    return (
      <img
        src={image}
        alt={`${style.label} mana`}
        title={`Mana: ${clean}`}
        width={size === 'sm' ? 16 : 20}
        height={size === 'sm' ? 16 : 20}
        className={`inline-block ${dims} shrink-0 select-none`}
        draggable={false}
      />
    );
  }

  return (
    <span
      title={`Mana: ${clean}`}
      className={`inline-flex items-center justify-center rounded-full font-mono-tabular font-bold border ${dims} ${style.bg} ${style.text} ${style.border} shrink-0 select-none`}
    >
      {clean}
    </span>
  );
};

export const ManaCostRow: React.FC<{ manaCost: string; size?: 'sm' | 'md' }> = ({
  manaCost,
  size = 'md',
}) => {
  if (!manaCost) return null;
  const matches = manaCost.match(/\{[^}]+\}/g) || [];
  return (
    <span className="inline-flex items-center gap-1 flex-wrap" aria-label={`Mana cost ${manaCost}`}>
      {matches.map((sym, idx) => (
        <ManaSymbolBadge key={`${sym}-${idx}`} symbol={sym} size={size} />
      ))}
    </span>
  );
};

export const ColorIdentityPips: React.FC<{
  colors: MtgColor[];
  size?: 'sm' | 'md';
}> = ({ colors, size = 'md' }) => {
  return (
    <span
      className="inline-flex items-center gap-1"
      aria-label={`Color identity ${colors.join(', ')}`}
    >
      {colors.map((c) => (
        <ManaSymbolBadge key={c} symbol={c} size={size} />
      ))}
    </span>
  );
};

const MTG_KEYWORDS = [
  'Flying',
  'Vigilance',
  'Deathtouch',
  'Lifelink',
  'Trample',
  'Haste',
  'First strike',
  'Double strike',
  'Menace',
  'Indestructible',
  'Hexproof',
  'Ward',
  'Flash',
  'Reach',
  'Proliferate',
  'Cascade',
  'Eminence',
  'Commander ninjutsu',
  'Discover',
  'Treasure',
  'Transform',
  'Crew',
];

/**
 * Formats Oracle text with inline mana symbols and highlighted MTG keywords.
 */
export const FormattedOracleText: React.FC<{ text: string }> = ({ text }) => {
  if (!text) return null;
  const paragraphs = text.split('\n');

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-secondary">
      {paragraphs.map((para, pIdx) => {
        // Split by mana symbol tokens like {T}, {1}, {W}, {G/P}
        const parts = para.split(/(\{[^}]+\})/g);
        return (
          <p key={pIdx} className="leading-relaxed">
            {parts.map((part, idx) => {
              if (part.startsWith('{') && part.endsWith('}')) {
                return (
                  <span key={idx} className="inline-block align-middle mx-0.5">
                    <ManaSymbolBadge symbol={part} size="sm" />
                  </span>
                );
              }
              // Check if line starts with ability word or keywords
              const keywordRegex = new RegExp(`\\b(${MTG_KEYWORDS.join('|')})\\b`, 'gi');
              const subParts = part.split(keywordRegex);
              return (
                <React.Fragment key={idx}>
                  {subParts.map((sub, sIdx) => {
                    const isKw = MTG_KEYWORDS.some(
                      (k) => k.toLowerCase() === sub.toLowerCase()
                    );
                    if (isKw) {
                      return (
                        <strong
                          key={sIdx}
                          className="font-semibold text-accent"
                        >
                          {sub}
                        </strong>
                      );
                    }
                    return sub;
                  })}
                </React.Fragment>
              );
            })}
          </p>
        );
      })}
    </div>
  );
};

/**
 * Returns subtle accent border/glow classes based on a card's color identity.
 */
export function getCommanderIdentityAccent(colors: MtgColor[]): {
  border: string;
  subtleBg: string;
  accentText: string;
  barColor: string;
} {
  if (colors.length >= 4) {
    return {
      border: 'border-amber-500/40 dark:border-amber-400/40',
      subtleBg: 'bg-amber-500/5 dark:bg-amber-500/10',
      accentText: 'text-amber-700 dark:text-amber-300',
      barColor: 'bg-amber-500',
    };
  }
  const primary = colors[0] || 'C';
  switch (primary) {
    case 'W':
      return {
        border: 'border-amber-300/60 dark:border-amber-200/30',
        subtleBg: 'bg-amber-500/5 dark:bg-amber-200/5',
        accentText: 'text-amber-800 dark:text-amber-200',
        barColor: 'bg-amber-300',
      };
    case 'U':
      return {
        border: 'border-sky-500/40 dark:border-sky-400/40',
        subtleBg: 'bg-sky-500/5 dark:bg-sky-500/10',
        accentText: 'text-sky-700 dark:text-sky-300',
        barColor: 'bg-sky-500',
      };
    case 'B':
      return {
        border: 'border-purple-500/40 dark:border-purple-400/40',
        subtleBg: 'bg-purple-500/5 dark:bg-purple-500/10',
        accentText: 'text-purple-700 dark:text-purple-300',
        barColor: 'bg-purple-500',
      };
    case 'R':
      return {
        border: 'border-rose-500/40 dark:border-rose-400/40',
        subtleBg: 'bg-rose-500/5 dark:bg-rose-500/10',
        accentText: 'text-rose-700 dark:text-rose-300',
        barColor: 'bg-rose-500',
      };
    case 'G':
      return {
        border: 'border-emerald-500/40 dark:border-emerald-400/40',
        subtleBg: 'bg-emerald-500/5 dark:bg-emerald-500/10',
        accentText: 'text-emerald-700 dark:text-emerald-300',
        barColor: 'bg-emerald-500',
      };
    case 'C':
    default:
      return {
        border: 'border-outline',
        subtleBg: 'bg-subtle/50',
        accentText: 'text-secondary',
        barColor: 'bg-muted',
      };
  }
}

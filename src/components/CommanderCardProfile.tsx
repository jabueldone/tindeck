import React, { useState, useRef, useEffect } from 'react';
import {
  RotateCw,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Sparkles,
  BookOpen,
  Copy,
  Check,
} from 'lucide-react';
import { CommanderCard, SwipeStatus } from '../types/commander';
import {
  ColorIdentityPips,
  FormattedOracleText,
  ManaCostRow,
  getCommanderIdentityAccent,
} from './ManaSymbols';
import { formatPhpPrice } from '../utils/commanderLogic';
import { soundEngine } from '../utils/sound';

interface CommanderCardProfileProps {
  card: CommanderCard;
  stackCards?: CommanderCard[];
  isExpanded: boolean;
  onToggleExpand: () => void;
  onSwipe: (status: SwipeStatus, quickNote?: string) => Promise<boolean>;
  swipingDisabled?: boolean;
  localImageMap?: Record<string, string>;
}

interface SingleCardLayerProps {
  card: CommanderCard;
  stackIndex: number; // 0 = active front card, 1 = 2nd card, 2 = 3rd card
  totalInStack: number;
  activeDragProgress: number; // 0 to 1 based on how far card 0 is dragged
  onDragProgressChange?: (progress: number) => void;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onSwipe: (status: SwipeStatus, quickNote?: string) => Promise<boolean>;
  swipingDisabled?: boolean;
  localImageMap?: Record<string, string>;
}

const SingleCommanderCardLayer: React.FC<SingleCardLayerProps> = ({
  card,
  stackIndex,
  activeDragProgress,
  onDragProgressChange,
  isExpanded,
  onToggleExpand,
  onSwipe,
  localImageMap,
  swipingDisabled,
}) => {
  const isFront = stackIndex === 0;
  const [faceIndex, setFaceIndex] = useState(0);
  const [imageStage, setImageStage] = useState<'primary' | 'scryfall_named' | 'fallback'>('primary');
  const [imageLoaded, setImageLoaded] = useState(false);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [exitDirection, setExitDirection] = useState<'left' | 'right' | 'up' | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied'>('idle');

  const startPosRef = useRef<{ x: number; y: number } | null>(null);

  // When a pre-loaded background card gets promoted to the front of the stack (stackIndex === 0),
  // keep its already-loaded imageStage and imageLoaded state intact so there is zero flash!
  useEffect(() => {
    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setExitDirection(null);
  }, [isFront]);

  const hasMultipleFaces = Boolean(card.card_faces && card.card_faces.length > 1);
  const activeFace =
    hasMultipleFaces && card.card_faces ? card.card_faces[faceIndex] : null;

  const displayName = activeFace ? activeFace.name : card.name;
  const displayManaCost = activeFace ? activeFace.mana_cost : card.mana_cost;
  const displayTypeLine = activeFace ? activeFace.type_line : card.type_line;
  const displayOracle = activeFace ? activeFace.oracle_text : card.oracle_text;
  const displayFlavor = activeFace ? activeFace.flavor_text : card.flavor_text;
  const displayPower = activeFace ? activeFace.power : card.power;
  const displayToughness = activeFace ? activeFace.toughness : card.toughness;
  const displayLoyalty = activeFace ? activeFace.loyalty : card.loyalty;

  const rawImageUri = activeFace?.image_uri || card.image_uri;
  const scryfallNamedImageUri = `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(
    card.name.split(' // ')[0]
  )}&format=image&version=large${faceIndex === 1 ? '&face=back' : ''}`;

  const resolvedImageUri =
    (localImageMap && (localImageMap[card.id] || localImageMap[`${card.id}_${faceIndex}`])) ||
    (imageStage === 'primary' && rawImageUri ? rawImageUri : scryfallNamedImageUri);

  const accent = getCommanderIdentityAccent(card.color_identity);

  const handleCopyName = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(displayName);
      } else if (typeof document !== 'undefined') {
        const textarea = document.createElement('textarea');
        textarea.value = displayName;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 1400);
    } catch (error) {
      console.warn('Unable to copy card name:', error);
    }
  };

  const handleFlipFace = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!hasMultipleFaces || !card.card_faces) return;
    soundEngine.playFlip();
    setImageStage('primary');
    setFaceIndex((prev) => (prev + 1) % card.card_faces!.length);
  };

  // Pointer drag handlers for 60fps swipe physics (only active on front card)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isFront || swipingDisabled || exitDirection) return;
    const target = e.target as HTMLElement;
    if (
      target.closest('button') ||
      target.closest('a') ||
      target.closest('[data-no-drag="true"]')
    ) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    startPosRef.current = { x: e.clientX, y: e.clientY };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isFront || !isDragging || !startPosRef.current) return;
    const dx = e.clientX - startPosRef.current.x;
    const dy = e.clientY - startPosRef.current.y;
    setDragOffset({ x: dx, y: dy });
    const progress = Math.min(1, Math.hypot(dx, dy) / 120);
    onDragProgressChange?.(progress);
  };

  const finishGesture = () => {
    if (!isFront || !isDragging) return;
    setIsDragging(false);

    const { x, y } = dragOffset;
    const swipeThresholdX = 105;
    const swipeThresholdY = -110;

    if (y < swipeThresholdY && Math.abs(x) < 110) {
      triggerAnimatedSwipe('up', 'superliked');
      return;
    }

    if (x > swipeThresholdX) {
      triggerAnimatedSwipe('right', 'liked');
      return;
    }

    if (x < -swipeThresholdX) {
      triggerAnimatedSwipe('left', 'passed');
      return;
    }

    if (Math.hypot(x, y) < 6) {
      soundEngine.playFlip();
      onToggleExpand();
    }

    setDragOffset({ x: 0, y: 0 });
    onDragProgressChange?.(0);
    startPosRef.current = null;
  };

  const triggerAnimatedSwipe = (
    dir: 'left' | 'right' | 'up',
    status: SwipeStatus
  ) => {
    setExitDirection(dir);
    onDragProgressChange?.(1);
    const outX = dir === 'left' ? -520 : dir === 'right' ? 520 : 0;
    const outY = dir === 'up' ? -520 : 20;
    setDragOffset({ x: outX, y: outY });

    setTimeout(async () => {
      onDragProgressChange?.(0);
      if (!await onSwipe(status)) {
        setExitDirection(null);
        setDragOffset({ x: 0, y: 0 });
      }
      startPosRef.current = null;
    }, 160);
  };

  // Overlay opacities based on drag distance
  const likeOpacity = isFront ? Math.min(1, Math.max(0, (dragOffset.x - 30) / 95)) : 0;
  const nopeOpacity = isFront ? Math.min(1, Math.max(0, (-dragOffset.x - 30) / 95)) : 0;
  const superLikeOpacity =
    isFront && Math.abs(dragOffset.x) < 95
      ? Math.min(1, Math.max(0, (-dragOffset.y - 35) / 90))
      : 0;

  const rotationDeg = isFront ? (dragOffset.x / 22).toFixed(2) : '0';

  // Calculate stack transform for background pre-loaded cards (stackIndex 1 and 2)
  // As the front card is dragged (activeDragProgress: 0 -> 1), card 1 smoothly advances toward index 0's position!
  const effectiveStackDepth = Math.max(0, stackIndex - activeDragProgress);
  const stackTranslateY = isFront ? dragOffset.y : Math.round(effectiveStackDepth * 15);
  const stackScale = isFront ? 1 : Number((1 - effectiveStackDepth * 0.045).toFixed(4));
  const stackRotation = isFront
    ? `${rotationDeg}deg`
    : stackIndex === 1
      ? `${(1.2 * (1 - activeDragProgress)).toFixed(2)}deg`
      : `${(-1.4 * (1 - activeDragProgress * 0.5)).toFixed(2)}deg`;

  const zIndexClass =
    stackIndex === 0 ? 'z-30' : stackIndex === 1 ? 'z-20' : 'z-10';

  return (
    <div
      data-testid={isFront ? 'active-commander-card' : `preloaded-stack-card-${stackIndex}`}
      data-card-id={card.id}
      aria-hidden={isFront ? undefined : 'true'}
      onPointerDown={isFront ? handlePointerDown : undefined}
      onPointerMove={isFront ? handlePointerMove : undefined}
      onPointerUp={isFront ? finishGesture : undefined}
      onPointerCancel={isFront ? finishGesture : undefined}
      style={{
        transform: isFront
          ? `translate3d(${dragOffset.x}px, ${stackTranslateY}px, 0) rotate(${stackRotation})`
          : `translate3d(0px, ${stackTranslateY}px, 0) scale(${stackScale}) rotate(${stackRotation})`,
        transformOrigin: 'center bottom',
        transition: isDragging
          ? 'none'
          : exitDirection
            ? 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1), opacity 160ms ease-out'
            : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease-out',
        opacity: exitDirection
          ? 0.1
          : isFront
            ? 1
            : stackIndex === 1
              ? 0.92 + activeDragProgress * 0.08
              : 0.78,
        touchAction: isFront && isExpanded ? 'pan-y' : 'none',
      }}
      className={`${
        isFront ? 'relative' : 'absolute inset-x-0 top-0 pointer-events-none'
      } ${zIndexClass} rounded-2xl bg-surface  border ${
        accent.border
      } shadow-xl overflow-hidden ${
        isFront ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
    >
      {/* Top Color Identity Accent Bar */}
      <div className={`h-1 w-full ${accent.barColor}`} />

      {/* Interactive Swipe Drag Overlays ("LIKE", "NOPE", "SUPER LIKE") - Front Card Only */}
      {isFront && (
        <>
          <div
            aria-hidden="true"
            style={{ opacity: likeOpacity }}
            className="pointer-events-none absolute top-7 left-6 z-30 -rotate-12 border-4 border-emerald-500 bg-scrim/80 px-4 py-1.5 rounded-lg"
          >
            <span className="font-display text-2xl font-bold tracking-wider text-emerald-400">
              LIKE
            </span>
          </div>

          <div
            aria-hidden="true"
            style={{ opacity: nopeOpacity }}
            className="pointer-events-none absolute top-7 right-6 z-30 rotate-12 border-4 border-rose-500 bg-scrim/80 px-4 py-1.5 rounded-lg"
          >
            <span className="font-display text-2xl font-bold tracking-wider text-rose-400">
              NOPE
            </span>
          </div>

          <div
            aria-hidden="true"
            style={{ opacity: superLikeOpacity }}
            className="pointer-events-none absolute bottom-28 left-1/2 -translate-x-1/2 z-30 border-4 border-amber-400 bg-scrim/85 px-5 py-1.5 rounded-lg whitespace-nowrap"
          >
            <span className="font-display text-2xl font-bold tracking-wider text-amber-300">
              SUPER LIKE
            </span>
          </div>
        </>
      )}

      {/* Card Image Frame (Eagerly loaded for all cards in the stack!) */}
      <div className="relative w-full bg-subtle pt-2.5 sm:pt-3 pb-9 sm:pb-10 px-4 flex items-center justify-center overflow-hidden">
        {imageStage !== 'fallback' && resolvedImageUri ? (
          <div className="relative w-full max-w-[230px] sm:max-w-[325px] aspect-[63/88] rounded-[16px] overflow-hidden shadow-2xl border border-outline/80 bg-scrim">
            <img
              src={resolvedImageUri}
              alt={isFront ? `${displayName} MTG Commander Card` : ''}
              loading="eager"
              decoding="async"
              referrerPolicy="no-referrer"
              draggable={false}
              onLoad={() => setImageLoaded(true)}
              onError={() => {
                setImageStage((prev) =>
                  prev === 'primary' ? 'scryfall_named' : 'fallback'
                );
              }}
              className={`w-full h-full object-cover scale-[1.015] select-none transition-opacity duration-150 ${
                imageLoaded ? 'opacity-100' : 'opacity-95'
              }`}
            />
          </div>
        ) : (
          /* Zero-Broken-Image Policy: Resilient Styled Fallback Art Frame */
          <div className="w-full max-w-[230px] sm:max-w-[325px] aspect-[63/88] rounded-[16px] flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-scrim via-scrim to-scrim text-slate-200 border border-outline">
            <div className="w-16 h-16 rounded-2xl border border-accent/30 bg-accent/10 flex items-center justify-center mb-4">
              <Sparkles className="w-8 h-8 text-accent" />
            </div>
            <p className="font-display text-xl font-bold text-white mb-1">
              {displayName}
            </p>
            <p className="text-xs text-muted mb-4">{displayTypeLine}</p>
            <div className="max-w-xs text-xs text-slate-300 line-clamp-5 bg-scrim/70 p-3.5 rounded-xl border border-outline">
              {displayOracle}
            </div>
          </div>
        )}

        {/* Top-Right Double-Faced Card Transform Button (Front Card Only) */}
        {isFront && hasMultipleFaces && (
          <button
            type="button"
            onClick={handleFlipFace}
            aria-label={`Flip double-faced card (${faceIndex === 0 ? 'Show Back Face' : 'Show Front Face'})`}
            className="absolute top-3.5 right-3.5 z-20 inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-scrim/85 hover:bg-surface text-accent border border-accent/40 text-xs font-medium shadow-md transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>({faceIndex + 1}/{card.card_faces?.length})</span>
          </button>
        )}

        {/* Bottom Gradient Scrim for Legible Profile Header */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-scrim via-scrim/75 to-transparent" />

        {/* Bottom Overlay inside Image Frame: Mana Cost, Price & Set/Rarity Metadata */}
        <div className="absolute bottom-2.5 inset-x-4 flex items-center justify-between gap-3 text-xs text-slate-200">
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:gap-2.5">
            <div className="flex min-w-0 items-center gap-1.5 font-mono-tabular truncate">
              <span className="font-semibold text-accent shrink-0">
                {formatPhpPrice(card.php_price)}
              </span>
              <span aria-hidden="true" className="text-secondary shrink-0">·</span>
              <span className="text-slate-300 truncate">{card.set}</span>
              <span aria-hidden="true" className="text-secondary shrink-0">·</span>
              <span className="capitalize text-slate-300 shrink-0">{card.rarity}</span>
            </div>

            <div className="ml-auto shrink-0">
              <ManaCostRow manaCost={displayManaCost} size="sm" />
            </div>
              <span aria-hidden="true" className="text-secondary shrink-0">·</span>
          </div>

          {displayPower !== undefined && displayToughness !== undefined ? (
            <div className="shrink-0 font-mono-tabular font-semibold text-sm text-white">
              {displayPower}/{displayToughness}
            </div>
          ) : displayLoyalty ? (
            <div className="shrink-0 font-mono-tabular font-semibold text-xs text-accent">
              Loyalty {displayLoyalty}
            </div>
          ) : null}
        </div>
      </div>

      {/* Commander Profile Summary Footer */}
      <div className="p-4 sm:p-5 bg-surface">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {isFront ? (
              <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-foreground truncate">
                {displayName}
              </h2>
            ) : (
              <div className="font-display text-lg sm:text-xl font-bold tracking-tight text-foreground truncate">
                {displayName}
              </div>
            )}
            <p className="text-xs text-secondary mt-0.5 truncate">
              {displayTypeLine}
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyName}
            aria-label={copyState === 'copied' ? 'Card name copied' : 'Copy card name'}
            title={copyState === 'copied' ? 'Copied!' : 'Copy card name'}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-outline bg-subtle text-secondary transition-colors hover:bg-page hover:text-foreground"
          >
            {copyState === 'copied' ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Unboxed Metadata Bar & Expand Toggle */}
        <div className="mt-3 pt-3 border-t border-outline flex items-center justify-between gap-2 text-xs text-secondary">
          <div className="flex items-center gap-2 min-w-0">
            <ColorIdentityPips colors={card.color_identity} size="sm" />
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">CMC {card.cmc}</span>
            {card.edhrec_rank && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular truncate">
                  EDHREC #{card.edhrec_rank}
                </span>
              </>
            )}
          </div>

          {isFront ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                soundEngine.playFlip();
                onToggleExpand();
              }}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? 'Collapse Commander Profile' : 'Expand Commander Profile'}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium text-secondary hover:bg-subtle transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{isExpanded ? 'Hide Text' : 'Read Text'}</span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-muted whitespace-nowrap shrink-0">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Read Text</span>
            </span>
          )}
        </div>

        {/* Expanded "Bio" Drawer inside Card (Front Card Only) */}
        {isFront && isExpanded && (
          <div
            data-no-drag="true"
            data-testid="expanded-commander-bio"
            className="mt-4 pt-4 border-t border-outline space-y-4 cursor-auto"
          >
            <div>
              <div className="text-xs font-medium text-muted mb-1.5">
                Oracle Rules Text
              </div>
              <FormattedOracleText text={displayOracle} />
            </div>

            {displayFlavor && (
              <blockquote className="text-xs italic text-secondary pt-2 border-t border-outline">
                {displayFlavor}
              </blockquote>
            )}

            {/* Format Legality & EDHREC / Set Metadata */}
            <div className="pt-2 border-t border-outline flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Commander: {card.legalities.commander.toUpperCase()}</span>
                <span aria-hidden="true">·</span>
                <span>{card.set_name}</span>
              </div>
            </div>

            {/* External Quick Links: Scryfall & EDHREC */}
            <div className="flex items-center gap-3 pt-1">
              <a
                href={card.scryfall_uri}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 min-h-[40px] rounded-xl border border-outline text-xs font-medium text-secondary hover:bg-page transition-colors whitespace-nowrap"
              >
                <span>View on Scryfall</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={card.edhrec_uri}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 min-h-[40px] rounded-xl border border-outline text-xs font-medium text-secondary hover:bg-page transition-colors whitespace-nowrap"
              >
                <span>EDHREC Guide</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const CommanderCardProfile: React.FC<CommanderCardProfileProps> = ({
  card,
  stackCards,
  isExpanded,
  onToggleExpand,
  onSwipe,
  localImageMap,
  swipingDisabled,
}) => {
  const [activeDragProgress, setActiveDragProgress] = useState(0);

  // Build visible 3-card physical stack (index 0 = top, index 1 = second, index 2 = third)
  const visibleStack = React.useMemo(() => {
    if (stackCards && stackCards.length > 0) {
      return stackCards.slice(0, 3);
    }
    return [card];
  }, [card, stackCards]);

  // Pre-warm images in browser memory for the next 5 upcoming cards in the queue
  useEffect(() => {
    if (!stackCards || typeof window === 'undefined') return;
    const upcomingToPreload = stackCards.slice(1, 6);
    upcomingToPreload.forEach((upcoming) => {
      const primaryUrl =
        (localImageMap && localImageMap[upcoming.id]) ||
        upcoming.card_faces?.[0]?.image_uri ||
        upcoming.image_uri;
      if (primaryUrl) {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.src = primaryUrl;
      }
      // Also pre-warm back face if DFC
      const backUrl = upcoming.card_faces?.[1]?.image_uri;
      if (backUrl) {
        const backImg = new Image();
        backImg.referrerPolicy = 'no-referrer';
        backImg.src = backUrl;
      }
    });
  }, [stackCards, localImageMap]);

  return (
    <div
      data-testid="commander-card-stack"
      className="relative w-full max-w-[430px] mx-auto select-none pb-7"
    >
      {visibleStack.map((stackCard, idx) => (
        <SingleCommanderCardLayer
          key={stackCard.id}
          card={stackCard}
          stackIndex={idx}
          totalInStack={visibleStack.length}
          activeDragProgress={activeDragProgress}
          onDragProgressChange={idx === 0 ? setActiveDragProgress : undefined}
          isExpanded={idx === 0 ? isExpanded : false}
          onToggleExpand={onToggleExpand}
          onSwipe={onSwipe}
          swipingDisabled={swipingDisabled}
          localImageMap={localImageMap}
        />
      ))}
    </div>
  );
};
